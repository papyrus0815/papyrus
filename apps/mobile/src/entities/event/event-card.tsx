import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { EventItem } from '@/src/shared/api/types'
import {
  formatEventPeriodShort,
  parseEventIsoDate,
  sortByStart,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useQuickActions } from '@/src/shared/lib/quick-actions-store'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  getDomainBarColor,
  getDomainIconName,
  getDomainVisual,
  getEventMarkDomain,
  getEventTypeLabel,
  Radii,
  Typography,
} from '@/src/shared/theme/tokens'

/** 분야를 색과 그림으로 알려 주는 동그란 표식 */
export function EventDomainMark({
  domain,
  size = 24,
}: {
  domain?: string | null
  size?: number
}) {
  const { scheme } = useTheme()
  const visual = getDomainVisual(domain)
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: scheme === 'dark' ? visual.darkBg : visual.lightBg,
      }}
    >
      <Ionicons
        name={getDomainIconName(domain) as keyof typeof Ionicons.glyphMap}
        size={Math.round(size * 0.55)}
        color={getDomainBarColor(domain, scheme)}
      />
    </View>
  )
}

function getCountryNames(event: EventItem): string[] {
  return [
    ...(event.relatedCountries ?? []).map((country) =>
      country.flagEmoji ? `${country.flagEmoji} ${country.name}` : country.name,
    ),
    ...(event.relatedHistoricalCountries ?? []).map(
      (histCountry) => histCountry.name,
    ),
  ]
}

export function formatCountryLine(event: EventItem, visibleCount: number): string | null {
  const names = getCountryNames(event)
  if (names.length === 0) return null
  const rest = names.length - visibleCount
  return `${names.slice(0, visibleCount).join(' · ')}${rest > 0 ? ` 외 ${rest}` : ''}`
}

/** 하위 사건을 제목과 때만으로 줄줄이 */
export function ChildEventList({ event }: { event: EventItem }) {
  const { colors } = useTheme()
  const childList = sortByStart(event.childEvents ?? [])
  const childCount = childList.length
  return (
    <View style={[styles.childList, { backgroundColor: colors.bg.subtle }]}>
      {childList.slice(0, 8).map((subEvent) => (
        <Pressable
          key={subEvent.id}
          onPress={() => {
            haptics.light()
            nav.toEventDetail(subEvent.id)
          }}
          style={styles.childRow}
        >
          <Text
            numberOfLines={1}
            style={[
              Typography.titleSm,
              styles.contentCol,
              { color: colors.text.primary },
            ]}
          >
            {subEvent.title}
          </Text>
          <Text style={[Typography.caption, { color: colors.text.muted }]}>
            {formatEventPeriodShort({
              startDate: subEvent.startDate,
              startDatePrecision: subEvent.startDatePrecision,
            })}
          </Text>
        </Pressable>
      ))}
      {childCount > 8 ? (
        <Pressable
          onPress={() => nav.toEventDetail(event.id)}
          style={styles.childRow}
        >
          <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
            나머지 {childCount - 8}건 보기
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** 연표에서 바로 앞 사건과 같은 해면 연도를 다시 쓰지 않는다 */
export function isSameEventYear(
  previous: EventItem | undefined,
  current: EventItem,
): boolean {
  const before = parseEventIsoDate(previous?.startDate)
  const now = parseEventIsoDate(current.startDate)
  if (!before || !now) return false
  return before.era === now.era && before.year === now.year
}

/**
 * 연표 한 줄 — 왼쪽 날짜 · 가운데 이어지는 선 · 오른쪽 사건
 */
export function EventTimelineItem({
  event,
  isFirst = false,
  isLast = false,
  showYear = true,
}: {
  event: EventItem
  isFirst?: boolean
  isLast?: boolean
  showYear?: boolean
}) {
  const openActions = useQuickActions((state) => state.open)
  const { colors } = useTheme()
  const parsed = parseEventIsoDate(event.startDate)
  const yearText = parsed
    ? `${parsed.era === 'BC' ? 'BC ' : ''}${parsed.year}`
    : '미상'
  const dayText =
    parsed?.month && event.startDatePrecision !== 'year'
      ? parsed.day && event.startDatePrecision !== 'month'
        ? `${parsed.month}.${parsed.day}`
        : `${parsed.month}월`
      : null

  const childCount = event.childEvents?.length ?? 0
  const metaLine = [
    getEventTypeLabel(event.type) ?? getDomainVisual(event.domain).label,
    formatCountryLine(event, 2),
    childCount > 0 ? `하위 ${childCount}` : null,
    event.parentEvent ? `‘${event.parentEvent.title}’의 하위` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        nav.toEventDetail(event.id)
      }}
      onLongPress={() => {
        haptics.medium()
        openActions({ kind: 'event', event })
      }}
      style={({ pressed }) => [styles.tlRow, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.tlDateCol}>
        {showYear ? (
          <Text
            numberOfLines={1}
            style={[styles.tlYearText, { color: colors.text.primary }]}
          >
            {yearText}
          </Text>
        ) : null}
        {dayText ? (
          <Text
            style={[
              Typography.caption,
              styles.tabular,
              { color: colors.text.muted, lineHeight: showYear ? 16 : 20 },
            ]}
          >
            {dayText}
          </Text>
        ) : null}
      </View>

      <View style={styles.tlRailCol}>
        <View
          style={[
            styles.tlLine,
            {
              backgroundColor: colors.border.default,
              top: isFirst ? 22 : 0,
            },
            isLast ? { height: isFirst ? 0 : 22 } : { bottom: 0 },
          ]}
        />
        <View style={[styles.tlMark, { backgroundColor: colors.bg.elevated }]}>
          <EventDomainMark domain={getEventMarkDomain(event.domain, event.type)} />
        </View>
      </View>

      <View style={styles.tlBody}>
        <Text
          numberOfLines={2}
          style={[styles.tlTitle, { color: colors.text.primary }]}
        >
          {keepWords(event.title)}
        </Text>
        <Text
          numberOfLines={1}
          style={[Typography.caption, { color: colors.text.muted }]}
        >
          {metaLine}
        </Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  contentCol: {
    flex: 1,
    gap: 3,
  },
  childList: {
    borderRadius: Radii.sm,
    paddingHorizontal: 13,
    paddingVertical: 5,
  },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 38,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  tlRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  tlDateCol: {
    width: 50,
    paddingTop: 12,
    alignItems: 'flex-end',
  },
  tlYearText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tlRailCol: {
    width: 24,
    alignItems: 'center',
  },
  tlLine: {
    position: 'absolute',
    width: 1.5,
  },
  tlMark: {
    marginTop: 10,
    borderRadius: 12,
  },
  tlBody: {
    flex: 1,
    paddingTop: 11,
    paddingBottom: 13,
    gap: 2,
  },
  tlTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
})
