import React, { useMemo, useRef, useState } from 'react'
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
import { gradeLabel } from '@/src/shared/lib/grade'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { ListRow, RowDivider } from '@/src/shared/ui/list-row'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  RailTriggerButton,
} from '@/src/shared/ui/primitives'
import { PapyrusMark } from '@/src/shared/ui/papyrus-mark'
import { HomeStats } from '@/src/widgets/home/home-stats'
import { NotificationSheet } from '@/src/widgets/home/notification-sheet'
import { RecentStrip } from '@/src/widgets/home/recent-strip'
import { describeAnniversary, findAnniversaries } from '@/src/widgets/home/anniversary.lib'
import { TodayCard } from '@/src/widgets/home/today-card'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import {
  BrandMark,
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

/** 다 받아 세는 통계는 여기까지 내려왔을 때 시작한다 */
const STATS_LEAD = 500

function EventRows({ events }: { events: EventItem[] }) {
  return (
    <View>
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
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const refreshMe = useAuthStore((state) => state.refreshMe)
  const bookmarkCount = useBookmarkStore((state) => state.items.length)

  const statsTopRef = useRef(Number.POSITIVE_INFINITY)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [notifSheetOpen, setNotifSheetOpen] = useState(false)
  const [statsNear, setStatsNear] = useState(false)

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

  // 통계는 일부만 세면 거짓이 되므로, 통계 가까이 내려왔을 때 전체를 받아 센다
  const allEventsQuery = useQuery({
    queryKey: qk.events.list(ALL_EVENTS_PARAMS),
    queryFn: () => eventsApi.getEvery(ALL_EVENTS_PARAMS),
    enabled: statsNear,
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

  const allEvents = allEventsQuery.data ?? []
  const recentEvents = recentEventsQuery.data ?? []
  const [todayEvent, ...moreToday] = onThisDayQuery.data ?? []
  const anniversaries = useMemo(
    () => findAnniversaries(personsQuery.data ?? [], new Date()),
    [personsQuery.data],
  )
  const cardFigure = todayEvent ? undefined : anniversaries[0]
  const todayPeople = anniversaries
    .filter((entry) => entry.daysAway === 0 && entry !== cardFigure)
    .slice(0, 5)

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


  const displayName = user?.displayName || user?.account || '기록자'

  const goTab = (tabPath: string) => {
    haptics.light()
    router.navigate(tabPath as Href)
  }

  const quickTiles = [
    {
      icon: 'create-outline' as const,
      label: '새 사건',
      onPress: () => nav.toEventCreate(),
    },
    {
      icon: 'person-add-outline' as const,
      label: '새 인물',
      onPress: () => nav.toPersonCreate(),
    },
    {
      icon: 'sparkles-outline' as const,
      label: 'AI에게 묻기',
      onPress: () => nav.toAiCopilot(),
    },
    {
      icon: 'bookmark-outline' as const,
      label: '모아 둔 기록',
      onPress: () => nav.toBookmarks(),
    },
  ]

  const totals: {
    label: string
    unit: string
    /** 아직 모르면 undefined — 0이라고 하지 않는다 */
    count: number | undefined
    onPress: () => void
  }[] = [
    {
      label: '사건',
      unit: '건',
      count: eventsCountQuery.data?.total,
      onPress: () => goTab('/(tabs)/events'),
    },
    {
      label: '인물',
      unit: '명',
      count: personsQuery.data?.length,
      onPress: () => goTab('/(tabs)/persons'),
    },
    {
      label: '오늘날 나라',
      unit: '곳',
      count: countriesQuery.data?.length,
      onPress: () => goTab('/(tabs)/atlas'),
    },
    {
      label: '옛 나라',
      unit: '곳',
      count: histCountriesQuery.data?.length,
      onPress: () => goTab('/(tabs)/atlas'),
    },
    {
      label: '가문',
      unit: '곳',
      count: dynastiesQuery.data?.length,
      onPress: () => goTab('/(tabs)/atlas'),
    },
    {
      label: '책갈피',
      unit: '개',
      count: bookmarkCount,
      onPress: () => nav.toBookmarks(),
    },
  ]

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.topBar}>
        <View style={[styles.mark, { backgroundColor: BrandMark.background }]}>
          <PapyrusMark size={27} />
        </View>
        <Text style={[styles.brand, { color: colors.text.primary }]}>파피루스</Text>
        <HeaderIconButton
          icon={
            unreadNotifCount > 0 ? 'notifications' : 'notifications-outline'
          }
          label={
            unreadNotifCount > 0 ? `새 소식 ${unreadNotifCount}개` : '소식'
          }
          onPress={() => setNotifSheetOpen(true)}
        />
        <RailTriggerButton onPress={() => setDrawerOpen(true)} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onScroll={({ nativeEvent }) => {
          const seenBottom =
            nativeEvent.contentOffset.y + nativeEvent.layoutMeasurement.height
          if (!statsNear && seenBottom > statsTopRef.current - STATS_LEAD) {
            setStatsNear(true)
          }
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View style={styles.greeting}>
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            {today.month}월 {today.day}일 {today.weekday}요일
            {user?.gradeCode ? ` · ${gradeLabel(user.gradeCode)}` : ''}
          </Text>
          <Text style={[styles.hello, { color: colors.text.primary }]}>
            {displayName}님, 안녕하세요
          </Text>
        </View>

        {onThisDayQuery.isError ? null : (
          <TodayCard
            event={todayEvent}
            anniversary={cardFigure}
            loading={
              onThisDayQuery.isLoading || (!todayEvent && personsQuery.isLoading)
            }
          />
        )}

        <View style={styles.quickRow}>
          {quickTiles.map((tile) => (
            <Pressable
              key={tile.label}
              accessibilityRole="button"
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
                style={[
                  styles.quickIcon,
                  { backgroundColor: colors.brand.primarySoft },
                ]}
              >
                <Ionicons name={tile.icon} size={22} color={colors.brand.primary} />
              </View>
              <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                {tile.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          accessibilityRole="search"
          onPress={() => {
            haptics.light()
            nav.toSearch()
          }}
          style={({ pressed }) => [
            styles.search,
            { backgroundColor: colors.bg.subtle, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Ionicons name="search" size={17} color={colors.text.muted} />
          <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
            누구를, 무엇을 찾으세요?
          </Text>
        </Pressable>

        <RecentStrip />

        {moreToday.length > 0 ? (
          <View style={styles.section}>
            <Text
              style={[
                styles.sectionText,
                styles.sectionTitle,
                { color: colors.text.primary },
              ]}
            >
              오늘 있었던 다른 일
            </Text>
            <EventRows events={moreToday} />
          </View>
        ) : null}

        {todayPeople.length > 0 ? (
          <View style={styles.section}>
            <Text
              style={[
                styles.sectionText,
                styles.sectionTitle,
                { color: colors.text.primary },
              ]}
            >
              오늘의 인물
            </Text>
            {todayPeople.map((entry, index) => {
              const name = formatPersonDisplayName(entry.person)
              return (
                <React.Fragment key={`${entry.kind}-${entry.person.id}`}>
                  {index > 0 ? <RowDivider /> : null}
                  <ListRow
                    leading={
                      <AvatarThumb uri={entry.person.profileImageUrl} name={name} size={44} />
                    }
                    title={entry.person.regnalName || name}
                    meta={describeAnniversary(entry, new Date())}
                    onPress={() => nav.toPersonDetail(entry.person.id)}
                  />
                </React.Fragment>
              )
            })}
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text
              style={[
                styles.sectionText,
                styles.flex,
                { color: colors.text.primary },
              ]}
            >
              최근 일어난 사건
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => goTab('/(tabs)/events')}
            >
              <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                모두 보기
              </Text>
            </Pressable>
          </View>
          {recentEvents.length > 0 ? (
            <EventRows events={recentEvents} />
          ) : recentEventsQuery.isError ? (
            <ErrorState
              error={recentEventsQuery.error}
              onRetry={() => void onRefresh()}
            />
          ) : recentEventsQuery.isLoading ? (
            <LoadingState label="사건을 펼치고 있어요" />
          ) : (
            <EmptyState
              title="아직 적힌 사건이 없어요"
              description="첫 사건을 적으면 여기부터 채워져요."
              actionLabel="첫 사건 적기"
              onAction={() => nav.toEventCreate()}
            />
          )}
        </View>

        <View style={styles.section}>
          <Text
            style={[
              styles.sectionText,
              styles.sectionTitle,
              { color: colors.text.primary },
            ]}
          >
            지금까지 모은 기록
          </Text>
          <View style={styles.totals}>
            {totals.map((entry) => (
              <Pressable
                key={entry.label}
                accessibilityRole="button"
                onPress={() => {
                  haptics.light()
                  entry.onPress()
                }}
                style={({ pressed }) => [
                  styles.total,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.totalNumber, { color: colors.text.primary }]}>
                  {entry.count?.toLocaleString() ?? '–'}
                  <Text style={[Typography.caption, { color: colors.text.muted }]}>
                    {' '}
                    {entry.unit}
                  </Text>
                </Text>
                <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                  {entry.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View
          style={styles.stats}
          onLayout={({ nativeEvent }) => {
            statsTopRef.current = nativeEvent.layout.y
          }}
        >
          {/* 못 받았을 때 '없다'고 하지 않도록 통째로 접는다 */}
          {allEventsQuery.isError || recentEventsQuery.isError ? null : (
            <HomeStats
              events={allEvents}
              eventsLoading={!allEventsQuery.data}
              persons={personsQuery.data ?? []}
              polities={histCountriesQuery.data ?? []}
            />
          )}
        </View>
      </ScrollView>

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="home"
        onClose={() => setDrawerOpen(false)}
      />
      <NotificationSheet
        visible={notifSheetOpen}
        items={notificationsQuery.data ?? []}
        onOpen={(item) => void handleOpenNotification(item)}
        onReadAll={() => void handleMarkAllNotificationsRead()}
        onClose={() => setNotifSheetOpen(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  sectionText: { fontSize: 19, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingLeft: Space.lg,
    paddingRight: Space.sm,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    flex: 1,
    marginLeft: 9,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  // 줄은 화면 끝까지 닿고, 나머지는 각자 좌우 여백을 둔다
  scrollContent: { paddingTop: 8, paddingBottom: 48, gap: 20 },
  greeting: { gap: 2, paddingHorizontal: Space.lg },
  hello: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  quickRow: { flexDirection: 'row', paddingHorizontal: Space.sm },
  quickTile: { flex: 1, alignItems: 'center', gap: 7 },
  quickIcon: {
    width: 52,
    height: 52,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    marginHorizontal: Space.lg,
    paddingHorizontal: 17,
    borderRadius: Radii.md,
  },
  section: { gap: 8, marginTop: 20 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
  },
  sectionTitle: { paddingHorizontal: Space.lg },
  totals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 18,
    paddingTop: 8,
    paddingHorizontal: Space.lg,
  },
  total: { width: '33.33%', gap: 1 },
  totalNumber: {
    fontSize: 22,
    lineHeight: 29,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  stats: { gap: 36, marginTop: 16 },
})
