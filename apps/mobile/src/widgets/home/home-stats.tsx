import React, { useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import type {
  EventItem,
  HistoricalCountry,
  Person,
} from '@/src/shared/api/types'
import { parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EVENT_DOMAIN_ORDER,
  EVENT_DOMAINS,
  type EventDomainKey,
  getDomainBarColor,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

type EraAxis = 'events' | 'persons' | 'polities'

const ERA_AXES: { key: EraAxis; label: string }[] = [
  { key: 'events', label: '사건' },
  { key: 'persons', label: '인물' },
  { key: 'polities', label: '옛 나라' },
]

const BAR_MAX = 96

function signedYearToCentury(signedYear: number | null): number | null {
  if (!signedYear || !Number.isFinite(signedYear)) return null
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

/** 모인 기록이 어느 시대·어느 분야에 몰려 있는지 */
export function HomeStats({
  events,
  eventsLoading,
  persons,
  polities,
}: {
  events: EventItem[]
  eventsLoading: boolean
  persons: Person[]
  polities: HistoricalCountry[]
}) {
  const { colors, scheme } = useTheme()
  const [axis, setAxis] = useState<EraAxis>('events')
  const centuryScrollRef = useRef<ScrollView>(null)

  const centuries = useMemo(() => {
    const years =
      axis === 'events'
        ? events.map(getEventSignedYear)
        : axis === 'persons'
          ? persons.map((person) =>
              toSignedYear(
                person.birthEra ?? person.floruitEra,
                person.birthYear ?? person.floruitStartYear,
              ),
            )
          : polities.map((polity) =>
              toSignedYear(polity.startEra, polity.startYear),
            )
    const counts = new Map<number, number>()
    for (const year of years) {
      const century = signedYearToCentury(year)
      if (century != null) counts.set(century, (counts.get(century) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((left, right) => left[0] - right[0])
      .map(([century, count]) => ({ century, count }))
  }, [axis, events, persons, polities])

  const domains = useMemo(() => {
    const counts = new Map<EventDomainKey, number>()
    for (const eventItem of events) {
      const domain =
        eventItem.domain in EVENT_DOMAINS ? eventItem.domain : 'OTHER'
      counts.set(domain, (counts.get(domain) ?? 0) + 1)
    }
    return EVENT_DOMAIN_ORDER.map((domain) => ({
      domain,
      count: counts.get(domain) ?? 0,
    })).filter((entry) => entry.count > 0)
  }, [events])

  const maxCentury = Math.max(1, ...centuries.map((entry) => entry.count))
  const maxDomain = Math.max(1, ...domains.map((entry) => entry.count))
  const waiting = (
    <Text style={[Typography.bodyMd, styles.note, { color: colors.text.muted }]}>
      {eventsLoading ? '한 건씩 세고 있어요' : '아직 셀 기록이 없어요'}
    </Text>
  )

  return (
    <>
      <View style={styles.section}>
        <View style={styles.titleRow}>
          <Text style={[Typography.titleLg, styles.title, { color: colors.text.primary }]}>
            어느 시대가 많을까요?
          </Text>
          <View style={styles.axes}>
            {ERA_AXES.map((option) => {
              const active = axis === option.key
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  hitSlop={8}
                  onPress={() => {
                    haptics.selection()
                    setAxis(option.key)
                  }}
                >
                  <Text
                    style={[
                      Typography.titleSm,
                      { color: active ? colors.brand.primary : colors.text.muted },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>
        {centuries.length === 0 ? (
          waiting
        ) : (
          <ScrollView
            key={axis}
            ref={centuryScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            onContentSizeChange={() =>
              // 기록이 몰려 있는 가까운 시대부터 보여 준다
              centuryScrollRef.current?.scrollToEnd({ animated: false })
            }
            contentContainerStyle={styles.centuries}
          >
            {centuries.map((entry) => (
              <View key={entry.century} style={styles.century}>
                <Text style={[styles.count, { color: colors.text.secondary }]}>
                  {entry.count}
                </Text>
                <View
                  style={[
                    styles.bar,
                    {
                      // 적어도 보이게만 — 높이는 건수 그대로 견줄 수 있어야 한다
                      height: Math.max(3, (entry.count / maxCentury) * BAR_MAX),
                      backgroundColor:
                        entry.count === maxCentury
                          ? colors.brand.primary
                          : colors.brand.primaryBorder,
                    },
                  ]}
                />
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  {entry.century < 0
                    ? `전 ${Math.abs(entry.century)}세기`
                    : `${entry.century}세기`}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.titleRow}>
          <Text style={[Typography.titleLg, styles.title, { color: colors.text.primary }]}>
            어떤 일이 많을까요?
          </Text>
          {events.length > 0 ? (
            <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
              하위 사건까지 {events.length.toLocaleString()}건
            </Text>
          ) : null}
        </View>
        {domains.length === 0 ? (
          waiting
        ) : (
          <View style={styles.domains}>
            {domains.map((entry) => (
              <View key={entry.domain} style={styles.domain}>
                <Text
                  style={[
                    Typography.titleSm,
                    styles.domainLabel,
                    { color: colors.text.primary },
                  ]}
                >
                  {EVENT_DOMAINS[entry.domain].label}
                </Text>
                <View style={styles.domainTrack}>
                  <View
                    style={[
                      styles.domainFill,
                      {
                        width: `${Math.max(1, (entry.count / maxDomain) * 100)}%`,
                        backgroundColor: getDomainBarColor(entry.domain, scheme),
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.domainCount, { color: colors.text.secondary }]}>
                  {entry.count.toLocaleString()}건 ·{' '}
                  {formatShare(entry.count / events.length)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </>
  )
}

/** 있는데 0%라고 하지 않는다 */
function formatShare(share: number): string {
  const percent = Math.round(share * 100)
  return percent === 0 ? '1% 미만' : `${percent}%`
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Space.lg,
  },
  title: { flex: 1, fontSize: 19, lineHeight: 26, fontWeight: '700' },
  note: { paddingHorizontal: Space.lg },
  axes: { flexDirection: 'row', gap: 14 },
  centuries: {
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: Space.lg,
  },
  century: { alignItems: 'center', gap: 6, minWidth: 40 },
  count: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  bar: { width: 22, borderRadius: 6 },
  domains: { gap: 13, paddingHorizontal: Space.lg },
  domain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  domainLabel: { width: 60 },
  domainTrack: { flex: 1 },
  domainFill: { height: 8, borderRadius: Radii.pill },
  domainCount: {
    width: 92,
    fontSize: 12.5,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
})
