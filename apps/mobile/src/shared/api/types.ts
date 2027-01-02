import type { PersonAward, PersonEducation } from './person-learning.types'
import type {
  EventPhaseItem,
  SideMembershipPoint,
  SuggestedEventPhase,
} from './event-extras.types'
import type { Era } from '../lib/date'
import type { EventDomainKey } from '../theme/tokens'

export interface AccountMe {
  id: string
  account: string
  displayName: string | null
  representativePersonId: string | null
  heroName: string | null
  heroThumbnail: string | null
  createdAt: string
  totalPoints: number
  gradeCode: string
}

export interface PersonCountrySummary {
  id: string
  name: string
  flagEmoji?: string | null
  isoCode?: string | null
  defaultNameDisplayOrder?: string | null
  isHistorical?: boolean
  modernCountryId?: string | null
  thumbnailUrl?: string | null
}

export interface PersonSovereignReign {
  id: string
  isMonarchical: boolean
  startDate: string | null
  startDatePrecision: string | null
  endDate: string | null
  endDatePrecision: string | null
  startEra: Era | null
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: Era | null
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  regnalName: string | null
  ordinal: number | null
  dynastyOrdinal: number | null
  title?: string | null
  positionDefinition?: { id: string; title: string | null } | null
  country?: { id: string; name: string | null } | null
  historicalCountry?: { id: string; name: string | null } | null
}

/** 한 사람이 지낸 자리 하나 — 재위도 군주 자리의 재임이라 같은 모양이다 */
export interface PersonTenure extends PersonSovereignReign {
  positionType?: string | null
  appointmentMethod?: string | null
  appointmentDetail?: string | null
  endReason?: string | null
  endReasonDetail?: string | null
  notes?: string | null
  headedCabinets?: { id: string; name: string | null }[]
}

export type PersonTenureInput = {
  positionDefinitionId?: string
  /** null이면 직책의 본디 이름을 쓴다 */
  title?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  startDateInfo?: DateInfoPayload
  endDateInfo?: DateInfoPayload | null
  ordinal?: number | null
  regnalName?: string | null
  appointmentMethod?: string | null
  endReason?: string | null
  notes?: string | null
}

export interface PositionDefinition {
  id: string
  title: string
  titleLocal?: string | null
  positionType: string
  isMonarchical: boolean
  isGeneric: boolean
  usedCount: number
  administrationDepartment?: { name: string } | null
  militaryUnit?: { name: string } | null
  organization?: { name: string } | null
}

export type FamilyLinkKind =
  | 'father'
  | 'mother'
  | 'adoptiveFather'
  | 'adoptiveMother'
  | 'spouse'
  | 'child'
  | 'sibling'

export interface SpouseMeta {
  marriageRank?: string | null
  marriageEndReason?: string | null
  marriageStart?: DateInfoPayload | null
  marriageEnd?: DateInfoPayload | null
  note?: string | null
}

export interface FamilyLinkInput extends SpouseMeta {
  kind: FamilyLinkKind
  targetId: string
  otherParentId?: string
  isAdoptive?: boolean
  parentSlot?: 'father' | 'mother'
  siblingLineage?: 'FULL' | 'PATERNAL_HALF' | 'MATERNAL_HALF' | 'ADOPTIVE'
}

export interface Person {
  id: string
  name: string
  surname: string | null
  middleName: string | null
  nameDisplayOrder: string | null
  originalName: string | null
  surnameMeaning?: string | null
  nameMeaning?: string | null
  middleNameMeaning?: string | null
  birthEra: Era | null
  birthYear: number | null
  birthMonth: number | null
  birthDay: number | null
  birthDatePrecision: string | null
  deathEra: Era | null
  deathYear: number | null
  deathMonth: number | null
  deathDay: number | null
  deathDatePrecision: string | null
  floruitStartYear: number | null
  floruitEndYear: number | null
  floruitEra: Era | null
  gender: string | null
  biography: string | null
  profileImageUrl: string | null
  regnalName: string | null
  dynastyId: string | null
  dynasty?: { id: string; name: string } | null
  religionId: string | null
  religion?: { id: string; name: string } | null
  fatherId: string | null
  motherId: string | null
  adoptiveFatherId?: string | null
  adoptiveMotherId?: string | null
  illegitimate: boolean
  countryId: string | null
  historicalCountryId: string | null
  country?: PersonCountrySummary | null
  birthPlaceText?: string | null
  deathPlaceText?: string | null
  birthPlaceHistoricalLabel?: string | null
  deathPlaceHistoricalLabel?: string | null
  isBirthDateUnknown?: boolean
  isBirthDateApproximate?: boolean
  birthNote?: string | null
  isDeathDateUnknown?: boolean
  isDeathDateApproximate?: boolean
  deathType?: string | null
  deathCause?: string | null
  deathNote?: string | null
  isAlive?: boolean
  influence?: number | null
  sovereignReigns?: PersonTenure[]
  governmentTenures?: {
    id: string
    title?: string | null
    positionType?: string | null
    startDate?: string | null
    startEra?: string | null
    startYear?: number | null
    endDate?: string | null
    endEra?: string | null
    endYear?: number | null
    positionDefinition?: { id: string; title: string } | null
    country?: { id: string; name: string } | null
    historicalCountry?: { id: string; name: string } | null
  }[]
  createdAt: string
  updatedAt: string
}

