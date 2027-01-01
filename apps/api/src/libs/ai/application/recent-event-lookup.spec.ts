import {
  draftNeedsLookup,
  guessRecency,
  koreanToday,
  lookUpRecentEvent,
  recentSearchStart,
  splitYears,
} from './recent-event-lookup'

const NOW = new Date('2027-01-01T02:00:00Z')

describe('guessRecency', () => {
  it.each([
    ['가장 최근의 한미 정상회담', 'recent'],
    ['2025년 6월 대한민국 대통령 선거', 'recent'],
    ['마닐라 쿼드 정상회의 (2026)', 'recent'],
    ['1882년 조미수호통상조약', 'old'],
    ['1848 프랑스 혁명', 'old'],
    ['기원전 44년 카이사르 암살', 'old'],
    ['7년 전쟁', 'unknown'],
    ['임진왜란', 'unknown'],
    ['오늘날의 벨기에가 독립한 일', 'unknown'],
  ])('%s → %s', (text, expected) => {
    expect(guessRecency(text, NOW)).toBe(expected)
  })

  it('붙여 넣은 긴 기사는 그 글을 믿는다', () => {
    expect(guessRecency(`2026년 ${'가'.repeat(400)}`, NOW)).toBe('old')
  })
})

describe('draftNeedsLookup', () => {
  it('초안의 날짜가 최근이거나 비었을 때만 확인한다', () => {
    expect(draftNeedsLookup({ startDate: '2018-06-12' }, NOW)).toBe(true)
    expect(draftNeedsLookup({ startDate: null }, NOW)).toBe(true)
    expect(draftNeedsLookup({ startDate: '1592-05-23' }, NOW)).toBe(false)
    expect(draftNeedsLookup({ startDate: null, startEra: 'BC' }, NOW)).toBe(false)
    expect(draftNeedsLookup(null, NOW)).toBe(false)
  })
})

describe('lookUpRecentEvent', () => {
  const ask = (...answers: unknown[]) => {
    const generateTextOrJson = jest.fn()
    for (const answer of answers) {
      if (answer instanceof Error) generateTextOrJson.mockRejectedValueOnce(answer)
      else generateTextOrJson.mockResolvedValueOnce(answer)
    }
    return generateTextOrJson
  }
  const look = (generateTextOrJson: jest.Mock) =>
    lookUpRecentEvent({ generateTextOrJson } as never, { query: '회담' }, NOW)
  const source = { title: 'korea.kr', uri: 'https://example.com' }

  it('오늘 날짜를 알리고 검색을 켠다', async () => {
    const mock = ask({ text: '확인: 예\n시작일: 2026-12-18', groundingSources: [source] })
    await expect(look(mock)).resolves.toMatchObject({ status: 'checked', sources: [source] })
    const call = mock.mock.calls[0][0]
    expect(call.useGoogleSearch).toBe(true)
    expect(call.systemInstruction).toContain('2027년 1월 1일')
  })

  it('검색하지 않고 기억으로 답하면 다시 시키고, 그래도면 확인 못 했다고 한다', async () => {
    const fromMemory = { text: '확인: 예\n2024년', groundingSources: [] }
    const mock = ask(fromMemory, fromMemory)
    await expect(look(mock)).resolves.toMatchObject({ status: 'failed', brief: null })
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('못 찾으면 notFound, 오류면 failed', async () => {
    const missing = { text: '확인: 아니오', groundingSources: [source] }
    await expect(look(ask(missing, missing))).resolves.toMatchObject({ status: 'notFound' })
    await expect(look(ask(new Error('429')))).resolves.toMatchObject({ status: 'failed' })
  })
})

it('한국 날짜로 센다', () => {
  expect(koreanToday(new Date('2026-12-31T16:00:00Z')).label).toBe('2027년 1월 1일')
})

describe('recentSearchStart', () => {
  const start = (startYear: number | null, endYear: number | null, knownYears: number[]) =>
    recentSearchStart({ startYear, endYear, knownYears }, NOW)

  it('끝나지 않고 요즘까지 이어진 일은 마지막으로 적힌 해부터 찾는다', () => {
    expect(start(1979, null, [1988, 2020, 2024])).toBe(2024)
    expect(start(2026, null, [])).toBe(2026)
  })

  it('오래 기록이 끊겼어도 십 년 안쪽만 찾는다', () => {
    expect(start(1979, null, [1988])).toBe(2017)
  })

  it('이미 끝난 옛일과 끝을 적지 않은 옛일은 찾지 않는다', () => {
    expect(start(1950, 1953, [1953])).toBeNull()
    expect(start(1519, null, [1521])).toBeNull()
  })
})

describe('splitYears', () => {
  it('가까운 해는 하나씩, 연초에는 작년과 묶고, 먼 해는 한꺼번에 묻는다', () => {
    expect(splitYears(2024, 2027, NOW)).toEqual(['2026년과 2027년', '2025년', '2024년'])
    expect(splitYears(2017, 2027, NOW)).toEqual([
      '2026년과 2027년',
      '2025년',
      '2024년',
      '2017년부터 2023년',
    ])
    expect(splitYears(2026, 2027, new Date('2027-08-01'))).toEqual(['2027년', '2026년'])
    expect(splitYears(2027, 2027, NOW)).toEqual(['2027년'])
    expect(splitYears(2019, 2020, NOW)).toEqual(['2020년', '2019년'])
  })
})
