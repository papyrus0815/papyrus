import { httpRequest, uploadImageAsset, type UploadCategory } from './http'
import type {
  PersonFamilyAssistResponse,
  PersonTenuresAssistResponse,
} from './person-assist.types'
import type {
  BondYield,
  CabinetOverview,
  DemographicRow,
  ElectionDetail,
  GroundItem,
  NationCabinet,
  NationCity,
  CompanyHistory,
  DivisionUnit,
  NationCompany,
  NationDepartment,
  NationDivision,
  NationElection,
  NationEthnicity,
  NationLaw,
  NationMembership,
  NationOrganization,
  NationOrganizationMembership,
  NationParty,
  NationScope,
  NationTenure,
  NationTransition,
  NationTreaty,
  NationUnit,
  PartyElectionResult,
  PoliticalSystem,
  RecordEvent,
  RegionHolding,
  TerritoryChange,
  TradeGood,
  TradeItem,
  TradeItemDraft,
  TradeRecord,
  UpdateCountryPayload,
  UpdateHistoricalCountryPayload,
} from './nation-records.types'
import type {
  OrganizationItem,
  PersonAward,
  PersonAwardInput,
  PersonEducation,
  PersonEducationInput,
  SchoolType,
} from './person-learning.types'
import type {
  AgencyItem,
  AgencyRole,
  CommentItem,
  EventCausalLinksResponse,
  EventContextLink,
  EventDepartmentLink,
  EventGapFillResponse,
  EventLinkCandidate,
  EventDoctrineAssistResponse,
  EventMetricsAssistResponse,
  EventObservation,
  EventSidesAssistResponse,
  EventTerritoryAssistResponse,
  EventWeaponsAssistResponse,
  EventPhaseInput,
  EventPhaseItem,
  MetricDefinition,
  ObservationSubjectType,
  ObservationValueInput,
  SideWeapon,
  SideWeaponInput,
  TerritoryTransfer,
  TerritoryTransferInput,
  WeaponCatalogItem,
  WeaponKind,
} from './event-extras.types'
import type {
  AccountMe,
  AiModelSpec,
  ContemporaryLeaderCandidate,
  Country,
  CountryStatehoodEvents,
  CreateEventPayload,
  CreateHistoricalCountryPayload,
  CreateMilitaryUnitPayload,
  CreatePersonPayload,
  Dynasty,
  DynastyDetail,
  EntityConnectionsResponse,
  EntitySearchItem,
  EventCollectionPlanResponse,
  EventFormAssistResponse,
  EventItem,
  EventNarrativeAssistResponse,
  EventOverviewResponse,
  EventRelationDirection,
  EventRelationItem,
  EventRelationType,
  EventSideSyncInput,
  EventSideUnitView,
  EventSideView,
  FamilyLinkInput,
  FamilyLinkKind,
  FamilyTreeResponse,
  HistoricalCountry,
  HistoricalCountryFormAssistResponse,
  NotificationItem,
  Person,
  PersonBiographyAssistResponse,
  PersonContemporariesResponse,
  PersonDetail,
  PersonEventCandidate,
  PersonFormAssistResponse,
  PersonReignAdjacencyResponse,
  PersonSearchItem,
  PersonTenure,
  PersonTenureInput,
  PositionDefinition,
  RagQueryResponse,
  SpouseMeta,
  UpdateEventPayload,
  UpdatePersonPayload,
} from './types'

export interface EventsFilterParams {
  offset?: number
  limit?: number | 'all'
  countryId?: string
  countryIds?: string
  historicalCountryIds?: string
  domain?: string
  types?: string
  century?: string
  hasNoDescription?: boolean
  hasNoCountries?: boolean
  createdSinceDays?: number
  includeSubEvents?: boolean
}

export const qk = {
  me: ['account', 'me'] as const,
  notifications: {
    all: ['notifications'] as const,
    list: (unreadOnly = false) => ['notifications', 'list', unreadOnly] as const,
  },
  entityGraph: {
    connections: (kind: string, id: string) =>
      ['entity-graph', kind, id, 'connections'] as const,
  },
  persons: {
    all: ['persons'] as const,
    list: () => ['persons', 'list'] as const,
    detail: (id: string) => ['persons', 'detail', id] as const,
    eventCandidates: (id: string) => ['persons', 'event-candidates', id] as const,
    familyTree: (id: string) => ['persons', 'family-tree', id] as const,
    contemporaries: (id: string) => ['persons', 'contemporaries', id] as const,
    reignAdjacency: (id: string) => ['persons', 'reign-adjacency', id] as const,
    byCountry: (countryId: string) => ['persons', 'by-country', countryId] as const,
    byHistoricalCountry: (hcId: string) =>
      ['persons', 'by-historical-country', hcId] as const,
    search: (queryText: string) => ['persons', 'search', queryText] as const,
  },
  events: {
    all: ['events'] as const,
    list: (params: EventsFilterParams) => ['events', 'list', params] as const,
    count: (params: Omit<EventsFilterParams, 'offset' | 'limit'>) =>
      ['events', 'count', params] as const,
    detail: (id: string) => ['events', 'detail', id] as const,
    relations: (id: string) => ['events', 'relations', id] as const,
    sideUnits: (id: string) => ['events', 'side-units', id] as const,
    overview: (id: string) => ['events', 'overview', id] as const,
    siblings: (parentId: string) => ['events', 'siblings', parentId] as const,
    observations: (id: string) => ['events', 'observations', id] as const,
    territories: (id: string) => ['events', 'territories', id] as const,
    sideWeapons: (id: string) => ['events', 'side-weapons', id] as const,
    contextLinks: (id: string) => ['events', 'context-links', id] as const,
    departments: (id: string) => ['events', 'departments', id] as const,
    linkCandidates: (queryText: string, kind?: string) =>
      ['events', 'link-candidates', queryText, kind ?? 'ALL'] as const,
    statehood: (targetKey: string) => ['events', 'statehood', targetKey] as const,
    deleted: () => ['events', 'deleted'] as const,
    onThisDay: (month: number, day: number) =>
      ['events', 'on-this-day', month, day] as const,
  },
  positions: (nationId: string) => ['positions', nationId] as const,
  comments: (recordId: string) => ['comments', 'EVENT', recordId] as const,
  metricDefinitions: ['metric-definitions'] as const,
  weapons: ['weapons'] as const,
  organizations: ['organizations'] as const,
  departments: ['administration-departments'] as const,
  militaryUnits: ['military-units'] as const,
  countries: {
    all: ['countries'] as const,
    list: () => ['countries', 'list'] as const,
    detail: (id: string) => ['countries', 'detail', id] as const,
  },
  historicalCountries: {
    all: ['historical-countries'] as const,
    list: (entityKind?: string) =>
      ['historical-countries', 'list', entityKind ?? 'ALL'] as const,
    detail: (id: string) => ['historical-countries', 'detail', id] as const,
  },
  dynasties: {
    all: ['dynasties'] as const,
    list: () => ['dynasties', 'list'] as const,
    detail: (id: string) => ['dynasties', 'detail', id] as const,
  },
  /** 나라에 딸린 기록 — 무엇을 적든 all 하나로 새로 고친다 */
  nationRecords: {
    all: ['nation-records'] as const,
    of: (nationId: string, what: string) => ['nation-records', nationId, what] as const,
  },
  lawTypes: ['law-types'] as const,
  tradeGoods: ['trade-goods'] as const,
  search: (queryText: string) => ['entity-link-search', queryText] as const,
}

