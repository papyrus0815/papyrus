import type { PersonNameFields } from '@/shared/lib/person-display-name'
import type { BiographySectionData } from './person-biography-sections'
import type { TenureAchievementItem } from './tenure-achievements'

/**
 * 인물 상세 5탭. 옛 주소도 parseTab이 받아 준다 —
 * `?tab=politics` → `career`('이력·활동'), `?tab=evaluation`·`?tab=connections` → `analysis`('분석').
 */
export type TabType = 'overview' | 'career' | 'genealogy' | 'events' | 'analysis'

/**
 * 재임(GovernmentTenure)·재위(SovereignReign) 공통 카드 레코드.
 * 개요 "재임·재위" 섹션이 두 종류를 동일 형태로 렌더하므로 공유 shape으로 정의.
 */
export interface TenureLikeRecord {
  id: string
  startDate?: string | null
  /** 시작일 정밀도 — 'year'면 연도만 앎(표시는 'YYYY년', 나이는 'N세경') */
  startDatePrecision?: string | null
  endDate?: string | null
  /** 종료일 정밀도 — 'year'/'month'/null(일 단위) */
  endDatePrecision?: string | null
  /** 즉위·대관식 사건(Event 정본) 링크 */
  accessionEventId?: string | null
  accessionEvent?: { id: string; title?: string | null; deletedAt?: string | null } | null
  notes?: string | null
  /** 대수 — 재위·재임 공통(국가·정체 기준 통산 제N대) */
  ordinal?: number | null
  subTermNumber?: number | null
  /** 왕조 내 서수 (예: 5 → "부르봉 왕조 5대") — 재위 전용 */
  dynastyOrdinal?: number | null
  regnalName?: string | null
  appointmentMethod?: string | null
  /** 즉위/취임 경위 상세 서사 — appointmentMethod의 상세 쌍 */
  appointmentDetail?: string | null
  endReason?: string | null
  endReasonDetail?: string | null
  title?: string | null
  titleEn?: string | null
  /** 사건 목록(연대표)에 직함 표시 여부 (기본 true, false면 비표시) */
  showPositionInfo?: boolean | null
  /** 보직 당시 계급·칭호 (예: 원수, 상급대장, 중장) */
  rankTitle?: string | null
  /** 재임 당시 소속 정당 */
  partyId?: string | null
  party?: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  } | null
  /** 소속 중앙부처 · 행정기관 */
  administrationDepartmentId?: string | null
  administrationDepartment?: {
    id: string
    name: string
    abbreviation?: string | null
    kind?: string | null
    countryId?: string | null
    historicalCountryId?: string | null
  } | null
  /** 소속 군사 사령부 · 부대 */
  militaryUnitId?: string | null
  militaryUnit?: {
    id: string
    name: string
    abbreviation?: string | null
    unitType?: string | null
    branch?: string | null
    countryId?: string | null
    historicalCountryId?: string | null
  } | null
  /** 직위 유형(GovernmentPositionType — HEAD_OF_STATE 등). 재임에만 존재, 재위는 없음. */
  positionType?: string | null
  /** 직책 정의 — positionType·isMonarchical은 기록 가족(관직/작위/군주) 판정에 쓴다 */
  positionDefinition?: {
    id?: string
    title?: string | null
    isGeneric?: boolean | null
    positionType?: string | null
    isMonarchical?: boolean | null
    organization?: { id?: string; name?: string | null } | null
  } | null
  country?: { id?: string; name?: string | null } | null
  historicalCountry?: { id?: string; name?: string | null } | null
  /** 소속 의회 원(Chamber) — 의원 재임(LEGISLATOR) 시 연결 */
  chamberId?: string | null
  chamber?: {
    id: string
    name: string
    localName?: string | null
    role?: string | null
  } | null
  electionCandidacy?: {
    id?: string
    election?: {
      id?: string
      name?: string | null
      pollDate?: string | null
      countryId?: string | null
      historicalCountryId?: string | null
    } | null
  } | null
  achievements?: TenureAchievementItem[] | null
  /** 각료로 소속된 행정부(같은 행정부 동료 표시용). 재임에만 존재. */
  cabinetId?: string | null
  cabinet?: { id: string; name?: string | null } | null
  /** 다대다 소속 행정부 목록 (연임·개각으로 복수 내각에 걸친 경우) */
  cabinets?: Array<{ id: string; name?: string | null }> | null
  cabinetMemberships?: Array<{
    cabinetId: string
    roleTitle?: string | null
    cabinet?: { id: string; name?: string | null } | null
  }> | null
  /** 이 재임·재위가 수반(대통령·총리·군주)으로 수장인 행정부 */
  headOfCabinet?: { id: string; name?: string | null } | null
  headedCabinets?: Array<{ id: string; name?: string | null }> | null
}

