/** 사건 상세에 딸린 기록 — 수치, 영토 이전, 병기, 기관, 맥락, 댓글, AI 제안 */
import type {
  EventFormAssistMilitaryUnit,
  EventFormAssistParticipant,
  EventFormAssistPerson,
  EventFormAssistRelatedEvent,
  EventRelationDirection,
  EventRelationType,
} from './types'

type EraKey = 'BC' | 'AD'

export interface MetricDefinition {
  key: string
  name: string
  domain: string
  valueKind: 'COUNT' | 'MONEY' | 'RATIO' | 'INDEX' | 'MEASURE'
  unit: string | null
  definition: string | null
  dimension?: string | null
}

export type ObservationSubjectType =
  | 'EVENT'
  | 'EVENT_SIDE'
  | 'EVENT_PARTICIPANT'
  | 'EVENT_SIDE_UNIT'

/** 숫자는 자릿수를 지키려고 글자로 오간다 */
export interface EventObservation {
  id: string
  subjectType: ObservationSubjectType
  subjectId: string
  metric: MetricDefinition
  value: string | null
  low: string | null
  high: string | null
  approx: boolean
  atLeast: boolean
  qualifier: string | null
  currency: { code: string; name: string; symbol: string } | null
  note: string | null
  sortOrder: number
  estimateRole: 'PREFERRED' | 'ALTERNATIVE' | 'DISPUTED' | null
  citations: {
    id: string
    source: { id: string; kind: string; title: string; url: string | null }
  }[]
}

export interface ObservationValueInput {
  value: string | null
  low: string | null
  high: string | null
  approx: boolean
  atLeast: boolean
  qualifier: string | null
}

export type TerritoryMethod =
  | 'PARTITION'
  | 'CESSION'
  | 'ANNEXATION'
  | 'EXCHANGE'
  | 'PURCHASE'
  | 'OCCUPATION'
  | 'RETROCESSION'
  | 'LEASE'
  | 'OTHER'

export interface TerritoryParty {
  countryId: string | null
  historicalCountryId: string | null
  name: string | null
}

export interface TerritoryTransfer {
  id: string
  from: TerritoryParty
  to: TerritoryParty
  regionName: string
  method: TerritoryMethod
  areaKm2: number | null
  population: number | null
  treaty: { id: string; name: string; signDate: string | null } | null
  effectiveEra: EraKey | null
  effectiveYear: number | null
  effectiveMonth: number | null
  effectiveDay: number | null
  geometry: unknown
  note: string | null
}

/** 목록을 통째로 보낸다 — 빠진 줄은 서버가 지운다 */
export interface TerritoryTransferInput {
  id?: string
  fromCountryId: string | null
  fromHistoricalCountryId: string | null
  fromName: string | null
  toCountryId: string | null
  toHistoricalCountryId: string | null
  toName: string | null
  regionName: string
  method: TerritoryMethod
  areaKm2: number | null
  population: number | null
  treatyId: string | null
  effectiveEra: EraKey | null
  effectiveYear: number | null
  effectiveMonth: number | null
  effectiveDay: number | null
  geometry: unknown
  note: string | null
}

export type WeaponKind = 'WEAPON' | 'GROUND_VEHICLE' | 'AIRCRAFT' | 'NAVAL_VESSEL'

export interface SideWeapon {
  id: string
  sideId: string
  deployedUnitId: string | null
  deployedUnitName: string | null
  kind: WeaponKind
  itemId: string
  name: string
  categoryLabel: string | null
  countryName: string | null
  manufacturerName: string | null
  quantity: number | null
  lost: number | null
  role: string | null
  note: string | null
}

export interface SideWeaponInput {
  kind: WeaponKind
  itemId: string
  deployedUnitId: string | null
  quantity: number | null
  lost: number | null
  role: string | null
  note: string | null
}

/** 병기 목록의 한 줄 — GET /weapons */
export interface WeaponCatalogItem {
  id: string
  kind: WeaponKind
  name: string
  category: string | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  introducedYear: number | null
  retiredYear: number | null
  imageUrl: string | null
}

export interface EventContextLink {
  id: string
  domain: string
  entityId: string
  title: string
  subtitle: string | null
  role: string
  sideName: string | null
  note: string | null
}

export type AgencyRole =
  | 'ISSUER'
  | 'RECIPIENT'
  | 'PRINCIPAL'
  | 'PARTICIPANT'
  | 'OTHER'

/** 부처나 사령부 하나 — 나라가 함께 온다 */
export interface AgencyItem {
  id: string
  name: string
  nameLocal?: string | null
  abbreviation?: string | null
  country?: { id: string; name: string } | null
  historicalCountry?: { id: string; name: string } | null
}

export interface EventDepartmentLink {
  id: string
  role: AgencyRole
  roleDescription: string | null
  department: AgencyItem | null
  militaryUnit: AgencyItem | null
}

export interface CommentItem {
  id: string
  content: string
  authorName: string
  authorAvatarUrl: string | null
  createdAt: string
  canDelete: boolean
}

export interface EventPhaseItem {
  id: string
  title: string
  description?: string | null
  order: number
  startEra?: EraKey | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: EraKey | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
}

export type EventPhaseInput = Omit<EventPhaseItem, 'id' | 'order'> & {
  id?: string
}

/** AI가 나눠 본 국면 */
export type SuggestedEventPhase = Omit<EventPhaseItem, 'id' | 'order'>

