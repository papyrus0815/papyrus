/**
 * 민족 지도 — 기원·거주·이동·정착 기록과 이어진 나라를 지도 도형으로 바꾸고, 연대 막대로 거른다.
 * 지도 엔진(구글·Leaflet)과 무관한 순수 모델.
 */
import type { EthnicityLinkedCountry, EthnicityPresence, EthnicityPresenceKind } from '@/shared/api/ethnicity'

export type EthnicityMapLayer = EthnicityPresenceKind | 'COUNTRY'

export const PRESENCE_KIND_LABEL: Record<EthnicityPresenceKind, string> = {
  ORIGIN: '기원지',
  HOMELAND: '거주지',
  MIGRATION: '이동',
  SETTLEMENT: '정착',
}

export const MAP_LAYER_LABEL: Record<EthnicityMapLayer, string> = {
  ...PRESENCE_KIND_LABEL,
  COUNTRY: '세운·관련 나라',
}

/** 지도 색 — 라이트·다크 공통으로 읽히는 중간 톤 */
export const MAP_LAYER_COLOR: Record<EthnicityMapLayer, string> = {
  ORIGIN: '#b45309',
  HOMELAND: '#2563eb',
  MIGRATION: '#dc2626',
  SETTLEMENT: '#15803d',
  COUNTRY: '#7c3aed',
}

export type EthnicityMapFeature =
  | {
      id: string
      layer: EthnicityPresenceKind
      shape: 'area'
      label: string
      period: string | null
      latitude: number
      longitude: number
      radiusKm: number
      startYear: number | null
      endYear: number | null
      /** AI 초안 미리보기 — 점선·옅게 */
      draft?: boolean
    }
  | {
      id: string
      layer: 'MIGRATION'
      shape: 'route'
      label: string
      period: string | null
      path: Array<[number, number]>
      startYear: number | null
      endYear: number | null
      draft?: boolean
    }
  | {
      id: string
      layer: 'COUNTRY'
      shape: 'point'
      label: string
      period: string | null
      latitude: number
      longitude: number
      startYear: number | null
      endYear: number | null
      draft?: boolean
    }

/** 반경이 없을 때 — 기원지·거주지는 넓게, 정착지는 조금 좁게 */
const DEFAULT_RADIUS_KM: Record<EthnicityPresenceKind, number> = {
  ORIGIN: 250,
  HOMELAND: 300,
  MIGRATION: 0,
  SETTLEMENT: 200,
}

export function formatSignedYear(year: number | null | undefined): string {
  if (year == null) return '?'
  return year < 0 ? `기원전 ${-year}` : String(year)
}

export function formatYearRange(startYear: number | null, endYear: number | null): string | null {
  if (startYear == null && endYear == null) return null
  if (endYear == null || endYear === startYear) return `${formatSignedYear(startYear)}${endYear == null ? '~' : ''}`
  return `${formatSignedYear(startYear)}–${formatSignedYear(endYear)}`
}

type PresenceLike = Pick<
  EthnicityPresence,
  'kind' | 'startYear' | 'endYear' | 'regionLabel' | 'latitude' | 'longitude' | 'radiusKm' | 'path'
>

export function presenceToFeature(
  presence: PresenceLike,
  id: string,
  draft = false,
): EthnicityMapFeature | null {
  const period = formatYearRange(presence.startYear, presence.endYear)
  const common = { id, label: presence.regionLabel, period, startYear: presence.startYear, endYear: presence.endYear, draft }
  if (presence.kind === 'MIGRATION') {
    const path = (presence.path ?? []).filter(
      (point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]),
    )
    return path.length >= 2 ? { ...common, layer: 'MIGRATION', shape: 'route', path } : null
  }
  if (presence.latitude == null || presence.longitude == null) return null
  return {
    ...common,
    layer: presence.kind,
    shape: 'area',
    latitude: presence.latitude,
    longitude: presence.longitude,
    radiusKm: presence.radiusKm ?? DEFAULT_RADIUS_KM[presence.kind],
  }
}

export function buildEthnicityMapFeatures(
  presences: EthnicityPresence[],
  historicalCountries: EthnicityLinkedCountry[],
): EthnicityMapFeature[] {
  const presenceFeatures = presences
    .map((presence) => presenceToFeature(presence, presence.id))
    .filter((feature): feature is EthnicityMapFeature => feature != null)
  const countryFeatures: EthnicityMapFeature[] = historicalCountries
    .filter((country) => country.latitude != null && country.longitude != null)
    .map((country) => ({
      id: `country:${country.id}`,
      layer: 'COUNTRY',
      shape: 'point',
      label: country.name,
      period: country.periodLabel,
      latitude: country.latitude as number,
      longitude: country.longitude as number,
      startYear: country.startYear ?? null,
      endYear: country.endYear ?? null,
    }))
  return [...presenceFeatures, ...countryFeatures]
}

/** 연대 막대의 끝 — 기록·나라 연도 전체를 덮는다. 연도가 하나도 없으면 null */
export function yearBoundsOf(features: Array<{ startYear: number | null; endYear: number | null }>): {
  min: number
  max: number
} | null {
  const years = features.flatMap((feature) => [feature.startYear, feature.endYear]).filter(
    (year): year is number => year != null,
  )
  if (years.length === 0) return null
  const min = Math.min(...years)
  const max = Math.max(...years)
  return { min, max: max === min ? min + 1 : max }
}

/**
 * 그 해에 있었나. 연도가 없으면 언제나 보인다.
 * 끝 연도가 없으면 — 이동은 그 해에만, 나머지는 그 뒤로 이어진 것으로 본다.
 */
export function isActiveInYear(
  feature: { layer: EthnicityMapLayer; startYear: number | null; endYear: number | null },
  year: number | null,
): boolean {
  if (year == null) return true
  const { startYear, endYear } = feature
  if (startYear == null && endYear == null) return true
  const start = startYear ?? Number.NEGATIVE_INFINITY
  const end = endYear ?? (feature.layer === 'MIGRATION' ? (startYear ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY)
  return start <= year && year <= end
}

/** 지도를 맞출 범위 [[남, 서], [북, 동]] — 반경도 대략 포함 */
export function boundsOfFeatures(features: EthnicityMapFeature[]): [[number, number], [number, number]] | null {
  const points: Array<[number, number]> = []
  for (const feature of features) {
    if (feature.shape === 'route') {
      points.push(...feature.path)
    } else {
      const radiusKm = feature.shape === 'area' ? feature.radiusKm : 0
      const latitudeDelta = radiusKm / 111
      const longitudeDelta = radiusKm / (111 * Math.max(0.2, Math.cos((feature.latitude * Math.PI) / 180)))
      points.push(
        [feature.latitude - latitudeDelta, feature.longitude - longitudeDelta],
        [feature.latitude + latitudeDelta, feature.longitude + longitudeDelta],
      )
    }
  }
  if (points.length === 0) return null
  const latitudes = points.map((point) => point[0])
  const longitudes = points.map((point) => point[1])
  return [
    [Math.min(...latitudes), Math.min(...longitudes)],
    [Math.max(...latitudes), Math.max(...longitudes)],
  ]
}
