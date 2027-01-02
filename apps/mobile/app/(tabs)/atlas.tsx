import React, { useMemo, useState } from 'react'
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useQuery } from '@tanstack/react-query'
import {
  countriesApi,
  dynastiesApi,
  historicalCountriesApi,
  qk,
} from '@/src/shared/api/endpoints'
import type { Country, Dynasty } from '@/src/shared/api/types'
import { formatEraSpan, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  LoadingState,
  RailTriggerButton,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { ListRow, RowDivider } from '@/src/shared/ui/list-row'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { SideScroll } from '@/src/shared/ui/side-scroll'
import { isNation, wasThereIn } from '@/src/widgets/atlas/atlas.lib'
import { AtlasDashboard, type AtlasList } from '@/src/widgets/atlas/atlas-dashboard'
import { countText } from '@/src/widgets/country-detail/nation.lib'
import { DynastySheet } from '@/src/widgets/dynasty-detail/dynasty-sheets'
import { formatCenturyLabel } from '@/src/widgets/events-list/century-sheet'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type AtlasSegment = 'dashboard' | AtlasList
type ModernOrder = 'name' | 'people' | 'area' | 'past'
type DynastyOrder = 'name' | 'members' | 'oldest' | 'longest'

const ENTITY_KIND_LABELS: Record<string, string> = {
  STATE: '주권국',
  REGIME: '정권·체제',
  PERIOD: '역사 시대',
  PEOPLE: '민족',
}

const MODERN_ORDERS: { key: ModernOrder; label: string }[] = [
  { key: 'name', label: '가나다순' },
  { key: 'people', label: '사람 많은 순' },
  { key: 'area', label: '넓은 순' },
  { key: 'past', label: '옛 나라 많은 순' },
]

const DYNASTY_ORDERS: { key: DynastyOrder; label: string }[] = [
  { key: 'name', label: '가나다순' },
  { key: 'members', label: '사람 많은 순' },
  { key: 'oldest', label: '오래된 순' },
  { key: 'longest', label: '오래 이어진 순' },
]

/** 작을수록 앞에 선다. 모르는 가문은 맨 뒤 */
const dynastyRank = (dynasty: Dynasty, order: DynastyOrder) => {
  if (order === 'members') return -dynasty.memberCount
  const start = toSignedYear(dynasty.startEra, dynasty.startYear)
  const end = toSignedYear(dynasty.endEra, dynasty.endYear)
  if (order === 'oldest') return start ?? Number.MAX_SAFE_INTEGER
  return start !== null && end !== null ? start - end : Number.MAX_SAFE_INTEGER
}

const orderValue = (country: Country, order: ModernOrder) =>
  order === 'people'
    ? Number(country.population ?? 0)
    : order === 'area'
      ? Number(country.areaSqKm ?? 0)
      : (country.historicalCountries?.length ?? 0)

/** 늘어놓은 까닭이 줄에서 보이게, 고른 차례의 수를 적는다 */
const modernMeta = (country: Country, order: ModernOrder) => {
  const people = Number(country.population ?? 0)
  const area = Number(country.areaSqKm ?? 0)
  const past = country.historicalCountries?.length ?? 0
  return [
    order === 'name' && country.capital ? `수도 ${country.capital}` : null,
    order === 'area'
      ? area > 0 && `${Math.round(area).toLocaleString()} km²`
      : people > 0 && `${countText(people)}명`,
    past > 0 && `옛 나라 ${past}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** 이름이 맞는 것을 설명에만 나오는 것보다 앞에 둔다 */
const nameFirst = <Item extends { name: string }>(items: Item[], wanted: string) => {
  const rank = ({ name }: Item) => {
    const at = name.toLowerCase().indexOf(wanted)
    return at === 0 ? 0 : at > 0 ? 1 : 2
  }
  return items.sort((left, right) => rank(left) - rank(right))
}

export default function AtlasTabScreen() {
  const { colors } = useTheme()

  const [segment, setSegment] = useState<AtlasSegment>('dashboard')
  const [query, setQuery] = useState('')
  const [histKind, setHistKind] = useState<string | undefined>(undefined)
  const [order, setOrder] = useState<ModernOrder>('name')
  const [dynastyOrder, setDynastyOrder] = useState<DynastyOrder>('name')
  const [addingDynasty, setAddingDynasty] = useState(false)
  const [century, setCentury] = useState<number | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const modernQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: segment === 'modern' || segment === 'dashboard',
  })

  const historicalQuery = useQuery({
    queryKey: qk.historicalCountries.list(segment === 'historical' ? histKind : undefined),
    queryFn: () =>
      historicalCountriesApi.getAll(segment === 'historical' ? histKind : undefined),
    enabled: segment === 'historical' || segment === 'dashboard',
  })

  const dynastiesQuery = useQuery({
    queryKey: qk.dynasties.list(),
    queryFn: () => dynastiesApi.getAll(),
    enabled: segment === 'dynasty' || segment === 'dashboard',
  })

  const q = query.trim().toLowerCase()

  const modernItems = useMemo(() => {
    const all = modernQuery.data ?? []
    const raw =
      order === 'name'
        ? all
        : [...all].sort((left, right) => orderValue(right, order) - orderValue(left, order))
    if (!q) return raw
    return nameFirst(raw.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.fullName ?? '').toLowerCase().includes(q) ||
        (c.capital ?? '').toLowerCase().includes(q) ||
        (c.isoCode ?? '').toLowerCase().includes(q),
    ), q)
  }, [modernQuery.data, order, q])

  const historicalItems = useMemo(() => {
    const raw = (historicalQuery.data ?? []).filter(
      (nation) =>
        segment !== 'historical' ||
        century === null ||
        (isNation(nation) && wasThereIn(nation, century)),
    )
    if (!q) return raw
    return nameFirst(raw.filter(
      (hc) =>
        hc.name.toLowerCase().includes(q) ||
        (hc.enName ?? '').toLowerCase().includes(q) ||
        (hc.description ?? '').toLowerCase().includes(q),
    ), q)
  }, [century, historicalQuery.data, q, segment])

  const dynastyItems = useMemo(() => {
    const all = dynastiesQuery.data ?? []
    const raw =
      dynastyOrder === 'name'
        ? all
        : [...all].sort(
            (left, right) =>
              dynastyRank(left, dynastyOrder) - dynastyRank(right, dynastyOrder),
          )
    if (!q) return raw
    return nameFirst(raw.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.originPlace ?? '').toLowerCase().includes(q) ||
        (d.motto ?? '').toLowerCase().includes(q),
    ), q)
  }, [dynastiesQuery.data, dynastyOrder, q])

  const activeQuery =
    segment === 'modern' || segment === 'dashboard'
      ? modernQuery
      : segment === 'historical'
        ? historicalQuery
        : dynastiesQuery

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.header}>
        <RailTriggerButton onPress={() => setDrawerOpen(true)} />
        <View style={styles.headerText}>
          <Text
            style={[
              Typography.titleLg,
              { color: colors.text.primary, fontWeight: '800' },
            ]}
          >
            국가
          </Text>
          <Text
            style={[
              Typography.micro,
              { color: colors.text.muted, fontWeight: '500' },
            ]}
          >
            {segment === 'dashboard'
              ? '오늘날 나라와 옛 나라, 가문'
              : !activeQuery.data
                ? '–'
                : segment === 'modern'
                ? `${modernItems.length.toLocaleString()}개국`
                : segment === 'historical'
                  ? `${historicalItems.length.toLocaleString()}개국`
                  : `${dynastyItems.length.toLocaleString()}개 가문`}
          </Text>
        </View>
        {segment === 'dynasty' ? (
          <SectionAddButton label="가문 추가" onPress={() => setAddingDynasty(true)} />
        ) : null}
      </View>

      <View style={styles.controls}>
        {/* 3단 세그먼트 */}
        <View
          style={[
            styles.segmentBar,
            {
              backgroundColor: colors.bg.subtle,
              borderColor: colors.border.default,
            },
          ]}
        >
          {(
            [
              { key: 'dashboard', label: '대시보드' },
              { key: 'modern', label: '오늘날' },
              { key: 'historical', label: '옛 나라' },
              { key: 'dynasty', label: '가문' },
            ] as const
          ).map((seg) => {
            const active = segment === seg.key
            return (
              <Pressable
                key={seg.key}
                onPress={() => {
                  haptics.selection()
                  setSegment(seg.key)
                }}
                style={[
                  styles.segmentBtn,
                  active && {
                    backgroundColor: colors.bg.elevated,
                    borderWidth: 1,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: active ? colors.brand.primary : colors.text.secondary,
                      fontWeight: active ? '700' : '600',
                    },
                  ]}
                >
                  {seg.label}
                </Text>
              </Pressable>
            )
          })}
        </View>

        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={
            segment === 'dashboard'
              ? '나라와 가문을 한꺼번에 찾기'
              : segment === 'modern'
              ? '나라 이름, 수도로 찾기'
              : segment === 'historical'
                ? '옛 나라 이름으로 찾기'
                : '가문 이름, 본관으로 찾기'
          }
        />

        {segment === 'modern' ? (
          <SideScroll contentContainerStyle={styles.subChipRow}>
            {MODERN_ORDERS.map((item) => (
              <ChoiceChip
                key={item.key}
                label={item.label}
                selected={order === item.key}
                onPress={() => setOrder(item.key)}
              />
            ))}
          </SideScroll>
        ) : null}
        {segment === 'dynasty' ? (
          <SideScroll contentContainerStyle={styles.subChipRow}>
            {DYNASTY_ORDERS.map((item) => (
              <ChoiceChip
                key={item.key}
                label={item.label}
                selected={dynastyOrder === item.key}
                onPress={() => setDynastyOrder(item.key)}
              />
            ))}
          </SideScroll>
        ) : null}
        {segment === 'historical' ? (
          <View style={styles.subChipRow}>
            {(
              [
                { key: undefined, label: '전체' },
                { key: 'STATE', label: '주권국' },
                { key: 'REGIME', label: '정권·체제' },
                { key: 'PERIOD', label: '시대' },
              ] as const
            ).map((opt) => {
              const active = histKind === opt.key
              return (
                <Pressable
                  key={opt.key ?? 'ALL'}
                  onPress={() => {
                    haptics.selection()
                    setHistKind(opt.key)
                  }}
                  style={[
                    styles.subChip,
                    {
                      backgroundColor: active
                        ? colors.brand.primarySoft
                        : 'transparent',
                      borderColor: active
                        ? colors.brand.primaryBorder
                        : colors.border.hairline,
                    },
                  ]}
                >
                  <Text
                    style={[
                      Typography.micro,
                      { color: active ? colors.brand.primary : colors.text.muted },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        ) : null}
      </View>

      {segment === 'historical' && century !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${formatCenturyLabel(century)}만 보는 중. 모두 보기`}
          onPress={() => {
            haptics.selection()
            setCentury(null)
          }}
          style={[styles.centuryBar, { backgroundColor: colors.bg.subtle }]}
        >
          <Text style={[Typography.titleSm, styles.headerText, { color: colors.text.primary }]}>
            {formatCenturyLabel(century)}에 있던 나라만
          </Text>
          <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>모두 보기</Text>
        </Pressable>
      ) : null}

      {activeQuery.isLoading || (segment === 'dashboard' && historicalQuery.isLoading) ? (
        <LoadingState label="지도를 펼치고 있어요" />
      ) : activeQuery.isError ? (
        <ErrorState error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />
      ) : segment === 'dashboard' ? (
        q ? (
          <FlatList
            data={[
              ...modernItems.map((item) => ({
                kind: 'country' as const,
                id: item.id,
                name: item.name,
                imageUrl: item.thumbnailUrl,
                emoji: item.flagEmoji,
                meta: '오늘날 나라',
              })),
              ...historicalItems.map((item) => ({
                kind: 'historicalCountry' as const,
                id: item.id,
                name: item.name,
                imageUrl: item.thumbnailUrl,
                emoji: null,
                meta: ['옛 나라', formatEraSpan(item)].filter(Boolean).join(' · '),
              })),
              ...dynastyItems.map((item) => ({
                kind: 'dynasty' as const,
                id: item.id,
                name: item.name,
                imageUrl: item.crestImageUrl || item.thumbnailUrl,
                emoji: null,
                meta: ['가문', formatEraSpan(item)].filter(Boolean).join(' · '),
              })),
            ]}
            keyExtractor={(item) => `${item.kind}:${item.id}`}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={RowDivider}
            ListEmptyComponent={<EmptyState title="찾는 나라가 없어요" />}
            renderItem={({ item }) => (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.imageUrl}
                    emoji={item.emoji}
                    name={item.name}
                    size={44}
                    rounded={item.kind === 'dynasty'}
                  />
                }
                title={item.name}
                meta={item.meta}
                onPress={() => nav.toRecord(item.kind, item.id)}
              />
            )}
          />
        ) : (
          <AtlasDashboard
            modern={modernQuery.data ?? []}
            historical={historicalQuery.data ?? []}
            dynastyCount={dynastiesQuery.data?.length}
            onOpenList={(list) => {
              setCentury(null)
              setSegment(list)
            }}
            onOpenCentury={(picked) => {
              setHistKind(undefined)
              setCentury(picked)
              setSegment('historical')
            }}
          />
        )
      ) : segment === 'modern' ? (
        <FlatList
          data={modernItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={RowDivider}
          refreshControl={
            <RefreshControl
              refreshing={modernQuery.isRefetching}
              onRefresh={() => void modernQuery.refetch()}
              tintColor={colors.brand.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="찾는 나라가 없어요"
            />
          }
          renderItem={({ item }) => (
            <ListRow
              leading={
                <AvatarThumb
                  uri={item.thumbnailUrl}
                  emoji={item.flagEmoji}
                  name={item.name}
                  size={44}
                  rounded={false}
                />
              }
              title={item.name}
              meta={modernMeta(item, order) || item.fullName}
              onPress={() => nav.toCountryDetail(item.id)}
            />
          )}
        />
      ) : segment === 'historical' ? (
        <FlatList
          data={historicalItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={RowDivider}
          refreshControl={
            <RefreshControl
              refreshing={historicalQuery.isRefetching}
              onRefresh={() => void historicalQuery.refetch()}
              tintColor={colors.brand.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="찾는 옛 나라가 없어요"
            />
          }
          renderItem={({ item }) => {
            const span = formatEraSpan(item) ?? '존속 연대 미상'
            const kindLabel =
              ENTITY_KIND_LABELS[item.entityKind ?? 'STATE'] ?? item.stateType

            return (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.thumbnailUrl}
                    name={item.name}
                    size={44}
                    rounded={false}
                  />
                }
                title={item.name}
                meta={[span, kindLabel].filter(Boolean).join(' · ')}
                detail={item.enName}
                onPress={() => nav.toHistoricalCountryDetail(item.id)}
              />
            )
          }}
        />
      ) : (
        <FlatList
          data={dynastyItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={RowDivider}
          refreshControl={
            <RefreshControl
              refreshing={dynastiesQuery.isRefetching}
              onRefresh={() => void dynastiesQuery.refetch()}
              tintColor={colors.brand.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="찾는 가문이 없어요"
            />
          }
          renderItem={({ item }) => {
            return (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.crestImageUrl || item.thumbnailUrl}
                    name={item.name}
                    size={44}
                  />
                }
                title={item.name}
                meta={[
                  formatEraSpan(item),
                  item.memberCount > 0 && `인물 ${item.memberCount}명`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                detail={item.originPlace}
                onPress={() => nav.toDynastyDetail(item.id)}
              />
            )
          }}
        />
      )}
      {addingDynasty ? (
        <DynastySheet saved={null} persons={[]} onClose={() => setAddingDynasty(false)} />
      ) : null}
      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="atlas"
        onClose={() => setDrawerOpen(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
    paddingTop: 8,
    paddingBottom: Space.sm,
  },
  controls: {
    paddingHorizontal: Space.lg,
    paddingBottom: Space.sm,
    gap: Space.sm,
  },
  segmentBar: {
    flexDirection: 'row',
    borderRadius: Radii.pill,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 36,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subChipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  subChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  centuryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Space.lg,
    marginBottom: Space.sm,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: Radii.md,
  },
  listContent: {
    paddingBottom: 40,
  },
  headerText: {
    flex: 1,
  },
})
