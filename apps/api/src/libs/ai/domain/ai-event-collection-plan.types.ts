export type EventCollectionPlanMode = 'phases' | 'children' | 'both'

export interface EventCollectionPlanRequestDto {
  eventId: string
  mode?: EventCollectionPlanMode
  preferredModel?: string
  /** 이번에 이미 보여 준 제안 제목 — '더 찾기'에서 같은 것이 다시 나오지 않게 */
  excludeTitles?: string[]
}

/** 개요를 쓸 때 참고한 웹 자료 */
export interface CollectionPlanSourceDto {
  title: string
  uri: string
}

export interface SuggestedEventPhaseDto {
  title: string
  startEra: 'BC' | 'AD'
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: 'BC' | 'AD'
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  description: string | null
}

export interface SuggestedChildEventDto {
  title: string
  eventType: string | null
  startEra: 'BC' | 'AD'
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: 'BC' | 'AD'
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  summary: string | null
  /** 교전·발생 장소명 및 WGS84 위경도 좌표 (작전 지도 즉시 핀 생성용) */
  location: string | null
  locationLatitude: number | null
  locationLongitude: number | null
  /** 승리한 상위 진영 ID·이름 또는 무승부('DRAW') */
  winnerSideId: string | null
  winnerSideName: string | null
  battleOutcomeKind: 'SIDE_VICTORY' | 'DRAW' | null
  /** 연결할 기존 국면 ID(기존 국면이 있을 때 날짜로 매칭) 또는 제안 국면 순번(0부터) */
  matchedPhaseId: string | null
  suggestedPhaseIndex: number | null
}

export interface EventCollectionPlanResponseDto {
  suggestedPhases: SuggestedEventPhaseDto[]
  suggestedChildEvents: SuggestedChildEventDto[]
  /** 비어 있으면 검색으로 확인한 자료가 없다는 뜻 */
  sources: CollectionPlanSourceDto[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
