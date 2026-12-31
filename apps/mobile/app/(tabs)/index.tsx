import React, { useMemo, useRef, useState } from 'react'
import {
  FlatList,
  Modal,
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
import {
  EventListRow,
  EventRowDivider,
} from '@/src/entities/event/event-list-row'
import { useAuthStore } from '@/src/entities/session/auth-store'
import {
  countriesApi,
  dynastiesApi,
  eventsApi,
  historicalCountriesApi,
  notificationsApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import type { EventItem, NotificationItem } from '@/src/shared/api/types'
import { parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'
import { gradeLabel } from '@/src/shared/lib/grade'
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

const RECENT_EVENTS_PARAMS = { offset: 0, limit: 6, includeSubEvents: true }
const ALL_EVENTS_PARAMS = {
  offset: 0,
  limit: 'all' as const,
  includeSubEvents: true,
}

type DeckTab = 'feed' | 'infographic' | 'volume'

function signedYearToCentury(signedYear: number | null): number | null {
  if (!signedYear || !Number.isFinite(signedYear) || signedYear === 0) return null
  const century =
    signedYear < 0
      ? -(Math.floor((Math.abs(signedYear) - 1) / 100) + 1)
      : Math.floor((signedYear - 1) / 100) + 1
  return Math.abs(century) <= 21 ? century : null
}

function getEventSignedYear(eventItem: EventItem): number | null {
  const parsed = parseEventIsoDate(eventItem.startDate)
  if (!parsed) return null
  return parsed.era === 'BC' ? -Math.abs(parsed.year) : Math.abs(parsed.year)
}

function DomainInfographicCard({
  events,
  loading,
  onOpenEvents,
}: {
  events: EventItem[]
  loading: boolean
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
    for (const eventItem of events) {
      const domKey = eventItem.domain in counts ? eventItem.domain : 'OTHER'
      counts[domKey] += 1
    }
    return EVENT_DOMAIN_ORDER.map((domain) => ({
      domain,
      count: counts[domain],
    })).filter((entry) => entry.count > 0)
  }, [events])

  const total = events.length
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const maxCount = Math.max(1, ...breakdown.map((entry) => entry.count))

  const arcs = useMemo(() => {
    if (total <= 0) return []
    let cumulative = 0
    return breakdown.map((entry) => {
      const fraction = entry.count / total
      const dashLength = Math.max(0, fraction * circumference - 1.5)
      const dashOffset = -cumulative * circumference
      cumulative += fraction
      return {
        key: entry.domain,
        count: entry.count,
        sharePct: Math.round(fraction * 100),
        color: getDomainBarColor(entry.domain, scheme),
        dashArray: `${dashLength} ${Math.max(0, circumference - dashLength)}`,
        dashOffset,
      }
    })
  }, [breakdown, total, circumference, scheme])

  const activeItem = selectedDomain
    ? arcs.find((arc) => arc.key === selectedDomain) ?? null
    : null

  return (
    <SectionCard
      title="사건 분야 비중"
      rightAction={
        <Pressable onPress={onOpenEvents} style={styles.viewAllBtn}>
          <Text style={[Typography.caption, { color: colors.brand.primary }]}>
            모두 보기
          </Text>
        </Pressable>
      }
    >
      {total === 0 ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {loading ? '사건을 세는 중…' : '집계할 사건이 없습니다.'}
        </Text>
      ) : (
        <View style={styles.infographicBody}>
          <View style={styles.donutWrap}>
            <Svg width={108} height={108} viewBox="0 0 100 100">
              <Circle
                cx={50}
                cy={50}
                r={radius}
                fill="none"
                stroke={colors.bg.subtle}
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
                      strokeOpacity={isDimmed ? 0.28 : 1}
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
                      { color: activeItem.color, fontWeight: '800' },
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
                      { color: colors.text.primary, fontWeight: '800' },
                    ]}
                  >
                    {total.toLocaleString()}
                  </Text>
                  <Text style={[styles.donutSubText, { color: colors.text.muted }]}>
                    사건
                  </Text>
                </>
              )}
            </View>
          </View>

          <View style={styles.domainBarList}>
            {breakdown.map((item) => {
              const color = getDomainBarColor(item.domain, scheme)
              const barPct = Math.max(6, Math.round((item.count / maxCount) * 100))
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
                      style={[styles.domainColorDot, { backgroundColor: color }]}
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

/** 사건 줄을 한 장의 카드에 모은다 */
function EventRowGroup({ events }: { events: EventItem[] }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.rowGroup,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      {events.map((eventItem, index) => (
        <React.Fragment key={eventItem.id}>
          {index > 0 ? <EventRowDivider /> : null}
          <EventListRow event={eventItem} />
        </React.Fragment>
      ))}
    </View>
  )
}

export default function HomeScreen() {
  const { colors, scheme } = useTheme()
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const refreshMe = useAuthStore((state) => state.refreshMe)
  const bookmarkCount = useBookmarkStore((state) => state.items.length)

  const centuryScrollRef = useRef<ScrollView>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [notifSheetOpen, setNotifSheetOpen] = useState(false)
  const [deckTab, setDeckTab] = useState<DeckTab>('feed')
  const [eraAxisMode, setEraAxisMode] = useState<'events' | 'persons' | 'polities'>(
    'events',
  )

  const today = useMemo(() => {
    const now = new Date()
    const weekdays = ['일', '월', '화', '수', '목', '금', '토']
    return {
      month: now.getMonth() + 1,
      day: now.getDate(),
      weekday: weekdays[now.getDay()],
    }
  }, [])

  const eventsCountQuery = useQuery({
    queryKey: qk.events.count({ includeSubEvents: true }),
    queryFn: () => eventsApi.getCount({ includeSubEvents: true }),
  })

  const onThisDayQuery = useQuery({
    queryKey: qk.events.onThisDay(today.month, today.day),
    queryFn: () => eventsApi.getOnThisDay(today.month, today.day, 5),
  })

  const recentEventsQuery = useQuery({
    queryKey: qk.events.list(RECENT_EVENTS_PARAMS),
    queryFn: () => eventsApi.getAll(RECENT_EVENTS_PARAMS),
  })

  // 통계는 일부만 세면 거짓이 되므로, 통계를 열었을 때 전체를 받아 센다
  const allEventsQuery = useQuery({
    queryKey: qk.events.list(ALL_EVENTS_PARAMS),
    queryFn: () => eventsApi.getEvery(ALL_EVENTS_PARAMS),
    enabled: deckTab === 'infographic',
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

  const notificationsQuery = useQuery({
    queryKey: qk.notifications.list(false),
    queryFn: () => notificationsApi.list({ limit: 40 }),
  })

  const unreadNotifCount = useMemo(
    () =>
      (notificationsQuery.data ?? []).filter((notif) => notif.unread).length,
    [notificationsQuery.data],
  )

  const handleOpenNotification = async (notif: NotificationItem) => {
    haptics.light()
    if (notif.unread) {
      await notificationsApi.markRead(notif.id).catch(() => undefined)
      void queryClient.invalidateQueries({ queryKey: qk.notifications.all })
    }
    if (!notif.recordId) return
    const ownerUpper = (notif.ownerType ?? '').toUpperCase()
    setNotifSheetOpen(false)
    if (ownerUpper.includes('EVENT')) {
      nav.toEventDetail(notif.recordId)
    } else if (ownerUpper.includes('PERSON')) {
      nav.toPersonDetail(notif.recordId)
    } else if (ownerUpper.includes('HISTORICAL')) {
      nav.toHistoricalCountryDetail(notif.recordId)
    } else if (ownerUpper.includes('COUNTRY')) {
      nav.toCountryDetail(notif.recordId)
    } else if (ownerUpper.includes('DYNASTY')) {
      nav.toDynastyDetail(notif.recordId)
    }
  }

  const handleMarkAllNotificationsRead = async () => {
    haptics.selection()
    await notificationsApi.markAllRead().catch(() => undefined)
    void queryClient.invalidateQueries({ queryKey: qk.notifications.all })
  }

  const allEvents = useMemo(() => allEventsQuery.data ?? [], [allEventsQuery.data])
  const recentEvents = recentEventsQuery.data ?? []

  const centuryBars = useMemo(() => {
    const bucketMap = new Map<number, number>()
    if (eraAxisMode === 'events') {
      for (const eventItem of allEvents) {
        const century = signedYearToCentury(getEventSignedYear(eventItem))
        if (century != null) {
          bucketMap.set(century, (bucketMap.get(century) ?? 0) + 1)
        }
      }
    } else if (eraAxisMode === 'persons') {
      for (const person of personsQuery.data ?? []) {
        const signedYear = toSignedYear(
          person.birthEra ?? person.floruitEra,
          person.birthYear ?? person.floruitStartYear,
        )
        const century = signedYearToCentury(signedYear)
        if (century != null) {
          bucketMap.set(century, (bucketMap.get(century) ?? 0) + 1)
        }
      }
    } else {
      for (const histCountry of histCountriesQuery.data ?? []) {
        const signedYear = toSignedYear(histCountry.startEra, histCountry.startYear)
        const century = signedYearToCentury(signedYear)
        if (century != null) {
          bucketMap.set(century, (bucketMap.get(century) ?? 0) + 1)
        }
      }
    }
    return Array.from(bucketMap.entries())
      .sort((left, right) => left[0] - right[0])
      .map(([century, count]) => ({ century, count }))
  }, [eraAxisMode, allEvents, personsQuery.data, histCountriesQuery.data])

  const isRefreshing =
    recentEventsQuery.isRefetching || personsQuery.isRefetching

  const onRefresh = async () => {
    await Promise.all([
      refreshMe(),
      queryClient.invalidateQueries({ queryKey: qk.events.all }),
      queryClient.invalidateQueries({ queryKey: qk.persons.all }),
      queryClient.invalidateQueries({ queryKey: qk.countries.all }),
      queryClient.invalidateQueries({ queryKey: qk.historicalCountries.all }),
      queryClient.invalidateQueries({ queryKey: qk.dynasties.all }),
      queryClient.invalidateQueries({ queryKey: qk.notifications.all }),
    ])
  }

  const modernCount = countriesQuery.data?.length ?? 0
  const histCount = histCountriesQuery.data?.length ?? 0
  const personsCount = personsQuery.data?.length ?? 0
  const dynastiesCount = dynastiesQuery.data?.length ?? 0
  const effectiveEventTotal =
    eventsCountQuery.data?.total ?? allEvents.length

  const displayName = user?.displayName || user?.account || '기록자'

  const goTab = (tabPath: string) => {
    haptics.light()
    router.navigate(tabPath as Href)
  }

  const quickTiles = [
    {
      key: 'new-event',
      icon: 'create-outline' as const,
      iconColor: colors.brand.primary,
      bubbleBg: colors.brand.primarySoft,
      label: '새 사건',
      onPress: () => nav.toEventCreate(),
    },
    {
      key: 'new-person',
      icon: 'person-add-outline' as const,
      iconColor: colors.brand.cyan,
      bubbleBg: scheme === 'dark' ? 'rgba(56, 189, 248, 0.16)' : '#E0F2FE',
      label: '새 인물',
      onPress: () => nav.toPersonCreate(),
    },
    {
      key: 'ai-copilot',
      icon: 'sparkles-outline' as const,
      iconColor: colors.brand.secondary,
      bubbleBg: scheme === 'dark' ? 'rgba(147, 129, 255, 0.16)' : '#F3E8FF',
      label: 'AI에게 묻기',
      onPress: () => nav.toAiCopilot(),
    },
    {
      key: 'bookmarks',
      icon: 'bookmark-outline' as const,
      iconColor: colors.brand.gold,
      bubbleBg: colors.brand.goldSoft,
      label: '모아 둔 기록',
      onPress: () => nav.toBookmarks(),
    },
  ]

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      {/* 상단 바 */}
      <View style={styles.topUtilityBar}>
        <RailTriggerButton onPress={() => setDrawerOpen(true)} />
        <Text style={[styles.brandTitle, { color: colors.text.primary }]}>
          Papyrus
        </Text>
        <View style={styles.topRightIcons}>
          <HeaderIconButton
            icon={
              unreadNotifCount > 0
                ? 'notifications'
                : 'notifications-outline'
            }
            active={unreadNotifCount > 0}
            label="알림 센터"
            onPress={() => setNotifSheetOpen(true)}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View style={styles.hero}>
          <Text style={[Typography.caption, { color: colors.text.muted }]}>
            {today.month}월 {today.day}일 {today.weekday}요일
            {user?.gradeCode ? ` · ${gradeLabel(user.gradeCode)}` : ''}
          </Text>
          <Text style={[styles.heroGreeting, { color: colors.text.primary }]}>
            {displayName}님, 안녕하세요
          </Text>
        </View>

        <Pressable
          accessibilityRole="search"
          onPress={() => {
            haptics.light()
            nav.toSearch()
          }}
          style={({ pressed }) => [
            styles.searchBubble,
            {
              backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated,
              borderColor: colors.border.default,
            },
          ]}
        >
          <Ionicons name="search" size={17} color={colors.text.muted} />
          <Text
            numberOfLines={1}
            style={[styles.searchBubbleText, { color: colors.text.muted }]}
          >
            인물, 사건, 국가, 가문 검색
          </Text>
        </Pressable>

        {/* 자주 쓰는 일 네 가지 */}
        <View style={styles.quickRow}>
          {quickTiles.map((tile) => (
            <Pressable
              key={tile.key}
              accessibilityRole="button"
              accessibilityLabel={tile.label}
              onPress={() => {
                haptics.light()
                tile.onPress()
              }}
              style={({ pressed }) => [
                styles.quickTile,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <View
                style={[styles.quickIconBubble, { backgroundColor: tile.bubbleBg }]}
              >
                <Ionicons name={tile.icon} size={22} color={tile.iconColor} />
              </View>
              <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                {tile.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* 3단 세그먼트 탭 */}
        <View
          style={[
            styles.deckSegmentWrap,
            {
              backgroundColor: colors.bg.subtle,
              borderColor: colors.border.default,
            },
          ]}
        >
          {(
            [
              { key: 'feed', label: '오늘 · 최근' },
              { key: 'infographic', label: '시대 · 분야 통계' },
              { key: 'volume', label: '모은 기록' },
            ] as const
          ).map((tab) => {
            const active = deckTab === tab.key
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  haptics.selection()
                  setDeckTab(tab.key)
                }}
                style={[
                  styles.deckSegmentBtn,
                  active && {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                    borderWidth: 1,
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
                  {tab.label}
                </Text>
              </Pressable>
            )
          })}
        </View>

        {/* 1) 오늘 · 최근 사건 */}
        {deckTab === 'feed' ? (
          <View style={styles.deckSectionStack}>
            {onThisDayQuery.data && onThisDayQuery.data.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
                  역사 속 오늘
                </Text>
                <EventRowGroup events={onThisDayQuery.data} />
              </View>
            ) : null}

            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
                  최근 일어난 사건
                </Text>
                <Pressable
                  hitSlop={8}
                  onPress={() => goTab('/(tabs)/events')}
                  style={styles.viewAllBtn}
                >
                  <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                    모두 보기
                  </Text>
                </Pressable>
              </View>

              {recentEvents.length === 0 ? (
                <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                  {recentEventsQuery.isLoading
                    ? '사건을 불러오는 중…'
                    : '등록된 사건이 없습니다.'}
                </Text>
              ) : (
                <EventRowGroup events={recentEvents} />
              )}
            </View>
          </View>
        ) : null}

        {/* 2) 세기별 밀도 & 분야 비중 */}
        {deckTab === 'infographic' ? (
          <View style={styles.deckSectionStack}>
            <SectionCard
              title={
                eraAxisMode === 'events'
                  ? '세기별 사건 분포'
                  : eraAxisMode === 'persons'
                    ? '세기별 인물 분포'
                    : '세기별 역사 국가'
              }
              rightAction={
                <View
                  style={[
                    styles.eraModeSwitch,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  {(
                    [
                      { key: 'events', label: '사건' },
                      { key: 'persons', label: '인물' },
                      { key: 'polities', label: '국가' },
                    ] as const
                  ).map((modeOption) => {
                    const active = eraAxisMode === modeOption.key
                    return (
                      <Pressable
                        key={modeOption.key}
                        onPress={() => {
                          haptics.selection()
                          setEraAxisMode(modeOption.key)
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
                          {modeOption.label}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              }
            >
              {centuryBars.length === 0 ? (
                <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                  {eraAxisMode === 'events' && allEventsQuery.isLoading
                    ? '사건을 세는 중…'
                    : '연대가 입력된 기록이 없습니다.'}
                </Text>
              ) : (
                <ScrollView
                  key={eraAxisMode}
                  ref={centuryScrollRef}
                  horizontal
                  onContentSizeChange={() =>
                    // 기록이 몰려 있는 가까운 시대부터 보여 준다
                    centuryScrollRef.current?.scrollToEnd({ animated: false })
                  }
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.centuryRow}
                >
                  {(() => {
                    const maxVal = Math.max(
                      1,
                      ...centuryBars.map((bucket) => bucket.count),
                    )
                    const barColor =
                      eraAxisMode === 'polities'
                        ? colors.brand.gold
                        : colors.brand.primary
                    return centuryBars.map((bucket) => (
                      <View key={bucket.century} style={styles.centuryCol}>
                        <Text style={[styles.centuryCount, { color: colors.text.muted }]}>
                          {bucket.count}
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
                                height: `${Math.round((bucket.count / maxVal) * 100)}%`,
                                backgroundColor: barColor,
                              },
                            ]}
                          />
                        </View>
                        <Text
                          style={[
                            styles.centuryLabel,
                            { color: colors.text.secondary },
                          ]}
                        >
                          {bucket.century < 0
                            ? `BC${Math.abs(bucket.century)}`
                            : `${bucket.century}세기`}
                        </Text>
                      </View>
                    ))
                  })()}
                </ScrollView>
              )}
            </SectionCard>

            <DomainInfographicCard
              events={allEvents}
              loading={allEventsQuery.isLoading}
              onOpenEvents={() => goTab('/(tabs)/events')}
            />
          </View>
        ) : null}

        {/* 3) 아카이브 수록 현황 */}
        {deckTab === 'volume' ? (
          <View style={styles.volumeGrid}>
            {[
              {
                title: '현대 주권국',
                icon: 'globe-outline' as const,
                value: modernCount,
                unit: '개국',
                desc: '현대 국가 및 기본 정보',
                onPress: () => goTab('/(tabs)/atlas'),
              },
              {
                title: '역사 정치체',
                icon: 'compass-outline' as const,
                value: histCount,
                unit: '개국',
                desc: '고대~근현대 왕국·정권',
                onPress: () => goTab('/(tabs)/atlas'),
              },
              {
                title: '역사 인물',
                icon: 'people-outline' as const,
                value: personsCount,
                unit: '명',
                desc: '생애 연표 · 가계도 · 직위',
                onPress: () => goTab('/(tabs)/persons'),
              },
              {
                title: '역사 사건',
                icon: 'book-outline' as const,
                value: effectiveEventTotal,
                unit: '건',
                desc: '시대별 사건 · 하위 국면',
                onPress: () => goTab('/(tabs)/events'),
              },
              {
                title: '왕조 · 가문',
                icon: 'ribbon-outline' as const,
                value: dynastiesCount,
                unit: '가문',
                desc: '통치 왕실 및 가문 계보',
                onPress: () => goTab('/(tabs)/atlas'),
              },
              {
                title: '모아 둔 기록',
                icon: 'bookmark-outline' as const,
                value: bookmarkCount,
                unit: '건',
                desc: '책갈피를 꽂아 둔 기록',
                onPress: () => nav.toBookmarks(),
              },
            ].map((volItem) => (
              <Pressable
                key={volItem.title}
                onPress={() => {
                  haptics.light()
                  volItem.onPress()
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
                  <Text
                    style={[
                      Typography.caption,
                      { color: colors.text.secondary, fontWeight: '600' },
                    ]}
                  >
                    {volItem.title}
                  </Text>
                  <Ionicons
                    name={volItem.icon}
                    size={16}
                    color={colors.brand.primary}
                  />
                </View>
                <View style={styles.volumeValRow}>
                  <Text style={[styles.volumeNum, { color: colors.text.primary }]}>
                    {volItem.value.toLocaleString()}
                  </Text>
                  <Text style={[Typography.caption, { color: colors.text.muted }]}>
                    {volItem.unit}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    { color: colors.text.muted, fontWeight: '400' },
                  ]}
                >
                  {volItem.desc}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="home"
        onClose={() => setDrawerOpen(false)}
      />

      <Modal
        visible={notifSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNotifSheetOpen(false)}
      >
        <Pressable
          style={[styles.notifOverlay, { backgroundColor: colors.bg.overlay }]}
          onPress={() => setNotifSheetOpen(false)}
        >
          <Pressable
            onPress={(pressEvent) => pressEvent.stopPropagation()}
            style={[
              styles.notifSheet,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.strong,
              },
            ]}
          >
            <View style={styles.notifHeader}>
              <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                알림 센터
                {unreadNotifCount > 0 ? ` (${unreadNotifCount})` : ''}
              </Text>
              <View style={styles.topRightIcons}>
                {unreadNotifCount > 0 ? (
                  <Pressable onPress={() => void handleMarkAllNotificationsRead()}>
                    <Text
                      style={[
                        Typography.caption,
                        { color: colors.brand.primary, fontWeight: '600' },
                      ]}
                    >
                      모두 읽음
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setNotifSheetOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={20} color={colors.text.muted} />
                </Pressable>
              </View>
            </View>

            <FlatList
              data={notificationsQuery.data ?? []}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.notifList}
              ListEmptyComponent={
                <Text
                  style={[
                    Typography.bodySm,
                    {
                      color: colors.text.muted,
                      textAlign: 'center',
                      paddingVertical: 28,
                    },
                  ]}
                >
                  새로운 기록 알림이 없습니다.
                </Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => void handleOpenNotification(item)}
                  style={[
                    styles.notifCard,
                    {
                      backgroundColor: item.unread
                        ? colors.brand.primarySoft
                        : colors.bg.subtle,
                      borderColor: item.unread
                        ? colors.brand.primaryBorder
                        : colors.border.default,
                    },
                  ]}
                >
                  <View style={styles.notifRowTop}>
                    <View
                      style={[
                        styles.domainColorDot,
                        {
                          backgroundColor: item.unread
                            ? colors.brand.primary
                            : colors.text.muted,
                        },
                      ]}
                    />
                    <Text
                      numberOfLines={2}
                      style={[
                        Typography.titleSm,
                        { color: colors.text.primary, flex: 1 },
                      ]}
                    >
                      {item.title}
                    </Text>
                  </View>
                  {item.preview ? (
                    <Text
                      numberOfLines={2}
                      style={[
                        Typography.caption,
                        { color: colors.text.secondary },
                      ]}
                    >
                      {item.preview}
                    </Text>
                  ) : null}
                  <Text
                    style={[
                      Typography.micro,
                      { color: colors.text.muted, fontWeight: '400' },
                    ]}
                  >
                    {item.time}
                    {item.actorName ? ` · ${item.actorName}` : ''}
                  </Text>
                </Pressable>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>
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
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  topRightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrollContent: {
    paddingHorizontal: Space.lg,
    paddingTop: 6,
    paddingBottom: 40,
    gap: 16,
  },
  hero: {
    gap: 2,
    paddingHorizontal: 2,
    paddingTop: 4,
  },
  heroGreeting: {
    fontSize: 23,
    lineHeight: 31,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  searchBubble: {
    height: 48,
    borderRadius: Radii.pill,
    borderWidth: 1,
    paddingHorizontal: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchBubbleText: {
    flex: 1,
    fontSize: 14.5,
  },
  quickRow: {
    flexDirection: 'row',
    paddingVertical: 6,
  },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    gap: 7,
  },
  quickIconBubble: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowGroup: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.3,
    paddingHorizontal: 2,
  },
  deckSegmentWrap: {
    flexDirection: 'row',
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  deckSegmentBtn: {
    flex: 1,
    height: 34,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deckSectionStack: {
    gap: 14,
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
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  infographicBody: {
    gap: Space.md,
  },
  donutWrap: {
    alignSelf: 'center',
    width: 108,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutSubText: {
    fontSize: 10.5,
    marginTop: 1,
  },
  domainBarList: {
    gap: 6,
  },
  domainBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: Radii.sm,
  },
  domainLabelCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    width: 74,
  },
  domainColorDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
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
    paddingHorizontal: 9,
    paddingVertical: 3.5,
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
    width: 32,
    gap: 4,
  },
  centuryCount: {
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  centuryTrack: {
    width: 14,
    height: 84,
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  centuryFill: {
    width: '100%',
    minHeight: 14,
    borderRadius: 7,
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
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 15,
    gap: 5,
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
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  notifOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  notifSheet: {
    maxHeight: '78%',
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    padding: Space.lg,
    paddingBottom: 32,
    gap: Space.md,
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  notifList: {
    gap: Space.sm,
    paddingBottom: 16,
  },
  notifCard: {
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  notifRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
})
