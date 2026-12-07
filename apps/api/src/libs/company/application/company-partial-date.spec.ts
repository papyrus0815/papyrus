import { BadRequestException } from '@nestjs/common'

import { toPartialDateInput } from './company.service'

describe('toPartialDateInput — 기업 설립·해산일 입력 모양 → 정밀도', () => {
  it('미지정(undefined)은 건드리지 않는다', () => {
    expect(toPartialDateInput(undefined)).toBeUndefined()
  })

  it('null·빈 값은 날짜와 정밀도를 함께 지운다', () => {
    expect(toPartialDateInput(null)).toEqual({ date: null, precision: null })
    expect(toPartialDateInput('  ')).toEqual({ date: null, precision: null })
  })

  it("연도만('1851')은 1851-01-01 UTC + year", () => {
    const result = toPartialDateInput('1851')
    expect(result?.date?.toISOString()).toBe('1851-01-01T00:00:00.000Z')
    expect(result?.precision).toBe('year')
  })

  it("연월('1851-03')은 1851-03-01 UTC + month", () => {
    const result = toPartialDateInput('1851-03')
    expect(result?.date?.toISOString()).toBe('1851-03-01T00:00:00.000Z')
    expect(result?.precision).toBe('month')
  })

  it('완전 일자·ISO datetime은 day', () => {
    expect(toPartialDateInput('1851-03-09')?.precision).toBe('day')
    expect(toPartialDateInput('1851-03-09')?.date?.toISOString()).toBe('1851-03-09T00:00:00.000Z')
    expect(toPartialDateInput('2024-07-04T00:00:00.000Z')?.precision).toBe('day')
  })

  it('형식이 틀리면 400', () => {
    expect(() => toPartialDateInput('1851-13')).toThrow(BadRequestException)
    expect(() => toPartialDateInput('abc')).toThrow(BadRequestException)
  })
})
