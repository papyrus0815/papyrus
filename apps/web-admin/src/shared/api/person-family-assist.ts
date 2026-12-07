/**
 * 인물 상세 가족 관계 AI 찾기 — POST /ai/assist/person-family.
 * 서버는 후보와 DB 인물 매칭·상태만 준다. 연결은 기존 linkPersonFamily로 한다.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getApiConnection } from './client'

export type PersonFamilyRole =
  | 'father'
  | 'mother'
  | 'adoptiveFather'
  | 'adoptiveMother'
  | 'spouse'
  | 'child'
  | 'sibling'

export type PersonFamilyCandidateStatus =
  | 'LINKED'
  | 'MATCHED'
  | 'AMBIGUOUS'
  | 'CONFLICT'
  | 'UNREGISTERED'

export interface PersonFamilyMatch {
  personId: string
  name: string
  lifeLabel: string | null
  gender: string | null
}

export interface PersonFamilyCandidate {
  role: PersonFamilyRole
  name: string
  originalName: string | null
  lifeLabel: string | null
  evidence: string | null
  status: PersonFamilyCandidateStatus
  matches: PersonFamilyMatch[]
  current: PersonFamilyMatch | null
  marriageRank: string | null
  siblingLineage: 'FULL' | 'PATERNAL_HALF' | 'MATERNAL_HALF' | 'ADOPTIVE' | null
  isAdoptive: boolean
}

export interface PersonFamilyAssistResponse {
  candidates: PersonFamilyCandidate[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export async function findPersonFamilyWithAi(input: {
  personId: string
  preferredModel?: string
}): Promise<PersonFamilyAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/person-family`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(connection.headers as Record<string, string>),
    },
    body: JSON.stringify(input),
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
  return (await response.json()) as PersonFamilyAssistResponse
}
