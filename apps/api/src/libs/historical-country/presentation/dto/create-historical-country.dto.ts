import {
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsArray,
} from 'class-validator'
import { HistoricalStateType, Era, TransitionEventType, HistoricalEntityKind, TransitionScope } from '@prisma/client'

/**
 * 역사적 국가 생성 DTO
 */
export class CreateHistoricalCountryDto {
  /**
   * 국가명 (한글)
   * @example "조선"
   */
  @IsString()
  name!: string

  /**
   * 국가명 (영문, 선택)
   * @example "Joseon"
   */
  @IsOptional()
  @IsString()
  enName?: string

  /**
   * 국가명 유래 (어원·명칭 유래 설명)
   * @example "조선은 '아침이 밝다'는 뜻의 한자어에서 유래하였다."
   */
  @IsOptional()
  @IsString()
  nameOrigin?: string

  /**
   * 설명
   * @example "조선은 1392년부터 1897년까지 존재한 한국의 왕조입니다."
   */
  @IsOptional()
  @IsString()
  description?: string

  /**
   * 역사 서술 (자유 텍스트, 마크다운)
   */
  @IsOptional()
  @IsString()
  history?: string

  /**
   * 건국 배경 서술 (누가·어떻게 세웠는지)
   */
  @IsOptional()
  @IsString()
  foundingNote?: string

  /**
   * 멸망 배경 서술 (누구에게·어떻게 망했는지)
   */
  @IsOptional()
  @IsString()
  dissolutionNote?: string

  /**
   * 썸네일 URL
   * @example "https://example.com/joseon.jpg"
   */
  @IsOptional()
  @IsString()
  thumbnailUrl?: string

  /**
   * 존속 시작 기원 (기원전/기원후)
   * @example "AD"
   */
  @IsOptional()
  @IsEnum(Era)
  startEra?: Era

  /**
   * 존속 시작 연도
   * @example 1392
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  startYear?: number

  /**
   * 존속 시작 월 (1~12)
   * @example 7
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  startMonth?: number

  /**
   * 존속 시작 일 (1~31)
   * @example 17
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  startDay?: number

  /**
   * 존속 종료 기원 (기원전/기원후)
   * @example "AD"
   */
  @IsOptional()
  @IsEnum(Era)
  endEra?: Era

  /**
   * 존속 종료 연도
   * @example 1897
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  endYear?: number

  /**
   * 존속 종료 월 (1~12)
   * @example 10
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  endMonth?: number

  /**
   * 존속 종료 일 (1~31)
   * @example 12
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  endDay?: number

  /**
   * 국가 형태
   * @example "KINGDOM"
   */
  @IsEnum(HistoricalStateType)
  stateType!: HistoricalStateType

  /**
   * 정치체 성격: 주권 국가(STATE) / 정권(REGIME) / 시대(PERIOD). 선택 시 필터·라벨에 사용
   * @example "STATE"
   */
  @IsOptional()
  @IsEnum(HistoricalEntityKind)
  entityKind?: HistoricalEntityKind | null

  /**
   * 연결할 현대 국가 ID 목록 (선택, 여러 개 가능)
   * @example ["country-uuid-1", "country-uuid-2"]
   */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  parentModernCountryIds?: string[]

  /**
   * 후임 역사적 국가 ID 목록 — 이 국가가 끝난 뒤 이어진 나라. 이름은 parent지만 상위국(소속·종주국)이 아니다: 상위국은 소속(Membership)으로 따로 둔다. 예: 고려 → 조선 시 고려가 [조선] 설정
   * @example ["historical-country-uuid-1"]
   */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  parentHistoricalCountryIds?: string[]

  /**
   * 후임 설정 시 변천 유형 (후임이 1개 이상일 때 사용)
   */
  @IsOptional()
  @IsEnum(TransitionEventType)
  transitionEventType?: TransitionEventType

  /**
   * 후임 설정 시 전환 성격: 국가 교체(STATE_SUCCESSION) vs 정권 교체(REGIME_CHANGE)
   */
  @IsOptional()
  @IsEnum(TransitionScope)
  transitionScope?: TransitionScope | null
}
