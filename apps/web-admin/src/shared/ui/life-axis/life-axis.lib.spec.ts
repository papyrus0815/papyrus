import {
  axisPercent,
  buildLifeAxis,
  isoToLifePoint,
  lifeBoundsOf,
  lifePointYear,
  placeSpan,
  spanAgeText,
  toLifePoint,
} from './life-axis.lib'

const PETER = lifeBoundsOf({ birthDate: '1672-06-09', birthEra: 'AD', deathDate: '1725-02-08', deathEra: 'AD' })
const span = (start: ReturnType<typeof toLifePoint>, end: ReturnType<typeof toLifePoint> = null) => ({ start, end })

describe('생애 축', () => {
  it('기원전 날짜도 같은 축에서 센다', () => {
    const point = isoToLifePoint('-000050-01-01')
    expect(point && lifePointYear(point)).toBe('기원전 50')
    const augustus = lifeBoundsOf({ birthEra: 'BC', birthYear: 63, birthMonth: 9, deathEra: 'AD', deathYear: 14, deathMonth: 8 })
    expect(spanAgeText(augustus, span(toLifePoint('BC', 27, 1, 16), toLifePoint('AD', 14, 8, 19)), '즉위')).toBe('35세에 즉위 · 40년')
  })

  it('나이와 기간 — 생일 전이면 한 살 적고, 연도만 알면 약', () => {
    const reign = span(toLifePoint('AD', 1682, 5, 7), toLifePoint('AD', 1721, 11, 2))
    expect(spanAgeText(PETER, reign, '즉위')).toBe('9세에 즉위 · 39년')
    expect(spanAgeText(PETER, span(toLifePoint('AD', 1682)), '즉위')).toBe('약 10세에 즉위')
    expect(spanAgeText(PETER, span(null, toLifePoint('AD', 1700)), '즉위')).toBe('')
  })

  it('추정 출생은 축과 나이에 모두 약을 붙인다', () => {
    const life = lifeBoundsOf({ birthDate: '1460-01-01', isBirthDateApproximate: true })
    expect(life.birth && lifePointYear(life.birth)).toBe('약 1460')
    expect(spanAgeText(life, span(toLifePoint('AD', 1497, 5, 1)), '취임')).toBe('약 37세에 취임')
  })

  it('구간은 축 안에 놓이고, 끝을 모르면 죽을 때까지로 늘이지 않는다', () => {
    const open = span(toLifePoint('AD', 1700))
    const axis = buildLifeAxis(PETER, [open])
    if (!axis) throw new Error('축이 있어야 한다')
    const place = placeSpan(axis, open)
    expect(place?.fade).toBe('right')
    expect((place?.left ?? 0) + (place?.width ?? 0)).toBeLessThan(100)

    const alive = lifeBoundsOf({ birthYear: 1950, isAlive: true })
    const aliveAxis = buildLifeAxis(alive, [open], new Date(2026, 0, 1))
    const recent = aliveAxis && placeSpan(aliveAxis, span(toLifePoint('AD', 2000)))
    expect((recent?.left ?? 0) + (recent?.width ?? 0)).toBe(100)
  })

  it('생몰 밖의 기록(추존)까지 축을 넓히고, 아는 날짜가 없으면 축도 없다', () => {
    const axis = buildLifeAxis(PETER, [span(toLifePoint('AD', 1800))])
    expect(axis && axisPercent(axis, 1800)).toBe(100)
    expect(buildLifeAxis({ birth: null, death: null, isAlive: false }, [])).toBeNull()
  })
})
