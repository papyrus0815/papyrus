/**
 * 가해자(PersonDeathAgent) 순수 함수 — 편집 줄 ↔ 저장 입력 변환, 표시 이름, 관여한 죽음 날짜 표기.
 */
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({ host: '' }) }))

import { describeDeathAgent, type PersonDeathAgent } from '@/shared/api/person-death-agent'
import { formatCausedDeathDate } from '@/widgets/person/person-detail-panel/person-caused-deaths-section'

import { toAgentInput, toAgentRow } from './person-death-agents-modal.lib'

const baseAgent: PersonDeathAgent = {
  id: 'a1',
  role: 'EXECUTOR',
  agentPerson: null,
  agentOrganization: null,
  agentLabel: null,
  event: null,
  note: null,
  sortOrder: 0,
}

describe('describeDeathAgent', () => {
  it('인물이 있으면 인물 이름과 링크 id', () => {
    expect(
      describeDeathAgent({ ...baseAgent, agentPerson: { id: 'p1', name: '중근', surname: '안' } }),
    ).toEqual({ name: expect.stringContaining('중근'), personId: 'p1' })
  })
  it('조직 > 이름 글 순, 링크 없음', () => {
    expect(describeDeathAgent({ ...baseAgent, agentOrganization: { id: 'o1', name: 'NKVD' }, agentLabel: 'x' })).toEqual({
      name: 'NKVD',
      personId: null,
    })
    expect(describeDeathAgent({ ...baseAgent, agentLabel: '호송병들' })).toEqual({ name: '호송병들', personId: null })
  })
})

describe('toAgentRow / toAgentInput', () => {
  it('저장된 이름 글 줄은 이름 모드로 열리고 그대로 저장된다', () => {
    const row = toAgentRow({ ...baseAgent, role: 'MASTERMIND', agentLabel: '프레데군트', note: ' 메모 ' })
    expect(row.mode).toBe('label')
    expect(toAgentInput(row, 0)).toEqual({
      role: 'MASTERMIND',
      agentPersonId: null,
      agentOrganizationId: null,
      agentLabel: '프레데군트',
      eventId: null,
      note: '메모',
    })
  })
  it('인물 모드로 바꾸면 남은 이름 글은 버린다', () => {
    const row = { ...toAgentRow({ ...baseAgent, agentLabel: '안중근' }), mode: 'person' as const, agentPersonId: 'p1' }
    expect(toAgentInput(row, 0)).toMatchObject({ agentPersonId: 'p1', agentLabel: null })
  })
  it('고른 방식의 칸이 비면 몇 번째 줄인지 알려 준다', () => {
    const row = { ...toAgentRow(baseAgent), mode: 'organization' as const }
    expect(toAgentInput(row, 2)).toBe('3번째 줄: 조직을 골라 주세요')
  })
})

describe('formatCausedDeathDate', () => {
  const victim = { id: 'v', name: '히로부미', deathDate: '1909-10-26T00:00:00.000Z', deathDatePrecision: 'day', deathEra: 'AD', deathType: 'ASSASSINATION' }
  it('정밀도만큼 적는다', () => {
    expect(formatCausedDeathDate(victim)).toBe('1909년 10월 26일')
    expect(formatCausedDeathDate({ ...victim, deathDatePrecision: 'year' })).toBe('1909년')
    expect(formatCausedDeathDate({ ...victim, deathDatePrecision: 'month' })).toBe('1909년 10월')
  })
  it('기원전은 deathEra로 판단한다', () => {
    expect(formatCausedDeathDate({ ...victim, deathDate: '0044-03-15T00:00:00.000Z', deathEra: 'BC' })).toBe('기원전 44년 3월 15일')
  })
  it('날짜 없으면 빈 문자열', () => {
    expect(formatCausedDeathDate({ ...victim, deathDate: null })).toBe('')
  })
})
