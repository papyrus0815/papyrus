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
  endEra: 'AD',
  endYear: 1453,
  predecessors: new Map(),
  successors: new Map(),
  parentRoles: new Map(),
  memberRoles: new Map(),
  ...overrides,
})

const linked = (eventType: AiTransitionMention['eventType'] = 'SPLIT') => ({
  id: 'transition-1',
  eventType,
  transitionScope: null,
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
    const linkedResult = classifyTransitionCandidate(
      mention({}),
      [target],
      ego({ successors: new Map([['west', linked('SUCCESSION')]]) }),
    )
    expect(linkedResult.status).toBe('LINKED')
    expect(linkedResult.existing?.eventType).toBe('SUCCESSION')
    expect(classifyTransitionCandidate(mention({}), [target], ego({ predecessors: new Map([['west', linked()]]) })).status).toBe('REVERSED')
    expect(classifyTransitionCandidate(mention({}), [target], ego({ memberRoles: new Map([['west', new Set(['VASSAL_STATE'])]]) })).status).toBe('MEMBERSHIP')
    expect(classifyTransitionCandidate(mention({}), [target, row('w2', '서프랑크 왕국', 843, 987)], ego()).status).toBe('AMBIGUOUS')
    expect(classifyTransitionCandidate(mention({}), [], ego()).status).toBe('UNREGISTERED')
    expect(classifyTransitionCandidate(mention({}), [target], ego()).status).toBe('MATCHED')
  })

  it('상위국이 정복·합병·조약으로 끝냈으면 계승으로 이을 수 있다 (아키텐 공국 1453 → 프랑스 왕국)', () => {
    const france = row('france', '프랑스 왕국', 987, 1792)
    const aquitaine = ego({ parentRoles: new Map([['france', new Set(['VASSAL_STATE'])]]) })
    const conquest = classifyTransitionCandidate(mention({ name: '프랑스 왕국', startYear: 987, endYear: 1792, eventType: 'CONQUEST' }), [france], aquitaine)
    expect(conquest).toMatchObject({ status: 'MATCHED', suzerainAnnexation: true })
    // 병합이 아닌 유형, 분국, 상위국보다 오래 존속한 하위국은 소속일 뿐
    expect(classifyTransitionCandidate(mention({ name: '프랑스 왕국', startYear: 987, endYear: 1792, eventType: 'SUCCESSION' }), [france], aquitaine).status).toBe('MEMBERSHIP')
    expect(
      classifyTransitionCandidate(
        mention({ name: '프랑스 왕국', startYear: 987, endYear: 1792, eventType: 'CONQUEST' }),
        [france],
        ego({ parentRoles: new Map([['france', new Set(['PARTITION'])]]) }),
      ).status,
    ).toBe('MEMBERSHIP')
    expect(
      classifyTransitionCandidate(mention({ name: '프랑스 왕국', startYear: 987, endYear: 1792, eventType: 'CONQUEST' }), [france], { ...aquitaine, endYear: 1800 }).status,
    ).toBe('MEMBERSHIP')
  })

  it('하위국을 이 나라가 병합했으면 전신으로 이을 수 있다', () => {
    const vassal = row('vassal', '그라나다 토후국', 1230, 1492)
    const castile = ego({ endYear: 1715, memberRoles: new Map([['vassal', new Set(['VASSAL_STATE'])]]) })
    expect(
      classifyTransitionCandidate(mention({ direction: 'predecessor', name: '그라나다 토후국', startYear: 1230, endYear: 1492, eventType: 'CONQUEST' }), [vassal], castile),
    ).toMatchObject({ status: 'MATCHED', suzerainAnnexation: true })
    // 상위국을 전신으로 — 소속일 뿐
    expect(
      classifyTransitionCandidate(
        mention({ direction: 'predecessor', name: '그라나다 토후국', startYear: 1230, endYear: 1492, eventType: 'CONQUEST' }),
        [vassal],
        ego({ parentRoles: new Map([['vassal', new Set(['VASSAL_STATE'])]]) }),
      ).status,
    ).toBe('MEMBERSHIP')
  })

  it('이름만 같은 다른 시기 나라는 잇지 않고 미등록으로 본다', () => {
    const oldPoland = row('poland-old', '폴란드 왕국', 1025, 1569)
    const regency = mention({ name: '폴란드 왕국', startYear: 1916, endYear: 1918, eventType: 'CONQUEST' })
    expect(classifyTransitionCandidate(regency, [oldPoland], ego()).status).toBe('UNREGISTERED')
    // 겹치지만 시작·끝이 모두 100년 넘게 어긋남 — 스페인 왕국(1700–) vs DB(1975–)
    const spain = row('spain', '스페인 왕국', 1975, null)
    expect(classifyTransitionCandidate(mention({ name: '스페인 왕국', startYear: 1700, endYear: null }), [spain], ego()).status).toBe('UNREGISTERED')
    // 시작은 어긋나도 끝이 맞으면 같은 나라 — 프랑스 왕국 843–1792 vs DB 987–1792
    const france = row('france', '프랑스 왕국', 987, 1792)
    expect(classifyTransitionCandidate(mention({ name: '프랑스 왕국', startYear: 843, endYear: 1792 }), [france], ego()).status).toBe('MATCHED')
    // 이미 걸린 계승은 연도가 어긋나도 이어짐으로
    expect(
      classifyTransitionCandidate(regency, [oldPoland], ego({ successors: new Map([['poland-old', linked()]]) })).status,
    ).toBe('LINKED')
  })
})
