import { periodSpanText } from './period-span-text'

describe('periodSpanText', () => {
  it('날까지 알면 양 끝을 포함해 센다', () => {
    expect(periodSpanText({ dayDiff: 0, yearDiff: 0 })).toBe('하루')
    expect(periodSpanText({ dayDiff: 2, yearDiff: 0 })).toBe('3일간')
  })
  it('길면 개월·년으로', () => {
    expect(periodSpanText({ dayDiff: 122, yearDiff: 0 })).toBe('약 4개월')
    expect(periodSpanText({ dayDiff: 10957, yearDiff: 30 })).toBe('약 30년')
  })
  it('연도만 알면 채움값인 날을 세지 않는다', () => {
    const years = { startPrecision: 'year', endPrecision: 'year' } as const
    expect(periodSpanText({ dayDiff: 0, yearDiff: 0, ...years })).toBe('한 해 안')
    expect(periodSpanText({ dayDiff: 10957, yearDiff: 30, ...years })).toBe('약 30년')
  })
  it('거꾸로거나 모르면 비운다', () => {
    expect(periodSpanText({ dayDiff: -3, yearDiff: 0 })).toBe('')
    expect(periodSpanText({ dayDiff: null, yearDiff: null })).toBe('')
  })
})
