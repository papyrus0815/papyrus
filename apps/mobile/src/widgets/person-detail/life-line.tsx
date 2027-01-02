import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { PersonDetail } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { type LifeMoment, lifeMomentsOf } from './life-line.lib'

/** 태어나고 떠난 것뿐이면 위 머리말과 같은 말이라 그리지 않는다 */
const WORTH_DRAWING = 3
const FIRST_VISIBLE = 8

const yearLabel = (year: number) => (year < 0 ? `기원전\n${-year}` : `${year}`)

function dayLabel({ month, day }: LifeMoment): string | null {
  if (!month) return null
  return day ? `${month}.${day}` : `${month}월`
}

/** 한눈에 보는 일생 — 흩어진 기록을 나이와 함께 한 줄로 */
export function LifeLine({ person }: { person: PersonDetail }) {
  const { colors } = useTheme()
  const [expanded, setExpanded] = useState(false)
  const moments = useMemo(() => lifeMomentsOf(person), [person])
  if (moments.length < WORTH_DRAWING) return null
  const shown = expanded ? moments : moments.slice(0, FIRST_VISIBLE)
  const restCount = moments.length - shown.length

  return (
    <DetailSection title="한눈에 보는 일생">
      <View>
        {shown.map((moment, index) => {
          const isLast = index === shown.length - 1
          const isSameYear = index > 0 && shown[index - 1].year === moment.year
          const isEdge = moment.key === 'birth' || moment.key === 'death'
          return (
            <Pressable
              key={moment.key}
              accessibilityRole={moment.onPress ? 'button' : undefined}
              disabled={!moment.onPress}
              onPress={() => {
                haptics.light()
                moment.onPress?.()
              }}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.5 : 1 }]}
            >
              <View style={styles.when}>
                {isSameYear ? null : (
                  <Text
                    accessibilityRole="link"
                    accessibilityHint="그해에 있었던 일을 펼쳐 봅니다"
                    onPress={() => {
                      haptics.light()
                      nav.toYear(moment.year)
                    }}
                    style={[styles.year, { color: colors.text.primary }]}
                  >
                    {yearLabel(moment.year)}
                  </Text>
                )}
                {dayLabel(moment) ? (
                  <Text style={[Typography.micro, { color: colors.text.muted }]}>
                    {dayLabel(moment)}
                  </Text>
                ) : null}
              </View>
              <View style={styles.rail}>
                {isLast ? null : (
                  <View
                    style={[styles.railLine, { backgroundColor: colors.border.default }]}
                  />
                )}
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: isEdge ? colors.brand.primary : colors.bg.canvas,
                      borderColor: isEdge ? colors.brand.primary : colors.border.strong,
                    },
                  ]}
                />
              </View>
              <View style={styles.body}>
                <Text style={[styles.title, { color: colors.text.primary }]}>
                  {keepWords(moment.title)}
                </Text>
                {moment.note ? (
                  <Text style={[Typography.caption, { color: colors.text.muted }]}>
                    {keepWords(moment.note)}
                  </Text>
                ) : null}
              </View>
              {moment.age ? (
                <Text style={[styles.age, { color: colors.text.muted }]}>{moment.age}</Text>
              ) : null}
            </Pressable>
          )
        })}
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
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  when: { width: 44, alignItems: 'flex-end', paddingBottom: 18 },
  year: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  rail: { width: 10, alignItems: 'center' },
  railLine: { position: 'absolute', top: 10, bottom: -10, width: 1.5 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, marginTop: 6 },
  body: { flex: 1, gap: 1, paddingBottom: 18 },
  title: { fontSize: 15, lineHeight: 21, fontWeight: '600', letterSpacing: -0.2 },
  age: { fontSize: 13, lineHeight: 21, fontVariant: ['tabular-nums'] },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 40,
  },
})
