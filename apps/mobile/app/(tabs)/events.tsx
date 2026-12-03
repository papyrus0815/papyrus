import React, { useMemo, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { EventCard } from '@/src/entities/event/event-card'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem } from '@/src/shared/api/types'
import { getCenturyLabel, parseEventIsoDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EmptyState,
  ErrorState,
  FloatingCreateButton,
  HeaderIconButton,
  LoadingState,
  RailTriggerButton,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import {
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  type EventDomainKey,
  getDomainBarColor,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

const PAGE_STEP = 60

export default function EventsTabScreen() {
  const { colors, scheme } = useTheme()

  const [searchText, setSearchText] = useState('')
  const [selectedDomain, setSelectedDomain] = useState<EventDomainKey | undefined>(
    undefined,
  )
  const [kindFilter, setKindFilter] = useState<'ALL' | 'SINGLE' | 'COLLECTION'>('ALL')
  const [includeSubEvents, setIncludeSubEvents] = useState(false)
  const [groupByCentury, setGroupByCentury] = useState(true)
  const [limit, setLimit] = useState(PAGE_STEP)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const filterParams = useMemo(
    () => ({
      offset: 0,
      limit,
      domain: selectedDomain,
      includeSubEvents,
    }),
    [limit, selectedDomain, includeSubEvents],
  )

  const eventsQuery = useQuery({
    queryKey: qk.events.list(filterParams),
    queryFn: () => eventsApi.getAll(filterParams),
  })

  const countQuery = useQuery({
    queryKey: qk.events.count({
      domain: selectedDomain,
      includeSubEvents,
    }),
    queryFn: () =>
      eventsApi.getCount({
        domain: selectedDomain,
        includeSubEvents,
      }),
  })

  const filteredList = useMemo(() => {
    const raw = eventsQuery.data ?? []
    const q = searchText.trim().toLowerCase()

    return raw.filter((item) => {
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) return false
      if (!q) return true
      const inTitle = item.title.toLowerCase().includes(q)
      const inSub = item.subtitle?.toLowerCase().includes(q)
      const inLoc = item.location?.toLowerCase().includes(q)
      const inDesc = stripHtmlToPlain(item.description).toLowerCase().includes(q)
      const inKeywords = item.keywords?.some((k) => k.toLowerCase().includes(q))
      return Boolean(inTitle || inSub || inLoc || inDesc || inKeywords)
    })
  }, [eventsQuery.data, kindFilter, searchText])

  const sections = useMemo(() => {
    if (!groupByCentury) {
      return [{ title: '', data: filteredList }]
    }
    const map = new Map<string, EventItem[]>()
    for (const ev of filteredList) {
      const parsed = parseEventIsoDate(ev.startDate)
      const label = parsed
        ? getCenturyLabel(parsed.era, parsed.year)
        : '연대 미상'
      const bucket = map.get(label)
      if (bucket) bucket.push(ev)
      else map.set(label, [ev])
    }
    return Array.from(map.entries()).map(([title, data]) => ({ title, data }))
  }, [groupByCentury, filteredList])

  const totalServerCount = countQuery.data?.total ?? filteredList.length
  const canLoadMore =
    (eventsQuery.data?.length ?? 0) >= limit &&
    (eventsQuery.data?.length ?? 0) < totalServerCount

  const hasActiveFilter =
    Boolean(selectedDomain) ||
    kindFilter !== 'ALL' ||
    includeSubEvents ||
    searchText.trim().length > 0

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.header}>
        <View style={styles.headerBar}>
          <RailTriggerButton onPress={() => setDrawerOpen(true)} />
          <View style={styles.flex}>
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              사건 총람
            </Text>
            <Text
              style={[
                Typography.micro,
                { color: colors.text.muted, fontWeight: '400' },
              ]}
            >
              전체 {totalServerCount.toLocaleString()}건 · 길게 눌러 수정
            </Text>
          </View>

          <Pressable
            onPress={() => {
              haptics.selection()
              setGroupByCentury((v) => !v)
            }}
            style={[
              styles.ledgerToggle,
              {
                backgroundColor: groupByCentury
                  ? colors.brand.primarySoft
                  : colors.bg.elevated,
                borderColor: groupByCentury
                  ? colors.brand.primaryBorder
                  : colors.border.default,
              },
            ]}
          >
            <Ionicons
              name="calendar-outline"
              size={13}
              color={groupByCentury ? colors.brand.primary : colors.text.secondary}
            />
            <Text
              style={[
                Typography.micro,
                {
                  color: groupByCentury
                    ? colors.brand.primary
                    : colors.text.secondary,
                },
              ]}
            >
              세기별
            </Text>
          </Pressable>

          <HeaderIconButton
            icon="search-outline"
            label="통합 검색"
            onPress={() => nav.toSearch()}
          />
        </View>
      </View>

      <View style={styles.controlsWrap}>
        <SearchBar
          value={searchText}
          onChangeText={setSearchText}
          placeholder="사건명, 부제, 장소, 키워드 검색…"
        />

        {/* 분야 칩 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          <Pressable
            onPress={() => {
              haptics.selection()
              setSelectedDomain(undefined)
              setLimit(PAGE_STEP)
            }}
            style={[
              styles.chip,
              {
                backgroundColor: !selectedDomain
                  ? colors.brand.primary
                  : colors.bg.elevated,
                borderColor: !selectedDomain
                  ? colors.brand.primary
                  : colors.border.default,
              },
            ]}
          >
            <Text
              style={[
                Typography.caption,
                {
                  color: !selectedDomain ? '#FFFFFF' : colors.text.secondary,
                },
              ]}
            >
              전체 분야
            </Text>
          </Pressable>

          {EVENT_DOMAIN_ORDER.map((domKey) => {
            const def = EVENT_DOMAINS[domKey]
            const barColor = getDomainBarColor(domKey, scheme)
            const active = selectedDomain === domKey
            return (
              <Pressable
                key={domKey}
                onPress={() => {
                  haptics.selection()
                  setSelectedDomain(active ? undefined : domKey)
                  setLimit(PAGE_STEP)
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active
                      ? scheme === 'dark'
                        ? def.darkBg
                        : def.lightBg
                      : colors.bg.elevated,
                    borderColor: active ? barColor : colors.border.default,
                  },
                ]}
              >
                <View style={[styles.dot, { backgroundColor: barColor }]} />
                <Text
                  style={[
                    Typography.caption,
                    { color: active ? colors.text.primary : colors.text.secondary },
                  ]}
                >
                  {def.label}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>

        {/* 보조 필터 */}
        <View style={styles.subFilterRow}>
          {(['ALL', 'SINGLE', 'COLLECTION'] as const).map((k) => {
            const active = kindFilter === k
            const label =
              k === 'ALL' ? '전체 형태' : k === 'SINGLE' ? '단일 사건' : '묶음 사건'
            return (
              <Pressable
                key={k}
                onPress={() => {
                  haptics.selection()
                  setKindFilter(k)
                }}
                style={[
                  styles.subChip,
                  {
                    backgroundColor: active
                      ? colors.brand.primarySoft
                      : 'transparent',
                    borderColor: active
                      ? colors.brand.primaryBorder
                      : colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.micro,
                    { color: active ? colors.brand.primary : colors.text.muted },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            )
          })}

          <Pressable
            onPress={() => {
              haptics.selection()
              setIncludeSubEvents((v) => !v)
            }}
            style={[
              styles.subChip,
              {
                backgroundColor: includeSubEvents
                  ? colors.brand.primarySoft
                  : 'transparent',
                borderColor: includeSubEvents
                  ? colors.brand.primaryBorder
                  : colors.border.default,
              },
            ]}
          >
            <Text
              style={[
                Typography.micro,
                {
                  color: includeSubEvents
                    ? colors.brand.primary
                    : colors.text.muted,
                },
              ]}
            >
              하위 사건 포함
            </Text>
          </Pressable>

          {hasActiveFilter ? (
            <Pressable
              onPress={() => {
                haptics.selection()
                setSelectedDomain(undefined)
                setKindFilter('ALL')
                setIncludeSubEvents(false)
                setSearchText('')
              }}
              style={styles.resetFilterBtn}
            >
              <Ionicons name="refresh" size={11} color={colors.text.accent} />
              <Text style={[Typography.micro, { color: colors.text.accent }]}>
                초기화
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {eventsQuery.isLoading ? (
        <LoadingState label="사건 연표를 불러오는 중…" />
      ) : eventsQuery.isError ? (
        <ErrorState error={eventsQuery.error} onRetry={() => void eventsQuery.refetch()} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={eventsQuery.isRefetching}
              onRefresh={() => {
                void eventsQuery.refetch()
                void countQuery.refetch()
              }}
              tintColor={colors.brand.primary}
            />
          }
          renderSectionHeader={({ section }) =>
            section.title ? (
              <View
                style={[
                  styles.centuryBand,
                  { borderBottomColor: colors.border.hairline },
                ]}
              >
                <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                  {section.title}
                </Text>
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  {section.data.length}건
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              ionicon="layers-outline"
              title="일치하는 사건이 없습니다"
              description="필터를 초기화하거나 AI 초안으로 새 사건을 등록해 보세요."
              actionLabel="새 사건 등록"
              onAction={() => nav.toEventCreate()}
            />
          }
          ListFooterComponent={
            canLoadMore ? (
              <Pressable
                onPress={() => {
                  haptics.light()
                  setLimit((prev) => prev + PAGE_STEP)
                }}
                style={[
                  styles.loadMoreBtn,
                  {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                  더 불러오기 ({eventsQuery.data?.length ?? 0} / {totalServerCount})
                </Text>
              </Pressable>
            ) : null
          }
          renderItem={({ item }) => <EventCard event={item} />}
        />
      )}

      <FloatingCreateButton label="새 사건" onPress={() => nav.toEventCreate()} />

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="events"
        onClose={() => setDrawerOpen(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    paddingHorizontal: Space.lg,
    paddingTop: 8,
    paddingBottom: Space.sm,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  ledgerToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  controlsWrap: {
    paddingHorizontal: Space.lg,
    paddingBottom: Space.sm,
    gap: Space.sm,
  },
  chipsScroll: {
    gap: 6,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  subFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  subChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.xs,
    borderWidth: 1,
  },
  resetFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  listContent: {
    paddingHorizontal: Space.lg,
    paddingTop: 2,
    paddingBottom: 92,
    gap: 10,
  },
  centuryBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  loadMoreBtn: {
    marginTop: Space.sm,
    height: 44,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
