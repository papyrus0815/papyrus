import {
  Alert,
  Linking,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native'
import Constants from 'expo-constants'
import { create } from 'zustand'
import { getApiBaseUrl } from '@/src/shared/api/http'

export interface MobileReleaseManifest {
  version: string
  versionCode: number
  buildId: string
  builtAtMs: number
  builtAtIso: string
  fileName: string
  sizeBytes: number
  sha256?: string
}

export interface ApkDownloadProgress {
  receivedBytes: number
  totalBytes: number
  progress: number
}

interface NativeApkUpdaterSpec {
  canRequestPackageInstalls(): Promise<boolean>
  openInstallPermissionSettings(): Promise<boolean>
  hasPendingApk(): Promise<boolean>
  installPendingApk(): Promise<boolean>
  downloadAndInstallApk(
    downloadUrl: string,
  ): Promise<{ status: 'INSTALLER_LAUNCHED' | 'NEEDS_PERMISSION' }>
  addListener(eventName: string): void
  removeListeners(count: number): void
}

const nativeUpdater =
  Platform.OS === 'android'
    ? (NativeModules.ApkUpdater as NativeApkUpdaterSpec | undefined)
    : undefined

export const CURRENT_APP_VERSION =
  Constants.expoConfig?.version ?? '2.0.0'
export const CURRENT_BUILD_ID =
  process.env.EXPO_PUBLIC_MOBILE_BUILD_ID?.trim() || ''
export const CURRENT_BUILD_TS = Number(
  process.env.EXPO_PUBLIC_MOBILE_BUILD_TS || 0,
)
export const CURRENT_VERSION_CODE = Number(
  process.env.EXPO_PUBLIC_MOBILE_VERSION_CODE || 20000,
)

export function isNativeApkUpdaterAvailable(): boolean {
  return Boolean(nativeUpdater && typeof nativeUpdater.downloadAndInstallApk === 'function')
}

function buildCandidateReleaseEndpoints(): {
  manifestUrl: string
  downloadUrl: string
}[] {
  const apiBase = getApiBaseUrl().replace(/\/+$/, '')
  const endpoints: { manifestUrl: string; downloadUrl: string }[] = [
    {
      manifestUrl: `${apiBase}/mobile-release/latest`,
      downloadUrl: `${apiBase}/mobile-release/download`,
    },
  ]

  try {
    const parsed = new URL(apiBase)
    if (parsed.hostname && parsed.port !== '8989') {
      const shareOrigin = `${parsed.protocol}//${parsed.hostname}:8989`
      endpoints.push({
        manifestUrl: `${shareOrigin}/latest-release.json`,
        downloadUrl: `${shareOrigin}/papyrus.apk`,
      })
    }
  } catch {
    // ignore malformed URL
  }

  return endpoints
}

async function fetchManifestWithTimeout(
  url: string,
  timeoutMs = 3500,
): Promise<MobileReleaseManifest | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${url}?t=${Date.now()}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const raw = (await response.json()) as Record<string, unknown>
    const payload =
      raw &&
      typeof raw === 'object' &&
      'data' in raw &&
      raw.data &&
      typeof raw.data === 'object'
        ? (raw.data as Record<string, unknown>)
        : raw

    if (
      typeof payload.buildId === 'string' &&
      typeof payload.builtAtMs === 'number'
    ) {
      return {
        version: String(payload.version ?? '2.0.0'),
        versionCode: Number(payload.versionCode ?? 20000),
        buildId: payload.buildId,
        builtAtMs: payload.builtAtMs,
        builtAtIso: String(
          payload.builtAtIso ?? new Date(payload.builtAtMs).toISOString(),
        ),
        fileName: String(payload.fileName ?? 'papyrus.apk'),
        sizeBytes: Number(payload.sizeBytes ?? 0),
        sha256:
          typeof payload.sha256 === 'string' ? payload.sha256 : undefined,
      }
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function isNewerRelease(manifest: MobileReleaseManifest): boolean {
  if (CURRENT_BUILD_ID) {
    return (
      manifest.buildId !== CURRENT_BUILD_ID &&
      manifest.builtAtMs > CURRENT_BUILD_TS
    )
  }
  return manifest.versionCode > CURRENT_VERSION_CODE
}

export async function probeLatestMobileRelease(): Promise<{
  manifest: MobileReleaseManifest
  downloadUrl: string
  hasUpdate: boolean
} | null> {
  const candidates = buildCandidateReleaseEndpoints()
  for (const candidate of candidates) {
    const manifest = await fetchManifestWithTimeout(candidate.manifestUrl)
    if (manifest) {
      return {
        manifest,
        downloadUrl: candidate.downloadUrl,
        hasUpdate: isNewerRelease(manifest),
      }
    }
  }
  return null
}

export async function resumePendingApkInstallIfReady(): Promise<boolean> {
  if (!nativeUpdater) return false
  try {
    const hasPending = await nativeUpdater.hasPendingApk()
    if (!hasPending) return false
    const allowed = await nativeUpdater.canRequestPackageInstalls()
    if (!allowed) return false
    return await nativeUpdater.installPendingApk()
  } catch {
    return false
  }
}

export async function startInAppApkUpdate(params: {
  downloadUrl: string
  onProgress?: (progress: ApkDownloadProgress) => void
}): Promise<'INSTALLER_LAUNCHED' | 'NEEDS_PERMISSION' | 'OPENED_BROWSER'> {
  if (!nativeUpdater || Platform.OS !== 'android') {
    await Linking.openURL(params.downloadUrl)
    return 'OPENED_BROWSER'
  }

  const emitter = new NativeEventEmitter(
    NativeModules.ApkUpdater,
  )
  const subscription = emitter.addListener(
    'ApkDownloadProgress',
    (eventPayload: ApkDownloadProgress) => {
      params.onProgress?.(eventPayload)
    },
  )

  try {
    const res = await nativeUpdater.downloadAndInstallApk(params.downloadUrl)
    return res.status
  } finally {
    subscription.remove()
  }
}

interface AppUpdateState {
  modalVisible: boolean
  checking: boolean
  downloading: boolean
  awaitingPermission: boolean
  progress: ApkDownloadProgress | null
  latestManifest: MobileReleaseManifest | null
  downloadUrl: string | null
  dismissedBuildId: string | null
  lastCheckedAtMs: number
  checkForUpdate: (options?: { manual?: boolean }) => Promise<void>
  startUpdateDownload: () => Promise<void>
  openBrowserFallback: () => Promise<void>
  dismissModal: () => void
}

export const useAppUpdateStore = create<AppUpdateState>((set, get) => ({
  modalVisible: false,
  checking: false,
  downloading: false,
  awaitingPermission: false,
  progress: null,
  latestManifest: null,
  downloadUrl: null,
  dismissedBuildId: null,
  lastCheckedAtMs: 0,

  checkForUpdate: async (options) => {
    if (Platform.OS === 'web') return
    const manual = Boolean(options?.manual)
    const state = get()
    if (state.checking || state.downloading) return

    // 자동 확인은 45초 이내 중복 호출 방지
    const now = Date.now()
    if (!manual && now - state.lastCheckedAtMs < 45_000) {
      return
    }

    set({ checking: true, lastCheckedAtMs: now })
    try {
      const probed = await probeLatestMobileRelease()
      if (!probed) {
        if (manual) {
          Alert.alert(
            '업데이트 서버 미응답',
            '배포 서버에서 릴리스 정보를 가져올 수 없습니다. 동일 Wi-Fi 또는 API 서버 실행 상태를 확인해 주세요.',
          )
        }
        return
      }

      set({
        latestManifest: probed.manifest,
        downloadUrl: probed.downloadUrl,
      })

      if (probed.hasUpdate) {
        if (manual || state.dismissedBuildId !== probed.manifest.buildId) {
          set({
            modalVisible: true,
            progress: null,
            awaitingPermission: false,
          })
        }
      } else if (manual) {
        Alert.alert(
          '최신 버전 사용 중',
          `현재 최신 빌드(${CURRENT_BUILD_ID || `v${CURRENT_APP_VERSION}`})가 설치되어 있습니다.`,
        )
      }
    } finally {
      set({ checking: false })
    }
  },

  startUpdateDownload: async () => {
    const { downloadUrl, downloading } = get()
    if (!downloadUrl || downloading) return

    set({
      downloading: true,
      awaitingPermission: false,
      progress: { receivedBytes: 0, totalBytes: 0, progress: 0 },
    })

    try {
      const status = await startInAppApkUpdate({
        downloadUrl,
        onProgress: (prog) => set({ progress: prog }),
      })
      if (status === 'NEEDS_PERMISSION') {
        set({ awaitingPermission: true, downloading: false })
      } else {
        set({ downloading: false, modalVisible: false })
      }
    } catch (err) {
      set({ downloading: false })
      const msg =
        err instanceof Error ? err.message : '업데이트 파일 다운로드에 실패했습니다.'
      Alert.alert('업데이트 오류', msg, [
        { text: '닫기', style: 'cancel' },
        {
          text: '브라우저로 다운로드',
          onPress: () => {
            void Linking.openURL(downloadUrl)
          },
        },
      ])
    }
  },

  openBrowserFallback: async () => {
    const { downloadUrl } = get()
    if (!downloadUrl) return
    await Linking.openURL(downloadUrl)
  },

  dismissModal: () => {
    const { latestManifest, downloading } = get()
    if (downloading) return
    set({
      modalVisible: false,
      awaitingPermission: false,
      dismissedBuildId: latestManifest?.buildId ?? null,
    })
  },
}))