export interface PersonBriefRef {
  id: string
  name: string
  surname?: string | null
  middleName?: string | null
  profileImageUrl?: string | null
  birthYear?: number | null
  birthEra?: string | null
  deathYear?: number | null
  deathEra?: string | null
  regnalName?: string | null
  gender?: string | null
}

export interface PersonDetail extends Person {
  nicknames: {
    id: string
    nickname: string
    type: string | null
    priority: number | null
    reason: string | null
  }[]
  biographySections: {
    id: string
    title: string
    content: string
    order: number
    sectionType: string | null
  }[]
  father: PersonBriefRef | null
  mother: PersonBriefRef | null
  adoptiveFather?: PersonBriefRef | null
  adoptiveMother?: PersonBriefRef | null
  children: PersonBriefRef[]
  siblings: PersonBriefRef[]
  spouseRelations: {
    id?: string
    spouseId?: string
    marriageRank?: string | null
    /** 서열이 누구에게 붙은 것인지 */
    rankHolderId?: string | null
    marriageEndReason?: string | null
    marriageStartDate?: string | null
    marriageStartEra?: Era | null
    marriageStartYear?: number | null
    marriageStartMonth?: number | null
    marriageStartDay?: number | null
    marriageEndDate?: string | null
    marriageEndEra?: Era | null
    marriageEndYear?: number | null
    marriageEndMonth?: number | null
    marriageEndDay?: number | null
    note?: string | null
    spouse?: PersonBriefRef | null
  }[]
  events: {
    id: string
    eventId?: string
    title?: string
    role?: string | null
    note?: string | null
    startDate?: string | null
    startDatePrecision?: string | null
    domain?: string | null
    event?: {
      id: string
      title: string
      startDate?: string | null
      startDatePrecision?: string | null
      domain?: string | null
    } | null
  }[]
  governmentPositions: PersonTenure[]
  careers: {
    id: string
    title?: string | null
    organizationName?: string | null
    startYear?: number | null
    endYear?: number | null
  }[]
  educations?: PersonEducation[]
  awards?: PersonAward[]
  countryAffiliations: {
    id?: string
    affiliationType: string
    countryId?: string | null
    historicalCountryId?: string | null
    country?: { id: string; name: string } | null
    historicalCountry?: { id: string; name: string } | null
  }[]
}

/** 인물에게 이을 만한 사건 한 줄 */
export interface PersonEventCandidate {
  id: string
  title: string
  startEra: Era | null
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  startDate: string | null
  countryNames: string[]
  linked: boolean
  role: string | null
  /** 이 인물이 어느 자리에 있던 동안의 사건인지 */
  duringOffice?: boolean
}

export interface PersonSearchItem {
  id: string
  name: string
  originalName?: string | null
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: string | null
  profileImageUrl?: string | null
  birthYear?: number | null
  birthEra?: string | null
  deathYear?: number | null
  deathEra?: string | null
  regnalName?: string | null
  isBirthDateUnknown?: boolean
  isBirthDateApproximate?: boolean
  isDeathDateUnknown?: boolean
  isDeathDateApproximate?: boolean
  isAlive?: boolean
  countryName?: string | null
}

export interface FamilyTreeNode {
  id: string
  isOwned?: boolean
  name: string
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: string | null
  gender?: string | null
  profileImageUrl?: string | null
  regnalName?: string | null
  birthEra?: string | null
  birthYear?: number | null
  deathEra?: string | null
  deathYear?: number | null
  isAlive?: boolean
  fatherId?: string | null
  motherId?: string | null
  adoptiveFatherId?: string | null
  adoptiveMotherId?: string | null
  generation?: number
  country?: {
    id: string
    name: string
    flagEmoji?: string | null
    defaultNameDisplayOrder?: string | null
  } | null
}

export interface FamilyTreeEdge {
  source: string
  target: string
  type: 'parent-child' | 'spouse' | string
  lineage?: 'biological' | 'adoptive'
  fromId?: string
  toId?: string
  parentId?: string
  childId?: string
  spouseAId?: string
  spouseBId?: string
}

export interface FamilyTreeResponse {
  rootId?: string
  egoId?: string
  nodes?: FamilyTreeNode[]
  persons?: FamilyTreeNode[]
  edges?: FamilyTreeEdge[]
}

export interface ReignAdjacencyNeighbor {
  relation: 'PREDECESSOR' | 'SUCCESSOR'
  person: PersonContemporariesResponse['rulers'][number]['person']
  record: PersonContemporariesResponse['rulers'][number]['records'][number] & {
    startDatePrecision?: string | null
  }
  overlapsAnchor: boolean
  coBoundary: boolean
  isSelf: boolean
}

