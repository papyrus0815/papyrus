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

export interface SideWeapon {
  id: string
  sideId: string
  deployedUnitName: string | null
  kind: 'WEAPON' | 'GROUND_VEHICLE' | 'AIRCRAFT' | 'NAVAL_VESSEL'
  name: string
  countryName: string | null
  manufacturerName: string | null
  quantity: number | null
  lost: number | null
  role: string | null
  note: string | null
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

export interface EventDepartmentLink {
  id: string
  role: string
  roleDescription: string | null
  department: { id: string; name: string } | null
  militaryUnit: {
    id: string
    name: string
    country: { id: string; name: string } | null
    historicalCountry: { id: string; name: string } | null
  } | null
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
