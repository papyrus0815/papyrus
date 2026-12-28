import { buildSideTimeline, eventDateToValue, pointToValue, segmentTip, valueLabel } from './side-timeline.lib'

describe('진영 시간 띠', () => {
  const sides = [
    { id: 'axis', name: '추축국', color: '#be185d' },
    { id: 'allies', name: '연합국', color: '#1d4ed8' },
  ]
  const eventStart = eventDateToValue('1939-09-01')
  const eventEnd = eventDateToValue('1945-09-02')

  it('사건 날짜 문자열·BC·정밀도를 소수 연도로 읽는다', () => {
    expect(eventDateToValue('1939-09-01T00:00:00.000Z')).toBeCloseTo(1939 + 8 / 12, 5)
    expect(eventDateToValue('-0044-03-15')).toBeCloseTo(-44 + 2 / 12 + 14 / 365, 5)
    expect(eventDateToValue('1914-01-01', 'year', true)).toBe(1915)
    expect(pointToValue({ era: 'AD', year: 1943, month: 10 })).toBeCloseTo(1943.75, 5)
    expect(valueLabel(1943.75)).toBe('1943.10')
    expect(valueLabel(-44)).toBe('기원전 44')
  })

  it('편을 바꾼 나라는 한 줄에 두 막대가 이어 붙고 이음매가 표시된다', () => {
    const timeline = buildSideTimeline({
      sides,
      eventStart,
      eventEnd,
      rows: [
        { key: 'h:us', name: '미국', participantId: 'p-us', sideId: 'allies', join: { era: 'AD', year: 1941, month: 12 } },
        {
          key: 'h:it',
          name: '이탈리아 왕국',
          participantId: 'p-it2',
          sideId: 'allies',
          join: { era: 'AD', year: 1943, month: 10 },
          joinReason: '독일에 선전포고',
          isSwitch: true,
        },
        {
          key: 'h:it',
          name: '이탈리아 왕국',
          participantId: 'p-it1',
          sideId: 'axis',
          join: { era: 'AD', year: 1940, month: 6 },
          withdraw: { era: 'AD', year: 1943, month: 10 },
        },
        { key: 'h:x', name: '진영 없음', participantId: 'p-x', sideId: null },
      ],
    })!
    expect(timeline.lanes.map((lane) => lane.name)).toEqual(['미국', '이탈리아 왕국'])
    const italy = timeline.lanes[1]
    expect(italy.switched).toBe(true)
    expect(italy.segments.map((segment) => segment.sideId)).toEqual(['axis', 'allies'])
    expect(italy.segments[1].switchedFromPrevious).toBe(true)
    expect(italy.segments[0].to).toBeCloseTo(italy.segments[1].from, 5)
    expect(timeline.switchCount).toBe(1)
    expect(timeline.informative).toBe(true)
    // 미국 — 1941.12부터 끝까지
    const us = timeline.lanes[0].segments[0]
    expect(us.left).toBeGreaterThan(30)
    expect(us.left + us.width).toBeCloseTo(100, 3)
    expect(us.toLabel).toBe('끝까지')
    expect(segmentTip(italy, italy.segments[1])).toBe('이탈리아 왕국 — 연합국\n1943.10 ~ 끝까지\n가담: 독일에 선전포고')
    expect(timeline.ticks.map((tick) => tick.label)).toEqual(['1940', '1941', '1942', '1943', '1944', '1945'])
  })

  it('모두가 처음부터 끝까지 같은 편이면 띠는 새 정보가 없다', () => {
    const timeline = buildSideTimeline({
      sides,
      eventStart,
      eventEnd,
      rows: [
        { key: 'h:de', name: '독일', participantId: 'de', sideId: 'axis' },
        { key: 'h:uk', name: '영국', participantId: 'uk', sideId: 'allies' },
      ],
    })!
    expect(timeline.informative).toBe(false)
  })

  it('진영에 든 나라가 없거나 기간을 알 수 없으면 띠를 그리지 않는다', () => {
    expect(buildSideTimeline({ sides, eventStart, eventEnd, rows: [] })).toBeNull()
    expect(
      buildSideTimeline({
        sides,
        eventStart: null,
        eventEnd: null,
        rows: [{ key: 'h:a', name: 'A', participantId: 'a', sideId: 'axis' }],
      }),
    ).toBeNull()
  })
})
