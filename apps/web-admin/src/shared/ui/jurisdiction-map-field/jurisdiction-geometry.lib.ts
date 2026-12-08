import type { JurisdictionGeometry } from './jurisdiction-map.types'

const EARTH_RADIUS_KM = 6371.0088
const DEG_TO_RAD = Math.PI / 180

/**
 * WGS84 위·경도 다각형([lat, lng][])의 구면 면적(km²)을 계산한다.
 * 꼭짓점이 3개 미만이거나 퇴화 도형이면 null을 반환한다.
 */
export function computeSphericalPolygonAreaKm2(
  coordinates: ReadonlyArray<readonly [number, number]>,
): number | null {
  if (coordinates.length < 3) return null
  let totalIntegral = 0
  const count = coordinates.length

  for (let idx = 0; idx < count; idx += 1) {
    const curr = coordinates[idx]!
    const next = coordinates[(idx + 1) % count]!
    const lat1 = curr[0] * DEG_TO_RAD
    const lng1 = curr[1] * DEG_TO_RAD
    const lat2 = next[0] * DEG_TO_RAD
    const lng2 = next[1] * DEG_TO_RAD

    let deltaLng = lng2 - lng1
    if (deltaLng > Math.PI) deltaLng -= 2 * Math.PI
    if (deltaLng < -Math.PI) deltaLng += 2 * Math.PI

    totalIntegral += deltaLng * (2 + Math.sin(lat1) + Math.sin(lat2))
  }

  const areaKm2 = Math.abs((totalIntegral * EARTH_RADIUS_KM * EARTH_RADIUS_KM) / 2)
  if (!Number.isFinite(areaKm2) || areaKm2 < 1) return null
  return Math.round(areaKm2)
}

/**
 * 인접 분할 조각 꼭짓점 자석 스냅 — zoom 레벨에 비례한 반경 안에 참고 꼭짓점이 있으면 정확히 그 좌표로 붙인다.
 */
export function snapToReferenceVertex(
  candidate: [number, number],
  referenceVertices: ReadonlyArray<readonly [number, number]>,
  zoomLevel = 7,
): { point: [number, number]; snapped: boolean } {
  if (referenceVertices.length === 0) {
    return { point: candidate, snapped: false }
  }
  const thresholdDeg = Math.min(0.45, Math.max(0.002, 2.2 / Math.pow(2, zoomLevel - 3)))
  let closestVertex: [number, number] | null = null
  let bestDistance = thresholdDeg

  for (const refPt of referenceVertices) {
    const dist = Math.hypot(candidate[0] - refPt[0], candidate[1] - refPt[1])
    if (dist <= bestDistance) {
      bestDistance = dist
      closestVertex = [Number(refPt[0].toFixed(6)), Number(refPt[1].toFixed(6))]
    }
  }

  return closestVertex
    ? { point: closestVertex, snapped: true }
    : { point: candidate, snapped: false }
}

const MAX_PASTED_VERTICES = 96

function extractGeoJsonPairs(rawList: unknown): Array<[number, number]> {
  if (!Array.isArray(rawList)) return []
  const pairs: Array<[number, number]> = []
  for (const item of rawList) {
    if (!Array.isArray(item) || item.length < 2) continue
    const firstNum = Number(item[0])
    const secondNum = Number(item[1])
    if (!Number.isFinite(firstNum) || !Number.isFinite(secondNum)) continue
    // GeoJSON 표준은 [lng, lat] — 첫 숫자가 [-90, 90] 밖이면 확실히 [lng, lat]
    pairs.push([Number(secondNum.toFixed(6)), Number(firstNum.toFixed(6))])
  }
  return pairs
}

function downsampleRing(
  coords: Array<[number, number]>,
  isPolygon: boolean,
): Array<[number, number]> {
  let working = [...coords]
  if (
    isPolygon &&
    working.length >= 4 &&
    Math.abs(working[0]![0] - working[working.length - 1]![0]) < 1e-6 &&
    Math.abs(working[0]![1] - working[working.length - 1]![1]) < 1e-6
  ) {
    working = working.slice(0, -1)
  }
  if (working.length <= MAX_PASTED_VERTICES) return working
  const stride = Math.ceil(working.length / MAX_PASTED_VERTICES)
  return working.filter((_, idx) => idx % stride === 0)
}

/**
 * 외부 GeoJSON(FeatureCollection / Feature / Polygon / MultiPolygon / LineString) 문자열 → JurisdictionGeometry 변환
 */
export function parseGeoJsonToGeometry(rawText: string): JurisdictionGeometry | null {
  try {
    const parsed = JSON.parse(rawText.trim()) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return null

    const targetGeom: Record<string, unknown> | null =
      parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)
        ? ((parsed.features[0] as { geometry?: Record<string, unknown> } | undefined)
            ?.geometry ?? null)
        : parsed.type === 'Feature' && parsed.geometry
          ? (parsed.geometry as Record<string, unknown>)
          : parsed

    if (!targetGeom) return null

    if (targetGeom.type === 'Polygon' && Array.isArray(targetGeom.coordinates)) {
      const ring = downsampleRing(extractGeoJsonPairs(targetGeom.coordinates[0]), true)
      return ring.length >= 3 ? { type: 'POLYGON', coordinates: ring } : null
    }

    if (targetGeom.type === 'MultiPolygon' && Array.isArray(targetGeom.coordinates)) {
      let largestRing: Array<[number, number]> = []
      for (const poly of targetGeom.coordinates) {
        if (!Array.isArray(poly)) continue
        const ring = downsampleRing(extractGeoJsonPairs(poly[0]), true)
        if (ring.length > largestRing.length) largestRing = ring
      }
      return largestRing.length >= 3
        ? { type: 'POLYGON', coordinates: largestRing }
        : null
    }

    if (targetGeom.type === 'LineString' && Array.isArray(targetGeom.coordinates)) {
      const line = downsampleRing(extractGeoJsonPairs(targetGeom.coordinates), false)
      return line.length >= 2 ? { type: 'LINE', coordinates: line } : null
    }

    return null
  } catch {
    return null
  }
}
