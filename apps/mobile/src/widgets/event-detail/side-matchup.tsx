import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords, splitNameNote } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { CountryMark } from './participant-rows'
import { SIDE_OUTCOME_LABELS, type SideMembers } from './participants.lib'

const MAX_MARKS = 4
/** 넘치면 하나 덜 보이고 '+3'이 설 자리를 낸다 */
const countShown = (total: number) => (total > MAX_MARKS ? MAX_MARKS - 1 : total)

function SideColumn({ members }: { members: SideMembers }) {
  const { colors } = useTheme()
  const { side, color, countries } = members
  const outcomeLabel = side.outcome
    ? (SIDE_OUTCOME_LABELS[side.outcome] ?? side.outcome)
    : null
  const hiddenCount = countries.length - countShown(countries.length)
  const { main, note } = splitNameNote(side.name)

  return (
    <View style={styles.column}>
      <View style={styles.marks}>
        {(countries.length > 0
          ? countries.slice(0, countShown(countries.length))
          : [{ id: side.id, name: side.name, emoji: null }]
        ).map((country, markIndex) => (
          <View
            key={`${country.id}-${markIndex}`}
            style={[
              styles.markRing,
              {
                backgroundColor: colors.bg.elevated,
                marginLeft: markIndex > 0 ? -10 : 0,
              },
            ]}
          >
            <CountryMark country={country} color={color} size={38} />
          </View>
        ))}
        {hiddenCount > 0 ? (
          <Text style={[Typography.caption, { color: colors.text.muted }]}>
            {' '}+{hiddenCount}
          </Text>
        ) : null}
      </View>
      <Text
        numberOfLines={3}
        textBreakStrategy="balanced"
        lineBreakStrategyIOS="hangul-word"
        style={[Typography.titleMd, styles.sideName, { color: colors.text.primary }]}
      >
        {keepWords(main)}
      </Text>
      {note ? (
        <Text
          textBreakStrategy="balanced"
          style={[Typography.caption, styles.sideNote, { color: colors.text.muted }]}
        >
          {keepWords(note)}
        </Text>
      ) : null}
      {outcomeLabel ? (
        <Text
          style={[
            Typography.titleSm,
            {
              color:
                side.outcome === 'VICTORY'
                  ? colors.brand.gold
                  : colors.text.muted,
            },
          ]}
        >
          {outcomeLabel}
        </Text>
      ) : null}
    </View>
  )
}

/** 누가 누구와 맞섰는지 한눈에 — 누르면 참여 탭으로 간다 */
export function SideMatchup({
  sideMembers,
  onPress,
}: {
  sideMembers: SideMembers[]
  onPress: () => void
}) {
  const { colors } = useTheme()
  if (sideMembers.length < 2) return null
  const isDuel = sideMembers.length === 2

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="맞선 진영 자세히 보기"
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      {sideMembers.map((members, sideIndex) => (
        <React.Fragment key={members.side.id}>
          {isDuel && sideIndex === 1 ? (
            <Text style={[styles.versus, { color: colors.text.muted }]}>vs</Text>
          ) : null}
          <SideColumn members={members} />
        </React.Fragment>
      ))}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'center',
    rowGap: 18,
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingVertical: Space.lg,
    paddingHorizontal: Space.sm,
  },
  column: {
    flexGrow: 1,
    flexBasis: '40%',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  marks: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  markRing: {
    padding: 2,
    borderRadius: 21,
  },
  sideName: {
    fontSize: 13.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  sideNote: {
    textAlign: 'center',
    marginTop: -3,
  },
  versus: {
    fontSize: 14,
    fontWeight: '700',
    paddingTop: 11,
  },
})
