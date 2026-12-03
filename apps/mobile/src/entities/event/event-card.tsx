import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { resolveImageUrl } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import { formatEventPeriod } from '@/src/shared/lib/date'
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

/**
 * web-admin Dashboard/Events의 EventCard 디자인 1:1 이식:
 * - 다크 #171717/#1d1d1f + 1px solid #2a2a2e, radius 12px
 * - 좌측 얇은 2pxx20px 분야 액센트 상태 바 (left: 10px, top: 15px)
 * - EventTitle(14px semibold) → era · 분야 › 세부 메타 줄(MetaDot) → 요약 2줄 → ▶ 자세히 보기 칩
 */
export function EventCard({
  event,
  compact = false,
}: {
  event: EventItem
  compact?: boolean
}) {
  const { colors, scheme } = useTheme()
  const isSaved = useBookmarkStore((s) => s.isBookmarked('event', event.id))
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark)

  const period = formatEventPeriod(event)
  const categoryPath = formatDomainPathLabel(event.domain, event.type)
  const accentColor = getDomainBarColor(event.domain, scheme)
  const plainSummary = stripHtmlToPlain(event.description)

  const thumb = resolveImageUrl(
    event.thumbnail ||
      event.eventImages?.find((img) => img.isPrimary)?.imageUrl ||
      event.eventImages?.[0]?.imageUrl,
  )

  const countryChips = [
    ...(event.relatedCountries ?? []).map((c) =>
      c.flagEmoji ? `${c.flagEmoji} ${c.name}` : c.name,
    ),
    ...(event.relatedHistoricalCountries ?? []).map((hc) => hc.name),
  ].slice(0, 3)

  const childCount = event.childEvents?.length ?? 0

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
          borderColor: pressed ? colors.border.strong : colors.border.default,
        },
      ]}
    >
      {/* web-admin EventCard::before 좌측 2px 상태 바 */}
      <View
        style={[
          styles.leftStatusBar,
          { backgroundColor: accentColor },
        ]}
      />

      <View style={styles.mainRow}>
        <View style={styles.contentCol}>
          <View style={styles.titleRow}>
            <Text
              numberOfLines={1}
              style={[
                Typography.titleMd,
                { color: colors.text.primary, flex: 1 },
              ]}
            >
              {event.title}
            </Text>

            <Pressable
              onPress={() => {
                haptics.selection()
                toggleBookmark({
                  kind: 'event',
                  id: event.id,
                  title: event.title,
                  subtitle: period,
                  badge: getDomainVisual(event.domain).label,
                  imageUrl: event.thumbnail,
                })
              }}
              hitSlop={10}
              accessibilityLabel="북마크 토글"
            >
              <Ionicons
                name={isSaved ? 'bookmark' : 'bookmark-outline'}
                size={16}
                color={isSaved ? colors.brand.primary : colors.text.muted}
              />
            </Pressable>
          </View>

          {/* era · 분야 › 세부 · 장소 메타 줄 */}
          <View style={styles.metaRow}>
            <Text style={[Typography.caption, { color: colors.text.secondary }]}>
              {period}
            </Text>
            <View
              style={[styles.metaDot, { backgroundColor: colors.text.muted }]}
            />
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: accentColor, flexShrink: 1 }]}
            >
              {categoryPath}
            </Text>
            {event.kind === 'COLLECTION' || childCount > 0 ? (
              <>
                <View
                  style={[styles.metaDot, { backgroundColor: colors.text.muted }]}
                />
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  {childCount > 0 ? `하위 ${childCount}` : '묶음'}
                </Text>
              </>
            ) : null}
          </View>

          {!compact && plainSummary ? (
            <Text
              numberOfLines={2}
              style={[
                Typography.bodySm,
                { color: colors.text.muted, marginTop: 2 },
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
            transition={140}
          />
        ) : null}
      </View>

      {/* 하단 국가 칩 + 웹 OpenChip("▶ 자세히 보기") */}
      <View style={styles.footerRow}>
        <View style={styles.countryRow}>
          {countryChips.map((label, idx) => (
            <View
              key={`${label}-${idx}`}
              style={[
                styles.countryChip,
                {
                  backgroundColor: colors.bg.cardHover,
                  borderColor: colors.border.hairline,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[Typography.micro, { color: colors.text.secondary }]}
              >
                {label}
              </Text>
            </View>
          ))}
        </View>

        <View
          style={[
            styles.openChip,
            {
              backgroundColor: colors.bg.cardHover,
              borderColor: colors.border.default,
            },
          ]}
        >
          <Ionicons name="play" size={9} color={colors.text.secondary} />
          <Text style={[Typography.micro, { color: colors.text.secondary }]}>
            자세히 보기
          </Text>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.md, // 12px (web EventCard 동일)
    borderWidth: 1,
    paddingTop: 14,
    paddingBottom: 12,
    paddingRight: 14,
    paddingLeft: 20,
    position: 'relative',
    gap: 7,
  },
  leftStatusBar: {
    position: 'absolute',
    left: 10,
    top: 15,
    width: 2.5,
    height: 20,
    borderRadius: 2,
  },
  mainRow: {
    flexDirection: 'row',
    gap: Space.md,
  },
  contentCol: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    opacity: 0.65,
  },
  thumb: {
    width: 58,
    height: 58,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  countryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    flex: 1,
  },
  countryChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.xs,
    borderWidth: 1,
    maxWidth: 130,
  },
  openChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
})
