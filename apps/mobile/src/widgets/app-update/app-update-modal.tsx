import React, { useEffect } from 'react'
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  type AppUpdatePhase,
  resumePendingApkInstallIfReady,
  useAppUpdateStore,
} from '@/src/features/app-update/app-updater'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { SheetButton } from '@/src/shared/ui/form-fields'

/** 새 버전마다 다른 인사 — 같은 버전에서는 다시 열어도 바뀌지 않는다 */
const HEADLINES = [
  '역사는 그대로, 앱만 새로워졌어요',
  '파피루스 개정판이 나왔어요',
  '과거를 다뤄도 앱은 최신이어야죠',
  '밤새 필사한 새 두루마리가 도착했어요',
  '이 버전은 곧 역사 속으로 사라져요',
]

/** 받는 만큼 필사가 나아간다 */
const COPYING_STEPS = [
  '파피루스를 펼치고 있어요',
  '먹을 갈고 있어요',
  '한 줄씩 옮겨 적고 있어요',
  '오탈자를 살피고 있어요',
  '마지막으로 도장을 찍고 있어요',
]

const MAX_NOTES = 5

function pickHeadline(builtAtMs: number): string {
  return HEADLINES[Math.floor(builtAtMs / 1000) % HEADLINES.length]
}

function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))}MB`
}

function formatAgo(atMs: number): string {
  const minutes = Math.floor((Date.now() - atMs) / 60_000)
  if (minutes < 5) return '방금 나왔어요'
  if (minutes < 60) return `${minutes}분 전에 나왔어요`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}시간 전에 나왔어요`
  return `${Math.floor(minutes / (60 * 24))}일 전에 나왔어요`
}

const PHASE_ICON: Record<AppUpdatePhase, keyof typeof Ionicons.glyphMap> = {
  available: 'gift-outline',
  downloading: 'brush-outline',
  permission: 'key-outline',
  failed: 'cloud-offline-outline',
  latest: 'checkmark',
  offline: 'cloud-offline-outline',
  updated: 'sparkles',
}

