import { useCallback, useMemo } from 'react'

import { eventKeys } from '@/shared/api/event-query-keys'
import {
  queryOptions,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'

import { type EventCountryRole, isArmedConflictType } from '@/entities/event/model'
import { type NormalizedMilitaryEventResponse } from '@/features/event-create/lib'
import {
  type EventSide,
  listEventSideUnits,
  listEventSideWeapons,
} from '@/shared/api/event-sides'
import type { EventSeriesContext } from '@/shared/api/event-series'
import {
  type EventAccession,
  type EventOrganization,
  type EventPoliticalParty,
  getEventById,
} from '@/shared/api/events'
import { listEventObservations, type StructuredPoint } from '@/shared/api/evidence'

/**
 * SDK가 Primitive<>로 래핑되면서 EventResponseDto의 다수 중첩 필드 타입이
 * `any`로 풀린다. detail 페이지가 실제로 다루는 모양을 단일 정본 타입으로
 * 명시한다(EventResponseDto와 별도 — extends 하지 않는다, intersection으로
 * any를 덮지 못하기 때문).
 */
export interface EventDetailPerson {
  id: string
  personId: string
  role?: string | null
  note?: string | null
  /** 참여 자격 현대국 */
  countryId?: string | null
  /** 참여 자격 역사국 */
  historicalCountryId?: string | null
  /** 참여 자격 국가 표시명(역사국 우선) */
  participationCountryName?: string | null
  /** 사건 당시 직위 — 재임·재위 기록에서 서버가 파생(최대 2개) */
  officesAtEvent?: string[]
  /** 생몰년 밖 사건이면 안내 문구(표시만) */
  lifespanWarning?: string | null
  /** 이 사건에서 사망·전사·처형된 경우 서버가 내려주는 배지 정보 */
  deathAtEvent?: {
    label: string
    dateLabel: string | null
    cause: string | null
    /** 사건 때문에 숨졌나(전사·처형·피살·자결) — false면 기간 중 별세(병사·자연사). 낙관 갱신 행엔 없을 수 있다 */
    violent?: boolean
  } | null
  /** 진영(D1) */
  sideId?: string | null
  person?: {
    id: string
    name?: string | null
    surname?: string | null
    middleName?: string | null
    profileImageUrl?: string | null
    /** 개인 이름 표시 순서 오버라이드 (korean=성→이름, western=이름→성) */
    nameDisplayOrder?: string | null
    /** 소속 국가 기본 이름 표시 순서 — 개인 오버라이드 없을 때 사용 */
    country?: { defaultNameDisplayOrder?: string | null } | null
  } | null
}

export interface EventDetailImage {
  id: string
  imageUrl: string
  caption?: string
  source?: string
  order: number
  isPrimary: boolean
}

export interface EventDetailSection {
  id: string
  title: string
  content: string
  order: number
  sectionType: string
  /** 이 단락이 서술하는 하위 사건(D2) */
  subjectEventId?: string | null
}

/**
 * 참여국 한 줄. `role`/`roleDescription`은 서버가 늘 내려주던 값인데 이 타입이
 * 받지 않아 화면 직전에 버려지고 있었다(그래서 시드가 채운 역할 10종이 한 번도
 * 보이지 않았다).
 */
export interface EventDetailCountryRef {
  id: string
  name: string
  flagEmoji?: string
  role?: EventCountryRole | null
  roleDescription?: string | null
  note?: string | null
  sortOrder?: number
  /** 참여국 줄 id — 진영 소속·측정값(EVENT_PARTICIPANT)의 대상. 위 id는 국가 id다 */
  participantId?: string | null
  /** 진영(D1) */
  sideId?: string | null
  participation?: 'FULL' | 'LIMITED' | 'INDIRECT' | 'NON_COMBATANT' | null
  join?: StructuredPoint | null
  joinReason?: string | null
  withdraw?: StructuredPoint | null
  withdrawReason?: string | null
}

export interface EventDetailHistoricalCountryRef {
  id: string
  name: string
  role?: EventCountryRole | null
  roleDescription?: string | null
  note?: string | null
  sortOrder?: number
  /** 존속 기간 밖 사건이면 안내 문구(표시만, 건국·멸망 역할 제외) */
  existenceWarning?: string | null
  /** 참여국 줄 id — 진영 소속·측정값(EVENT_PARTICIPANT)의 대상. 위 id는 국가 id다 */
  participantId?: string | null
  /** 진영(D1) */
  sideId?: string | null
  participation?: 'FULL' | 'LIMITED' | 'INDIRECT' | 'NON_COMBATANT' | null
  join?: StructuredPoint | null
  joinReason?: string | null
  withdraw?: StructuredPoint | null
  withdrawReason?: string | null
}

/** 편을 바꿔 생긴 뒷줄 — participantId가 이 줄의 id */
export interface EventDetailCountrySwitch {
  countryId: string | null
  historicalCountryId: string | null
  name: string
  flagEmoji?: string | null
  role?: EventCountryRole | null
  participantId: string | null
  sideId: string | null
  sideName?: string | null
  sideColor?: string | null
  participation?: 'FULL' | 'LIMITED' | 'INDIRECT' | 'NON_COMBATANT' | null
  join?: StructuredPoint | null
  joinReason?: string | null
  withdraw?: StructuredPoint | null
  withdrawReason?: string | null
}

export interface EventDetailTreatySignatory {
  participationType: 'SIGNATORY' | 'GUARANTOR' | 'MEDIATOR' | 'RATIFIER' | 'OBSERVER'
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  personId: string | null
  personName: string | null
  tenureId?: string | null
  roleLabel?: string | null
}

export interface EventDetailTreatyTerm {
  id: string
  order: number
  title: string | null
  excerpt: string
  isSecret: boolean
}

export interface EventDetailFoundedPoliticalSystem {
  id: string
  name: string | null
  governmentForm: string | null
  legislatureType: string | null
  startEra: string | null
  startYear: number | null
  endEra: string | null
  endYear: number | null
  isCurrent: boolean
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  constitutionLaw: { id: string; name: string } | null
}
export interface EventDetailTreaty {
  /** TreatyEventLink 행 id — 연결 해제에 쓴다 */
  linkId: string
  linkType: 'SIGNING' | 'RATIFICATION' | 'VIOLATION' | 'RELATED'
  linkNote?: string | null
  id: string
  name: string
  alias?: string | null
  type: string
  signDate?: string | null
  location?: string | null
  summary?: string | null
  signatoryCount: number
  termCount: number
  /** 수명 — 체결(signDate) → 발효 → 만료 / 파기 */
  effectiveDate?: string | null
  expiryDate?: string | null
  violationDate?: string | null
  violationReason?: string | null
  /** 서명국 미리보기(앞 12곳) — 전체 수는 signatoryCount */
  signatories?: EventDetailTreatySignatory[]
  /** 조항 미리보기(앞 3개, 본문 발췌) — 전체 수는 termCount */
  termsPreview?: EventDetailTreatyTerm[]
}

export interface EventDetailCabinetEvent {
  id: string
  cabinetId: string
  role: 'ORIGIN' | 'PARTY' | 'MEDIATOR' | 'AFFECTED' | null
  note: string | null
  cabinet: Record<string, unknown>
}

export interface EventDetailWarDeclaration {
  id: string
  kind: string
  title: string | null
  displayTitle: string
  casusBelli: string | null
  summary: string | null
  declaredDate: string | null
  declaredEra: string | null
  declaredYear: number | null
  declaredMonth: number | null
  declaredDay: number | null
  declaredPrecision: string | null
  severanceEra?: string | null
  severanceYear?: number | null
  severanceMonth?: number | null
  severanceDay?: number | null
  declaringCountryId: string | null
  declaringHistoricalCountryId: string | null
  declaringCountryName: string
  declaringFlagEmoji: string | null
  targetCountryId: string | null
  targetHistoricalCountryId: string | null
  targetCountryName: string
  targetFlagEmoji: string | null
  cabinet: { id: string; name: string | null } | null
  decidedByPerson: { id: string; displayName: string } | null
  decidedByTenureTitle: string | null
  approvedChamber: { id: string; name: string } | null
  yeas: number | null
  nays: number | null
  abstentions: number | null
  warEvent: { id: string; title: string } | null
  ultimatumEvent?: { id: string; title: string } | null
  terminationKind: string | null
  endedEra: string | null
  endedYear: number | null
  endedMonth: number | null
  endedDay: number | null
  peaceTreaty: { id: string; name: string } | null
}

export interface EventDetail {
  id: string
  title: string
  /** 부제 · 이칭·작전명 — 사건명을 짧게 유지하고 통칭·작전명·핵심 의의를 한 줄로 기록 */
  subtitle?: string | null
  /** 원어 사건명 — Siebenjähriger Krieg · 壬辰倭亂 */
  originalTitle?: string | null
  /** 원 사료 역법·원문 날짜 — 구조화 날짜(startDate)는 그레고리력 환산값 */
  startCalendar?: import('@/entities/event/model/calendar-system').CalendarSystem | null
  startDateOriginal?: string | null
  endCalendar?: import('@/entities/event/model/calendar-system').CalendarSystem | null
  endDateOriginal?: string | null
  description?: string | null
  /** 휴지통에 있으면 지운 시각(ISO) — 상세는 휴지통 띠를 두고 본문을 잠근다 */
  deletedAt?: string | null
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
  location?: string | null
  /** 대표 위치 좌표(WGS84) — 위치 선택 지도에서 고른 한 점. 위도·경도는 짝으로만 있다 */
  locationLatitude?: number | null
  locationLongitude?: number | null
  /** 위치 메모 — 장소 이름(location)과 따로 두는 설명 */
  locationNote?: string | null
  /** 상위 사건의 국면에 손으로 넣은 것 — 비면 날짜로 자동 배정 */
  phaseId?: string | null
  /** 이 사건(묶음)의 국면 — 사건이 아니라 구획(목차). 상세와 직속 상위에서만 실린다 */
  phases?: import('./components/event-phase.lib').EventPhase[]
  /** 분야 — 무엇에 관한 일인가(entities/event/model/event-domain.ts) */
  domain?: import('@/entities/event/model/event-domain').EventDomainKey
  background?: string | null
  aftermath?: string | null
  keywords?: string[] | null
  parentEventId?: string | null
  /** 소속 정기 회의·행사 시리즈 (예: 아세안 정상회의, APEC 정상회의, 쿼드 정상회의) */
  seriesId?: string | null
  seriesEdition?: number | null
  seriesEditionLabel?: string | null
  seriesContext?: EventSeriesContext | null
  /** 사건 종류 — 단일/묶음. 규칙은 features/event-hierarchy/model/event-kind.ts */
  kind?: 'SINGLE' | 'COLLECTION'
  /** 세부 분야(선택) — 분야의 2단계이자 붙는 기록을 정한다. 정의는 entities/event/model/event-type-registry.ts */
  type?: import('@/entities/event/model/event-type-registry').EventTypeKey | null
  parentEvent?: EventDetail
  /**
   * 주 상위와의 연결 사유(EventHierarchyReason — 쌍 this↔parentEventId). 상세에만 실림.
   * 쓰기는 patch.parentLinkReasons 부분 업서트(이 사건이 자식인 쌍).
   */
  parentLinkReason?: string | null
  childEvents?: EventDetail[]
  /**
   * 쌍 스코프 연결 사유 — childEvents/extraChildren 원소로 실릴 때 (그 자식↔이 사건) 링크의
   * 사유. 사건 자체 속성이 아니라 부모-자식 쌍의 주석이라 목록 원소에서만 채워진다.
   */
  reason?: string | null
  /**
   * 추가 상위(EventParentLink) — 주 상위 외 다중 상위. 서버가 소프트삭제 부모를
   * 걸러 연결 오래된 순으로 내려준다. 쓰기는 patch.extraParentEventIds 전체목록 규약.
   * reason=쌍 연결 사유(patch.parentLinkReasons로 편집).
   */
  extraParents?: Array<{ id: string; title: string; reason?: string | null }>
  /** 추가 하위(역방향 엣지) — 읽기전용 표시용. 편집은 자식 사건 쪽에서만. reason=쌍 연결 사유(읽기전용). */
  extraChildren?: Array<{
    id: string
    title: string
    reason?: string | null
    startDate?: string | null
    startDatePrecision?: string | null
    endDate?: string | null
    endDatePrecision?: string | null
  }>
  cityId?: string | null
  administrativeDivisionId?: string | null
  historicalCountryId?: string | null
  eventSections?: EventDetailSection[]
  eventImages?: EventDetailImage[]
  thumbnail?: string | null
  relatedCountryIds?: string[]
  relatedHistoricalCountryIds?: string[]
  relatedCountries?: EventDetailCountryRef[]
  relatedHistoricalCountries?: EventDetailHistoricalCountryRef[]
  /**
   * 편을 바꿔 생긴 같은 나라의 뒷줄 — 목록(위 두 배열)엔 나라당 첫 줄만 온다.
   * (예: 이탈리아 왕국 — 추축국 줄은 relatedHistoricalCountries, 1943.10~ 연합국 편 줄은 여기)
   */
  countrySwitches?: EventDetailCountrySwitch[]
  /** 이 사건에서 체결·비준·파기된 조약 */
  treaties?: EventDetailTreaty[]
  /** 이 사건을 서사로 가진 선거 — 결과는 GET /elections/:id가 정본 */
  elections?: Array<{
    id: string
    name: string
    pollDate: string | null
    electionType?: string | null
    totalSeats?: number | null
    voterTurnoutPercent?: number | null
    countryId?: string | null
    historicalCountryId?: string | null
  }>
  /** 이 사건으로 출범·전환된 헌정 체제 */
  politicalSystemsFounded?: EventDetailFoundedPoliticalSystem[]
  /** 이 사건을 보조 서사로 삼는 국가 선전포고·개전 정본 목록 */
  warDeclarations?: EventDetailWarDeclaration[]
  /** 이 사건(최후통첩 등)을 선행 원인으로 삼은 국가 선전포고·개전 정본 목록 */
  warDeclarationsFromUltimatum?: Array<{
    id: string
    kind: string
    displayTitle: string
    casusBelli: string | null
    declaredEra: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaringCountryId: string | null
    declaringHistoricalCountryId: string | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryId: string | null
    targetHistoricalCountryId: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
    warEvent: { id: string; title: string } | null
    narrativeEventId: string | null
    narrativeEventTitle: string | null
  }>
  /** 이 전쟁(WAR)에 귀속된 국가 선전포고·개전 정본 목록 */
  warDeclarationsInWar?: Array<{
    id: string
    kind: string
    displayTitle: string
    casusBelli: string | null
    declaredDate: string | null
    declaredEra: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaredPrecision: string | null
    declaringCountryId: string | null
    declaringHistoricalCountryId: string | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryId: string | null
    targetHistoricalCountryId: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
    decidedByPerson?: { id: string; displayName: string } | null
    decidedByTenureTitle?: string | null
    approvedChamber?: { id: string; name: string } | null
    yeas?: number | null
    nays?: number | null
    ultimatumEvent?: { id: string; title: string } | null
    narrativeEventId: string | null
    narrativeEventTitle: string | null
    terminationKind?: string | null
    endedEra?: string | null
    endedYear?: number | null
    endedMonth?: number | null
    endedDay?: number | null
    peaceTreaty?: { id: string; name: string } | null
  }>
  /** 이 사건으로 시작된 재임·재위(취임·즉위) */
  accessions?: EventAccession[]
  /** 관련 조직·기업 — 기업이면 최신 주가 1점 */
  organizations?: EventOrganization[]
  /** 관련 정당 — 정본 PoliticalParty 직접 연결 */
  politicalParties?: EventPoliticalParty[]
  relatedPersons?: EventDetailPerson[]
  /**
   * 작전 정보 — 서버 응답에 런타임 전용으로 실려온다(SDK 타입엔 없어 @ts-ignore로 주입됨).
   * 진영·사상자는 여기 없다: 진영 = `sides`, 병력·사상자 = 측정값(GET /events/:id/observations).
   */
  militaryEvent?: NormalizedMilitaryEventResponse | null
  /** 진영(D1) — 소속 참여자 포함 */
  sides?: EventSide[]
  warCost?: string | null
  cabinetEvents?: EventDetailCabinetEvent[]
  createdAt?: string
  updatedAt?: string
}

/**
 * 사건 상세 데이터 + 표시 가능한 모듈 키 목록을 한 번에 돌려준다.
 *
 * `enabledModules`는 응답 페이로드의 존재 여부만으로 판정 — 카테고리 메타에
 * 의존하지 않는다(카테고리 → 모듈 매핑을 스키마화하는 건 후속 사이클).
 */
export type EventDetailModuleKey =
  | 'sides'
  | 'metrics'
  | 'military-details'
  | 'cabinets'

/** 사건 캐시 키 — 단일 팩토리는 shared/api/event-query-keys (기존 import 경로 호환용 re-export). */
export { eventKeys }

/** 사건 측정값 쿼리 — 수치 모듈·사실 장부·비교 차트가 같은 캐시를 쓴다 */
export function eventObservationsQueryOptions(eventId: string) {
  return queryOptions({
    queryKey: eventKeys.observations(eventId),
    queryFn: () => listEventObservations(eventId),
    staleTime: 30_000,
  })
}

/**
 * 사건 상세 쿼리 옵션 — useSuspenseQuery뿐 아니라 prefetchQuery/ensureQueryData
 * (라우트 로더·hover prefetch 등)에서도 그대로 재사용 가능한 단일 정의.
 */
export function eventDetailQueryOptions(eventId: string) {
  return queryOptions({
    queryKey: eventKeys.detail(eventId),
    queryFn: () => getEventById(eventId) as unknown as Promise<EventDetail>,
    staleTime: 30_000,
  })
}

export interface UseEventDetailResult {
  event: EventDetail
  enabledModules: EventDetailModuleKey[]
  filledModuleCount: number
}

/**
 * 사건 상세 + `수치·전력` 탭의 활성 모듈 키.
 *
 * 진영 자체(생성·이름·승패·국가/인물 배정)와 관련 행정부(내각)는 `참여` 탭으로 일원화되었으며,
 * 여기서 판정하는 모듈은 오직 정량 수치(`metrics`), 전투서열·병기·교리(`sides`), 작전 정보(`military-details`)만 다룬다.
 */
export function useEventDetail(eventId: string): UseEventDetailResult {
  const { data: event } = useSuspenseQuery(eventDetailQueryOptions(eventId))

  const sides = event.sides ?? []
  const sideCount = sides.length
  const hasSideDoctrine = sides.some((side) =>
    Boolean(
      side.objective?.trim() ||
        side.strategy?.trim() ||
        side.tactics?.trim() ||
        side.intelligence?.trim() ||
        side.logistics?.trim(),
    ),
  )

  const { data: observations } = useQuery(eventObservationsQueryOptions(eventId))
  const observationCount = observations?.length ?? 0

  const { data: sideUnits } = useQuery({
    queryKey: eventKeys.sideUnits(eventId),
    queryFn: () => listEventSideUnits(eventId),
    enabled: sideCount > 0,
    staleTime: 30_000,
  })
  const { data: sideWeapons } = useQuery({
    queryKey: eventKeys.sideWeapons(eventId),
    queryFn: () => listEventSideWeapons(eventId),
    enabled: sideCount > 0,
    staleTime: 30_000,
  })

  const sideUnitCount = sideUnits?.length ?? 0
  const sideWeaponCount = sideWeapons?.length ?? 0
  const hasSideForcesData = sideUnitCount > 0 || sideWeaponCount > 0 || hasSideDoctrine
  const hasMilitaryDetails = Boolean(event.militaryEvent?.militaryDetails)
  const isMilitaryDomain = event.domain === 'MILITARY'
  const isArmedConflict = isArmedConflictType(event.type)

  const enabledModules = useMemo<EventDetailModuleKey[]>(() => {
    const keys: EventDetailModuleKey[] = []
    if (observationCount > 0 || (sideCount > 0 && (isMilitaryDomain || isArmedConflict))) {
      keys.push('metrics')
    }
    if (hasSideForcesData || (sideCount > 0 && (isMilitaryDomain || isArmedConflict))) {
      keys.push('sides')
    }
    if (hasMilitaryDetails) {
      keys.push('military-details')
    }
    return keys
  }, [observationCount, sideCount, isMilitaryDomain, isArmedConflict, hasSideForcesData, hasMilitaryDetails])

  const filledModuleCount =
    (observationCount > 0 ? 1 : 0) +
    (hasSideForcesData ? 1 : 0) +
    (hasMilitaryDetails ? 1 : 0)

  return { event, enabledModules, filledModuleCount }
}

/**
 * 사건 상세를 *미리* 캐시에 적재하는 prefetch 핸들러를 돌려준다. 상세로 가는 링크의
 * hover/focus에 붙이면 클릭 시점엔 데이터가 이미 따뜻해져 즉시 렌더된다.
 *
 * `prefetchQuery`는 staleTime(30s) 내 캐시가 있으면 자동 no-op이라 hover 반복도 안전.
 * 전역 QueryClient가 retry:false라 404 같은 실패도 조용히 끝난다(콘솔 경고만).
 */
export function usePrefetchEventDetail(): (
  eventId: string | null | undefined,
) => void {
  const queryClient = useQueryClient()
  return useCallback(
    (eventId: string | null | undefined) => {
      if (!eventId) return
      void queryClient.prefetchQuery(eventDetailQueryOptions(eventId))
    },
    [queryClient],
  )
}