/**
 * 재임·재위 통합 카드의 표시용 항목.
 * 정렬·서수·연임 판정을 메모에서 미리 계산해 렌더 컴포넌트는 표시에만 집중한다.
 */
export interface CombinedTenureItem {
  kind: 'tenure' | 'reign'
  data: TenureLikeRecord
  /** 표시용 대수 — 재위·재임 공통 ordinal */
  ordinalNum: number | null
  /** 연임 여부 — subTermNumber≥2(본인 회차) 또는 같은 대 2건 이상 */
  isReappointment: boolean
}

/**
 * 부모/조부모 계보의 말단(leaf) 인물 노드.
 * (기존 PersonDetailData.father/mother 에 4중첩 복붙되던 leaf 노드를 그대로 추출 — 구조 동일)
 */
type PersonNodeLite = PersonNameFields & { id?: string; gender?: string | null; profileImageUrl?: string | null; profileImages?: { url?: string | null }[] | null; dynasty?: { id?: string; name?: string | null } | null; birthDate?: string | Date | null; deathDate?: string | Date | null }

/** 부모 노드: leaf 필드 + (조부모) father/mother/adoptiveFather/adoptiveMother(leaf). */
type PersonAncestorNode = PersonNodeLite & {
  father?: PersonNodeLite | null
  mother?: PersonNodeLite | null
  adoptiveFather?: PersonNodeLite | null
  adoptiveMother?: PersonNodeLite | null
}

