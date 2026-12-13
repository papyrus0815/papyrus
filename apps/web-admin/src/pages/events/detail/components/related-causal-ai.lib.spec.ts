/**
 * 인과 도미노 'AI로 찾기' — 처음 고를 줄, 칸별 묶음, 관계 문구, 미등록 제안 → 등록 창 프리필.
 */
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({ host: '' }) }))
jest.mock('@/shared/ui/ai-form-assist-bar/ai-model-preference', () => ({ getSavedPreferredAiModel: () => undefined }))
jest.mock('@/shared/api/event-relations', () => ({
  EVENT_RELATION_LABELS: {
    LED_TO: { outgoing: '이 사건이 직접 일으킨 사건', incoming: '이 사건을 직접 일으킨 사건' },
    INFLUENCED: { outgoing: '이 사건이 배경이 된 사건', incoming: '이 사건의 배경이 된 사건' },
    RESPONSE_TO: { outgoing: '이 사건에 대응해 일어난 사건', incoming: '이 사건이 대응한 사건' },
  },
}))

import { type EventCausalSuggestion, formatCausalYear, toCreatePreset } from '@/shared/api/event-causal-links'

import { causalRelationPhrase, defaultSelectedKeys, groupCausalSuggestions } from './related-causal-ai.lib'

function suggestion(overrides: Partial<EventCausalSuggestion> & { key: string }): EventCausalSuggestion {
  return {
    side: 'BEFORE',
    relationType: 'LED_TO',
    direction: 'incoming',
    title: '보스니아 위기',
    year: 1908,
    reason: '병합이 반감을 키웠다',
    match: { id: 'bosnia', title: '보스니아 위기', dateLabel: '1908 ~ 1909' },
    possibleMatches: [],
    dateConflict: false,
    ...overrides,
  }
}

describe('defaultSelectedKeys', () => {
  it('등록 사건 중 날짜가 맞는 것만 처음에 고른다', () => {
    const keys = defaultSelectedKeys([
      suggestion({ key: 'B1' }),
      suggestion({ key: 'B2', dateConflict: true }),
      suggestion({ key: 'B3', match: null }),
    ])
    expect([...keys]).toEqual(['B1'])
  })
})

describe('groupCausalSuggestions', () => {
  it('원인 쪽 → 결과 쪽, 빈 칸은 뺀다', () => {
    const groups = groupCausalSuggestions([
      suggestion({ key: 'A1', side: 'AFTER', direction: 'outgoing' }),
      suggestion({ key: 'B1' }),
    ])
    expect(groups.map((group) => [group.label, group.items.map((item) => item.key)])).toEqual([
      ['원인 쪽', ['B1']],
      ['결과 쪽', ['A1']],
    ])
    expect(groupCausalSuggestions([suggestion({ key: 'B1' })])).toHaveLength(1)
  })
})

describe('causalRelationPhrase', () => {
  it('지금 사건 기준 문구', () => {
    expect(causalRelationPhrase({ relationType: 'INFLUENCED', direction: 'incoming' })).toBe('이 사건의 배경이 된 사건')
    expect(causalRelationPhrase({ relationType: 'RESPONSE_TO', direction: 'outgoing' })).toBe('이 사건에 대응해 일어난 사건')
  })
})

describe('toCreatePreset', () => {
  it('새 사건 기준으로 방향을 뒤집고, 연도는 1월 1일로', () => {
    expect(toCreatePreset(suggestion({ key: 'B1', match: null, title: '검은 손 결성', year: 1911 }))).toEqual({
      title: '검은 손 결성',
      startDate: '1911-01-01',
      relationType: 'LED_TO',
      direction: 'outgoing',
      description: '병합이 반감을 키웠다',
    })
  })
  it('기원전·연도 모름', () => {
    expect(toCreatePreset(suggestion({ key: 'A1', direction: 'outgoing', year: -218 })).startDate).toBe('-0218-01-01')
    expect(toCreatePreset(suggestion({ key: 'A1', direction: 'outgoing', year: null }))).toMatchObject({
      startDate: null,
      direction: 'incoming',
    })
  })
})

describe('formatCausalYear', () => {
  it('기원전 표기', () => {
    expect(formatCausalYear(-218)).toBe('기원전 218')
    expect(formatCausalYear(1914)).toBe('1914')
    expect(formatCausalYear(null)).toBeNull()
  })
})
