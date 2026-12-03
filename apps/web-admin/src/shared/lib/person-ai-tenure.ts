/**
 * AI 인물 초안의 재위·재임 후보(`PersonFormAssistResponse.tenures`) → 재임 기록.
 *
 * 인물 등록 3단계와 사건 등록의 '미등록 연관 후보' 카드가 쓴다.
 * - 직위 정의·국가·시작 연도가 다 맞춰진 후보는 그대로 재임 기록을 만든다(`buildTenureCreateFromAiSuggestion`).
 * - 모자란 후보는 재임 등록 패널을 후보 값으로 채워 열고 사람이 마저 고른다(`toTenureAssistResponse`).
 */
import type {
  PersonFormAssistTenure,
  TenureFormAssistDate,
  TenureFormAssistResponse,
} from '@/shared/api/ai-copilot'
import type { CreateGovernmentPositionTenureDto } from '@/shared/api/person-career'

/** 바로 등록하지 못하는 이유 — 직위가 DB에 없음 / 국가를 못 맞춤 / 시작 연도 미상(재임 폼 필수칸) */
export type AiTenureBlocker = 'position' | 'country' | 'start'

const BLOCKER_TEXT: Record<AiTenureBlocker, string> = {
  position: '직위가 DB에 없음',
  country: '국가 확인 필요',
  start: '시작 연도 미상',
}

export function aiTenureBlockers(
  suggestion: PersonFormAssistTenure,
): AiTenureBlocker[] {
  const blockers: AiTenureBlocker[] = []
  if (
    !suggestion.matchedPositionDefinition ||
    suggestion.matchedPositionDefinition.isGeneric
  ) {
    blockers.push('position')
  }
  if (!suggestion.matchedCountryId && !suggestion.matchedHistoricalCountryId) {
    blockers.push('country')
  }
  if (suggestion.start.year == null) blockers.push('start')
  return blockers
}

export function aiTenureBlockerText(blockers: AiTenureBlocker[]): string {
  return blockers.map((blocker) => BLOCKER_TEXT[blocker]).join(' · ')
}

/** 직위 이름 — 맞춘 정의가 있으면 그 이름, 없으면 AI가 쓴 직함 */
export function aiTenurePositionTitle(
  suggestion: PersonFormAssistTenure,
): string {
  return (
    suggestion.matchedPositionDefinition?.title?.trim() ||
    suggestion.positionTitle.trim()
  )
}

/** 표시 제목 — 재위면 왕호(아르파드), 아니면 '제N대 총리' 또는 직위 이름. 재임 목록(`tenureRowTitle`)과 같은 규칙 */
export function aiTenureTitle(suggestion: PersonFormAssistTenure): string {
  if (suggestion.regnalName?.trim()) return suggestion.regnalName.trim()
  const positionTitle = aiTenurePositionTitle(suggestion)
  return suggestion.ordinal
    ? `제${suggestion.ordinal}대 ${positionTitle}`
    : positionTitle
}

/** 국가 — 맞춘 이름, 못 맞췄으면 AI가 쓴 이름 */
export function aiTenurePolityLabel(
  suggestion: PersonFormAssistTenure,
): string | null {
  return suggestion.matchedCountryName ?? suggestion.countryName ?? null
}

function formatDate(date: TenureFormAssistDate): string | null {
  if (date.year == null) return null
  const base = `${date.era === 'BC' ? '기원전 ' : ''}${date.year}`
  if (date.month == null) return base
  return date.day == null
    ? `${base}.${date.month}`
    : `${base}.${date.month}.${date.day}`
}

/** '895 – 907' · '1945 – 재임 중' · 시작을 모르면 '? – 907' */
export function formatAiTenurePeriod(
  suggestion: PersonFormAssistTenure,
): string {
  const start = formatDate(suggestion.start)
  const end = formatDate(suggestion.end)
  if (!start && !end) return suggestion.isOngoing ? '재임 중' : '기간 미상'
  return `${start ?? '?'} – ${end ?? (suggestion.isOngoing ? '재임 중' : '')}`.trimEnd()
}

function toDateInfo(
  date: TenureFormAssistDate,
): { era: 'BC' | 'AD'; year: number; month?: number; day?: number } | null {
  if (date.year == null) return null
  return {
    era: date.era,
    year: date.year,
    ...(date.month != null ? { month: date.month } : {}),
    ...(date.month != null && date.day != null ? { day: date.day } : {}),
  }
}

/**
 * 바로 만들 재임 기록 — 막는 이유가 하나라도 있으면 null.
 * 국가는 재임 폼과 같이 하나만: 역사 국가가 있으면 그쪽.
 */
