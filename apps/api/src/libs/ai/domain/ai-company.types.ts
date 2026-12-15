/**
 * 기업 등록·수정 AI 도우미 DTO.
 * ai.types.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게 한다.
 */

export type CompanyAssistStatus =
  | 'ACTIVE'
  | 'DISSOLVED'
  | 'MERGED'
  | 'SUSPENDED'
  | 'OTHER'

/** 기업 화면이 아닌 전용 도메인에서 등록해야 하는 대상 */
export type CompanyAssistElsewhere =
  | 'POLITICAL_PARTY'
  | 'GOVERNMENT_AGENCY'
  | 'MILITARY_UNIT'
  | 'INTERNATIONAL_ORG'
  | 'NGO'

export interface CompanyFormAssistRequestDto {
  /** 기업명·티커·참고 원문 */
  promptOrText: string
  /** 폼에 이미 적힌 기업명 */
  currentName?: string
  /** 수정 모드일 때 자기 자신을 중복 경고에서 빼기 위한 ID */
  editingCompanyId?: string
  /** 국가 상세 등에서 열었을 때 기본 현대 국가 ID */
  contextCountryId?: string
  /** 역사 국가 상세 등에서 열었을 때 기본 역사 국가 ID */
  contextHistoricalCountryId?: string
  preferredModel?: string
}

export interface CompanyAssistEntityRef {
  id: string
  name: string
}

export interface CompanyAssistAffiliation {
  /** 현대 국가로 맞췄을 때만 값 (역사 국가와 동시에 채우지 않음 — 소속 국가 한 칸 규약) */
  countryId: string | null
  /** 역사 국가로 맞췄을 때만 값 */
  historicalCountryId: string | null
  name: string
}

export interface CompanyFormAssistResponseDto {
  /** 정당·국가기관·군부대·국제기구·비영리 결사체면 전용 도메인 안내용 성격 */
  belongsElsewhere: CompanyAssistElsewhere | null
  name: string
  shortName: string | null
  localName: string | null
  status: CompanyAssistStatus
  /** 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' (1000~9999년만, 모르면 null) */
  foundedAt: string | null
  /** 원본 설립 연도 정수(기원전 음수·1000년 미만 안내용) */
  foundedYearRaw: number | null
  /** 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' (1000~9999년만, 영업 중이거나 모르면 null) */
  dissolvedAt: string | null
  /** 원본 해산 연도 정수 */
  dissolvedYearRaw: number | null
  websiteUrl: string | null
  /** 설립 당시 소속 국가 (DB 정본 매칭, 한 칸 규약) */
  affiliation: CompanyAssistAffiliation | null
  /** 창립자 (DB 정본 인물 단일 매칭) */
  founder: CompanyAssistEntityRef | null
  /** AI가 든 창립자 중 DB에 없거나 동명이인으로 자동 연결하지 못한 이름 */
  unmatchedFounderName: string | null
  /** 본사 도시 (DB 정본 도시 단일 매칭) */
  headquartersCity: CompanyAssistEntityRef | null
  /** AI가 든 본사 도시 중 DB에 없거나 동명 도시로 자동 연결하지 못한 이름 */
  unmatchedCityName: string | null
  /** 기업 소개 평문 (신규 등록 소개 칸용) */
  description: string | null
  /** 이미 등록된 같은 기업 (수정 대상 자신은 제외) */
  duplicateOf: CompanyAssistEntityRef | null
  /** 미매칭·부분 매칭 안내 문구 */
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}
