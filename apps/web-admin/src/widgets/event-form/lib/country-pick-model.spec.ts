import { buildCountryPins, type HistoricalPickSource, openLabels } from './country-pick-model'
import { buildLand, landCodeOf, project } from './world-land'

const square = (west: number, south: number, size: number) => [
  [
    [west, south],
    [west + size, south],
    [west + size, south + size],
    [west, south + size],
  ],
]
const france = buildLand('250', [square(0, 44, 6), square(-54, 3, 3)])!
const modern = [{ id: 'fr', name: '프랑스', flagEmoji: '🇫🇷', isoCode: 'FR' }]
const empire: HistoricalPickSource = {
  id: 'e1',
  name: '프랑스 제1제국',
  stateType: 'EMPIRE',
  startEra: 'AD',
  startYear: 1804,
  endEra: 'AD',
  endYear: 1815,
  latitude: '48.9',
  longitude: '2.3',
  parentModernCountryIds: ['fr'],
}
const build = (over: Partial<Parameters<typeof buildCountryPins>[0]> = {}) =>
  buildCountryPins({
    modern,
    historical: [empire],
    scope: 'all',
    yearRange: { startYear: 1815, endYear: 1815 },
    selectedKeys: new Set(),
    lands: [france],
    ...over,
  })

describe('buildCountryPins', () => {
  it('옛 사건이면 그해 있던 나라만 수도 자리에 세우고, 땅은 이어지는 현대 국가로 잇는다', () => {
    const { pins } = build()
    expect(pins.map((pin) => pin.name)).toEqual(['프랑스 제1제국'])
    expect(pins[0].landCodes).toEqual(['250'])
    expect(pins[0].point).toEqual(project(48.9, 2.3))
  })
  it('다른 해의 나라는 빠지지만 이미 고른 나라는 남는다', () => {
    const yearRange = { startYear: 1900, endYear: 1900 }
    expect(build({ yearRange }).pins).toEqual([])
    expect(build({ yearRange, selectedKeys: new Set(['h:e1']) }).pins).toHaveLength(1)
  })
  it('날짜가 없으면 오늘날 나라를 땅 한가운데 세운다', () => {
    const { pins } = build({ yearRange: { startYear: null, endYear: null } })
    expect(pins.map((pin) => pin.name)).toEqual(['프랑스'])
    expect(pins[0].point).toEqual(france.center)
  })
  it('좌표가 없는 나라는 조용히 빼지 않고 따로 알린다', () => {
    expect(build({ historical: [{ ...empire, latitude: null }] }).unplaced).toEqual(['프랑스 제1제국'])
  })
  it('같은 자리에 선 나라는 아래로 쌓는다', () => {
    const { pins } = build({ historical: [empire, { ...empire, id: 'e2', name: '하위국' }] })
    expect(pins.map((pin) => pin.stack)).toEqual([0, 1])
  })
})

describe('openLabels', () => {
  it('겹치면 고른 나라의 이름표를 먼저 펴고 나머지는 점으로 둔다', () => {
    const { pins } = build({ historical: [empire, { ...empire, id: 'e2', name: '작은 나라', stateType: 'OTHER' }] })
    const placed = pins.map((pin) => ({ pin, left: 100, top: 100, selected: pin.key === 'h:e2' }))
    expect([...openLabels(placed, 400, 300).keys()]).toEqual(['h:e2'])
  })
  it('고른 나라끼리 겹치면 뒤의 이름표가 비켜서 편다', () => {
    const { pins } = build({ historical: [empire, { ...empire, id: 'e2', name: '작은 나라' }] })
    const placed = pins.map((pin) => ({ pin, left: 300, top: 100, selected: true }))
    const opened = openLabels(placed, 800, 300)
    expect(opened.size).toBe(2)
    expect([...opened.values()].filter((spot) => spot.dx !== 0 || spot.dy !== 0)).toHaveLength(1)
  })
})

describe('world-land', () => {
  it('본토에서 멀리 떨어진 땅은 뺀다', () => {
    expect(france.box.minX).toBeCloseTo(project(0, 0).x)
  })
  it('날짜 변경선을 넘는 땅을 이어서 편다', () => {
    const land = buildLand('643', [[[[170, 60], [-170, 60], [-170, 70], [170, 70]]]])!
    expect(land.box.maxX - land.box.minX).toBeCloseTo((20 / 360) * 1000)
  })
  it('DB의 두 글자 코드를 땅 코드로 바꾼다', () => {
    expect(landCodeOf('kr')).toBe('410')
    expect(landCodeOf('XX')).toBeNull()
  })
})