export const authApi = {
  login: (dto: { account: string; password: string }) =>
    httpRequest<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: dto,
      skipAuth: true,
      timeoutMs: 8000,
    }),
  logout: () => httpRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
}

export const accountApi = {
  me: () => httpRequest<AccountMe | null>('/account/me'),
  updateDisplayName: (displayName: string) =>
    httpRequest<{ ok: boolean; displayName: string }>('/account/display-name', {
      method: 'PATCH',
      body: { displayName },
    }),
  setRepresentativePerson: (personId: string | null) =>
    httpRequest<{ ok: boolean }>('/account/representative-person', {
      method: 'PATCH',
      body: { personId },
    }),
  changePassword: (dto: { currentPassword: string; newPassword: string }) =>
    httpRequest<{ ok: boolean }>('/account/change-password', {
      method: 'POST',
      body: dto,
    }),
}

export const notificationsApi = {
  list: (params?: { limit?: number; unreadOnly?: boolean }) =>
    httpRequest<NotificationItem[]>('/notifications', {
      query: {
        limit: params?.limit ?? 40,
        unreadOnly: params?.unreadOnly ? 'true' : undefined,
      },
    }),
  markRead: (id: string) =>
    httpRequest<{ ok: true }>(`/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),
  markAllRead: () =>
    httpRequest<{ ok: true }>('/notifications/read-all', {
      method: 'PATCH',
    }),
}

export const entityGraphApi = {
  getConnections: (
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
      | 'personGroup',
    id: string,
  ) =>
    httpRequest<EntityConnectionsResponse>(
      `/entity-graph/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/connections`,
    ),
}

export const personsApi = {
  getAll: () => httpRequest<Person[]>('/persons'),
  getById: (id: string) => httpRequest<Person>(`/persons/${encodeURIComponent(id)}`),
  getDetail: (id: string) =>
    httpRequest<PersonDetail>(`/persons/${encodeURIComponent(id)}/detail`),
  getFamilyTree: (id: string, includeCollaterals = false) =>
    httpRequest<FamilyTreeResponse>(`/persons/${encodeURIComponent(id)}/family-tree`, {
      query: { includeCollaterals: includeCollaterals ? 'true' : 'false' },
    }),
  getContemporaries: (id: string, limit = 30) =>
    httpRequest<PersonContemporariesResponse>(
      `/persons/${encodeURIComponent(id)}/contemporaries`,
      { query: { limit } },
    ),
  getReignAdjacency: (id: string, scope: 'instance' | 'succession' = 'succession') =>
    httpRequest<PersonReignAdjacencyResponse>(
      `/persons/${encodeURIComponent(id)}/reign-adjacency`,
      { query: { scope } },
    ),
  getByCountry: (countryId: string) =>
    httpRequest<Person[]>(`/persons/by-country/${encodeURIComponent(countryId)}`),
  getByHistoricalCountry: (hcId: string) =>
    httpRequest<Person[]>(
      `/persons/by-historical-country/${encodeURIComponent(hcId)}`,
    ),
  search: (queryText: string, limit = 25) =>
    httpRequest<PersonSearchItem[]>('/persons/search', {
      query: { q: queryText, limit },
    }),
  create: (dto: CreatePersonPayload) =>
    httpRequest<Person>('/persons', {
      method: 'POST',
      body: dto,
    }),
  update: (id: string, dto: UpdatePersonPayload) =>
    httpRequest<Person>(`/persons/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dto,
    }),
  remove: (id: string) =>
    httpRequest<void>(`/persons/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  linkFamily: (id: string, dto: FamilyLinkInput) =>
    httpRequest<Person>(`/persons/${encodeURIComponent(id)}/family/links`, {
      method: 'POST',
      body: dto,
    }),
  unlinkFamily: (id: string, kind: FamilyLinkKind, targetId: string) =>
    httpRequest<Person>(
      `/persons/${encodeURIComponent(id)}/family/links/${kind}/${encodeURIComponent(targetId)}`,
      { method: 'DELETE' },
    ),
  updateSpouse: (id: string, spouseId: string, dto: SpouseMeta) =>
    httpRequest<Person>(
      `/persons/${encodeURIComponent(id)}/family/spouses/${encodeURIComponent(spouseId)}`,
      { method: 'PUT', body: dto },
    ),
  /** 그 인물의 나라에서, 살아 있는 동안 있었던 사건. 이미 이은 것은 linked로 함께 온다 */
  getEventCandidates: (id: string) =>
    httpRequest<{ items: PersonEventCandidate[] }>(
      `/persons/${encodeURIComponent(id)}/event-candidates`,
    ),
  /** 없으면 잇고, 있으면 맡은 일과 적어 둔 말만 바꾼다 */
  linkEvent: (id: string, eventId: string, dto: { role: string | null; note: string | null }) =>
    httpRequest<unknown>(
      `/persons/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`,
      { method: 'PUT', body: dto },
    ),
  unlinkEvent: (id: string, eventId: string) =>
    httpRequest<unknown>(
      `/persons/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' },
    ),
}

