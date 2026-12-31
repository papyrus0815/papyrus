import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  EventTimelineItem,
  isSameEventYear,
} from '@/src/entities/event/event-card'
import type { EventPhaseItem } from '@/src/shared/api/event-extras.types'
import type { EventItem } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { buildChapters, formatPhasePeriod } from './phase.lib'

export function ChildTimeline({ events }: { events: readonly EventItem[] }) {
  return (
    <View style={styles.timeline}>
      {events.map((child, childIndex) => (
        <EventTimelineItem
          key={child.id}
          event={child}
          isFirst={childIndex === 0}
          isLast={childIndex === events.length - 1}
          showYear={!isSameEventYear(events[childIndex - 1], child)}
        />
      ))}
    </View>
  )
}

/** 국면을 장(章)처럼 세우고, 그때 벌어진 하위 사건을 그 아래에 늘어놓는다 */
export function ChapterList({
  phases,
  events,
  onEditPhase,
}: {
  phases: readonly EventPhaseItem[]
  events: readonly EventItem[]
  onEditPhase: (phase: EventPhaseItem) => void
}) {
  const { colors } = useTheme()
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) => {
    haptics.selection()
    setFolded((previous) => {
      const next = new Set(previous)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }
  return (
    <View>
      {buildChapters(phases, events).map((chapter, chapterIndex) => {
        const { phase } = chapter
        const isFolded = folded.has(chapter.key)
        const period = phase ? formatPhasePeriod(phase) : null
        return (
          <View
            key={chapter.key}
            style={
              chapterIndex > 0
                ? [styles.divided, { borderTopColor: colors.border.hairline }]
                : styles.first
            }
          >
            <View style={styles.head}>
              {phase ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${chapter.position}국면 ${phase.title}`}
                  accessibilityHint="눌러서 고칩니다"
                  onPress={() => {
                    haptics.selection()
                    onEditPhase(phase)
                  }}
                  style={({ pressed }) => [styles.headMain, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <View style={[styles.number, { backgroundColor: colors.text.primary }]}>
                    <Text style={[styles.numberText, { color: colors.bg.elevated }]}>
                      {chapter.position}
                    </Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.title, { color: colors.text.primary }]}>
                      {keepWords(phase.title)}
                    </Text>
                    {period ? (
                      <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                        {period}
                      </Text>
                    ) : null}
                    {phase.description ? (
                      <Text
                        style={[
                          Typography.bodyMd,
                          styles.description,
                          { color: colors.text.secondary },
                        ]}
                      >
                        {keepWords(phase.description)}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ) : (
                <Text
                  style={[Typography.titleSm, styles.flex, { color: colors.text.muted }]}
                >
                  {chapter.label}
                </Text>
              )}
              {chapter.events.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${chapter.label} 하위 사건 ${chapter.events.length}건`}
                  accessibilityState={{ expanded: !isFolded }}
                  hitSlop={12}
                  onPress={() => toggle(chapter.key)}
                  style={styles.fold}
                >
                  <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                    {chapter.events.length}
                  </Text>
                  <Ionicons
                    name={isFolded ? 'chevron-down' : 'chevron-up'}
                    size={15}
                    color={colors.text.muted}
                  />
                </Pressable>
              ) : null}
            </View>
            {chapter.events.length > 0 && !isFolded ? (
              <ChildTimeline events={chapter.events} />
            ) : null}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 1 },
  timeline: { marginLeft: -10 },
  first: { paddingBottom: 14, gap: 8 },
  divided: { borderTopWidth: 1, paddingTop: 16, paddingBottom: 14, gap: 8 },
  head: { flexDirection: 'row', gap: 12 },
  headMain: { flex: 1, flexDirection: 'row', gap: 11 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 24 },
  number: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: { fontSize: 13, fontWeight: '700' },
  title: { fontSize: 16.5, lineHeight: 24, fontWeight: '700' },
  description: { paddingTop: 3 },
})