export interface EventLinkCandidate {
  id: string
  title: string
  subtitle: string | null
  startDate: string | null
  startDatePrecision: string | null
  startEra: EraKey | null
  startYear: number | null
  kind: 'SINGLE' | 'COLLECTION'
  parentEventId: string | null
  parentEventTitle: string | null
}

export interface EventCausalMatch {
  id: string
  title: string
  dateLabel: string | null
}

export interface EventCausalSuggestion {
  key: string
  side: 'BEFORE' | 'AFTER'
  relationType: EventRelationType
  direction: EventRelationDirection
  title: string
  /** 기원전은 음수 */
  year: number | null
  reason: string
  /** 이미 등록된 사건이면 채워진다 */
  match: EventCausalMatch | null
  possibleMatches: EventCausalMatch[]
}

export interface EventCausalLinksResponse {
  suggestions: EventCausalSuggestion[]
  fallbackNotice: string | null
  errorDetail: string | null
}

export interface EventGapFillResponse {
  subtitle: string | null
  description?: string | null
  location: {
    location: string
    locationNote: string | null
    latitude: number | null
    longitude: number | null
  } | null
  keywords: string[]
  participants: EventFormAssistParticipant[]
  persons: EventFormAssistPerson[]
  organizations: {
    id: string
    name: string
    role: string
    side: 'A' | 'B' | 'C' | 'D' | null
    isPoliticalParty: boolean
  }[]
  militaryUnits?: EventFormAssistMilitaryUnit[]
  parentEvent: { id: string; title: string } | null
  relatedEvents: EventFormAssistRelatedEvent[]
  isEmpty: boolean
  fallbackNotice: string | null
  errorDetail: string | null
}

interface AiAnswerNotice {
  fallbackNotice: string | null
  errorDetail: string | null
}

/** AI가 찾은 넘어간 땅 — POST /ai/assist/event-territory */
export interface EventTerritoryAssistResponse extends AiAnswerNotice {
  suggestions: {
    suggestionKey: string
    from: TerritoryParty
    to: TerritoryParty
    regionName: string
    method: TerritoryMethod
    areaKm2: number | null
    population: number | null
    treatyId: string | null
    note: string | null
  }[]
}

/** AI가 찾은 병력과 피해 — POST /ai/assist/event-metrics */
export interface EventMetricsAssistResponse extends AiAnswerNotice {
  suggestions: (ObservationValueInput & {
    suggestionKey: string
    subjectType: ObservationSubjectType
    subjectId: string
    subjectLabel: string
    metricKey: string
    metricName: string
    unit: string | null
    startEra: EraKey
    startYear: number | null
  })[]
}

export type DoctrineField =
  | 'objective'
  | 'strategy'
  | 'tactics'
  | 'intelligence'
  | 'logistics'

/** AI가 쓴 진영별 목표와 전략 — POST /ai/assist/event-doctrine */
export interface EventDoctrineAssistResponse extends AiAnswerNotice {
  sides: ({
    sideId: string
    sideName: string
    alreadyFilledFields: DoctrineField[]
  } & Record<DoctrineField, string | null>)[]
}

/** 진영에 들고 난 때 */
export interface SideMembershipPoint {
  era: EraKey
  year: number
  month: number | null
  day: number | null
  precision: 'year' | 'month' | 'day'
}

export interface SuggestedSide {
  sideKey: string
  /** 새 진영이면 null */
  existingSideId: string | null
  currentName: string | null
  name: string | null
  outcome: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | 'INCONCLUSIVE' | null
  outcomeNote: string | null
  description: string | null
}

export interface SuggestedSideAssignment {
  kind: 'COUNTRY' | 'PERSON' | 'ORGANIZATION' | 'POLITICAL_PARTY'
  /** 나라는 'm:번호'·'h:번호', 인물은 인물 번호, 기구·정당은 사건과 이은 줄 번호 */
  targetId: string
  name: string
  sideKey: string
  /** 이미 그 진영에 있고 들고 난 때만 새로 적는다 */
  sideAlreadyAssigned?: boolean
  join?: SideMembershipPoint | null
  joinReason?: string | null
  withdraw?: SideMembershipPoint | null
  withdrawReason?: string | null
}

/** AI가 정리한 진영 — POST /ai/assist/event-sides */
export interface EventSidesAssistResponse extends AiAnswerNotice {
  sides: SuggestedSide[]
  assignments: SuggestedSideAssignment[]
}

/** AI가 찾은 쓰인 병기 — POST /ai/assist/event-weapons */
export interface EventWeaponsAssistResponse extends AiAnswerNotice {
  suggestions: {
    suggestionKey: string
    sideId: string
    sideName: string
    kind: WeaponKind
    /** 병기 목록에 없으면 null — 담을 때 새로 올린다 */
    itemId: string | null
    name: string
    category: string | null
    countryId: string | null
    historicalCountryId: string | null
    countryName: string | null
    introducedYear: number | null
    quantity: number | null
    lost: number | null
    role: string | null
    note: string | null
    /** 이름이 비슷한 기존 병기 */
    similarName: string | null
  }[]
}

/** 묶음 사건으로 바꿀 때 전개 단락이 갈 곳 — 서버가 대문자로만 받는다 */
export type SplitTarget = 'CHILD' | 'BACKGROUND' | 'AFTERMATH' | 'DROP'

export interface SplitSectionInput {
  sectionId: string
  to: SplitTarget
  title?: string
  startDate?: string
  startDatePrecision?: 'year' | 'month' | 'day'
  endDate?: string
  endDatePrecision?: 'year' | 'month' | 'day'
}

export interface SplitResult {
  createdChildIds: string[]
  movedToExistingChild: number
}
