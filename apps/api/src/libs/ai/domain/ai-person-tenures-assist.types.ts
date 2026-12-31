import type { TenureFormAssistDateDto } from './ai.types'

/**
 * 인물 상세 '지낸 자리' AI 찾기 — POST /ai/assist/person-tenures.
 * 찾은 것만 돌려준다. 기록은 화면이 사람에게 물은 뒤 기존 재임 API로 만든다.
 */
export interface PersonTenuresAssistRequestDto {
  personId: string
  preferredModel?: string
}

export interface PersonTenureSuggestionDto {
  suggestionKey: string
  /** 계정의 나라 목록에서 찾은 나라 — 못 찾으면 둘 다 null */
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  /** 직책 목록에 있는 것이면 그 id, 없으면 null — 담을 때 새로 올린다 */
  positionDefinitionId: string | null
  positionTitle: string
  positionType: string
  isMonarchical: boolean
  /** 직책 이름보다 자세한 직함(예: '주러시아 대사') */
  specificTitle: string | null
  regnalName: string | null
  start: TenureFormAssistDateDto
  end: TenureFormAssistDateDto
  appointmentMethod: string | null
  endReason: string | null
  note: string | null
  /** 같은 무렵에 이미 적힌 자리 — 같은 것인지 사람이 봐야 한다 */
  similarTitle: string | null
}

export interface PersonTenuresAssistResponseDto {
  personId: string
  suggestions: PersonTenureSuggestionDto[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
