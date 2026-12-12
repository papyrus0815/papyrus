/**
 * 권역 보유 기록 — 입력 정리와 겹침 검사, 권역 경계 도형 정리.
 *
 * 연도 규칙: 부호 있는 정수(음수 = 기원전). 한 줄은 `startYear ≤ Y < endYear`(끝 없으면 열림) 동안 유효하다.
 * 그래서 511~555 다음 줄이 555에 시작해도 겹치지 않는다.
 */
export const REGION_HOLDING_KINDS = ['DIRECT', 'SUZERAIN', 'OCCUPIED', 'CONTESTED'] as const
export type RegionHoldingKindValue = (typeof REGION_HOLDING_KINDS)[number]

export const HOLDING_MIN_YEAR = -10000
export const HOLDING_MAX_YEAR = 2100
/** 경계 도형 한 개에 담을 수 있는 점의 총수 — 지도 한 장에 권역 수십 개를 그려도 가볍게 */
export const BOUNDARY_MAX_POINTS = 20000

export interface RegionHoldingInput {
  placeId: string
  historicalCountryId: string
  kind?: RegionHoldingKindValue | null
  startYear: number
  endYear?: number | null
  eventId?: string | null
  note?: string | null
}

export interface NormalizedHolding {
  placeId: string
  historicalCountryId: string
  kind: RegionHoldingKindValue
  startYear: number
  endYear: number | null
  eventId: string | null
  note: string | null
}

/** 권역 경계 — 다각형마다 바깥 고리 하나, 점은 [위도, 경도] */
export interface RegionBoundary {
  type: 'MULTI_POLYGON'
  coordinates: Array<Array<[number, number]>>
}

const asNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

const asId = (value: unknown): string | null =>
  typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value.trim()) ? value.trim() : null

function normalizeYear(value: unknown): number | null {
  const year = asNumber(value)
  if (year == null || !Number.isInteger(year)) return null
  return year >= HOLDING_MIN_YEAR && year <= HOLDING_MAX_YEAR ? year : null
}

/**
 * 한 줄을 정리한다. 권역·나라·시작 연도가 없거나, 끝이 시작보다 이르거나 같으면 null.
 * (끝 = "이 해부터는 다음 주인"이라 시작과 같으면 0년짜리 기록이 된다)
 */
export function normalizeHolding(raw: unknown): NormalizedHolding | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const placeId = asId(record.placeId)
  const historicalCountryId = asId(record.historicalCountryId)
  const startYear = normalizeYear(record.startYear)
  if (!placeId || !historicalCountryId || startYear == null) return null

  const hasEnd = record.endYear != null && record.endYear !== ''
  const endYear = hasEnd ? normalizeYear(record.endYear) : null
  if (hasEnd && (endYear == null || endYear <= startYear)) return null

  const kind = record.kind == null ? 'DIRECT' : REGION_HOLDING_KINDS.find((candidate) => candidate === record.kind)
  if (!kind) return null

  const note = typeof record.note === 'string' && record.note.trim() ? record.note.trim().slice(0, 1000) : null
  return {
    placeId,
    historicalCountryId,
    kind,
    startYear,
    endYear,
    eventId: asId(record.eventId),
    note,
  }
}

interface HoldingSpan {
  id?: string
  placeId: string
  kind: string
  startYear: number
  endYear: number | null
}

/** 두 기간 [start, end)가 겹치나 — end null은 끝없음 */
export function spansOverlap(left: HoldingSpan, right: HoldingSpan): boolean {
  const leftEnd = left.endYear ?? Number.POSITIVE_INFINITY
  const rightEnd = right.endYear ?? Number.POSITIVE_INFINITY
  return left.startYear < rightEnd && right.startYear < leftEnd
}

/**
 * 같은 권역에서 같은 형태(직할끼리, 종주끼리…)로 기간이 겹치는 첫 쌍을 찾는다.
 * 직할과 종주는 함께 있을 수 있다(공국이 직할, 왕국이 종주) — 형태가 다르면 겹쳐도 된다.
 * `existing`에서 `incoming`과 id가 같은 줄(고치는 중인 자기 자신)은 건너뛴다.
 */
export function findOverlap(
  incoming: HoldingSpan[],
  existing: HoldingSpan[],
): [HoldingSpan, HoldingSpan] | null {
  const incomingIds = new Set(incoming.map((span) => span.id).filter(Boolean))
  const pool = [...existing.filter((span) => !span.id || !incomingIds.has(span.id))]
  for (const candidate of incoming) {
    for (const other of pool) {
      if (other.placeId !== candidate.placeId || other.kind !== candidate.kind) continue
      if (spansOverlap(candidate, other)) return [candidate, other]
    }
    pool.push(candidate)
  }
  return null
}

const roundCoordinate = (value: number) => Math.round(value * 10000) / 10000

/**
 * 경계 도형을 정리한다. 다각형마다 3점 이상, 위도·경도 범위 안, 점 총수 상한.
 * 맞지 않는 다각형은 버리고, 남는 것이 없으면 null.
 */
export function normalizeBoundary(raw: unknown): RegionBoundary | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (record.type !== 'MULTI_POLYGON' || !Array.isArray(record.coordinates)) return null
  const polygons: Array<Array<[number, number]>> = []
  let total = 0
  for (const ring of record.coordinates) {
    if (!Array.isArray(ring)) continue
    const points: Array<[number, number]> = []
    for (const point of ring) {
      if (!Array.isArray(point) || point.length < 2) continue
      const latitude = asNumber(point[0])
      const longitude = asNumber(point[1])
      if (latitude == null || longitude == null) continue
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue
      points.push([roundCoordinate(latitude), roundCoordinate(longitude)])
    }
    if (points.length < 3) continue
    total += points.length
    if (total > BOUNDARY_MAX_POINTS) return null
    polygons.push(points)
  }
  return polygons.length > 0 ? { type: 'MULTI_POLYGON', coordinates: polygons } : null
}

/** 시작 연도 → 권역 이름 순 */
export function compareHoldings(
  left: { startYear: number; placeName?: string },
  right: { startYear: number; placeName?: string },
): number {
  if (left.startYear !== right.startYear) return left.startYear - right.startYear
  return (left.placeName ?? '').localeCompare(right.placeName ?? '', 'ko')
}
