/**
 * 가해자 편집 모달의 순수 함수 — 저장된 줄 ↔ 편집 줄 ↔ 저장 입력.
 */
import type {
  DeathAgentRole,
  PersonDeathAgent,
  PersonDeathAgentInput,
} from '@/shared/api/person-death-agent'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

export type AgentMode = 'person' | 'organization' | 'label'

export const AGENT_MODE_LABELS: Record<AgentMode, string> = {
  person: '인물',
  organization: '조직',
  label: '이름만',
}

export interface AgentRow {
  key: string
  role: DeathAgentRole
  mode: AgentMode
  agentPersonId: string
  agentPersonName: string
  agentOrganizationId: string
  agentLabel: string
  eventId: string
  eventTitle: string
  note: string
}

let rowSeq = 0
const nextRowKey = () => {
  rowSeq += 1
  return `agent-row-${rowSeq}`
}

export function emptyRow(): AgentRow {
  return {
    key: nextRowKey(),
    role: 'EXECUTOR',
    mode: 'person',
    agentPersonId: '',
    agentPersonName: '',
    agentOrganizationId: '',
    agentLabel: '',
    eventId: '',
    eventTitle: '',
    note: '',
  }
}

/** 저장된 줄 → 편집 줄. 인물이 있으면 인물, 없고 조직이 있으면 조직, 아니면 이름 */
export function toAgentRow(agent: PersonDeathAgent): AgentRow {
  const mode: AgentMode = agent.agentPerson ? 'person' : agent.agentOrganization ? 'organization' : 'label'
  return {
    key: nextRowKey(),
    role: agent.role,
    mode,
    agentPersonId: agent.agentPerson?.id ?? '',
    agentPersonName: agent.agentPerson ? getPersonDisplayName(agent.agentPerson) : '',
    agentOrganizationId: agent.agentOrganization?.id ?? '',
    agentLabel: agent.agentLabel ?? '',
    eventId: agent.event?.id ?? '',
    eventTitle: agent.event?.title ?? '',
    note: agent.note ?? '',
  }
}

/**
 * 편집 줄 → 저장 입력. 고른 방식(인물·조직·이름)의 칸만 보낸다 — 인물로 바꾸면 남아 있던 이름 글은 버린다.
 * 고른 방식의 칸이 비었으면 사유 문자열을 돌려준다.
 */
export function toAgentInput(row: AgentRow, index: number): PersonDeathAgentInput | string {
  const label = row.agentLabel.trim()
  const base = {
    role: row.role,
    eventId: row.eventId || null,
    note: row.note.trim() || null,
  }
  if (row.mode === 'person') {
    if (!row.agentPersonId) return `${index + 1}번째 줄: 인물을 골라 주세요`
    return { ...base, agentPersonId: row.agentPersonId, agentOrganizationId: null, agentLabel: null }
  }
  if (row.mode === 'organization') {
    if (!row.agentOrganizationId) return `${index + 1}번째 줄: 조직을 골라 주세요`
    return { ...base, agentPersonId: null, agentOrganizationId: row.agentOrganizationId, agentLabel: null }
  }
  if (!label) return `${index + 1}번째 줄: 이름을 적어 주세요`
  return { ...base, agentPersonId: null, agentOrganizationId: null, agentLabel: label }
}
