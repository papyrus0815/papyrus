/**
 * 연속·대형 사건용 「3D 시공간 큐브 (Space-Time Cube)」 순수 좌표·시간 정규화 엔진.
 *
 * - 바닥 평면(X = 경도, Z = -위도)은 사건들이 일어난 실제 전장·지역 지도를 나타내고,
 * - 수직 높이(Y = 시간, 아래→위)는 시작 시점부터 종료 시점까지의 시간 흐름을 나타낸다.
 * - 이를 통해 2D 평면 지도에서 같은 지역을 왕복하며 엉키던 전선·사건들을
 *   입체 나선 궤적(3D Trajectory)으로 선명하게 분리하고,
 *   카메라 각도에 따라 [위에서 보기 = 2D 지도] ↔ [3D 입체] ↔ [옆에서 보기 = 연표]로 자연스럽게 전환한다.
 */
import type { EventOverviewNode, EventOverviewRelation } from '@/shared/api/event-overview'
import { parseIsoDateParts } from '@/shared/lib/iso-date'

import type { EventPhase } from '../detail/components/event-phase.lib'
import { lookupCountryCoord } from '../globe/chrono-globe.lib'

export interface SpaceTimeNode3D {
  id: string
  number: string
  title: string
  dateLabel: string
  lat: number
  lng: number
  isExactCoord: boolean
  locationLabel: string
  color: string
  isCollection: boolean
  /** 3D 큐브 공간 좌표 (X: 동서, Y: 시간 높이, Z: 남북) */
  posX: number
  posY: number
  posZ: number
  /** 종료 시점이 시작보다 길 때 수직 지속 기둥 상단 Y */
  endPosY: number
  timeKey: number
}

export interface SpaceTimeElevationSlice {
  id: string
  label: string
  sublabel?: string
  posY: number
  endPosY?: number
  isPhase: boolean
}

export interface SpaceTimeCausalBridge {
  id: string
  fromId: string
  toId: string
  relationType: string
}

export interface SpaceTimeCubeModel {
  nodes: SpaceTimeNode3D[]
  slices: SpaceTimeElevationSlice[]
  causalBridges: SpaceTimeCausalBridge[]
  bounds: {
    minLat: number
    maxLat: number
    minLng: number
    maxLng: number
    centerLat: number
    centerLng: number
  }
  cubeSize: {
    width: number
    depth: number
    height: number
  }
  exactCount: number
  approximatedCount: number
}

const CUBE_WIDTH = 14
const CUBE_DEPTH = 14
const CUBE_HEIGHT = 10

function toDecimalYear(iso?: string | null): number | null {
  const parts = parseIsoDateParts(iso ?? null)
  if (!parts) return null
  const monthOffset = ((parts.month ?? 1) - 1) / 12
  const dayOffset = ((parts.day ?? 1) - 1) / 365.25
  return parts.year + monthOffset + dayOffset
}

function phasePointToDecimalYear(
  era?: string | null,
  year?: number | null,
  month?: number | null,
  day?: number | null,
): number | null {
  if (year == null) return null
  const signedYear = era === 'BC' ? -Math.abs(year) : year
  return signedYear + ((month ?? 1) - 1) / 12 + ((day ?? 1) - 1) / 365.25
}

function formatYearTick(decimalYear: number): string {
  const wholeYear = Math.floor(decimalYear)
  const month = Math.min(12, Math.max(1, Math.round((decimalYear - wholeYear) * 12) + 1))
  const yearLabel = wholeYear < 0 ? `BC ${Math.abs(wholeYear)}` : `${wholeYear}`
  return month > 1 ? `${yearLabel}.${month}` : `${yearLabel}년`
}

