import { getApiConnection } from '../client'

export type Ethnicity = {
  id: string
  name: string
  nameLocal: string | null
  description: string | null
  thumbnailUrl: string | null
  parentId: string | null
  /** 언어 계통 (예: 인도유럽어족 › 게르만어파) */
  languageFamily?: string | null
  /** 이후 — 동화·소멸·후손 민족 */
  legacyNote?: string | null
  parent?: { id: string; name: string } | null
  /** 전체 목록에서만 — 하위 민족 수 */
  childCount?: number
  /** 전체 목록에서만 — 연결된 현대 국가 수 */
  countryCount?: number
  /** 전체 목록에서만 — 연결된 역사 국가 수 */
  historicalCountryCount?: number
  /** 전체 목록에서만 — 기원·이동 기록 수 */
  presenceCount?: number
  /** 전체 목록에서만 — 활동 시기(음수 = 기원전) */
  spanStartYear?: number | null
  spanEndYear?: number | null
  createdAt: string
  updatedAt: string
}

/** 민족에 연결된 나라 */
export type EthnicityLinkedCountry = {
  id: string
  name: string
  /** 역사 국가의 존속기간 — 현대 국가는 null */
  periodLabel: string | null
  /** 지도용 위치 */
  latitude?: number | null
  longitude?: number | null
  /** 부호 있는 연도(음수 = 기원전) — 현대 국가는 null */
  startYear?: number | null
  endYear?: number | null
  /** STATE/REGIME/PERIOD/PEOPLE — 현대 국가는 null */
  entityKind?: string | null
}

export type EthnicityPresenceKind = 'ORIGIN' | 'HOMELAND' | 'MIGRATION' | 'SETTLEMENT'

/** 기원지·거주지·이동·정착 기록 */
export type EthnicityPresence = {
  id: string
  ethnicityId: string
  kind: EthnicityPresenceKind
  /** 음수 = 기원전 */
  startYear: number | null
  endYear: number | null
  regionLabel: string
  latitude: number | null
  longitude: number | null
  radiusKm: number | null
  /** [[lat, lng], ...] — 이동 경로 */
  path: Array<[number, number]> | null
  note: string | null
}

export type EthnicityPresenceInput = Omit<EthnicityPresence, 'id' | 'ethnicityId'>

export type EthnicityLinks = {
  countries: EthnicityLinkedCountry[]
  historicalCountries: EthnicityLinkedCountry[]
}

export type EthnicityLinksChange = {
  countryIds?: string[]
  historicalCountryIds?: string[]
}

export type CreateEthnicityInput = {
  name: string
  nameLocal?: string | null
  description?: string | null
  thumbnailUrl?: string | null
  parentId?: string | null
  languageFamily?: string | null
  legacyNote?: string | null
}

export type UpdateEthnicityInput = {
  name?: string
  nameLocal?: string | null
  description?: string | null
  thumbnailUrl?: string | null
  parentId?: string | null
  languageFamily?: string | null
  legacyNote?: string | null
}

async function request<T>(
  path: string,
  // RequestInit['body'](BodyInit)와 교차되면 객체 body 전달이 막히므로 body를 분리해 unknown으로 받음
  options?: Omit<RequestInit, 'body'> & { method?: string; body?: unknown },
): Promise<T> {
  const conn = getApiConnection()
  const url = `${conn.host}${path}`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(conn.headers as Record<string, string>),
  }
  const res = await fetch(url, {
    ...options,
    headers: { ...headers, ...options?.headers },
    method: options?.method ?? 'GET',
    body:
      options?.body != null
        ? typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body)
        : undefined,
  })
  if (res.status === 204) return undefined as T
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `HTTP ${res.status}`)
  }
  if (res.headers.get('content-type')?.includes('application/json')) {
    return res.json() as Promise<T>
  }
  return undefined as T
}

