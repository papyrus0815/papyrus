import {
  type CausalEventRow,
  type CausalSelf,
  buildCausalSuggestions,
  isDateConflict,
  parseCausalAiOutput,
  selectCausalCandidates,
  signedYear,
} from './ai-event-causal-links.service'

function row(overrides: Partial<CausalEventRow> & { id: string; title: string }): CausalEventRow {
  return { subtitle: null, signedStart: null, signedEnd: null, countryKeys: [], ...overrides }
}

/** 사라예보 사건(1914) — 원인·결과 후보 판정의 기준 */
const self: CausalSelf = {
  id: 'self',
  title: '사라예보 사건',
  signedStart: 1914,
  signedEnd: 1914,
  countryKeys: new Set(['h:austria']),
}

const rows: CausalEventRow[] = [
  row({ id: 'bosnia', title: '보스니아 위기', signedStart: 1908, signedEnd: 1909, countryKeys: ['h:austria'] }),
  row({ id: 'balkan', title: '제1차 발칸 전쟁', signedStart: 1912, signedEnd: 1913 }),
  row({ id: 'july', title: '7월 위기', signedStart: 1914, countryKeys: ['h:austria', 'h:serbia'] }),
  row({ id: 'ww1', title: '제1차 세계 대전', signedStart: 1914, signedEnd: 1918 }),
  row({ id: 'napoleon', title: '나폴레옹 전쟁', signedStart: 1803, signedEnd: 1815 }),
  row({ id: 'linked', title: '이미 이은 사건', signedStart: 1913 }),
]

describe('signedYear', () => {
  it('기원전은 음수, 구조화 연도가 없으면 날짜의 UTC 연도', () => {
    expect(signedYear('BC', 218, null)).toBe(-218)
    expect(signedYear('AD', 1914, null)).toBe(1914)
    expect(signedYear(null, null, new Date('1914-06-28T00:00:00Z'))).toBe(1914)
    expect(signedYear(null, null, null)).toBeNull()
  })
})

describe('selectCausalCandidates', () => {
  it('원인 쪽은 이 사건 시작 80년 전 ~ 끝까지, 같은 나라 사건 먼저 · 그다음 가까운 시기', () => {
    const picked = selectCausalCandidates({ self, rows, excludedIds: new Set(['linked']), side: 'BEFORE' })
    expect(picked.map((candidate) => candidate.id)).toEqual(['july', 'bosnia', 'ww1', 'balkan'])
  })
  it('결과 쪽은 시작 ~ 끝 뒤 80년, 이미 이은 사건·자기 자신은 뺀다', () => {
    const picked = selectCausalCandidates({ self, rows, excludedIds: new Set(['linked']), side: 'AFTER' })
    expect(picked.map((candidate) => candidate.id)).toEqual(['july', 'ww1'])
  })
  it('이 사건 연도를 모르면 시기로 거르지 않는다', () => {
    const picked = selectCausalCandidates({
      self: { ...self, signedStart: null, signedEnd: null },
      rows,
      excludedIds: new Set(),
      side: 'BOTH',
    })
    expect(picked).toHaveLength(rows.length)
  })
})

describe('isDateConflict', () => {
  it('원인인데 이 사건 뒤에 시작하거나, 결과인데 앞서 시작하면 어긋남', () => {
    expect(isDateConflict('BEFORE', 1918, self)).toBe(true)
    expect(isDateConflict('BEFORE', 1914, self)).toBe(false)
    expect(isDateConflict('AFTER', 1908, self)).toBe(true)
    expect(isDateConflict('AFTER', null, self)).toBe(false)
  })
})