export interface ReignAdjacencyEntry {
  subjectRecordId: string
  subjectIsMonarchical: boolean
  scope: {
    countryId: string | null
    historicalCountryId: string | null
    degradedToStrict: boolean
  }
  predecessors: ReignAdjacencyNeighbor[]
  successors: ReignAdjacencyNeighbor[]
  omittedCoBoundaryCount: number
}

export interface PersonReignAdjacencyResponse {
  meta: {
    scope: 'instance' | 'succession'
    totalSubjectRecords: number
    bcSkippedCount: number
    noCountryCount: number
  }
  entries: ReignAdjacencyEntry[]
}

export interface DateInfoPayload {
  era: Era
  year: number
  month?: number
  day?: number
}

export interface CreatePersonPayload {
  name: string
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: 'korean' | 'western' | null
  originalName?: string | null
  surnameMeaning?: string | null
  nameMeaning?: string | null
  gender?: string | null
  profileImageUrl?: string | null
  birth?: DateInfoPayload | null
  isBirthDateUnknown?: boolean
  isBirthDateApproximate?: boolean
  birthNote?: string | null
  birthPlaceText?: string | null
  birthPlaceHistoricalLabel?: string | null
  death?: DateInfoPayload | null
  isDeathDateUnknown?: boolean
  isDeathDateApproximate?: boolean
  isAlive?: boolean
  deathType?: string | null
  deathCause?: string | null
  deathNote?: string | null
  deathPlaceText?: string | null
  deathPlaceHistoricalLabel?: string | null
  floruitEra?: Era | null
  floruitStartYear?: number | null
  floruitEndYear?: number | null
  countryId?: string | null
  historicalCountryId?: string | null
  dynastyId?: string | null
  fatherId?: string | null
  motherId?: string | null
  influence?: number | null
  biography?: string | null
  nicknames?: {
    nickname: string
    type?: string
    priority?: number
    reason?: string | null
  }[]
  sections?: {
    id?: string
    title: string
    content: string
    order?: number
    sectionType?: string
  }[]
}

export type UpdatePersonPayload = Partial<CreatePersonPayload> & {
  expectedUpdatedAt?: string
}

export interface EventSideMemberCountry {
  participantId: string
  countryId: string | null
  historicalCountryId: string | null
  name: string
  role: string
  participation: string | null
  joinReason: string | null
  withdrawReason: string | null
}

export interface EventSideView {
  id: string
  name: string
  level: string | null
  color: string | null
  description: string | null
  parentSideId: string | null
  sortOrder: number
  outcome: 'VICTORY' | 'DEFEAT' | 'STALEMATE' | 'WITHDRAWAL' | 'INCONCLUSIVE' | string | null
  outcomeNote: string | null
  objective: string | null
  strategy: string | null
  tactics: string | null
  intelligence: string | null
  logistics: string | null
  participants: EventSideMemberCountry[]
  persons: {
    personEventId: string
    personId: string
    name: string
    surname: string | null
    role: string | null
  }[]
  organizations: {
    relationId: string
    organizationId: string
    name: string
    role: string
  }[]
  politicalParties: {
    relationId: string
    partyId: string
    name: string
    shortName: string | null
    brandColor: string | null
    role: string
  }[]
}

export interface EventSideUnitView {
  id: string
  sideId: string
  role: string | null
  note: string | null
  sortOrder: number
  commander: {
    id: string
    name: string
    rank: string | null
    role: string | null
  } | null
  metrics: {
    id: string
    metricKey: string
    metricName: string
    unit: string | null
    value: number | null
    approx: boolean
  }[]
  unit: {
    id: string
    name: string
    abbreviation?: string | null
    branch?: string | null
    unitType?: string | null
    countryName?: string | null
  }
}

export type EventRelationType =
  | 'LED_TO'
  | 'INFLUENCED'
  | 'RESPONSE_TO'
  | 'CONCURRENT'
  | 'RELATED'

export type EventRelationDirection = 'outgoing' | 'incoming'

export interface EventRelationItem {
  id: string
  relationType: EventRelationType
  direction: EventRelationDirection
  description: string | null
  createdAt: string
  event: {
    id: string
    title: string
    startEra: 'BC' | 'AD' | null
    startYear: number | null
    startMonth: number | null
    startDay: number | null
    startDate: string | null
    startDatePrecision: string | null
    domain: EventDomainKey
  }
}

export interface EventSeriesContext {
  id: string
  title: string
  shortTitle: string | null
  organizationName: string | null
  cadenceLabel: string
  editionCount: number
  position: number
  currentEditionBadge: string | null
  prevEdition: {
    id: string
    title: string
    editionBadge: string | null
    startDate: string | null
  } | null
  nextEdition: {
    id: string
    title: string
    editionBadge: string | null
    startDate: string | null
  } | null
}