export function buildTenureCreateFromAiSuggestion(
  personId: string,
  suggestion: PersonFormAssistTenure,
): CreateGovernmentPositionTenureDto | null {
  if (aiTenureBlockers(suggestion).length > 0) return null
  const definition = suggestion.matchedPositionDefinition
  const startDateInfo = toDateInfo(suggestion.start)
  if (!definition || !startDateInfo) return null
  const endDateInfo = toDateInfo(suggestion.end)
  const isMonarchical = definition.isMonarchical
  return {
    personId,
    positionType:
      definition.positionType as CreateGovernmentPositionTenureDto['positionType'],
    positionDefinitionId: definition.id,
    ...(suggestion.matchedHistoricalCountryId
      ? { historicalCountryId: suggestion.matchedHistoricalCountryId }
      : { countryId: suggestion.matchedCountryId ?? undefined }),
    startDateInfo,
    ...(endDateInfo ? { endDateInfo } : {}),
    ...(suggestion.ordinal != null ? { ordinal: suggestion.ordinal } : {}),
    ...(isMonarchical && suggestion.regnalName
      ? { regnalName: suggestion.regnalName }
      : {}),
    ...(isMonarchical && suggestion.dynastyOrdinal != null
      ? { dynastyOrdinal: suggestion.dynastyOrdinal }
      : {}),
    ...(suggestion.appointmentMethod
      ? { appointmentMethod: suggestion.appointmentMethod }
      : {}),
    ...(endDateInfo && suggestion.endReason
      ? { endReason: suggestion.endReason }
      : {}),
    ...(suggestion.note ? { notes: suggestion.note } : {}),
  }
}

function affiliationTrackOf(
  suggestion: PersonFormAssistTenure,
): TenureFormAssistResponse['affiliationTrack'] {
  const positionType =
    suggestion.matchedPositionDefinition?.positionType ??
    suggestion.positionType
  if (
    suggestion.isMonarchical ||
    positionType === 'HEAD_OF_STATE' ||
    positionType === 'HEAD_OF_GOVERNMENT'
  ) {
    return 'HEAD'
  }
  if (positionType === 'MILITARY_COMMANDER') return 'MILITARY'
  if (positionType === 'CABINET_MINISTER' || positionType === 'VICE_MINISTER') {
    return 'DEPARTMENT'
  }
  return 'OTHER'
}

/**
 * 재임 등록 패널에 채울 초안 — 패널의 AI 적용(`runTenureAiAssist`)이 그대로 받는 모양.
 * 정의를 못 맞췄으면 AI 직함을 '직접 입력'으로 넘겨 사람이 정의를 고르게 한다.
 */
export function toTenureAssistResponse(
  suggestion: PersonFormAssistTenure,
): TenureFormAssistResponse {
  const definition =
    suggestion.matchedPositionDefinition &&
    !suggestion.matchedPositionDefinition.isGeneric
      ? suggestion.matchedPositionDefinition
      : null
  return {
    matchedCountryId: suggestion.matchedHistoricalCountryId
      ? null
      : suggestion.matchedCountryId,
    matchedHistoricalCountryId: suggestion.matchedHistoricalCountryId,
    matchedCountryName: suggestion.matchedCountryName,
    suggestedCountryName: suggestion.countryName,
    affiliationTrack: affiliationTrackOf(suggestion),
    isMonarchical: definition
      ? definition.isMonarchical
      : suggestion.isMonarchical,
    matchedPositionDefinition: definition,
    positionType: (definition?.positionType ??
      suggestion.positionType) as TenureFormAssistResponse['positionType'],
    customTitle: definition ? null : suggestion.positionTitle,
    customTitleEn: null,
    rankTitle: null,
    matchedDepartmentId: null,
    matchedDepartmentName: null,
    suggestedDepartmentName: null,
    matchedMilitaryUnitId: null,
    matchedMilitaryUnitName: null,
    suggestedMilitaryUnitName: null,
    matchedPartyId: null,
    matchedPartyName: null,
    matchedChamberId: null,
    matchedChamberName: null,
    matchedCabinetId: null,
    matchedCabinetName: null,
    matchedAccessionEvent: null,
    start: suggestion.start,
    end: suggestion.end,
    isOngoing: suggestion.isOngoing,
    ordinal: suggestion.ordinal,
    subTermNumber: null,
    regnalName: suggestion.regnalName,
    dynastyOrdinal: suggestion.dynastyOrdinal,
    appointmentMethod: suggestion.appointmentMethod,
    appointmentDetail: null,
    endReason: suggestion.endReason,
    endReasonDetail: null,
    notes: suggestion.note,
    modelName: 'person-assist',
    fallbackNotice: null,
    errorDetail: null,
    diagnostics: [],
    latencyMs: 0,
  }
}

/**
 * 이미 등록된 재임 행과 같은 후보인가 — 같은 직위 이름이고, 시작 연도를 알면 연도까지 같을 때.
 * 3단계에서 '추가함' 표시와 사건 카드의 중복 생성 방지에 쓴다.
 */
export function aiTenureMatchesRow(
  suggestion: PersonFormAssistTenure,
  row: {
    title?: string | null
    positionDefinition?: { title?: string | null } | null
    startEra?: 'BC' | 'AD' | null
    startYear?: number | null
  },
): boolean {
  const rowTitle = (row.positionDefinition?.title || row.title || '').trim()
  if (!rowTitle || rowTitle !== aiTenurePositionTitle(suggestion)) return false
  if (suggestion.start.year == null) return true
  return (
    row.startYear === suggestion.start.year &&
    (row.startEra ?? 'AD') === suggestion.start.era
  )
}
