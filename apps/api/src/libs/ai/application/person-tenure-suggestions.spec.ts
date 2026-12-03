import {
  MAX_PERSON_TENURE_SUGGESTIONS,
  normalizePersonTenureSuggestions,
  parseDateField,
  parsePartialDate,
} from './person-tenure-suggestions'

describe('parseDateField', () => {
  const noLegacy = { year: null, month: null, day: null }

  it('YYYY-MM-DD · YYYY-MM · YYYY 문자열을 아는 단위까지 읽는다', () => {
    expect(parseDateField('AD', '1940-05-10', noLegacy)).toEqual({
      era: 'AD',
      year: 1940,
      month: 5,
      day: 10,
    })
    expect(parseDateField(null, '1940-05', noLegacy)).toMatchObject({
      year: 1940,
      month: 5,
      day: null,
    })
    expect(parseDateField(null, '895', noLegacy)).toMatchObject({
      year: 895,
      month: null,
    })
  })

  it('기원전 표시는 앞 글자로도 받는다', () => {
    expect(parseDateField(null, '기원전 27', noLegacy)).toMatchObject({
      era: 'BC',
      year: 27,
    })
    expect(parseDateField('BC', '44-03-15', noLegacy)).toMatchObject({
      era: 'BC',
      year: 44,
      month: 3,
      day: 15,
    })
  })

  it('폭주한 숫자·엉뚱한 문자열은 빈 날짜', () => {
    expect(parseDateField('AD', '19400510100000', noLegacy).year).toBeNull()
    expect(parseDateField('AD', '5월경', noLegacy).year).toBeNull()
  })

  it('문자열이 없으면 예전 정수 칸을 쓴다', () => {
    expect(
      parseDateField('AD', null, { year: 1621, month: 3, day: 31 }),
    ).toMatchObject({ year: 1621, month: 3, day: 31 })
  })
})

describe('parsePartialDate', () => {
  it('아는 단위까지만 — 월을 모르면 일도 버린다', () => {
    expect(parsePartialDate('AD', 895, null, 12)).toEqual({
      era: 'AD',
      year: 895,
      month: null,
      day: null,
    })
    expect(parsePartialDate('bc', 44, 3, 15)).toEqual({
      era: 'BC',
      year: 44,
      month: 3,
      day: 15,
    })
  })

  it('연도가 없거나 이상하면 빈 날짜', () => {
    expect(parsePartialDate('AD', null, 3, 1).year).toBeNull()
    expect(parsePartialDate('AD', 0, null, null).year).toBeNull()
    expect(parsePartialDate('AD', '907', null, null).year).toBeNull()
  })
})

describe('normalizePersonTenureSuggestions', () => {
  const reign = {
    positionTitle: ' 대공 ',
    positionType: 'head_of_state',
    isMonarchical: true,
    countryName: '헝가리 대공국',
    regnalName: '아르파드',
    dynastyOrdinal: 1,
    startEra: 'AD',
    startYear: 895,
    endEra: 'AD',
    endYear: 907,
    appointmentMethod: 'elective_monarchy',
    endReason: 'DEATH_IN_OFFICE',
  }

  it('직위·유형·날짜·경위를 정리한다', () => {
    const [first] = normalizePersonTenureSuggestions([reign])
    expect(first).toMatchObject({
      positionTitle: '대공',
      positionType: 'HEAD_OF_STATE',
      isMonarchical: true,
      countryName: '헝가리 대공국',
      regnalName: '아르파드',
      dynastyOrdinal: 1,
      start: { era: 'AD', year: 895, month: null, day: null },
      end: { era: 'AD', year: 907, month: null, day: null },
      isOngoing: false,
      appointmentMethod: 'ELECTIVE_MONARCHY',
      endReason: 'DEATH_IN_OFFICE',
      signedStartYear: 895,
      signedEndYear: 907,
    })
  })

  it('군주직이 아니면 왕호·왕조 내 대수를 지운다', () => {
    const [first] = normalizePersonTenureSuggestions([
      { ...reign, positionTitle: '총리', isMonarchical: false },
    ])
    expect(first.regnalName).toBeNull()
    expect(first.dynastyOrdinal).toBeNull()
  })

  it('끝이 시작보다 앞서면 끝을 버리고, 재임 중이면 종료 사유를 지운다', () => {
    const [reversed] = normalizePersonTenureSuggestions([
      { ...reign, startYear: 907, endYear: 895 },
    ])
    expect(reversed.end.year).toBeNull()

    const [ongoing] = normalizePersonTenureSuggestions([
      { ...reign, endYear: null, isOngoing: true },
    ])
    expect(ongoing.isOngoing).toBe(true)
    expect(ongoing.endReason).toBeNull()
  })

  it('직위명 없는 항목·엉뚱한 열거값·중복을 걸러 내고 최대 개수로 자른다', () => {
    const list = normalizePersonTenureSuggestions([
      { positionTitle: '   ' },
      { ...reign, appointmentMethod: 'MAGIC', positionType: 'KING' },
      { ...reign, positionTitle: '대 공' },
      { ...reign, positionTitle: '칸', startYear: 880 },
      { ...reign, positionTitle: '섭정', startYear: 870 },
      { ...reign, positionTitle: '황제', startYear: 860 },
    ])
    expect(list).toHaveLength(MAX_PERSON_TENURE_SUGGESTIONS)
    expect(list[0]).toMatchObject({
      positionType: 'OTHER',
      appointmentMethod: null,
    })
    expect(list.map((item) => item.positionTitle)).toEqual(['대공', '칸', '섭정'])
  })

  it('배열이 아니면 빈 목록', () => {
    expect(normalizePersonTenureSuggestions(null)).toEqual([])
    expect(normalizePersonTenureSuggestions({})).toEqual([])
  })
})