export const ethnicityApi = {
  getAll: async (params?: { countryId?: string; historicalCountryId?: string }): Promise<Ethnicity[]> => {
    const search = new URLSearchParams()
    if (params?.countryId) search.set('countryId', params.countryId)
    if (params?.historicalCountryId) search.set('historicalCountryId', params.historicalCountryId)
    const q = search.toString()
    const path = q ? `/ethnicities?${q}` : '/ethnicities'
    const list = await request<Ethnicity[]>(path)
    return Array.isArray(list) ? list : []
  },

  getById: async (id: string): Promise<Ethnicity | null> => {
    const item = await request<Ethnicity | null>(`/ethnicities/${encodeURIComponent(id)}`)
    return item ?? null
  },

  create: async (data: CreateEthnicityInput): Promise<Ethnicity> => {
    return request<Ethnicity>('/ethnicities', { method: 'POST', body: data })
  },

  update: async (id: string, data: UpdateEthnicityInput): Promise<Ethnicity> => {
    return request<Ethnicity>(`/ethnicities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: data,
    })
  },

  delete: async (id: string): Promise<void> => {
    await request<void>(`/ethnicities/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  /** 이 민족에 연결된 현대·역사 국가 */
  getLinks: async (id: string): Promise<EthnicityLinks> => {
    return request<EthnicityLinks>(`/ethnicities/${encodeURIComponent(id)}/links`)
  },

  /** 나라 잇기 — 나라 쪽의 다른 민족 연결은 그대로 둔다 */
  connectLinks: async (id: string, change: EthnicityLinksChange): Promise<EthnicityLinks> => {
    return request<EthnicityLinks>(`/ethnicities/${encodeURIComponent(id)}/links`, {
      method: 'POST',
      body: change,
    })
  },

  /** 나라 끊기 */
  disconnectLinks: async (id: string, change: EthnicityLinksChange): Promise<EthnicityLinks> => {
    return request<EthnicityLinks>(`/ethnicities/${encodeURIComponent(id)}/links/remove`, {
      method: 'POST',
      body: change,
    })
  },

  /** 기원지·거주지·이동·정착 기록 (연도 순) */
  getPresences: async (id: string): Promise<EthnicityPresence[]> => {
    const list = await request<EthnicityPresence[]>(`/ethnicities/${encodeURIComponent(id)}/presences`)
    return Array.isArray(list) ? list : []
  },
  /** 기록 여러 개 더하기 — 하나라도 틀리면 아무것도 저장하지 않는다 */
  createPresences: async (id: string, items: EthnicityPresenceInput[]): Promise<EthnicityPresence[]> => {
    return request<EthnicityPresence[]>(`/ethnicities/${encodeURIComponent(id)}/presences`, {
      method: 'POST',
      body: { items },
    })
  },
  updatePresence: async (presenceId: string, input: EthnicityPresenceInput): Promise<EthnicityPresence> => {
    return request<EthnicityPresence>(`/ethnicities/presences/${encodeURIComponent(presenceId)}`, {
      method: 'PATCH',
      body: input,
    })
  },
  deletePresence: async (presenceId: string): Promise<void> => {
    await request<void>(`/ethnicities/presences/${encodeURIComponent(presenceId)}`, { method: 'DELETE' })
  },
  setCountryEthnicities: async (
    countryId: string,
    ethnicityIds: string[],
  ): Promise<Ethnicity[]> => {
    return request<Ethnicity[]>(
      `/ethnicities/country/${encodeURIComponent(countryId)}`,
      { method: 'PUT', body: { ethnicityIds } },
    )
  },

  setHistoricalCountryEthnicities: async (
    historicalCountryId: string,
    ethnicityIds: string[],
  ): Promise<Ethnicity[]> => {
    return request<Ethnicity[]>(
      `/ethnicities/historical-country/${encodeURIComponent(historicalCountryId)}`,
      { method: 'PUT', body: { ethnicityIds } },
    )
  },
}
