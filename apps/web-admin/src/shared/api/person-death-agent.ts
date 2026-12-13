/**
 * 죽음에 관여한 쪽(PersonDeathAgent) — 암살·처형·전사에서 '누가 죽였나'.
 *
 * GET  /persons/:id/death-agents → { asVictim(이 인물을 죽인 쪽), asAgent(이 인물이 관여한 죽음) }
 * PUT  /persons/:id/death-agents → 피살자의 가해자 목록 통째 교체(배열 순서 = 표시 순서)
 */
import { apiErrorMessageFromBody } from '@/shared/lib/get-api-error-message'
import { type PersonNameFields, getPersonDisplayName } from '@/shared/lib/person-display-name'

import { getApiConnection } from './client'

export type DeathAgentRole = 'EXECUTOR' | 'MASTERMIND' | 'ACCOMPLICE'

export const DEATH_AGENT_ROLE_LABELS: Record<DeathAgentRole, string> = {
  EXECUTOR: '실행',
  MASTERMIND: '배후',
  ACCOMPLICE: '공모',
}

export const DEATH_AGENT_ROLE_ORDER: DeathAgentRole[] = ['EXECUTOR', 'MASTERMIND', 'ACCOMPLICE']

/** 가해자 칸을 쓰는 사망 유형 — 이 밖(자연사·병사 등)엔 편집 진입을 두지 않는다 */
export const DEATH_TYPES_WITH_AGENTS = ['ASSASSINATION', 'EXECUTION', 'BATTLE'] as const

export type DeathAgentPersonRef = PersonNameFields & { id: string }

export interface PersonDeathAgent {
  id: string
  role: DeathAgentRole
  agentPerson: DeathAgentPersonRef | null
  agentOrganization: { id: string; name: string } | null
  agentLabel: string | null
  event: { id: string; title: string } | null
  note: string | null
  sortOrder: number
}

export interface PersonCausedDeath {
  id: string
  role: DeathAgentRole
  victim: DeathAgentPersonRef & {
    deathDate: string | null
    deathDatePrecision: string | null
    deathEra: string | null
    deathType: string | null
  }
  event: { id: string; title: string } | null
  note: string | null
}

export interface PersonDeathAgentsData {
  asVictim: PersonDeathAgent[]
  asAgent: PersonCausedDeath[]
}

export interface PersonDeathAgentInput {
  role: DeathAgentRole
  agentPersonId?: string | null
  agentOrganizationId?: string | null
  agentLabel?: string | null
  eventId?: string | null
  note?: string | null
}

export const personDeathAgentKeys = {
  all: ['person-death-agents'] as const,
  byPerson: (personId: string) => ['person-death-agents', personId] as const,
}

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const conn = getApiConnection()
  const res = await fetch(`${conn.host}${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...((conn.headers as Record<string, string> | undefined) ?? {}),
    },
    credentials: 'include',
    body: init?.body != null ? JSON.stringify(init.body) : undefined,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(apiErrorMessageFromBody(text) ?? `요청에 실패했습니다 (HTTP ${res.status})`)
  }
  const payload = (await res.json()) as unknown
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data
  }
  return payload as T
}

const EMPTY: PersonDeathAgentsData = { asVictim: [], asAgent: [] }

export const personDeathAgentApi = {
  list: async (personId: string): Promise<PersonDeathAgentsData> =>
    (await request<PersonDeathAgentsData | null>(
      `/persons/${encodeURIComponent(personId)}/death-agents`,
    )) ?? EMPTY,

  sync: async (personId: string, agents: PersonDeathAgentInput[]): Promise<PersonDeathAgentsData> =>
    (await request<PersonDeathAgentsData | null>(
      `/persons/${encodeURIComponent(personId)}/death-agents`,
      { method: 'PUT', body: { agents } },
    )) ?? EMPTY,
}

/** 가해자 한 줄의 표시 이름과 링크 대상 — 인물 > 조직 > 이름 글 순 */
export function describeDeathAgent(agent: Pick<PersonDeathAgent, 'agentPerson' | 'agentOrganization' | 'agentLabel'>): {
  name: string
  personId: string | null
} {
  if (agent.agentPerson) {
    return { name: getPersonDisplayName(agent.agentPerson), personId: agent.agentPerson.id }
  }
  if (agent.agentOrganization) return { name: agent.agentOrganization.name, personId: null }
  return { name: agent.agentLabel ?? '이름 미상', personId: null }
}