/** 인물 상세 API 응답의 실질적 shape (persons-detail은 any 반환이므로 이 컴포넌트 내에서 타입 선언) */
export interface PersonDetailData {
  id: string
  name: string
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: string | null
  birthYear?: number | null
  birthMonth?: number | null
  birthDay?: number | null
  /** 출생일 정밀도 'year'|'month'|'day'. precision<day면 서버가 month/day를 null로 내려준다. */
  birthDatePrecision?: string | null
  birthEra?: string | null
  /** ISO 날짜 문자열 (가계도 노드 등에서 사용) */
  birthDate?: string | null
  deathYear?: number | null
  deathMonth?: number | null
  deathDay?: number | null
  deathDatePrecision?: string | null
  deathEra?: string | null
  /** ISO 날짜 문자열 (가계도 노드 등에서 사용) */
  deathDate?: string | null
  birthNote?: string | null
  deathType?: string | null
  deathCause?: string | null
  deathNote?: string | null
  gender?: string | null
  biography?: string | null
  biographySections?: BiographySectionData[] | null
  profileImageUrl?: string | null
  regnalName?: string | null
  originalName?: string | null
  surnameMeaning?: string | null
  nameMeaning?: string | null
  middleNameMeaning?: string | null
  nicknames?: Array<{
    id?: string
    nickname?: string | null
    type?: string | null
    priority?: number | null
    /** 이 별칭이 붙은 이유·유래 */
    reason?: string | null
  }> | null
  createdAt?: string | null
  /** 낙관적 동시성 토큰 — 마지막으로 본 상세 스냅샷의 갱신 시각(CC1 If-Unmodified-Since식). */
  updatedAt?: string | null
  isAlive?: boolean | null
  /** 활동시기(floruit) — 생몰 전면 미상 인물의 활동 연대(생몰 폴백). 크기값(양수)+floruitEra. */
  floruitStartYear?: number | null
  floruitEndYear?: number | null
  floruitStartEra?: string | null
  floruitEndEra?: string | null
  floruitEra?: string | null
  influence?: number | null
  isBirthDateUnknown?: boolean | null
  isDeathDateUnknown?: boolean | null
  /** 출생/사망일 추정(circa) — 표시에 '경' 접미 */
  isBirthDateApproximate?: boolean | null
  isDeathDateApproximate?: boolean | null
  /** 사생아·서출 — 가계도 별표(*)와 동일 시맨틱 */
  illegitimate?: boolean | null
  dynastyId?: string | null
  religionId?: string | null
  religion?: { id?: string; name?: string | null } | null
  denomination?: { id: string; name: string } | null
  countryId?: string | null
  countryAffiliations?: Array<{
    id?: string
    affiliationType?: string | null
    priority?: number | null
    startDate?: string | null
    startEra?: string | null
    startYear?: number | null
    startMonth?: number | null
    startDay?: number | null
    endDate?: string | null
    endEra?: string | null
    endYear?: number | null
    endMonth?: number | null
    endDay?: number | null
    note?: string | null
    countryId?: string | null
    historicalCountryId?: string | null
    country?: { id: string; name: string; isoCode?: string | null; flagEmoji?: string | null; thumbnailUrl?: string | null } | null
    historicalCountry?: {
      id: string
      name: string
      /** 역사 국가 국기·문장 이미지(업로드 경로) */
      thumbnailUrl?: string | null
    } | null
  }> | null
  foundedDynasties?: Array<{
    id?: string
    name?: string | null
  }> | null
  educations?: Array<{
    id?: string
    organization?: { id?: string; name?: string | null } | null
    educationType?: string | null
    classNumber?: number | null
    degree?: string | null
    major?: string | null
    department?: string | null
    startDate?: string | null
    startDatePrecision?: string | null
    endDate?: string | null
    endDatePrecision?: string | null
    status?: string | null
    notes?: string | null
  }> | null
  awards?: Array<{
    id?: string
    awardName?: string | null
    awardingBody?: string | null
    awardDate?: string | null
    awardDatePrecision?: string | null
    category?: string | null
    description?: string | null
  }> | null
  careers?: Array<{
    id?: string
    /** military / business / academic / religious / artist / athlete / media / legal / medical */
    kind: string
    /** 보직·직함·직급 등 카테고리별 라벨 */
    title?: string | null
    /** 군 계급 또는 직급 (Job 객체) */
    rank?: { id?: string; name?: string | null } | null
    organization?: { id?: string; name?: string | null } | null
    branch?: string | null
    department?: string | null
    termNumber?: number | null
    startDate?: string | null
    startDatePrecision?: string | null
    endDate?: string | null
    endDatePrecision?: string | null
    notes?: string | null
  }> | null
  country?: {
    id: string
    name: string
    flagEmoji?: string | null
    isoCode?: string | null
    thumbnailUrl?: string | null
    defaultNameDisplayOrder?: string | null
    /** 이 국가가 역사(과거) 국가인지 — id는 역사국가 PK이므로 라우팅은 modernCountryId 사용 */
    isHistorical?: boolean
    /** 배지 라우팅 대상 현대국가 id (역사국가면 연결 현대국가, 현대면 자기 자신). 연결 없으면 null. */
    modernCountryId?: string | null
  } | null
  historicalCountryId?: string | null
  historicalCountry?: { id: string; name: string | null } | null
  dynasty?: { id: string; name: string } | null
  /** 부모 FK 스칼라 — 형제 친/이복/이부 판별(classifySiblingKinship)의 anchor 입력 */
  fatherId?: string | null
  motherId?: string | null
  adoptiveFatherId?: string | null
  adoptiveMotherId?: string | null
  birthOrder?: number | null
  genderBirthOrder?: number | null
  father?: PersonAncestorNode | null
  mother?: PersonAncestorNode | null
  adoptiveFather?: PersonAncestorNode | null
  adoptiveMother?: PersonAncestorNode | null
  spouse?: PersonNameFields | null
  siblings?: Array<PersonNameFields & {
    id?: string; gender?: string | null; profileImageUrl?: string | null;
    profileImages?: { url?: string | null }[] | null;
    dynasty?: { id?: string; name?: string | null } | null;
    birthDate?: string | Date | null; deathDate?: string | Date | null;
    birthOrder?: number | null; genderBirthOrder?: number | null;
    /** 친/이복/이부 판별용 부모 FK + 사생아 마커 (REST 투영과 정합) */
    fatherId?: string | null; motherId?: string | null;
    adoptiveFatherId?: string | null; adoptiveMotherId?: string | null;
    illegitimate?: boolean | null;
  }> | null
  children?: Array<PersonNameFields & {
    id?: string; gender?: string | null; profileImageUrl?: string | null;
    profileImages?: { url?: string | null }[] | null;
    dynasty?: { id?: string; name?: string | null } | null;
    birthDate?: string | Date | null; deathDate?: string | Date | null;
    birthOrder?: number | null; genderBirthOrder?: number | null;
    fatherId?: string | null; motherId?: string | null;
    adoptiveFatherId?: string | null; adoptiveMotherId?: string | null;
    fatherName?: string | null; motherName?: string | null;
    adoptiveFatherName?: string | null; adoptiveMotherName?: string | null;
    father?: (PersonNameFields & { id?: string }) | null;
    mother?: (PersonNameFields & { id?: string }) | null;
    isAdopted?: boolean;
    illegitimate?: boolean | null;
  }> | null
  spouseRelations?: Array<{
    id?: string
    marriageStartDate?: string | null
    /** 혼인 기원(BC/AD)·구조화 연/월/일·정밀도 — DATETIME은 AD 1000+ 전용, 구조화 필드가 진실 */
    marriageStartEra?: string | null
    marriageStartYear?: number | null
    marriageStartMonth?: number | null
    marriageStartDay?: number | null
    marriageStartPrecision?: string | null
    marriageEndDate?: string | null
    marriageEndEra?: string | null
    marriageEndYear?: number | null
    marriageEndMonth?: number | null
    marriageEndDay?: number | null
    marriageEndPrecision?: string | null
    marriageEndReason?: string | null
    /** 혼인 서열/형태 (MarriageRank 토큰) */
    marriageRank?: string | null
    rankHolderId?: string | null
    note?: string | null
    spouse?: (PersonNameFields & {
      id?: string
      gender?: string | null
      profileImageUrl?: string | null
      profileImages?: { url?: string | null }[] | null
      dynasty?: { id?: string; name?: string | null } | null
      birthDate?: string | Date | null
      deathDate?: string | Date | null
    }) | null
  }> | null
  birthCity?: { id: string; name: string; latitude?: number | null; longitude?: number | null } | null
  deathCity?: { id: string; name: string; latitude?: number | null; longitude?: number | null } | null
  birthAdminDivision?: { id: string; name: string; centerLat?: number | null; centerLng?: number | null } | null
  deathAdminDivision?: { id: string; name: string; centerLat?: number | null; centerLng?: number | null } | null
  birthPlaceText?: string | null
  deathPlaceText?: string | null
  birthPlaceId?: string | null
  deathPlaceId?: string | null
  burialPlaceId?: string | null
  birthPlaceHistoricalLabel?: string | null
  deathPlaceHistoricalLabel?: string | null
  burialPlaceHistoricalLabel?: string | null
  burialNote?: string | null
  birthPlace?: import('@/shared/api/place').PlaceSummary | null
  deathPlace?: import('@/shared/api/place').PlaceSummary | null
  burialPlace?: import('@/shared/api/place').PlaceSummary | null
  places?: import('@/shared/api/place').PersonPlaceRecord[] | null
  /**
   * 재임 기록. detail 엔드포인트는 `governmentPositions`, 그 외(목록·DTO)는
   * `governmentTenures` 로 같은 데이터를 다른 이름으로 내려준다. 읽을 땐
   * `pickGovernmentTenures()` 로 통합 — 직접 분기 금지.
   */
  governmentPositions?: TenureLikeRecord[] | null
  governmentTenures?: TenureLikeRecord[] | null
  partyLeaderships?: Array<{
    id?: string
    roleTitle?: string | null
    startDate?: string | null
    endDate?: string | null
    party?: { id?: string; name?: string | null; shortName?: string | null } | null
  }> | null
  organizationRoles?: Array<{
    id?: string
    roleTitle?: string | null
    startDate?: string | null
    endDate?: string | null
    organization?: { id?: string; name?: string | null; shortName?: string | null } | null
  }> | null
  militaryCommands?: Array<{
    id?: string
    rank?: string | null
    role?: string | null
    startDate?: string | null
    endDate?: string | null
    unit?: { id?: string; name?: string | null; unitType?: string | null } | null
  }> | null
  books?: Array<{
    id?: string
    title?: string | null
    publishedYear?: number | null
    summary?: string | null
  }> | null
  foundedCompanies?: Array<{
    id?: string
    name?: string | null
    foundedAt?: string | null
    /** 설립일 정밀도 'year'|'month'|'day' — null이면 완전일자 */
    foundedAtPrecision?: string | null
    description?: string | null
  }> | null
  /** 군주·재위 기록 (SovereignReign). 재임과 동일 카드 shape → TenureLikeRecord 재사용 */
  sovereignReigns?: TenureLikeRecord[] | null
  humanRelationships?: unknown[]
  events?: unknown[]
  electionCandidacies?: unknown[]
}
