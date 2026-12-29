import {
  IsString,
  IsOptional,
  IsDateString,
  IsBoolean,
  IsNumber,
  IsArray,
  ValidateNested,
  IsIn,
  IsUUID,
} from 'class-validator'
import { Type } from 'class-transformer'

import { DateInfoDto } from './create-person.dto'

/** 날짜 정밀도 — 연도만·연월까지·전체 */
const DATE_PRECISIONS = ['year', 'month', 'day']

/**
 * Career 이미지 DTO
 */
export class CareerImageDto {
  @IsString()
  url!: string

  @IsOptional()
  @IsString()
  description?: string
}

/**
 * 군인 경력 생성 DTO
 */
export class CreateMilitaryCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  rankId!: string // 계급 ID (대장, 중장 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string | null // 소속 조직 ID (군부대 직접 연결 시 생략 가능)

  @IsOptional()
  @IsString()
  militaryUnitId?: string | null // 소속 군부대 ID (MilitaryUnit FK)

  @IsOptional()
  @IsString()
  branch?: string // 군종 (육군, 해군, 공군)

  @IsOptional()
  @IsString()
  position?: string // 역할/보직 (사령관, 참모장 등)

  @IsOptional()
  @IsNumber()
  termNumber?: number // 대수

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 정치인/공무원 경력 생성 DTO
 */
