/**
 * 민족 페이지 AI — 등록 폼 채우기(POST /ai/assist/ethnicity-form)와
 * 관련 국가 찾기(POST /ai/assist/ethnicity-countries).
 * 서버는 초안·후보만 준다. 저장과 연결은 ethnicityApi로 한다.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getApiConnection } from './client'
import type { EthnicityPresenceKind } from './ethnicity'

export interface EthnicityFormAssistResponse {
  name: string | null
  nameLocal: string | null
  description: string | null
  parentName: string | null
  matchedParent: { id: string; name: string } | null
  duplicateOf: { id: string; name: string } | null
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export type EthnicityCountryKind = 'historical' | 'modern'
export type EthnicityCountryRole = 'FOUNDER' | 'MAJOR'
export type EthnicityCountryStatus = 'LINKED' | 'MATCHED' | 'AMBIGUOUS' | 'UNREGISTERED'

export interface EthnicityCountryMatch {
  id: string
  name: string
  periodLabel: string | null
}

export interface EthnicityCountryCandidate {
  kind: EthnicityCountryKind
  name: string
  periodLabel: string | null
  role: EthnicityCountryRole
  evidence: string | null
  status: EthnicityCountryStatus
  matches: EthnicityCountryMatch[]
}

export interface EthnicityCountriesAssistResponse {
  candidates: EthnicityCountryCandidate[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(connection.headers as Record<string, string>),
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const raw = await response.text()
    let message = raw
    try {
      const parsed = JSON.parse(raw) as { message?: unknown }
      if (typeof parsed.message === 'string') message = parsed.message
    } catch {
      // 본문이 JSON이 아니면 그대로 쓴다
    }
    throw new Error(message || `HTTP ${response.status}`)
  }
  return (await response.json()) as T
}

export function assistEthnicityForm(input: {
  promptOrText: string
  currentName?: string
  editingEthnicityId?: string
  preferredModel?: string
}): Promise<EthnicityFormAssistResponse> {
  return post('/ai/assist/ethnicity-form', input)
}

export function findEthnicityCountriesWithAi(input: {
  ethnicityId: string
  preferredModel?: string
}): Promise<EthnicityCountriesAssistResponse> {
  return post('/ai/assist/ethnicity-countries', input)
}

// ── 기원·거주지·이동 초안 (POST /ai/assist/ethnicity-presences) ──

export interface EthnicityPresenceDraft {
  kind: EthnicityPresenceKind
  /** 음수 = 기원전 */
  startYear: number | null
  endYear: number | null
  regionLabel: string
  latitude: number | null
  longitude: number | null
  radiusKm: number | null
  path: Array<[number, number]> | null
  note: string | null
  /** 같은 종류·같은 지역 이름의 기록이 이미 있다 */
  alreadyRecorded: boolean
}

export interface EthnicityPresencesAssistResponse {
  languageFamily: string | null
  legacyNote: string | null
  presences: EthnicityPresenceDraft[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export function draftEthnicityPresencesWithAi(input: {
  ethnicityId: string
  preferredModel?: string
}): Promise<EthnicityPresencesAssistResponse> {
  return post<EthnicityPresencesAssistResponse>('/ai/assist/ethnicity-presences', input)
}
