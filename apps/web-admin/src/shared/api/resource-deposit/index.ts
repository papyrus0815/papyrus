import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from '../client'

export type ResourceDepositType =
  | 'COALFIELD'
  | 'OILFIELD'
  | 'GASFIELD'
  | 'MINE'
  | 'OTHER'

export type ResourceDepositStatus = 'DEVELOPING' | 'ACTIVE' | 'CLOSED'

export type ResourceDepositResource = {
  resourceId: string
  name: string
  isPrimary: boolean
}

export type ResourceDeposit = {
  id: string
  countryId: string
  historicalCountryId: string | null
  historicalCountryName: string | null
  parentId: string | null
  parentName: string | null
  type: ResourceDepositType
  name: string
  localName: string | null
  region: string | null
  latitude: number | null
  longitude: number | null
  isOffshore: boolean
  areaSqKm: number | null
  status: ResourceDepositStatus | null
  discoveredYear: number | null
  productionStartYear: number | null
  productionEndYear: number | null
  reserves: string | null
  production: string | null
  operatorName: string | null
  description: string | null
  resources: ResourceDepositResource[]
  attributes: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

export type CreateResourceDepositInput = {
  countryId: string
  historicalCountryId?: string | null
  parentId?: string | null
  type: ResourceDepositType
  name: string
  localName?: string | null
  region?: string | null
  latitude?: number | null
  longitude?: number | null
  isOffshore?: boolean
  areaSqKm?: number | null
  status?: ResourceDepositStatus | null
  discoveredYear?: number | null
  productionStartYear?: number | null
  productionEndYear?: number | null
  reserves?: string | null
  production?: string | null
  operatorName?: string | null
  description?: string | null
  /** 넘기면 연결 자원을 통째로 바꾼다 */
  resources?: Array<{ resourceId: string; isPrimary?: boolean }>
  attributes?: Record<string, unknown> | null
}

export type UpdateResourceDepositInput = Partial<
  Omit<CreateResourceDepositInput, 'countryId'>
>

/** 자원 사전 항목 (석탄·석유·금 등) */
export type ResourceItem = {
  id: string
  name: string
  categoryId: string
  categoryName: string
}

async function request<T>(
  path: string,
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

export const resourceDepositApi = {
  list: async (params?: {
    countryId?: string
    type?: ResourceDepositType
  }): Promise<ResourceDeposit[]> => {
    const search = new URLSearchParams()
    if (params?.countryId) search.set('countryId', params.countryId)
    if (params?.type) search.set('type', params.type)
    const query = search.toString()
    const path = query ? `/resource-deposits?${query}` : '/resource-deposits'
    const list = await request<ResourceDeposit[]>(path)
    return Array.isArray(list) ? list : []
  },

  create: async (
    data: CreateResourceDepositInput,
  ): Promise<ResourceDeposit> => {
    return request<ResourceDeposit>('/resource-deposits', {
      method: 'POST',
      body: data,
    })
  },

  update: async (
    id: string,
    data: UpdateResourceDepositInput,
  ): Promise<ResourceDeposit> => {
    return request<ResourceDeposit>(
      `/resource-deposits/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: data },
    )
  },

  delete: async (id: string): Promise<void> => {
    await request<void>(`/resource-deposits/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}

export const resourceApi = {
  list: async (): Promise<ResourceItem[]> => {
    const list = await request<ResourceItem[]>('/resources')
    return Array.isArray(list) ? list : []
  },

  /** 이름으로 찾고, 없으면 만든다 */
  ensure: async (data: {
    name: string
    categoryName?: string | null
  }): Promise<ResourceItem> => {
    return request<ResourceItem>('/resources/ensure', {
      method: 'POST',
      body: data,
    })
  },
}

/** AI 매장지 초안 — 저장하지 않고 폼에 채울 값만 돌려준다 */
export type ResourceDepositFormAssistResponse = {
  type: ResourceDepositType
  name: string
  localName: string | null
  region: string | null
  latitude: number | null
  longitude: number | null
  isOffshore: boolean
  areaSqKm: number | null
  status: ResourceDepositStatus | null
  discoveredYear: number | null
  productionStartYear: number | null
  productionEndYear: number | null
  reserves: string | null
  production: string | null
  operatorName: string | null
  description: string | null
  /** resourceId가 null이면 자원 사전에 아직 없는 이름 */
  resources: Array<{ name: string; isPrimary: boolean; resourceId: string | null }>
  historicalCountryId: string | null
  historicalCountryName: string | null
  parentId: string | null
  parentName: string | null
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}

export const assistResourceDepositForm = (input: {
  promptOrText: string
  countryId: string
  currentName?: string
  currentType?: ResourceDepositType
  editingId?: string
  preferredModel?: string
}): Promise<ResourceDepositFormAssistResponse> =>
  request<ResourceDepositFormAssistResponse>(
    '/ai/assist/resource-deposit-form',
    {
      method: 'POST',
      body: {
        ...input,
        preferredModel: input.preferredModel || getSavedPreferredAiModel(),
      },
    },
  )