describe('buildCausalSuggestions', () => {
  const candidates = selectCausalCandidates({ self, rows, excludedIds: new Set(['linked']), side: 'BOTH' })
  const candidatesByKey = new Map(candidates.map((candidate, index) => [`E${index + 1}`, candidate]))
  const keyOf = (id: string) => [...candidatesByKey].find(([, candidate]) => candidate.id === id)![0]
  const base = { self, candidatesByKey, allRows: rows, excludedIds: new Set(['linked']) }

  it('키로 고른 등록 사건 — 방향은 원인 incoming · 결과 outgoing', () => {
    const suggestions = buildCausalSuggestions({
      ...base,
      side: 'BOTH',
      output: {
        items: [
          { ref: keyOf('ww1'), side: 'AFTER', relationType: 'LED_TO', reason: '선전포고로 이어짐' },
          { ref: keyOf('bosnia'), side: 'BEFORE', relationType: 'INFLUENCED', reason: '병합 반감' },
        ],
      },
    })
    expect(suggestions.map((item) => [item.side, item.match?.id, item.direction])).toEqual([
      ['BEFORE', 'bosnia', 'incoming'],
      ['AFTER', 'ww1', 'outgoing'],
    ])
    expect(suggestions[1].match?.dateLabel).toBe('1914 ~ 1918')
  })

  it('목록 밖 이름은 제목으로 맞추고, 없으면 미등록으로 둔다', () => {
    const suggestions = buildCausalSuggestions({
      ...base,
      side: 'BEFORE',
      output: {
        items: [
          { ref: '', title: '제1차 발칸전쟁', year: 1912, side: 'BEFORE', relationType: 'INFLUENCED' },
          { ref: '', title: '검은 손 결성', year: 1911, side: 'BEFORE', relationType: 'LED_TO' },
        ],
      },
    })
    expect(suggestions[0].match?.id).toBe('balkan')
    expect(suggestions[1]).toMatchObject({ match: null, title: '검은 손 결성', year: 1911, dateConflict: false })
  })

  it('찾는 쪽이 아닌 답·이미 이은 사건·자기 자신·중복·지어낸 키는 버린다', () => {
    const suggestions = buildCausalSuggestions({
      ...base,
      side: 'BEFORE',
      output: {
        items: [
          { ref: keyOf('ww1'), side: 'AFTER', relationType: 'LED_TO' },
          { ref: '', title: '이미 이은 사건', side: 'BEFORE', relationType: 'LED_TO' },
          { ref: '', title: '사라예보 사건', side: 'BEFORE', relationType: 'LED_TO' },
          { ref: keyOf('bosnia'), side: 'BEFORE', relationType: 'INFLUENCED' },
          { ref: keyOf('bosnia'), side: 'BEFORE', relationType: 'LED_TO' },
          { ref: 'E99', side: 'BEFORE', relationType: 'LED_TO' },
        ],
      },
    })
    expect(suggestions.map((item) => item.match?.id ?? item.title)).toEqual(['bosnia'])
  })

  it('알 수 없는 관계 유형은 LED_TO, 날짜가 칸과 반대면 표시', () => {
    const suggestions = buildCausalSuggestions({
      ...base,
      side: 'BEFORE',
      output: { items: [{ ref: keyOf('ww1'), side: 'BEFORE', relationType: 'CONCURRENT' }] },
    })
    expect(suggestions[0]).toMatchObject({ relationType: 'LED_TO', dateConflict: false })
    const late = buildCausalSuggestions({
      ...base,
      side: 'BEFORE',
      output: { items: [{ ref: '', title: '베르사유 조약', year: 1919, side: 'BEFORE', relationType: 'LED_TO' }] },
    })
    expect(late[0].dateConflict).toBe(true)
  })
})

describe('parseCausalAiOutput', () => {
  it('코드 울타리를 벗기고, 깨진 JSON은 null', () => {
    expect(parseCausalAiOutput('```json\n{"items":[{"side":"BEFORE"}]}\n```')?.items).toHaveLength(1)
    expect(parseCausalAiOutput('{"items":"x"}')?.items).toEqual([])
    expect(parseCausalAiOutput('not json')).toBeNull()
  })
})
