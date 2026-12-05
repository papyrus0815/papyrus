/**
 * 사건 등록 AI 초안의 근거 찾기 — POST /ai/assist/event-form-grounding.
 *
 * 등록 AI는 날짜·인물·참여국을 모델 지식으로 채워 근거가 없었다(서술 AI는 아카이브 근거를 붙인다).
 * 초안이 나온 뒤 같은 아카이브(사료 인용·조약 조항·사건 단락·수치)를 찾아, 초안의 시기·인물·참여국이
 * 어느 기록에 나오는지 짚어 준다. 근거가 없는 항목은 '확인 필요'로 남긴다.
 */
export interface EventFormGroundingRequestDto {
  title: string
  /** 초안 시작일 'YYYY-MM-DD'·'-0480-01-01'(기원전) 등 — 연도만 쓴다 */
  startDate?: string | null
  personNames?: string[]
  countryNames?: string[]
  domain?: string | null
}

export interface EventFormGroundingRefDto {
  refKey: string
  title: string
  locator: string | null
  docKind: string
  snippet: string
  yearLabel: string | null
  sourceTier: string | null
}

export interface EventFormGroundingCheckDto {
  kind: 'date' | 'person' | 'country'
  label: string
  /** 이 항목이 나오는 근거의 refKey — 비면 '근거 없음(확인 필요)' */
  refKeys: string[]
}

export interface EventFormGroundingResponseDto {
  refs: EventFormGroundingRefDto[]
  checks: EventFormGroundingCheckDto[]
  latencyMs: number
}