export class CreateGovernmentCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (대통령, 장관, 서기장 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string // 소속 기관 ID

  @IsString()
  countryId!: string // 국가 ID

  @IsOptional()
  @IsString()
  department?: string // 부처/부서

  @IsOptional()
  @IsString()
  role?: string // 역할

  @IsOptional()
  @IsNumber()
  termNumber?: number // 대수 (제34대 대통령)

  @IsOptional()
  @IsDateString()
  startDate?: string

  @IsOptional()
  @IsDateString()
  endDate?: string

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 기업인 경력 생성 DTO
 */
export class CreateBusinessCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (CEO, CFO 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsString()
  organizationId!: string // 회사 ID

  @IsOptional()
  @IsString()
  title?: string // 직함

  @IsOptional()
  @IsString()
  level?: string // 직급 레벨

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 학자 경력 생성 DTO
 */
export class CreateAcademicCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (교수, 연구원 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsString()
  organizationId!: string // 대학/연구소 ID

  @IsOptional()
  @IsString()
  department?: string // 학과

  @IsOptional()
  @IsString()
  researchField?: string // 연구 분야

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 운동선수 경력 생성 DTO
 */
export class CreateAthleteCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (축구선수, 야구선수 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string // 팀 ID

  @IsOptional()
  @IsString()
  sport?: string // 종목 (축구, 야구 등)

  @IsOptional()
  @IsString()
  position?: string // 포지션 (공격수, 투수 등)

  @IsOptional()
  @IsNumber()
  jerseyNumber?: number // 등번호

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 종교인 경력 생성 DTO
 */
export class CreateReligiousCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (성직자, 수도자 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string // 종교 조직 ID

  @IsOptional()
  @IsString()
  religionId?: string // 종교 ID

  @IsOptional()
  @IsString()
  denominationId?: string // 종파 ID

  @IsOptional()
  @IsString()
  title?: string // 구체적 직함

  @IsOptional()
  @IsString()
  religion?: string // 종교 (레거시 별칭)

  @IsOptional()
  @IsString()
  denomination?: string // 종파 (레거시 별칭)

  @IsOptional()
  @IsString()
  rank?: string // 직급/지위 (레거시 별칭)

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 예술가 경력 생성 DTO
 */
export class CreateArtistCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (화가, 조각가 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string

  @IsOptional()
  @IsString()
  artField?: string // 작품 활동 분야

  @IsOptional()
  @IsString()
  genre?: string // 예술 장르

  @IsOptional()
  @IsString()
  artForm?: string // 예술 분야 (호환 별칭 → artField)

  @IsOptional()
  @IsString()
  style?: string // 스타일/장르 (호환 별칭 → genre)

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 언론인 경력 생성 DTO
 */
export class CreateMediaCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (기자, 앵커 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string // 언론사 ID

  @IsOptional()
  @IsString()
  department?: string // 부서 (정치부, 경제부 등)

  @IsOptional()
  @IsString()
  beat?: string // 담당 분야

  @IsOptional()
  @IsString()
  mediaType?: string // 매체 유형 (호환 별칭 → department)

  @IsOptional()
  @IsString()
  role?: string // 역할 (호환 별칭 → beat)

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 법조인 경력 생성 DTO
 */
export class CreateLegalCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (판사, 검사, 변호사)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string // 법원/검찰청/로펌 ID

  @IsOptional()
  @IsString()
  specialization?: string // 전문 분야

  @IsOptional()
  @IsString()
  courtLevel?: string // 법원 등급 (대법원, 고등법원 등)

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 의료인 경력 생성 DTO
 */
export class CreateMedicalCareerDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean

  @IsString()
  positionId!: string // 직급 ID (의사, 간호사 등)

  @IsOptional()
  @IsString()
  jobCategoryId?: string

  @IsOptional()
  @IsString()
  organizationId?: string // 병원 ID

  @IsOptional()
  @IsString()
  specialization?: string // 전문 분야

  @IsOptional()
  @IsString()
  department?: string // 진료과

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 학력 생성 DTO
 */
export class CreateEducationDto {
  @IsString()
  personId!: string

  @IsOptional()
  @IsString()
  timelineTitle?: string

  @IsString()
  organizationId!: string // 학교 ID

  @IsOptional()
  @IsString()
  educationType?: string // 학력 유형

  @IsOptional()
  @IsNumber()
  classNumber?: number // 기수 (육사 50기)

  @IsOptional()
  @IsString()
  degree?: string // 학위

  @IsOptional()
  @IsString()
  major?: string // 전공

  @IsOptional()
  @IsString()
  department?: string // 학과

  @IsOptional()
  @IsString()
  status?: string // 상태 (졸업, 수료, 중퇴)

  @IsOptional()
  @IsString()
  studentNumber?: string // 학번

  @IsOptional()
  @IsDateString()
  startDate?: string

  /** startDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  startDatePrecision?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string

  /** endDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  endDatePrecision?: string | null

  @IsOptional()
  @IsString()
  notes?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 수상/훈장 생성 DTO
 */
export class CreatePersonAwardDto {
  @IsString()
  personId!: string

  @IsString()
  awardName!: string // 수상명 (노벨 물리학상, 올림픽 금메달)

  @IsOptional()
  @IsString()
  category?: string // 분야 (물리학상, 100m 달리기)

  @IsOptional()
  @IsString()
  awardingBody?: string // 수여 기관

  @IsOptional()
  @IsDateString()
  awardDate?: string

  /** awardDate를 어디까지 아는가 — 'year'면 연도만, 'month'면 연·월까지 */
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  awardDatePrecision?: string | null

  @IsOptional()
  @IsString()
  description?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CareerImageDto)
  images?: CareerImageDto[]
}

/**
 * 국가원수/왕위 재임 기록 생성 DTO
 */
export class CreateGovernmentPositionTenureDto {
  @IsString()
  personId!: string

  /** 직위 종류 — 직위 정의를 주면 생략 가능(정의의 positionType을 쓴다) */
  @IsOptional()
  @IsString()
  positionType?: 'HEAD_OF_STATE' | 'HEAD_OF_GOVERNMENT' | 'DEPUTY_HEAD_OF_STATE' | 'HEIR_APPARENT' | 'REGENT' | 'CABINET_MINISTER' | 'VICE_MINISTER' | 'LEGISLATOR' | 'JUDICIARY' | 'LOCAL_GOVERNMENT' | 'SPECIAL_POSITION' | 'DIPLOMATIC_POST' | 'MILITARY_COMMANDER' | 'ROYAL_NOBLE_TITLE' | 'OTHER' // 직위 타입 (Prisma GovernmentPositionType 미러)

  /** 직위명 — positionDefinitionId가 있으면 생략(정의에서 표시), 기타 직접 입력 시 필수 */
  @IsOptional()
  @IsString()
  title?: string | null

  @IsOptional()
  @IsString()
  titleEn?: string | null // 영문 직위명 (기타 시에만)

  @IsOptional()
  @IsBoolean()
  showPositionInfo?: boolean // 사건 타임라인에 직책 정보 표시 여부

  @IsOptional()
  @IsString()
  countryId?: string // 현대 국가 ID

  @IsOptional()
  @IsString()
  historicalCountryId?: string // 역사적 국가 ID

  @IsOptional()
  @IsString()
  positionDefinitionId?: string // 직위 정의 ID (선택사항)

  // 아래 선택 필드들은 수정(Partial) 시 null = 명시적 해제, undefined = 변경 없음
  @IsOptional()
  @IsNumber()
  ordinal?: number | null // 대수 (제20대) — 공식 통산 대수, 없으면 null

  @IsOptional()
  @IsNumber()
  subTermNumber?: number | null // 기수 (1기, 2기 — 같은 대수 내 복수 임기 구분)

  /** 레거시 ISO 시작일. 구조화 startDateInfo가 오면 그쪽이 우선(BC·고대 가능) — 둘 중 하나는 필수 */
  @IsOptional()
  @IsDateString()
  startDate?: string // 취임일 (필수) — BC('-' 시작) 불가 (재임 모델에 era 컬럼 없음)

  /** 취임일 정밀도 — 'year'면 연도만 앎(월일은 01-01 관행 채움). 수정 시 null=해제(일 단위 복귀) */
  @IsOptional()
  @IsIn(['year', 'month', 'day'])
  startDatePrecision?: string | null

  /** 취임·즉위식 사건(Event 정본) 링크 — 수정 시 null=해제 */
  @IsOptional()
  @IsUUID()
  accessionEventId?: string | null

  @IsOptional()
  @IsDateString()
  endDate?: string | null // 퇴임일 — BC('-' 시작) 불가

  @IsOptional()
  @IsString()
  appointmentMethod?: 'DIRECT_ELECTION' | 'INDIRECT_ELECTION' | 'APPOINTMENT' | 'HEREDITARY' | 'COUP' | 'PARLIAMENTARY_ELECTION' | 'CONQUEST' | 'RESTORATION' | 'ELECTIVE_MONARCHY' | 'TREATY' | 'OTHER' | null

  /** 취임 경위 상세 서사 — appointmentMethod의 상세 쌍(endReasonDetail의 시작측 대칭) */
  @IsOptional()
  @IsString()
  appointmentDetail?: string | null

  @IsOptional()
  @IsString()
  endReason?: 'TERM_COMPLETED' | 'RESIGNATION' | 'ABDICATION' | 'SUCCESSION_TRANSFER' | 'REMOVAL' | 'IMPEACHMENT' | 'DEATH_IN_OFFICE' | 'OVERTHROWN' | 'WAR_DEFEAT' | 'STATE_DISSOLVED' | 'OTHER' | null

  @IsOptional()
  @IsString()
  endReasonDetail?: string | null

  @IsOptional()
  @IsString()
  notes?: string | null

  @IsOptional()
  @IsNumber()
  priority?: number

  /** 소속 행정부(Cabinet) ID — 이 각료/총독 재임이 속한 대표 행정부 */
  @IsOptional()
  @IsString()
  cabinetId?: string | null

  /** 다중 행정부(유임·개각 등 N:M CabinetMember) ID 목록 */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cabinetIds?: string[] | null

  /** 소속 중앙부처 ID — 이 재임이 실제 속한 국가별 부처 인스턴스 (예: 미국 국무부, 한국 외교부) */
  @IsOptional()
  @IsString()
  administrationDepartmentId?: string | null

  /** 소속 군사 사령부·부대 ID — 이 지휘관·참모 재임이 속한 부대 인스턴스 (예: OKW, 제1군, 제2기갑집단) */
  @IsOptional()
  @IsString()
  militaryUnitId?: string | null

  /** 재임 당시 정규화 군 계급 정본 ID (MilitaryRank) */
  @IsOptional()
  @IsString()
  militaryRankId?: string | null

  /** 사령부·부대 내 구조적 역할 구분 */
  @IsOptional()
  @IsIn([
    'COMMANDER',
    'DEPUTY_COMMANDER',
    'CHIEF_OF_STAFF',
    'STAFF',
    'COMMISSAR',
    'FOUNDER_MEMBER',
  ])
  militaryRoleKind?:
    | 'COMMANDER'
    | 'DEPUTY_COMMANDER'
    | 'CHIEF_OF_STAFF'
    | 'STAFF'
    | 'COMMISSAR'
    | 'FOUNDER_MEMBER'
    | null

  /** 재임 당시 계급·품계 표시 캐시 (예: 상급대장, 원수, 정1품) */
  @IsOptional()
  @IsString()
  rankTitle?: string | null

  /** 재임 당시 소속 정당·정파 ID */
  @IsOptional()
  @IsString()
  partyId?: string | null

  /** 당선된 선거 후보(ElectionCandidacy)와 연결 — 이 임기가 해당 선거로 시작된 경우 */
  @IsOptional()
  @IsString()
  electionCandidacyId?: string | null

  /** 의회의원(LEGISLATOR)일 때 소속 의회 원(Chamber) ID */
  @IsOptional()
  @IsString()
  chamberId?: string | null

  // ── 직위 보유 단일 모델 이행 3단계 — 재위만 받던 칸을 재임도 받는다(재위 = 군주직 재임) ──

  /** 구조화 시작 — era + 크기값 연/월/일. 있으면 startDate·startDatePrecision보다 우선 */
  @IsOptional()
  @ValidateNested()
  @Type(() => DateInfoDto)
  startDateInfo?: DateInfoDto | null

  /** 구조화 종료 — 있으면 endDate보다 우선 */
  @IsOptional()
  @ValidateNested()
  @Type(() => DateInfoDto)
  endDateInfo?: DateInfoDto | null

  /** 레거시 종료일 정밀도 — 생략하면 시작일 정밀도를 따른다 */
  @IsOptional()
  @IsIn(['year', 'month', 'day'])
  endDatePrecision?: string | null

  /** 재직명(왕호·교황명) — 루이 14세, 인노첸시오 3세 */
  @IsOptional()
  @IsString()
  regnalName?: string | null

  /** 왕조 내 순번 */
  @IsOptional()
  @IsNumber()
  dynastyOrdinal?: number | null
}

