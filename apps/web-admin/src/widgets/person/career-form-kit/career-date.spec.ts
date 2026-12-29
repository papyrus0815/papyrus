import {
  EMPTY_CAREER_DATE,
  isDateRangeReversed,
  isUnsupportedYear,
  precisionToSave,
  toCareerDate,
} from './career-date'

describe('career-date', () => {
  it('정밀도가 없는 옛 기록은 전체 날짜로 읽고, 고치지 않으면 표시도 비워 둔다', () => {
    const legacy = toCareerDate('1950-01-01T00:00:00.000Z', null)
    expect(legacy).toEqual({ iso: '1950-01-01', precision: 'day', isLegacy: true })
    expect(precisionToSave(legacy)).toBeNull()
    expect(precisionToSave({ iso: '1950-01-01', precision: 'year' })).toBe('year')
    expect(precisionToSave(EMPTY_CAREER_DATE)).toBeNull()
  })

  it('덜 아는 쪽까지만 견주어 순서를 따진다', () => {
    const march = toCareerDate('1950-03-01', 'month')
    expect(isDateRangeReversed(march, toCareerDate('1950-01-01', 'year'))).toBe(false)
    expect(isDateRangeReversed(march, toCareerDate('1949-01-01', 'year'))).toBe(true)
    expect(isDateRangeReversed(march, toCareerDate('1950-02-28', 'day'))).toBe(true)
    expect(isDateRangeReversed(march, EMPTY_CAREER_DATE)).toBe(false)
  })

  it('저장할 수 없는 연도를 가려낸다', () => {
    expect(isUnsupportedYear('-0044-03-15')).toBe(true)
    expect(isUnsupportedYear('0962-01-01')).toBe(true)
    expect(isUnsupportedYear('1000-01-01')).toBe(false)
    expect(isUnsupportedYear('')).toBe(false)
  })
})
