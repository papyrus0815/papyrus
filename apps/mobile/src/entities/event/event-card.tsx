import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { resolveImageUrl } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import { formatEventPeriod, parseEventIsoDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  formatDomainPathLabel,
  getDomainBarColor,
  getDomainVisual,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

export function EventCard({
  event,
  compact = false,
}: {
  event: EventItem
  compact?: boolean
}) {
  const { colors, scheme } = useTheme()
  const isSaved = useBookmarkStore((state) => state.isBookmarked('event', event.id))
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)
  const [childrenExpanded, setChildrenExpanded] = useState(false)

  const period = formatEventPeriod(event)
  const domainVisual = getDomainVisual(event.domain)
  const dotColor = getDomainBarColor(event.domain, scheme)
  const categoryPath = formatDomainPathLabel(event.domain, event.type)
  const domainBg = scheme === 'dark' ? domainVisual.darkBg : domainVisual.lightBg
  const domainFg = scheme === 'dark' ? domainVisual.darkText : domainVisual.lightText
  const plainSummary = stripHtmlToPlain(event.description)

  const thumb = resolveImageUrl(
    event.thumbnail ||
      event.eventImages?.find((img) => img.isPrimary)?.imageUrl ||
      event.eventImages?.[0]?.imageUrl,
  )

  const countryChips = [
    ...(event.relatedCountries ?? []).map((country) =>
      country.flagEmoji ? `${country.flagEmoji} ${country.name}` : country.name,
    ),
    ...(event.relatedHistoricalCountries ?? []).map(
      (histCountry) => histCountry.name,
    ),
  ].slice(0, 3)

  const childList = event.childEvents ?? []
  const childCount = childList.length
  const deaths = event.deathsAtEvent ?? []
  const relatedCount = event.relatedCount ?? 0

  const seriesLabel =
    event.editionBadge && event.seriesTitle
      ? `${event.seriesTitle} · ${event.editionBadge}`
      : event.editionBadge || event.seriesTitle || null

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        nav.toEventDetail(event.id)
      }}
      onLongPress={() => {
        haptics.medium()
        nav.toEventEdit(event.id)
      }}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated,
          borderColor: pressed ? colors.brand.primaryBorder : colors.border.default,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}
    >
      {/* 상단 분야 컬러 도트 배지 · 연대 · 하위 사건 토글 · 북마크 */}
      <View style={styles.topRow}>
        <View style={styles.badgeGroup}>
          <View style={[styles.domainChip, { backgroundColor: domainBg }]}>
            <View style={[styles.domainDot, { backgroundColor: dotColor }]} />
            <Text
              numberOfLines={1}
              style={[Typography.micro, { color: domainFg }]}
            >
              {compact ? domainVisual.label : categoryPath}
            </Text>
          </View>

          <Text
            numberOfLines={1}
            style={[Typography.caption, { color: colors.text.muted }]}
          >
            {period}
          </Text>

          {event.kind === 'COLLECTION' || childCount > 0 ? (
            <Pressable
              onPress={() => {
                if (childCount > 0 && !compact) {
                  haptics.selection()
                  setChildrenExpanded((prev) => !prev)
                } else {
                  nav.toEventDetail(event.id)
                }
              }}
              hitSlop={6}
              style={[
                styles.collectionChip,
                { backgroundColor: colors.bg.subtle },
              ]}
            >
              <Ionicons
                name="git-branch-outline"
                size={11}
                color={colors.text.secondary}
              />
              <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                {childCount > 0 ? `하위 ${childCount}` : '묶음'}
              </Text>
              {childCount > 0 && !compact ? (
                <Ionicons
                  name={childrenExpanded ? 'chevron-up' : 'chevron-down'}
                  size={11}
                  color={colors.text.muted}
                />
              ) : null}
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => {
            haptics.selection()
            toggleBookmark({
              kind: 'event',
              id: event.id,
              title: event.title,
              subtitle: period,
              badge: domainVisual.label,
              imageUrl: event.thumbnail,
            })
          }}
          hitSlop={10}
          accessibilityLabel="북마크 토글"
          style={[
            styles.bookmarkCircle,
            {
              backgroundColor: isSaved ? colors.brand.primarySoft : 'transparent',
            },
          ]}
        >
          <Ionicons
            name={isSaved ? 'bookmark' : 'bookmark-outline'}
            size={16}
            color={isSaved ? colors.brand.primary : colors.text.muted}
          />
        </Pressable>
      </View>

      {/* 시리즈 회차 · 사망자 · 연관 인과 보조 배지 */}
      {!compact && (seriesLabel || deaths.length > 0 || relatedCount > 0) ? (
        <View style={styles.contextStrip}>
          {seriesLabel ? (
            <View
              style={[
                styles.contextPill,
                { backgroundColor: colors.brand.primarySoft },
              ]}
            >
              <Ionicons
                name="repeat-outline"
                size={11}
                color={colors.brand.primary}
              />
              <Text
                numberOfLines={1}
                style={[Typography.micro, { color: colors.brand.primary }]}
              >
                {seriesLabel}
              </Text>
            </View>
          ) : null}

          {deaths.length > 0 ? (
            <View
              style={[
                styles.contextPill,
                { backgroundColor: colors.status.dangerSoft },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[Typography.micro, { color: colors.text.danger }]}
              >
                {deaths[0].name} ({deaths[0].label})
                {deaths.length > 1 ? ` 외 ${deaths.length - 1}` : ''}
              </Text>
            </View>
          ) : null}

          {relatedCount > 0 ? (
            <View
              style={[
                styles.contextPill,
                { backgroundColor: colors.bg.subtle },
              ]}
            >
              <Ionicons
                name="git-network-outline"
                size={11}
                color={colors.text.secondary}
              />
              <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                연관 {relatedCount}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 제목 · 부제 · 요약 · 썸네일 */}
      <View style={styles.mainRow}>
        <View style={styles.contentCol}>
          <Text
            numberOfLines={compact ? 1 : 2}
            style={[styles.titleText, { color: colors.text.primary }]}
          >
            {event.title}
          </Text>

          {!compact && event.subtitle ? (
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: colors.text.accent }]}
            >
              {event.subtitle}
            </Text>
          ) : null}

          {!compact && plainSummary ? (
            <Text
              numberOfLines={2}
              style={[
                Typography.bodySm,
                { color: colors.text.secondary, lineHeight: 19 },
              ]}
            >
              {plainSummary}
            </Text>
          ) : null}
        </View>

        {thumb && !compact ? (
          <Image
            source={{ uri: thumb }}
            style={[
              styles.thumb,
              {
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.default,
              },
            ]}
            contentFit="cover"
            transition={160}
          />
        ) : null}
      </View>

      {/* 카드 내 하위 사건 미니 타임라인 아코디언 */}
      {!compact && childrenExpanded && childCount > 0 ? (
        <View
          style={[
            styles.subDrawer,
            {
              backgroundColor: colors.bg.subtle,
              borderColor: colors.border.hairline,
            },
          ]}
        >
          {childList.slice(0, 8).map((subEvent) => (
            <Pressable
              key={subEvent.id}
              onPress={() => {
                haptics.light()
                nav.toEventDetail(subEvent.id)
              }}
              style={styles.subDrawerRow}
            >
              <View
                style={[
                  styles.subDot,
                  { backgroundColor: colors.brand.primary },
                ]}
              />
              <Text
                numberOfLines={1}
                style={[
                  Typography.caption,
                  { color: colors.text.primary, flex: 1, fontWeight: '600' },
                ]}
              >
                {subEvent.title}
              </Text>
              <Text style={[Typography.micro, { color: colors.text.muted }]}>
                {formatEventPeriod(subEvent)}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={13}
                color={colors.text.muted}
              />
            </Pressable>
          ))}
          {childCount > 8 ? (
            <Pressable
              onPress={() => nav.toEventDetail(event.id)}
              style={styles.subMoreBtn}
            >
              <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                나머지 {childCount - 8}건 상세에서 보기
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* 하단 국가 · 장소 메타 */}
      {!compact && (countryChips.length > 0 || event.location) ? (
        <View style={styles.footerRow}>
          <View style={styles.countryRow}>
            {countryChips.map((label, idx) => (
              <View
                key={`${label}-${idx}`}
                style={[
                  styles.countryChip,
                  {
                    backgroundColor: colors.bg.subtle,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    { color: colors.text.secondary, fontWeight: '500' },
                  ]}
                >
                  {label}
                </Text>
              </View>
            ))}
            {event.location ? (
              <View style={styles.locationInline}>
                <Ionicons
                  name="location-outline"
                  size={12}
                  color={colors.text.muted}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    { color: colors.text.muted, fontWeight: '500' },
                  ]}
                >
                  {event.location}
                </Text>
              </View>
            ) : null}
          </View>

          <Ionicons
            name="chevron-forward"
            size={15}
            color={colors.text.muted}
          />
        </View>
      ) : null}
    </Pressable>
  )
}

/**
 * 연표 타임라인 뷰 행 (좌측 연도 스탬프 + 중앙 컬러 도트 레일 + 우측 정갈한 카드)
 */
export function EventTimelineItem({
  event,
  isLast = false,
}: {
  event: EventItem
  isLast?: boolean
}) {
  const { colors, scheme } = useTheme()
  const parsed = parseEventIsoDate(event.startDate)
  const yearBadge = parsed
    ? parsed.era === 'BC'
      ? `BC ${parsed.year}`
      : `${parsed.year}`
    : '미상'
  const subDate =
    parsed && parsed.month && event.startDatePrecision !== 'year'
      ? parsed.day && event.startDatePrecision === 'day'
        ? `${parsed.month}.${parsed.day}`
        : `${parsed.month}월`
      : null

  const dotColor = getDomainBarColor(event.domain, scheme)
  const domainVisual = getDomainVisual(event.domain)
  const childCount = event.childEvents?.length ?? 0

  const firstCountry = event.relatedCountries?.[0]
    ? `${event.relatedCountries[0].flagEmoji ? `${event.relatedCountries[0].flagEmoji} ` : ''}${event.relatedCountries[0].name}`
    : event.relatedHistoricalCountries?.[0]?.name ?? null

  return (
    <View style={styles.tlRow}>
      <View style={styles.tlYearCol}>
        <Text
          numberOfLines={1}
          style={[styles.tlYearText, { color: colors.text.primary }]}
        >
          {yearBadge}
        </Text>
        {subDate ? (
          <Text style={[Typography.micro, { color: colors.text.muted }]}>
            {subDate}
          </Text>
        ) : null}
      </View>

      <View style={styles.tlRailCol}>
        <View
          style={[
            styles.tlDotOuter,
            {
              backgroundColor:
                scheme === 'dark' ? domainVisual.darkBg : domainVisual.lightBg,
            },
          ]}
        >
          <View style={[styles.tlDotInner, { backgroundColor: dotColor }]} />
        </View>
        {!isLast ? (
          <View
            style={[
              styles.tlLine,
              { backgroundColor: colors.border.default },
            ]}
          />
        ) : null}
      </View>

      <Pressable
        onPress={() => {
          haptics.light()
          nav.toEventDetail(event.id)
        }}
        onLongPress={() => {
          haptics.medium()
          nav.toEventEdit(event.id)
        }}
        style={({ pressed }) => [
          styles.tlBubble,
          {
            backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated,
            borderColor: pressed
              ? colors.brand.primaryBorder
              : colors.border.default,
          },
        ]}
      >
        <View style={styles.tlBubbleTop}>
          <View style={[styles.domainDot, { backgroundColor: dotColor }]} />
          <Text style={[Typography.micro, { color: dotColor }]}>
            {formatDomainPathLabel(event.domain, event.type)}
          </Text>
          {firstCountry ? (
            <Text
              numberOfLines={1}
              style={[Typography.micro, { color: colors.text.muted, flex: 1 }]}
            >
              · {firstCountry}
            </Text>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {childCount > 0 ? (
            <Text style={[Typography.micro, { color: colors.text.muted }]}>
              하위 {childCount}
            </Text>
          ) : null}
        </View>
        <Text
          numberOfLines={2}
          style={[
            Typography.titleSm,
            { color: colors.text.primary, fontWeight: '700' },
          ]}
        >
          {event.title}
        </Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 16,
    gap: 9,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
    flex: 1,
  },
  domainChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: Radii.pill,
    maxWidth: 175,
  },
  domainDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  collectionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: Radii.pill,
  },
  bookmarkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  contextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    maxWidth: 220,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  contentCol: {
    flex: 1,
    gap: 4,
  },
  titleText: {
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  thumb: {
    width: 62,
    height: 62,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  subDrawer: {
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 11,
    gap: 7,
  },
  subDrawerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 3,
  },
  subDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  subMoreBtn: {
    paddingTop: 4,
    alignItems: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  countryChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.xs,
    maxWidth: 145,
  },
  locationInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    maxWidth: 140,
  },
  tlRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  tlYearCol: {
    width: 54,
    paddingTop: 11,
    alignItems: 'flex-end',
  },
  tlYearText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tlRailCol: {
    width: 18,
    alignItems: 'center',
  },
  tlDotOuter: {
    marginTop: 11,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlDotInner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  tlLine: {
    flex: 1,
    width: 1.5,
    marginTop: 2,
  },
  tlBubble: {
    flex: 1,
    marginBottom: 9,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 4,
  },
  tlBubbleTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
})