export const educationsApi = {
  create: (personId: string, dto: PersonEducationInput) =>
    httpRequest<PersonEducation>('/persons/educations', {
      method: 'POST',
      body: { personId, ...dto },
    }),
  /** 보낸 칸만 바뀐다 */
  update: (id: string, dto: PersonEducationInput) =>
    httpRequest<PersonEducation>(`/persons/educations/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dto,
    }),
  remove: (id: string) =>
    httpRequest<void>(`/persons/educations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}

export const awardsApi = {
  create: (personId: string, dto: PersonAwardInput) =>
    httpRequest<PersonAward>('/persons/awards', {
      method: 'POST',
      body: { personId, ...dto },
    }),
  /** 보낸 칸만 바뀐다 */
  update: (id: string, dto: PersonAwardInput) =>
    httpRequest<PersonAward>(`/persons/awards/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dto,
    }),
  remove: (id: string) =>
    httpRequest<void>(`/persons/awards/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}

export const organizationsApi = {
  list: () => httpRequest<OrganizationItem[]>('/organizations'),
  create: (dto: { name: string; type: SchoolType }) =>
    httpRequest<OrganizationItem>('/organizations', { method: 'POST', body: dto }),
  remove: (id: string) =>
    httpRequest<void>(`/organizations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}

export const tenuresApi = {
  create: (personId: string, dto: PersonTenureInput) =>
    httpRequest<PersonTenure>('/government-positions/tenures', {
      method: 'POST',
      body: { personId, ...dto },
    }),
  /** 보낸 칸만 바뀐다 */
  update: (id: string, dto: PersonTenureInput) =>
    httpRequest<PersonTenure>(
      `/government-positions/tenures/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: dto },
    ),
  remove: (id: string) =>
    httpRequest<void>(`/government-positions/tenures/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  /** 그 나라에서 고를 수 있는 직책 */
  positions: (nation: { id: string; isHistorical: boolean }) =>
    httpRequest<{ definitions: PositionDefinition[] }>(
      '/government-positions/definitions/picker',
      {
        query: nation.isHistorical
          ? { historicalCountryId: nation.id }
          : { countryId: nation.id },
      },
    ),
  createPosition: (dto: {
    title: string
    positionType: string
    isMonarchical: boolean
  }) =>
    httpRequest<PositionDefinition>('/government-positions/definitions', {
      method: 'POST',
      body: dto,
    }),
  /** 그 나라에서만 보이는 직책으로 만든다 */
  scopePosition: (id: string, nation: { id: string; isHistorical: boolean }) =>
    httpRequest<unknown>(
      `/government-positions/definitions/${encodeURIComponent(id)}/scopes`,
      {
        method: 'POST',
        body: nation.isHistorical
          ? { historicalCountryId: nation.id }
          : { countryId: nation.id },
      },
    ),
  removePosition: (id: string) =>
    httpRequest<void>(
      `/government-positions/definitions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
}

const EVENTS_PAGE_LIMIT = 1000

/** 하위 사건까지 모두 — 홈 통계와 한 해 보기가 받은 것을 함께 쓴다 */
export const ALL_EVENTS_PARAMS = {
  offset: 0,
  limit: 'all' as const,
  includeSubEvents: true,
}

export const eventsApi = {
  getAll: (params: EventsFilterParams = {}) =>
    httpRequest<EventItem[]>('/events', {
      query: {
        offset: params.offset ?? 0,
        limit: params.limit ?? 50,
        countryId: params.countryId,
        countryIds: params.countryIds,
        historicalCountryIds: params.historicalCountryIds,
        domain: params.domain,
        types: params.types,
        century: params.century,
        hasNoDescription: params.hasNoDescription ? 'true' : undefined,
        hasNoCountries: params.hasNoCountries ? 'true' : undefined,
        createdSinceDays: params.createdSinceDays,
        includeSubEvents: params.includeSubEvents ? 'true' : undefined,
      },
    }),
  /** 서버는 한 번에 천 건까지만 준다 — 끝까지 이어 받아 하나로 돌려준다 */
  getEvery: async (
    params: Omit<EventsFilterParams, 'offset' | 'limit'> = {},
  ): Promise<EventItem[]> => {
    const collected = new Map<string, EventItem>()
    for (let offset = 0; ; offset += EVENTS_PAGE_LIMIT) {
      const page = await eventsApi.getAll({ ...params, offset, limit: 'all' })
      for (const eventItem of page) collected.set(eventItem.id, eventItem)
      if (page.length < EVENTS_PAGE_LIMIT) return [...collected.values()]
    }
  },
  getCount: (params: Omit<EventsFilterParams, 'offset' | 'limit'> = {}) =>
    httpRequest<{ total: number }>('/events/count', {
      query: {
        countryId: params.countryId,
        countryIds: params.countryIds,
        historicalCountryIds: params.historicalCountryIds,
        domain: params.domain,
        types: params.types,
        century: params.century,
        hasNoDescription: params.hasNoDescription ? 'true' : undefined,
        hasNoCountries: params.hasNoCountries ? 'true' : undefined,
        createdSinceDays: params.createdSinceDays,
        includeSubEvents: params.includeSubEvents ? 'true' : undefined,
      },
    }),
  getById: (id: string) => httpRequest<EventItem>(`/events/${encodeURIComponent(id)}`),
  getOnThisDay: (month: number, day: number, limit = 8) =>
    httpRequest<EventItem[]>('/events/on-this-day', {
      query: { month, day, limit },
    }),
  getRelations: (id: string) =>
    httpRequest<EventRelationItem[]>(`/events/${encodeURIComponent(id)}/relations`),
  createRelation: (
    id: string,
    dto: {
      relatedEventId: string
      relationType: EventRelationType
      direction?: EventRelationDirection
      description?: string | null
    },
  ) =>
    httpRequest<EventRelationItem>(`/events/${encodeURIComponent(id)}/relations`, {
      method: 'POST',
      body: dto,
    }),
  updateRelation: (
    id: string,
    relationId: string,
    dto: {
      relationType?: EventRelationType
      direction?: EventRelationDirection
      description?: string | null
    },
  ) =>
    httpRequest<EventRelationItem>(
      `/events/${encodeURIComponent(id)}/relations/${encodeURIComponent(relationId)}`,
      { method: 'PATCH', body: dto },
    ),
  /** 같은 상위 사건 아래의 사건들 */
  getSiblings: (parentId: string) =>
    httpRequest<EventItem[]>(`/events/parent/${encodeURIComponent(parentId)}`),
  /** 이름으로 찾는 연결 후보 — 하위 사건까지 모두 나온다 */
  getLinkCandidates: (queryText: string, kind?: 'SINGLE' | 'COLLECTION') =>
    httpRequest<EventLinkCandidate[]>('/events/link-candidates', {
      query: { q: queryText, limit: 40, kind },
    }),
  syncPhases: (id: string, phases: EventPhaseInput[]) =>
    httpRequest<EventPhaseItem[]>(`/events/${encodeURIComponent(id)}/phases`, {
      method: 'PUT',
      body: { phases },
    }),
  getObservations: (id: string) =>
    httpRequest<EventObservation[]>(
      `/events/${encodeURIComponent(id)}/observations`,
    ),
  getTerritories: (id: string) =>
    httpRequest<TerritoryTransfer[]>(
      `/events/${encodeURIComponent(id)}/territory-transfers`,
    ),
  syncTerritories: (id: string, transfers: TerritoryTransferInput[]) =>
    httpRequest<TerritoryTransfer[]>(
      `/events/${encodeURIComponent(id)}/territory-transfers`,
      { method: 'PUT', body: { transfers } },
    ),
  /** 진영 번호마다 묶인 병기 목록 */
  getSideWeapons: (id: string) =>
    httpRequest<Record<string, SideWeapon[]>>(
      `/events/${encodeURIComponent(id)}/side-weapons`,
    ),
  /** 진영 하나의 병기 목록을 통째로 바꾼다 */
  syncSideWeapons: (id: string, sideId: string, weapons: SideWeaponInput[]) =>
    httpRequest<SideWeapon[]>(
      `/events/${encodeURIComponent(id)}/sides/${encodeURIComponent(sideId)}/weapons`,
      { method: 'PUT', body: { weapons } },
    ),
  getContextLinks: (id: string) =>
    httpRequest<EventContextLink[]>(
      `/events/${encodeURIComponent(id)}/context-links`,
    ),
  getDepartments: (id: string) =>
    httpRequest<EventDepartmentLink[]>(
      `/events/${encodeURIComponent(id)}/departments`,
    ),
  addDepartment: (
    id: string,
    dto: {
      departmentId?: string
      militaryUnitId?: string
      role: AgencyRole
      roleDescription: string | null
    },
  ) =>
    httpRequest<EventDepartmentLink>(
      `/events/${encodeURIComponent(id)}/departments`,
      { method: 'POST', body: dto },
    ),
  updateDepartment: (
    id: string,
    linkId: string,
    dto: { role: AgencyRole; roleDescription: string | null },
  ) =>
    httpRequest<EventDepartmentLink>(
      `/events/${encodeURIComponent(id)}/departments/${encodeURIComponent(linkId)}`,
      { method: 'PATCH', body: dto },
    ),
  removeDepartment: (id: string, linkId: string) =>
    httpRequest<void>(
      `/events/${encodeURIComponent(id)}/departments/${encodeURIComponent(linkId)}`,
      { method: 'DELETE' },
    ),
  addOrganization: (
    id: string,
    dto: { organizationId: string; role: string; sideId?: string },
  ) =>
    httpRequest<unknown>(`/events/${encodeURIComponent(id)}/organizations`, {
      method: 'POST',
      body: dto,
    }),
  addPoliticalParty: (
    id: string,
    dto: { partyId: string; role: string; sideId?: string },
  ) =>
    httpRequest<unknown>(
      `/events/${encodeURIComponent(id)}/political-parties`,
      { method: 'POST', body: dto },
    ),
  setOrganizationSide: (id: string, relationId: string, sideId: string) =>
    httpRequest<unknown>(
      `/events/${encodeURIComponent(id)}/organizations/${encodeURIComponent(relationId)}`,
      { method: 'PATCH', body: { sideId } },
    ),
  setPoliticalPartySide: (id: string, relationId: string, sideId: string) =>
    httpRequest<unknown>(
      `/events/${encodeURIComponent(id)}/political-parties/${encodeURIComponent(relationId)}`,
      { method: 'PATCH', body: { sideId } },
    ),
  removeRelation: (id: string, relationId: string) =>
    httpRequest<void>(
      `/events/${encodeURIComponent(id)}/relations/${encodeURIComponent(relationId)}`,
      { method: 'DELETE' },
    ),
  syncSides: (id: string, sides: EventSideSyncInput[]) =>
    httpRequest<EventSideView[]>(`/events/${encodeURIComponent(id)}/sides`, {
      method: 'PUT',
      body: { sides },
    }),
  getSideUnits: (id: string) =>
    httpRequest<EventSideUnitView[]>(`/events/${encodeURIComponent(id)}/side-units`),
  addSideUnit: (
    eventId: string,
    sideId: string,
    dto: {
      militaryUnitId: string
      role?: string | null
      note?: string | null
      order?: number
    },
  ) =>
    httpRequest<EventSideUnitView[]>(
      `/events/${encodeURIComponent(eventId)}/sides/${encodeURIComponent(sideId)}/units`,
      {
        method: 'POST',
        body: dto,
      },
    ),
  getOverview: (id: string) =>
    httpRequest<EventOverviewResponse>(`/events/${encodeURIComponent(id)}/overview`),
  getStatehood: (params: { countryId?: string; historicalCountryId?: string }) =>
    httpRequest<CountryStatehoodEvents>('/events/statehood', { query: params }),
  getContemporaryLeaders: (params: {
    date: string
    datePrecision?: string
    endDate?: string
    endDatePrecision?: string
    countryIds?: string
    historicalCountryIds?: string
  }) =>
    httpRequest<ContemporaryLeaderCandidate[]>('/events/contemporary-leaders', {
      query: params,
    }),
  getDeleted: () => httpRequest<EventItem[]>('/events/deleted/list'),
  restore: (id: string) =>
    httpRequest<EventItem>(`/events/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),
  removePermanent: (id: string) =>
    httpRequest<void>(`/events/${encodeURIComponent(id)}/permanent`, {
      method: 'DELETE',
    }),
  promoteToCollection: (
    id: string,
    sections: {
      sectionId: string
      to: 'background' | 'aftermath' | 'child'
      title?: string
    }[],
  ) =>
    httpRequest<EventItem>(`/events/${encodeURIComponent(id)}/split`, {
      method: 'POST',
      body: { sections },
    }),
  create: (dto: CreateEventPayload) =>
    httpRequest<EventItem>('/events', {
      method: 'POST',
      body: dto,
    }),
  update: (id: string, dto: UpdateEventPayload) =>
    httpRequest<EventItem>(`/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dto,
    }),
  remove: (id: string, withChildren = false) =>
    httpRequest<void>(`/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      query: withChildren ? { withChildren: 'true' } : undefined,
    }),
}

/** 병력·사상자 같은 수치 */
export const observationsApi = {
  getMetrics: () => httpRequest<MetricDefinition[]>('/metric-definitions'),
  create: (
    dto: ObservationValueInput & {
      subjectType: ObservationSubjectType
      subjectId: string
      metricKey: string
      method?: 'ESTIMATED'
      start?: { era: 'BC' | 'AD'; year: number }
    },
  ) =>
    httpRequest<EventObservation>('/observations', { method: 'POST', body: dto }),
  update: (id: string, dto: ObservationValueInput) =>
    httpRequest<EventObservation>(`/observations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: dto,
    }),
  remove: (id: string) =>
    httpRequest<void>(`/observations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}

export const commentsApi = {
  list: (recordId: string) =>
    httpRequest<CommentItem[]>('/comments', {
      query: { ownerType: 'EVENT', recordId },
    }),
  create: (recordId: string, content: string) =>
    httpRequest<CommentItem>('/comments', {
      method: 'POST',
      body: { ownerType: 'EVENT', recordId, content },
    }),
  remove: (id: string) =>
    httpRequest<void>(`/comments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}

export const countriesApi = {
  getAll: () => httpRequest<Country[]>('/countries'),
  getById: (id: string) =>
    httpRequest<Country>(`/countries/${encodeURIComponent(id)}`),
  /** 보낸 칸만 바뀐다 */
  update: (id: string, dto: UpdateCountryPayload) =>
    httpRequest<Country>(`/countries/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dto,
    }),
}

export const historicalCountriesApi = {
  getAll: (entityKind?: string) =>
    httpRequest<HistoricalCountry[]>('/historical-countries', {
      query: { entityKind },
    }),
  getById: (id: string) =>
    httpRequest<HistoricalCountry>(
      `/historical-countries/${encodeURIComponent(id)}`,
    ),
  create: (dto: CreateHistoricalCountryPayload) =>
    httpRequest<HistoricalCountry>('/historical-countries', {
      method: 'POST',
      body: dto,
    }),
  /** 보낸 칸만 바뀐다 */
  update: (id: string, dto: UpdateHistoricalCountryPayload) =>
    httpRequest<HistoricalCountry>(`/historical-countries/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dto,
    }),
}

