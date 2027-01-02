import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { formatCountryLine } from '@/src/entities/event/event-card'
import type { EventItem } from '@/src/shared/api/types'
import { formatEventPeriodShort, formatPersonLifespan, parseEventIsoDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useQuickActions } from '@/src/shared/lib/quick-actions-store'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { BrandMark, Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { PapyrusMark } from '@/src/shared/ui/papyrus-mark'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { type Anniversary, describeAnniversary } from './anniversary.lib'

/** 시작한 날이 오늘일 때만 '몇 년 전'이라고 한다 — 끝난 날이 오늘이면 그 해로 센다 */
function describeYearsAgo(event: EventItem): string {
  const now = new Date()
  for (const [isoDate, suffix] of [
    [event.startDate, ''],
    [event.endDate, ' 끝난 일'],
  ] as const) {
    const parsed = parseEventIsoDate(isoDate)
    if (
      parsed &&
      parsed.era !== 'BC' &&
      parsed.month === now.getMonth() + 1 &&
      parsed.day === now.getDate()
    ) {
      const years = now.getFullYear() - parsed.year
      return years > 0 ? `${years}년 전 오늘${suffix}` : `바로 오늘${suffix}`
    }
  }
  return '역사 속 오늘'
}

/** 홈의 첫 장면 — 오늘 있었던 일, 없으면 오늘이나 가까운 날의 사람 하나를 크게 */
export function TodayCard({
  event,
  anniversary,
  loading,
}: {
  event: EventItem | undefined
  /** 오늘 적힌 사건이 없을 때 대신 보일 사람 */
  anniversary: Anniversary | undefined
  loading: boolean
}) {
  const openActions = useQuickActions((state) => state.open)
  const figure = event ? undefined : anniversary
  const figureName = figure ? formatPersonDisplayName(figure.person) : ''
  const childCount = event?.childEvents?.length ?? 0
  const kicker = event
    ? describeYearsAgo(event)
    : figure
      ? describeAnniversary(figure, new Date())
      : '역사 속 오늘'
  const title = event
    ? event.title
    : figure
    ? figure.person.regnalName || figureName
    : loading
      ? '오늘의 쪽을 찾고 있어요'
      : '오늘은 조용한 날이었나 봐요'
  const note = event
    ? [
        formatEventPeriodShort(event),
        formatCountryLine(event, 2) ?? event.location,
        childCount > 0 ? `하위 사건 ${childCount}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : figure
    ? [
        figure.person.regnalName ? figureName : null,
        // 생몰년이 줄 끝에서 둘로 갈리지 않게
        formatPersonLifespan(figure.person).replace(/ /g, '\u00A0'),
      ]
        .filter(Boolean)
        .join(' · ')
    : loading
      ? ' '
      : '오늘 날짜의 사건을 적으면 여기에 나와요'

  return (
    <Pressable
      accessibilityRole="button"
      disabled={loading}
      onPress={() => {
        haptics.light()
        if (event) nav.toEventDetail(event.id)
        else if (figure) nav.toPersonDetail(figure.person.id)
        else nav.toEventCreate()
      }}
      onLongPress={
        event
          ? () => {
              haptics.medium()
              openActions({ kind: 'event', event })
            }
          : undefined
      }
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text style={[Typography.titleSm, { color: BrandMark.softText }]}>
          {kicker}
        </Text>
        <Text numberOfLines={3} style={styles.title}>
          {keepWords(title)}
        </Text>
        <Text
          numberOfLines={2}
          style={[Typography.bodySm, { color: BrandMark.softText }]}
        >
          {note}
        </Text>
      </View>
      {figure?.person.profileImageUrl ? (
        <View style={styles.face}>
          <AvatarThumb uri={figure.person.profileImageUrl} name={figureName} size={84} />
        </View>
      ) : (
        <PapyrusMark size={92} mood={event || figure || loading ? 'happy' : 'bye'} />
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 128,
    marginHorizontal: Space.lg,
    paddingLeft: 20,
    paddingRight: 10,
    paddingVertical: 18,
    borderRadius: Radii.lg,
    backgroundColor: BrandMark.background,
  },
  pressed: { opacity: 0.9 },
  text: { flex: 1, gap: 5 },
  face: { paddingRight: 8 },
  title: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: BrandMark.roll,
  },
})
