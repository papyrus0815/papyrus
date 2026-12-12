import {
  buildTenureCountryOptions,
  parseTenureCountryValue,
  selectedTenureCountryValue,
  tenureCountryValue,
} from './tenure-country-options'

const HISTORICAL = [
  { id: 'h-wei', name: '위나라', startEra: 'AD', startYear: 220, endEra: 'AD', endYear: 266 },
  { id: 'h-joseon', name: '조선', enName: 'Joseon', startEra: 'AD', startYear: 1392, endEra: 'AD', endYear: 1897 },
  { id: 'h-goryeo', name: '고려', enName: 'Goryeo', startEra: 'AD', startYear: 918, endEra: 'AD', endYear: 1392 },
]
const MODERN = [
  { id: 'm-kr', name: '대한민국', enName: 'South Korea', isoCode: 'KR' },
  { id: 'm-jp', name: '일본', enName: 'Japan', isoCode: 'JP' },
]

describe('tenure-country-options', () => {
  it('값은 종류를 붙여 오가고, 역사 국가가 우선한다', () => {
    expect(parseTenureCountryValue(tenureCountryValue({ isHistorical: true, id: 'h-1' }))).toEqual({
      isHistorical: true,
      id: 'h-1',
    })
    expect(parseTenureCountryValue('m:m-kr')).toEqual({ isHistorical: false, id: 'm-kr' })
    expect(parseTenureCountryValue('')).toBeNull()
    expect(selectedTenureCountryValue('m-kr', 'h-joseon')).toBe('h:h-joseon')
    expect(selectedTenureCountryValue('m-kr', null)).toBe('m:m-kr')
    expect(selectedTenureCountryValue('', null)).toBe('')
  })

  it('인물 소속 국가 → 그 시기 나라 → 나머지 역사 국가 → 현대 국가, 소속 국가는 아래에서 빠진다', () => {
    const options = buildTenureCountryOptions({
      modernCountries: MODERN,
      historicalCountries: HISTORICAL,
      affiliatedPolities: [{ id: 'm-jp', name: '일본', isHistorical: false }],
      hintYearRange: { startYear: 1545, endYear: 1598 },
    })
    expect(options.map((option) => `${option.group}|${option.label}`)).toEqual([
      '인물 소속 국가|일본',
      '1545–1598에 있던 나라|조선',
      '역사적 국가|고려',
      '역사적 국가|위나라',
      '현대 국가|대한민국',
    ])
    const joseon = options.find((option) => option.label === '조선')
    expect(joseon?.value).toBe('h:h-joseon')
    expect(joseon?.meta).toContain('1392')
    expect(joseon?.keywords).toContain('Joseon')
  })

  it('현대 국가로 온 역사 국가 id는 역사 국가 하나로만 보인다', () => {
    const options = buildTenureCountryOptions({
      modernCountries: MODERN,
      historicalCountries: HISTORICAL,
      affiliatedPolities: [
        { id: 'h-joseon', name: '조선', isHistorical: true },
        { id: 'h-joseon', name: '조선', isHistorical: false },
      ],
    })
    expect(options.filter((option) => option.label === '조선')).toHaveLength(1)
  })

  it('시기 단서가 없으면 역사 국가는 한 묶음', () => {
    const options = buildTenureCountryOptions({ modernCountries: [], historicalCountries: HISTORICAL })
    expect(new Set(options.map((option) => option.group))).toEqual(new Set(['역사적 국가']))
  })
})
