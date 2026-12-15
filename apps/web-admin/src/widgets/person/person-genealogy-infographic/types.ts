import type { FamilyTreePerson } from '@/shared/api/persons-family-tree'
import type { PersonNameFields } from '@/shared/lib/person-display-name'

/**
 * 인포그래픽 내부 카드 데이터 모델.
 * REST(`getPersonDetailById`)에서 오면 birthDate/deathDate가 채워지고,
 * BFS(`getPersonFamilyTree`) → ftPersonToNodePerson 변환을 거치면 birthYear/deathYear가 채워진다.
 * 두 경로의 카드를 동일 컴포넌트로 그릴 수 있도록 두 셋 모두 optional로 둔다.
 */
export type NodePerson = PersonNameFields & {
  id?: string
  gender?: string | null
  profileImageUrl?: string | null
  profileImages?: { url?: string | null }[] | null
  dynasty?: { id?: string; name?: string | null } | null
  birthDate?: string | Date | null
  deathDate?: string | Date | null
  /** BFS 응답에서만 채워지는 연도 폴백 — birthDate/deathDate가 없을 때 lifeSpan 계산용 */
  birthYear?: number | null
  deathYear?: number | null
  /** BC/AD — birthYear/deathYear는 크기값(양수)이라 era 없이는 BC가 AD로 둔갑한다.
   *  REST(PersonDetailData) 소스는 birthEra가 느슨한 string이라 넓게 받는다. */
  birthEra?: string | null
  deathEra?: string | null
  /** 출생·사망연도 추정(circa, '~년경') 여부 */
  isBirthDateApproximate?: boolean | null
  isDeathDateApproximate?: boolean | null
  /** 사망 구분 (ASSASSINATION·EXECUTION·BATTLE 등) */
  deathType?: string | null
  /** 출생 서열 (1-base, 형제·자녀 정렬 1차 키) */
  birthOrder?: number | null
  /** 동일 성별 내 출생 서열 (1-base: 예 3 + MALE = 3남) */
  genderBirthOrder?: number | null
  /** 생존 여부 — 몰년 미상 역사 인물(false)과 현대 생존 인물(true) 구분 */
  isAlive?: boolean | null
  /** 활동시기(floruit) — 생몰 전면 미상 인물의 활동 연대 폴백 */
  floruitStartYear?: number | null
  floruitEndYear?: number | null
  floruitEra?: string | null
  originalName?: string | null
  birthPlace?: PlaceLabelSource
  deathPlace?: PlaceLabelSource
  illegitimate?: boolean | null
  parentMarriageId?: string | null
  /**
   * 부모 FK 스칼라 — 형제 친/이복/이부 판별(classifySiblingKinship) 입력.
   * BFS(ftPersonToNodePerson)와 REST 상세 siblings 투영 양쪽에서 채워진다.
   */
  fatherId?: string | null
  motherId?: string | null
  adoptiveFatherId?: string | null
  adoptiveMotherId?: string | null
  /** ego 대비 입양(양자·양녀) 여부 */
  isAdopted?: boolean | null
  /**
   * BFS spouse 엣지 provenance — true면 PersonSpouse 미등록(자녀의 다른 친부모로 추론된
   * 배우자). 확정 배우자와 구분해 '배우자(추정)'로 표시(오정보 방지).
   */
  inferred?: boolean | null
  marriageRank?: string | null
  marriageEndReason?: string | null
  rankHolderId?: string | null
  marriageStartYear?: number | null
  marriageEndYear?: number | null
  marriageNote?: string | null
  country?: {
    id?: string
    name?: string | null
    flagEmoji?: string | null
    isoCode?: string | null
    thumbnailUrl?: string | null
  } | null
  /** BFS 응답에서만 — 군주 카드 즉위국·재위 번호 */
  sovereignCountry?: FamilyTreePerson['sovereignCountry']
}

export type ChildPerson = NodePerson & {
  spouse?: NodePerson | null
  /** 주 배우자 외 추가 배우자 수 (자녀 다중 혼인 인디케이터) */
  extraSpouseCount?: number
  /** 자녀의 전체 배우자 목록 (주 배우자 포함, 다중 배우자 조회 모달용) */
  allSpouses?: NodePerson[]
}

export type AvatarRole =
  | 'grandparent'
  | 'grandparentAlt'
  | 'parent'
  | 'parentAlt'
  | 'ego'
  | 'spouse'
  | 'child'
  | 'descendant'
  | 'sibling'
  | 'ancestor'

/** 국기 표시용 source — emoji > thumbnailUrl > flagcdn(isoCode) 우선순위 */
export type FlagSource =
  | {
      flagEmoji?: string | null
      isoCode?: string | null
      thumbnailUrl?: string | null
    }
  | null
  | undefined

export type PersonMetaSource = {
  id?: string
  gender?: string | null
  fatherId?: string | null
  motherId?: string | null
  adoptiveFatherId?: string | null
  adoptiveMotherId?: string | null
  originalName?: string | null
  birthPlace?: PlaceLabelSource
  deathPlace?: PlaceLabelSource
  deathType?: string | null
  sovereignCountry?: FamilyTreePerson['sovereignCountry']
  birthOrder?: number | null
  genderBirthOrder?: number | null
  /** 배우자 카드 전용 — 혼인 서열·해소 사유·혼인 기간·비고 */
  marriageRank?: string | null
  marriageEndReason?: string | null
  rankHolderId?: string | null
  marriageStartYear?: number | null
  marriageEndYear?: number | null
  marriageNote?: string | null
  /** 형제·자녀 카드 전용(withParentNames / withSiblingKinshipMeta 주입) — 부모 이름·판별불가 고지 */
  fatherName?: string | null
  motherName?: string | null
  adoptiveFatherName?: string | null
  adoptiveMotherName?: string | null
  kinshipNote?: string | null
}

export type PersonTooltipLine = { label: string; value: string }

/**
 * 출생·사망지 — 인물 상세 API는 장소 객체({ name, … })로, 가계도 API는 문자열로 준다.
 * 툴팁은 placeLabelOf로 글자만 꺼내 쓴다(객체를 그대로 그리면 React가 멈춘다).
 */
export type PlaceLabelSource = string | { name: string } | null | undefined