const scopeQuery = ({ id, isHistorical }: NationScope) =>
  isHistorical ? { historicalCountryId: id } : { countryId: id }

const scopePath = ({ id, isHistorical }: NationScope) =>
  `/${isHistorical ? 'historical-countries' : 'countries'}/${encodeURIComponent(id)}`

export type NationRecordPath =
  | '/laws'
  | '/political-parties'
  | '/administration-departments'
  | '/treaties'
  | '/military-units'
  | '/elections'
  | '/political-systems'
  | '/organizations'
  | '/companies'
  | '/natural-features'
  | '/infrastructures'
  | '/cities/administrative-divisions'

/** 고칠 때 PATCH가 아니라 PUT을 받는 곳. 여기도 보낸 칸만 바뀐다 */
const PUT_PATHS: ReadonlySet<NationRecordPath> = new Set([
  '/treaties',
  '/political-systems',
  '/organizations',
  '/companies',
])

/** 교역 한 줄에서 서버가 받는 칸. 목록을 통째로 바꿔 적으므로 하나라도 빠지면 그 내용이 사라진다 */
const TRADE_ITEM_FIELDS: ReadonlySet<string> = new Set([
  'direction',
  'grain',
  'commodityId',
  'name',
  'categoryId',
  'hsCode',
  'partnerCountryId',
  'partnerHistoricalCountryId',
  'partnerOrganizationId',
  'partnerLabel',
  'value',
  'sharePct',
  'quantity',
  'quantityUnit',
  'unitPrice',
  'priceBasis',
  'rankInDirection',
  'yoyPct',
  'channel',
  'restriction',
  'tariffRatePct',
  'isReExport',
  'transportMode',
  'routeName',
  'portName',
  'relatedEventId',
  'relatedTreatyId',
  'relatedCompanyId',
  'isEstimate',
  'sourceNote',
  'notes',
  'sortOrder',
])