export function buildSpaceTimeCubeModel(params: {
  root: EventOverviewNode
  ordered: ReadonlyArray<EventOverviewNode>
  numberById: ReadonlyMap<string, string>
  dateLabelById: ReadonlyMap<string, string>
  colorOf: (eventId: string) => string
  phases?: ReadonlyArray<EventPhase>
  relations?: ReadonlyArray<EventOverviewRelation>
  countryCoords?: ReadonlyMap<string, readonly [number, number]>
}): SpaceTimeCubeModel {
  const {
    root,
    ordered,
    numberById,
    dateLabelById,
    colorOf,
    phases = [],
    relations = [],
    countryCoords = new Map(),
  } = params

  const emptyCountryIndex = countryCoords

  // 1) 각 하위 사건의 위경도 결정 (직접 좌표 → 참여국 좌표 → 루트 좌표 → 인접 사건 보간)
  const rootDirectCoord =
    root.locationLatitude != null && root.locationLongitude != null
      ? ([root.locationLatitude, root.locationLongitude] as const)
      : null
  const rootCountryCoord = (() => {
    for (const countryItem of root.countries ?? []) {
      const lookupKey = `${countryItem.kind === 'historical' ? 'h' : 'c'}:${countryItem.id}`
      const hit = lookupCountryCoord(lookupKey, countryItem.name, emptyCountryIndex)
      if (hit) return hit
    }
    return null
  })()

  const resolvedCoords = new Map<
    string,
    { lat: number; lng: number; exact: boolean; label: string }
  >()

  for (const node of ordered) {
    if (node.locationLatitude != null && node.locationLongitude != null) {
      resolvedCoords.set(node.id, {
        lat: node.locationLatitude,
        lng: node.locationLongitude,
        exact: true,
        label: node.location?.trim() || '지정 좌표',
      })
      continue
    }
    let matchedCountry: { coord: readonly [number, number]; name: string } | null = null
    for (const countryItem of node.countries ?? []) {
      const lookupKey = `${countryItem.kind === 'historical' ? 'h' : 'c'}:${countryItem.id}`
      const hit = lookupCountryCoord(lookupKey, countryItem.name, emptyCountryIndex)
      if (hit) {
        matchedCountry = { coord: hit, name: countryItem.name }
        break
      }
    }
    if (matchedCountry) {
      resolvedCoords.set(node.id, {
        lat: matchedCountry.coord[0],
        lng: matchedCountry.coord[1],
        exact: false,
        label: node.location?.trim() || `${matchedCountry.name} (참여국 기준)`,
      })
    }
  }

  // 아직 좌표가 없는 사건은 가장 가까운 정밀 좌표 형제 → 루트 좌표 → 기본 중심점(유럽/동아시아 평균 대신 첫 발견 좌표)으로 보완
  const firstKnown = [...resolvedCoords.values()][0]
  const fallbackBase = rootDirectCoord ??
    rootCountryCoord ??
    (firstKnown ? ([firstKnown.lat, firstKnown.lng] as const) : ([37.5, 127.0] as const))

  ordered.forEach((node, orderIndex) => {
    if (resolvedCoords.has(node.id)) return
    const angle = orderIndex * 2.399963
    const radius = 0.65 + (orderIndex % 4) * 0.25
    resolvedCoords.set(node.id, {
      lat: Math.max(-85, Math.min(85, fallbackBase[0] + Math.sin(angle) * radius)),
      lng: fallbackBase[1] + Math.cos(angle) * radius,
      exact: false,
      label: node.location?.trim() || '추정 전구 위치',
    })
  })

  // 동일 좌표 미세 분산
  const seenBuckets = new Map<string, number>()
  for (const node of ordered) {
    const entry = resolvedCoords.get(node.id)!
    const key = `${entry.lat.toFixed(2)}:${entry.lng.toFixed(2)}`
    const count = seenBuckets.get(key) ?? 0
    seenBuckets.set(key, count + 1)
    if (count > 0) {
      const angle = count * 2.399963
      const shift = 0.22 * Math.sqrt(count)
      resolvedCoords.set(node.id, {
        ...entry,
        lat: entry.lat + Math.sin(angle) * shift,
        lng: entry.lng + Math.cos(angle) * shift,
      })
    }
  }

  // 2) 지리적 경계(Bounding Box) 및 시간 범위 산출
  const allCoords = ordered.map((node) => resolvedCoords.get(node.id)!)
  const rawMinLat = allCoords.length > 0 ? Math.min(...allCoords.map((item) => item.lat)) : 30
  const rawMaxLat = allCoords.length > 0 ? Math.max(...allCoords.map((item) => item.lat)) : 45
  const rawMinLng = allCoords.length > 0 ? Math.min(...allCoords.map((item) => item.lng)) : 120
  const rawMaxLng = allCoords.length > 0 ? Math.max(...allCoords.map((item) => item.lng)) : 135

  const latPad = Math.max(1.2, (rawMaxLat - rawMinLat) * 0.16)
  const lngPad = Math.max(1.2, (rawMaxLng - rawMinLng) * 0.16)
  const minLat = Math.max(-85, rawMinLat - latPad)
  const maxLat = Math.min(85, rawMaxLat + latPad)
  const minLng = rawMinLng - lngPad
  const maxLng = rawMaxLng + lngPad
  const latSpan = Math.max(0.5, maxLat - minLat)
  const lngSpan = Math.max(0.5, maxLng - minLng)

  const startTimes = ordered.map((node, index) => toDecimalYear(node.startDate) ?? index)
  const endTimes = ordered.map(
    (node, index) => toDecimalYear(node.endDate) ?? startTimes[index],
  )
  const minTime = startTimes.length > 0 ? Math.min(...startTimes) : 0
  const maxTime =
    endTimes.length > 0 ? Math.max(...endTimes, minTime + 0.05) : 1
  const timeSpan = Math.max(0.05, maxTime - minTime)

  const projectX = (lng: number) =>
    ((lng - minLng) / lngSpan - 0.5) * CUBE_WIDTH
  // 북쪽(lat 클수록)이 3D 화면 뒤쪽(-Z)을 향하도록 매핑해 일반 지도 방위(위=북, 오른쪽=동)와 일치시킨다.
  const projectZ = (lat: number) =>
    (0.5 - (lat - minLat) / latSpan) * CUBE_DEPTH
  const projectY = (timeVal: number) =>
    0.4 + Math.min(1, Math.max(0, (timeVal - minTime) / timeSpan)) * (CUBE_HEIGHT - 0.8)

  let exactCount = 0
  let approximatedCount = 0

  const nodes: SpaceTimeNode3D[] = ordered.map((node, index) => {
    const coord = resolvedCoords.get(node.id)!
    if (coord.exact) exactCount += 1
    else approximatedCount += 1

    const startTime = startTimes[index]
    const endTime = Math.max(startTime, endTimes[index])
    const posY = projectY(startTime)
    const endPosY = Math.max(posY, projectY(endTime))

    return {
      id: node.id,
      number: numberById.get(node.id) ?? String(index + 1),
      title: node.title,
      dateLabel: dateLabelById.get(node.id) ?? '',
      lat: coord.lat,
      lng: coord.lng,
      isExactCoord: coord.exact,
      locationLabel: coord.label,
      color: colorOf(node.id),
      isCollection: node.kind === 'COLLECTION',
      posX: Number(projectX(coord.lng).toFixed(3)),
      posY: Number(posY.toFixed(3)),
      posZ: Number(projectZ(coord.lat).toFixed(3)),
      endPosY: Number(endPosY.toFixed(3)),
      timeKey: startTime,
    }
  })

  // 3) 수직 시간축 층(Elevation Slices): 시기 구분(phases)이 있으면 장별로, 없으면 균등 4등분 눈금으로 생성
  const slices: SpaceTimeElevationSlice[] = []
  const sortedPhases = [...phases].sort((left, right) => left.order - right.order)
  if (sortedPhases.length > 0) {
    sortedPhases.forEach((phaseItem, phaseIndex) => {
      const pStart = phasePointToDecimalYear(
        phaseItem.startEra,
        phaseItem.startYear,
        phaseItem.startMonth,
        phaseItem.startDay,
      )
      const pEnd = phasePointToDecimalYear(
        phaseItem.endEra,
        phaseItem.endYear,
        phaseItem.endMonth,
        phaseItem.endDay,
      )
      if (pStart == null) return
      slices.push({
        id: phaseItem.id,
        label: `${phaseIndex + 1}기 · ${phaseItem.title}`,
        sublabel: formatYearTick(pStart),
        posY: Number(projectY(pStart).toFixed(3)),
        endPosY: pEnd != null ? Number(projectY(pEnd).toFixed(3)) : undefined,
        isPhase: true,
      })
    })
  }

  if (slices.length === 0 && ordered.length > 0) {
    const tickCount = 4
    for (let step = 0; step <= tickCount; step += 1) {
      const ratio = step / tickCount
      const tickTime = minTime + timeSpan * ratio
      slices.push({
        id: `tick-${step}`,
        label: formatYearTick(tickTime),
        posY: Number((0.4 + ratio * (CUBE_HEIGHT - 0.8)).toFixed(3)),
        isPhase: false,
      })
    }
  }

  // 4) 큐브 내부 사건 간 인과 관계 브리지
  const nodeIdSet = new Set(nodes.map((node) => node.id))
  const causalBridges: SpaceTimeCausalBridge[] = relations
    .filter(
      (rel) =>
        !rel.external &&
        nodeIdSet.has(rel.fromId) &&
        nodeIdSet.has(rel.toId),
    )
    .map((rel, relIndex) => ({
      id: `bridge-${relIndex}-${rel.fromId}-${rel.toId}`,
      fromId: rel.fromId,
      toId: rel.toId,
      relationType: rel.type,
    }))

  return {
    nodes,
    slices,
    causalBridges,
    bounds: {
      minLat,
      maxLat,
      minLng,
      maxLng,
      centerLat: (minLat + maxLat) / 2,
      centerLng: (minLng + maxLng) / 2,
    },
    cubeSize: {
      width: CUBE_WIDTH,
      depth: CUBE_DEPTH,
      height: CUBE_HEIGHT,
    },
    exactCount,
    approximatedCount,
  }
}