export interface EventOverviewNode {
  id: string
  parentEventId: string | null
  title: string
  domain: EventDomainKey
  type: string | null
  kind: 'SINGLE' | 'COLLECTION'
  startDate: string | null
  startDatePrecision: string | null
  endDate: string | null
  endDatePrecision: string | null
  countries: {
    key: string
    id: string
    kind: 'modern' | 'historical'
    name: string
    flagEmoji: string | null
    role: string | null
  }[]
  persons: {
    personId: string
    name: string | null
    surname: string | null
    profileImageUrl: string | null
    role: string | null
  }[]
  sides: {
    id: string
    name: string
    color: string | null
    outcome?: string | null
    parentSideId?: string | null
    deployedUnits?: { id: string; name: string; commanderName?: string | null }[]
    deployedWeapons?: { id: string; assetKind: string; assetName: string; quantity: number | null }[]
  }[]
}

export interface EventOverviewResponse {
  root: EventOverviewNode
  descendants: EventOverviewNode[]
  relations: {
    id: string
    fromId: string
    toId: string
    type: EventRelationType
    description: string | null
    /** 한쪽이 이 묶음 밖의 사건일 때 그 사건 */
    external: { id: string; title: string; startDate: string | null } | null
  }[]
  truncated: boolean
}

export interface StatehoodEventItem {
  id: string
  title: string
  startDate?: string | null
  startDatePrecision?: string | null
  startEra?: Era | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  domain?: EventDomainKey
  roleDescription?: string | null
  imageUrl?: string | null
}

export interface CountryStatehoodEvents {
  founded: StatehoodEventItem[]
  dissolved: StatehoodEventItem[]
}

export interface PersonContemporariesResponse {
  meta: {
    window: { fromYear: number; toYear: number }
    derivedFromSubject: boolean
    scope: 'all' | 'sameCountry'
    totalPersons: number
    omittedCount: number
  }
  rulers: {
    person: {
      id: string
      name: string | null
      surname: string | null
      middleName: string | null
      nameDisplayOrder: string | null
      country: { defaultNameDisplayOrder: string | null } | null
      profileImageUrl: string | null
      isAlive: boolean
      isOwned: boolean
    }
    records: {
      recordId: string
      isMonarchical: boolean
      title: string | null
      regnalName: string | null
      ordinal: number | null
      startYear: number
      endYear: number | null
      country: { id: string; name: string; flagEmoji: string | null } | null
      historicalCountry: { id: string; name: string } | null
    }[]
    overlapYears: number
  }[]
}

export interface ContemporaryLeaderCandidate {
  personId: string
  personName: string
  surname: string | null
  givenName: string | null
  profileImageUrl: string | null
  positionType: string
  isMonarchical: boolean
  ordinal: number | null
  title: string
  suggestedRole: string
  countryId: string | null
  historicalCountryId: string | null
  countryName: string
  flagEmoji: string | null
  tenureStartYear: number | null
  tenureEndYear: number | null
}

