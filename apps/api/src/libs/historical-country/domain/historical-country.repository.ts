import { HistoricalCountry } from './historical-country.entity'
import { HistoricalStateType, Era, TransitionEventType, HistoricalEntityKind, TransitionScope } from '@prisma/client'

/**
 * 역사적 국가 목록 조회 필터
 */
export interface HistoricalCountryListFilter {
  entityKind?: HistoricalEntityKind | null
  stateType?: HistoricalStateType | null
}

/**
 * 역사적 국가 생성 데이터
 */
export interface CreateHistoricalCountryData {
  name: string
  enName?: string
  nameOrigin?: string
  description?: string
  history?: string
  foundingNote?: string
  dissolutionNote?: string
  thumbnailUrl?: string
  startEra?: Era
  startYear?: number
  startMonth?: number
  startDay?: number
  endEra?: Era
  endYear?: number
  endMonth?: number
  endDay?: number
  stateType: HistoricalStateType
  entityKind?: HistoricalEntityKind | null
  parentModernCountryIds?: string[] // 현대 국가 ID 배열
  /** 후임 역사적 국가(이 국가가 이어간 국가) — 이름은 parent지만 상위국이 아니다. 예: 고려 → 조선 시 고려에 [조선] */
  parentHistoricalCountryIds?: string[]
  /** 후임 설정 시 변천 유형 (날짜는 후임 국가의 존속 시작 시점 참조) */
  transitionEventType?: TransitionEventType
  /** 후임 설정 시 전환 성격: 국가 교체 vs 정권 교체 */
  transitionScope?: TransitionScope | null
  accountId?: string // 등록 계정 (개인 정보 플랫폼)
}

/**
 * 역사적 국가 수정 데이터
 */
export interface UpdateHistoricalCountryData {
  name?: string
  enName?: string | null
  nameOrigin?: string | null
  description?: string | null
  history?: string | null
  foundingNote?: string | null
  dissolutionNote?: string | null
  thumbnailUrl?: string | null
  startEra?: Era | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: Era | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  stateType?: HistoricalStateType
  entityKind?: HistoricalEntityKind | null
  parentModernCountryIds?: string[] // 현대 국가 ID 배열
  parentHistoricalCountryIds?: string[] // 후임 ID 배열 — 이름은 parent지만 상위국(소속)이 아니라 뒤를 이은 나라다
  transitionEventType?: TransitionEventType
  transitionScope?: TransitionScope | null
}

/**
 * 역사적 국가 Repository 인터페이스
 */
export interface IHistoricalCountryRepository {
  /**
   * 역사적 국가 목록 조회 (accountId 있으면 해당 계정 소유만, filter로 entityKind/stateType 필터 가능)
   */
  findAll(accountId?: string, filter?: HistoricalCountryListFilter): Promise<HistoricalCountry[]>

  /**
   * ID로 역사적 국가 조회 (accountId 있으면 해당 계정 소유만)
   */
  findById(id: string, accountId?: string): Promise<HistoricalCountry | null>

  /**
   * 여러 ID 중 accountId 소유인 것만 조회 (배치 조회 권한 필터용)
   */
  findManyByIdsWithAccount(ids: string[], accountId: string): Promise<HistoricalCountry[]>

  /**
   * 역사적 국가에 연결된 현대 국가 ID 목록 조회
   */
  findModernCountryIdsByHistoricalCountryId(id: string): Promise<string[]>

  /**
   * 역사적 국가가 멤버로 소속된 상위 역사적 국가 ID 목록 조회
   */
  findParentHistoricalCountryIdsByMemberId(memberCountryId: string): Promise<string[]>

  /**
   * 이 국가(전임)의 변천 이벤트 유형 조회 (후임 transition 1건 기준)
   */
  findTransitionEventTypeByPredecessorId(predecessorId: string): Promise<TransitionEventType | null>

  /**
   * 이 국가(전임)의 변천 이벤트 유형 및 전환 성격 조회 (후임 transition 1건 기준)
   */
  findTransitionMetaByPredecessorId(
    predecessorId: string,
  ): Promise<{ eventType: TransitionEventType; transitionScope: TransitionScope | null } | null>

  /**
   * 역사적 국가 생성 (data.accountId 또는 별도 accountId 사용)
   */
  create(data: CreateHistoricalCountryData): Promise<HistoricalCountry>

  /**
   * 역사적 국가 수정
   */
  update(
    id: string,
    data: UpdateHistoricalCountryData,
  ): Promise<HistoricalCountry>

  /**
   * 역사적 국가 삭제
   */
  delete(id: string): Promise<void>
}
