import type { TerritoryTransfer } from './event-extras.types'
import type { PersonTenure } from './types'

type EraKey = 'BC' | 'AD'

/** 기록을 모아 볼 나라 — 오늘날 나라로 물으면 이어진 옛 나라의 것까지 서버가 합쳐 준다 */
export interface NationScope {
  id: string
  isHistorical: boolean
}

interface NamedRef {
  id: string
  name: string
}

interface NationRefs {
  country?: NamedRef | null
  historicalCountry?: NamedRef | null
}

interface StartEnd {
  startEra?: EraKey | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: EraKey | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
}

export interface NationTenure extends PersonTenure {
  positionType: string
  party?: NamedRef | null
  militaryUnit?: NamedRef | null
  administrationDepartment?: NamedRef | null
  rankTitle?: string | null
  person: {
    id: string
    name: string
    surname: string | null
    middleName: string | null
    nameDisplayOrder: string | null
    profileImageUrl: string | null
  } | null
}

export interface NationCabinet extends NationRefs {
  id: string
  name: string | null
  description?: string | null
  headTenure: NationTenure | null
}

/** 내각 하나를 이룬 사람들과 함께한 정당 */
export interface CabinetOverview {
  description: string | null
  politicalParties: { id: string; role: string; notes: string | null; party: NamedRef | null }[]
  memberTenures: NationTenure[]
}

export interface PoliticalSystem extends NationRefs, StartEnd {
  id: string
  name: string
  isCurrent: boolean
  governmentForm: string | null
  legislatureType: string | null
  lowerHouseName?: string | null
  lowerHouseSeats?: number | null
  upperHouseName?: string | null
  upperHouseSeats?: number | null
  stateStructure?: string | null
  partySystem?: string | null
  warPowerAuthority?: string | null
  warPowerNotes?: string | null
  notes?: string | null
  headOfStatePosition?: { title: string } | null
  headOfGovernmentPosition?: { title: string } | null
}

export interface NationParty extends NationRefs {
  id: string
  name: string
  shortName?: string | null
  localName?: string | null
  ideology?: string | null
  position?: string | null
  brandColor?: string | null
  logoUrl?: string | null
  description?: string | null
  foundedEra?: EraKey | null
  foundedYear?: number | null
  foundedMonth?: number | null
  foundedDay?: number | null
  dissolvedEra?: EraKey | null
  dissolvedYear?: number | null
  dissolvedMonth?: number | null
  dissolvedDay?: number | null
}

export interface NationElection extends NationRefs {
  id: string
  name: string
  electionType: string
  pollDate: string | null
  voterTurnoutPercent?: string | number | null
  totalSeats?: number | null
  description?: string | null
  eventId?: string | null
}

interface VoteCount {
  voteSharePercent: string | number | null
  seatsWon: number | null
}

export interface ElectionDetail {
  totalSeats: number | null
  partyResults: (VoteCount & {
    id: string
    allianceId: string | null
    party: (NamedRef & { brandColor: string | null }) | null
  })[]
  candidacies: {
    id: string
    person: NationTenure['person']
    party: NamedRef | null
    result: (VoteCount & { elected: boolean | null }) | null
  }[]
  ballotOptions: {
    id: string
    label: string
    result: { voteSharePercent: string | number | null } | null
  }[]
  alliances: { id: string; name: string; notes: string | null }[]
}

export interface PartyElectionResult extends VoteCount {
  id: string
  election: NamedRef & {
    shortName: string | null
    pollDate: string | null
    totalSeats: number | null
  }
}

/** 정당·기관·부대·기업이 나오는 사건 */
export interface RecordEvent {
  id: string
  title: string
  note: string | null
  year: number | null
  era: EraKey | null
}

export interface NationCompany extends NationRefs {
  id: string
  name: string
  organizationId: string
  founder: NationTenure['person']
  headquartersCity: NamedRef | null
  websiteUrl: string | null
  foundingBackground?: string | null
  histories?: CompanyHistory[]
}

export interface CompanyHistory {
  id: string
  type: string
  title: string
  occurredAt: string | null
  occurredAtPrecision: 'year' | 'month' | 'day' | null
  content: string | null
  note: string | null
  stockPrice: number | null
  marketCap: number | null
  currency: string | null
  order: number | null
}

export interface NationEthnicity {
  id: string
  name: string
  nameLocal: string | null
  description: string | null
  languageFamily: string | null
  legacyNote: string | null
  parent: NamedRef | null
}

export interface NationLaw extends NationRefs {
  id: string
  name: string
  summary?: string | null
  note?: string | null
  articleNumber?: number | null
  startDate: string | null
  endDate: string | null
  lawType?: NamedRef | null
}

export interface DateParts {
  era: EraKey | null
  year: number | null
  month?: number | null
  day?: number | null
}

export interface NationDepartment extends NationRefs {
  id: string
  name: string
  nameLocal?: string | null
  kind: string
  category?: NamedRef | null
  description?: string | null
  established?: DateParts | null
  abolished?: DateParts | null
}

export interface NationTreaty {
  id: string
  name: string
  alias?: string | null
  type: string
  signDate: string | null
  effectiveDate?: string | null
  expiryDate?: string | null
  violationDate?: string | null
  violationReason?: string | null
  location?: string | null
  summary?: string | null
  background?: string | null
  aftermath?: string | null
  signatories?: ({ id: string } & NationRefs)[]
  eventLinks?: { id: string; event: { id: string; title: string } | null }[]
}

