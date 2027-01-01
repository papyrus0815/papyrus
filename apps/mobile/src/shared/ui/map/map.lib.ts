/** 지도 계산 — 위도·경도를 펼친 세계(가로세로 0~1) 위의 한 점으로 바꿔 다룬다 */

export interface WorldPoint {
  x: number
  y: number
}

/** 지금 보고 있는 가운데와 가까운 정도 */
export interface MapCamera extends WorldPoint {
  zoom: number
}

export interface MapSize {
  width: number
  height: number
}

export interface MapInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface MapSpot {
  key: string
  latitude: number
  longitude: number
}

export const TILE_SIZE = 256
export const MAX_ZOOM = 13
const MAX_LATITUDE = 85

export function worldSizeAt(zoom: number): number {
  return TILE_SIZE * 2 ** zoom
}

export function toWorldPoint(spot: { latitude: number; longitude: number }): WorldPoint {
  const latitude = Math.min(MAX_LATITUDE, Math.max(-MAX_LATITUDE, spot.latitude))
  const sine = Math.sin((latitude * Math.PI) / 180)
  return {
    x: (spot.longitude + 180) / 360,
    y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI),
  }
}

export function toScreen(
  point: WorldPoint,
  camera: MapCamera,
  size: MapSize,
): { left: number; top: number } {
  const world = worldSizeAt(camera.zoom)
  // 세계를 한 바퀴 돌아도 핀이 가까운 쪽에 보이게
  const offsetX = point.x - camera.x - Math.round(point.x - camera.x)
  return {
    left: offsetX * world + size.width / 2,
    top: (point.y - camera.y) * world + size.height / 2,
  }
}

/** 위아래로 빈 곳이 드러나지 않게, 너무 멀어지거나 가까워지지 않게 */
export function clampCamera(camera: MapCamera, size: MapSize): MapCamera {
  const minZoom = Math.log2(Math.max(size.height, TILE_SIZE) / TILE_SIZE)
  const zoom = Math.min(MAX_ZOOM, Math.max(minZoom, camera.zoom))
  const halfHeight = Math.min(0.5, size.height / 2 / worldSizeAt(zoom))
  return {
    x: camera.x - Math.floor(camera.x),
    y: Math.min(1 - halfHeight, Math.max(halfHeight, camera.y)),
    zoom,
  }
}

/** 모든 점이 여백 안쪽에 들어오게 잡는다 */
export function fitCamera(
  spots: readonly MapSpot[],
  size: MapSize,
  insets: MapInsets,
  closest: number,
): MapCamera {
  const points = spots.map(toWorldPoint)
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const spanX = Math.max(...xs) - Math.min(...xs)
  const spanY = Math.max(...ys) - Math.min(...ys)
  const roomX = Math.max(40, size.width - insets.left - insets.right)
  const roomY = Math.max(40, size.height - insets.top - insets.bottom)
  const zoom = Math.min(
    closest,
    spanX > 0 ? Math.log2(roomX / TILE_SIZE / spanX) : closest,
    spanY > 0 ? Math.log2(roomY / TILE_SIZE / spanY) : closest,
  )
  return centerOn(
    {
      x: (Math.max(...xs) + Math.min(...xs)) / 2,
      y: (Math.max(...ys) + Math.min(...ys)) / 2,
    },
    zoom,
    size,
    insets,
  )
}

/** 가려지지 않는 자리의 한가운데에 점을 둔다 */
export function centerOn(
  point: WorldPoint,
  zoom: number,
  size: MapSize,
  insets: MapInsets,
): MapCamera {
  const { zoom: safeZoom } = clampCamera({ ...point, zoom }, size)
  const world = worldSizeAt(safeZoom)
  return clampCamera(
    {
      x: point.x + (insets.right - insets.left) / 2 / world,
      y: point.y + (insets.bottom - insets.top) / 2 / world,
      zoom: safeZoom,
    },
    size,
  )
}

/** 화면의 한 점을 붙잡은 채 당기거나 민다 */
export function zoomAround(
  camera: MapCamera,
  nextZoom: number,
  anchor: { left: number; top: number },
  size: MapSize,
): MapCamera {
  const { zoom } = clampCamera({ ...camera, zoom: nextZoom }, size)
  const shift = 1 / worldSizeAt(camera.zoom) - 1 / worldSizeAt(zoom)
  return clampCamera(
    {
      x: camera.x + (anchor.left - size.width / 2) * shift,
      y: camera.y + (anchor.top - size.height / 2) * shift,
      zoom,
    },
    size,
  )
}

export interface SpotGroup<Spot extends MapSpot> {
  spots: { spot: Spot; order: number }[]
  left: number
  top: number
}

/** 화면에서 서로 겹치는 점은 하나로 묶는다 — 번호는 받은 순서(1부터) */
export function groupSpots<Spot extends MapSpot>(
  spots: readonly Spot[],
  camera: MapCamera,
  size: MapSize,
  reach: number,
): SpotGroup<Spot>[] {
  const groups: SpotGroup<Spot>[] = []
  spots.forEach((spot, index) => {
    const place = toScreen(toWorldPoint(spot), camera, size)
    const near = groups.find(
      (group) => Math.hypot(group.left - place.left, group.top - place.top) < reach,
    )
    if (near) near.spots.push({ spot, order: index + 1 })
    else groups.push({ spots: [{ spot, order: index + 1 }], ...place })
  })
  return groups
}
