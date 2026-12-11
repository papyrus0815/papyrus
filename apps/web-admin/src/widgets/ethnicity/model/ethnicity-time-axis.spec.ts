import { axisPercent, buildTimeAxis, spansWithDescendants, tickLabel } from './ethnicity-time-axis'

describe('ethnicity-time-axis', () => {
  it('활동 시기 전체를 덮는 눈금 축을 만든다', () => {
    const axis = buildTimeAxis([
      { start: -100, end: 720 },
      { start: 370, end: 469 },
      { start: null, end: null },
    ])
    expect(axis).toEqual({ min: -200, max: 800, ticks: [-200, 0, 200, 400, 600, 800] })
    expect(axisPercent(axis!, 300)).toBe(50)
    expect(axisPercent(axis!, 5000)).toBe(100)
  })

  it('연도가 없으면 축이 없고, 눈금 이름은 짧게', () => {
    expect(buildTimeAxis([{ start: null, end: null }])).toBeNull()
    expect(buildTimeAxis([{ start: 500, end: 500 }])?.ticks.length).toBeGreaterThan(1)
    expect([tickLabel(-500), tickLabel(0), tickLabel(843)]).toEqual(['전 500', '기원', '843'])
  })

  it('자기 시기가 없는 갈래는 하위 민족 시기를 모은다', () => {
    const spans = spansWithDescendants([
      { id: 'germanic', parentId: null },
      { id: 'east', parentId: 'germanic' },
      { id: 'goths', parentId: 'east', spanStartYear: 375, spanEndYear: 720 },
      { id: 'franks', parentId: 'germanic', spanStartYear: 257, spanEndYear: 843 },
      { id: 'loop-a', parentId: 'loop-b' },
      { id: 'loop-b', parentId: 'loop-a' },
    ])
    expect(spans.get('germanic')).toEqual({ start: 257, end: 843, derived: true })
    expect(spans.get('east')).toEqual({ start: 375, end: 720, derived: true })
    expect(spans.get('goths')).toEqual({ start: 375, end: 720, derived: false })
    expect(spans.has('loop-a')).toBe(false)
  })
})
