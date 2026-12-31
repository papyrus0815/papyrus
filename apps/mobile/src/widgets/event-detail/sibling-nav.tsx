import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem } from '@/src/shared/api/types'
import { sortByStart } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'

/** 같은 묶음에서 바로 앞뒤에 일어난 사건으로 건너간다 */
export function SiblingNav({ event }: { event: EventItem }) {
  const { colors } = useTheme()
  const parentId = event.parentEvent?.id ?? null
  const siblingsQuery = useQuery({
    queryKey: qk.events.siblings(parentId ?? ''),
    queryFn: () => eventsApi.getSiblings(parentId!),
    enabled: parentId !== null,
    staleTime: 60_000,
  })
  const siblings = sortByStart(siblingsQuery.data ?? [])
  const position = siblings.findIndex((item) => item.id === event.id)
  if (position < 0 || siblings.length < 2) return null

  const previous = siblings[position - 1]
  const next = siblings[position + 1]
  return (
    <View style={[styles.row, { borderTopColor: colors.border.default }]}>
      {previous ? (
        <SiblingButton event={previous} direction="previous" />
      ) : (
        <View style={styles.flex} />
      )}
      <Text
        accessibilityLabel={`${siblings.length}건 가운데 ${position + 1}번째`}
        style={[Typography.caption, { color: colors.text.muted }]}
      >
        {position + 1} / {siblings.length}
      </Text>
      {next ? (
        <SiblingButton event={next} direction="next" />
      ) : (
        <View style={styles.flex} />
      )}
    </View>
  )
}

function SiblingButton({
  event,
  direction,
}: {
  event: EventItem
  direction: 'previous' | 'next'
}) {
  const { colors } = useTheme()
  const isNext = direction === 'next'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isNext ? '다음' : '앞선'} 사건 ${event.title}`}
      onPress={() => {
        haptics.light()
        nav.replaceEventDetail(event.id)
      }}
      style={({ pressed }) => [
        styles.button,
        isNext && styles.buttonNext,
        { opacity: pressed ? 0.5 : 1 },
      ]}
    >
      <Ionicons
        name={isNext ? 'chevron-forward' : 'chevron-back'}
        size={15}
        color={colors.text.muted}
      />
      <Text
        numberOfLines={1}
        style={[
          Typography.titleSm,
          styles.flex,
          {
            color: colors.text.secondary,
            textAlign: isNext ? 'right' : 'left',
          },
        ]}
      >
        {keepWords(event.title)}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    paddingHorizontal: 9,
  },
  button: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
  },
  buttonNext: { flexDirection: 'row-reverse' },
})
