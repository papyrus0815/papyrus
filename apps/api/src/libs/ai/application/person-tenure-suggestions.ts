/**
 * 인물 AI 초안의 재위·재임 후보 — 모델 출력(JSON) 정리.
 *
 * 인물 등록 도우미가 인물 정보와 함께 "이 사람이 맡았던 국가 공직"을 최대 3건 제안한다.
 * 여기서는 DB를 보지 않고 모델 출력만 다듬는다(날짜·열거값 검증, 순서 뒤집힘 제거, 중복 제거).
 * 직위 정의·국가를 DB 정본과 맞추는 일은 서비스가 재임 도우미와 같은 매칭(matchTenureFormEntities)으로 한다.
 */
import type {
  TenureFormAssistDateDto,
  TenureFormAssistResponseDto,
} from '../domain/ai.types'

export const MAX_PERSON_TENURE_SUGGESTIONS = 3

/** Gemini responseJsonSchema 조각 — PERSON_ASSIST_JSON_SCHEMA.properties.tenures */
export const PERSON_TENURE_SUGGESTIONS_JSON_SCHEMA: Record<string, unknown> = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      positionTitle: { type: 'STRING' },
      positionTitleEn: { type: 'STRING', nullable: true },
      positionType: { type: 'STRING' },
      isMonarchical: { type: 'BOOLEAN' },
      countryName: { type: 'STRING', nullable: true },
      regnalName: { type: 'STRING', nullable: true },
      ordinal: { type: 'INTEGER', nullable: true },
      dynastyOrdinal: { type: 'INTEGER', nullable: true },
      startEra: { type: 'STRING', nullable: true },
      startYear: { type: 'INTEGER', nullable: true },
      startMonth: { type: 'INTEGER', nullable: true },
      startDay: { type: 'INTEGER', nullable: true },
      endEra: { type: 'STRING', nullable: true },
      endYear: { type: 'INTEGER', nullable: true },
      endMonth: { type: 'INTEGER', nullable: true },
      endDay: { type: 'INTEGER', nullable: true },
      isOngoing: { type: 'BOOLEAN', nullable: true },
      appointmentMethod: { type: 'STRING', nullable: true },
      endReason: { type: 'STRING', nullable: true },
      note: { type: 'STRING', nullable: true },
    },
    required: ['positionTitle', 'positionType', 'isMonarchical'],
  },
}

export interface RawPersonTenureSuggestion {
  positionTitle?: unknown
  positionTitleEn?: unknown
  positionType?: unknown
  isMonarchical?: unknown
  countryName?: unknown
  regnalName?: unknown
  ordinal?: unknown
  dynastyOrdinal?: unknown
  startEra?: unknown
  startYear?: unknown
  startMonth?: unknown
  startDay?: unknown
  endEra?: unknown
  endYear?: unknown
  endMonth?: unknown
  endDay?: unknown
  isOngoing?: unknown
  appointmentMethod?: unknown
  endReason?: unknown
  note?: unknown
}

type PositionType = TenureFormAssistResponseDto['positionType']
type AppointmentMethod = NonNullable<TenureFormAssistResponseDto['appointmentMethod']>
type EndReason = NonNullable<TenureFormAssistResponseDto['endReason']>

const POSITION_TYPES = new Set<PositionType>([
  'HEAD_OF_STATE',
  'HEAD_OF_GOVERNMENT',
  'DEPUTY_HEAD_OF_STATE',
  'HEIR_APPARENT',
  'REGENT',
  'CABINET_MINISTER',
  'VICE_MINISTER',
  'LEGISLATOR',
  'JUDICIARY',
  'LOCAL_GOVERNMENT',
  'SPECIAL_POSITION',
  'DIPLOMATIC_POST',
  'MILITARY_COMMANDER',
  'ROYAL_NOBLE_TITLE',
  'OTHER',
])

const APPOINTMENT_METHODS = new Set<AppointmentMethod>([
  'DIRECT_ELECTION',
  'INDIRECT_ELECTION',
  'APPOINTMENT',
  'HEREDITARY',
  'COUP',
  'PARLIAMENTARY_ELECTION',
  'CONQUEST',
  'RESTORATION',
  'ELECTIVE_MONARCHY',
  'TREATY',
  'OTHER',
])

const END_REASONS = new Set<EndReason>([
  'TERM_COMPLETED',
  'RESIGNATION',
  'ABDICATION',
  'SUCCESSION_TRANSFER',
  'REMOVAL',
  'IMPEACHMENT',
  'DEATH_IN_OFFICE',
  'OVERTHROWN',
  'WAR_DEFEAT',
  'STATE_DISSOLVED',
  'OTHER',
])

