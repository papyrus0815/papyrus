import { pickEnclosing, yearPositionPct } from './enclosing-events'

const waterloo = { startYear: 1815, endYear: 1815 }

describe('pickEnclosing', () => {
  it('나중에 시작했거나 먼저 끝난 사건은 상위로 권하지 않는다', () => {
    const picked = pickEnclosing(
      [
        { id: 'cotton', startYear: 1821, endYear: null },
        { id: 'ended', startYear: 1804, endYear: 1814 },
        { id: 'napoleonic', startYear: 1803, endYear: 1815 },
      ],
      waterloo,
    )
    expect(picked.map((candidate) => candidate.id)).toEqual(['napoleonic'])
  })
  it('더 좁은 틀을 먼저 권한다', () => {
    const picked = pickEnclosing(
      [
        { id: 'long', startYear: 1789, endYear: 1848 },
        { id: 'short', startYear: 1815, endYear: 1815 },
      ],
      waterloo,
    )
    expect(picked.map((candidate) => candidate.id)).toEqual(['short', 'long'])
  })
  it('기원전도 부호 연도로 견준다', () => {
    expect(
      pickEnclosing([{ startYear: -264, endYear: -146 }], { startYear: -216, endYear: null }),
    ).toHaveLength(1)
  })
  it('이 사건의 연도를 모르면 권하지 않는다', () => {
    expect(pickEnclosing([waterloo], { startYear: null, endYear: null })).toEqual([])
  })
})

describe('yearPositionPct', () => {
  it('실제 연도 자리에 찍는다', () => {
    expect(yearPositionPct({ startYear: 1800, endYear: 1900 }, 1825)).toBe(25)
    expect(yearPositionPct({ startYear: 1800, endYear: 1900 }, 1900)).toBe(96)
    expect(yearPositionPct({ startYear: 1815, endYear: null }, 1815)).toBe(50)
    expect(yearPositionPct({ startYear: 1800, endYear: 1900 }, null)).toBeNull()
  })
})
