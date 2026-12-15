/**
 * 기구·협의체·조직 등록 AI 도우미 DTO.
 * ai.types.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */

/** 빠른 등록 모달이 받는 유형 — 정당·행정부처·기업은 전용 도메인에서 등록한다 */
export type OrganizationAssistType =
  | 'MULTILATERAL_FORUM'
  | 'INTERGOVERNMENTAL_ORG'
  | 'MILITARY_ALLIANCE'
  | 'NGO'
  | 'TRADE_UNION'
  | 'BUSINESS_ASSOCIATION'
  | 'EDUCATION'
  | 'RELIGIOUS_ORG'
  | 'PARTY_ORGAN'
  | 'MASS_ORGANIZATION'
  | 'PARAMILITARY'
  | 'MEDIA'
  | 'POLITICAL_ALLIANCE'
  | 'OTHER'

/** 이 모달이 아닌 전용 화면에서 등록해야 하는 성격 */
export type OrganizationAssistElsewhere =
  | 'POLITICAL_PARTY'
  | 'GOVERNMENT_AGENCY'
  | 'COMPANY'
  | 'MILITARY_UNIT'

export type OrganizationAssistScope =
  | 'INTERNATIONAL'
  | 'SUPRANATIONAL'
  | 'REGIONAL'
  | 'NATIONAL'
  | 'SUBNATIONAL'
  | 'LOCAL'

export type OrganizationAssistCountryRole =
  | 'FOUNDER'
  | 'MEMBER'
  | 'OBSERVER'
  | 'DIALOGUE_PARTNER'
  | 'SECRETARIAT_HOST'

export interface OrganizationFormAssistRequestDto {
  /** 기구 이름이나 참고 원문 */
  promptOrText: string
  /** 폼에 이미 적힌 이름 */
  currentName?: string
  /** 폼에 이미 고른 유형 (힌트) */
  currentType?: OrganizationAssistType
  /** 부르는 쪽이 정한 소재 국가 (사건·국가 화면) — 당대 국가를 고를 때 참고 */
  contextCountryId?: string
  contextHistoricalCountryId?: string
  preferredModel?: string
}

export interface OrganizationAssistCountryRef {
  id: string
  name: string
}

export interface OrganizationAssistCountryMembership {
  /** 현대 국가로 맞췄으면 그 ID */
  countryId: string | null
  /** 역사 국가로 맞췄으면 그 ID */
  historicalCountryId: string | null
  name: string
  role: OrganizationAssistCountryRole
}

export interface OrganizationAssistMember {
  personId: string
  name: string
  roleTitle: string
}

export interface OrganizationFormAssistResponseDto {
  type: OrganizationAssistType
  /** 정당·행정부처·기업이면 그 성격 — 화면이 전용 도메인을 안내한다 */
  belongsElsewhere: OrganizationAssistElsewhere | null
  name: string
  shortName: string | null
  localName: string | null
  scope: OrganizationAssistScope | null
  /** 설립·출범 연도 (기원전은 음수). 폼은 1000~9999만 받는다 */
  foundedYear: number | null
  /** 해산 연도 — 폼에 칸이 없어 해설에만 반영된다 */
  dissolvedYear: number | null
  description: string | null
  /** 국내형일 때 소재 국가 (DB에서 맞춘 것만) */
  seatHistoricalCountry: OrganizationAssistCountryRef | null
  seatCountry: OrganizationAssistCountryRef | null
  /** 국제형일 때 회원국·참여국 (DB에서 맞춘 것만) */
  countryMemberships: OrganizationAssistCountryMembership[]
  /** 대표 인물 (DB에 같은 이름이 하나뿐인 것만) */
  members: OrganizationAssistMember[]
  /** 이미 등록된 같은 이름의 기구 */
  duplicateOf: OrganizationAssistCountryRef | null
  /** AI가 든 이름 중 못 맞춘 것 — 화면에 알려 준다 */
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}
