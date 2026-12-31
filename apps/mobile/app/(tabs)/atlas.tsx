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
import { formatStructuredDate } from '@/src/shared/lib/date'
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
import { ListRow, RowDivider } from '@/src/shared/ui/list-row'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type AtlasSegment = 'modern' | 'historical' | 'dynasty'

const ENTITY_KIND_LABELS: Record<string, string> = {
  STATE: '주권국',
  REGIME: '정권·체제',
  PERIOD: '역사 시대',
}

/** 끝을 모르면 '현재까지'라고 단정하지 않고 '부터'로만 적는다 */
function formatSpan(start: string | null, end: string | null): string {
  if (start && !end) return `${start}부터`
  return `${start ?? '?'} – ${end ?? '?'}`
}

export default function AtlasTabScreen() {
  const { colors } = useTheme()

  const [segment, setSegment] = useState<AtlasSegment>('modern')
  const [query, setQuery] = useState('')
  const [histKind, setHistKind] = useState<string | undefined>(undefined)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const modernQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: segment === 'modern',
  })

  const historicalQuery = useQuery({
    queryKey: qk.historicalCountries.list(histKind),
    queryFn: () => historicalCountriesApi.getAll(histKind),
    enabled: segment === 'historical',
  })

  const dynastiesQuery = useQuery({
    queryKey: qk.dynasties.list(),
    queryFn: () => dynastiesApi.getAll(),
    enabled: segment === 'dynasty',
  })

  const q = query.trim().toLowerCase()

  const modernItems = useMemo(() => {
    const raw = modernQuery.data ?? []
    if (!q) return raw
    return raw.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.fullName ?? '').toLowerCase().includes(q) ||
        (c.capital ?? '').toLowerCase().includes(q) ||
        (c.isoCode ?? '').toLowerCase().includes(q),
    )
  }, [modernQuery.data, q])

  const historicalItems = useMemo(() => {
    const raw = historicalQuery.data ?? []
    if (!q) return raw
    return raw.filter(
      (hc) =>
        hc.name.toLowerCase().includes(q) ||
        (hc.enName ?? '').toLowerCase().includes(q) ||
        (hc.description ?? '').toLowerCase().includes(q),
    )
  }, [historicalQuery.data, q])

  const dynastyItems = useMemo(() => {
    const raw = dynastiesQuery.data ?? []
    if (!q) return raw
    return raw.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.originPlace ?? '').toLowerCase().includes(q) ||
        (d.motto ?? '').toLowerCase().includes(q),
    )
  }, [dynastiesQuery.data, q])

  const activeQuery =
    segment === 'modern'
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
            국가 아카이브
          </Text>
          <Text
            style={[
              Typography.micro,
              { color: colors.text.muted, fontWeight: '500' },
            ]}
          >
            {activeQuery.isLoading
              ? '불러오는 중'
              : segment === 'modern'
                ? `${modernItems.length.toLocaleString()}개국`
                : segment === 'historical'
                  ? `${historicalItems.length.toLocaleString()}개국`
                  : `${dynastyItems.length.toLocaleString()}개 가문`}
          </Text>
        </View>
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
              { key: 'modern', label: '현대 국가' },
              { key: 'historical', label: '역사 국가' },
              { key: 'dynasty', label: '왕조·가문' },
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
            segment === 'modern'
              ? '국가명, 수도, ISO 코드 검색'
              : segment === 'historical'
                ? '역사 국가, 영문명 검색'
                : '왕조·가문명, 본관 검색'
          }
        />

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

      {activeQuery.isLoading ? (
        <LoadingState label="목록을 불러오는 중..." />
      ) : activeQuery.isError ? (
        <ErrorState error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />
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
              ionicon="flag-outline"
              title="등록된 현대 국가가 없습니다"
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
              meta={
                [
                  item.capital ? `수도 ${item.capital}` : null,
                  item.isoCode,
                  item.historicalCountries?.length
                    ? `옛 나라 ${item.historicalCountries.length}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || item.fullName
              }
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
              ionicon="hourglass-outline"
              title="일치하는 역사 국가가 없습니다"
            />
          }
          renderItem={({ item }) => {
            const start = formatStructuredDate({
              era: item.startEra,
              year: item.startYear,
              precision: 'year',
            })
            const end = formatStructuredDate({
              era: item.endEra,
              year: item.endYear,
              precision: 'year',
            })
            const span =
              start || end ? formatSpan(start, end) : '존속 연대 미상'
            const kindLabel =
              ENTITY_KIND_LABELS[item.entityKind ?? 'STATE'] ?? item.stateType

            return (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.thumbnailUrl}
                    name={item.name}
                    initials={item.name.slice(0, 1)}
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
              ionicon="shield-half-outline"
              title="등재된 왕조·가문이 없습니다"
            />
          }
          renderItem={({ item }) => {
            const start = formatStructuredDate({
              era: item.startEra,
              year: item.startYear,
              precision: 'year',
            })
            const end = formatStructuredDate({
              era: item.endEra,
              year: item.endYear,
              precision: 'year',
            })
            return (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.crestImageUrl || item.thumbnailUrl}
                    name={item.name}
                    initials={item.name.slice(0, 1)}
                    size={44}
                  />
                }
                title={item.name}
                meta={[
                  start || end ? formatSpan(start, end) : null,
                  `인물 ${item.memberCount}명`,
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
  listContent: {
    paddingBottom: 40,
  },
  headerText: {
    flex: 1,
  },
})
