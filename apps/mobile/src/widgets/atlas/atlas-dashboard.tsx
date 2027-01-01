import React, { useMemo, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { countEventsByNation } from '@/src/entities/event/nation-counts'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import type { Country, HistoricalCountry } from '@/src/shared/api/types'
import { formatEraSpan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav, type RecordKind } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { ColumnChart } from '@/src/shared/ui/column-chart'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup } from '@/src/shared/ui/list-row'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { RecentStrip } from '@/src/widgets/home/recent-strip'
import { centuriesOf, isNation, spanOfNation, wasThereIn } from './atlas.lib'
import { CenturyMap } from './century-map'

export type AtlasList = 'modern' | 'historical' | 'dynasty'

const NATION_KINDS: readonly RecordKind[] = ['country', 'historicalCountry']
// 홈의 통계와 같은 것을 받아 한 번만 내려받는다
const ALL_EVENTS_PARAMS = { offset: 0, limit: 'all' as const, includeSubEvents: true }
const RANK_SIZE = 6
const LONGEST_SIZE = 5
const ERA_ROWS = 5

const centuryName = (century: number) =>
  century < 0 ? `기원전 ${-century}세기` : `${century}세기`

interface RankRow {
  id: string
  name: string
  emoji?: string | null
  imageUrl?: string | null
  value: number
  text: string
  note?: string | null
  onPress: () => void
}

/** 이름과 수를 막대로 견주는 줄들 */
function RankRows({ rows }: { rows: readonly RankRow[] }) {
  const { colors } = useTheme()
  const most = Math.max(1, ...rows.map((row) => row.value))
  return (
    <View style={styles.ranks}>
      {rows.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="button"
          accessibilityLabel={`${row.name} ${row.text}`}
          onPress={() => {
            haptics.selection()
            row.onPress()
          }}
          style={({ pressed }) => [styles.rank, { opacity: pressed ? 0.5 : 1 }]}
        >
          <AvatarThumb
            uri={row.imageUrl}
            emoji={row.emoji}
            name={row.name}
            size={38}
            rounded={false}
          />
          <View style={styles.rankBody}>
            <View style={styles.rankLine}>
              <Text
                numberOfLines={1}
                style={[Typography.titleMd, styles.flex, { color: colors.text.primary }]}
              >
                {row.name}
                {row.note ? (
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    {'  '}
                    {row.note}
                  </Text>
                ) : null}
              </Text>
              <Text style={[Typography.bodyMd, styles.number, { color: colors.text.secondary }]}>
                {row.text}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.bg.subtle }]}>
              <View
                style={[
                  styles.bar,
                  {
                    width: `${(row.value / most) * 100}%`,
                    backgroundColor: colors.brand.primary,
                  },
                ]}
              />
            </View>
          </View>
        </Pressable>
      ))}
    </View>
  )
}

/** 시대를 고르면 그때 있던 나라들이 지도와 줄로 나온다 */
function ThenNations({
  nations,
  onOpenCentury,
}: {
  nations: readonly HistoricalCountry[]
  onOpenCentury: (century: number) => void
}) {
  const centuries = useMemo(
    () =>
      centuriesOf(nations).map((century) => ({
        century,
        nations: nations.filter((nation) => wasThereIn(nation, century)),
      })),
    [nations],
  )
  const [picked, setPicked] = useState<number | null>(null)
  const [focusIds, setFocusIds] = useState<ReadonlySet<string> | null>(null)
  const { colors } = useTheme()
  const busiest = centuries.reduce<(typeof centuries)[number] | null>(
    (best, item) => (best && best.nations.length >= item.nations.length ? best : item),
    null,
  )
  const shown = centuries.find((item) => item.century === picked) ?? busiest
  if (!shown) return null
  const rows = (
    focusIds ? shown.nations.filter((nation) => focusIds.has(nation.id)) : shown.nations
  )
    .map((nation) => ({ nation, span: spanOfNation(nation)! }))
    // 오래 이어진 나라가 먼저 눈에 들어오게
    .sort(
      (left, right) =>
        right.span.end - right.span.start - (left.span.end - left.span.start),
    )
    .map(({ nation }) => nation)

  return (
    <DetailSection icon="earth-outline" title="그때 어떤 나라가 있었나">
      <ColumnChart
        columns={centuries.map(({ century, nations: then }) => ({
          key: String(century),
          label: century < 0 ? `전 ${-century}세기` : `${century}세기`,
          value: then.length,
          text: String(then.length),
          accessibilityLabel: `${centuryName(century)} 나라 ${then.length}곳 보기`,
        }))}
        selectedKey={String(shown.century)}
        onPress={(key) => {
          setPicked(Number(key))
          setFocusIds(null)
        }}
      />
      <CenturyMap nations={shown.nations} focusIds={focusIds} onFocus={setFocusIds} />
      <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
        {focusIds
          ? `지도에서 고른 곳 · ${centuryName(shown.century)} ${rows.length}곳`
          : `${centuryName(shown.century)}에 있던 나라 ${rows.length}곳`}
      </Text>
      <View>
        <RowGroup
          // 시대나 자리를 바꾸면 처음부터 다시 접는다
          key={`${shown.century}-${rows[0]?.id}-${rows.length}`}
          items={focusIds ? rows : rows.slice(0, ERA_ROWS)}
          keyOf={(nation) => nation.id}
          firstVisible={ERA_ROWS}
          renderRow={(nation) => (
            <ListRow
              leading={
                <AvatarThumb
                  uri={nation.thumbnailUrl}
                  name={nation.name}
                  size={44}
                  rounded={false}
                />
              }
              title={nation.name}
              meta={formatEraSpan(nation)}
              onPress={() => nav.toHistoricalCountryDetail(nation.id)}
            />
          )}
        />
        {!focusIds && rows.length > ERA_ROWS ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection()
              onOpenCentury(shown.century)
            }}
            style={({ pressed }) => [styles.all, { opacity: pressed ? 0.5 : 1 }]}
          >
            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              {centuryName(shown.century)} 나라 모두 보기
            </Text>
          </Pressable>
        ) : null}
      </View>
    </DetailSection>
  )
}

