import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { EventObservation } from '@/src/shared/api/event-extras.types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords, splitNameNote } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import {
  formatObservation,
  getObservationCenter,
  hasNoVerifiedSource,
  type SideMetricRow,
} from './outcome.lib'

/** 지표마다 진영의 값을 막대로 견준다 — 누르면 고친다 */
export function SideNumbers({
  rows,
  onPressObservation,
}: {
  rows: readonly SideMetricRow[]
  onPressObservation: (observation: EventObservation) => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.root}>
      {rows.map((row) => (
        <View key={row.metric.key} style={styles.metric}>
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            {row.metric.name}
          </Text>
          {row.cells.flatMap(({ members, observations }) =>
            observations.map((observation) => {
              const center = getObservationCenter(observation)
              const ratio = row.max > 0 ? center / row.max : 0
              return (
                <Pressable
                  key={observation.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${members.side.name} ${row.metric.name} ${formatObservation(observation)}, 눌러서 고치기`}
                  onPress={() => {
                    haptics.selection()
                    onPressObservation(observation)
                  }}
                  style={({ pressed }) => [
                    styles.cell,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <View style={styles.cellHead}>
                    <Text
                      numberOfLines={1}
                      style={[
                        Typography.bodyMd,
                        styles.flex,
                        { color: colors.text.secondary },
                      ]}
                    >
                      {splitNameNote(members.side.name).main}
                    </Text>
                    <Text style={[styles.value, { color: colors.text.primary }]}>
                      {formatObservation(observation)}
                    </Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: colors.bg.subtle }]}>
                    <View
                      style={[
                        styles.bar,
                        {
                          backgroundColor: members.color,
                          width: `${Math.max(ratio * 100, 1.5)}%`,
                        },
                      ]}
                    />
                  </View>
                  {observation.qualifier ? (
                    <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                      {keepWords(observation.qualifier)}
                    </Text>
                  ) : null}
                </Pressable>
              )
            }),
          )}
        </View>
      ))}
    </View>
  )
}

/** 나라나 부대, 사건 전체에 달린 수치 한 줄 */
export function NumberRow({
  label,
  observation,
  onPress,
}: {
  label: string
  observation: EventObservation
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="눌러서 고칩니다"
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [styles.numberRow, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.cellHead}>
        <Text
          style={[Typography.bodyMd, styles.flex, { color: colors.text.secondary }]}
        >
          {keepWords(label)}
          <Text style={{ color: colors.text.muted }}>
            {'  '}
            {observation.metric.name}
          </Text>
        </Text>
        <Text style={[styles.value, { color: colors.text.primary }]}>
          {formatObservation(observation)}
        </Text>
      </View>
      {observation.qualifier ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords(observation.qualifier)}
        </Text>
      ) : null}
    </Pressable>
  )
}

/** 어디서 온 숫자인지 한 번만 밝힌다 */
export function describeNumberSources(
  observations: readonly EventObservation[],
): string | null {
  if (observations.length === 0) return null
  const unverified = observations.filter(hasNoVerifiedSource).length
  const titles = [
    ...new Set(
      observations.flatMap((observation) =>
        observation.citations
          .filter((citation) => citation.source.kind !== 'LEGACY_UNVERIFIED')
          .map((citation) => citation.source.title),
      ),
    ),
  ]
  return [
    titles.length > 0 ? `출처 ${titles.join(', ')}` : null,
    unverified > 0
      ? unverified === observations.length
        ? '아직 출처를 확인하지 못한 수치예요'
        : `${unverified}개는 아직 출처를 확인하지 못했어요`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { gap: 18 },
  metric: { gap: 9 },
  cell: { gap: 5 },
  cellHead: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  value: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  numberRow: { gap: 2, paddingVertical: 7 },
})
