import {
  buildSidesSuggestion,
  type SidesRecordActor,
  type SidesRecordSide,
} from './ai-event-sides-assist.service'

function actor(overrides: Partial<SidesRecordActor>): SidesRecordActor {
  return {
    key: 'C1',
    kind: 'COUNTRY',
    targetId: 'h:prussia',
    name: '프로이센',
    role: 'INITIATOR',
    sideId: null,
    ...overrides,
  }
}

const placeholderSides: SidesRecordSide[] = [
  { id: 'side-1', name: '진영 1', outcome: null, outcomeNote: null, description: null },
  { id: 'side-2', name: '오스트리아 측', outcome: 'DEFEAT', outcomeNote: '결정적 패배', description: null },
]

describe('buildSidesSuggestion', () => {
  it('기존 진영은 비어 있는 칸만 채우고, 이름은 기본 이름(진영 N)일 때만 새로 제안한다', () => {
    const result = buildSidesSuggestion(placeholderSides, [], {
      sides: [
        { ref: 'S1', name: '프로이센 측', outcome: 'VICTORY', outcomeNote: '결정적 승리', description: '북독일 연방을 이끈 편' },
        { ref: 'S2', name: '오스트리아 연합', outcome: 'DRAW', outcomeNote: '패배', description: '남독일 국가들과 함께한 편' },
      ],
      assignments: [],
    })
    expect(result.sides).toEqual([
      {
        sideKey: 'S1',
        existingSideId: 'side-1',
        currentName: '진영 1',
        name: '프로이센 측',
        outcome: 'VICTORY',
        outcomeNote: '결정적 승리',
        description: '북독일 연방을 이끈 편',
      },
      {
        sideKey: 'S2',
        existingSideId: 'side-2',
        currentName: '오스트리아 측',
        // 이미 지은 이름·결과·결과 설명은 그대로 — 비어 있던 소개만
        name: null,
        outcome: null,
        outcomeNote: null,
        description: '남독일 국가들과 함께한 편',
      },
    ])
  })

  it('새 진영은 이름이 겹치거나 기본 이름이면 버리고, 합쳐 넷을 넘지 않는다', () => {
    const result = buildSidesSuggestion([], [], {
      sides: [
        { ref: '', name: '연합국', outcome: 'victory' },
        { ref: '', name: '연합 국' },
        { ref: '', name: '진영 3' },
        { ref: '', name: '동맹국' },
        { ref: '', name: '중립 세력' },
        { ref: '', name: '반란군' },
        { ref: '', name: '다섯째 편' },
      ],
      assignments: [],
    })
    expect(result.sides.map((side) => [side.sideKey, side.name])).toEqual([
      ['N1', '연합국'],
      ['N2', '동맹국'],
      ['N3', '중립 세력'],
      ['N4', '반란군'],
    ])
    // 소문자로 와도 결과 값으로 읽는다
    expect(result.sides[0].outcome).toBe('VICTORY')
  })

  it('진영이 없는 참여자만, 남은 진영을 가리킬 때만 배정한다', () => {
    const actors = [
      actor({ key: 'C1', targetId: 'h:prussia', name: '프로이센' }),
      actor({ key: 'C2', targetId: 'h:austria', name: '오스트리아 제국', sideId: 'side-2' }),
      actor({ key: 'P1', kind: 'PERSON', targetId: 'bismarck', name: '오토 폰 비스마르크' }),
      actor({ key: 'O1', kind: 'ORGANIZATION', targetId: 'rel-org', name: '독일 연방' }),
    ]
    const result = buildSidesSuggestion(placeholderSides, actors, {
      sides: [
        { ref: 'S1', name: '프로이센 측' },
        { ref: 'S2', name: '오스트리아 측' },
        { ref: '', name: '진영 9' },
      ],
      assignments: [
        { actor: 'c1', side: 1 },
        // 이미 진영이 있는 참여자 — 옮기지 않는다
        { actor: 'C2', side: 1 },
        { actor: 'P1', side: 1 },
        // 버려진 진영(기본 이름 새 진영)을 가리킨다
        { actor: 'O1', side: 3 },
        // 목록에 없는 키
        { actor: 'C9', side: 2 },
        // 같은 참여자 두 번
        { actor: 'C1', side: 2 },
      ],
    })
    expect(result.assignments).toEqual([
      { kind: 'COUNTRY', targetId: 'h:prussia', name: '프로이센', sideKey: 'S1' },
      { kind: 'PERSON', targetId: 'bismarck', name: '오토 폰 비스마르크', sideKey: 'S1' },
    ])
  })

  it('바꿀 것도 배정받을 것도 없는 기존 진영은 보이지 않는다', () => {
    const filled: SidesRecordSide[] = [
      { id: 'side-a', name: '연합국', outcome: 'VICTORY', outcomeNote: '승리', description: '연합국 편' },
    ]
    const result = buildSidesSuggestion(filled, [], {
      sides: [{ ref: 'S1', name: '연합국', outcome: 'VICTORY' }],
      assignments: [],
    })
    expect(result.sides).toEqual([])
  })

  it('국가의 후발 가담·중도 이탈 시점은 사건 기간 안일 때만 제안하고 개전 당사국 시점은 걸러낸다', () => {
    const sides: SidesRecordSide[] = [
      { id: 'side-entente', name: '협상국', outcome: 'VICTORY', outcomeNote: '승리', description: '협상국 진영' },
    ]
    const actors = [
      // 미배정 + 후발 참전
      actor({ key: 'C1', targetId: 'm:us', name: '미국', sideId: null }),
      // 이미 진영 배정됨 + 시점 미기록 → 중도 이탈 시점만 제안 가능
      actor({ key: 'C2', targetId: 'h:russia', name: '러시아 제국', sideId: 'side-entente', hasJoin: false, hasWithdraw: false }),
      // 미배정 + 개전 시점(1914.7)과 동일한 join → 불필요한 가담 시점 제거
      actor({ key: 'C3', targetId: 'm:fr', name: '프랑스', sideId: null }),
    ]
    const result = buildSidesSuggestion(
      sides,
      actors,
      {
        sides: [{ ref: 'S1', name: '협상국', outcome: 'VICTORY' }],
        assignments: [
          { actor: 'C1', side: 1, join: '1917-04-06', joinReason: '무제한 잠수함 작전' },
          { actor: 'C2', side: 1, withdraw: '1918.3', withdrawReason: '브레스트-리토프스크 조약' },
          { actor: 'C3', side: 1, join: '1914-07-28', withdraw: '1918-11-11' },
        ],
      },
      {
        start: { era: 'AD', year: 1914, month: 7, day: 28 },
        end: { era: 'AD', year: 1918, month: 11, day: 11 },
      },
    )

    expect(result.assignments).toEqual([
      {
        kind: 'COUNTRY',
        targetId: 'm:us',
        name: '미국',
        sideKey: 'S1',
        join: { era: 'AD', year: 1917, month: 4, day: 6, precision: 'day' },
        joinReason: '무제한 잠수함 작전',
      },
      {
        kind: 'COUNTRY',
        targetId: 'h:russia',
        name: '러시아 제국',
        sideKey: 'S1',
        sideAlreadyAssigned: true,
        withdraw: { era: 'AD', year: 1918, month: 3, day: null, precision: 'month' },
        withdrawReason: '브레스트-리토프스크 조약',
      },
      {
        kind: 'COUNTRY',
        targetId: 'm:fr',
        name: '프랑스',
        sideKey: 'S1',
      },
    ])
  })
})
