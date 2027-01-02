import React, { useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { EventTimelineItem } from '@/src/entities/event/event-card'
import { PersonListRow } from '@/src/entities/person/person-card'
import {
  ALL_EVENTS_PARAMS,
  eventsApi,
  historicalCountriesApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import type { EventItem, Person } from '@/src/shared/api/types'
import { formatEraSpan, getCenturyLabel } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup } from '@/src/shared/ui/list-row'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { SideScroll } from '@/src/shared/ui/side-scroll'
import {
  type AliveEntry,
  buildYearPage,
  describeDistance,
  stepYear,
  yearLabel,
} from '@/src/widgets/year/year.lib'

const FIRST_EVENTS = 12
const FACES = 15
const FIRST_ROWS = 6

/** 한 해를 통째로 — 그해에 일어난 일, 살던 사람, 있던 나라 */
export default function YearScreen() {
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ year: string }>()
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(() => Number(params.year) || thisYear)
  const scrollRef = useRef<ScrollView>(null)

  const eventsQuery = useQuery({
    queryKey: qk.events.list(ALL_EVENTS_PARAMS),
    queryFn: () => eventsApi.getEvery(ALL_EVENTS_PARAMS),
  })
  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
  })
  const politiesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
  })
  const queries = [eventsQuery, personsQuery, politiesQuery]
  const failed = queries.find((query) => query.isError && !query.data)

  const page = useMemo(
    () =>
      eventsQuery.data && personsQuery.data && politiesQuery.data
        ? buildYearPage(year, {
            events: eventsQuery.data,
            persons: personsQuery.data,
            polities: politiesQuery.data,
          })
        : null,
    [year, eventsQuery.data, personsQuery.data, politiesQuery.data],
  )

  const goTo = (nextYear: number) => {
    haptics.selection()
    setYear(nextYear)
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader title="한 해 펼쳐 보기" onBack={() => nav.back()} />
      <View style={styles.yearRow}>
        <YearStep year={stepYear(year, -1)} label="앞 해" onPress={goTo} />
        <View style={styles.yearNow}>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[
              styles.yearText,
              year < 0 && styles.yearTextLong,
              { color: colors.text.primary },
            ]}
          >
            {yearLabel(year)}
          </Text>
          <Text style={[Typography.caption, { color: colors.text.muted }]}>
            {`${getCenturyLabel(year < 0 ? 'BC' : 'AD', Math.abs(year))} · ${describeDistance(year, thisYear)}`}
          </Text>
        </View>
        <YearStep year={stepYear(year, 1)} label="다음 해" onPress={goTo} />
      </View>
      {failed ? (
        <ErrorState
          error={failed.error}
          onRetry={() => {
            for (const query of queries) if (query.isError) void query.refetch()
          }}
        />
      ) : !page ? (
        <LoadingState label="그해의 쪽을 펼치고 있어요" />
      ) : (
        // 해가 바뀌면 펼쳐 둔 목록도 처음으로 돌아간다
        <ScrollView key={year} ref={scrollRef} contentContainerStyle={styles.content}>
          {page.happened.length > 0 ? (
            <DetailSection title="일어난 일" count={page.happened.length}>
              <EventLine events={page.happened} />
            </DetailSection>
          ) : (
            <EmptyState
              title="이 해에 적힌 일은 아직 없어요"
              description="가까운 해로 건너가 볼까요?"
            />
          )}
          {page.happened.length === 0 ? (
            <View style={styles.jumps}>
              {[page.previous, page.next].map((near) =>
                near === null ? null : (
                  <Pressable
                    key={near}
                    accessibilityRole="button"
                    onPress={() => goTo(near)}
                    style={({ pressed }) => [
                      styles.jump,
                      { backgroundColor: colors.bg.subtle, opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                      {yearLabel(near)}
                    </Text>
                  </Pressable>
                ),
              )}
            </View>
          ) : null}

          {page.ongoing.length > 0 ? (
            <DetailSection title="이어지던 일" count={page.ongoing.length}>
              <EventLine events={page.ongoing} showYear />
            </DetailSection>
          ) : null}

          {page.alive.length > 0 ? <AliveFaces entries={page.alive} /> : null}
          <PeopleSection title="태어난 사람" persons={page.born} />
          <PeopleSection title="떠난 사람" persons={page.died} />

          {page.polities.length > 0 ? (
            <DetailSection title="그해 있던 나라" count={page.polities.length}>
              <RowGroup
                items={page.polities}
                keyOf={({ polity }) => polity.id}
                firstVisible={FIRST_ROWS}
                renderRow={({ polity, change }) => (
                  <ListRow
                    leading={
                      <AvatarThumb
                        uri={polity.thumbnailUrl}
                        name={polity.name}
                        rounded={false}
                      />
                    }
                    title={polity.name}
                    meta={formatEraSpan(polity)}
                    trailing={
                      change === 'founded'
                        ? '이 해에 섬'
                        : change === 'ended'
                          ? '이 해에 끝남'
                          : null
                    }
                    onPress={() => nav.toHistoricalCountryDetail(polity.id)}
                  />
                )}
              />
            </DetailSection>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

/** 앞뒤 해로 한 걸음 */
function YearStep({
  year,
  label,
  onPress,
}: {
  year: number
  label: string
  onPress: (year: number) => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${yearLabel(year)}`}
      hitSlop={8}
      onPress={() => onPress(year)}
      style={({ pressed }) => [
        styles.step,
        { backgroundColor: colors.bg.subtle, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text style={[Typography.titleSm, styles.tabular, { color: colors.text.secondary }]}>
        {Math.abs(year)}
      </Text>
    </Pressable>
  )
}

function EventLine({
  events,
  showYear = false,
}: {
  events: EventItem[]
  showYear?: boolean
}) {
  const { colors } = useTheme()
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? events : events.slice(0, FIRST_EVENTS)
  const restCount = events.length - shown.length
  return (
    <View>
      {shown.map((event, index) => (
        <EventTimelineItem
          key={event.id}
          event={event}
          showYear={showYear}
          isFirst={index === 0}
          isLast={index === shown.length - 1}
        />
      ))}
      {restCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.selection()
            setExpanded(true)
          }}
          style={({ pressed }) => [styles.more, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
            {restCount}개 더 있어요
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.text.muted} />
        </Pressable>
      ) : null}
    </View>
  )
}

/** 그해를 살던 얼굴들 — 몇 살이었는지와 함께 */
function AliveFaces({ entries }: { entries: AliveEntry[] }) {
  const { colors } = useTheme()
  return (
    <DetailSection title="그해 이 사람들은" count={entries.length}>
      <SideScroll contentContainerStyle={styles.faces}>
        {entries.slice(0, FACES).map(({ person, age, office }) => {
          const name = person.regnalName || formatPersonDisplayName(person)
          return (
            <Pressable
              key={person.id}
              accessibilityRole="button"
              accessibilityLabel={[name, office, `${age}살`].filter(Boolean).join(' ')}
              onPress={() => {
                haptics.light()
                nav.toPersonDetail(person.id)
              }}
              style={({ pressed }) => [styles.face, { opacity: pressed ? 0.5 : 1 }]}
            >
              <AvatarThumb uri={person.profileImageUrl} name={name} size={60} />
              <Text
                numberOfLines={2}
                style={[Typography.caption, styles.faceName, { color: colors.text.primary }]}
              >
                {keepWords(name)}
              </Text>
              <Text
                numberOfLines={2}
                style={[Typography.micro, styles.faceNote, { color: colors.text.muted }]}
              >
                {keepWords([office, `${age}살`].filter(Boolean).join(' · '))}
              </Text>
            </Pressable>
          )
        })}
      </SideScroll>
    </DetailSection>
  )
}

function PeopleSection({ title, persons }: { title: string; persons: Person[] }) {
  if (persons.length === 0) return null
  return (
    <DetailSection title={title} count={persons.length}>
      <RowGroup
        items={persons}
        keyOf={(person) => person.id}
        firstVisible={FIRST_ROWS}
        renderRow={(person) => <PersonListRow person={person} />}
      />
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingBottom: Space.md,
  },
  yearNow: { flex: 1, alignItems: 'center' },
  yearText: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  yearTextLong: { fontSize: 25 },
  step: {
    minWidth: 64,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  tabular: { fontVariant: ['tabular-nums'] },
  content: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.sm,
    paddingBottom: 48,
    gap: 12,
  },
  jumps: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Space.sm,
    marginTop: -36,
    marginBottom: Space.xl,
  },
  jump: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: Radii.pill,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
  },
  faces: { gap: Space.sm },
  face: { width: 80, alignItems: 'center', gap: 4 },
  faceNote: { textAlign: 'center' },
  faceName: { textAlign: 'center', fontWeight: '600' },
})
