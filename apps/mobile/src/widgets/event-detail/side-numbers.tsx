import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { EventObservation } from '@/src/shared/api/event-extras.types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords, splitNameNote } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import {
  formatObservation,
  formatObservationRange,
  getObservationCenter,
  hasNoVerifiedSource,
  type SideMetricRow,
} from './outcome.lib'

/** 숫자 아래 작은 글 — 어림한 범위와 덧붙인 말 */
const describeQualifier = (observation: EventObservation) =>
  [formatObservationRange(observation), observation.qualifier]
    .filter(Boolean)
    .join(' · ')

/** 지표마다 진영의 값을 막대로 견준다 — 누르면 고친다 */
export function SideNumbers({
  rows,
  onPressObservation,
}: {
  rows: readonly SideMetricRow[]
  onPressObservation: (observation: EventObservation) => void
}) {
  const { colors } = useTheme()
  const isDuel = rows.every(
    (row) =>
      row.cells.length === 2 && row.cells.every((cell) => cell.observations.length <= 1),
  )
  if (isDuel && rows.length > 0)
    return <DuelNumbers rows={rows} onPressObservation={onPressObservation} />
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
                  {describeQualifier(observation) ? (
                    <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                      {keepWords(describeQualifier(observation))}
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

/** 두 진영이면 가운데에서 양쪽으로 뻗는 막대로 마주 세운다 */
function DuelNumbers({
  rows,
  onPressObservation,
}: {
  rows: readonly SideMetricRow[]
  onPressObservation: (observation: EventObservation) => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.root}>
      <View style={styles.duelRow}>
        {rows[0].cells.map(({ members }, sideIndex) => (
          <View
            key={members.side.id}
            style={[styles.duelName, sideIndex === 1 && styles.mirrored]}
          >
            <View style={[styles.dot, { backgroundColor: members.color }]} />
            <Text
              style={[
                Typography.titleSm,
                styles.shrink,
                { color: colors.text.primary, textAlign: sideIndex === 1 ? 'right' : 'left' },
              ]}
            >
              {keepWords(splitNameNote(members.side.name).main)}
            </Text>
          </View>
        ))}
      </View>
      {rows.map((row) => (
        <View key={row.metric.key} style={styles.duelMetric}>
          <Text style={[Typography.titleSm, styles.center, { color: colors.text.muted }]}>
            {row.metric.name}
          </Text>
          <View style={styles.duelRow}>
            {row.cells.map(({ members, observations }, sideIndex) => {
              const observation = observations.at(0)
              const align = sideIndex === 1 ? 'right' : 'left'
              const ratio =
                observation && row.max > 0 ? getObservationCenter(observation) / row.max : 0
              return (
                <Pressable
                  key={members.side.id}
                  accessibilityRole={observation ? 'button' : undefined}
                  accessibilityLabel={
                    observation
                      ? `${members.side.name} ${row.metric.name} ${formatObservation(observation)}, 눌러서 고치기`
                      : `${members.side.name} ${row.metric.name} 기록 없음`
                  }
                  disabled={!observation}
                  onPress={() => {
                    if (!observation) return
                    haptics.selection()
                    onPressObservation(observation)
                  }}
                  style={({ pressed }) => [styles.duelCell, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <Text
                    style={[
                      styles.value,
                      {
                        color: observation ? colors.text.primary : colors.text.muted,
                        textAlign: align,
                      },
                    ]}
                  >
                    {observation ? formatObservation(observation) : '기록 없음'}
                  </Text>
                  <View
                    style={[
                      styles.duelTrack,
                      {
                        backgroundColor: colors.bg.subtle,
                        alignItems: sideIndex === 1 ? 'flex-start' : 'flex-end',
                      },
                    ]}
                  >
                    {observation ? (
                      <View
                        style={[
                          styles.duelBar,
                          {
                            backgroundColor: members.color,
                            width: `${Math.max(ratio * 100, 2)}%`,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                  {observation && describeQualifier(observation) ? (
                    <Text
                      style={[
                        Typography.bodySm,
                        { color: colors.text.muted, textAlign: align },
                      ]}
                    >
                      {keepWords(describeQualifier(observation))}
                    </Text>
                  ) : null}
                </Pressable>
              )
            })}
          </View>
        </View>
      ))}
    </View>
  )
}

/** 나라나 부대, 사건 전체에 달린 수치 — 무엇을 셌는지로 묶고 많은 것부터 */
export function OtherNumbers({
  observations,
  labelOf,
  onPressObservation,
}: {
  observations: readonly EventObservation[]
  labelOf: (observation: EventObservation) => string
  onPressObservation: (observation: EventObservation) => void
}) {
  const { colors } = useTheme()
  const metrics = new Map(
    observations.map((observation) => [observation.metric.key, observation.metric.name]),
  )
  const isByCountry = (metricKey: string) =>
    observations
      .filter((observation) => observation.metric.key === metricKey)
      .every((observation) => observation.subjectType === 'EVENT_PARTICIPANT')
  return (
    <View style={styles.root}>
      {[...metrics].map(([metricKey, metricName]) => (
        <View key={metricKey}>
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            {isByCountry(metricKey) ? `나라별 ${metricName}` : metricName}
          </Text>
          {observations
            .filter((observation) => observation.metric.key === metricKey)
            .sort((left, right) => getObservationCenter(right) - getObservationCenter(left))
            .map((observation) => (
              <Pressable
                key={observation.id}
                accessibilityRole="button"
                accessibilityHint="눌러서 고칩니다"
                onPress={() => {
                  haptics.selection()
                  onPressObservation(observation)
                }}
                style={({ pressed }) => [styles.numberRow, { opacity: pressed ? 0.6 : 1 }]}
              >
                <View style={styles.flex}>
                  <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                    {keepWords(labelOf(observation))}
                  </Text>
                  {describeQualifier(observation) ? (
                    <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                      {keepWords(describeQualifier(observation))}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.value, { color: colors.text.primary }]}>
                  {formatObservation(observation)}
                </Text>
              </Pressable>
            ))}
        </View>
      ))}
    </View>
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
  numberRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingTop: 8 },
  center: { textAlign: 'center' },
  shrink: { flexShrink: 1 },
  duelRow: { flexDirection: 'row', gap: 3 },
  duelName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  mirrored: { flexDirection: 'row-reverse' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  duelMetric: { gap: 4 },
  duelCell: { flex: 1, gap: 5 },
  duelTrack: { height: 8, borderRadius: 2, overflow: 'hidden' },
  duelBar: { height: 8, borderRadius: 2 },
})
