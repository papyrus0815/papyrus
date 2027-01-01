import React, { memo } from 'react'
import { PixelRatio, StyleSheet, View } from 'react-native'
import { Image } from 'expo-image'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { MapWash } from '@/src/shared/theme/tokens'
import { type MapCamera, type MapSize, TILE_SIZE, worldSizeAt } from './map.lib'

// 웹과 같은 그림 — 오늘날 국경이 없는 지형이라 옛 사건에도 어긋나지 않는다
const TILE_ROOT = 'https://server.arcgisonline.com/ArcGIS/rest/services'
const RELIEF_MAX_ZOOM = 12
const LABEL_MAX_ZOOM = 13
// 촘촘한 화면에서는 한 단계 자세한 그림을 줄여 깔아야 흐리지 않다
const SHARPER = PixelRatio.get() >= 2 ? 1 : 0

interface GridProps {
  service: string
  level: number
  firstX: number
  firstY: number
  columns: number
  rows: number
  onLoad?: () => void
  onError?: () => void
}

/** 한 단계의 그림 조각들 — 움직이는 동안에는 다시 그리지 않고 통째로 옮긴다 */
const TileGrid = memo(function TileGrid({
  service,
  level,
  firstX,
  firstY,
  columns,
  rows,
  onLoad,
  onError,
}: GridProps) {
  const count = 2 ** level
  const tiles = []
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const tileX = firstX + column
      const tileY = firstY + row
      if (tileY < 0 || tileY >= count) continue
      const wrappedX = ((tileX % count) + count) % count
      tiles.push(
        <Image
          key={`${tileX}/${tileY}`}
          accessible={false}
          source={{
            uri: `${TILE_ROOT}/${service}/MapServer/tile/${level}/${tileY}/${wrappedX}`,
          }}
          onLoad={onLoad}
          onError={onError}
          style={[
            styles.tile,
            { left: column * TILE_SIZE, top: row * TILE_SIZE },
          ]}
        />,
      )
    }
  }
  return <>{tiles}</>
})

function TileLayer({
  service,
  level,
  camera,
  size,
  onLoad,
  onError,
}: {
  service: string
  level: number
  camera: MapCamera
  size: MapSize
  onLoad?: () => void
  onError?: () => void
}) {
  const world = worldSizeAt(camera.zoom)
  const tile = world / 2 ** level
  const left = camera.x * world - size.width / 2
  const top = camera.y * world - size.height / 2
  const firstX = Math.floor(left / tile)
  const firstY = Math.floor(top / tile)
  return (
    <View
      style={[
        styles.grid,
        {
          transform: [
            { translateX: firstX * tile - left },
            { translateY: firstY * tile - top },
            { scale: tile / TILE_SIZE },
          ],
        },
      ]}
    >
      <TileGrid
        service={service}
        level={level}
        firstX={firstX}
        firstY={firstY}
        columns={Math.floor((left + size.width) / tile) - firstX + 1}
        rows={Math.floor((top + size.height) / tile) - firstY + 1}
        onLoad={onLoad}
        onError={onError}
      />
    </View>
  )
}

/** 바탕 지도 — 지형 그림 위에, 원하면 오늘날 도시 이름을 얹는다 */
export function MapTiles({
  camera,
  size,
  cityNames = false,
  backdrop = false,
  onLoad,
  onError,
}: {
  camera: MapCamera
  size: MapSize
  cityNames?: boolean
  /** 움직이는 지도에서 새 그림이 오기 전 빈자리를 메울 큰 그림을 밑에 깐다 */
  backdrop?: boolean
  onLoad?: () => void
  onError?: () => void
}) {
  const { colors } = useTheme()
  const isDark = colors.scheme === 'dark'
  const level = Math.min(
    RELIEF_MAX_ZOOM,
    Math.max(0, Math.floor(camera.zoom) + SHARPER),
  )
  const backdropLevel = Math.max(0, level - 3)
  const labelLevel = Math.min(LABEL_MAX_ZOOM, Math.max(0, Math.ceil(camera.zoom - 0.3)))
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg.subtle }]}
    >
      {backdrop && backdropLevel < level ? (
        <TileLayer
          key={`back-${backdropLevel}`}
          service="World_Shaded_Relief"
          level={backdropLevel}
          camera={camera}
          size={size}
        />
      ) : null}
      <TileLayer
        key={`relief-${level}`}
        service="World_Shaded_Relief"
        level={level}
        camera={camera}
        size={size}
        onLoad={onLoad}
        onError={onError}
      />
      {/* 바탕만 가라앉혀 핀이 먼저 보이게 한다 */}
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: isDark ? MapWash.dark : MapWash.light },
        ]}
      />
      {cityNames ? (
        <TileLayer
          key={`names-${labelLevel}`}
          service={`Canvas/World_${isDark ? 'Dark' : 'Light'}_Gray_Reference`}
          level={labelLevel}
          camera={camera}
          size={size}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, transformOrigin: '0 0' },
  // 줄여 깔 때 조각 사이로 바탕이 비치지 않게 조금 겹친다
  tile: { position: 'absolute', width: TILE_SIZE + 1, height: TILE_SIZE + 1 },
})
