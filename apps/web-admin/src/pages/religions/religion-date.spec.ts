import { formatFoundationDate, toDateInputValue } from './religion-date'

describe('religion-date', () => {
  it('ISO 문자열을 date input 값으로 자른다', () => {
    expect(toDateInputValue('0610-01-01T00:00:00.000Z')).toBe('0610-01-01')
    expect(toDateInputValue(null)).toBe('')
    expect(toDateInputValue('not-a-date')).toBe('')
  })

  it('1월 1일이면 연도만, 아니면 날짜까지 보여 준다', () => {
    expect(formatFoundationDate('0610-01-01T00:00:00.000Z')).toBe('610년')
    expect(formatFoundationDate('1517-10-31T00:00:00.000Z')).toBe('1517년 10월 31일')
    expect(formatFoundationDate(undefined)).toBeNull()
  })
})