export function AppUpdateModal({ ready }: { ready: boolean }) {
  const { colors } = useTheme()
  const phase = useAppUpdateStore((state) => state.phase)
  const progress = useAppUpdateStore((state) => state.progress)
  const manifest = useAppUpdateStore((state) => state.latestManifest)
  const notes = useAppUpdateStore((state) => state.notes)
  const greetAfterUpdate = useAppUpdateStore((state) => state.greetAfterUpdate)
  const checkForUpdate = useAppUpdateStore((state) => state.checkForUpdate)
  const startUpdateDownload = useAppUpdateStore(
    (state) => state.startUpdateDownload,
  )
  const continueInstall = useAppUpdateStore((state) => state.continueInstall)
  const openBrowserFallback = useAppUpdateStore(
    (state) => state.openBrowserFallback,
  )
  const close = useAppUpdateStore((state) => state.close)

  // 앱을 열면 막 새 버전으로 바뀌었는지 먼저 보고, 더 새것이 있는지 확인한다
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return
    const timer = setTimeout(() => {
      void greetAfterUpdate().then(() => checkForUpdate())
    }, 600)
    return () => clearTimeout(timer)
  }, [ready, greetAfterUpdate, checkForUpdate])

  // 설정에서 허락하고 돌아오면 받아 둔 파일로 이어서 설치한다
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return
      void resumePendingApkInstallIfReady().then((isLaunched) => {
        if (isLaunched) useAppUpdateStore.setState({ phase: null })
        else void checkForUpdate()
      })
    })
    return () => subscription.remove()
  }, [ready, checkForUpdate])

  if (!phase) return null

  const percent = Math.min(
    100,
    Math.max(0, Math.round((progress?.progress ?? 0) * 100)),
  )
  const copyingStep =
    COPYING_STEPS[
      Math.min(COPYING_STEPS.length - 1, Math.floor(percent / 24))
    ]
  const COPY: Record<AppUpdatePhase, { title: string; body: string | null }> = {
    available: {
      title: pickHeadline(manifest?.builtAtMs ?? 0),
      body: manifest
        ? `${formatAgo(manifest.builtAtMs)} · ${formatMegabytes(manifest.sizeBytes)}`
        : null,
    },
    downloading: {
      title: copyingStep,
      body: '다 옮겨 적으면 설치 창이 저절로 열려요.',
    },
    permission: {
      title: '문지기의 허락이 필요해요',
      body: '새 두루마리는 다 받았어요. 설정에서 ‘이 출처 허용’을 켜고 돌아오면 바로 이어서 설치해요.',
    },
    failed: {
      title: '전령이 길을 잃었어요',
      body: '받는 중에 연결이 끊겼어요. 지금 앱은 그대로 쓸 수 있으니 안심하세요.',
    },
    latest: {
      title: '이미 가장 새로운 판이에요',
      body: '더 새로운 건 아직 역사가 되지 않았어요.',
    },
    offline: {
      title: '소식을 전해 듣지 못했어요',
      body: '컴퓨터의 파피루스 서버가 켜져 있는지, 같은 와이파이를 쓰는지 확인해 주세요.',
    },
    updated: { title: '새 단장을 마쳤어요', body: '이런 점이 달라졌어요.' },
  }
  const copy = COPY[phase]
  const isFetching = phase === 'downloading'
  const hasNotes = phase === 'available' || phase === 'updated'
  const shownNotes = hasNotes ? notes.slice(0, MAX_NOTES) : []

  const primary: Record<
    AppUpdatePhase,
    { label: string; onPress: () => void } | null
  > = {
    available: { label: '새 판으로 바꾸기', onPress: () => void startUpdateDownload() },
    downloading: null,
    permission: { label: '허락하러 가기', onPress: () => void continueInstall() },
    failed: { label: '다시 받기', onPress: () => void startUpdateDownload() },
    latest: { label: '좋아요', onPress: close },
    offline: {
      label: '다시 물어보기',
      onPress: () => void checkForUpdate({ manual: true }),
    },
    updated: { label: '둘러보기', onPress: close },
  }
  const action = primary[phase]
  const canPostpone =
    phase === 'available' ||
    phase === 'permission' ||
    phase === 'failed' ||
    phase === 'offline'

  return (
    <BottomSheet
      visible
      title={copy.title}
      leading={
        <View style={[styles.mark, { backgroundColor: colors.brand.primarySoft }]}>
          <Ionicons
            name={PHASE_ICON[phase]}
            size={17}
            color={colors.brand.primary}
          />
        </View>
      }
      closable={!isFetching}
      onClose={close}
      footer={
        action ? (
          <View style={styles.actions}>
            {canPostpone ? (
              <View style={styles.side}>
                <SheetButton
                  tone="quiet"
                  label={phase === 'available' ? '나중에' : '닫기'}
                  onPress={close}
                />
              </View>
            ) : null}
            <View style={styles.main}>
              <SheetButton
                label={action.label}
                onPress={() => {
                  haptics.medium()
                  action.onPress()
                }}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {copy.body ? (
        <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
          {keepWords(copy.body)}
        </Text>
      ) : null}

      {shownNotes.length > 0 ? (
        <View style={styles.notes}>
          {shownNotes.map((note) => (
            <View key={note} style={styles.note}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={colors.brand.primary}
              />
              <Text
                style={[Typography.bodyMd, styles.flex, { color: colors.text.primary }]}
              >
                {keepWords(note)}
              </Text>
            </View>
          ))}
          {notes.length > MAX_NOTES ? (
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              그 밖에 {notes.length - MAX_NOTES}가지가 더 달라졌어요
            </Text>
          ) : null}
        </View>
      ) : null}

      {isFetching ? (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={styles.progress}
        >
          <View style={[styles.track, { backgroundColor: colors.bg.subtle }]}>
            <View
              style={[
                styles.fill,
                { width: `${percent}%`, backgroundColor: colors.brand.primary },
              ]}
            />
          </View>
          <View style={styles.progressText}>
            <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
              {percent}%
            </Text>
            {progress && progress.totalBytes > 0 ? (
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                {formatMegabytes(progress.receivedBytes)} /{' '}
                {formatMegabytes(progress.totalBytes)}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {phase === 'failed' ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => void openBrowserFallback()}
        >
          <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
            인터넷 창에서 직접 받기
          </Text>
        </Pressable>
      ) : null}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notes: { gap: 11 },
  note: { flexDirection: 'row', gap: 9 },
  progress: { gap: 8, paddingBottom: 12 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  progressText: { flexDirection: 'row', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: 10 },
  side: { flex: 1 },
  main: { flex: 2 },
})
