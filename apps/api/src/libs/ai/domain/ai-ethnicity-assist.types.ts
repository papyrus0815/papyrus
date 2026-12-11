/**
 * 민족 페이지 AI — 등록 폼 채우기 · 관련 국가 찾기.
 * POST /ai/assist/ethnicity-form, POST /ai/assist/ethnicity-countries
 * 여기서는 아무것도 쓰지 않는다 — 저장·연결은 화면이 기존 민족 API로 한다.
 */

export interface EthnicityFormAssistRequestDto {
  /** 민족 이름이나 설명 글 */
  promptOrText: string
  /** 폼에 이미 적힌 이름 */
  currentName?: string
  /** 수정 중인 민족 — 상위 민족 후보에서 자기 자신과 하위를 뺀다 */
  editingEthnicityId?: string
  preferredModel?: string
}

export interface EthnicityFormAssistResponseDto {
  /** 가장 널리 쓰이는 한국어 이름 (예: 동게르만족) */
  name: string | null
  /** 자칭·원어 또는 영어 이름 (예: East Germanic peoples) */
  nameLocal: string | null
  /** 2~3문장 설명 */
  description: string | null
  /** AI가 본 상위 민족 이름 — 등록된 민족과 맞지 않아도 보여 준다 */
  parentName: string | null
  /** 상위 민족이 등록된 민족과 맞았을 때 */
  matchedParent: { id: string; name: string } | null
  /** 같은 이름의 민족이 이미 있으면 */
  duplicateOf: { id: string; name: string } | null
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export interface EthnicityCountriesAssistRequestDto {
  ethnicityId: string
  preferredModel?: string
}

export type EthnicityCountryKind = 'historical' | 'modern'

/** FOUNDER — 이 민족이 세운 나라, MAJOR — 주요 구성 민족이었던 나라 */
export type EthnicityCountryRole = 'FOUNDER' | 'MAJOR'

/**
 * LINKED — 이미 이 민족과 이어져 있다
 * MATCHED — DB 나라 하나와 맞았고 이을 수 있다
 * AMBIGUOUS — 같은 이름이 여럿 — 화면에서 고른다
 * UNREGISTERED — DB에 없는 나라
 */
export type EthnicityCountryStatus = 'LINKED' | 'MATCHED' | 'AMBIGUOUS' | 'UNREGISTERED'

export interface EthnicityCountryMatchDto {
  id: string
  name: string
  periodLabel: string | null
}

export interface EthnicityCountryCandidateDto {
  kind: EthnicityCountryKind
  name: string
  /** AI가 준 존속기간 */
  periodLabel: string | null
  role: EthnicityCountryRole
  evidence: string | null
  status: EthnicityCountryStatus
  matches: EthnicityCountryMatchDto[]
}

export interface EthnicityCountriesAssistResponseDto {
  candidates: EthnicityCountryCandidateDto[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

// ── 기원·거주지·이동 초안 ──

export interface EthnicityPresencesAssistRequestDto {
  ethnicityId: string
  preferredModel?: string
}

export type EthnicityPresenceDraftKind = 'ORIGIN' | 'HOMELAND' | 'MIGRATION' | 'SETTLEMENT'

export interface EthnicityPresenceDraftDto {
  kind: EthnicityPresenceDraftKind
  /** 음수 = 기원전 */
  startYear: number | null
  endYear: number | null
  regionLabel: string
  latitude: number | null
  longitude: number | null
  radiusKm: number | null
  /** [[lat, lng], ...] — 이동 경로 */
  path: Array<[number, number]> | null
  note: string | null
  /** 같은 종류·같은 지역 이름의 기록이 이미 있다 */
  alreadyRecorded: boolean
}

export interface EthnicityPresencesAssistResponseDto {
  /** 언어 계통 (예: 인도유럽어족 › 게르만어파 › 동게르만어군) */
  languageFamily: string | null
  /** 이후 — 동화·소멸·후손 민족 */
  legacyNote: string | null
  presences: EthnicityPresenceDraftDto[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