export interface NationUnit extends NationRefs {
  id: string
  name: string
  nameLocal?: string | null
  unitType?: string | null
  garrison?: string | null
  description?: string | null
  establishedEra?: EraKey | null
  establishedYear?: number | null
  establishedMonth?: number | null
  establishedDay?: number | null
  disbandedEra?: EraKey | null
  disbandedYear?: number | null
  disbandedMonth?: number | null
  disbandedDay?: number | null
  tenures?: Pick<NationTenure, 'id' | 'title' | 'person' | 'startYear' | 'endYear'>[]
}

export interface NationOrganization extends NationRefs {
  id: string
  name: string
  localName?: string | null
  type: string
  description?: string | null
  foundedDate?: string | null
  dissolvedDate?: string | null
}

export interface NationOrganizationMembership extends StartEnd {
  id: string
  role: string
  organization: { id: string; name: string; type: string } | null
}

export interface NationTransition {
  id: string
  predecessorId: string
  successorId: string
  predecessorName: string | null
  successorName: string | null
  eventType: string
}

export interface NationMembership {
  id: string
  historicalCountryId: string
  memberCountryId: string
  parentName: string | null
  memberName: string | null
  role: string
  start?: DateParts | null
  end?: DateParts | null
  membershipStartDate?: string | null
  membershipEndDate?: string | null
}

export interface RegionHolding {
  id: string
  placeId: string
  placeName: string
  kind: string
  /** 기원전은 음수 */
  startYear: number | null
  endYear: number | null
  eventId?: string | null
  note?: string | null
}

export interface GroundItem {
  id: string
  type: string
  name: string
  localName?: string | null
  region?: string | null
  heightM?: number | null
  lengthKm?: number | null
  areaSqKm?: number | null
  capacity?: string | null
  openedYear?: number | null
}

export interface NationCity {
  id: string
  name: string
  population?: number | string | null
}

/** 지방을 부르는 말 — '도', '주' */
export interface DivisionUnit {
  id: string
  schemeId: string | null
  divisionLevel: number
  divisionLabel: string
}

export interface NationDivision {
  id: string
  name: string
  localName?: string | null
  nameMeaning?: string | null
  adminDivisionId: string
  schemeId: string | null
  establishedDate: string | null
  abolishedDate: string | null
  children?: NationDivision[]
}

export interface TradeItem {
  id: string
  direction: 'EXPORT' | 'IMPORT'
  /** 물건만, 나라만, 나라마다의 물건 가운데 무엇을 센 줄인지 */
  grain: 'COMMODITY' | 'PARTNER' | 'PARTNER_COMMODITY'
  name: string | null
  partnerName?: string | null
  partnerCountryId?: string | null
  partnerHistoricalCountryId?: string | null
  sharePct?: number | null
  valueNormalized?: number | null
  rankInDirection?: number | null
  sortOrder?: number | null
  notes?: string | null
}

/** 새로 적는 교역 한 줄 */
export type TradeItemDraft = Pick<
  TradeItem,
  | 'direction'
  | 'grain'
  | 'name'
  | 'partnerCountryId'
  | 'partnerHistoricalCountryId'
  | 'sharePct'
> & { commodityId: string | null }

export interface TradeGood {
  id: string
  name: string
  enName: string | null
  categoryName: string | null
  categoryEmoji: string | null
}

export interface TradeRecord {
  id: string
  era: EraKey
  year: number
  signedYear: number
  exportValue?: number | null
  importValue?: number | null
  exportValueNormalized?: number | null
  importValueNormalized?: number | null
  currencyCode?: string | null
  valueScale?: string | null
  periodEndYear?: number | null
  aggregation?: string | null
  priceNote?: string | null
  priceBasis?: string | null
  sourceName?: string | null
  sourceUrl?: string | null
  isEstimate?: boolean | null
  confidence?: string | null
  note?: string | null
  items?: TradeItem[]
}

export interface BondYield {
  id: string
  year: number
  maturity: string
  yieldRate: number | null
  source?: string | null
}

export interface DemographicRow {
  id: string
  year: number
  population?: string | null
  birthRate?: number | null
  fertilityRate?: number | null
  medianAge?: number | null
  lifeExpectancy?: number | null
  urbanizationRate?: number | null
  populationAge0To14?: number | null
  populationAge65Plus?: number | null
  /** maleAge0To9처럼 남녀와 열 살 단위로 나눈 사람 수 */
  [band: `${'male' | 'female'}Age${string}`]: string | null | undefined
}

/** 이 나라에서 본 땅의 오감 — gained 받음, lost 내줌 */
export type TerritoryChange = TerritoryTransfer & {
  direction: 'gained' | 'lost'
  event: { id: string; title: string; startEra: EraKey | null; startYear: number | null }
}

/** null이면 비운다. 보내지 않은 칸은 그대로 둔다 */
export interface UpdateCountryPayload {
  name?: string
  fullName?: string
  localName?: string
  capital?: string
  population?: string
  areaSqKm?: number
}

export interface UpdateHistoricalCountryPayload extends StartEnd {
  name?: string
  enName?: string | null
  nameOrigin?: string | null
  description?: string | null
  history?: string | null
  foundingNote?: string | null
  dissolutionNote?: string | null
  stateType?: string
}
