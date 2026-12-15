import { getApiConnection } from './client'

export interface FamilyTreePerson {
  id: string
  /**
   * 현재 계정이 이 노드 상세를 열 수 있는지 (서버 계산 — findByIdWithRelations 스코프와 동일).
   * false면 클릭 비활성(dim) 처리 — 노드는 보이나 열면 404 나는 불일치 방지.
   * 비인증 요청 시 서버가 전 노드 true로 내려줌.
   */
  isOwned: boolean
  name: string
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: string | null
  gender?: string | null
  regnalName?: string | null
  profileImageUrl?: string | null
  /** BC/AD — birthYear는 크기값(양수)이라 era 없이는 BC가 AD로 둔갑한다 */
  birthEra?: 'BC' | 'AD' | null
  deathEra?: 'BC' | 'AD' | null
  birthYear?: number | null
  deathYear?: number | null
  /** 출생연도 추정(circa, '~년경') 여부 */
  isBirthDateApproximate?: boolean
  /** 사망연도 추정(circa, '~년경') 여부 */
  isDeathDateApproximate?: boolean
  /** 사망 구분 (NATURAL·ILLNESS·ASSASSINATION·EXECUTION·BATTLE·ACCIDENT·SUICIDE 등) */
  deathType?: string | null
  /** 출생 서열 (1-base, 형제·자녀 정렬 1차 키) */
  birthOrder?: number | null
  /** 성별 내 출생 서열 (1-base, 예: 3남 = 3) */
  genderBirthOrder?: number | null
  /** 생존 여부 — 몰년 미상 역사 인물(false)과 현대 생존 인물(true) 구분 */
  isAlive?: boolean | null
  /** 활동시기(floruit) — 생몰 전면 미상 인물의 활동 연대 폴백 */
  floruitStartYear?: number | null
  floruitEndYear?: number | null
  floruitEra?: 'BC' | 'AD' | null
  dynasty?: { id: string; name: string } | null
  /** 사생아·서출 — UI 별표(*) 마커 */
  illegitimate?: boolean
  /** 어떤 결혼에서 태어난 자녀인지 — 다중 배우자 분기용 PersonSpouse FK */
  parentMarriageId?: string | null
  /**
   * 부모 FK 스칼라 — 형제 친/이복/이부 판별용 (FamilyTreeNodeDto와 대칭 유지).
   * 엣지는 양끝이 그래프에 있을 때만 방출되므로 '부모 미상(NULL)'과
   * '그래프 밖(미페치)'은 이 값으로만 구분할 수 있다.
   */
  fatherId?: string | null
  motherId?: string | null
  adoptiveFatherId?: string | null
  adoptiveMotherId?: string | null
  // 카드 hover/확장용 메타
  originalName?: string | null
  birthPlace?: string | null
  deathPlace?: string | null
  /** 가장 이른 재임 — 군주 카드 즉위국·재위 번호 + 국기 */
  sovereignCountry?: {
    id: string | null
    name: string | null
    /** 대수 — 통산 제N대 */
    ordinal: number | null
    /** 재위 시작 부호 연도 (BC는 음수) */
    reignStartYear?: number | null
    /** 재위 종료 부호 연도 (BC는 음수) */
    reignEndYear?: number | null
    flagEmoji?: string | null
    isoCode?: string | null
    thumbnailUrl?: string | null
  } | null
  /** 일반 인물 카드 국기 — Person.countryId (legacy 주 국적) */
  country?: {
    id: string
    name: string
    flagEmoji?: string | null
    isoCode?: string | null
    thumbnailUrl?: string | null
    /** 국가 기본 이름 표시 순서 — 개인 nameDisplayOrder 오버라이드 없을 때 사용 */
    defaultNameDisplayOrder?: string | null
  } | null
  /** UI 편의 — 우선순위(sovereignCountry > country) 적용 결과 */
  flag?: {
    countryId: string
    countryName: string
    flagEmoji?: string | null
    isoCode?: string | null
    thumbnailUrl?: string | null
  } | null
}

export interface FamilyTreeEdge {
  source: string
  target: string
  type: 'parent-child' | 'spouse'
  /** parent-child 엣지: 생물학적 혈통(biological) vs 입양·출계(adoptive) */
  lineage?: 'biological' | 'adoptive'
  /** spouse 엣지에만: 결혼 시작/종료 연도(부호 연도 — BC는 음수) + 메모 */
  marriageStartYear?: number | null
  marriageEndYear?: number | null
  /** spouse 엣지에만: 혼인 종료/해소 사유 (DEATH·DIVORCE·DEPOSED 등) */
  marriageEndReason?: string | null
  /** spouse 엣지에만: 혼인 서열/형태 (MarriageRank 토큰 — PRIMARY·CONCUBINE 등) */
  marriageRank?: string | null
  /** spouse 엣지에만: 비대칭 서열 귀속 배우자 ID */
  rankHolderId?: string | null
  note?: string | null
  /** spouse 엣지에만: PersonSpouse 미등록 — 자녀의 다른 친부모로 추정된 배우자 */
  inferred?: boolean
}

export interface FamilyTreeTruncation {
  scope: string
  took: number
  limit: number
}

export interface FamilyTreeData {
  egoId: string
  nodes: FamilyTreePerson[]
  edges: FamilyTreeEdge[]
  /** BFS take 한계로 절단된 항목 — UI에 "외 N명" 표시용 */
  truncations?: FamilyTreeTruncation[]
}

export interface GetPersonFamilyTreeOptions {
  /**
   * 방계 친척(삼촌·이모·고모·조카·종조부·고종조부 등)을 BFS에 포함할지 여부.
   * 기본 true — 끄면 응답·DB 비용이 줄지만 조상 카드의 "형제 N" 칩이 사라진다.
   */
  includeCollaterals?: boolean
  /**
   * 'embed'면 인물 상세 임베드 가계도가 그리지 않는 6개 스코프(배우자의 다른 자녀·사촌·조카·처가 등)를 생략.
   */
  profile?: 'full' | 'embed'
}

export async function getPersonFamilyTree(
  personId: string,
  opts?: GetPersonFamilyTreeOptions,
): Promise<FamilyTreeData> {
  const conn = getApiConnection()
  const params = new URLSearchParams()
  if (opts?.includeCollaterals === false) params.set('includeCollaterals', 'false')
  if (opts?.profile === 'embed') params.set('profile', 'embed')
  const qs = params.toString() ? `?${params.toString()}` : ''
  const res = await fetch(`${conn.host}/persons/${personId}/family-tree${qs}`, {
    headers: conn.headers as Record<string, string>,
  })
  if (!res.ok) throw new Error(`Family tree fetch failed: ${res.status}`)
  return res.json()
}