/** 정리된 후보 — 아직 DB 매칭 전 */
export interface NormalizedPersonTenureSuggestion {
  positionTitle: string
  positionTitleEn: string | null
  positionType: PositionType
  isMonarchical: boolean
  countryName: string | null
  regnalName: string | null
  ordinal: number | null
  dynastyOrdinal: number | null
  start: TenureFormAssistDateDto
  end: TenureFormAssistDateDto
  isOngoing: boolean
  appointmentMethod: AppointmentMethod | null
  endReason: EndReason | null
  note: string | null
  /** 매칭 때 국가 연대 판정용 부호 연도(BC는 음수) */
  signedStartYear: number | null
  signedEndYear: number | null
}

const EMPTY_DATE: TenureFormAssistDateDto = {
  era: 'AD',
  year: null,
  month: null,
  day: null,
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLength) : null
}

function positiveInt(value: unknown, max: number): number | null {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 1 &&
    value <= max
    ? Math.trunc(value)
    : null
}

/** 연·월·일을 아는 만큼만 — 연을 모르면 통째로 빈 날짜, 월을 모르면 일도 버린다 */
export function parsePartialDate(
  eraRaw: unknown,
  yearRaw: unknown,
  monthRaw: unknown,
  dayRaw: unknown,
): TenureFormAssistDateDto {
  const year = positiveInt(yearRaw, 9999)
  if (year == null) return { ...EMPTY_DATE }
  const era: 'BC' | 'AD' =
    String(eraRaw ?? 'AD').trim().toUpperCase() === 'BC' ? 'BC' : 'AD'
  const month = positiveInt(monthRaw, 12)
  const day = month != null ? positiveInt(dayRaw, 31) : null
  return { era, year, month, day }
}

/** 정렬 키 — 부호연도×10000 + 월×100 + 일 (모르는 월·일은 시작=1, 끝=12/31) */
function sortKey(date: TenureFormAssistDateDto, side: 'start' | 'end'): number | null {
  if (date.year == null) return null
  const signed = date.era === 'BC' ? -date.year : date.year
  const month = date.month ?? (side === 'start' ? 1 : 12)
  const day = date.day ?? (side === 'start' ? 1 : 31)
  return signed * 10000 + month * 100 + day
}

function signedYear(date: TenureFormAssistDateDto): number | null {
  if (date.year == null) return null
  return date.era === 'BC' ? -date.year : date.year
}

/**
 * 모델 출력 → 후보 목록. 직위명이 없거나 유형이 엉뚱하면 버리고, 같은 직위·국가·시작 연도는 하나로 접는다.
 * 군주직이 아니면 왕호·왕조 내 대수를 지운다. 끝이 시작보다 앞서면 끝을 버린다(재임 CHECK 제약과 같은 규칙).
 */
export function normalizePersonTenureSuggestions(
  raw: unknown,
): NormalizedPersonTenureSuggestion[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: NormalizedPersonTenureSuggestion[] = []
  for (const item of raw as RawPersonTenureSuggestion[]) {
    if (result.length >= MAX_PERSON_TENURE_SUGGESTIONS) break
    if (!item || typeof item !== 'object') continue
    const positionTitle = cleanText(item.positionTitle, 100)
    if (!positionTitle) continue
    const rawType = String(item.positionType ?? '').trim().toUpperCase()
    const positionType: PositionType = POSITION_TYPES.has(rawType as PositionType)
      ? (rawType as PositionType)
      : 'OTHER'
    const isMonarchical = item.isMonarchical === true

    const start = parsePartialDate(
      item.startEra,
      item.startYear,
      item.startMonth,
      item.startDay,
    )
    let end = parsePartialDate(item.endEra, item.endYear, item.endMonth, item.endDay)
    const startKey = sortKey(start, 'start')
    const endKey = sortKey(end, 'end')
    if (startKey != null && endKey != null && endKey < startKey) end = { ...EMPTY_DATE }
    const isOngoing = item.isOngoing === true && end.year == null

    const rawMethod = String(item.appointmentMethod ?? '').trim().toUpperCase()
    const appointmentMethod = APPOINTMENT_METHODS.has(rawMethod as AppointmentMethod)
      ? (rawMethod as AppointmentMethod)
      : null
    const rawEndReason = String(item.endReason ?? '').trim().toUpperCase()
    const endReason =
      !isOngoing && END_REASONS.has(rawEndReason as EndReason)
        ? (rawEndReason as EndReason)
        : null

    const countryName = cleanText(item.countryName, 100)
    const dedupeKey = [
      positionTitle.replace(/\s+/g, ''),
      (countryName ?? '').replace(/\s+/g, ''),
      signedYear(start) ?? '',
    ].join('|')
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    result.push({
      positionTitle,
      positionTitleEn: cleanText(item.positionTitleEn, 100),
      positionType,
      isMonarchical,
      countryName,
      regnalName: isMonarchical ? cleanText(item.regnalName, 100) : null,
      ordinal: positiveInt(item.ordinal, 999),
      dynastyOrdinal: isMonarchical ? positiveInt(item.dynastyOrdinal, 999) : null,
      start,
      end,
      isOngoing,
      appointmentMethod,
      endReason,
      note: cleanText(item.note, 300),
      signedStartYear: signedYear(start),
      signedEndYear: signedYear(end),
    })
  }
  return result
}
