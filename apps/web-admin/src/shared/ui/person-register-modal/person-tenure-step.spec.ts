import {
  type PersonTenureRow,
  formatTenurePeriod,
  isReignRow,
  sortTenuresByLife,
  tenureRowTitle,
} from './person-tenure-step'

jest.mock('@/shared/api/person-career', () => ({ personCareerApi: {} }))
jest.mock('@/shared/api/persons-detail', () => ({ getPersonDetailById: jest.fn() }))
jest.mock('@/shared/ui/tenure-register-panel/tenure-register-panel', () => ({
  TenureRegisterPanel: () => null,
}))

const row = (partial: Partial<PersonTenureRow>): PersonTenureRow => ({
  id: 't1',
  ...partial,
})

describe('person-tenure-step 표시', () => {
  it('기간은 아는 정밀도까지만, 기원전은 접두로, 끝이 없으면 열어 둔다', () => {
    expect(
      formatTenurePeriod(
        row({
          startEra: 'AD',
          startYear: 1578,
          startMonth: 8,
          startDay: 28,
          endEra: 'AD',
          endYear: 1580,
          endMonth: 1,
        }),
      ),
    ).toBe('1578.8.28 – 1580.1')
    expect(formatTenurePeriod(row({ startEra: 'BC', startYear: 27 }))).toBe(
      '기원전 27 –',
    )
    expect(formatTenurePeriod(row({ endYear: 1580 }))).toBe('? – 1580')
    expect(formatTenurePeriod(row({}))).toBe('기간 미상')
  })

  it('생애 순 — 기원전부터, 시작을 모르면 끝으로, 기간 미상은 맨 뒤', () => {
    const sorted = sortTenuresByLife([
      row({ id: 'unknown' }),
      row({ id: 'late', startYear: 1721 }),
      row({ id: 'endOnly', endYear: 1700 }),
      row({ id: 'bc', startEra: 'BC', startYear: 27 }),
    ])
    expect(sorted.map((item) => item.id)).toEqual(['bc', 'endOnly', 'late', 'unknown'])
  })

  it('재위면 왕호, 아니면 대수와 직함을 제목으로', () => {
    expect(
      tenureRowTitle(row({ regnalName: '루이 14세', title: '국왕' })),
    ).toBe('루이 14세')
    expect(
      tenureRowTitle(
        row({ ordinal: 42, positionDefinition: { title: '대통령' } }),
      ),
    ).toBe('제42대 대통령')
    expect(
      isReignRow(row({ positionDefinition: { isMonarchical: true } })),
    ).toBe(true)
    expect(
      isReignRow(
        row({
          isMonarchical: false,
          positionDefinition: { isMonarchical: true },
        }),
      ),
    ).toBe(false)
  })
})
