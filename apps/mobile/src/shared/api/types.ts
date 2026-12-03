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
  sovereignReigns?: PersonSovereignReign[]
  governmentTenures?: {
    id: string
    title?: string | null
    startDate?: string | null
    endDate?: string | null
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
    marriageEndReason?: string | null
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
  governmentPositions: {
    id: string
    title?: string | null
    startDate?: string | null
    endDate?: string | null
    startYear?: number | null
    endYear?: number | null
    positionDefinition?: { id: string; title: string } | null
    country?: { id: string; name: string } | null
    historicalCountry?: { id: string; name: string } | null
  }[]
  careers: {
    id: string
    title?: string | null
    organizationName?: string | null
    startYear?: number | null
    endYear?: number | null
  }[]
  countryAffiliations: {
    id?: string
    affiliationType: string
    countryId?: string | null
    historicalCountryId?: string | null
    country?: { id: string; name: string } | null
    historicalCountry?: { id: string; name: string } | null
  }[]
}

export interface PersonSearchItem {
  id: string
  name: string
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: string | null
  profileImageUrl?: string | null
  birthYear?: number | null
  birthEra?: string | null
  deathYear?: number | null
  deathEra?: string | null
  countryName?: string | null
}

export interface FamilyTreeNode {
  id: string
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
  generation?: number
}

export interface FamilyTreeEdge {
  fromId?: string
  toId?: string
  source?: string
  target?: string
  parentId?: string
  childId?: string
  spouseAId?: string
  spouseBId?: string
  type?: string
}

export interface FamilyTreeResponse {
  rootId?: string
  egoId?: string
  nodes?: FamilyTreeNode[]
  persons?: FamilyTreeNode[]
  edges?: FamilyTreeEdge[]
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
  death?: DateInfoPayload | null
  isDeathDateUnknown?: boolean
  isDeathDateApproximate?: boolean
  isAlive?: boolean
  deathType?: string | null
  deathCause?: string | null
  deathNote?: string | null
  deathPlaceText?: string | null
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
    reason?: string | null
  }[]
  sections?: {
    id?: string
    title: string
    content: string
    order?: number
  }[]
}

export type UpdatePersonPayload = Partial<CreatePersonPayload> & {
  expectedUpdatedAt?: string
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
  locationLatitude?: number | null
  locationLongitude?: number | null
  domain: EventDomainKey
  type: string | null
  kind: 'SINGLE' | 'COLLECTION'
  keywords?: string[] | null
  thumbnail?: string | null
  parentEventId?: string | null
  parentEvent?: {
    id: string
    title: string
    startDate?: string | null
    startDatePrecision?: string | null
    domain?: EventDomainKey
  } | null
  childEvents?: EventItem[]
  phases?: {
    id: string
    title: string
    description?: string | null
    order: number
  }[]
  eventSections?: {
    id: string
    title: string
    content: string
    order: number
    sectionType?: string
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
    id: string
    name: string
    flagEmoji?: string | null
    role?: string | null
    roleDescription?: string | null
    note?: string | null
    sideName?: string | null
    sideColor?: string | null
  }[]
  relatedHistoricalCountries?: {
    id: string
    name: string
    role?: string | null
    roleDescription?: string | null
    note?: string | null
    sideName?: string | null
    sideColor?: string | null
  }[]
  relatedPersons?: {
    id: string
    personId: string
    role?: string | null
    note?: string | null
    participationCountryName?: string | null
    officesAtEvent?: string[]
    deathAtEvent?: {
      label: string
      dateLabel: string | null
      cause: string | null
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
  }[]
  treaties?: {
    id: string
    name: string
    signDate?: string | null
    summary?: string | null
  }[]
  organizations?: {
    organizationId: string
    name: string
    role: string
    type: string
  }[]
  createdAt?: string
  updatedAt?: string
}

export interface EventParticipantInput {
  countryId?: string | null
  historicalCountryId?: string | null
  role?: string
  roleDescription?: string | null
  note?: string | null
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
  description?: string
  background?: string
  aftermath?: string
  keywords?: string[]
  eventImages?: {
    imageUrl: string
    caption?: string
    isPrimary?: boolean
    order?: number
  }[]
  eventSections?: {
    id?: string
    title: string
    content: string
    order?: number
  }[]
  relatedCountries?: EventParticipantInput[]
  relatedPersons?: {
    personId: string
    role?: string
    note?: string
  }[]
}

export type UpdateEventPayload = Partial<CreateEventPayload>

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
  entityKind: 'STATE' | 'REGIME' | 'PERIOD' | null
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

export interface DynastyDetail extends Dynasty {
  historicalRules: {
    id: string
    historicalCountryId: string
    historicalCountryName: string
    startEra: string | null
    startYear: number | null
    endEra: string | null
    endYear: number | null
    startReason: string | null
    endReason: string | null
  }[]
  modernRules: {
    id: string
    countryId: string
    countryName: string
    startEra: string | null
    startYear: number | null
    endEra: string | null
    endYear: number | null
  }[]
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

export interface EventFormAssistParticipant {
  name: string
  role: string
  roleDescription: string | null
  side?: 'A' | 'B' | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
}

export interface EventFormAssistPerson {
  personId: string
  name: string
  role: string | null
  side: 'A' | 'B' | null
  isPowerHolder: boolean
  countryId: string | null
  historicalCountryId: string | null
}

export interface EventFormAssistResponse {
  title: string
  subtitle: string | null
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
  persons?: EventFormAssistPerson[]
  parentEvent?: { id: string; title: string } | null
  modelName: string
  fallbackNotice?: string | null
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
