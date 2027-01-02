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
import { useRecentStore } from '@/src/entities/recent/recent-store'
import { RecordThumb } from '@/src/entities/recent/record-thumb'
import { personsApi, qk, searchApi } from '@/src/shared/api/endpoints'
import type { EntitySearchItem } from '@/src/shared/api/types'
import { describePerson } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { ListRow, RowDivider, RowIcon } from '@/src/shared/ui/list-row'
import {
  AvatarThumb,
  EmptyState,
  LoadingState,
  ScreenHeader,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { parseYearQuery, yearLabel } from '@/src/widgets/year/year.lib'

const YEARS_AGO = [100, 200, 300, 500]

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
  country: { label: '오늘날 나라', navigable: true, group: 'polity' },
  historicalCountry: { label: '옛 나라', navigable: true, group: 'polity' },
  dynasty: { label: '가문', navigable: true, group: 'dynasty' },
  company: { label: '기업', navigable: false, group: 'all', icon: 'storefront-outline' },
  organization: { label: '조직', navigable: false, group: 'all', icon: 'business-outline' },
  militaryUnit: { label: '부대', navigable: false, group: 'all', icon: 'shield-outline' },
  politicalParty: { label: '정당', navigable: true, group: 'polity', icon: 'megaphone-outline' },
  personGroup: { label: '인물 모임', navigable: false, group: 'person', icon: 'people-outline' },
}

export default function GlobalSearchScreen() {
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ q?: string }>()

  const recentRecords = useRecentStore((state) => state.items)
  const clearRecents = useRecentStore((state) => state.clear)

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

  // 한꺼번에 찾기는 태어난 해만 알려 줘, 이름이 같은 사람은 왕호와 생몰년을 따로 받아 가려 보인다
  const personsQuery = useQuery({
    queryKey: qk.persons.search(debounced),
    queryFn: () => personsApi.search(debounced, 50),
    enabled: debounced.length >= 1,
  })
  const personById = useMemo(
    () =>
      new Map((personsQuery.data ?? []).map((person) => [person.id, person])),
    [personsQuery.data],
  )

  const rawResults = useMemo(
    () => searchQuery.data ?? [],
    [searchQuery.data],
  )

  const thisYear = new Date().getFullYear()
  const askedYear = parseYearQuery(debounced, thisYear)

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
    if (
      item.type === 'event' ||
      item.type === 'person' ||
      item.type === 'country' ||
      item.type === 'historicalCountry' ||
      item.type === 'dynasty'
    )
      nav.toRecord(item.type, item.id)
    else if (item.type === 'politicalParty' && item.countryId)
      nav.toCountryDetail(item.countryId)
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="찾기"
        backIcon="close"
        onBack={() => nav.back()}
      />

      <View style={styles.searchBoxWrap}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="이름이나 연도를 적어 보세요"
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
                { key: 'polity', label: '나라' },
                { key: 'dynasty', label: '가문' },
              ] as const
            ).map((tab) => {
              const count = categoryCounts[tab.key]
              if (tab.key !== 'all' && count === 0) return null
              return (
                <ChoiceChip
                  key={tab.key}
                  label={`${tab.label} ${count}`}
                  selected={categoryFilter === tab.key}
                  onPress={() => setCategoryFilter(tab.key)}
                />
              )
            })}
          </ScrollView>
        ) : null}
      </View>

      {debounced.length === 0 ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.history}
        >
          <View style={styles.historyBlock}>
            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              그해엔 무슨 일이 있었을까
            </Text>
            <View style={styles.chipGrid}>
              {YEARS_AGO.map((ago) => (
                <ChoiceChip
                  key={ago}
                  label={`${ago}년 전`}
                  selected={false}
                  onPress={() => nav.toYear(thisYear - ago)}
                />
              ))}
            </View>
          </View>
          {recentQueries.length > 0 ? (
            <View style={styles.historyBlock}>
              <HistoryHeader title="최근에 찾은 말" onClear={clearSearchHistory} />
              <View style={styles.chipGrid}>
                {recentQueries.map((rq) => (
                  <View
                    key={rq}
                    style={[
                      styles.historyChip,
                      { backgroundColor: colors.bg.subtle },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => setQuery(rq)}
                    >
                      <Text
                        style={[Typography.caption, { color: colors.text.primary }]}
                      >
                        {rq}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${rq} 지우기`}
                      onPress={() => removeSearchQuery(rq)}
                      hitSlop={8}
                    >
                      <Ionicons name="close" size={14} color={colors.text.muted} />
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {recentRecords.length > 0 ? (
            <View>
              <View style={styles.historyBlock}>
                <HistoryHeader title="방금 본 기록" onClear={clearRecents} />
              </View>
              {recentRecords.map((record, index) => (
                <React.Fragment key={`${record.kind}:${record.id}`}>
                  {index > 0 ? <RowDivider /> : null}
                  <ListRow
                    leading={<RecordThumb {...record} />}
                    title={record.title}
                    meta={record.subtitle}
                    onPress={() => nav.toRecord(record.kind, record.id)}
                  />
                </React.Fragment>
              ))}
            </View>
          ) : null}
        </ScrollView>
      ) : searchQuery.isLoading ? (
        <LoadingState label="기록을 찾고 있어요" />
      ) : (
        <FlatList
          data={filteredResults}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            askedYear === null ? null : (
              <ListRow
                leading={<RowIcon name="calendar-outline" />}
                title={`${yearLabel(askedYear)} 한 해 펼쳐 보기`}
                meta="그해의 사건과 사람, 나라를 한자리에"
                onPress={() => {
                  addSearchQuery(debounced)
                  nav.toYear(askedYear)
                }}
              />
            )
          }
          ListEmptyComponent={
            askedYear === null ? (
              <EmptyState
                title={`‘${debounced}’ 기록은 아직 없어요`}
                description="다른 이름으로 찾거나, 새로 적어 둘 수 있어요."
                actionLabel="새 사건으로 적기"
                onAction={() => nav.toEventCreateNamed(debounced)}
              />
            ) : null
          }
          ItemSeparatorComponent={RowDivider}
          renderItem={({ item }) => {
            const meta = TYPE_META[item.type]
            const found = item.type === 'person' ? personById.get(item.id) : undefined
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
                meta={[
                  meta?.label ?? item.type,
                  (found && describePerson({ ...found, regnalName: found.regnalName === item.name ? null : found.regnalName })) ||
                    item.subtitle,
                ]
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

function HistoryHeader({ title, onClear }: { title: string; onClear: () => void }) {
  const { colors } = useTheme()
  return (
    <View style={styles.historyHeader}>
      <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
        {title}
      </Text>
      <Pressable accessibilityRole="button" onPress={onClear} hitSlop={10}>
        <Text style={[Typography.caption, { color: colors.text.muted }]}>
          모두 지우기
        </Text>
      </Pressable>
    </View>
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
  history: { paddingTop: Space.md, paddingBottom: 40, gap: Space.xl },
  historyBlock: { paddingHorizontal: Space.lg, paddingBottom: 6, gap: Space.md },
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
  },
  listContent: {
    paddingTop: Space.xs,
    paddingBottom: 40,
  },
})
