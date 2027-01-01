import React, { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { getSignedCentury } from '@/src/entities/event/event-century'
import { EventListRow } from '@/src/entities/event/event-list-row'
import { nationRecordsApi, qk } from '@/src/shared/api/endpoints'
import type {
  DemographicRow,
  NationElection,
  NationScope,
} from '@/src/shared/api/nation-records.types'
import type { EventItem } from '@/src/shared/api/types'
import { sortByStart } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { ColumnChart } from '@/src/shared/ui/column-chart'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { RowGroup } from '@/src/shared/ui/list-row'
import {
  countText,
  dateText,
  GOVERNMENT_FORMS,
  isoParts,
  joinDots,
  moneyText,
  sortByDate,
  tenureGroup,
  tenureStart,
} from './nation.lib'
import { systemStart } from './nation-records'
import { NationSection, tenureRow } from './nation-rows'
import { FactLines } from './record-peek'
import { useNationList } from './use-nation-list'

const PER_ROW = 4
/** 끝난 때를 빠뜨린 옛 기록을 '지금'이라고 말하지 않게 */
const NOW_WITHIN_YEARS = 30
const KEY_EVENTS = 6
const KEY_EVENTS_PER_CENTURY = 2
const KEY_EVENT_FROM = 12
const EVENT_ROW_INDENT = 48
const POPULATION_COLUMNS = 7

const TURNING_TYPES: ReadonlySet<string> = new Set([
  'WAR',
  'REVOLUTION',
  'COUP',
  'INDEPENDENCE',
  'FOUNDING',
  'REFORM',
])

export type NationTab = 'politics' | 'events' | 'persons' | 'defense' | 'living'

/** 나라의 길을 바꾼 일 몇 가지 — 한 시대에 몰리지 않게 고른다 */
function pickKeyEvents(events: readonly EventItem[]): EventItem[] {
  if (events.length < KEY_EVENT_FROM) return []
  const weigh = (eventItem: EventItem) =>
    (TURNING_TYPES.has(eventItem.type ?? '') ? 4 : 0) +
    (eventItem.kind === 'COLLECTION' ? 3 : 0) +
    (eventItem.parentEventId ? 0 : 1) +
    (eventItem.thumbnail ? 1 : 0) +
    Math.min(3, (eventItem.relatedCountries?.length ?? 0) / 2)
  const perCentury = new Map<number, number>()
  const picked: EventItem[] = []
  for (const { eventItem } of events
    .map((item) => ({ eventItem: item, weight: weigh(item) }))
    .filter(({ weight }) => weight >= 4)
    .sort((left, right) => right.weight - left.weight)) {
    const century = getSignedCentury(eventItem)
    if (century === null) continue
    const used = perCentury.get(century) ?? 0
    if (used >= KEY_EVENTS_PER_CENTURY) continue
    perCentury.set(century, used + 1)
    picked.push(eventItem)
    if (picked.length === KEY_EVENTS) break
  }
  return sortByStart(picked)
}

/** 처음과 끝을 넣고 그 사이를 고르게 집는다 */
function spread<Item>(items: readonly Item[], count: number): Item[] {
  if (items.length <= count) return [...items]
  const step = (items.length - 1) / (count - 1)
  return Array.from({ length: count }, (_unused, index) => items[Math.round(index * step)])
}

/** 가장 최근 선거에서 자리가 어떻게 나뉘었는지 한 줄 띠로 */
function LatestElection({
  election,
  onPress,
}: {
  election: NationElection
  onPress: () => void
}) {
  const { colors } = useTheme()
  const query = useQuery({
    queryKey: qk.nationRecords.of(election.id, 'election'),
    queryFn: () => nationRecordsApi.election(election.id),
  })
  const rows = (query.data?.partyResults ?? [])
    .filter((row) => row.seatsWon)
    .sort((left, right) => right.seatsWon! - left.seatsWon!)
  if (rows.length === 0) return null
  const shown = rows.slice(0, 4)
  const restSeats = rows.slice(4).reduce((sum, row) => sum + row.seatsWon!, 0)
  const unknownSeats =
    (election.totalSeats ?? 0) - rows.reduce((sum, row) => sum + row.seatsWon!, 0)
  const greys = [
    colors.brand.primary,
    colors.text.secondary,
    colors.text.muted,
    colors.brand.primaryBorder,
  ]
  const parts = [
    ...shown.map((row, index) => ({
      key: row.id,
      name: row.party?.name ?? '이름 모를 정당',
      seats: row.seatsWon!,
      color: row.party?.brandColor ?? greys[index],
    })),
    ...(restSeats > 0
      ? [
          {
            key: 'rest',
            name: `그 밖의 ${rows.length - 4}곳`,
            seats: restSeats,
            color: colors.border.strong,
          },
        ]
      : []),
    ...(unknownSeats > 0
      ? [
          {
            key: 'unknown',
            name: '아직 안 적힌 자리',
            seats: unknownSeats,
            color: colors.bg.subtle,
          },
        ]
      : []),
  ]
  return (
    <DetailSection icon="checkbox-outline" title="가장 최근 선거">
      <Pressable
        accessibilityRole="button"
        accessibilityHint="정치 탭에서 자세히 보기"
        onPress={onPress}
        style={({ pressed }) => [styles.election, { opacity: pressed ? 0.6 : 1 }]}
      >
        <View>
          <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
            {keepWords(election.name)}
          </Text>
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {joinDots(
              dateText(isoParts(election.pollDate)),
              Boolean(election.voterTurnoutPercent) &&
                `투표율 ${Number(election.voterTurnoutPercent)}%`,
            )}
          </Text>
        </View>
        <View style={styles.seats}>
          {parts.map((part) => (
            <View key={part.key} style={{ flex: part.seats, backgroundColor: part.color }} />
          ))}
        </View>
        <View style={styles.legend}>
          {parts.map((part) => (
            <View key={part.key} style={styles.legendRow}>
              <View style={[styles.dot, { backgroundColor: part.color }]} />
              <Text style={[Typography.bodyMd, styles.flex, { color: colors.text.primary }]}>
                {keepWords(part.name)}
              </Text>
              <Text style={[Typography.bodyMd, styles.tabular, { color: colors.text.muted }]}>
                {part.seats.toLocaleString()}석
              </Text>
            </View>
          ))}
        </View>
      </Pressable>
    </DetailSection>
  )
}

/** 나라 대시보드 — 누가 이끄는지, 무엇이 적혀 있는지, 언제 무슨 일이 컸는지 */
export function GlanceSection({
  scope,
  events,
  personCount,
  onOpenTab,
  onOpenCentury,
}: {
  scope: NationScope
  events: readonly EventItem[]
  personCount: number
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
  const trades = useNationList(scope.id, 'trades', () => nationRecordsApi.trades(scope))
  const demographics = useNationList(
    scope.id,
    'demographics',
    () => nationRecordsApi.demographics(scope.id),
    !scope.isHistorical,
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
  const latestElection = sortByDate(
    elections.items,
    (election) => isoParts(election.pollDate),
    true,
  )[0]

  const centuries = useMemo(() => {
    const counts = new Map<number, number>()
    for (const event of events) {
      const century = getSignedCentury(event)
      if (century !== null) counts.set(century, (counts.get(century) ?? 0) + 1)
    }
    return [...counts.entries()].sort((left, right) => left[0] - right[0])
  }, [events])
  const keyEvents = useMemo(() => pickKeyEvents(events), [events])

  const peopleYears = demographics.items
    .filter((row): row is DemographicRow & { population: string } => Boolean(row.population))
    .sort((left, right) => left.year - right.year)
  const trade = sortByDate(
    trades.items.filter((item) => item.exportValueNormalized || item.importValueNormalized),
    (item) => ({ era: item.era, year: item.year }),
    true,
  )[0]

  const counts = (
    [
      { label: '사건', count: events.length, tab: 'events' },
      { label: '인물', count: personCount, tab: 'persons' },
      { label: '이끈 사람', count: leaders.length, tab: 'politics' },
      { label: '정당', count: parties.items.length, tab: 'politics' },
      { label: '선거', count: elections.items.length, tab: 'politics' },
      { label: '법령', count: laws.items.length, tab: 'politics' },
      { label: '기관', count: departments.items.length, tab: 'politics' },
      { label: '조약', count: treaties.items.length, tab: 'defense' },
      { label: '부대', count: units.items.length, tab: 'defense' },
      { label: '기업·단체', count: organizations.items.length, tab: 'living' },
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
          <View>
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
          <ColumnChart
            columns={centuries.map(([century, count]) => ({
              key: String(century),
              label: century < 0 ? `전 ${-century}세기` : `${century}세기`,
              value: count,
              text: count.toLocaleString(),
              accessibilityLabel: `${century < 0 ? `기원전 ${-century}` : century}세기 사건 ${count}건 보기`,
            }))}
            onPress={(key) => onOpenCentury(Number(key))}
          />
        </DetailSection>
      ) : null}
      {keyEvents.length > 1 ? (
        <DetailSection icon="flag-outline" title="굵직한 사건">
          <RowGroup
            items={keyEvents}
            keyOf={(eventItem) => eventItem.id}
            dividerIndent={EVENT_ROW_INDENT}
            renderRow={(eventItem) => <EventListRow event={eventItem} />}
          />
        </DetailSection>
      ) : null}
      {latestElection ? (
        <LatestElection
          key={latestElection.id}
          election={latestElection}
          onPress={() => {
            haptics.selection()
            onOpenTab('politics')
          }}
        />
      ) : null}
      {peopleYears.length > 1 || trade ? (
        <DetailSection icon="wallet-outline" title="살림 형편">
          {peopleYears.length > 1 ? (
            <View style={styles.people}>
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                사람 수(백만 명)
              </Text>
              <ColumnChart
                columns={spread(peopleYears, POPULATION_COLUMNS).map((row) => ({
                  key: String(row.year),
                  label: String(row.year),
                  value: Number(row.population),
                  text: (Number(row.population) / 1e6).toLocaleString(undefined, {
                    maximumFractionDigits: 1,
                  }),
                  accessibilityLabel: `${row.year}년 인구 ${countText(Number(row.population))}명`,
                }))}
                selectedKey={String(peopleYears[peopleYears.length - 1].year)}
                onPress={() => onOpenTab('living')}
              />
            </View>
          ) : null}
          {trade ? (
            <FactLines
              facts={[
                {
                  label: `${trade.year}년 수출`,
                  value:
                    trade.exportValueNormalized &&
                    moneyText(trade.exportValueNormalized, trade.currencyCode),
                },
                {
                  label: `${trade.year}년 수입`,
                  value:
                    trade.importValueNormalized &&
                    moneyText(trade.importValueNormalized, trade.currencyCode),
                },
              ].map((fact) => ({ ...fact, value: fact.value || null }))}
            />
          ) : null}
        </DetailSection>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  gridRow: { flexDirection: 'row' },
  cell: { flex: 1, paddingVertical: 7, gap: 1 },
  count: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  people: { gap: 10 },
  election: { gap: 12 },
  seats: { flexDirection: 'row', height: 14, gap: 2, borderRadius: 7, overflow: 'hidden' },
  legend: { gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  dot: { width: 9, height: 9, borderRadius: 5 },
})
