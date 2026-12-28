/**
 * 사건 상세 참여 탭 'AI로 진영 정리' DTO.
 *
 * 사건의 지금 기록과 **이미 이어진** 참여국·인물·조직·정당(ID째)을 AI에 주고,
 * 진영 구성(이름·결과·소개)과 아직 진영이 없는 참여자의 진영 배정만 돌려받는다.
 * 이미 정한 진영 이름·결과·배정은 덮어쓰지 않는다(기본 이름 '진영 N'만 새 이름을 제안).
 * ai.types.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */

export type EventSidesAssistOutcome =
  | 'VICTORY'
  | 'DEFEAT'
  | 'DRAW'
  | 'WITHDRAWAL'
  | 'INCONCLUSIVE'

export type EventSidesAssistActorKind =
  | 'COUNTRY'
  | 'PERSON'
  | 'ORGANIZATION'
  | 'POLITICAL_PARTY'

export interface EventSidesAssistRequestDto {
  eventId: string
  preferredModel?: string
}

/** 제안 진영 하나 — 기존 진영에 빈 칸 채우기, 또는 새 진영 */
export interface EventSidesAssistSideDto {
  /** 응답 안에서 배정이 가리키는 키('S1' = 기존, 'N1' = 새 진영) */
  sideKey: string
  /** 기존 진영이면 그 id, 새 진영이면 null */
  existingSideId: string | null
  /** 기존 진영의 지금 이름(새 진영이면 null) */
  currentName: string | null
  /** 새 진영 이름, 또는 기존 진영이 기본 이름('진영 N')일 때 제안하는 이름. 없으면 null */
  name: string | null
  /** 지금 비어 있을 때만 */
  outcome: EventSidesAssistOutcome | null
  outcomeNote: string | null
  description: string | null
}

export interface EventSidesAssistPointDto {
  era: 'BC' | 'AD'
  year: number
  month: number | null
  day: number | null
  precision: 'year' | 'month' | 'day'
}

/** 아직 진영이 없는 참여자의 배정, 또는 국가의 후발 가담·중도 이탈 시점 보강 */
export interface EventSidesAssistAssignmentDto {
  kind: EventSidesAssistActorKind
  /**
   * 국가 = 참여국 줄 키('m:국가id' 또는 'h:역사국가id'), 인물 = personId,
   * 조직·정당 = 사건-조직(정당) 관계 id
   */
  targetId: string
  name: string
  sideKey: string
  /** 이미 해당 진영에 배정되어 있고 가담·이탈 시점만 새로 제안하는 경우 true */
  sideAlreadyAssigned?: boolean
  join?: EventSidesAssistPointDto | null
  joinReason?: string | null
  withdraw?: EventSidesAssistPointDto | null
  withdrawReason?: string | null
}

export interface EventSidesAssistResponseDto {
  eventId: string
  sides: EventSidesAssistSideDto[]
  assignments: EventSidesAssistAssignmentDto[]
  /** 제안이 하나도 없을 때 true */
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
