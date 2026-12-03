import { httpRequest, uploadImageAsset, type UploadCategory } from './http'
import type {
  AccountMe,
  AiModelSpec,
  Country,
  CreateEventPayload,
  CreatePersonPayload,
  Dynasty,
  DynastyDetail,
  EntitySearchItem,
  EventFormAssistResponse,
  EventItem,
  EventNarrativeAssistResponse,
  FamilyTreeResponse,
  HistoricalCountry,
  Person,
  PersonDetail,
  PersonFormAssistResponse,
  PersonSearchItem,
  RagQueryResponse,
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
  includeSubEvents?: boolean
}

export const qk = {
  me: ['account', 'me'] as const,
  persons: {
    all: ['persons'] as const,
    list: () => ['persons', 'list'] as const,
    detail: (id: string) => ['persons', 'detail', id] as const,
    familyTree: (id: string) => ['persons', 'family-tree', id] as const,
    byCountry: (countryId: string) => ['persons', 'by-country', countryId] as const,
    byHistoricalCountry: (hcId: string) => ['persons', 'by-historical-country', hcId] as const,
    search: (q: string) => ['persons', 'search', q] as const,
  },
  events: {
    all: ['events'] as const,
    list: (params: EventsFilterParams) => ['events', 'list', params] as const,
    count: (params: Omit<EventsFilterParams, 'offset' | 'limit'>) =>
      ['events', 'count', params] as const,
    detail: (id: string) => ['events', 'detail', id] as const,
    onThisDay: (month: number, day: number) => ['events', 'on-this-day', month, day] as const,
  },
  countries: {
    all: ['countries'] as const,
    list: () => ['countries', 'list'] as const,
    detail: (id: string) => ['countries', 'detail', id] as const,
  },
  historicalCountries: {
    all: ['historical-countries'] as const,
    list: (entityKind?: string) => ['historical-countries', 'list', entityKind ?? 'ALL'] as const,
    detail: (id: string) => ['historical-countries', 'detail', id] as const,
  },
  dynasties: {
    all: ['dynasties'] as const,
    list: () => ['dynasties', 'list'] as const,
    detail: (id: string) => ['dynasties', 'detail', id] as const,
  },
  search: (q: string) => ['entity-link-search', q] as const,
}

export const authApi = {
  login: (dto: { account: string; password: string }) =>
    httpRequest<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: dto,
      skipAuth: true,
    }),
  logout: () => httpRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
}

export const accountApi = {
  me: () => httpRequest<AccountMe | null>('/account/me'),
}

export const personsApi = {
  getAll: () => httpRequest<Person[]>('/persons'),
  getById: (id: string) => httpRequest<Person>(`/persons/${encodeURIComponent(id)}`),
  getDetail: (id: string) =>
    httpRequest<PersonDetail>(`/persons/${encodeURIComponent(id)}/detail`),
  getFamilyTree: (id: string) =>
    httpRequest<FamilyTreeResponse>(`/persons/${encodeURIComponent(id)}/family-tree`, {
      query: { includeCollaterals: 'false' },
    }),
  getByCountry: (countryId: string) =>
    httpRequest<Person[]>(`/persons/by-country/${encodeURIComponent(countryId)}`),
  getByHistoricalCountry: (hcId: string) =>
    httpRequest<Person[]>(`/persons/by-historical-country/${encodeURIComponent(hcId)}`),
  search: (q: string, limit = 25) =>
    httpRequest<PersonSearchItem[]>('/persons/search', {
      query: { q, limit },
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
        includeSubEvents: params.includeSubEvents ? 'true' : undefined,
      },
    }),
  getCount: (params: Omit<EventsFilterParams, 'offset' | 'limit'> = {}) =>
    httpRequest<{ total: number }>('/events/count', {
      query: {
        countryId: params.countryId,
        countryIds: params.countryIds,
        historicalCountryIds: params.historicalCountryIds,
        domain: params.domain,
        types: params.types,
        century: params.century,
        includeSubEvents: params.includeSubEvents ? 'true' : undefined,
      },
    }),
  getById: (id: string) => httpRequest<EventItem>(`/events/${encodeURIComponent(id)}`),
  getOnThisDay: (month: number, day: number, limit = 8) =>
    httpRequest<EventItem[]>('/events/on-this-day', {
      query: { month, day, limit },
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

export const countriesApi = {
  getAll: () => httpRequest<Country[]>('/countries'),
  getById: (id: string) => httpRequest<Country>(`/countries/${encodeURIComponent(id)}`),
}

export const historicalCountriesApi = {
  getAll: (entityKind?: string) =>
    httpRequest<HistoricalCountry[]>('/historical-countries', {
      query: { entityKind },
    }),
  getById: (id: string) =>
    httpRequest<HistoricalCountry>(`/historical-countries/${encodeURIComponent(id)}`),
}

export const dynastiesApi = {
  getAll: () => httpRequest<Dynasty[]>('/dynasties'),
  getDetail: (id: string) =>
    httpRequest<DynastyDetail>(`/dynasties/${encodeURIComponent(id)}/detail`),
}

export const searchApi = {
  global: async (q: string) => {
    const res = await httpRequest<{ items: EntitySearchItem[] } | EntitySearchItem[]>(
      '/entity-link-search',
      { query: { q } },
    )
    return Array.isArray(res) ? res : res.items ?? []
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
    currentTitle?: string
    currentDomain?: string
    preferredModel?: string
  }) =>
    httpRequest<EventFormAssistResponse>('/ai/assist/event-form', {
      method: 'POST',
      body: input,
    }),

  assistPersonForm: (input: {
    promptOrText: string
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
    }),

  assistEventNarrative: (input: {
    eventId: string
    targetKind?: 'background' | 'narrative' | 'aftermath'
    focusPrompt?: string
    preferredModel?: string
  }) =>
    httpRequest<EventNarrativeAssistResponse>('/ai/assist/event-narrative', {
      method: 'POST',
      body: input,
    }),

  queryRag: (input: {
    question: string
    domainFilter?: string | null
    preferredModel?: string
  }) =>
    httpRequest<RagQueryResponse>('/ai/rag/query', {
      method: 'POST',
      body: input,
    }),
}
