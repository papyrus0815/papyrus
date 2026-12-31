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
import { Ionicons } from '@expo/vector-icons'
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
  HeaderIconButton,
  LoadingState,
  RailTriggerButton,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type AtlasSegment = 'modern' | 'historical' | 'dynasty'

const ENTITY_KIND_LABELS: Record<string, string> = {
  STATE: '주권국',
  REGIME: '정권·체제',
  PERIOD: '역사 시대',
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
        <Text style={[Typography.titleLg, { color: colors.text.primary, fontWeight: '800', flex: 1 }]}>
          국가 · 정치체 · 왕조
        </Text>
        <HeaderIconButton
          icon="search-outline"
          label="통합 검색"
          onPress={() => nav.toSearch()}
        />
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
              ? '국가명, 수도, ISO 코드 검색...'
              : segment === 'historical'
                ? '역사 국가, 영문명 검색...'
                : '왕조·가문명, 본관 검색...'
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
            <Pressable
              onPress={() => {
                haptics.light()
                nav.toCountryDetail(item.id)
              }}
              style={({ pressed }) => [
                styles.rowCard,
                {
                  backgroundColor: colors.bg.card,
                  borderColor: colors.border.default,
                  opacity: pressed ? 0.86 : 1,
                },
              ]}
            >
              <AvatarThumb
                uri={item.thumbnailUrl}
                emoji={item.flagEmoji}
                name={item.name}
                size={48}
                rounded={false}
              />
              <View style={styles.rowText}>
                <Text
                  numberOfLines={1}
                  style={[Typography.titleMd, { color: colors.text.primary }]}
                >
                  {item.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[Typography.caption, { color: colors.text.muted, marginTop: 2 }]}
                >
                  {[
                    item.capital ? `수도 ${item.capital}` : null,
                    item.isoCode,
                    item.historicalCountries?.length
                      ? `역사국 ${item.historicalCountries.length}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || item.fullName || '현대 주권국'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.text.muted} />
            </Pressable>
          )}
        />
      ) : segment === 'historical' ? (
        <FlatList
          data={historicalItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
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
              start || end ? `${start ?? '?'} — ${end ?? '?'}` : '존속 연대 미상'
            const kindLabel =
              ENTITY_KIND_LABELS[item.entityKind ?? 'STATE'] ?? item.stateType

            return (
              <Pressable
                onPress={() => {
                  haptics.light()
                  nav.toHistoricalCountryDetail(item.id)
                }}
                style={({ pressed }) => [
                  styles.rowCard,
                  {
                    backgroundColor: colors.bg.card,
                    borderColor: colors.border.default,
                    opacity: pressed ? 0.86 : 1,
                  },
                ]}
              >
                <AvatarThumb
                  uri={item.thumbnailUrl}
                  name={item.name}
                  size={48}
                  rounded={false}
                />
                <View style={styles.rowText}>
                  <View style={styles.inlineRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        Typography.titleMd,
                        { color: colors.text.primary, flexShrink: 1 },
                      ]}
                    >
                      {item.name}
                    </Text>
                    <View
                      style={[
                        styles.kindPill,
                        { backgroundColor: colors.bg.subtle },
                      ]}
                    >
                      <Text
                        style={[Typography.micro, { color: colors.text.secondary }]}
                      >
                        {kindLabel}
                      </Text>
                    </View>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[Typography.caption, { color: colors.text.accent, marginTop: 2 }]}
                  >
                    {span}
                    {item.enName ? ` · ${item.enName}` : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text.muted} />
              </Pressable>
            )
          }}
        />
      ) : (
        <FlatList
          data={dynastyItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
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
              <Pressable
                onPress={() => {
                  haptics.light()
                  nav.toDynastyDetail(item.id)
                }}
                style={({ pressed }) => [
                  styles.rowCard,
                  {
                    backgroundColor: colors.bg.card,
                    borderColor: colors.border.default,
                    opacity: pressed ? 0.86 : 1,
                  },
                ]}
              >
                <AvatarThumb
                  uri={item.crestImageUrl || item.thumbnailUrl}
                  name={item.name}
                  size={48}
                />
                <View style={styles.rowText}>
                  <Text
                    numberOfLines={1}
                    style={[Typography.titleMd, { color: colors.text.primary }]}
                  >
                    {item.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[Typography.caption, { color: colors.text.accent, marginTop: 2 }]}
                  >
                    {[
                      start || end ? `${start ?? '?'} ~ ${end ?? '현재'}` : null,
                      item.originPlace,
                      `인물 ${item.memberCount}명`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text.muted} />
              </Pressable>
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
    paddingHorizontal: Space.lg,
    paddingTop: Space.xs,
    paddingBottom: 40,
    gap: Space.sm,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.lg,
    borderWidth: 1,
    gap: Space.md,
  },
  rowText: {
    flex: 1,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kindPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
})
