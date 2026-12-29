// apps/web-admin/src/shared/api/person-career.ts
import { createAuthenticatedAxiosClient } from '@/shared/api/auth-axios'
import type { DateInfoInput, Era } from '@/shared/api/persons'

// API 클라이언트 생성 (JWT 쿠키 + Bearer 동기화 + 401 시 /auth/refresh 자동 재시도)
const apiClient = createAuthenticatedAxiosClient()

/**
 * Career 이미지 DTO
 */
export interface CareerImageDto {
  url: string
  description?: string
}

/**
 * 군인 경력 생성 DTO
 */
export interface CreateMilitaryCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  rankId: string // 계급 ID (대장, 중장 등)
  jobCategoryId?: string
  organizationId?: string | null // 소속 조직 ID (선택)
  militaryUnitId?: string | null // 소속 군사 사령부·부대 ID (선택)
  branch?: string // 군종 (육군, 해군, 공군)
  position?: string // 역할/보직 (사령관, 참모장 등)
  termNumber?: number // 대수
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 기업인 경력 생성 DTO
 */
export interface CreateBusinessCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (CEO, CFO 등)
  jobCategoryId?: string
  organizationId: string // 회사 ID
  title?: string // 직함
  level?: string // 직급 레벨
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 학자 경력 생성 DTO
 */
export interface CreateAcademicCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (교수, 연구원 등)
  jobCategoryId?: string
  organizationId: string // 대학/연구소 ID
  department?: string // 학과
  researchField?: string // 연구 분야
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 종교인 경력 생성 DTO
 */
export interface CreateReligiousCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (성직자, 수도자 등)
  jobCategoryId?: string
  organizationId?: string // 종교 조직 ID
  religion?: string // 종교
  denomination?: string // 종파
  rank?: string // 직급/지위
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 예술가 경력 생성 DTO
 */
export interface CreateArtistCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (화가, 조각가 등)
  jobCategoryId?: string
  organizationId?: string
  artForm?: string // 예술 분야 (회화, 조각 등)
  style?: string // 스타일/장르
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 운동선수 경력 생성 DTO
 */
export interface CreateAthleteCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (선수, 코치 등)
  jobCategoryId?: string
  organizationId?: string // 팀 ID
  sport?: string // 종목
  position?: string // 포지션
  jerseyNumber?: number // 등번호
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 언론인 경력 생성 DTO
 */
export interface CreateMediaCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (기자, 앵커 등)
  jobCategoryId?: string
  organizationId?: string // 언론사 ID
  mediaType?: string // 매체 유형 (신문, 방송 등)
  role?: string // 역할
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 법조인 경력 생성 DTO
 */
export interface CreateLegalCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (판사, 검사, 변호사)
  jobCategoryId?: string
  organizationId?: string // 법원/검찰청/로펌 ID
  specialization?: string // 전문 분야
  courtLevel?: string // 법원 등급 (대법원, 고등법원 등)
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 의료인 경력 생성 DTO
 */
export interface CreateMedicalCareerDto {
  personId: string
  timelineTitle?: string
  showPositionInfo?: boolean
  positionId: string // 직급 ID (의사, 간호사 등)
  jobCategoryId?: string
  organizationId?: string // 병원 ID
  specialization?: string // 전문 분야
  department?: string // 진료과
  startDate?: string
  endDate?: string
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 국가원수/왕위 재임 기록 생성 DTO
 */
export interface CreateGovernmentPositionTenureDto {
  personId: string
  positionType:
    | 'HEAD_OF_STATE'
    | 'HEAD_OF_GOVERNMENT'
    | 'DEPUTY_HEAD_OF_STATE' // 부원수 — 서버 DTO(create-career.dto.ts)와 동기화
    | 'HEIR_APPARENT'
    | 'REGENT'
    | 'CABINET_MINISTER'
    | 'VICE_MINISTER'
    | 'LEGISLATOR'
    | 'JUDICIARY'
    | 'LOCAL_GOVERNMENT'
    | 'SPECIAL_POSITION'
    | 'DIPLOMATIC_POST' // 외교직 — 대사·공사·영사 (서버 DTO와 동기화)
    | 'MILITARY_COMMANDER'
    | 'ROYAL_NOBLE_TITLE'
    | 'OTHER' // 직위 타입 — 직위 정의를 고르면 서버가 정의에서 파생
  /** 직위 정의가 있으면 생략 가능 */
  title?: string // 예: "대통령", "국왕", "황제"
  titleEn?: string // 영문 직위명
  showPositionInfo?: boolean // 사건 타임라인에 직책 정보 표시 여부 (기본값: true)
  countryId?: string // 현대 국가 ID
  historicalCountryId?: string // 역사적 국가 ID
  positionDefinitionId?: string // 직위 정의 ID (선택사항)
  ordinal?: number // 대수 (제20대) — 재위·재임 공통, 대수 칸은 이것 하나
  subTermNumber?: number // 기수 (1기, 2기 — 같은 대수 내 복수 임기 구분)
  /** 재직명(왕호·교황명) — 재위 */
  regnalName?: string | null
  /** 왕조 내 대수 — 재위 */
  dynastyOrdinal?: number | null
  /**
   * 구조화 기간(정본) — 기원전·연 단위까지. 오면 레거시 startDate/endDate보다 우선.
   * 수정 때 endDateInfo: null = 종료 해제(재임 중).
   */
  startDateInfo?: { era: 'BC' | 'AD'; year: number; month?: number; day?: number }
  endDateInfo?: { era: 'BC' | 'AD'; year: number; month?: number; day?: number } | null
  startDate?: string // 취임일 — 레거시 ISO 채널
  /** 취임일 정밀도 — 'year'면 연도만 앎(월일은 01-01 관행 채움) */
  startDatePrecision?: 'year' | 'month' | 'day'
  endDate?: string // 퇴임일
  /** 취임·즉위식 사건(Event 정본) 링크 */
  accessionEventId?: string
  /** 소속 행정부(Cabinet) ID — 이 각료/총독 재임이 속한 행정부 */
  cabinetId?: string | null
  /** 복수 행정부(연임·개각 내각) 소속 ID 배열 */
  cabinetIds?: string[] | null
  /** 정규화 군 계급 정본 ID (MilitaryRank) */
  militaryRankId?: string | null
  /** 사령부·부대 내 구조적 보직 역할 구분 */
  militaryRoleKind?:
    | 'COMMANDER'
    | 'DEPUTY_COMMANDER'
    | 'CHIEF_OF_STAFF'
    | 'STAFF'
    | 'COMMISSAR'
    | 'FOUNDER_MEMBER'
    | null
  /** 계급·칭호 표시 캐시 — 예: 원수, 상급대장, 육군 중장 */
  rankTitle?: string | null
  /** 재임 당시 소속 정당 ID */
  partyId?: string | null
  /** 소속 군사 사령부·부대 ID */
  militaryUnitId?: string | null
  appointmentMethod?:
    | 'DIRECT_ELECTION'
    | 'INDIRECT_ELECTION'
    | 'APPOINTMENT'
    | 'HEREDITARY'
    | 'COUP'
    | 'PARLIAMENTARY_ELECTION'
    | 'CONQUEST'
    | 'RESTORATION'
    | 'ELECTIVE_MONARCHY'
    | 'TREATY'
    | 'OTHER'
  endReason?:
    | 'TERM_COMPLETED'
    | 'RESIGNATION'
    | 'ABDICATION'
    | 'SUCCESSION_TRANSFER'
    | 'REMOVAL'
    | 'IMPEACHMENT'
    | 'DEATH_IN_OFFICE'
    | 'OVERTHROWN'
    | 'WAR_DEFEAT'
    | 'STATE_DISSOLVED'
    | 'OTHER'
  /** 취임 경위 상세 서사 — appointmentMethod의 상세 쌍(재위는 '즉위 상세') */
  appointmentDetail?: string
  endReasonDetail?: string
  notes?: string
  priority?: number
  /** 소속 중앙부처 ID — 이 재임이 실제 속한 국가별 부처 인스턴스 */
  administrationDepartmentId?: string | null
  /** 소속 의회 원(Chamber) ID — 의원(LEGISLATOR)일 때 하원·상원 구분 */
  chamberId?: string | null
  /** 당선된 선거 후보와 1:1 연결 */
  electionCandidacyId?: string | null
}

/** 인물별 재임 연결용 선거 출마 옵션 */
export interface ElectionCandidacyOptionForTenure {
  id: string
  electionId: string
  nominationType: string
  partyId?: string | null
  party?: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  } | null
  electoralDistrict?: {
    id: string
    name: string
    code?: string | null
  } | null
  result?: {
    elected: boolean
    votes?: string | null
    voteSharePercent?: string | null
    seatsWon?: number | null
  } | null
  resultingTenure?: {
    id: string
    title?: string | null
    positionType: string
    ordinal?: number | null
  } | null
  election: {
    id: string
    name: string
    shortName?: string | null
    pollDate: string
    electionType: string
    convocationOrdinal?: number | null
    countryId?: string | null
    historicalCountryId?: string | null
    chamberId?: string | null
    chamber?: {
      id: string
      name: string
      localName?: string | null
      role: string
    } | null
  }
}