/** 사건을 품은 기록마다 모양이 달라 하나로 맞춘다 */
interface RawRecordEvent {
  eventId?: string
  title?: string
  role?: string | null
  roleDescription?: string | null
  startYear?: number | null
  startEra?: 'BC' | 'AD' | null
  event?: {
    id: string
    title: string
    startYear?: number | null
    startEra?: 'BC' | 'AD' | null
  } | null
}

/** 나라 하나에 딸린 기록들 */
export const nationRecordsApi = {
  election: (id: string) =>
    httpRequest<ElectionDetail>(`/elections/${encodeURIComponent(id)}`),
  partyResults: (id: string) =>
    httpRequest<PartyElectionResult[]>(
      `/political-parties/${encodeURIComponent(id)}/election-results`,
    ),
  cabinet: (id: string) =>
    httpRequest<CabinetOverview>(
      `/government-positions/cabinets/${encodeURIComponent(id)}/overview`,
    ),
  companies: () => httpRequest<NationCompany[]>('/companies'),
  company: (id: string) =>
    httpRequest<NationCompany>(`/companies/${encodeURIComponent(id)}`),
  ethnicities: (scope: NationScope) =>
    httpRequest<NationEthnicity[]>('/ethnicities', { query: scopeQuery(scope) }),
  /** 그 기록이 나오는 사건들 */
  eventsOf: async (
    path:
      | '/political-parties'
      | '/administration-departments'
      | '/military-units'
      | '/companies',
    id: string,
  ): Promise<RecordEvent[]> => {
    const rows = await httpRequest<RawRecordEvent[]>(
      `${path}/${encodeURIComponent(id)}/events`,
    )
    return rows.flatMap((row) => {
      const eventId = row.event?.id ?? row.eventId
      const title = row.event?.title ?? row.title
      return eventId && title
        ? [
            {
              id: eventId,
              title,
              note: row.roleDescription ?? null,
              year: row.event?.startYear ?? row.startYear ?? null,
              era: row.event?.startEra ?? row.startEra ?? null,
            },
          ]
        : []
    })
  },
  tenures: (scope: NationScope) =>
    httpRequest<NationTenure[]>(`/government-positions${scopePath(scope)}/tenures`),
  cabinets: (scope: NationScope) =>
    httpRequest<NationCabinet[]>('/government-positions/cabinets', {
      query: scopeQuery(scope),
    }),
  politicalSystems: (scope: NationScope) =>
    httpRequest<PoliticalSystem[]>('/political-systems', { query: scopeQuery(scope) }),
  parties: (scope: NationScope) =>
    httpRequest<NationParty[]>('/political-parties', { query: scopeQuery(scope) }),
  elections: (scope: NationScope) =>
    httpRequest<NationElection[]>('/elections', { query: scopeQuery(scope) }),
  laws: (scope: NationScope) =>
    httpRequest<NationLaw[]>('/laws', { query: scopeQuery(scope) }),
  lawTypes: () => httpRequest<{ id: string; name: string }[]>('/law-types'),
  departments: (scope: NationScope) =>
    httpRequest<NationDepartment[]>('/administration-departments', {
      query: { ...scopeQuery(scope), take: 500 },
    }),
  treaties: async (scope: NationScope) =>
    (
      await httpRequest<{ items: NationTreaty[] }>('/treaties', {
        query: scopeQuery(scope),
      })
    ).items,
  units: (scope: NationScope) =>
    httpRequest<NationUnit[]>('/military-units', { query: scopeQuery(scope) }),
  organizations: (scope: NationScope) =>
    httpRequest<NationOrganization[]>('/organizations', { query: scopeQuery(scope) }),
  memberships: (scope: NationScope) =>
    httpRequest<NationOrganizationMembership[]>('/organizations/country-memberships', {
      query: scopeQuery(scope),
    }),
  territoryChanges: (scope: NationScope) =>
    httpRequest<TerritoryChange[]>(`${scopePath(scope)}/territory-changes`),
  transitions: (historicalCountryId: string) =>
    httpRequest<NationTransition[]>(
      `/historical-countries/${encodeURIComponent(historicalCountryId)}/transitions`,
    ),
  members: (historicalCountryId: string) =>
    httpRequest<NationMembership[]>(
      `/historical-countries/${encodeURIComponent(historicalCountryId)}/memberships`,
    ),
  holdings: (historicalCountryId: string) =>
    httpRequest<RegionHolding[]>('/region-holdings', { query: { historicalCountryId } }),
  trades: (scope: NationScope) =>
    httpRequest<TradeRecord[]>('/trade/records', { query: scopeQuery(scope) }),
  divisions: (scope: NationScope) =>
    httpRequest<NationDivision[]>('/cities/administrative-divisions', {
      query: scopeQuery(scope),
    }),
  divisionUnits: (scope: NationScope) =>
    httpRequest<DivisionUnit[]>('/cities/admin-division-configs', {
      query: scopeQuery(scope),
    }),
  addDivisionUnit: (body: Record<string, unknown>) =>
    httpRequest<{ id: string }>('/cities/admin-division-configs', { method: 'POST', body }),
  cities: (countryId: string) =>
    httpRequest<NationCity[]>('/cities', { query: { countryId } }),
  nature: (countryId: string) =>
    httpRequest<GroundItem[]>('/natural-features', { query: { countryId } }),
  facilities: (countryId: string) =>
    httpRequest<GroundItem[]>('/infrastructures', { query: { countryId } }),
  bonds: (countryId: string) =>
    httpRequest<BondYield[]>(`/countries/${encodeURIComponent(countryId)}/bond-yields`),
  demographics: (countryId: string) =>
    httpRequest<DemographicRow[]>(
      `/countries/${encodeURIComponent(countryId)}/demographic-indicators`,
    ),
  /** id가 없으면 새로 올리고, 있으면 보낸 칸만 고친다 */
  write: (
    path: NationRecordPath,
    id: string | null,
    body: Record<string, unknown>,
  ) =>
    httpRequest<{ id: string }>(id ? `${path}/${encodeURIComponent(id)}` : path, {
      method: !id ? 'POST' : PUT_PATHS.has(path) ? 'PUT' : 'PATCH',
      body,
    }),
  /** 한 해의 수치 — 같은 해(와 만기)가 있으면 보낸 칸만 고친다 */
  writeFigure: (
    countryId: string,
    what: 'demographic-indicators' | 'bond-yields',
    body: Record<string, unknown>,
  ) =>
    httpRequest<unknown>(`/countries/${encodeURIComponent(countryId)}/${what}`, {
      method: 'POST',
      body,
    }),
  removeFigure: (
    countryId: string,
    what: 'demographic-indicators' | 'bond-yields',
    key: string,
  ) =>
    httpRequest<void>(`/countries/${encodeURIComponent(countryId)}/${what}/${key}`, {
      method: 'DELETE',
    }),
  /** 서버가 보내지 않은 칸을 비우므로 적혀 있던 것을 함께 보낸다. 물건 목록은 보내지 않아야 그대로 남는다 */
  writeTrade: (
    scope: NationScope,
    saved: TradeRecord | null,
    change: Pick<
      TradeRecord,
      'year' | 'exportValue' | 'importValue' | 'currencyCode' | 'valueScale' | 'sourceName'
    >,
    items?: Record<string, unknown>[],
  ) =>
    httpRequest<TradeRecord>('/trade/records', {
      method: 'POST',
      body: {
        ...scopeQuery(scope),
        era: saved?.era ?? 'AD',
        periodEndYear: saved?.periodEndYear,
        aggregation: saved?.aggregation,
        priceNote: saved?.priceNote,
        priceBasis: saved?.priceBasis,
        sourceUrl: saved?.sourceUrl,
        isEstimate: saved?.isEstimate,
        confidence: saved?.confidence,
        note: saved?.note,
        ...change,
        items,
      },
    }),
  tradeGoods: () => httpRequest<TradeGood[]>('/trade/commodities'),
  /** 방금 적힌 그대로를 다시 받아 한 줄만 바꾸고, 나머지는 받은 대로 돌려보낸다 */
  changeTradeItems: async (
    scope: NationScope,
    tradeId: string,
    change: (items: TradeItem[]) => (TradeItem | TradeItemDraft)[],
    /** 고치거나 지울 줄 */
    targetId?: string,
  ) => {
    const current = await httpRequest<TradeRecord>(
      `/trade/records/${encodeURIComponent(tradeId)}`,
    )
    const items = current.items ?? []
    if (targetId && !items.some((item) => item.id === targetId))
      throw new Error('그사이 목록이 바뀌었어요. 화면을 당겨 새로 본 뒤 다시 해 주세요.')
    const { year, exportValue, importValue, currencyCode, valueScale, sourceName } = current
    return nationRecordsApi.writeTrade(
      scope,
      current,
      { year, exportValue, importValue, currencyCode, valueScale, sourceName },
      change(items).map((item) => ({
        // 새로 적은 줄은 맨 뒤에 선다
        sortOrder: Math.max(-1, ...items.map((row) => row.sortOrder ?? 0)) + 1,
        ...Object.fromEntries(
          Object.entries(item).filter(([key]) => TRADE_ITEM_FIELDS.has(key)),
        ),
      })),
    )
  },
  /** 선거의 후보나 국민투표의 답. id가 없으면 새로 올린다 */
  writeVote: (
    electionId: string,
    what: 'candidacies' | 'ballot-options',
    id: string | null,
    body: Record<string, unknown>,
  ) =>
    httpRequest<{ id: string }>(
      `/elections/${encodeURIComponent(electionId)}/${what}${id ? `/${encodeURIComponent(id)}` : ''}`,
      { method: id ? 'PATCH' : 'POST', body },
    ),
  writeVoteResult: (
    electionId: string,
    what: 'candidacies' | 'ballot-options',
    id: string,
    body: { voteSharePercent?: string | null; elected?: boolean },
  ) =>
    httpRequest<unknown>(
      `/elections/${encodeURIComponent(electionId)}/${what}/${encodeURIComponent(id)}/result`,
      { method: 'PUT', body },
    ),
  removeVote: (electionId: string, what: 'candidacies' | 'ballot-options', id: string) =>
    httpRequest<void>(
      `/elections/${encodeURIComponent(electionId)}/${what}/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  writeAlliance: (electionId: string, id: string | null, body: Record<string, unknown>) =>
    httpRequest<unknown>(
      `/elections/${encodeURIComponent(electionId)}/alliances${id ? `/${encodeURIComponent(id)}` : ''}`,
      { method: id ? 'PATCH' : 'POST', body },
    ),
  removeAlliance: (electionId: string, id: string) =>
    httpRequest<void>(
      `/elections/${encodeURIComponent(electionId)}/alliances/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  /** 서버가 목록을 통째로 바꿔 적으므로, 방금 받은 목록에서 한 줄만 바꿔 모두 보낸다. change가 null이면 지운다 */
  writeCompanyHistory: async (
    companyId: string,
    historyId: string | null,
    change: Partial<CompanyHistory> | null,
  ) => {
    const { histories = [] } = await nationRecordsApi.company(companyId)
    if (historyId && !histories.some((history) => history.id === historyId))
      throw new Error('이 대목은 이미 지워졌어요. 화면을 당겨 새로 불러와 주세요.')
    const kept = histories
      .filter((history) => change || history.id !== historyId)
      .map((history) => (history.id === historyId ? { ...history, ...change } : history))
      .map(
        ({
          id,
          type,
          title,
          occurredAt,
          occurredAtPrecision,
          content,
          note,
          stockPrice,
          marketCap,
          currency,
          order,
        }) => ({
          id,
          type,
          title,
          occurredAt,
          occurredAtPrecision,
          content,
          note,
          stockPrice,
          marketCap,
          currency,
          order,
        }),
      )
    const last = Math.max(-1, ...histories.map((history) => history.order ?? -1))
    return httpRequest<unknown>(`/companies/${encodeURIComponent(companyId)}`, {
      method: 'PUT',
      body: { histories: historyId ? kept : [...kept, { ...change, order: last + 1 }] },
    })
  },
  writePartyResult: (
    electionId: string,
    partyId: string,
    body: { seatsWon?: number | null; voteSharePercent?: string | null },
  ) =>
    httpRequest<unknown>(
      `/elections/${encodeURIComponent(electionId)}/party-results/${encodeURIComponent(partyId)}`,
      { method: 'PUT', body },
    ),
  removePartyResult: (electionId: string, partyId: string) =>
    httpRequest<void>(
      `/elections/${encodeURIComponent(electionId)}/party-results/${encodeURIComponent(partyId)}`,
      { method: 'DELETE' },
    ),
  writeCabinet: (
    cabinetId: string,
    body: { name?: string | null; description?: string | null },
  ) =>
    httpRequest<unknown>(`/government-positions/cabinets/${encodeURIComponent(cabinetId)}`, {
      method: 'PATCH',
      body,
    }),
  /** 내각을 함께 꾸린 정당. linkId가 없으면 새로 잇는다 */
  writeCabinetParty: (
    cabinetId: string,
    linkId: string | null,
    body: { partyId?: string; role: string },
  ) =>
    httpRequest<unknown>(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/political-parties${linkId ? `/${encodeURIComponent(linkId)}` : ''}`,
      { method: linkId ? 'PATCH' : 'POST', body },
    ),
  removeCabinetParty: (cabinetId: string, linkId: string) =>
    httpRequest<void>(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/political-parties/${encodeURIComponent(linkId)}`,
      { method: 'DELETE' },
    ),
  /** 내각이 이어진 동안 자리에 있었지만 아직 명단에 없는 사람 */
  suggestedMembers: (cabinetId: string) =>
    httpRequest<NationTenure[]>(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/suggested-members`,
    ),
  addCabinetMember: (cabinetId: string, tenureId: string) =>
    httpRequest<unknown>(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/members`,
      { method: 'POST', body: { tenureId } },
    ),
  removeCabinetMember: (cabinetId: string, tenureId: string) =>
    httpRequest<void>(
      `/government-positions/cabinets/${encodeURIComponent(cabinetId)}/members/${encodeURIComponent(tenureId)}`,
      { method: 'DELETE' },
    ),
  remove: (path: string, id: string) =>
    httpRequest<void>(`${path}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export const weaponsApi = {
  list: () => httpRequest<WeaponCatalogItem[]>('/weapons'),
  create: (dto: {
    kind: WeaponKind
    name: string
    category?: string
    introducedYear?: number
    countryId?: string
    historicalCountryId?: string
  }) =>
    httpRequest<WeaponCatalogItem>('/weapons', { method: 'POST', body: dto }),
}

export const departmentsApi = {
  list: () =>
    httpRequest<AgencyItem[]>('/administration-departments', {
      query: { take: 500 },
    }),
  /** 어느 나라 기관인지 반드시 함께 보낸다 */
  create: (dto: {
    name: string
    countryId?: string
    historicalCountryId?: string
  }) =>
    httpRequest<AgencyItem>('/administration-departments', {
      method: 'POST',
      body: dto,
    }),
}

export const militaryUnitsApi = {
  list: () => httpRequest<AgencyItem[]>('/military-units'),
  create: (dto: CreateMilitaryUnitPayload) =>
    httpRequest<{
      id: string
      name: string
      unitType?: string | null
      branch?: string | null
      countryId?: string | null
      historicalCountryId?: string | null
    }>('/military-units', {
      method: 'POST',
      body: dto,
    }),
}

export const treatiesApi = {
  create: (dto: {
    name: string
    type?: string
    signDate?: string
    location?: string | null
    summary?: string | null
    signatories?: {
      countryId?: string | null
      historicalCountryId?: string | null
      participationType?: string
    }[]
  }) =>
    httpRequest<{ id: string; name: string }>('/treaties', {
      method: 'POST',
      body: dto,
    }),
  linkEvent: (
    treatyId: string,
    dto: {
      eventId: string
      linkType?: 'SIGNING' | 'RATIFICATION' | 'VIOLATION' | 'RELATED'
    },
  ) =>
    httpRequest<{ id: string }>(
      `/treaties/${encodeURIComponent(treatyId)}/events`,
      {
        method: 'POST',
        body: {
          eventId: dto.eventId,
          linkType: dto.linkType ?? 'SIGNING',
        },
      },
    ),
}

/** 예전에 적은 가문은 해가 날짜 글에만 있어, 그 해를 옮겨 어디서나 보이게 한다 */
const withYears = <Item extends Dynasty>(dynasty: Item): Item => ({
  ...dynasty,
  ...(dynasty.startYear == null && dynasty.startDate
    ? { startEra: 'AD', startYear: Number(dynasty.startDate.slice(0, 4)) }
    : {}),
  ...(dynasty.endYear == null && dynasty.endDate
    ? { endEra: 'AD', endYear: Number(dynasty.endDate.slice(0, 4)) }
    : {}),
})

const rulePath = (dynastyId: string, isHistorical: boolean) =>
  `/dynasties/${encodeURIComponent(dynastyId)}/${isHistorical ? 'historical' : 'modern'}-rules`

export const dynastiesApi = {
  getAll: async () => (await httpRequest<Dynasty[]>('/dynasties')).map(withYears),
  getDetail: async (id: string) =>
    withYears(
      await httpRequest<DynastyDetail>(`/dynasties/${encodeURIComponent(id)}/detail`),
    ),
  /** id가 없으면 새로 올리고, 있으면 보낸 칸만 고친다 */
  write: (id: string | null, body: Record<string, unknown>) =>
    httpRequest<{ id: string }>(id ? `/dynasties/${encodeURIComponent(id)}` : '/dynasties', {
      method: id ? 'PUT' : 'POST',
      body,
    }),
  writeRule: (
    dynastyId: string,
    isHistorical: boolean,
    ruleId: string | null,
    body: Record<string, unknown>,
  ) =>
    httpRequest<unknown>(
      `${rulePath(dynastyId, isHistorical)}${ruleId ? `/${encodeURIComponent(ruleId)}` : ''}`,
      { method: ruleId ? 'PATCH' : 'POST', body },
    ),
  removeRule: (dynastyId: string, isHistorical: boolean, ruleId: string) =>
    httpRequest<unknown>(
      `${rulePath(dynastyId, isHistorical)}/${encodeURIComponent(ruleId)}`,
      { method: 'DELETE' },
    ),
}

export const searchApi = {
  global: async (queryText: string) => {
    const res = await httpRequest<
      { items: EntitySearchItem[] } | EntitySearchItem[]
    >('/entity-link-search', { query: { q: queryText } })
    return Array.isArray(res) ? res : (res.items ?? [])
  },
}

export const uploadApi = {
  image: (params: {
    uri: string
    fileName?: string | null
    mimeType?: string | null
    category: UploadCategory
  }) => uploadImageAsset(params),
}

export const SHARED_AI_MODELS: AiModelSpec[] = [
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    assistLabel: 'Gemini 3 Flash (빠른 초안 · 추천)',
    speedLabel: '약 2~5초',
    tierHint: 'FREE_AVAILABLE',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    assistLabel: 'Gemini 3.5 Flash (균형형)',
    speedLabel: '약 2~6초',
    tierHint: 'FREE_AVAILABLE',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    assistLabel: 'Gemini 4 Hydrogen (추론 · 무료)',
    speedLabel: '약 10~18초',
    tierHint: 'FREE_AVAILABLE',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    assistLabel: 'Gemini 3.5 Flash Lite (초고속)',
    speedLabel: '약 1~3초',
    tierHint: 'FREE_AVAILABLE',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    assistLabel: 'Gemini 4 Neon (고성능 추론)',
    speedLabel: '약 5~12초',
    tierHint: 'PAID_ONLY',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    assistLabel: 'Gemini 4 Carbon (심층 사료 해석)',
    speedLabel: '약 12~25초',
    tierHint: 'PAID_ONLY',
  },
]

export const aiApi = {
  assistEventForm: (input: {
    promptOrText: string
    scope?: 'basic' | 'full'
    currentTitle?: string
    currentDomain?: string
    currentEventType?: string | null
    parentEventContext?: {
      id?: string
      title: string
      dateLabel?: string | null
    } | null
    participantHints?: string[]
    preferredModel?: string
  }) =>
    httpRequest<EventFormAssistResponse>('/ai/assist/event-form', {
      method: 'POST',
      body: input,
      // 최근 일은 인터넷에서 확인하고 쓰느라 더 걸린다
      timeoutMs: 120000,
    }),

  assistPersonForm: (input: {
    promptOrText: string
    contextHint?: string | null
    currentName?: string
    currentSurname?: string
    countryId?: string | null
    historicalCountryId?: string | null
    excludePersonId?: string | null
    preferredModel?: string
  }) =>
    httpRequest<PersonFormAssistResponse>('/ai/assist/person-form', {
      method: 'POST',
      body: input,
      timeoutMs: 60000,
    }),

  assistHistoricalCountryForm: (input: {
    promptOrText: string
    currentName?: string
    editingHistoricalCountryId?: string
    preferredModel?: string
  }) =>
    httpRequest<HistoricalCountryFormAssistResponse>(
      '/ai/assist/historical-country-form',
      {
        method: 'POST',
        body: input,
        timeoutMs: 60000,
      },
    ),

  assistEventNarrative: (input: {
    eventId: string
    targetKind?: 'background' | 'narrative' | 'aftermath'
    focusPrompt?: string
    preferredModel?: string
  }) =>
    httpRequest<EventNarrativeAssistResponse>('/ai/assist/event-narrative', {
      method: 'POST',
      body: input,
      timeoutMs: 60000,
    }),

  assistPersonBiography: (input: {
    personId: string
    mode: 'write' | 'enrich'
    focusPrompt?: string
    preferredModel?: string
  }) =>
    httpRequest<PersonBiographyAssistResponse>('/ai/assist/person-biography', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  findFamily: (input: { personId: string; preferredModel?: string }) =>
    httpRequest<PersonFamilyAssistResponse>('/ai/assist/person-family', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  findTenures: (input: { personId: string; preferredModel?: string }) =>
    httpRequest<PersonTenuresAssistResponse>('/ai/assist/person-tenures', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  suggestCausalLinks: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventCausalLinksResponse>('/ai/assist/event-causal-links', {
      method: 'POST',
      body: { ...input, side: 'BOTH' },
      timeoutMs: 150000,
    }),

  fillEventGaps: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventGapFillResponse>('/ai/assist/event-gap-fill', {
      method: 'POST',
      body: input,
      timeoutMs: 150000,
    }),

  suggestTerritories: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventTerritoryAssistResponse>('/ai/assist/event-territory', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  suggestNumbers: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventMetricsAssistResponse>('/ai/assist/event-metrics', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  suggestWeapons: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventWeaponsAssistResponse>('/ai/assist/event-weapons', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  suggestSides: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventSidesAssistResponse>('/ai/assist/event-sides', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  suggestDoctrine: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventDoctrineAssistResponse>('/ai/assist/event-doctrine', {
      method: 'POST',
      body: input,
      timeoutMs: 100000,
    }),

  suggestPhases: (input: { eventId: string; preferredModel?: string }) =>
    httpRequest<EventCollectionPlanResponse>(
      '/ai/assist/event-collection-plan',
      {
        method: 'POST',
        body: { ...input, mode: 'phases' },
        timeoutMs: 100000,
      },
    ),

  suggestChildEvents: (input: {
    eventId: string
    preferredModel?: string
    /** 이미 보여 준 제안 — 더 찾을 때 다시 나오지 않게 */
    excludeTitles?: string[]
  }) =>
    httpRequest<EventCollectionPlanResponse>(
      '/ai/assist/event-collection-plan',
      {
        method: 'POST',
        body: { ...input, mode: 'children' },
        // 요즘까지 이어진 일은 해마다 인터넷에서 찾아 온 뒤에 쓴다
        timeoutMs: 180000,
      },
    ),

  queryRag: (input: {
    question: string
    domainFilter?: string | null
    preferredModel?: string
  }) =>
    httpRequest<RagQueryResponse>('/ai/rag/query', {
      method: 'POST',
      body: input,
      timeoutMs: 60000,
    }),
}
