import React, { useEffect, useState } from 'react'
import {
  FlatList,
  Pressable,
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
import {
  AvatarThumb,
  EmptyState,
  LoadingState,
  ScreenHeader,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const TYPE_META: Record<
  EntitySearchItem['type'],
  { label: string; navigable: boolean }
> = {
  event: { label: '사건', navigable: true },
  person: { label: '인물', navigable: true },
  country: { label: '현대국가', navigable: true },
  historicalCountry: { label: '역사국가', navigable: true },
  dynasty: { label: '왕조·가문', navigable: true },
  company: { label: '기업', navigable: false },
  organization: { label: '조직', navigable: false },
  militaryUnit: { label: '부대', navigable: false },
  politicalParty: { label: '정당', navigable: true },
  personGroup: { label: '인물집단', navigable: false },
}

export default function GlobalSearchScreen() {
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ q?: string }>()

  const [query, setQuery] = useState(params.q ?? '')
  const [debounced, setDebounced] = useState(params.q ?? '')

  const recentQueries = useBookmarkStore((s) => s.recentQueries)
  const addSearchQuery = useBookmarkStore((s) => s.addSearchQuery)
  const removeSearchQuery = useBookmarkStore((s) => s.removeSearchQuery)
  const clearSearchHistory = useBookmarkStore((s) => s.clearSearchHistory)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 260)
    return () => clearTimeout(timer)
  }, [query])

  const searchQuery = useQuery({
    queryKey: qk.search(debounced),
    queryFn: () => searchApi.global(debounced),
    enabled: debounced.length >= 1,
  })

  const handleSelectItem = (item: EntitySearchItem) => {
    haptics.light()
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
        title="통합 아카이브 검색"
        backIcon="close"
        onBack={() => nav.back()}
      />

      <View style={styles.searchBoxWrap}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="인물, 사건, 국가, 왕조 검색..."
          autoFocus
          onSubmitEditing={() => {
            if (query.trim()) addSearchQuery(query.trim())
          }}
        />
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
                    <Text style={[Typography.caption, { color: colors.text.primary }]}>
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
        <LoadingState label="아카이브 전체 검색 중..." />
      ) : (
        <FlatList
          data={searchQuery.data ?? []}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              ionicon="search-outline"
              title={`'${debounced}' 검색 결과가 없습니다`}
            />
          }
          renderItem={({ item }) => {
            const meta = TYPE_META[item.type] ?? {
              label: item.type,
              navigable: false,
            }
            return (
              <Pressable
                disabled={!meta.navigable}
                onPress={() => handleSelectItem(item)}
                style={({ pressed }) => [
                  styles.resultRow,
                  {
                    backgroundColor: colors.bg.card,
                    borderColor: colors.border.default,
                    opacity: !meta.navigable ? 0.6 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                <AvatarThumb uri={item.imageUrl} name={item.name} size={42} />
                <View style={styles.resultInfo}>
                  <Text
                    numberOfLines={1}
                    style={[Typography.titleSm, { color: colors.text.primary }]}
                  >
                    {item.name}
                  </Text>
                  {item.subtitle ? (
                    <Text
                      numberOfLines={1}
                      style={[Typography.caption, { color: colors.text.muted }]}
                    >
                      {item.subtitle}
                    </Text>
                  ) : null}
                </View>
                <View
                  style={[
                    styles.typePill,
                    { backgroundColor: colors.brand.primarySoft },
                  ]}
                >
                  <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                    {meta.label}
                  </Text>
                </View>
              </Pressable>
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
    paddingVertical: Space.md,
  },
  historyContainer: {
    paddingHorizontal: Space.lg,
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
    paddingHorizontal: Space.lg,
    paddingBottom: 36,
    gap: Space.sm,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  resultInfo: {
    flex: 1,
    gap: 2,
  },
  typePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
})