/**
 * 재임 수정(PUT) 전용 DTO — 수정 모드에서 *비운 값은 명시적 null(해제)*로 전송한다.
 * 키 없음(undefined)은 기존 값 유지. 서버 repository가 null=해제를 지원
 * (endDate·cabinetId·ordinal·subTermNumber·notes·appointmentMethod·appointmentDetail·endReason·endReasonDetail).
 */
export type UpdateGovernmentPositionTenureDto = Partial<
  Omit<
    CreateGovernmentPositionTenureDto,
    | 'endDate'
    | 'ordinal'
    | 'subTermNumber'
    | 'appointmentMethod'
    | 'appointmentDetail'
    | 'endReason'
    | 'endReasonDetail'
    | 'notes'
    | 'startDatePrecision'
    | 'accessionEventId'
  >
> & {
  endDate?: string | null
  startDatePrecision?: 'year' | 'month' | 'day' | null
  accessionEventId?: string | null
  ordinal?: number | null
  subTermNumber?: number | null
  appointmentMethod?: CreateGovernmentPositionTenureDto['appointmentMethod'] | null
  appointmentDetail?: string | null
  endReason?: CreateGovernmentPositionTenureDto['endReason'] | null
  endReasonDetail?: string | null
  notes?: string | null
}

/**
 * 관직 정의의 적용 범위 — 행이 0개면 그 정의는 전역(어느 국가에서나 노출)이라는 뜻이다.
 * 별도 플래그가 없는 이유: 플래그를 켜고 범위를 못 붙이면 "어디에도 안 보이는 정의"가 생긴다.
 */
export interface GovernmentPositionDefinitionScope {
  id: string
  definitionId: string
  countryId?: string | null
  historicalCountryId?: string | null
  country?: { id: string; name?: string | null } | null
  historicalCountry?: { id: string; name?: string | null } | null
  localTitle?: string | null
  startEra?: 'BC' | 'AD' | null
  startYear?: number | null
  endEra?: 'BC' | 'AD' | null
  endYear?: number | null
  note?: string | null
}

/** 피커 응답의 정의 — 목록 정의 + 이 국가에서의 사용 실적 주석 */
export interface PickerPositionDefinition {
  id: string
  title?: string | null
  titleEn?: string | null
  positionType?: string | null
  isMonarchical?: boolean | null
  rank?: number | null
  categoryId?: string | null
  administrationDepartmentId?: string | null
  administrationDepartment?: {
    id: string
    name: string
    categoryId?: string | null
  } | null
  militaryUnitId?: string | null
  militaryUnit?: {
    id: string
    name: string
    abbreviation?: string | null
    unitType?: string | null
  } | null
  scopes?: GovernmentPositionDefinitionScope[] | null
  /** 이 국가 컨텍스트의 재임·재위에서 쓰인 횟수 */
  usedCount?: number
  usedInThisCountry?: boolean
}

/**
 * 카탈로그에 없어 자유입력(positionDefinitionId NULL)으로 저장된 직책명.
 * 같은 국가에서 이미 쓰인 표기라 다음 사람이 다시 손으로 칠 필요가 없게 선택지로 되살린다.
 */
export interface RecentFreeTitle {
  title: string
  positionType: string
  count: number
}

export interface PositionDefinitionPickerResponse {
  definitions: PickerPositionDefinition[]
  recentTitles: RecentFreeTitle[]
}

/**
 * 관직 정의 생성 DTO
 */
export interface CreateGovernmentPositionDefinitionDto {
  title: string
  titleEn?: string | null
  titleLocal?: string | null
  positionType: string
  description?: string | null
  rank?: number | null
  /** 군주·주권 칭호 여부 — true면 "관직 재임" 피커에서 제외(재위로 등록) */
  isMonarchical?: boolean | null
  /** 중앙부처 카테고리 연결 (관리자 등록 직위) */
  categoryId?: string | null
  /** 소속 중앙부처 인스턴스 연결 */
  administrationDepartmentId?: string | null
  /** 소속 군사 사령부·부대 연결 */
  militaryUnitId?: string | null
  /** 행정기구 연결 (사용자 등록 직위) */
  organizationId?: string | null
  establishedDate?: string | null
  abolishedDate?: string | null
}

/**
 * 관직 정의 수정 DTO
 */
