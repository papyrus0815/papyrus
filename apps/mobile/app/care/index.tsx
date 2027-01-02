import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { RecordThumb } from '@/src/entities/recent/record-thumb'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { RowDivider } from '@/src/shared/ui/list-row'
import { ErrorState, LoadingState, ScreenHeader } from '@/src/shared/ui/primitives'
import type { Doubt, GapGroup } from '@/src/widgets/care/care.lib'
import { useCare, usePassedDoubts } from '@/src/widgets/care/use-care'

/** 기록 돌보기 — 이상해 보이는 곳과 비어 있는 곳을 모아 바로 고치러 간다 */
export default function CareScreen() {
  const { colors } = useTheme()
  const { doubts, gaps, passedCount, error, retry } = useCare()
  const clearPassed = usePassedDoubts((state) => state.clear)

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader title="기록 돌보기" onBack={() => nav.back()} />
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : !doubts || !gaps ? (
        <LoadingState label="한 장씩 넘겨 보고 있어요" />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <DetailSection title="다시 볼 곳" count={doubts.length}>
            {doubts.length > 0 ? (
              <View style={styles.bleed}>
                {doubts.map((doubt, index) => (
                  <React.Fragment key={doubt.key}>
                    {index > 0 ? <RowDivider /> : null}
                    <DoubtRow doubt={doubt} />
                  </React.Fragment>
                ))}
              </View>
            ) : (
              <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
                이상해 보이는 곳이 없어요
              </Text>
            )}
            {passedCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => {
                  haptics.selection()
                  clearPassed()
                }}
                style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
              >
                <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                  괜찮다고 넘긴 {passedCount}개 다시 보기
                </Text>
              </Pressable>
            ) : null}
          </DetailSection>

          <DetailSection title="비어 있는 칸">
            <View style={styles.gaps}>
              {gaps.map((gap) => (
                <GapRow key={gap.key} gap={gap} />
              ))}
            </View>
          </DetailSection>
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

function DoubtRow({ doubt }: { doubt: Doubt }) {
  const { colors } = useTheme()
  const pass = usePassedDoubts((state) => state.pass)
  return (
    <View style={styles.doubt}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptics.light()
          doubt.open()
        }}
        style={({ pressed }) => [styles.doubtMain, { opacity: pressed ? 0.5 : 1 }]}
      >
        <RecordThumb kind={doubt.kind} title={doubt.title} imageUrl={doubt.imageUrl} />
        <View style={styles.doubtText}>
          <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
            {keepWords(doubt.title)}
          </Text>
          <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
            {keepWords(doubt.reason)}
          </Text>
          <Text style={[Typography.caption, styles.tabular, { color: colors.text.muted }]}>
            {keepWords(doubt.detail)}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${doubt.title} 이대로 괜찮아요`}
        accessibilityHint="이 목록에서만 빠지고 기록은 그대로예요"
        hitSlop={8}
        onPress={() => {
          haptics.selection()
          pass(doubt.key)
        }}
        style={({ pressed }) => [
          styles.pass,
          { backgroundColor: colors.bg.subtle, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={[Typography.caption, { color: colors.text.secondary }]}>괜찮아요</Text>
      </Pressable>
    </View>
  )
}

/** 채운 만큼 차오르는 줄 */
function GapRow({ gap }: { gap: GapGroup }) {
  const { colors } = useTheme()
  const left = gap.records.length
  const filled = gap.total > 0 ? (gap.total - left) / gap.total : 1
  return (
    <Pressable
      accessibilityRole="button"
      disabled={left === 0}
      onPress={() => {
        haptics.light()
        nav.toCareGap(gap.key)
      }}
      style={({ pressed }) => [styles.gap, { opacity: pressed ? 0.5 : 1 }]}
    >
      <View style={styles.gapHead}>
        <Text style={[Typography.titleMd, styles.flex, { color: colors.text.primary }]}>
          {gap.label}
        </Text>
        <Text style={[Typography.bodySm, styles.tabular, { color: colors.text.muted }]}>
          {left === 0 ? '다 채웠어요' : `${left.toLocaleString()}${gap.unit} 남음`}
        </Text>
        {left > 0 ? (
          <Ionicons name="chevron-forward" size={14} color={colors.text.muted} />
        ) : null}
      </View>
      <View style={[styles.track, { backgroundColor: colors.bg.subtle }]}>
        <View
          style={[
            styles.fill,
            { width: `${filled * 100}%`, backgroundColor: colors.brand.primary },
          ]}
        />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: Space.lg, paddingTop: Space.sm, paddingBottom: 48, gap: 16 },
  bleed: { marginHorizontal: -Space.lg, marginTop: -4 },
  doubt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Space.lg,
    paddingVertical: 12,
  },
  doubtMain: { flex: 1, flexDirection: 'row', gap: 12 },
  doubtText: { flex: 1, gap: 2 },
  pass: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radii.pill },
  gaps: { gap: 22 },
  gap: { gap: 9 },
  gapHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  tabular: { fontVariant: ['tabular-nums'] },
})
