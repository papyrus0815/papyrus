import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/src/shared/theme/theme-provider'
import type { MapSpot, SpotGroup } from './map.lib'

export const PIN_SIZE = 26
const CHOSEN_SIZE = 34

/** 지도 위의 표시 — 여럿이면 차례대로 번호를, 하나뿐이면 점만 */
export function MapPins<Spot extends MapSpot>({
  groups,
  numbered,
  chosenKey,
  describe,
  onPress,
}: {
  groups: readonly SpotGroup<Spot>[]
  numbered: boolean
  chosenKey?: string | null
  describe?: (spot: Spot) => string
  onPress?: (group: SpotGroup<Spot>) => void
}) {
  const { colors } = useTheme()
  return groups.map((group) => {
    const chosen = group.spots.find(({ spot }) => spot.key === chosenKey)
    const shown = chosen ?? group.spots[0]
    const size = chosen ? CHOSEN_SIZE : PIN_SIZE
    const ring = { borderColor: colors.bg.elevated, backgroundColor: colors.text.primary }
    const others = group.spots.length - 1
    const box = { width: size, height: size }
    const mark = (
      <>
        {numbered && others > 0 ? (
          <View
            style={[styles.behind, ring, { width: size, height: size, borderRadius: size }]}
          />
        ) : null}
        {numbered ? (
          <View style={[styles.disc, ring, { width: size, height: size, borderRadius: size }]}>
            <Text
              allowFontScaling={false}
              style={[
                styles.number,
                chosen ? styles.chosenNumber : null,
                { color: colors.bg.elevated },
              ]}
            >
              {shown.order}
            </Text>
          </View>
        ) : (
          <View style={[styles.halo, { backgroundColor: colors.brand.primaryBorder }]}>
            <View style={[styles.dot, ring]} />
          </View>
        )}
      </>
    )
    return (
      <View
        key={group.spots[0].spot.key}
        pointerEvents="box-none"
        style={[
          styles.anchor,
          chosen ? styles.front : null,
          box,
          {
            transform: [
              { translateX: group.left - size / 2 },
              { translateY: group.top - size / 2 },
            ],
          },
        ]}
      >
        {onPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              describe
                ? `${shown.order}번 ${describe(shown.spot)}${others > 0 ? ` 외 ${others}건` : ''}`
                : undefined
            }
            accessibilityState={{ selected: Boolean(chosen) }}
            hitSlop={9}
            onPress={() => onPress(group)}
            style={box}
          >
            {mark}
          </Pressable>
        ) : (
          <View style={box}>{mark}</View>
        )}
      </View>
    )
  })
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, top: 0 },
  front: { zIndex: 1 },
  disc: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  behind: { position: 'absolute', left: 4, top: -3, borderWidth: 2, opacity: 0.55 },
  number: { fontSize: 11.5, lineHeight: 15, fontWeight: '800' },
  chosenNumber: { fontSize: 15, lineHeight: 19 },
  halo: {
    flex: 1,
    borderRadius: CHOSEN_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 15, height: 15, borderRadius: 8, borderWidth: 2.5 },
})
