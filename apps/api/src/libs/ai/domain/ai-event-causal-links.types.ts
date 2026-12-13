/**
 * 사건 상세 인과 도미노 'AI로 찾기' DTO — 이 사건의 원인 쪽(전신·배경·도화선)과 결과 쪽(후속·대응) 사건 제안.
 *
 * 등록된 사건은 짧은 키(E1·E2…)로 AI에 넘겨 키로 답하게 한다(이름 맞추기 없이 id째). 목록 밖 사건은
 * 서버가 제목으로 한 번 더 맞춰 보고, 그래도 없으면 '미등록'으로 돌려준다 — 화면이 등록 창을 연다.
 * 저장은 하지 않는다. 고른 제안만 기존 관련 사건 API로 잇는다.
 */

/** 어느 쪽을 찾을지 — BOTH는 두 칸을 한 번에 */
export type EventCausalLinksSide = 'BEFORE' | 'AFTER' | 'BOTH'

/** 방향이 있는 관계 유형만 — 동시·기타는 인과가 아니라 제안하지 않는다 */
export type EventCausalRelationType = 'LED_TO' | 'INFLUENCED' | 'RESPONSE_TO'

export interface EventCausalLinksRequestDto {
  eventId: string
  side: EventCausalLinksSide
  preferredModel?: string
}

export interface EventCausalMatchDto {
  id: string
  title: string
  /** '1914' · '1914 ~ 1918' · '기원전 218' */
  dateLabel: string | null
}

export interface EventCausalSuggestionDto {
  /** 응답 안에서만 쓰는 키 */
  key: string
  /** 원인 쪽(BEFORE) · 결과 쪽(AFTER) */
  side: 'BEFORE' | 'AFTER'
  relationType: EventCausalRelationType
  /** 지금 사건 기준 방향 — BEFORE면 incoming, AFTER면 outgoing (관련 사건 API의 direction 그대로) */
  direction: 'incoming' | 'outgoing'
  /** AI가 부른 사건 이름 — 등록된 사건이면 그 제목 */
  title: string
  /** 미등록 사건의 시작 연도(부호 연도, 기원전 음수). AI가 모르면 null */
  year: number | null
  /** 왜 이어지는지 한 문장 */
  reason: string
  /** 등록된 사건과 맞췄으면 그 사건, 아니면 null(미등록) */
  match: EventCausalMatchDto | null
  /** 미등록일 때 표기만 비슷한 등록 사건 — 같은 사건인지 사용자가 고른다 */
  possibleMatches: EventCausalMatchDto[]
  /** 날짜가 칸과 반대 — 원인 쪽인데 이 사건보다 늦게 시작 등. 화면이 경고만 한다 */
  dateConflict: boolean
}

export interface EventCausalLinksResponseDto {
  eventId: string
  side: EventCausalLinksSide
  suggestions: EventCausalSuggestionDto[]
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