export interface EventItem {
  id: string
  title: string
  subtitle?: string | null
  originalTitle?: string | null
  description?: string | null
  background?: string | null
  aftermath?: string | null
  startDate?: string | null
  startDatePrecision?: string | null
  startDateOriginal?: string | null
  startCalendar?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
  endDateOriginal?: string | null
  endCalendar?: string | null
  isDayKnown?: boolean
  location?: string | null
  locationNote?: string | null
  locationLatitude?: number | string | null
  locationLongitude?: number | string | null
  phaseId?: string | null
  seriesId?: string | null
  seriesTitle?: string | null
  editionBadge?: string | null
  seriesContext?: EventSeriesContext | null
  domain: EventDomainKey
  type: string | null
  kind: 'SINGLE' | 'COLLECTION'
  keywords?: string[] | null
  thumbnail?: string | null
  parentEventId?: string | null
  parentLinkReason?: string | null
  parentEvent?: {
    id: string
    title: string
    startDate?: string | null
    startDatePrecision?: string | null
    domain?: EventDomainKey
  } | null
  extraParents?: {
    id: string
    title: string
    reason?: string | null
  }[]
  extraParentCount?: number
  relatedCount?: number
  childEvents?: EventItem[]
  extraChildren?: {
    id: string
    title: string
    reason?: string | null
    startDate?: string | null
    startDatePrecision?: string | null
  }[]
  deathsAtEvent?: {
    personId: string
    name: string
    label: string
    dateLabel: string | null
  }[]
  phases?: EventPhaseItem[]
  /** 전쟁·분쟁에 든 비용과 피해를 글로 적은 것 */
  warCost?: string | null
  sides?: EventSideView[]
  eventSections?: {
    id: string
    title: string
    content: string
    order: number
    sectionType?: string
    subjectEventId?: string | null
  }[]
  eventImages?: {
    id: string
    imageUrl: string
    caption?: string | null
    source?: string | null
    order: number
    isPrimary: boolean
  }[]
  relatedCountries?: {
    /** 참여국 줄 번호 — 나라별 수치가 이것을 가리킨다 */
    participantId?: string | null
    id: string
    name: string
    flagEmoji?: string | null
    role?: string | null
    roleDescription?: string | null
    note?: string | null
    sideId?: string | null
    sideName?: string | null
    sideColor?: string | null
    sideOutcome?: string | null
    joinReason?: string | null
    withdrawReason?: string | null
  }[]
  relatedHistoricalCountries?: {
    participantId?: string | null
    id: string
    name: string
    role?: string | null
    roleDescription?: string | null
    note?: string | null
    existenceWarning?: string | null
    sideId?: string | null
    sideName?: string | null
    sideColor?: string | null
    sideOutcome?: string | null
    joinReason?: string | null
    withdrawReason?: string | null
  }[]
  countrySwitches?: {
    countryId: string | null
    historicalCountryId: string | null
    name: string
    flagEmoji?: string | null
    role?: string | null
    sideName?: string | null
    joinReason?: string | null
    withdrawReason?: string | null
  }[]
  relatedPersons?: {
    id: string
    personId: string
    role?: string | null
    note?: string | null
    sideId?: string | null
    participationCountryName?: string | null
    officesAtEvent?: string[]
    lifespanWarning?: string | null
    deathAtEvent?: {
      label: string
      dateLabel: string | null
      cause: string | null
      violent?: boolean
    } | null
    person?: {
      id: string
      name?: string | null
      surname?: string | null
      middleName?: string | null
      profileImageUrl?: string | null
      nameDisplayOrder?: string | null
      country?: { defaultNameDisplayOrder?: string | null } | null
    } | null
    countryId?: string | null
    historicalCountryId?: string | null
  }[]
  treaties?: {
    linkId?: string
    linkType?: 'SIGNING' | 'RATIFICATION' | 'VIOLATION' | 'RELATED'
    linkNote?: string | null
    id: string
    name: string
    alias?: string | null
    type?: string
    signDate?: string | null
    effectiveDate?: string | null
    expiryDate?: string | null
    violationDate?: string | null
    violationReason?: string | null
    location?: string | null
    summary?: string | null
    signatoryCount?: number
    termCount?: number
    signatories?: {
      participationType: string
      countryName: string | null
      personName: string | null
      roleLabel?: string | null
    }[]
    termsPreview?: {
      id: string
      order: number
      title: string | null
      excerpt: string
      isSecret: boolean
    }[]
  }[]
  organizations?: {
    relationId?: string
    organizationId: string
    name: string
    shortName?: string | null
    role: string
    roleDescription?: string | null
    type: string
    latestStock?: {
      date: string | null
      price: string | null
      currency: string | null
    } | null
  }[]
  politicalParties?: {
    relationId: string
    partyId: string
    name: string
    shortName: string | null
    ideology: string | null
    brandColor: string | null
    role: string
    roleDescription: string | null
    country: { id: string; name: string } | null
    historicalCountry: { id: string; name: string } | null
  }[]
  elections?: {
    id: string
    name: string
    pollDate: string | null
    electionType?: string | null
    totalSeats?: number | null
    voterTurnoutPercent?: number | null
  }[]
  politicalSystemsFounded?: {
    id: string
    name: string | null
    governmentForm: string | null
    legislatureType: string | null
    startYear: number | null
    endYear: number | null
    countryName: string | null
    constitutionLaw: { id: string; name: string } | null
  }[]
  accessions?: {
    recordId: string
    isMonarchical: boolean
    personId: string
    personName: string
    title: string | null
    regnalName: string | null
    countryName: string | null
    startYear: number | null
    endYear: number | null
  }[]
  warDeclarations?: {
    id: string
    kind: string
    displayTitle: string
    casusBelli: string | null
    summary?: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
    decidedByPerson?: { id: string; displayName: string } | null
    yeas?: number | null
    nays?: number | null
    peaceTreaty?: { id: string; name: string } | null
  }[]
  warDeclarationsInWar?: {
    id: string
    kind: string
    displayTitle: string
    casusBelli: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
  }[]
  cabinetEvents?: {
    id: string
    cabinetId: string
    role: string | null
    note: string | null
    cabinet?: { id?: string; name?: string | null } | null
  }[]
  deletedAt?: string
  restoredChildCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface EventParticipantInput {
  countryId?: string | null
  historicalCountryId?: string | null
  role?: string
  roleDescription?: string | null
  note?: string | null
  sideId?: string | null
}

export interface CreateEventPayload {
  title: string
  subtitle?: string | null
  originalTitle?: string | null
  kind?: 'SINGLE' | 'COLLECTION'
  domain?: EventDomainKey
  type?: string | null
  parentEventId?: string | null
  startDate?: string
  startDatePrecision?: 'year' | 'month' | 'day'
  startDateOriginal?: string | null
  endDate?: string
  endDatePrecision?: 'year' | 'month' | 'day'
  endDateOriginal?: string | null
  location?: string
  locationNote?: string | null
  locationLatitude?: number | null
  locationLongitude?: number | null
  description?: string
  background?: string
  aftermath?: string
  keywords?: string[]
  eventImages?: {
    imageUrl: string
    caption?: string
    source?: string
    isPrimary?: boolean
    order?: number
  }[]
  eventSections?: {
    id?: string
    title: string
    content: string
    order?: number
    sectionType?: string
    subjectEventId?: string | null
  }[]
  relatedCountries?: EventParticipantInput[]
  relatedPersons?: {
    personId: string
    role?: string
    note?: string
    countryId?: string | null
    historicalCountryId?: string | null
    sideId?: string | null
  }[]
}

export type UpdateEventPayload = Partial<CreateEventPayload> & {
  phaseId?: string | null
  warCost?: string
  /** 적은 나라의 적은 칸만 고친다 */
  relatedCountriesPatch?: {
    countryId?: string
    historicalCountryId?: string
    sideId?: string
    join?: SideMembershipPoint
    joinReason?: string
    withdraw?: SideMembershipPoint
    withdrawReason?: string
  }[]
  /** 적은 인물의 적은 칸만 고친다 */
  relatedPersonsPatch?: { personId: string; sideId: string }[]
  /** 상위 사건과 묶인 까닭 — 적은 쌍만 고친다 */
  parentLinkReasons?: { parentEventId: string; reason: string | null }[]
}

/** AI가 찾은 빠진 하위 사건 — POST /ai/assist/event-collection-plan */
export interface SuggestedChildEvent {
  title: string
  eventType: string | null
  startEra: Era
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: Era
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  summary: string | null
  location: string | null
  locationLatitude: number | null
  locationLongitude: number | null
  winnerSideId: string | null
  winnerSideName: string | null
  battleOutcomeKind: 'SIDE_VICTORY' | 'DRAW' | null
  matchedPhaseId: string | null
}

export interface EventCollectionPlanResponse {
  suggestedPhases: SuggestedEventPhase[]
  suggestedChildEvents: SuggestedChildEvent[]
  /** 개요를 쓸 때 참고한 웹 자료 — 비어 있으면 검색으로 확인하지 못한 것 */
  sources: { title: string; uri: string }[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export interface EventSideSyncInput {
  id?: string
  name: string
  parentSideId?: string | null
  level?: 'COALITION' | 'COUNTRY' | 'FORCE' | null
  color?: string | null
  description?: string | null
  outcome?: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | 'INCONCLUSIVE' | null
  outcomeNote?: string | null
  objective?: string | null
  strategy?: string | null
  tactics?: string | null
  intelligence?: string | null
  logistics?: string | null
}

export interface CreateHistoricalCountryPayload {
  name: string
  enName?: string | null
  nameOrigin?: string | null
  description?: string | null
  history?: string | null
  startEra?: Era
  startYear?: number
  startMonth?: number
  startDay?: number
  endEra?: Era
  endYear?: number
  endMonth?: number
  endDay?: number
  stateType?: string
  entityKind?: 'STATE' | 'REGIME' | 'PERIOD' | null
  parentModernCountryIds?: string[]
  parentHistoricalCountryIds?: string[]
  transitionEventType?: string
  transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
}

export interface CreateMilitaryUnitPayload {
  name: string
  abbreviation?: string | null
  nameLocal?: string | null
  unitType?: string | null
  branch?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  isActive?: boolean
}

export interface EntityConnectionTarget {
  kind:
    | 'person'
    | 'event'
    | 'country'
    | 'historicalCountry'
    | 'dynasty'
    | 'organization'
    | 'treaty'
    | 'militaryUnit'
    | 'politicalParty'
    | 'personGroup'
  id: string
  label: string
  subtitle: string | null
  imageUrl: string | null
  accessible: boolean
}

export interface EntityConnectionEdge {
  relation: string
  relationLabel: string
  group: string
  direction: 'out' | 'in'
  target: EntityConnectionTarget
  role: string | null
  period: { from: number | null; to: number | null } | null
  count?: number
}

export interface EntityConnectionsResponse {
  subject: { kind: string; id: string; label: string }
  edges: EntityConnectionEdge[]
  totals: Record<string, number>
}

export interface NotificationItem {
  id: string
  title: string
  preview?: string
  time: string
  unread: boolean
  ownerType?: string
  subResourceType?: string
  actorName?: string
  recordId?: string
}

export interface Country {
  id: string
  name: string
  fullName?: string | null
  localName?: string | null
  flagEmoji?: string | null
  isoCode?: string | null
  population?: string | null
  areaSqKm?: number | null
  thumbnailUrl?: string | null
  capital?: string | null
  defaultNameDisplayOrder?: 'korean' | 'western' | null
  historicalCountries?: {
    id: string
    name: string
    startEra?: string | null
    startYear?: number | null
    endEra?: string | null
    endYear?: number | null
    thumbnailUrl?: string | null
    linkKind?: 'PREDECESSOR' | 'CONSTITUENT' | 'HERITAGE' | null
  }[]
}

export interface HistoricalCountry {
  id: string
  name: string
  enName: string | null
  nameOrigin: string | null
  description: string | null
  history: string | null
  foundingNote: string | null
  dissolutionNote: string | null
  thumbnailUrl: string | null
  startEra: Era | null
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: Era | null
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  stateType: string
  entityKind: 'STATE' | 'REGIME' | 'PERIOD' | 'PEOPLE' | null
  latitude?: number | null
  longitude?: number | null
  parentModernCountryIds?: string[]
}

export interface Dynasty {
  id: string
  name: string
  description: string | null
  startEra: string | null
  startYear: number | null
  endEra: string | null
  endYear: number | null
  startMonth?: number | null
  startDay?: number | null
  endMonth?: number | null
  endDay?: number | null
  /** 예전에 적은 가문은 해가 여기에만 있다 */
  startDate?: string | null
  endDate?: string | null
  startReason: string | null
  endReason: string | null
  thumbnailUrl: string | null
  crestImageUrl: string | null
  originPlace: string | null
  founderId: string | null
  founder: {
    id: string
    name: string
    surname: string | null
  } | null
  founderText: string | null
  motto: string | null
  memberCount: number
}

/** 가문이 한 나라를 다스린 기록 */
interface DynastyRuleSpan {
  id: string
  startEra: string | null
  startYear: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra: string | null
  endYear: number | null
  endMonth?: number | null
  endDay?: number | null
  startReason?: string | null
  endReason?: string | null
  notes?: string | null
}

export interface DynastyDetail extends Dynasty {
  historicalRules: (DynastyRuleSpan & {
    historicalCountryId: string
    historicalCountryName: string
  })[]
  modernRules: (DynastyRuleSpan & { countryId: string; countryName: string })[]
  members: {
    id: string
    name: string
    surname: string | null
    profileImageUrl: string | null
  }[]
}

export interface EntitySearchItem {
  type:
    | 'person'
    | 'event'
    | 'company'
    | 'organization'
    | 'country'
    | 'historicalCountry'
    | 'dynasty'
    | 'militaryUnit'
    | 'politicalParty'
    | 'personGroup'
  id: string
  name: string
  subtitle?: string | null
  countryId?: string | null
  imageUrl?: string | null
}

// === AI Assist & RAG Copilot Types (web-admin ai-copilot.ts 동기화) ===

export interface AiModelSpec {
  id: string
  label: string
  assistLabel: string
  speedLabel: string
  tierHint: 'FREE_AVAILABLE' | 'PAID_ONLY'
}

export type EventAssistSideSlot = 'A' | 'B' | 'C' | 'D'
export type EventAssistSideOutcome =
  | 'VICTORY'
  | 'DEFEAT'
  | 'DRAW'
  | 'WITHDRAWAL'

export interface EventFormAssistSides {
  sideAName?: string | null
  sideBName?: string | null
  sideCName?: string | null
  sideDName?: string | null
  sideAOutcome?: EventAssistSideOutcome | null
  sideBOutcome?: EventAssistSideOutcome | null
  sideCOutcome?: EventAssistSideOutcome | null
  sideDOutcome?: EventAssistSideOutcome | null
}

export interface EventFormAssistPossibleCountryMatch {
  id: string
  name: string
  isHistorical: boolean
  periodLabel?: string | null
}

export interface EventFormAssistParticipant {
  name: string
  enName?: string | null
  role: string
  roleDescription: string | null
  side?: EventAssistSideSlot | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  possibleMatches?: EventFormAssistPossibleCountryMatch[]
}

export interface EventFormAssistPerson {
  personId: string
  name: string
  role: string | null
  note?: string | null
  side: EventAssistSideSlot | null
  isPowerHolder: boolean
  countryId: string | null
  historicalCountryId: string | null
}

export interface EventFormAssistPossiblePersonMatch {
  personId: string
  name: string
  originalName: string | null
  lifeLabel: string | null
  countryId: string | null
  historicalCountryId: string | null
}

export interface EventFormAssistUnmatchedPerson {
  name: string
  originalName?: string | null
  role: string | null
  note?: string | null
  side: EventAssistSideSlot | null
  isPowerHolder: boolean
  possibleMatches?: EventFormAssistPossiblePersonMatch[]
}

export interface EventFormAssistMilitaryUnit {
  militaryUnitId: string
  name: string
  unitType: string | null
  branch: string | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  side: EventAssistSideSlot | null
  role: string | null
  note: string | null
}

export interface EventFormAssistUnmatchedMilitaryUnit {
  name: string
  originalName?: string | null
  abbreviation?: string | null
  unitType: string | null
  branch: string | null
  side: EventAssistSideSlot | null
  role: string | null
  note: string | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  countryName: string | null
  possibleMatches?: {
    militaryUnitId: string
    name: string
    countryName?: string | null
  }[]
}

export interface EventFormAssistRelatedEvent {
  relatedEventId: string
  title: string
  dateLabel?: string
  startYear: number | null
  relationType: EventRelationType
  direction: EventRelationDirection
  description: string
}

export type EventFormAssistTreaty =
  | { mode: 'none' }
  | { mode: 'link'; treatyId: string; treatyName: string }
  | { mode: 'create'; name: string; summary?: string | null }

export interface EventFormAssistResponse {
  title: string
  subtitle: string | null
  originalTitle?: string | null
  domain: string
  eventType: string | null
  kind: 'SINGLE' | 'COLLECTION'
  startDate: string | null
  startDatePrecision: 'year' | 'month' | 'day'
  endDate: string | null
  endDatePrecision: 'year' | 'month' | 'day'
  location: string | null
  locationLatitude?: number | null
  locationLongitude?: number | null
  locationNote?: string | null
  description: string
  keywords: string[]
  participants: EventFormAssistParticipant[]
  sides?: EventFormAssistSides
  persons?: EventFormAssistPerson[]
  unmatchedPersons?: EventFormAssistUnmatchedPerson[]
  treaty?: EventFormAssistTreaty
  militaryUnits?: EventFormAssistMilitaryUnit[]
  unmatchedMilitaryUnits?: EventFormAssistUnmatchedMilitaryUnit[]
  parentEvent?: { id: string; title: string } | null
  relatedEvents?: EventFormAssistRelatedEvent[]
  diagnostics?: string[]
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  /** 최근 일이라 인터넷에서 확인했는지 — 오래된 사건이면 null */
  webCheck?: 'checked' | 'notFound' | 'failed' | null
  webSources?: { title: string; uri: string }[]
  latencyMs: number
}

export interface HistoricalCountryFormAssistResponse {
  name: string
  enName: string | null
  stateType: string | null
  entityKind: 'STATE' | 'REGIME' | 'PERIOD' | null
  start: {
    era: Era
    year: number | null
    month: number | null
    day: number | null
  }
  end: {
    era: Era
    year: number | null
    month: number | null
    day: number | null
  }
  isOngoing: boolean
  nameOrigin: string | null
  description: string | null
  history: string | null
  matchedModernCountries: { id: string; name: string }[]
  matchedSuccessorHistoricalCountries: { id: string; name: string }[]
  transitionEventType: string
  transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  duplicateOf?: { id: string; name: string } | null
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  latencyMs: number
}

export interface EventNarrativeAssistResponse {
  targetKind: 'background' | 'narrative' | 'aftermath'
  leadSummaryHtml: string
  sections: { title: string; contentHtml: string }[]
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export interface PersonBiographyAssistResponse {
  mode: 'write' | 'enrich'
  sections: {
    title: string
    contentHtml: string
    sectionType: 'life' | 'achievement' | 'evaluation' | 'anecdote' | 'narrative'
  }[]
  fallbackNotice?: string | null
  errorDetail?: string | null
}

export interface RagCitationItem {
  refKey: string
  chunkId: string
  docKind: string
  subjectId: string
  title: string
  locator: string | null
  snippet: string
  yearLabel: string | null
  score: number
}

export interface RagQueryResponse {
  answer: string
  routeKind: string
  modelName: string
  fallbackNotice?: string | null
  citations: RagCitationItem[]
  latencyMs?: number
}

export interface PersonFormAssistResponse {
  name: string
  surname: string | null
  middleName: string | null
  nameDisplayOrder: 'korean' | 'western' | null
  originalName: string | null
  surnameMeaning: string | null
  nameMeaning: string | null
  middleNameMeaning: string | null
  gender: 'MALE' | 'FEMALE' | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  matchedCountryName: string | null
  suggestedCountryName: string | null
  matchedDynastyId: string | null
  matchedDynastyName: string | null
  suggestedDynastyName: string | null
  matchedReligionId: string | null
  matchedReligionName: string | null
  suggestedReligionName: string | null
  birth: {
    era: 'BC' | 'AD'
    year: number | null
    month: number | null
    day: number | null
    isUnknown: boolean
    isApproximate: boolean
  }
  birthNote: string | null
  isAlive: boolean
  death: {
    era: 'BC' | 'AD'
    year: number | null
    month: number | null
    day: number | null
    isUnknown: boolean
    isApproximate: boolean
  }
  deathType: string | null
  deathCause: string | null
  deathNote: string | null
  floruitEra: 'BC' | 'AD' | null
  floruitStartYear: number | null
  floruitEndYear: number | null
  birthPlace: {
    modernName: string | null
    historicalLabel: string | null
    latitude: number | null
    longitude: number | null
    modernAddress: string | null
    matchedPlaceId: string | null
    matchedCityId: string | null
    matchedAdminDivisionId: string | null
  } | null
  deathPlace: {
    modernName: string | null
    historicalLabel: string | null
    latitude: number | null
    longitude: number | null
    modernAddress: string | null
    matchedPlaceId: string | null
    matchedCityId: string | null
    matchedAdminDivisionId: string | null
  } | null
  burialPlace: {
    modernName: string | null
    historicalLabel: string | null
    latitude: number | null
    longitude: number | null
    modernAddress: string | null
    matchedPlaceId: string | null
    matchedCityId: string | null
    matchedAdminDivisionId: string | null
  } | null
  burialNote: string | null
  nicknames: {
    nickname: string
    type: string
    reason: string | null
  }[]
  father: {
    personId: string
    name: string
  } | null
  mother: {
    personId: string
    name: string
  } | null
  influence: number | null
  biography: string | null
  sections: { title: string; content: string }[]
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}