export interface UpdateGovernmentPositionDefinitionDto {
  title?: string
  titleEn?: string | null
  titleLocal?: string | null
  positionType?: string
  description?: string | null
  rank?: number | null
  /** 군주·주권 칭호 여부 — true면 "관직 재임" 피커에서 제외(재위로 등록) */
  isMonarchical?: boolean | null
  /** 중앙부처 카테고리 연결 (관리자 등록 직위) */
  categoryId?: string | null
  /** 소속 중앙부처 인스턴스 연결 */
  administrationDepartmentId?: string | null
  /** 소속 군사 사령부·부대 연결 */
  militaryUnitId?: string | null
  /** 행정기구 연결 (사용자 등록 직위) */
  organizationId?: string | null
  establishedDate?: string | null
  abolishedDate?: string | null
}

/**
 * 학력 생성 DTO
 */
export interface CreateEducationDto {
  personId: string
  timelineTitle?: string
  organizationId: string // 학교 ID
  educationType?: string // 학력 유형
  classNumber?: number // 기수 (육사 50기)
  degree?: string // 학위
  major?: string // 전공
  department?: string // 학과
  status?: string // 상태 (졸업, 수료, 중퇴)
  studentNumber?: string // 학번
  startDate?: string
  /** 'year' | 'month' | 'day' — 연도만·연월까지 아는 날짜 */
  startDatePrecision?: string | null
  endDate?: string
  endDatePrecision?: string | null
  notes?: string
  images?: CareerImageDto[]
}

/**
 * 수상/훈장 생성 DTO
 */
export interface CreatePersonAwardDto {
  personId: string
  awardName: string // 수상명 (노벨 물리학상, 올림픽 금메달)
  category?: string // 분야 (물리학상, 100m 달리기)
  awardingBody?: string // 수여 기관
  awardDate?: string
  awardDatePrecision?: string | null
  description?: string
  images?: CareerImageDto[]
}

/** API가 포함하는 사건(Event) 요약 — 재임 업적 정본 연결 시 */
export type TenureLinkedEventSummary = {
  id: string
  title: string
  description?: string | null
  startDate?: string | null
  endDate?: string | null
  deletedAt?: string | null
}

/** 재임 한일·업적 (행정부 각료 상세 등) */
export type GovernmentTenureAchievementItem = {
  id: string
  /** 소속 재임 FK — 다국 행정부 묶음으로 병합 표시된 항목은 상대 수반 재임일 수 있음 */
  tenureId?: string | null
  title?: string | null
  description?: string | null
  startDate?: string | null
  endDate?: string | null
  orderNum?: number | null
  showOnEventsPage?: boolean | null
  /** 연결된 사건(Event) — FK는 재임 업적 쪽; 지정은 행정부·재임 UI에서만 */
  eventId?: string | null
  event?: TenureLinkedEventSummary | null
}

/**
 * GET /government-positions/achievements/by-event/:eventId
 * 동일 사건에 연결된 재임 업적(다국 행정부 공유 조회)
 */
export type TenureAchievementByEventLinkRow = {
  id: string
  title: string
  eventId?: string | null
  tenure: {
    id: string
    /** 부모가 재위(군주직)인가 */
    isMonarchical?: boolean
    person?: {
      id: string
      name?: string | null
      surname?: string | null
      middleName?: string | null
      nameDisplayOrder?: string | null
    } | null
    country?: { id: string; name: string } | null
    historicalCountry?: { id: string; name: string } | null
    cabinet?: { id: string; name?: string | null } | null
  }
}

/**
 * 행정부 소속 재임 1건
 * GET /government-positions/cabinets/:cabinetId/tenures
 */
export type GovernmentCabinetTenureItem = {
  id: string
  personId?: string
  title?: string | null
  rankTitle?: string | null
  ordinal?: number | null
  partyId?: string | null
  party?: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  } | null
  startDate?: string | null
  endDate?: string | null
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: string | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  administrationDepartmentId?: string | null
  administrationDepartment?: {
    id: string
    name: string
    categoryId?: string | null
  } | null
  militaryUnitId?: string | null
  militaryUnit?: {
    id: string
    name: string
    abbreviation?: string | null
    unitType?: string | null
  } | null
  person?: {
    id: string
    name?: string | null
    surname?: string | null
    middleName?: string | null
    nameDisplayOrder?: string | null
    profileImageUrl?: string | null
    birthDate?: string | null
    birthYear?: number | null
    birthEra?: string | null
    deathEra?: string | null
    deathDate?: string | null
    deathYear?: number | null
    /** 출생 도시 — 목록·상세 출신 표기 */
    birthCity?: { name?: string | null } | null
    birthAdminDivision?: { name?: string | null } | null
    birthPlaceText?: string | null
  } | null
  positionDefinition?: {
    id: string
    title: string
    titleEn?: string | null
    titleLocal?: string | null
    categoryId?: string | null
    administrationDepartmentId?: string | null
    positionType?: string | null
  } | null
  /** CabinetMember 슬롯 메타데이터 (직무대행·정렬 순서·슬롯 비고) */
  isActing?: boolean
  sortOrder?: number
  memberNote?: string | null
  notes?: string | null
  achievements?: GovernmentTenureAchievementItem[]
}

/** 수반 재임·재위의 연호·시대명 (동아시아 元号, 일본 연호 등) */
export type RegnalEraDto = {
  id: string
  /** 붙은 재임 행(재위도 재임 테이블의 군주직 행) */
  tenureId?: string | null
  eraName: string
  eraNameEn?: string | null
  startEra?: 'BC' | 'AD' | null
  startYear: number
  startMonth?: number | null
  startDay?: number | null
  endEra?: 'BC' | 'AD' | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  changeReason?: string | null
}

export type CreateRegnalEraDto = {
  eraName: string
  eraNameEn?: string | null
  startEra?: 'BC' | 'AD' | null
  startYear: number
  startMonth?: number | null
  startDay?: number | null
  endEra?: 'BC' | 'AD' | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  changeReason?: string | null
}

/** 복합 역사국가의 동시대 구성국(UNION · CONFEDERATION_MEMBER · DOMINION) 항목 */
export type ConstituentHistoricalPolityDto = {
  id: string
  name: string
  enName?: string | null
  role: 'UNION' | 'CONFEDERATION_MEMBER' | 'DOMINION' | string
  isLeadingMember?: boolean
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: string | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  windowStartKey?: number | null
  windowEndKey?: number | null
}

