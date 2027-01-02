import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { HistoricalCountry } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { fitCamera, groupSpots, type MapSize, type MapSpot } from '@/src/shared/ui/map/map.lib'
import { MapTiles } from '@/src/shared/ui/map/map-tiles'

const HEIGHT = 250
const ROOM = { top: 28, right: 28, bottom: 28, left: 28 }
const CLOSEST = 6
/** 이보다 가까운 나라는 한 동그라미로 */
const REACH = 34

interface NationSpot extends MapSpot {
  nation: HistoricalCountry
}

/** 그 시대의 나라들이 어디에 있었는지. 동그라미를 누르면 그쪽으로 다가간다 */
export function CenturyMap({
  nations,
  focusIds,
  onFocus,
}: {
  nations: readonly HistoricalCountry[]
  /** 다가가 보고 있는 나라들. 없으면 온 세계 */
  focusIds: ReadonlySet<string> | null
  onFocus: (ids: ReadonlySet<string> | null) => void
}) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(0)
  const size: MapSize = { width, height: HEIGHT }
  const spots = useMemo<NationSpot[]>(
    () =>
      nations.flatMap((nation) =>
        nation.latitude == null || nation.longitude == null
          ? []
          : [
              {
                key: nation.id,
                latitude: Number(nation.latitude),
                longitude: Number(nation.longitude),
                nation,
              },
            ],
      ),
    [nations],
  )
  const near = focusIds ? spots.filter((spot) => focusIds.has(spot.key)) : spots
  if (spots.length === 0) return null
  const camera =
    width > 0 ? fitCamera(near.length > 0 ? near : spots, size, ROOM, CLOSEST) : null

  return (
    <View
      onLayout={(layoutEvent) => setWidth(layoutEvent.nativeEvent.layout.width)}
      style={[styles.frame, { backgroundColor: colors.bg.subtle }]}
    >
      {camera ? (
        <>
          <MapTiles camera={camera} size={size} />
          {groupSpots(spots, camera, size, REACH).map((group) => {
            const members = group.spots.map(({ spot }) => spot)
            const count = members.length
            const diameter = count === 1 ? 16 : Math.min(46, 24 + Math.sqrt(count) * 3)
            const isInside =
              group.left > -diameter &&
              group.left < width + diameter &&
              group.top > -diameter &&
              group.top < HEIGHT + diameter
            if (!isInside) return null
            return (
              <Pressable
                key={members[0].key}
                accessibilityRole="button"
                accessibilityLabel={
                  count === 1
                    ? members[0].nation.name
                    : `${members[0].nation.name} 둘레 ${count}개 나라로 다가가기`
                }
                hitSlop={count === 1 ? 10 : 4}
                onPress={() => {
                  haptics.selection()
                  onFocus(new Set(members.map((spot) => spot.key)))
                }}
                style={[
                  styles.pin,
                  {
                    width: diameter,
                    height: diameter,
                    borderRadius: diameter / 2,
                    left: group.left - diameter / 2,
                    top: group.top - diameter / 2,
                    borderColor: colors.bg.elevated,
                    backgroundColor: colors.brand.primary,
                  },
                ]}
              >
                {count > 1 ? (
                  <Text
                    allowFontScaling={false}
                    style={[styles.count, { color: colors.brand.onPrimary }]}
                  >
                    {count}
                  </Text>
                ) : null}
              </Pressable>
            )
          })}
        </>
      ) : null}
      {focusIds ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.selection()
            onFocus(null)
          }}
          style={[styles.back, { backgroundColor: colors.bg.elevated }]}
        >
          <Text style={[Typography.caption, { color: colors.text.primary }]}>온 세계 보기</Text>
        </Pressable>
      ) : null}
      <Text
        allowFontScaling={false}
        pointerEvents="none"
        style={[styles.credit, { color: colors.text.muted }]}
      >
        © Esri
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { height: HEIGHT, borderRadius: Radii.md, overflow: 'hidden' },
  pin: {
    position: 'absolute',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontSize: 11.5, lineHeight: 15, fontWeight: '700' },
  back: {
    position: 'absolute',
    top: 10,
    right: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  credit: { position: 'absolute', left: 10, bottom: 8, fontSize: 9.5 },
})
