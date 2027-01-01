import React, { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { getSignedCentury } from '@/src/entities/event/event-century'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type { NationScope } from '@/src/shared/api/nation-records.types'
import type { EventItem } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { formatCenturyLabel } from '@/src/widgets/events-list/century-sheet'
import { GOVERNMENT_FORMS, sortByDate, tenureGroup, tenureStart } from './nation.lib'
import { systemStart } from './nation-records'
import { NationSection, tenureRow } from './nation-rows'
import { FactLines } from './record-peek'
import { useNationList } from './use-nation-list'

const PER_ROW = 3
/** 끝난 때를 빠뜨린 옛 기록을 '지금'이라고 말하지 않게 */
const NOW_WITHIN_YEARS = 30

export type NationTab = 'politics' | 'events' | 'persons' | 'defense' | 'living'

/** 개요 맨 위 — 지금 누가 이끄는지, 무엇이 얼마나 적혀 있는지 */
export function GlanceSection({
  scope,
  events,
  onOpenTab,
  onOpenCentury,
}: {
  scope: NationScope
  events: readonly EventItem[]
  onOpenTab: (tab: NationTab) => void
  onOpenCentury: (century: number) => void
}) {
  const { colors } = useTheme()
  const tenures = useNationList(scope.id, 'tenures', () => nationRecordsApi.tenures(scope))
  const systems = useNationList(scope.id, 'systems', () =>
    nationRecordsApi.politicalSystems(scope),
  )
  const parties = useNationList(scope.id, 'parties', () => nationRecordsApi.parties(scope))
  const elections = useNationList(scope.id, 'elections', () =>
    nationRecordsApi.elections(scope),
  )
  const laws = useNationList(scope.id, 'laws', () => nationRecordsApi.laws(scope))
  const departments = useNationList(scope.id, 'departments', () =>
    nationRecordsApi.departments(scope),
  )
  const treaties = useNationList(scope.id, 'treaties', () => nationRecordsApi.treaties(scope))
  const units = useNationList(scope.id, 'units', () => nationRecordsApi.units(scope))
  const organizations = useNationList(scope.id, 'organizations', () =>
    nationRecordsApi.organizations(scope),
  )

  const leaders = tenures.items.filter((tenure) => tenureGroup(tenure) === 'leader')
  const thisYear = new Date().getFullYear()
  const current = scope.isHistorical
    ? []
    : sortByDate(leaders, tenureStart, true).filter((tenure) => {
        const start = tenureStart(tenure)
        return (
          !tenure.endYear &&
          !tenure.endDate &&
          start?.era !== 'BC' &&
          (start?.year ?? 0) >= thisYear - NOW_WITHIN_YEARS
        )
      })
  const system = scope.isHistorical
    ? null
    : (systems.items.find((item) => item.isCurrent) ??
      sortByDate(systems.items, systemStart, true).find((item) => !item.endYear))

  const centuries = useMemo(() => {
    const counts = new Map<number, number>()
    for (const event of events) {
      const century = getSignedCentury(event)
      if (century !== null) counts.set(century, (counts.get(century) ?? 0) + 1)
    }
    return [...counts.entries()].sort((left, right) => left[0] - right[0])
  }, [events])
  const most = Math.max(1, ...centuries.map(([, count]) => count))

  const counts = (
    [
      { label: '이끈 사람', count: leaders.length, tab: 'politics' },
      { label: '정당', count: parties.items.length, tab: 'politics' },
      { label: '선거', count: elections.items.length, tab: 'politics' },
      { label: '법령', count: laws.items.length, tab: 'politics' },
      { label: '기관', count: departments.items.length, tab: 'politics' },
      { label: '조약', count: treaties.items.length, tab: 'defense' },
      { label: '부대', count: units.items.length, tab: 'defense' },
      { label: '기업과 단체', count: organizations.items.length, tab: 'living' },
    ] as const
  ).filter((item) => item.count > 0)
  const countRows = Array.from({ length: Math.ceil(counts.length / PER_ROW) }, (_unused, row) =>
    counts.slice(row * PER_ROW, (row + 1) * PER_ROW),
  )

  return (
    <>
      <NationSection
        icon="ribbon-outline"
        title="지금 이끄는 사람"
        rows={current.map((tenure) => tenureRow(tenure, false))}
      />
      {counts.length > 0 || system ? (
        <DetailSection icon="albums-outline" title="적힌 기록">
          {system?.governmentForm ? (
            <FactLines
              facts={[
                { label: '다스리는 법', value: GOVERNMENT_FORMS[system.governmentForm] },
              ]}
            />
          ) : null}
          <View style={styles.grid}>
            {countRows.map((row) => (
              <View key={row[0].label} style={styles.gridRow}>
                {row.map((item) => (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label} ${item.count}건 보기`}
                    onPress={() => {
                      haptics.selection()
                      onOpenTab(item.tab)
                    }}
                    style={({ pressed }) => [styles.cell, { opacity: pressed ? 0.5 : 1 }]}
                  >
                    <Text style={[styles.count, { color: colors.text.primary }]}>
                      {item.count.toLocaleString()}
                    </Text>
                    <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
                {/* 마지막 줄이 모자라도 칸이 넓어지지 않게 */}
                {Array.from({ length: PER_ROW - row.length }, (_unused, index) => (
                  <View key={index} style={styles.cell} />
                ))}
              </View>
            ))}
          </View>
        </DetailSection>
      ) : null}
      {centuries.length > 1 ? (
        <DetailSection icon="bar-chart-outline" title="언제 일이 많았나">
          <View>
            {centuries.map(([century, count]) => (
              <Pressable
                key={century}
                accessibilityRole="button"
                accessibilityLabel={`${formatCenturyLabel(century)} 사건 ${count}건 보기`}
                onPress={() => {
                  haptics.selection()
                  onOpenCentury(century)
                }}
                style={({ pressed }) => [styles.century, { opacity: pressed ? 0.5 : 1 }]}
              >
                <Text
                  style={[Typography.bodyMd, styles.centuryName, { color: colors.text.secondary }]}
                >
                  {formatCenturyLabel(century)}
                </Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      {
                        width: `${Math.max(2, (count / most) * 100)}%`,
                        backgroundColor: colors.brand.primary,
                      },
                    ]}
                  />
                </View>
                <Text style={[Typography.bodySm, styles.number, { color: colors.text.muted }]}>
                  {count}
                </Text>
              </Pressable>
            ))}
          </View>
        </DetailSection>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  grid: { gap: 4 },
  gridRow: { flexDirection: 'row' },
  cell: { flex: 1, paddingVertical: 8, gap: 1 },
  count: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  century: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 34 },
  centuryName: { width: 84, fontVariant: ['tabular-nums'] },
  track: { flex: 1 },
  bar: { height: 8, borderRadius: Radii.pill },
  number: { width: 32, textAlign: 'right', fontVariant: ['tabular-nums'] },
})