/** 행정부 목록 API의 수반 재임(소속 국가·이름 포함) */
export type GovernmentHeadTenureInCabinetList = {
  id: string
  historicalCountryId?: string | null
  countryId?: string | null
  /** 분국(PARTITION)에서 끌어온 재위 — 군주 목록 includePartitions 응답에만 붙는다 */
  rollupRole?: 'PARTITION' | null
  /** 재임 행 자체의 직위 유형 — 직위 정의와 동일 값 */
  positionType?: string | null
  title?: string | null
  /** DB·API에 있을 수 있음 — 직위 정의와 별도 영문 직함 */
  titleEn?: string | null
  startDate: string
  endDate?: string | null
  subTermNumber?: number | null
  /** 연호·시대 — GET /government-positions/cabinets 등에서 포함 */
  regnalEras?: RegnalEraDto[]
  /** 재직명(왕호·교황명) — 재위 */
  regnalName?: string | null
  /** 비고(자유 서술) — 왕호는 regnalName */
  notes?: string | null
  /** 취임·선출 방식 */
  appointmentMethod?: string | null
  /** 취임·선출 상세 서사 */
  appointmentDetail?: string | null
  /** 퇴임·종료 사유 */
  endReason?: string | null
  /** 퇴임·종료 상세 사유 */
  endReasonDetail?: string | null
  /** 재위(군주직)인가 — 직위 보유 응답 공통 */
  isMonarchical?: boolean
  /** 대수 — 재위·재임 공통 */
  ordinal?: number | null
  person?: GovernmentCabinetTenureItem['person']
  positionDefinition?: GovernmentCabinetTenureItem['positionDefinition']
  partyId?: string | null
  party?: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  } | null
  /** 수반 업적·한일 — GET /government-positions/cabinets 응답에 포함됨 */
  achievements?: GovernmentTenureAchievementItem[]
  country?: {
    id: string
    name: string
    flagEmoji?: string | null
    thumbnailUrl?: string | null
  } | null
  historicalCountry?: {
    id: string
    name: string
    thumbnailUrl?: string | null
  } | null
}

export type SuggestedCabinetMemberDto = {
  tenureId: string
  title?: string | null
  rankTitle?: string | null
  startDate?: string | null
  endDate?: string | null
  startYear?: number | null
  startMonth?: number | null
  endYear?: number | null
  endMonth?: number | null
  person: {
    id: string
    name: string
    surname?: string | null
    middleName?: string | null
    nameDisplayOrder?: string | null
    profileImageUrl?: string | null
  } | null
  administrationDepartment: {
    id: string
    name: string
    abbreviation?: string | null
    kind?: string | null
    categoryId?: string | null
  } | null
  party?: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  } | null
  positionDefinition?: {
    id: string
    title: string
    positionType?: string | null
  } | null
}

/** GET /government-positions/cabinets 응답 1건 */
export type CabinetListItemDto = {
  id: string
  name?: string | null
  description?: string | null
  headTenureId?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  startDate?: string | null
  endDate?: string | null
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: string | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  country?: {
    id: string
    name: string
    flagEmoji?: string | null
    thumbnailUrl?: string | null
  } | null
  historicalCountry?: {
    id: string
    name: string
    thumbnailUrl?: string | null
  } | null
  /** 다국 행정부 묶음 (CabinetLinkageGroup) — `eventId`로 같은 국제 사건 축 */
  linkageGroup?: {
    id: string
    label?: string | null
    eventId?: string | null
    event?: { id: string; title: string } | null
  } | null
  politicalParties?: Array<{
    id: string
    role: string
    party: {
      id: string
      name: string
      shortName?: string | null
      brandColor?: string | null
    }
  }>
  _count?: {
    members?: number
    memberTenures?: number
    events?: number
    treatySignatories?: number
  } | null
  headTenure: GovernmentHeadTenureInCabinetList | null
}

/** GET /government-positions/cabinets/:id/overview 의 재임 1건 (수반·각료 공통) */
export type CabinetOverviewTenure = {
  id: string
  /** 이 임기를 낳은 선거(후보 경유). 없으면 임명·세습 등 */
  electionCandidacy?: {
    id: string
    result?: { voteSharePercent?: string | null; elected?: boolean } | null
    election?: {
      id: string
      name: string
      pollDate?: string | null
      electionType?: string | null
    } | null
  } | null
  positionType?: string | null
  title?: string | null
  titleEn?: string | null
  rankTitle?: string | null
  partyId?: string | null
  party?: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  } | null
  ordinal?: number | null
  subTermNumber?: number | null
  startDate?: string | null
  endDate?: string | null
  endReason?: string | null
  administrationDepartmentId?: string | null
  administrationDepartment?: {
    id: string
    name: string
    categoryId?: string | null
  } | null
  militaryUnitId?: string | null
  militaryUnit?: {
    id: string
    name: string
    abbreviation?: string | null
    unitType?: string | null
  } | null
  person: {
    id: string
    name: string
    surname?: string | null
    middleName?: string | null
    nameDisplayOrder?: string | null
    regnalName?: string | null
    profileImageUrl?: string | null
    isAlive?: boolean | null
    isDeathDateUnknown?: boolean | null
    deathDate?: string | null
    deathEra?: string | null
    country?: {
      defaultNameDisplayOrder?: string | null
      isoCode?: string | null
      flagEmoji?: string | null
    } | null
  }
  positionDefinition?: {
    id: string
    title?: string | null
    rank?: number | null
    categoryId?: string | null
    administrationDepartmentId?: string | null
  } | null
}

/** 행정부를 지지한 정당(여당·연정) 1건 */
export type CabinetOverviewParty = {
  id: string
  role: string
  notes?: string | null
  party: {
    id: string
    name: string
    shortName?: string | null
    brandColor?: string | null
  }
}

/** GET /government-positions/cabinets/:id/overview 응답 — 수반+각료+여당 */
export type CabinetOverview = {
  id: string
  name?: string | null
  headTenure: CabinetOverviewTenure | null
  memberTenures: CabinetOverviewTenure[]
  politicalParties: CabinetOverviewParty[]
}

/**
 * Person Career API
 */
