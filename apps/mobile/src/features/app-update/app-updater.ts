import {
  Linking,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native'
import Constants from 'expo-constants'
import { create } from 'zustand'
import { getApiBaseUrl } from '@/src/shared/api/http'
import { readJson, writeJson } from '@/src/shared/lib/storage'
import bundledNotes from '../../../release-notes.json'

/** 한 번에 나간 변경 — 새 것이 앞 (apps/mobile/release-notes.json) */
export interface ReleaseNote {
  at: string
  items: string[]
}

export interface MobileReleaseManifest {
  version: string
  versionCode: number
  buildId: string
  builtAtMs: number
  builtAtIso: string
  fileName: string
  sizeBytes: number
  sha256?: string
  notes?: ReleaseNote[]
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
        notes: Array.isArray(payload.notes)
          ? (payload.notes as ReleaseNote[])
          : undefined,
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

/** 허락을 받았으면 받아 둔 파일로 이어서 설치하고, 아니면 허락하는 설정을 연다 — 다시 받지 않는다 */
async function continuePendingInstall(): Promise<'INSTALLED' | 'SETTINGS' | 'LOST'> {
  if (!nativeUpdater || !(await nativeUpdater.hasPendingApk())) return 'LOST'
  if (await nativeUpdater.canRequestPackageInstalls()) {
    return (await nativeUpdater.installPendingApk()) ? 'INSTALLED' : 'LOST'
  }
  await nativeUpdater.openInstallPermissionSettings()
  return 'SETTINGS'
}

/** 그 시각 뒤에 나간 변경만 */
function notesSince(
  notes: readonly ReleaseNote[] | undefined,
  sinceMs: number,
): string[] {
  return (notes ?? [])
    .filter((note) => new Date(note.at).getTime() > sinceMs)
    .flatMap((note) => note.items)
}

const LAST_BUILD_KEY = 'papyrus.mobile.last_build_ts'

/**
 * available 새 버전 있음 · downloading 받는 중 · permission 설치 허락 기다림 · failed 받다가 끊김
 * latest 이미 최신 · offline 소식을 못 들음 · updated 막 새 버전으로 바뀜
 */
export type AppUpdatePhase =
  | 'available'
  | 'downloading'
  | 'permission'
  | 'failed'
  | 'latest'
  | 'offline'
  | 'updated'

interface AppUpdateState {
  /** null이면 창을 닫아 둔 것 */
  phase: AppUpdatePhase | null
  checking: boolean
  progress: ApkDownloadProgress | null
  latestManifest: MobileReleaseManifest | null
  downloadUrl: string | null
  /** 창에 보여 줄 달라진 점 */
  notes: string[]
  dismissedBuildId: string | null
  lastCheckedAtMs: number
  greetAfterUpdate: () => Promise<void>
  checkForUpdate: (options?: { manual?: boolean }) => Promise<void>
  startUpdateDownload: () => Promise<void>
  continueInstall: () => Promise<void>
  openBrowserFallback: () => Promise<void>
  close: () => void
}

export const useAppUpdateStore = create<AppUpdateState>((set, get) => ({
  phase: null,
  checking: false,
  progress: null,
  latestManifest: null,
  downloadUrl: null,
  notes: [],
  dismissedBuildId: null,
  lastCheckedAtMs: 0,

  greetAfterUpdate: async () => {
    if (!CURRENT_BUILD_TS) return
    const lastBuildTs = await readJson<number>(LAST_BUILD_KEY, 0)
    if (lastBuildTs === CURRENT_BUILD_TS) return
    await writeJson(LAST_BUILD_KEY, CURRENT_BUILD_TS)
    // 처음 깐 사람에게는 '달라진 점'이 없다
    if (!lastBuildTs || lastBuildTs > CURRENT_BUILD_TS) return
    const notes = notesSince(bundledNotes, lastBuildTs)
    if (notes.length > 0) set({ phase: 'updated', notes })
  },

  checkForUpdate: async (options) => {
    if (Platform.OS === 'web') return
    const manual = Boolean(options?.manual)
    const state = get()
    if (state.checking || state.phase === 'downloading') return

    // 자동 확인은 45초 이내 중복 호출 방지
    const now = Date.now()
    if (!manual && now - state.lastCheckedAtMs < 45_000) return

    set({ checking: true, lastCheckedAtMs: now })
    try {
      const probed = await probeLatestMobileRelease()
      if (!probed) {
        if (manual) set({ phase: 'offline' })
        return
      }
      set({
        latestManifest: probed.manifest,
        downloadUrl: probed.downloadUrl,
      })
      if (!probed.hasUpdate) {
        if (manual) set({ phase: 'latest' })
        return
      }
      // 자동 확인은 이미 떠 있는 창(허락 기다림·인사)을 덮지 않는다
      const isQuiet =
        get().phase !== null ||
        state.dismissedBuildId === probed.manifest.buildId
      if (!manual && isQuiet) return
      set({
        phase: 'available',
        progress: null,
        notes: notesSince(probed.manifest.notes, CURRENT_BUILD_TS),
      })
    } finally {
      set({ checking: false })
    }
  },

  startUpdateDownload: async () => {
    const { downloadUrl, phase } = get()
    if (!downloadUrl || phase === 'downloading') return
    set({
      phase: 'downloading',
      progress: { receivedBytes: 0, totalBytes: 0, progress: 0 },
    })
    try {
      const status = await startInAppApkUpdate({
        downloadUrl,
        onProgress: (progress) => set({ progress }),
      })
      set({ phase: status === 'NEEDS_PERMISSION' ? 'permission' : null })
    } catch {
      set({ phase: 'failed' })
    }
  },

  continueInstall: async () => {
    try {
      const outcome = await continuePendingInstall()
      if (outcome === 'INSTALLED') set({ phase: null })
      if (outcome === 'LOST') await get().startUpdateDownload()
    } catch {
      set({ phase: 'failed' })
    }
  },

  openBrowserFallback: async () => {
    const { downloadUrl } = get()
    if (downloadUrl) await Linking.openURL(downloadUrl)
  },

  close: () => {
    const { latestManifest, phase } = get()
    if (phase === 'downloading') return
    set({
      phase: null,
      dismissedBuildId:
        phase === 'available' || phase === 'permission' || phase === 'failed'
          ? (latestManifest?.buildId ?? null)
          : get().dismissedBuildId,
    })
  },
}))
