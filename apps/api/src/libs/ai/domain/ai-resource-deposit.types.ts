/**
 * 자원 매장지(탄전·유전·가스전·광산) 등록 AI 도우미 DTO.
 * ai.types.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */

export type ResourceDepositAssistType =
  | 'COALFIELD'
  | 'OILFIELD'
  | 'GASFIELD'
  | 'MINE'
  | 'OTHER'

export type ResourceDepositAssistStatus = 'DEVELOPING' | 'ACTIVE' | 'CLOSED'

export interface ResourceDepositFormAssistRequestDto {
  /** 매장지 이름이나 참고 원문 */
  promptOrText: string
  /** 매장지가 속한 현대 국가 (당대 국가·상위 매장지 후보를 이 국가 기준으로 맞춘다) */
  countryId: string
  /** 폼에 이미 적힌 이름 */
  currentName?: string
  /** 폼에 이미 고른 유형 (힌트) */
  currentType?: ResourceDepositAssistType
  /** 수정 중인 매장지 ID — 상위 후보에서 자기 자신을 뺀다 */
  editingId?: string
  preferredModel?: string
}

export interface ResourceDepositAssistResource {
  name: string
  isPrimary: boolean
  /** 자원 사전에 이미 있는 항목이면 그 ID */
  resourceId: string | null
}

export interface ResourceDepositFormAssistResponseDto {
  type: ResourceDepositAssistType
  name: string
  localName: string | null
  region: string | null
  latitude: number | null
  longitude: number | null
  isOffshore: boolean
  areaSqKm: number | null
  status: ResourceDepositAssistStatus | null
  discoveredYear: number | null
  productionStartYear: number | null
  productionEndYear: number | null
  reserves: string | null
  production: string | null
  operatorName: string | null
  description: string | null
  resources: ResourceDepositAssistResource[]
  /** 이 국가에 연결된 역사 국가 중 맞춘 것 (못 맞추면 null) */
  historicalCountryId: string | null
  historicalCountryName: string | null
  /** 같은 국가에 이미 등록된 매장지 중 상위로 맞춘 것 */
  parentId: string | null
  parentName: string | null
  /** AI가 말한 당대 국가·상위 매장지 이름 중 못 맞춘 것 — 화면에 알려 준다 */
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}
