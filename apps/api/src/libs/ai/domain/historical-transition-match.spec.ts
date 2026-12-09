import {
  type AiTransitionMention,
  classifyTransitionCandidate,
  coreCountryName,
  matchingRowsFor,
  parseAiTransitions,
  type TransitionCountryRow,
  type TransitionEgoContext,
} from './historical-transition-match'

const row = (id: string, name: string, startYear: number | null, endYear: number | null): TransitionCountryRow => ({
  id,
  name,
  enName: null,
  startEra: 'AD',
  startYear,
  endEra: 'AD',
  endYear,
})

const mention = (overrides: Partial<AiTransitionMention>): AiTransitionMention => ({
  direction: 'successor',
  name: '서프랑크 왕국',
  originalName: null,
  startYear: 843,
  endYear: 987,
  eventType: 'SPLIT',
  transitionScope: 'STATE_SUCCESSION',
  evidence: null,
  ...overrides,
})

const ego = (overrides: Partial<TransitionEgoContext> = {}): TransitionEgoContext => ({
  id: 'ego',
  predecessorIds: new Set(),
  successorIds: new Set(),
  membershipIds: new Set(),
  ...overrides,
})

describe('historical-transition-match', () => {
  it('응답을 읽고 방향·유형이 틀린 항목과 중복을 버린다', () => {
    const parsed = parseAiTransitions(
      JSON.stringify({
        transitions: [
          { direction: 'successor', name: '서프랑크 왕국', eventType: 'split', startYear: 843 },
          { direction: 'successor', name: '서 프랑크 왕국', eventType: 'SPLIT' },
          { direction: 'sideways', name: '롬바르드 왕국', eventType: 'CONQUEST' },
          { direction: 'predecessor', name: '서로마 제국', eventType: 'WHATEVER' },
        ],
      }),
    )
    expect(parsed?.map((item) => [item.direction, item.name, item.eventType])).toEqual([
      ['successor', '서프랑크 왕국', 'SPLIT'],
      ['predecessor', '서로마 제국', 'SUCCESSION'],
    ])
    expect(parseAiTransitions('not json')).toBeNull()
  })

  it('정확한 이름이 없으면 괄호를 뗀 이름으로 맞춘다', () => {
    expect(coreCountryName('아키텐 분국 (메로빙거)')).toBe('아키텐 분국')
    const rows = [row('a', '아키텐 분국 (메로빙거)', 629, 632), row('b', '아키텐 왕국', 781, 877)]
    expect(matchingRowsFor(mention({ name: '아키텐 분국', startYear: 629, endYear: 632 }), rows, 'ego').map((item) => item.id)).toEqual(['a'])
  })

  it('같은 이름이 여럿이면 존속기간이 가까운 나라만 남긴다', () => {
    const rows = [row('first', '아키텐 공국', 660, 768), row('second', '아키텐 공국', 852, 1453)]
    expect(matchingRowsFor(mention({ name: '아키텐 공국', startYear: 860, endYear: 1453 }), rows, 'ego').map((item) => item.id)).toEqual(['second'])
    expect(matchingRowsFor(mention({ name: '아키텐 공국', startYear: null, endYear: null }), rows, 'ego')).toHaveLength(2)
  })

  it('이미 이어짐·반대 방향·소속 관계·동명이인·미등록을 가른다', () => {
    const target = row('west', '서프랑크 왕국', 843, 987)
    expect(classifyTransitionCandidate(mention({}), [target], ego({ successorIds: new Set(['west']) })).status).toBe('LINKED')
    expect(classifyTransitionCandidate(mention({}), [target], ego({ predecessorIds: new Set(['west']) })).status).toBe('REVERSED')
    expect(classifyTransitionCandidate(mention({}), [target], ego({ membershipIds: new Set(['west']) })).status).toBe('MEMBERSHIP')
    expect(classifyTransitionCandidate(mention({}), [target, row('w2', '서프랑크 왕국', 843, 987)], ego()).status).toBe('AMBIGUOUS')
    expect(classifyTransitionCandidate(mention({}), [], ego()).status).toBe('UNREGISTERED')
    expect(classifyTransitionCandidate(mention({}), [target], ego()).status).toBe('MATCHED')
  })
})