export const personCareerApi = {
  /**
   * 군인 경력 추가
   */
  addMilitaryCareer: async (dto: CreateMilitaryCareerDto) => {
    const response = await apiClient.post('/persons/careers/military', dto)
    return response.data
  },

  /**
   * 기업인 경력 추가
   */
  addBusinessCareer: async (dto: CreateBusinessCareerDto) => {
    const response = await apiClient.post('/persons/careers/business', dto)
    return response.data
  },

  /**
   * 학자 경력 추가
   */
  addAcademicCareer: async (dto: CreateAcademicCareerDto) => {
    const response = await apiClient.post('/persons/careers/academic', dto)
    return response.data
  },

  /**
   * 운동선수 경력 추가
   */
  addAthleteCareer: async (dto: CreateAthleteCareerDto) => {
    const response = await apiClient.post('/persons/careers/athlete', dto)
    return response.data
  },

  /**
   * 종교인 경력 추가
   */
  addReligiousCareer: async (dto: CreateReligiousCareerDto) => {
    const response = await apiClient.post('/persons/careers/religious', dto)
    return response.data
  },

  /**
   * 예술가 경력 추가
   */
  addArtistCareer: async (dto: CreateArtistCareerDto) => {
    const response = await apiClient.post('/persons/careers/artist', dto)
    return response.data
  },

  /**
   * 언론인 경력 추가
   */
  addMediaCareer: async (dto: CreateMediaCareerDto) => {
    const response = await apiClient.post('/persons/careers/media', dto)
    return response.data
  },

  /**
   * 법조인 경력 추가
   */
  addLegalCareer: async (dto: CreateLegalCareerDto) => {
    const response = await apiClient.post('/persons/careers/legal', dto)
    return response.data
  },

  /**
   * 의료인 경력 추가
   */
  addMedicalCareer: async (dto: CreateMedicalCareerDto) => {
    const response = await apiClient.post('/persons/careers/medical', dto)
    return response.data
  },

  /**
   * 국가원수/왕위 재임 기록 추가
   */
  addGovernmentPositionTenure: async (
    dto: CreateGovernmentPositionTenureDto,
  ) => {
    const response = await apiClient.post('/government-positions/tenures', dto)
    return response.data
  },

  /**
   * 국가원수/왕위 재임 기록 수정 — null 필드는 해제(클리어) 의미
   */
  updateGovernmentPositionTenure: async (
    id: string,
    dto: UpdateGovernmentPositionTenureDto,
  ) => {
    const response = await apiClient.put(
      `/government-positions/tenures/${id}`,
      dto,
    )
    return response.data
  },

  /**
   * 국가원수/왕위 재임 기록 삭제
   */
  deleteGovernmentPositionTenure: async (id: string) => {
    await apiClient.delete(`/government-positions/tenures/${id}`)
  },




  /** 재임 1건 + 업적 조회 (수장 비교 읽기 팝오버 등 — 지연 로드용) */
  getTenureWithAchievements: async (id: string) => {
    const response = await apiClient.get(
      `/government-positions/tenures/${encodeURIComponent(id)}/with-achievements`,
    )
    return response.data
  },



  /**
   * 재임 업적·한일 추가 (사건과 별도)
   * POST /government-positions/tenures/:tenureId/achievements
   */
  createTenureAchievement: async (
    tenureId: string,
    dto: {
      title: string
      description?: string
      startDate?: string
      endDate?: string
      orderNum?: number
      showOnEventsPage?: boolean
      eventId?: string
    },
  ) => {
    const response = await apiClient.post(
      `/government-positions/tenures/${encodeURIComponent(tenureId)}/achievements`,
      dto,
    )
    return response.data
  },

  /**
   * 재임 업적 수정
   * PATCH /government-positions/tenures/:tenureId/achievements/:achievementId
   */
  updateTenureAchievement: async (
    tenureId: string,
    achievementId: string,
    dto: {
      title?: string
      description?: string | null
      startDate?: string | null
      endDate?: string | null
      orderNum?: number
      showOnEventsPage?: boolean
      /** null이면 사건 연결 해제 */
      eventId?: string | null
    },
  ) => {
    const response = await apiClient.patch(
      `/government-positions/tenures/${encodeURIComponent(tenureId)}/achievements/${encodeURIComponent(achievementId)}`,
      dto,
    )
    return response.data
  },

  /**
   * 사건 페이지에 표시할 업적 목록 (showOnEventsPage=true)
   * GET /government-positions/achievements/for-events-page
   */
  getAchievementsForEventsPage: async () => {
    const response = await apiClient.get(
      '/government-positions/achievements/for-events-page',
    )
    return response.data ?? []
  },

  /**
   * 동일 사건(eventId)에 연결된 재임 업적 전부 — 다국 행정부 연결
   * GET /government-positions/achievements/by-event/:eventId
   */
  getTenureAchievementsByEventId: async (
    eventId: string,
  ): Promise<TenureAchievementByEventLinkRow[]> => {
    const response = await apiClient.get(
      `/government-positions/achievements/by-event/${encodeURIComponent(eventId)}`,
    )
    const raw = response.data
    return Array.isArray(raw) ? raw : []
  },

  /**
   * 재임 업적 삭제
   * DELETE /government-positions/tenures/:tenureId/achievements/:achievementId
   */
  deleteTenureAchievement: async (tenureId: string, achievementId: string) => {
    await apiClient.delete(
      `/government-positions/tenures/${encodeURIComponent(tenureId)}/achievements/${encodeURIComponent(achievementId)}`,
    )
  },




  /**
   * 인물의 재임 기록만 조회 (수정 페이지 경력 로딩용)
   * GET /persons/:id/tenures
   */
  getTenuresByPersonId: async (personId: string) => {
    const response = await apiClient.get(`/persons/${personId}/tenures`)
    return response.data ?? []
  },

  /**
   * 전역 수반(교황 등) 재임 기록 목록 조회
   * GET /government-positions/global/tenures
   */
  getGlobalTenures: async () => {
    const response = await apiClient.get('/government-positions/global/tenures')
    const raw = response.data ?? []
    return Array.isArray(raw)
      ? raw
      : raw &&
          typeof raw === 'object' &&
          'data' in raw &&
          Array.isArray((raw as any).data)
        ? (raw as any).data
        : []
  },

  /**
   * 특정 수반 재임 하의 각료 목록 (행정부 한눈에 보기) — headTenureId로 Cabinet 조회 후 멤버 반환
   * GET /government-positions/tenures/by-parent/:parentTenureId
   */
  getSubordinateTenures: async (headTenureId: string) => {
    const response = await apiClient.get(
      `/government-positions/tenures/by-parent/${encodeURIComponent(headTenureId)}`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 행정부(Cabinet) 목록 — 전 국가 통합 또는 국가/역사적 국가별
   * GET /government-positions/cabinets
   */
  getCabinets: async (params?: {
    countryId?: string
    historicalCountryId?: string
    includeConstituents?: boolean
    search?: string
    activeAtYear?: number
    currentOnly?: boolean
    linkedOnly?: boolean
    take?: number
  }): Promise<CabinetListItemDto[]> => {
    const search = new URLSearchParams()
    if (params?.countryId) search.set('countryId', params.countryId)
    if (params?.historicalCountryId)
      search.set('historicalCountryId', params.historicalCountryId)
    if (params?.includeConstituents) search.set('includeConstituents', 'true')
    if (params?.search?.trim()) search.set('search', params.search.trim())
    if (params?.activeAtYear != null && Number.isFinite(params.activeAtYear)) {
      search.set('activeAtYear', String(Math.trunc(params.activeAtYear)))
    }
    if (params?.currentOnly) search.set('currentOnly', 'true')
    if (params?.linkedOnly) search.set('linkedOnly', 'true')
    if (params?.take != null && Number.isFinite(params.take)) {
      search.set('take', String(Math.trunc(params.take)))
    }
    const queryString = search.toString()
    const response = await apiClient.get(
      `/government-positions/cabinets${queryString ? `?${queryString}` : ''}`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 행정부 단건 상세 조회
   * GET /government-positions/cabinets/:cabinetId
   */
  getCabinetById: async (
    cabinetId: string,
  ): Promise<CabinetListItemDto | null> => {
    const response = await apiClient.get(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}`,
    )
    return response.data ?? null
  },

  /**
   * 수반 재임 ID로 행정부 1건 조회
   * GET /government-positions/cabinets/by-head-tenure/:headTenureId
   */
  getCabinetByHeadTenureId: async (headTenureId: string) => {
    const response = await apiClient.get(
      `/government-positions/cabinets/by-head-tenure/${encodeURIComponent(headTenureId)}`,
    )
    return response.data ?? null
  },

  /**
   * 행정부 등록
   * POST /government-positions/cabinets
   */
  createCabinet: async (dto: {
    headTenureId?: string | null
    name?: string | null
    description?: string | null
    countryId?: string | null
    historicalCountryId?: string | null
    politicalSystemId?: string | null
    startDate?: string | null
    endDate?: string | null
    startDateInfo?: {
      era: 'BC' | 'AD'
      year: number
      month?: number
      day?: number
    } | null
    endDateInfo?: {
      era: 'BC' | 'AD'
      year: number
      month?: number
      day?: number
    } | null
    allowReshuffle?: boolean
    memberTenureIds?: string[]
  }) => {
    const response = await apiClient.post('/government-positions/cabinets', dto)
    return response.data
  },

  /**
   * 행정부 수정 (이름·기간·수반 등)
   * PATCH /government-positions/cabinets/:cabinetId
   */
  updateCabinet: async (
    cabinetId: string,
    dto: {
      name?: string | null
      description?: string | null
      headTenureId?: string | null
      countryId?: string | null
      historicalCountryId?: string | null
      politicalSystemId?: string | null
      startDate?: string | null
      endDate?: string | null
      startDateInfo?: {
        era: 'BC' | 'AD'
        year: number
        month?: number
        day?: number
      } | null
      endDateInfo?: {
        era: 'BC' | 'AD'
        year: number
        month?: number
        day?: number
      } | null
    },
  ) => {
    const response = await apiClient.patch(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}`,
      dto,
    )
    return response.data
  },

  /**
   * 내각 재임 기간과 겹치는 해당 국가 부처 장관·인사 추천 목록 조회
   * GET /government-positions/cabinets/:cabinetId/suggested-members
   */
  getSuggestedCabinetMembers: async (
    cabinetId: string,
  ): Promise<SuggestedCabinetMemberDto[]> => {
    const response = await apiClient.get(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/suggested-members`,
    )
    if (!Array.isArray(response.data)) return []
    return response.data.map(
      (rawRow: SuggestedCabinetMemberDto & { id?: string }) => ({
        ...rawRow,
        tenureId: rawRow.tenureId ?? rawRow.id ?? '',
      }),
    )
  },

  /**
   * 기존 부처 장관·인사 재임을 내각 각료로 일괄 편입
   * POST /government-positions/cabinets/:cabinetId/members
   */
  attachCabinetMembers: async (
    cabinetId: string,
    items: Array<{
      tenureId: string
      administrationDepartmentId?: string | null
      departmentId?: string | null
      roleTitle?: string | null
    }>,
  ) => {
    const normalizedItems = items.map((memberItem) => ({
      tenureId: memberItem.tenureId,
      departmentId:
        memberItem.departmentId ??
        memberItem.administrationDepartmentId ??
        null,
      roleTitle: memberItem.roleTitle ?? null,
    }))
    const response = await apiClient.post(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/members`,
      { items: normalizedItems },
    )
    return response.data
  },

  /**
   * 내각에서 특정 각료 편입 해제 (재임 자체는 삭제하지 않음)
   * DELETE /government-positions/cabinets/:cabinetId/members/:tenureId
   */
  detachCabinetMember: async (
    cabinetId: string,
    tenureId: string,
  ): Promise<void> => {
    await apiClient.delete(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/members/${encodeURIComponent(tenureId)}`,
    )
  },

  /**
   * 행정부 삭제 (소속 각료·수반 재임 포함 관련 데이터 모두)
   * DELETE /government-positions/cabinets/:cabinetId
   */
  deleteCabinet: async (cabinetId: string) => {
    await apiClient.delete(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}`,
    )
  },

  /**
   * 행정부 ID로 소속 각료(재임) 목록
   * GET /government-positions/cabinets/:cabinetId/tenures
   */
  getTenuresByCabinetId: async (
    cabinetId: string,
  ): Promise<GovernmentCabinetTenureItem[]> => {
    const response = await apiClient.get(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/tenures`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 행정부 한눈에 보기 — 수반+각료+여당 (인물 상세 "같은 행정부 동료" 표시용)
   * GET /government-positions/cabinets/:cabinetId/overview
   */
  getCabinetOverview: async (
    cabinetId: string,
  ): Promise<CabinetOverview | null> => {
    const response = await apiClient.get(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/overview`,
    )
    return response.data ?? null
  },

  /**
   * 다른 나라 행정부 묶기 — 검색 (로그인 필요)
   * GET /government-positions/cabinets/search-for-linkage?excludeCabinetId=&q=&limit=
   */
  searchCabinetsForLinkage: async (params: {
    excludeCabinetId: string
    q?: string
    limit?: number
    /** 지정 시 해당 현대 국가(연결된 역사국가 포함) 소속 수반 재임 행정부만 */
    countryId?: string
    /** 지정 시 해당 역사적 국가 소속 수반 재임 행정부만 */
    historicalCountryId?: string
  }): Promise<CabinetListItemDto[]> => {
    const response = await apiClient.get(
      '/government-positions/cabinets/search-for-linkage',
      {
        params: {
          excludeCabinetId: params.excludeCabinetId,
          ...(params.q?.trim() ? { q: params.q.trim() } : {}),
          ...(params.limit != null ? { limit: String(params.limit) } : {}),
          ...(params.countryId?.trim()
            ? { countryId: params.countryId.trim() }
            : {}),
          ...(params.historicalCountryId?.trim()
            ? { historicalCountryId: params.historicalCountryId.trim() }
            : {}),
        },
      },
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 같은 묶음에 속한 다른 행정부 목록
   * GET /government-positions/cabinets/:cabinetId/linked-cabinets
   */
  getLinkedCabinets: async (
    cabinetId: string,
  ): Promise<CabinetListItemDto[]> => {
    const response = await apiClient.get(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/linked-cabinets`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 다른 행정부와 같은 묶음으로 연결 (같은 사건 eventId 필수)
   * POST /government-positions/cabinets/:cabinetId/link-with
   */
  linkCabinetWithOther: async (
    cabinetId: string,
    otherCabinetId: string,
    eventId: string,
  ): Promise<CabinetListItemDto> => {
    const response = await apiClient.post(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/link-with`,
      { otherCabinetId, eventId },
    )
    return response.data
  },

  /**
   * 사건을 축으로 묶인 행정부 목록
   * GET /government-positions/cabinets/by-linkage-event/:eventId
   */
  getCabinetsByLinkageEventId: async (
    eventId: string,
  ): Promise<CabinetListItemDto[]> => {
    const response = await apiClient.get(
      `/government-positions/cabinets/by-linkage-event/${encodeURIComponent(eventId)}`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 이 행정부만 묶음에서 제거
   * DELETE /government-positions/cabinets/:cabinetId/linkage
   */
  leaveCabinetLinkage: async (cabinetId: string): Promise<void> => {
    await apiClient.delete(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/linkage`,
    )
  },

  /**
   * 수반 재임에 연호·시대명 추가
   * POST /government-positions/tenures/:tenureId/regnal-eras
   */
  createRegnalEra: async (
    tenureId: string,
    dto: CreateRegnalEraDto,
  ): Promise<RegnalEraDto> => {
    const response = await apiClient.post(
      `/government-positions/tenures/${encodeURIComponent(tenureId)}/regnal-eras`,
      dto,
    )
    return response.data
  },

  /**
   * 연호·시대명 수정
   * PATCH /government-positions/regnal-eras/:id
   */
  updateRegnalEra: async (
    id: string,
    dto: Partial<CreateRegnalEraDto>,
  ): Promise<RegnalEraDto> => {
    const response = await apiClient.patch(
      `/government-positions/regnal-eras/${encodeURIComponent(id)}`,
      dto,
    )
    return response.data
  },

  /**
   * 연호·시대명 삭제
   * DELETE /government-positions/regnal-eras/:id
   */
  deleteRegnalEra: async (id: string): Promise<void> => {
    await apiClient.delete(
      `/government-positions/regnal-eras/${encodeURIComponent(id)}`,
    )
  },

  /**
   * 조직(만철, 관동군, 대만총독부 등) 역대 수장
   * GET /government-positions/organizations/:organizationId/heads
   */
  getOrganizationHeads: async (organizationId: string) => {
    const response = await apiClient.get(
      `/government-positions/organizations/${encodeURIComponent(organizationId)}/heads`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 복합 역사국가의 동시대 구성국(UNION · CONFEDERATION_MEMBER · DOMINION) 목록 조회
   * GET /government-positions/historical-countries/:historicalCountryId/constituents
   */
  getConstituentHistoricalPolities: async (
    historicalCountryId: string,
  ): Promise<ConstituentHistoricalPolityDto[]> => {
    if (!historicalCountryId) return []
    const response = await apiClient.get(
      `/government-positions/historical-countries/${encodeURIComponent(historicalCountryId)}/constituents`,
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /**
   * 국가 또는 역사적 국가별 재임 기록 목록 조회 (REST)
   * GET /government-positions/countries/:countryId/tenures
   * GET /government-positions/historical-countries/:historicalCountryId/tenures
   */
  getTenuresByCountry: async (params: {
    countryId?: string
    historicalCountryId?: string
    includeConstituents?: boolean
    /** 분국(PARTITION) 군주 재위도 함께 — 군주·국가원수 목록 전용. 분국 행은 rollupRole: 'PARTITION' */
    includePartitions?: boolean
  }) => {
    let raw: unknown
    if (params.countryId) {
      const response = await apiClient.get(
        `/government-positions/countries/${encodeURIComponent(params.countryId)}/tenures`,
      )
      raw = response.data
    } else if (params.historicalCountryId) {
      const query = new URLSearchParams()
      if (params.includeConstituents) query.set('includeConstituents', 'true')
      if (params.includePartitions) query.set('includePartitions', 'true')
      const suffix = query.toString() ? `?${query.toString()}` : ''
      const response = await apiClient.get(
        `/government-positions/historical-countries/${encodeURIComponent(params.historicalCountryId)}/tenures${suffix}`,
      )
      raw = response.data
    } else {
      return []
    }
    if (Array.isArray(raw)) return raw
    if (
      raw &&
      typeof raw === 'object' &&
      'data' in raw &&
      Array.isArray((raw as any).data)
    ) {
      return (raw as any).data
    }
    return []
  },

  /**
   * 관직 정의 목록 조회 (전역 단일 레벨)
   */
  getPositionDefinitions: async (
    params: {
      countryId?: string
      historicalCountryId?: string
      /** 수정 중인 정의 — 적용 범위 하드컷보다 먼저 통과시켜 편집 중 선택 유실을 막는다 */
      includeId?: string | null
      includeConstituents?: boolean
    } = {},
  ) => {
    const query = new URLSearchParams()
    if (params.countryId) query.set('countryId', params.countryId)
    if (params.historicalCountryId)
      query.set('historicalCountryId', params.historicalCountryId)
    if (params.includeId) query.set('includeId', params.includeId)
    if (params.includeConstituents) query.set('includeConstituents', 'true')
    const response = await apiClient.get(
      `/government-positions/definitions?${query.toString()}`,
    )
    return response.data ?? []
  },

  /**
   * 인물별 공직 재임에 연결 가능한 선거 출마 후보 목록 조회
   * GET /government-positions/tenures/election-candidacy-options?personId=...
   */
  getElectionCandidacyOptionsForTenure: async (
    personId: string,
  ): Promise<ElectionCandidacyOptionForTenure[]> => {
    if (!personId) return []
    const response = await apiClient.get(
      `/government-positions/tenures/election-candidacy-options`,
      { params: { personId } },
    )
    const raw = response.data
    if (Array.isArray(raw)) return raw
    if (raw && typeof raw === 'object' && Array.isArray((raw as any).data)) {
      return (raw as any).data
    }
    return []
  },

  /**
   * 직책 피커 전용 조회 — 정의(적용 범위 하드컷 + 이 국가에서의 사용 실적) + 자유입력 직책명.
   *
   * 목록 API와 달리 "이 국가에서 실제로 쓰인 직책"을 표시할 수 있고, 카탈로그에 없어
   * 자유입력으로만 저장돼 있던 직책명(recentTitles)도 선택지로 되살릴 수 있다.
   * includeId = 수정 중인 재임이 참조하는 정의 — 어떤 하드컷보다 먼저 통과시킨다.
   */
  getPositionDefinitionsForPicker: async (
    params: {
      countryId?: string
      historicalCountryId?: string
      includeId?: string | null
    } = {},
  ): Promise<PositionDefinitionPickerResponse> => {
    const query = new URLSearchParams()
    if (params.countryId) query.set('countryId', params.countryId)
    if (params.historicalCountryId)
      query.set('historicalCountryId', params.historicalCountryId)
    if (params.includeId) query.set('includeId', params.includeId)
    const response = await apiClient.get(
      `/government-positions/definitions/picker?${query.toString()}`,
    )
    return response.data ?? { definitions: [], recentTitles: [] }
  },

  /** 관직 정의 적용 범위 추가 — 붙는 순간 그 정의는 다른 국가 피커에서 사라진다 */
  addPositionDefinitionScope: async (
    definitionId: string,
    dto: {
      countryId?: string | null
      historicalCountryId?: string | null
      localTitle?: string | null
      startEra?: 'BC' | 'AD' | null
      startYear?: number | null
      endEra?: 'BC' | 'AD' | null
      endYear?: number | null
      note?: string | null
    },
  ) => {
    const response = await apiClient.post(
      `/government-positions/definitions/${definitionId}/scopes`,
      dto,
    )
    return response.data
  },

  /** 관직 정의 적용 범위 수정 (현지 표기 · 시대 창 · 비고) */
  updatePositionDefinitionScope: async (
    scopeId: string,
    dto: {
      localTitle?: string | null
      startEra?: 'BC' | 'AD' | null
      startYear?: number | null
      endEra?: 'BC' | 'AD' | null
      endYear?: number | null
      note?: string | null
    },
  ) => {
    const response = await apiClient.patch(
      `/government-positions/definitions/scopes/${encodeURIComponent(scopeId)}`,
      dto,
    )
    return response.data
  },

  /** 관직 정의 적용 범위 삭제 — 전부 지우면 그 정의는 다시 전역이 된다 */
  removePositionDefinitionScope: async (scopeId: string) => {
    await apiClient.delete(`/government-positions/definitions/scopes/${scopeId}`)
  },

  /** 일반 정의(isGeneric=true)에 머물러 있는 미정규화 재임 목록 조회 */
  getUnnormalizedPositionTenures: async (): Promise<any[]> => {
    const response = await apiClient.get(
      '/government-positions/definitions/unnormalized-tenures',
    )
    return Array.isArray(response.data) ? response.data : []
  },

  /** 중복 관직 정의를 대상 정본으로 통합 */
  mergePositionDefinition: async (
    sourceId: string,
    targetDefinitionId: string,
  ) => {
    const response = await apiClient.post(
      `/government-positions/definitions/${encodeURIComponent(sourceId)}/merge`,
      { targetDefinitionId },
    )
    return response.data
  },

  /**
   * 관직 정의 단건 조회
   */
  getPositionDefinitionById: async (id: string) => {
    const response = await apiClient.get(
      `/government-positions/definitions/${id}`,
    )
    return response.data
  },

  /**
   * 관직 정의 생성
   */
  createPositionDefinition: async (
    dto: CreateGovernmentPositionDefinitionDto,
  ) => {
    const response = await apiClient.post(
      '/government-positions/definitions',
      dto,
    )
    return response.data
  },

  /**
   * 관직 정의 수정
   */
  updatePositionDefinition: async (
    id: string,
    dto: UpdateGovernmentPositionDefinitionDto,
  ) => {
    const response = await apiClient.put(
      `/government-positions/definitions/${id}`,
      dto,
    )
    return response.data
  },

  /**
   * 관직 정의 삭제
   */
  deletePositionDefinition: async (id: string) => {
    await apiClient.delete(`/government-positions/definitions/${id}`)
  },

  /**
   * 학력 추가
   */
  addEducation: async (dto: CreateEducationDto) => {
    const response = await apiClient.post('/persons/educations', dto)
    return response.data
  },

  /**
   * 학력 수정
   */
  updateEducation: async (id: string, dto: Partial<CreateEducationDto>) => {
    const response = await apiClient.put(`/persons/educations/${id}`, dto)
    return response.data
  },

  /**
   * 수상/훈장 추가
   */
  addAward: async (dto: CreatePersonAwardDto) => {
    const response = await apiClient.post('/persons/awards', dto)
    return response.data
  },

  /**
   * 수상/훈장 수정
   */
  updateAward: async (id: string, dto: Partial<CreatePersonAwardDto>) => {
    const response = await apiClient.put(`/persons/awards/${id}`, dto)
    return response.data
  },

  /**
   * kind(military/business/academic/...) 문자열로 적절한 경력 수정 엔드포인트로 분기.
   */
  updateCareerByKind: async (
    kind: string,
    id: string,
    dto: Record<string, unknown>,
  ) => {
    const response = await apiClient.put(`/persons/careers/${kind}/${id}`, dto)
    return response.data
  },

  /**
   * 학력 삭제
   */
  deleteEducation: async (id: string) => {
    await apiClient.delete(`/persons/educations/${id}`)
  },

  /**
   * 수상/훈장 삭제
   */
  deleteAward: async (id: string) => {
    await apiClient.delete(`/persons/awards/${id}`)
  },

  /**
   * 군인 경력 삭제
   */
  deleteMilitaryCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/military/${id}`)
  },

  /**
   * 기업인 경력 삭제
   */
  deleteBusinessCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/business/${id}`)
  },

  /**
   * 학자 경력 삭제
   */
  deleteAcademicCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/academic/${id}`)
  },

  /**
   * 운동선수 경력 삭제
   */
  deleteAthleteCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/athlete/${id}`)
  },

  /**
   * 종교인 경력 삭제
   */
  deleteReligiousCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/religious/${id}`)
  },

  /**
   * 예술가 경력 삭제
   */
  deleteArtistCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/artist/${id}`)
  },

  /**
   * 언론인 경력 삭제
   */
  deleteMediaCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/media/${id}`)
  },

  /**
   * 법조인 경력 삭제
   */
  deleteLegalCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/legal/${id}`)
  },

  /**
   * 의료인 경력 삭제
   */
  deleteMedicalCareer: async (id: string) => {
    await apiClient.delete(`/persons/careers/medical/${id}`)
  },

  /**
   * kind(military/business/academic/...) 문자열로 적절한 경력 삭제 엔드포인트로 분기.
   * kind 값이 그대로 URL 세그먼트(컨트롤러 경로)와 일치한다.
   */
  deleteCareerByKind: async (kind: string, id: string) => {
    await apiClient.delete(`/persons/careers/${kind}/${id}`)
  },

  /**
   * 인물의 모든 경력 조회
   */
  getAllCareers: async (personId: string) => {
    const response = await apiClient.get(`/persons/${personId}/careers`)
    return response.data
  },
}
