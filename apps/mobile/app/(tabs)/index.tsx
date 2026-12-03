import React, { useEffect, useMemo, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, type Href } from 'expo-router'
import Svg, { Circle, G } from 'react-native-svg'
import { Ionicons } from '@expo/vector-icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { EventCard } from '@/src/entities/event/event-card'
import { useAuthStore } from '@/src/entities/session/auth-store'
import {
  countriesApi,
  dynastiesApi,
  eventsApi,
  historicalCountriesApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import type { EventItem } from '@/src/shared/api/types'
import { parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  HeaderIconButton,
  RailTriggerButton,
  SectionCard,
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

type DeckTab = 'feed' | 'infographic' | 'volume' | 'all'

function signedYearToCentury(signedYear: number | null): number | null {
  if (!signedYear || !Number.isFinite(signedYear) || signedYear === 0) return null
  const c =
    signedYear < 0
      ? -(Math.floor((Math.abs(signedYear) - 1) / 100) + 1)
      : Math.floor((signedYear - 1) / 100) + 1
  return Math.abs(c) <= 21 ? c : null
}

function getEventSignedYear(ev: EventItem): number | null {
  const parsed = parseEventIsoDate(ev.startDate)
  if (!parsed) return null
  return parsed.era === 'BC' ? -Math.abs(parsed.year) : Math.abs(parsed.year)
}

/**
 * web-admin DashboardPage의 중앙 디지털 시계 (1초 단위 독립 렌더)
 */
function DashboardClock() {
  const { colors } = useTheme()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const weekdays = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일']
  const dateText = `${now.getMonth() + 1}월 ${now.getDate()}일 ${weekdays[now.getDay()]}`

  return (
    <View style={styles.clockContainer}>
      <Text style={[Typography.clock, { color: colors.text.primary }]}>
        {hh}:{mm}
      </Text>
      <Text style={[Typography.caption, { color: colors.text.secondary }]}>
        {dateText}
      </Text>
    </View>
  )
}

/**
 * web-admin EventDomainInfographicCard (9대 분야 SVG 멀티 세그먼트 도넛 링 + 수평 비례 바)
 */
function DomainInfographicCard({
  events,
  onOpenEvents,
}: {
  events: EventItem[]
  onOpenEvents: () => void
}) {
  const { colors, scheme } = useTheme()
  const [selectedDomain, setSelectedDomain] = useState<EventDomainKey | null>(null)

  const breakdown = useMemo(() => {
    const counts: Record<EventDomainKey, number> = {
      POLITICS: 0,
      DIPLOMACY: 0,
      MILITARY: 0,
      ECONOMY: 0,
      SOCIETY: 0,
      CULTURE: 0,
      RELIGION: 0,
      SCIENCE: 0,
      OTHER: 0,
    }
    for (const ev of events) {
      const k = ev.domain in counts ? ev.domain : 'OTHER'
      counts[k] += 1
    }
    return EVENT_DOMAIN_ORDER.map((domain) => ({
      domain,
      count: counts[domain],
    })).filter((d) => d.count > 0)
  }, [events])

  const total = events.length
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const maxCount = Math.max(1, ...breakdown.map((d) => d.count))

  const arcs = useMemo(() => {
    if (total <= 0) return []
    let cumulative = 0
    return breakdown.map((d) => {
      const fraction = d.count / total
      const dashLength = Math.max(0, fraction * circumference - 1.5)
      const dashOffset = -cumulative * circumference
      cumulative += fraction
      return {
        key: d.domain,
        count: d.count,
        sharePct: Math.round(fraction * 100),
        color: getDomainBarColor(d.domain, scheme),
        dashArray: `${dashLength} ${Math.max(0, circumference - dashLength)}`,
        dashOffset,
      }
    })
  }, [breakdown, total, circumference, scheme])

  const activeItem = selectedDomain
    ? arcs.find((a) => a.key === selectedDomain) ?? null
    : null

  return (
    <SectionCard
      title="9대 사건 분야 비중"
      count={breakdown.length}
      rightAction={
        <Pressable onPress={onOpenEvents} style={styles.viewAllBtn}>
          <Text style={[Typography.caption, { color: colors.text.secondary }]}>
            사건 총람
          </Text>
          <Ionicons name="arrow-up-outline" size={12} color={colors.text.secondary} style={{ transform: [{ rotate: '45deg' }] }} />
        </Pressable>
      }
    >
      {total === 0 ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          아직 집계할 사건 데이터가 없습니다.
        </Text>
      ) : (
        <View style={styles.infographicBody}>
          {/* 도넛 차트 */}
          <View style={styles.donutWrap}>
            <Svg width={104} height={104} viewBox="0 0 100 100">
              <Circle
                cx={50}
                cy={50}
                r={radius}
                fill="none"
                stroke={
                  scheme === 'dark'
                    ? 'rgba(255,255,255,0.08)'
                    : 'rgba(15,23,42,0.06)'
                }
                strokeWidth={10}
              />
              <G rotation={-90} origin="50, 50">
                {arcs.map((arc) => {
                  const isDimmed =
                    Boolean(selectedDomain) && selectedDomain !== arc.key
                  return (
                    <Circle
                      key={arc.key}
                      cx={50}
                      cy={50}
                      r={radius}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth={selectedDomain === arc.key ? 12 : 10}
                      strokeOpacity={isDimmed ? 0.32 : 1}
                      strokeDasharray={arc.dashArray}
                      strokeDashoffset={arc.dashOffset}
                    />
                  )
                })}
              </G>
            </Svg>
            <View style={styles.donutCenter} pointerEvents="none">
              {activeItem ? (
                <>
                  <Text
                    style={[
                      Typography.titleMd,
                      { color: activeItem.color, fontWeight: '700' },
                    ]}
                  >
                    {activeItem.sharePct}%
                  </Text>
                  <Text style={[styles.donutSubText, { color: colors.text.muted }]}>
                    {EVENT_DOMAINS[activeItem.key].label}
                  </Text>
                </>
              ) : (
                <>
                  <Text
                    style={[
                      Typography.titleMd,
                      { color: colors.text.primary, fontWeight: '700' },
                    ]}
                  >
                    {total.toLocaleString()}
                  </Text>
                  <Text style={[styles.donutSubText, { color: colors.text.muted }]}>
                    집계 사건
                  </Text>
                </>
              )}
            </View>
          </View>

          {/* 수평 분야 바 */}
          <View style={styles.domainBarList}>
            {breakdown.map((item) => {
              const color = getDomainBarColor(item.domain, scheme)
              const barPct = Math.max(5, Math.round((item.count / maxCount) * 100))
              const sharePct = Math.round((item.count / total) * 100)
              const isSelected = selectedDomain === item.domain
              return (
                <Pressable
                  key={item.domain}
                  onPress={() => {
                    haptics.selection()
                    setSelectedDomain((prev) =>
                      prev === item.domain ? null : item.domain,
                    )
                  }}
                  style={[
                    styles.domainBarRow,
                    isSelected && { backgroundColor: colors.bg.cardHover },
                  ]}
                >
                  <View style={styles.domainLabelCell}>
                    <View
                      style={[styles.domainSwatch, { backgroundColor: color }]}
                    />
                    <Text
                      style={[Typography.caption, { color: colors.text.primary }]}
                    >
                      {EVENT_DOMAINS[item.domain].label}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.domainTrack,
                      { backgroundColor: colors.bg.subtle },
                    ]}
                  >
                    <View
                      style={[
                        styles.domainFill,
                        { width: `${barPct}%`, backgroundColor: color },
                      ]}
                    />
                  </View>

                  <Text
                    style={[
                      styles.domainStatCell,
                      { color: colors.text.secondary },
                    ]}
                  >
                    {item.count} ({sharePct}%)
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      )}
    </SectionCard>
  )
}

export default function HomeScreen() {
  const { colors, scheme, setMode } = useTheme()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const refreshMe = useAuthStore((s) => s.refreshMe)
  const bookmarkCount = useBookmarkStore((s) => s.items.length)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [deckTab, setDeckTab] = useState<DeckTab>('feed')
  const [eraAxisMode, setEraAxisMode] = useState<'events' | 'persons' | 'polities'>(
    'events',
  )

  const today = useMemo(() => {
    const now = new Date()
    return { month: now.getMonth() + 1, day: now.getDate() }
  }, [])

  const eventsCountQuery = useQuery({
    queryKey: qk.events.count({ includeSubEvents: true }),
    queryFn: () => eventsApi.getCount({ includeSubEvents: true }),
  })

  const onThisDayQuery = useQuery({
    queryKey: qk.events.onThisDay(today.month, today.day),
    queryFn: () => eventsApi.getOnThisDay(today.month, today.day, 6),
  })

  const sampledEventsQuery = useQuery({
    queryKey: qk.events.list({ offset: 0, limit: 100, includeSubEvents: true }),
    queryFn: () => eventsApi.getAll({ offset: 0, limit: 100, includeSubEvents: true }),
  })

  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
  })

  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
  })

  const histCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
  })

  const dynastiesQuery = useQuery({
    queryKey: qk.dynasties.list(),
    queryFn: () => dynastiesApi.getAll(),
  })

  const sampledEvents = useMemo(
    () => sampledEventsQuery.data ?? [],
    [sampledEventsQuery.data],
  )
  const recentEvents = useMemo(() => sampledEvents.slice(0, 6), [sampledEvents])

  // 세기별 버킷 집계 (사건 / 인물 / 역사정치체)
  const centuryBars = useMemo(() => {
    const map = new Map<number, number>()
    if (eraAxisMode === 'events') {
      for (const ev of sampledEvents) {
        const c = signedYearToCentury(getEventSignedYear(ev))
        if (c != null) map.set(c, (map.get(c) ?? 0) + 1)
      }
    } else if (eraAxisMode === 'persons') {
      for (const p of personsQuery.data ?? []) {
        const sy = toSignedYear(
          p.birthEra ?? p.floruitEra,
          p.birthYear ?? p.floruitStartYear,
        )
        const c = signedYearToCentury(sy)
        if (c != null) map.set(c, (map.get(c) ?? 0) + 1)
      }
    } else {
      for (const hc of histCountriesQuery.data ?? []) {
        const sy = toSignedYear(hc.startEra, hc.startYear)
        const c = signedYearToCentury(sy)
        if (c != null) map.set(c, (map.get(c) ?? 0) + 1)
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([century, count]) => ({ century, count }))
  }, [eraAxisMode, sampledEvents, personsQuery.data, histCountriesQuery.data])

  const isRefreshing =
    sampledEventsQuery.isRefetching || personsQuery.isRefetching

  const onRefresh = async () => {
    await Promise.all([
      refreshMe(),
      queryClient.invalidateQueries({ queryKey: qk.events.all }),
      queryClient.invalidateQueries({ queryKey: qk.persons.all }),
      queryClient.invalidateQueries({ queryKey: qk.countries.all }),
      queryClient.invalidateQueries({ queryKey: qk.historicalCountries.all }),
      queryClient.invalidateQueries({ queryKey: qk.dynasties.all }),
    ])
  }

  const modernCount = countriesQuery.data?.length ?? 0
  const histCount = histCountriesQuery.data?.length ?? 0
  const totalCountriesCount = modernCount + histCount
  const personsCount = personsQuery.data?.length ?? 0
  const dynastiesCount = dynastiesQuery.data?.length ?? 0
  const effectiveEventTotal =
    eventsCountQuery.data?.total ?? sampledEvents.length

  const displayName = user?.displayName || user?.account || null
  const showFeed = deckTab === 'feed' || deckTab === 'all'
  const showInfographic = deckTab === 'infographic' || deckTab === 'all'
  const showVolume = deckTab === 'volume' || deckTab === 'all'

  const goTab = (tabPath: string) => {
    haptics.light()
    router.navigate(tabPath as Href)
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      {/* 상단 최소 유틸리티 바 (좌측: P 레일 서랍 트리거 / 우측: 테마 전환 · 북마크) */}
      <View style={styles.topUtilityBar}>
        <RailTriggerButton onPress={() => setDrawerOpen(true)} />
        <View style={styles.topRightIcons}>
          <HeaderIconButton
            icon={scheme === 'dark' ? 'sunny-outline' : 'moon-outline'}
            label="테마 전환"
            onPress={() => setMode(scheme === 'dark' ? 'light' : 'dark')}
          />
          <HeaderIconButton
            icon={bookmarkCount > 0 ? 'bookmark' : 'bookmark-outline'}
            active={bookmarkCount > 0}
            label="저장한 기록"
            onPress={() => nav.toBookmarks()}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand.primary}
          />
        }
      >
        {/* === web-admin CentralContent (환영 인사 · 시계 · ⌘K 검색 알약 · 원형 도크 · 알약 액션) === */}
        <View style={styles.centralContent}>
          {displayName ? (
            <Text style={[styles.greeting, { color: colors.text.secondary }]}>
              {displayName}님, 환영합니다
            </Text>
          ) : null}

          <DashboardClock />

          {/* 통합 검색 알약 바 (SearchPillButton) */}
          <Pressable
            onPress={() => {
              haptics.light()
              nav.toSearch()
            }}
            style={({ pressed }) => [
              styles.searchPill,
              {
                backgroundColor: pressed
                  ? colors.bg.cardHover
                  : colors.bg.elevated,
                borderColor: pressed
                  ? colors.border.strong
                  : colors.border.default,
              },
            ]}
          >
            <View style={styles.searchPillLead}>
              <Ionicons name="search" size={14} color={colors.text.secondary} />
              <Text
                numberOfLines={1}
                style={[styles.searchPillText, { color: colors.text.secondary }]}
              >
                국가 · 인물 · 사건 · 왕조 통합 검색…
              </Text>
            </View>
            <View
              style={[
                styles.searchKbd,
                {
                  backgroundColor: colors.bg.cardHover,
                  borderColor: colors.border.default,
                },
              ]}
            >
              <Text style={[styles.searchKbdText, { color: colors.text.muted }]}>
                ⌘K
              </Text>
            </View>
          </Pressable>

          {/* 원형 아이콘 도크 (CircleButton 6개 — 새 사건은 인디고 $primary) */}
          <View style={styles.circleDock}>
            {[
              {
                key: 'countries',
                label: '국가',
                icon: 'earth-outline' as const,
                count: totalCountriesCount,
                primary: false,
                onPress: () => goTab('/(tabs)/atlas'),
              },
              {
                key: 'persons',
                label: '인물',
                icon: 'people-outline' as const,
                count: personsCount,
                primary: false,
                onPress: () => goTab('/(tabs)/persons'),
              },
              {
                key: 'new-event',
                label: '새 사건',
                icon: 'create-outline' as const,
                count: 0,
                primary: true,
                onPress: () => nav.toEventCreate(),
              },
              {
                key: 'new-person',
                label: '새 인물',
                icon: 'person-add-outline' as const,
                count: 0,
                primary: false,
                onPress: () => nav.toPersonCreate(),
              },
              {
                key: 'dynasties',
                label: '왕조',
                icon: 'ribbon-outline' as const,
                count: dynastiesCount,
                primary: false,
                onPress: () => goTab('/(tabs)/atlas'),
              },
              {
                key: 'bookmarks',
                label: '서고',
                icon: 'bookmarks-outline' as const,
                count: bookmarkCount,
                primary: false,
                onPress: () => nav.toBookmarks(),
              },
              {
                key: 'ai-research',
                label: '사료 AI',
                icon: 'hardware-chip-outline' as const,
                count: 0,
                primary: false,
                onPress: () => nav.toAiCopilot(),
              },
            ].map((btn) => (
              <View key={btn.key} style={styles.circleItemWrap}>
                <Pressable
                  onPress={() => {
                    haptics.light()
                    btn.onPress()
                  }}
                  style={({ pressed }) => [
                    styles.circleBtn,
                    btn.primary
                      ? {
                          backgroundColor: pressed
                            ? colors.brand.hover
                            : colors.brand.primary,
                          borderWidth: 0,
                        }
                      : {
                          backgroundColor: pressed
                            ? colors.bg.cardHover
                            : colors.bg.elevated,
                          borderWidth: 1,
                          borderColor: colors.border.default,
                        },
                  ]}
                >
                  <Ionicons
                    name={btn.icon}
                    size={17}
                    color={btn.primary ? '#FFFFFF' : colors.text.primary}
                  />
                </Pressable>
                <Text style={[styles.circleLabel, { color: colors.text.secondary }]}>
                  {btn.label}
                </Text>
                {btn.count > 0 ? (
                  <Text style={[styles.circleSubCount, { color: colors.text.muted }]}>
                    {btn.count.toLocaleString()}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>

          {/* 알약 보조 액션 줄 (ActionPillRow) */}
          <View style={styles.actionPillRow}>
            <Pressable
              onPress={() => goTab('/(tabs)/events')}
              style={({ pressed }) => [
                styles.textPillBtn,
                {
                  backgroundColor: pressed
                    ? colors.bg.cardHover
                    : colors.bg.elevated,
                  borderColor: colors.border.default,
                },
              ]}
            >
              <Ionicons name="book-outline" size={13} color={colors.text.primary} />
              <Text style={[styles.textPillLabel, { color: colors.text.primary }]}>
                아카이브 열기
                {effectiveEventTotal > 0
                  ? ` (${effectiveEventTotal.toLocaleString()})`
                  : ''}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => goTab('/(tabs)/atlas')}
              style={({ pressed }) => [
                styles.textPillBtn,
                {
                  backgroundColor: pressed ? colors.bg.cardHover : 'transparent',
                  borderColor: colors.border.default,
                },
              ]}
            >
              <Ionicons name="layers-outline" size={13} color={colors.text.secondary} />
              <Text style={[styles.textPillLabel, { color: colors.text.secondary }]}>
                역사 정치체
              </Text>
            </Pressable>

            <Pressable
              onPress={() => goTab('/(tabs)/persons')}
              style={({ pressed }) => [
                styles.textPillBtn,
                {
                  backgroundColor: pressed ? colors.bg.cardHover : 'transparent',
                  borderColor: colors.border.default,
                },
              ]}
            >
              <Text style={[styles.textPillLabel, { color: colors.text.secondary }]}>
                인물 연표
              </Text>
            </Pressable>
          </View>
        </View>

        {/* === web-admin BottomContainer (DeckModeBar 3탭 + 모두 펼쳐보기) === */}
        <View style={styles.bottomDeck}>
          <View
            style={[
              styles.deckModeBar,
              { borderBottomColor: colors.border.hairline },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.deckTabScroll}
            >
              {(
                [
                  { key: 'feed', label: '최근 · 오늘의 사건' },
                  { key: 'infographic', label: '시대 · 분야 인포그래픽' },
                  { key: 'volume', label: '수록 규모 총람 6' },
                  {
                    key: 'all',
                    label: deckTab === 'all' ? '기본 보기로 접기' : '모두 펼쳐보기',
                  },
                ] as const
              ).map((tab) => {
                const active = deckTab === tab.key
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => {
                      haptics.selection()
                      setDeckTab(
                        tab.key === 'all' && deckTab === 'all' ? 'feed' : tab.key,
                      )
                    }}
                    style={[
                      styles.deckTabBtn,
                      {
                        backgroundColor: active
                          ? colors.brand.primarySoft
                          : 'transparent',
                        borderColor: active ? colors.brand.primary : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.deckTabText,
                        {
                          color: active
                            ? colors.brand.primary
                            : colors.text.secondary,
                          fontWeight: active ? '600' : '500',
                        },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>

          {/* 1) 최근 · 오늘의 사건 */}
          {showFeed ? (
            <View style={styles.deckSectionStack}>
              {onThisDayQuery.data && onThisDayQuery.data.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeader}>
                    <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
                      역사 속 오늘 · {today.month}월 {today.day}일
                    </Text>
                  </View>
                  <View style={styles.cardStack}>
                    {onThisDayQuery.data.map((ev) => (
                      <EventCard key={ev.id} event={ev} compact />
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
                    최근 사건
                  </Text>
                  <Pressable
                    onPress={() => goTab('/(tabs)/events')}
                    style={styles.viewAllBtn}
                  >
                    <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                      전체 보기
                    </Text>
                  </Pressable>
                </View>

                {recentEvents.length === 0 ? (
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    {sampledEventsQuery.isLoading
                      ? '불러오는 중…'
                      : '아직 등록된 사건이 없습니다.'}
                  </Text>
                ) : (
                  <View style={styles.cardStack}>
                    {recentEvents.map((ev) => (
                      <EventCard key={ev.id} event={ev} />
                    ))}
                  </View>
                )}
              </View>
            </View>
          ) : null}

          {/* 2) 시대별 3축 밀도 & 9대 분야 도넛 인포그래픽 */}
          {showInfographic ? (
            <View style={styles.deckSectionStack}>
              <SectionCard
                title={
                  eraAxisMode === 'events'
                    ? '세기별 사건 밀도'
                    : eraAxisMode === 'persons'
                      ? '세기별 인물 밀도'
                      : '세기별 존속 정치체'
                }
                rightAction={
                  <View
                    style={[
                      styles.eraModeSwitch,
                      {
                        backgroundColor: colors.bg.cardHover,
                        borderColor: colors.border.default,
                      },
                    ]}
                  >
                    {(
                      [
                        { key: 'events', label: '사건' },
                        { key: 'persons', label: '인물' },
                        { key: 'polities', label: '정치체' },
                      ] as const
                    ).map((m) => {
                      const active = eraAxisMode === m.key
                      return (
                        <Pressable
                          key={m.key}
                          onPress={() => {
                            haptics.selection()
                            setEraAxisMode(m.key)
                          }}
                          style={[
                            styles.eraModeBtn,
                            active && { backgroundColor: colors.brand.primary },
                          ]}
                        >
                          <Text
                            style={[
                              Typography.micro,
                              {
                                color: active ? '#FFFFFF' : colors.text.secondary,
                              },
                            ]}
                          >
                            {m.label}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                }
              >
                {centuryBars.length === 0 ? (
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    연대가 입력된 기록이 아직 없습니다.
                  </Text>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.centuryRow}
                  >
                    {(() => {
                      const maxVal = Math.max(1, ...centuryBars.map((b) => b.count))
                      const barColor =
                        eraAxisMode === 'polities'
                          ? colors.brand.gold
                          : colors.brand.primary
                      return centuryBars.map((b) => (
                        <View key={b.century} style={styles.centuryCol}>
                          <Text style={[styles.centuryCount, { color: colors.text.muted }]}>
                            {b.count}
                          </Text>
                          <View
                            style={[
                              styles.centuryTrack,
                              { backgroundColor: colors.bg.subtle },
                            ]}
                          >
                            <View
                              style={[
                                styles.centuryFill,
                                {
                                  height: `${Math.max(10, Math.round((b.count / maxVal) * 100))}%`,
                                  backgroundColor: barColor,
                                },
                              ]}
                            />
                          </View>
                          <Text style={[styles.centuryLabel, { color: colors.text.secondary }]}>
                            {b.century < 0 ? `BC${Math.abs(b.century)}` : `${b.century}c`}
                          </Text>
                        </View>
                      ))
                    })()}
                  </ScrollView>
                )}
              </SectionCard>

              <DomainInfographicCard
                events={sampledEvents}
                onOpenEvents={() => goTab('/(tabs)/events')}
              />
            </View>
          ) : null}

          {/* 3) 6대 도메인 아카이브 수록 규모 총람 (VolumeGrid) */}
          {showVolume ? (
            <View style={styles.volumeGrid}>
              {[
                {
                  title: '현대 주권국',
                  icon: 'globe-outline' as const,
                  value: modernCount,
                  unit: '개국',
                  desc: '글로벌 아틀라스 · 국력 지표',
                  onPress: () => goTab('/(tabs)/atlas'),
                },
                {
                  title: '역사 정치체',
                  icon: 'compass-outline' as const,
                  value: histCount,
                  unit: '개국',
                  desc: '왕조 · 제국 · 고대~근현대 정권',
                  onPress: () => goTab('/(tabs)/atlas'),
                },
                {
                  title: '등록 인물',
                  icon: 'people-outline' as const,
                  value: personsCount,
                  unit: '명',
                  desc: '생애 연표 · 가계도 · 관직 이력',
                  onPress: () => goTab('/(tabs)/persons'),
                },
                {
                  title: '역사 사건',
                  icon: 'calendar-outline' as const,
                  value: effectiveEventTotal,
                  unit: '건',
                  desc: '하위 국면·전투 포함 전체 기록',
                  onPress: () => goTab('/(tabs)/events'),
                },
                {
                  title: '왕조 · 가문',
                  icon: 'ribbon-outline' as const,
                  value: dynastiesCount,
                  unit: '가문',
                  desc: '통치 왕실 및 명문가 계보',
                  onPress: () => goTab('/(tabs)/atlas'),
                },
                {
                  title: '저장 북마크',
                  icon: 'bookmark-outline' as const,
                  value: bookmarkCount,
                  unit: '건',
                  desc: '내 기기에 보관된 열람 기록',
                  onPress: () => nav.toBookmarks(),
                },
              ].map((v) => (
                <Pressable
                  key={v.title}
                  onPress={() => {
                    haptics.light()
                    v.onPress()
                  }}
                  style={({ pressed }) => [
                    styles.volumeCard,
                    {
                      backgroundColor: pressed
                        ? colors.bg.cardHover
                        : colors.bg.elevated,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  <View style={styles.volumeTop}>
                    <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                      {v.title}
                    </Text>
                    <Ionicons name={v.icon} size={14} color={colors.text.muted} />
                  </View>
                  <View style={styles.volumeValRow}>
                    <Text style={[styles.volumeNum, { color: colors.text.primary }]}>
                      {v.value.toLocaleString()}
                    </Text>
                    <Text style={[Typography.caption, { color: colors.text.muted }]}>
                      {v.unit}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[Typography.micro, { color: colors.text.muted, fontWeight: '400' }]}
                  >
                    {v.desc}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="home"
        onClose={() => setDrawerOpen(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topUtilityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: 8,
  },
  topRightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scrollContent: {
    paddingHorizontal: Space.lg,
    paddingBottom: 36,
  },
  centralContent: {
    paddingTop: Space.lg,
    paddingBottom: Space.xl,
    alignItems: 'center',
  },
  greeting: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 8,
  },
  clockContainer: {
    alignItems: 'center',
    gap: 4,
    marginBottom: 18,
  },
  searchPill: {
    width: '100%',
    maxWidth: 420,
    height: 40,
    paddingLeft: 15,
    paddingRight: 10,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 20,
  },
  searchPillLead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  searchPillText: {
    fontSize: 12.5,
  },
  searchKbd: {
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchKbdText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  circleDock: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 16,
  },
  circleItemWrap: {
    alignItems: 'center',
    minWidth: 46,
    gap: 4,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  circleSubCount: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  actionPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 7,
  },
  textPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 24,
    borderWidth: 1,
  },
  textPillLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  bottomDeck: {
    gap: 14,
  },
  deckModeBar: {
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  deckTabScroll: {
    gap: 6,
  },
  deckTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  deckTabText: {
    fontSize: 12,
  },
  deckSectionStack: {
    gap: 16,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  cardStack: {
    gap: 10,
  },
  infographicBody: {
    gap: Space.md,
  },
  donutWrap: {
    alignSelf: 'center',
    width: 104,
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutSubText: {
    fontSize: 10,
    marginTop: 1,
  },
  domainBarList: {
    gap: 6,
  },
  domainBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: Radii.xs,
  },
  domainLabelCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: 68,
  },
  domainSwatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  domainTrack: {
    flex: 1,
    height: 7,
    borderRadius: 3.5,
    overflow: 'hidden',
  },
  domainFill: {
    height: '100%',
    borderRadius: 3.5,
  },
  domainStatCell: {
    fontSize: 11,
    width: 66,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  eraModeSwitch: {
    flexDirection: 'row',
    borderRadius: Radii.pill,
    borderWidth: 1,
    padding: 2,
  },
  eraModeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  centuryRow: {
    alignItems: 'flex-end',
    gap: 10,
    paddingTop: 6,
    paddingBottom: 2,
  },
  centuryCol: {
    alignItems: 'center',
    width: 30,
    gap: 4,
  },
  centuryCount: {
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  centuryTrack: {
    width: 14,
    height: 84,
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  centuryFill: {
    width: '100%',
    borderRadius: 4,
  },
  centuryLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  volumeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  volumeCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  volumeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  volumeValRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  volumeNum: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
})
