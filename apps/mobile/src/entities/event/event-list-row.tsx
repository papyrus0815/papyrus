import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { resolveImageUrl } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useQuickActions } from '@/src/shared/lib/quick-actions-store'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  getDomainVisual,
  getEventTypeLabel,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'
import { RowDivider } from '@/src/shared/ui/list-row'
import { ChildEventList, EventDomainMark, formatCountryLine } from './event-card'
import { formatEventSpanShort } from './event-span'

const MARK_SIZE = 36

/** 목록 한 줄 — 제목·때·나라만. 설명은 눌러서 상세에서 읽는다 */
export function EventListRow({ event }: { event: EventItem }) {
  const { colors } = useTheme()
  const isSaved = useBookmarkStore((state) => state.isBookmarked('event', event.id))
  const openActions = useQuickActions((state) => state.open)
  const [childrenOpen, setChildrenOpen] = useState(false)

  const childCount = event.childEvents?.length ?? 0
  const thumb = resolveImageUrl(
    event.thumbnail ||
      event.eventImages?.find((img) => img.isPrimary)?.imageUrl ||
      event.eventImages?.[0]?.imageUrl,
  )
  const placeLine = formatCountryLine(event, 3) ?? event.location

  return (
    <View style={{ backgroundColor: colors.bg.elevated }}>
      <Pressable
        accessibilityHint="길게 누르면 책갈피·수정·공유"
        onPress={() => {
          haptics.light()
          nav.toEventDetail(event.id)
        }}
        onLongPress={() => {
          haptics.medium()
          openActions({ kind: 'event', event })
        }}
        style={({ pressed }) => [
          styles.row,
          pressed && { backgroundColor: colors.bg.cardHover },
        ]}
      >
        <EventDomainMark domain={event.domain} size={MARK_SIZE} />
        <View style={styles.body}>
          <Text
            numberOfLines={2}
            style={[styles.title, { color: colors.text.primary }]}
          >
            {keepWords(event.title)}
          </Text>
          <Text
            numberOfLines={1}
            style={[Typography.caption, styles.meta, { color: colors.text.muted }]}
          >
            {isSaved ? (
              <>
                <Ionicons name="bookmark" size={11} color={colors.brand.primary} />
                {'  '}
              </>
            ) : null}
            {[
              formatEventSpanShort(event),
              getEventTypeLabel(event.type) ?? getDomainVisual(event.domain).label,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {placeLine ? (
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: colors.text.secondary }]}
            >
              {placeLine}
            </Text>
          ) : null}
          {event.parentEvent ? (
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: colors.text.muted }]}
            >
              ‘{event.parentEvent.title}’의 하위 사건
            </Text>
          ) : null}
          {childCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: childrenOpen }}
              hitSlop={8}
              onPress={() => {
                haptics.selection()
                setChildrenOpen((prev) => !prev)
              }}
              style={styles.childToggle}
            >
              <Text style={[styles.childText, { color: colors.text.secondary }]}>
                하위 사건 {childCount}
              </Text>
              <Ionicons
                name={childrenOpen ? 'chevron-up' : 'chevron-down'}
                size={13}
                color={colors.text.muted}
              />
            </Pressable>
          ) : null}
        </View>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={[styles.thumb, { backgroundColor: colors.bg.subtle }]}
            contentFit="cover"
            transition={160}
          />
        ) : null}
      </Pressable>
      {childrenOpen ? (
        <View style={styles.children}>
          <ChildEventList event={event} />
        </View>
      ) : null}
    </View>
  )
}

export function EventRowDivider() {
  return <RowDivider indent={MARK_SIZE + 12} />
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: Space.lg,
    paddingVertical: 13,
  },
  body: { flex: 1, gap: 2 },
  title: {
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  meta: { fontVariant: ['tabular-nums'] },
  thumb: { width: 54, height: 54, borderRadius: Radii.sm },
  childToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingTop: 3,
  },
  childText: { fontSize: 12.5, fontWeight: '600' },
  children: {
    paddingLeft: Space.lg + MARK_SIZE + 12,
    paddingRight: Space.lg,
    paddingBottom: 13,
  },
})
