/**
 * 민족 분포·이동 기록 — 입력 정리(사람 입력·AI 초안 공통).
 * 좌표·반경·연도 범위를 확인하고, 이상한 값은 버린다(지어낸 듯한 값을 저장하지 않게).
 */
export const ETHNICITY_PRESENCE_KINDS = ['ORIGIN', 'HOMELAND', 'MIGRATION', 'SETTLEMENT'] as const
export type EthnicityPresenceKindValue = (typeof ETHNICITY_PRESENCE_KINDS)[number]

export const PRESENCE_MAX_PATH_POINTS = 12
export const PRESENCE_MIN_RADIUS_KM = 10
export const PRESENCE_MAX_RADIUS_KM = 3000
/** 연도 범위 — 음수 = 기원전 */
export const PRESENCE_MIN_YEAR = -10000
export const PRESENCE_MAX_YEAR = 2100

export interface EthnicityPresenceInput {
  kind: EthnicityPresenceKindValue
  startYear?: number | null
  endYear?: number | null
  regionLabel: string
  latitude?: number | null
  longitude?: number | null
  radiusKm?: number | null
  /** [[lat, lng], ...] */
  path?: Array<[number, number]> | null
  note?: string | null
}

export interface NormalizedPresence {
  kind: EthnicityPresenceKindValue
  startYear: number | null
  endYear: number | null
  regionLabel: string
  latitude: number | null
  longitude: number | null
  radiusKm: number | null
  path: Array<[number, number]> | null
  note: string | null
}

const asNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

const isLatitude = (value: number | null): value is number => value != null && value >= -90 && value <= 90
const isLongitude = (value: number | null): value is number => value != null && value >= -180 && value <= 180

const roundCoordinate = (value: number) => Math.round(value * 10000) / 10000

function normalizeYear(value: unknown): number | null {
  const year = asNumber(value)
  if (year == null) return null
  const rounded = Math.round(year)
  return rounded >= PRESENCE_MIN_YEAR && rounded <= PRESENCE_MAX_YEAR ? rounded : null
}

function normalizePath(value: unknown): Array<[number, number]> | null {
  if (!Array.isArray(value)) return null
  const points: Array<[number, number]> = []
  for (const point of value) {
    if (!Array.isArray(point) || point.length < 2) continue
    const latitude = asNumber(point[0])
    const longitude = asNumber(point[1])
    if (!isLatitude(latitude) || !isLongitude(longitude)) continue
    points.push([roundCoordinate(latitude), roundCoordinate(longitude)])
    if (points.length >= PRESENCE_MAX_PATH_POINTS) break
  }
  return points.length >= 2 ? points : null
}

/**
 * 하나를 정리한다. 지역 이름이 없거나, 지도에 그릴 위치(중심점 또는 2점 이상의 경로)가 없으면 null.
 * 이동(MIGRATION)은 경로가 있어야 하고, 나머지는 중심점이 있어야 한다.
 */
export function normalizePresence(raw: unknown): NormalizedPresence | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const kind = ETHNICITY_PRESENCE_KINDS.find((candidate) => candidate === record.kind)
  const regionLabel = typeof record.regionLabel === 'string' ? record.regionLabel.trim().slice(0, 200) : ''
  if (!kind || !regionLabel) return null

  const latitude = asNumber(record.latitude)
  const longitude = asNumber(record.longitude)
  const hasCenter = isLatitude(latitude) && isLongitude(longitude)
  const path = normalizePath(record.path)
  if (kind === 'MIGRATION' ? !path : !hasCenter) return null

  const radius = asNumber(record.radiusKm)
  let startYear = normalizeYear(record.startYear)
  let endYear = normalizeYear(record.endYear)
  if (startYear != null && endYear != null && endYear < startYear) [startYear, endYear] = [endYear, startYear]
  const note = typeof record.note === 'string' && record.note.trim() ? record.note.trim().slice(0, 1000) : null

  return {
    kind,
    startYear,
    endYear,
    regionLabel,
    latitude: hasCenter ? roundCoordinate(latitude) : null,
    longitude: hasCenter ? roundCoordinate(longitude) : null,
    radiusKm:
      hasCenter && radius != null
        ? Math.min(PRESENCE_MAX_RADIUS_KM, Math.max(PRESENCE_MIN_RADIUS_KM, Math.round(radius)))
        : null,
    path,
    note,
  }
}

/** 연도 순 — 시작 연도 없는 것은 뒤로, 같으면 기원지 → 거주지 → 이동 → 정착 */
export function comparePresences(
  left: { startYear: number | null; kind: string },
  right: { startYear: number | null; kind: string },
): number {
  const leftYear = left.startYear ?? Number.POSITIVE_INFINITY
  const rightYear = right.startYear ?? Number.POSITIVE_INFINITY
  if (leftYear !== rightYear) return leftYear - rightYear
  return (
    ETHNICITY_PRESENCE_KINDS.indexOf(left.kind as EthnicityPresenceKindValue) -
    ETHNICITY_PRESENCE_KINDS.indexOf(right.kind as EthnicityPresenceKindValue)
  )
}

/** 역사 국가의 연도(Era + 양수 연도) → 부호 있는 연도 */
export function signedYearOf(year: number | null, era: string | null): number | null {
  if (year == null) return null
  return era === 'BC' ? -year : year
}
