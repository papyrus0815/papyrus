import React, { useEffect } from 'react'
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  CURRENT_APP_VERSION,
  CURRENT_BUILD_ID,
  resumePendingApkInstallIfReady,
  useAppUpdateStore,
} from '@/src/features/app-update/app-updater'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

function formatMegabytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB'
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function AppUpdateModal({ ready }: { ready: boolean }) {
  const { colors } = useTheme()

  const modalVisible = useAppUpdateStore((state) => state.modalVisible)
  const downloading = useAppUpdateStore((state) => state.downloading)
  const awaitingPermission = useAppUpdateStore(
    (state) => state.awaitingPermission,
  )
  const progress = useAppUpdateStore((state) => state.progress)
  const latestManifest = useAppUpdateStore((state) => state.latestManifest)
  const checkForUpdate = useAppUpdateStore((state) => state.checkForUpdate)
  const startUpdateDownload = useAppUpdateStore(
    (state) => state.startUpdateDownload,
  )
  const openBrowserFallback = useAppUpdateStore(
    (state) => state.openBrowserFallback,
  )
  const dismissModal = useAppUpdateStore((state) => state.dismissModal)

  // 앱 진입 시 최초 1회 자동 업데이트 확인
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return
    const timer = setTimeout(() => {
      void checkForUpdate({ manual: false })
    }, 600)
    return () => clearTimeout(timer)
  }, [ready, checkForUpdate])

  // 백그라운드 → 포그라운드 복귀 시: 권한 허용 후 대기 중인 APK 즉시 설치 또는 새 빌드 자동 체크
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void (async () => {
          const launchedPending = await resumePendingApkInstallIfReady()
          if (launchedPending) {
            useAppUpdateStore.setState({
              modalVisible: false,
              awaitingPermission: false,
            })
            return
          }
          await checkForUpdate({ manual: false })
        })()
      }
    })
    return () => subscription.remove()
  }, [ready, checkForUpdate])

  if (!modalVisible || !latestManifest) return null

  const pct =
    progress && progress.progress >= 0
      ? Math.min(100, Math.max(0, Math.round(progress.progress * 100)))
      : 0
  const builtTimeLabel = new Date(latestManifest.builtAtMs).toLocaleString(
    'ko-KR',
  )

  return (
    <Modal
      visible={modalVisible}
      transparent
      animationType="fade"
      onRequestClose={dismissModal}
    >
      <View
        style={[styles.overlay, { backgroundColor: colors.bg.overlay }]}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.default,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View
              style={[
                styles.iconBox,
                { backgroundColor: colors.brand.primarySoft },
              ]}
            >
              <Ionicons
                name="cloud-download-outline"
                size={22}
                color={colors.brand.primary}
              />
            </View>
            <View style={styles.titleCol}>
              <Text
                style={[
                  Typography.titleLg,
                  { color: colors.text.primary, fontWeight: '800' },
                ]}
              >
                새 업데이트가 준비되었습니다
              </Text>
              <Text
                style={[Typography.caption, { color: colors.text.secondary }]}
              >
                Papyrus v{latestManifest.version} · 앱 내에서 바로 설치합니다
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.metaBox,
              {
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.default,
              },
            ]}
          >
            <View style={styles.metaRow}>
              <Text style={[Typography.caption, { color: colors.text.muted }]}>
                새 빌드
              </Text>
              <Text
                style={[
                  Typography.caption,
                  { color: colors.brand.primary, fontWeight: '700' },
                ]}
              >
                {latestManifest.buildId} (
                {formatMegabytes(latestManifest.sizeBytes)})
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[Typography.caption, { color: colors.text.muted }]}>
                빌드 시각
              </Text>
              <Text
                style={[Typography.caption, { color: colors.text.primary }]}
              >
                {builtTimeLabel}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[Typography.caption, { color: colors.text.muted }]}>
                현재 설치본
              </Text>
              <Text
                style={[Typography.caption, { color: colors.text.secondary }]}
              >
                {CURRENT_BUILD_ID || `v${CURRENT_APP_VERSION}`}
              </Text>
            </View>
          </View>

          {downloading ? (
            <View style={styles.progressSection}>
              <View style={styles.metaRow}>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.primary, fontWeight: '600' },
                  ]}
                >
                  업데이트 패키지 다운로드 중…
                </Text>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.brand.primary, fontWeight: '700' },
                  ]}
                >
                  {pct}%
                </Text>
              </View>
              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${pct}%`,
                      backgroundColor: colors.brand.primary,
                    },
                  ]}
                />
              </View>
              {progress && progress.totalBytes > 0 ? (
                <Text
                  style={[
                    Typography.micro,
                    { color: colors.text.muted, textAlign: 'right' },
                  ]}
                >
                  {formatMegabytes(progress.receivedBytes)} /{' '}
                  {formatMegabytes(progress.totalBytes)}
                </Text>
              ) : null}
            </View>
          ) : null}

          {awaitingPermission ? (
            <View
              style={[
                styles.permissionNotice,
                {
                  backgroundColor: colors.brand.primarySoft,
                  borderColor: colors.brand.primaryBorder,
                },
              ]}
            >
              <Text
                style={[Typography.caption, { color: colors.text.primary }]}
              >
                다운로드가 완료되었습니다. 설정 화면에서 「이 출처의 앱 허용」을 켜고 돌아오면 설치 창이 자동으로 열립니다.
              </Text>
            </View>
          ) : null}

          <View style={styles.buttonStack}>
            <Pressable
              disabled={downloading}
              onPress={() => {
                haptics.medium()
                void startUpdateDownload()
              }}
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: colors.brand.primary,
                  opacity: downloading ? 0.65 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {downloading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {awaitingPermission ? '다시 설치 창 열기' : '지금 바로 업데이트'}
                  </Text>
                </>
              )}
            </Pressable>

            <View style={styles.secondaryRow}>
              <Pressable
                disabled={downloading}
                onPress={() => {
                  haptics.light()
                  void openBrowserFallback()
                }}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.secondary, fontWeight: '600' },
                  ]}
                >
                  브라우저로 받기
                </Text>
              </Pressable>

              <Pressable
                disabled={downloading}
                onPress={() => {
                  haptics.selection()
                  dismissModal()
                }}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: 'transparent',
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.muted, fontWeight: '600' },
                  ]}
                >
                  나중에
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Space.xl,
    gap: Space.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  metaBox: {
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: Space.md,
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressSection: {
    gap: 6,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  permissionNotice: {
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: Space.md,
  },
  buttonStack: {
    gap: Space.sm,
    marginTop: 2,
  },
  primaryBtn: {
    height: 46,
    borderRadius: Radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  secondaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: Radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
