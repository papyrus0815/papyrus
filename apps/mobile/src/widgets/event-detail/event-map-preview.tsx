import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii } from '@/src/shared/theme/tokens'
import { fitCamera, groupSpots, type MapSize } from '@/src/shared/ui/map/map.lib'
import { MapPins, PIN_SIZE } from '@/src/shared/ui/map/map-pins'
import { MapTiles } from '@/src/shared/ui/map/map-tiles'
import type { EventMapPlan } from './event-map.lib'

const ROOM = { top: 26, right: 30, bottom: 26, left: 30 }
/** 한 곳뿐일 때 둘레 바다와 산줄기가 보여 어디쯤인지 짐작되는 거리 */
const SINGLE_ZOOM = 4.4
const JOURNEY_ZOOM = 8

/** 화면 안의 작은 지도 — 움직이지 않아 스크롤을 붙잡지 않고, 누르면 크게 열린다 */
export function EventMapPreview({
  plan,
  height,
  cityNames,
  onOpen,
}: {
  plan: EventMapPlan
  height: number
  cityNames: boolean
  onOpen: () => void
}) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(0)
  const size: MapSize = { width, height }
  const camera =
    width > 0
      ? fitCamera(plan.spots, size, ROOM, plan.isJourney ? JOURNEY_ZOOM : SINGLE_ZOOM)
      : null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        plan.isJourney
          ? `하위 사건 ${plan.spots.length}건을 지도에서 보기`
          : '지도 크게 보기'
      }
      onPress={() => {
        haptics.selection()
        onOpen()
      }}
      onLayout={(layoutEvent) => setWidth(layoutEvent.nativeEvent.layout.width)}
      style={({ pressed }) => [
        styles.frame,
        {
          height,
          backgroundColor: colors.bg.subtle,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      {camera ? (
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          <MapTiles camera={camera} size={size} cityNames={cityNames} />
          <MapPins
            groups={groupSpots(plan.spots, camera, size, PIN_SIZE - 4)}
            numbered={plan.isJourney}
          />
        </View>
      ) : null}
      <View style={[styles.expand, { backgroundColor: colors.bg.floating }]}>
        <Ionicons name="expand-outline" size={15} color={colors.text.primary} />
      </View>
      <Text
        allowFontScaling={false}
        style={[styles.credit, { color: colors.text.muted }]}
      >
        © Esri
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  frame: { borderRadius: Radii.md, overflow: 'hidden' },
  expand: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  credit: { position: 'absolute', left: 10, bottom: 8, fontSize: 9.5 },
})
