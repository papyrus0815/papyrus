import React, { useEffect, useMemo, useState } from 'react'
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { qk, searchApi } from '@/src/shared/api/endpoints'
import type { EntitySearchItem } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { ListRow, RowDivider } from '@/src/shared/ui/list-row'
import {
  AvatarThumb,
  EmptyState,
  LoadingState,
  ScreenHeader,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type SearchCategoryFilter = 'all' | 'event' | 'person' | 'polity' | 'dynasty'

const TYPE_META: Record<
  EntitySearchItem['type'],
  {
    label: string
    navigable: boolean
    group: SearchCategoryFilter
    /** 얼굴이나 문장이 없는 것은 글자 대신 그림으로 보인다 */
    icon?: keyof typeof Ionicons.glyphMap
  }
> = {
  event: { label: '사건', navigable: true, group: 'event', icon: 'book-outline' },
  person: { label: '인물', navigable: true, group: 'person' },
  country: { label: '현대국가', navigable: true, group: 'polity' },
  historicalCountry: { label: '역사국가', navigable: true, group: 'polity' },
  dynasty: { label: '왕조·가문', navigable: true, group: 'dynasty' },
  company: { label: '기업', navigable: false, group: 'all', icon: 'storefront-outline' },
  organization: { label: '조직', navigable: false, group: 'all', icon: 'business-outline' },
  militaryUnit: { label: '부대', navigable: false, group: 'all', icon: 'shield-outline' },
  politicalParty: { label: '정당', navigable: true, group: 'polity', icon: 'megaphone-outline' },
  personGroup: { label: '인물집단', navigable: false, group: 'person', icon: 'people-outline' },
}

export default function GlobalSearchScreen() {
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ q?: string }>()

  const [query, setQuery] = useState(params.q ?? '')
  const [debounced, setDebounced] = useState(params.q ?? '')
  const [categoryFilter, setCategoryFilter] =
    useState<SearchCategoryFilter>('all')

  const recentQueries = useBookmarkStore((state) => state.recentQueries)
  const addSearchQuery = useBookmarkStore((state) => state.addSearchQuery)
  const removeSearchQuery = useBookmarkStore((state) => state.removeSearchQuery)
  const clearSearchHistory = useBookmarkStore(
    (state) => state.clearSearchHistory,
  )

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 240)
    return () => clearTimeout(timer)
  }, [query])

  const searchQuery = useQuery({
    queryKey: qk.search(debounced),
    queryFn: () => searchApi.global(debounced),
    enabled: debounced.length >= 1,
  })

  const rawResults = useMemo(
    () => searchQuery.data ?? [],
    [searchQuery.data],
  )

  const categoryCounts = useMemo(() => {
    const counts: Record<SearchCategoryFilter, number> = {
      all: rawResults.length,
      event: 0,
      person: 0,
      polity: 0,
      dynasty: 0,
    }
    for (const item of rawResults) {
      const grp = TYPE_META[item.type]?.group
      if (grp && grp !== 'all') {
        counts[grp] += 1
      }
    }
    return counts
  }, [rawResults])

  const filteredResults = useMemo(() => {
    if (categoryFilter === 'all') return rawResults
    return rawResults.filter(
      (item) => TYPE_META[item.type]?.group === categoryFilter,
    )
  }, [rawResults, categoryFilter])

  const handleSelectItem = (item: EntitySearchItem) => {
    addSearchQuery(debounced)
    if (item.type === 'event') nav.toEventDetail(item.id)
    else if (item.type === 'person') nav.toPersonDetail(item.id)
    else if (item.type === 'country') nav.toCountryDetail(item.id)
    else if (item.type === 'historicalCountry')
      nav.toHistoricalCountryDetail(item.id)
    else if (item.type === 'dynasty') nav.toDynastyDetail(item.id)
    else if (item.type === 'politicalParty' && item.countryId)
      nav.toCountryDetail(item.countryId)
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="통합 검색"
        backIcon="close"
        onBack={() => nav.back()}
      />

      <View style={styles.searchBoxWrap}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="인물, 사건, 국가, 왕조 검색"
          autoFocus
          onSubmitEditing={() => {
            if (query.trim()) addSearchQuery(query.trim())
          }}
        />

        {debounced.length > 0 && rawResults.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterTabsRow}
          >
            {(
              [
                { key: 'all', label: '전체' },
                { key: 'event', label: '사건' },
                { key: 'person', label: '인물' },
                { key: 'polity', label: '국가·정치체' },
                { key: 'dynasty', label: '왕조' },
              ] as const
            ).map((tab) => {
              const count = categoryCounts[tab.key]
              if (tab.key !== 'all' && count === 0) return null
              const active = categoryFilter === tab.key
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    haptics.selection()
                    setCategoryFilter(tab.key)
                  }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active
                        ? colors.brand.primary
                        : colors.bg.elevated,
                      borderColor: active
                        ? colors.brand.primary
                        : colors.border.default,
                    },
                  ]}
                >
                  <Text
                    style={[
                      Typography.caption,
                      {
                        color: active ? '#FFFFFF' : colors.text.secondary,
                        fontWeight: active ? '700' : '500',
                      },
                    ]}
                  >
                    {tab.label} {count}
                  </Text>
                </Pressable>
              )
            })}
          </ScrollView>
        ) : null}
      </View>

      {debounced.length === 0 ? (
        <View style={styles.historyContainer}>
          <View style={styles.historyHeader}>
            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              최근 검색어
            </Text>
            {recentQueries.length > 0 ? (
              <Pressable onPress={clearSearchHistory}>
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  전체 삭제
                </Text>
              </Pressable>
            ) : null}
          </View>

          {recentQueries.length === 0 ? (
            <EmptyState
              ionicon="compass-outline"
              title="검색어를 입력해 보세요"
              description="사건명, 인물 이름, 국가, 왕조를 한 번에 가로질러 탐색합니다."
            />
          ) : (
            <View style={styles.chipGrid}>
              {recentQueries.map((rq) => (
                <View
                  key={rq}
                  style={[
                    styles.historyChip,
                    {
                      backgroundColor: colors.bg.card,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  <Pressable onPress={() => setQuery(rq)}>
                    <Text
                      style={[Typography.caption, { color: colors.text.primary }]}
                    >
                      {rq}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => removeSearchQuery(rq)} hitSlop={8}>
                    <Ionicons name="close" size={14} color={colors.text.muted} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : searchQuery.isLoading ? (
        <LoadingState label="기록을 찾고 있어요" />
      ) : (
        <FlatList
          data={filteredResults}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              ionicon="search-outline"
              title={`'${debounced}' 검색 결과가 없습니다`}
            />
          }
          ItemSeparatorComponent={RowDivider}
          renderItem={({ item }) => {
            const meta = TYPE_META[item.type]
            return (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.imageUrl}
                    name={item.name}
                    icon={meta?.icon}
                    size={44}
                    rounded={
                      item.type !== 'country' && item.type !== 'historicalCountry'
                    }
                  />
                }
                title={item.name}
                titleLines={2}
                meta={[meta?.label ?? item.type, item.subtitle]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={meta?.navigable ? () => handleSelectItem(item) : undefined}
              />
            )
          }}
        />
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchBoxWrap: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.sm,
    paddingBottom: Space.sm,
    gap: 8,
  },
  filterTabsRow: {
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  historyContainer: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    gap: Space.md,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  historyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  listContent: {
    paddingTop: Space.xs,
    paddingBottom: 40,
  },
})
