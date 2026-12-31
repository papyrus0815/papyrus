/**
 * 인물 상세 '가족 관계' AI 찾기 — POST /ai/assist/person-family.
 * AI가 부모·양부모·배우자·자녀·형제자매를 찾고, 서버가 DB 인물과 맞춰 상태를 붙인다. 연결은 화면이 기존
 * 가족 연결 API(POST /persons/:id/family/links)로 한다 — 여기서는 아무것도 쓰지 않는다.
 */
export interface PersonFamilyAssistRequestDto {
  personId: string
  preferredModel?: string
}

export type PersonFamilyRole =
  | 'father'
  | 'mother'
  | 'adoptiveFather'
  | 'adoptiveMother'
  | 'spouse'
  | 'child'
  | 'sibling'

/**
 * LINKED — 이미 그 관계로 이어져 있다
 * MATCHED — DB 인물 하나와 맞았고 이을 수 있다
 * AMBIGUOUS — 같은 이름이 여럿 — 화면에서 고른다
 * CONFLICT — 그 자리에 다른 인물이 이미 있다(아버지가 다르다, 자녀의 아버지가 다른 사람이다 등)
 * UNREGISTERED — DB에 없는 인물
 */
export type PersonFamilyCandidateStatus =
  | 'LINKED'
  | 'MATCHED'
  | 'AMBIGUOUS'
  | 'CONFLICT'
  | 'UNREGISTERED'

export interface PersonFamilyMatchDto {
  personId: string
  name: string
  /** '1418–1450' 같은 생몰 표시, 모르면 null */
  lifeLabel: string | null
  gender: string | null
}

export interface PersonFamilyCandidateDto {
  role: PersonFamilyRole
  /** AI가 준 이름 */
  name: string
  /** name에 들어 있는 성 — 새로 올릴 때 이름과 나눠 적는다 */
  surname: string | null
  originalName: string | null
  /** AI가 준 생몰 표시 — 미등록 인물을 알아보는 데 쓴다 */
  lifeLabel: string | null
  /** AI가 준 생몰년(기원전은 음수)과 성별 — 미등록 인물을 새로 올릴 때 쓴다 */
  birthYear: number | null
  deathYear: number | null
  gender: 'MALE' | 'FEMALE' | null
  /** 배우자 — 혼인한 해(기원전은 음수), 모르면 null */
  marriageYear: number | null
  /** 근거 한두 문장(연도 포함) */
  evidence: string | null
  status: PersonFamilyCandidateStatus
  /** DB에서 맞춘 인물(최대 3) — MATCHED·LINKED·CONFLICT는 1명, AMBIGUOUS는 2~3명 */
  matches: PersonFamilyMatchDto[]
  /** CONFLICT일 때 지금 그 자리에 있는 인물 */
  current: PersonFamilyMatchDto | null
  /** 배우자 — PRIMARY·SECONDARY·CONCUBINE 등(가족 연결 API와 같은 값), 모르면 null */
  marriageRank: string | null
  /** 형제자매 — FULL·PATERNAL_HALF·MATERNAL_HALF·ADOPTIVE */
  siblingLineage: 'FULL' | 'PATERNAL_HALF' | 'MATERNAL_HALF' | 'ADOPTIVE' | null
  /** 자녀 — 양자녀(입양·출계로 들인 자녀)인가 */
  isAdoptive: boolean
}

export interface PersonFamilyAssistResponseDto {
  candidates: PersonFamilyCandidateDto[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
