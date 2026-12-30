/**
 * 땅 모양 — world-atlas(1:1.1억)를 메르카토르 평면의 SVG 경로로 바꾼다.
 *
 * 참여 국가 지도와 명단의 '자리 조각'이 함께 쓴다. 자료가 100KB라 처음 쓸 때 한 번만 불러온다.
 */
import { useEffect, useState } from 'react'

/** 세계 한 바퀴의 폭 — 지도 안 모든 좌표의 단위 */
export const WORLD_WIDTH = 1000
const MAX_LAT = 83

export interface PlanePoint {
  x: number
  y: number
}

export interface PlaneBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface Land {
  /** ISO 3166-1 숫자 코드(세 자리). 코드가 없는 땅은 빈 글 */
  code: string
  path: string
  box: PlaneBox
  /** 본토(가장 큰 덩어리)의 한가운데 — 좌표가 없는 현대 국가의 핀 자리 */
  center: PlanePoint
}

export function project(lat: number, lng: number): PlanePoint {
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat))
  const sin = Math.sin((clamped * Math.PI) / 180)
  return {
    x: ((lng + 180) / 360) * WORLD_WIDTH,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * WORLD_WIDTH,
  }
}

function boxOf(points: readonly PlanePoint[]): PlaneBox {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const { x, y } of points) {
    if (x < box.minX) box.minX = x
    if (x > box.maxX) box.maxX = x
    if (y < box.minY) box.minY = y
    if (y > box.maxY) box.maxY = y
  }
  return box
}

const gapBetween = (first: PlaneBox, second: PlaneBox) =>
  Math.max(
    first.minX - second.maxX,
    second.minX - first.maxX,
    first.minY - second.maxY,
    second.minY - first.maxY,
    0,
  )

function areaAndCenter(ring: readonly PlanePoint[]): { area: number; center: PlanePoint } {
  let twiceArea = 0
  let sumX = 0
  let sumY = 0
  for (let index = 0; index < ring.length; index += 1) {
    const from = ring[index]
    const to = ring[(index + 1) % ring.length]
    const cross = from.x * to.y - to.x * from.y
    twiceArea += cross
    sumX += (from.x + to.x) * cross
    sumY += (from.y + to.y) * cross
  }
  if (twiceArea === 0) return { area: 0, center: ring[0] }
  return {
    area: Math.abs(twiceArea / 2),
    center: { x: sumX / (3 * twiceArea), y: sumY / (3 * twiceArea) },
  }
}

/** 본토에서 이만큼(약 20도) 넘게 떨어진 덩어리는 뺀다 — 프랑스를 고르면 남미 기아나까지 켜지지 않게 */
const DETACHED_GAP = (20 / 360) * WORLD_WIDTH

/** 날짜 변경선을 넘는 땅(러시아 동쪽 끝 등)은 이어서 편다 — 그대로 두면 지도를 가로지르는 줄이 된다 */
function unwrap(ring: ReadonlyArray<readonly number[]>): Array<readonly [number, number]> {
  const lngs = ring.map(([lng]) => lng)
  const crosses = Math.max(...lngs) - Math.min(...lngs) > 180
  return ring.map(([lng, lat]) => [crosses && lng < 0 ? lng + 360 : lng, lat] as const)
}

export function buildLand(
  code: string,
  polygons: ReadonlyArray<ReadonlyArray<ReadonlyArray<readonly number[]>>>,
): Land | null {
  const pieces = polygons
    .filter((polygon) => (polygon[0]?.length ?? 0) > 2)
    .map((polygon) => {
      const rings = polygon.map((ring) => unwrap(ring).map(([lng, lat]) => project(lat, lng)))
      return { rings, box: boxOf(rings[0]), ...areaAndCenter(rings[0]) }
    })
  if (pieces.length === 0) return null
  const main = pieces.reduce((best, piece) => (piece.area > best.area ? piece : best))
  const kept = pieces.filter((piece) => gapBetween(piece.box, main.box) <= DETACHED_GAP)
  const path = kept
    .flatMap((piece) => piece.rings)
    .map(
      (ring) =>
        `M${ring.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join('L')}Z`,
    )
    .join('')
  return {
    code,
    path,
    center: main.center,
    box: boxOf(
      kept.flatMap(({ box }) => [
        { x: box.minX, y: box.minY },
        { x: box.maxX, y: box.maxY },
      ]),
    ),
  }
}

let landsPromise: Promise<Land[]> | null = null

export function loadLands(): Promise<Land[]> {
  landsPromise ??= Promise.all([
    import('topojson-client'),
    import('world-atlas/countries-110m.json'),
  ])
    .then(([{ feature }, atlasModule]) => {
      const atlas = (atlasModule.default ?? atlasModule) as never as Parameters<typeof feature>[0]
      const collection = feature(atlas, atlas.objects.countries) as unknown as {
        features: Array<{
          id?: string | number
          geometry: { type: string; coordinates: never } | null
        }>
      }
      return collection.features.flatMap(({ id, geometry }) => {
        // 남극은 지도 아래쪽을 다 차지하기만 한다
        if (!geometry || String(id) === '010') return []
        const polygons = (
          geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
        ) as number[][][][]
        const land = buildLand(id == null ? '' : String(id).padStart(3, '0'), polygons)
        return land ? [land] : []
      })
    })
    .catch((error: unknown) => {
      landsPromise = null
      throw error
    })
  return landsPromise
}

/** 땅 모양을 불러온다 — 아직이거나 실패하면 null (부르는 쪽은 땅 없이도 쓸 수 있어야 한다) */
export function useLands(enabled = true): Land[] | null {
  const [lands, setLands] = useState<Land[] | null>(null)
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    loadLands()
      .then((loaded) => {
        if (alive) setLands(loaded)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [enabled])
  return lands
}

/** 우리 DB의 국가 코드(두 글자) → world-atlas의 숫자 코드 */
const NUMERIC_BY_ISO: Record<string, string> = Object.fromEntries(
  (
    'AF004 AL008 AM051 AR032 AT040 AU036 AZ031 BA070 BD050 BE056 BG100 BR076 BY112 CA124 CD180 CH756 ' +
    'CL152 CN156 CO170 CU192 CZ203 DE276 DK208 DZ012 EE233 EG818 ES724 ET231 FI246 FR250 GB826 GE268 ' +
    'GR300 HR191 HU348 ID360 IE372 IL376 IN356 IQ368 IR364 IS352 IT380 JP392 KE404 KG417 KH116 KP408 ' +
    'KR410 KZ398 LA418 LB422 LT440 LV428 LY434 MA504 MD498 ME499 MK807 MM104 MN496 MX484 MY458 NG566 ' +
    'NL528 NO578 NZ554 PE604 PH608 PK586 PL616 PS275 PT620 QA634 RO642 RS688 RU643 SA682 SD729 SE752 ' +
    'SI705 SK703 SY760 TH764 TJ762 TM795 TN788 TR792 TW158 TZ834 UA804 US840 UZ860 VE862 VN704 YE887 ' +
    'ZA710'
  )
    .split(' ')
    .map((entry) => [entry.slice(0, 2), entry.slice(2)]),
)

export const landCodeOf = (isoCode: string | null | undefined): string | null =>
  (isoCode && NUMERIC_BY_ISO[isoCode.toUpperCase()]) || null