/** 국가 탭의 첫 화면 — 어떤 나라들이 모여 있는지 */
export function AtlasDashboard({
  modern,
  historical,
  dynastyCount,
  onOpenList,
  onOpenCentury,
}: {
  modern: readonly Country[]
  historical: readonly HistoricalCountry[]
  /** 아직 모르면 undefined */
  dynastyCount: number | undefined
  onOpenList: (list: AtlasList) => void
  onOpenCentury: (century: number) => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const eventsQuery = useQuery({
    queryKey: qk.events.list(ALL_EVENTS_PARAMS),
    queryFn: () => eventsApi.getEvery(ALL_EVENTS_PARAMS),
  })
  const states = useMemo(() => historical.filter(isNation), [historical])

  const busiest = useMemo<RankRow[]>(() => {
    const counts = countEventsByNation(eventsQuery.data ?? [])
    const row = (id: string) => {
      const value = counts.get(id) ?? 0
      return { id, value, text: `${value.toLocaleString()}건` }
    }
    return [
      ...modern.map((country) => ({
        ...row(country.id),
        name: country.name,
        emoji: country.flagEmoji,
        imageUrl: country.thumbnailUrl,
        onPress: () => nav.toCountryDetail(country.id),
      })),
      ...historical.map((nation) => ({
        ...row(nation.id),
        name: nation.name,
        imageUrl: nation.thumbnailUrl,
        onPress: () => nav.toHistoricalCountryDetail(nation.id),
      })),
    ]
      .filter((item) => item.value > 0)
      .sort((left, right) => right.value - left.value)
      .slice(0, RANK_SIZE)
  }, [eventsQuery.data, historical, modern])

  const longest = useMemo<RankRow[]>(
    () =>
      states
        .flatMap((nation) => {
          const span = spanOfNation(nation)
          // 끝난 때를 모르는 나라는 길이를 잴 수 없다
          return span && !span.isOpen ? [{ nation, years: span.end - span.start }] : []
        })
        .sort((left, right) => right.years - left.years)
        .slice(0, LONGEST_SIZE)
        .map(({ nation, years }) => ({
          id: nation.id,
          name: nation.name,
          imageUrl: nation.thumbnailUrl,
          value: years,
          text: `${years.toLocaleString()}년`,
          onPress: () => nav.toHistoricalCountryDetail(nation.id),
        })),
    [states],
  )

  const totals = [
    { key: 'modern' as const, label: '오늘날 나라', count: modern.length },
    { key: 'historical' as const, label: '옛 나라', count: historical.length },
    { key: 'dynasty' as const, label: '가문', count: dynastyCount },
  ]

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.countries.all }),
      queryClient.invalidateQueries({ queryKey: qk.historicalCountries.all }),
      queryClient.invalidateQueries({ queryKey: qk.dynasties.all }),
      queryClient.invalidateQueries({ queryKey: qk.events.all }),
    ])
    setRefreshing(false)
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={colors.brand.primary}
        />
      }
    >
      <View style={styles.totals}>
        {totals.map((total) => (
          <Pressable
            key={total.key}
            accessibilityRole="button"
            accessibilityLabel={`${total.label} ${total.count ?? ''} 모두 보기`}
            onPress={() => {
              haptics.selection()
              onOpenList(total.key)
            }}
            style={({ pressed }) => [
              styles.total,
              {
                borderColor: colors.border.default,
                backgroundColor: pressed ? colors.bg.subtle : colors.bg.elevated,
              },
            ]}
          >
            <Text style={[styles.totalCount, { color: colors.text.primary }]}>
              {total.count?.toLocaleString() ?? '–'}
            </Text>
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>{total.label}</Text>
          </Pressable>
        ))}
      </View>
      <RecentStrip title="방금 본 나라" kinds={NATION_KINDS} />
      <View style={styles.cards}>
        <ThenNations nations={states} onOpenCentury={onOpenCentury} />
        <DetailSection icon="bar-chart-outline" title="사건이 많은 나라">
          {busiest.length > 0 ? (
            <RankRows rows={busiest} />
          ) : (
            <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
              {keepWords(
                eventsQuery.isLoading
                  ? '한 건씩 세고 있어요'
                  : eventsQuery.isError
                    ? '사건을 세지 못했어요. 아래로 당겨 다시 불러와 주세요.'
                    : '아직 나라가 적힌 사건이 없어요',
              )}
            </Text>
          )}
        </DetailSection>
        {longest.length > 1 ? (
          <DetailSection icon="infinite-outline" title="가장 오래 이어진 나라">
            <RankRows rows={longest} />
          </DetailSection>
        ) : null}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  number: { fontVariant: ['tabular-nums'] },
  content: { gap: 18, paddingTop: 4, paddingBottom: 40 },
  cards: { gap: 12, paddingHorizontal: Space.lg },
  totals: { flexDirection: 'row', gap: 8, paddingHorizontal: Space.lg },
  total: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  totalCount: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  ranks: { gap: 2 },
  rank: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  rankBody: { flex: 1, gap: 6 },
  rankLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  all: { alignItems: 'center', paddingTop: 12, paddingBottom: 2 },
})
