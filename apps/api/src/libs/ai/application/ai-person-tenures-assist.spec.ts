import {
  buildTenureSuggestions,
  type TenureSuggestionContext,
} from './ai-person-tenures-assist.service'

describe('buildTenureSuggestions — 지낸 자리 제안 거르기', () => {
  const definition = (id: string, title: string, extra = {}) => ({
    id,
    title,
    titleLocal: null,
    positionType: 'CABINET_MINISTER',
    isMonarchical: false,
    countryIds: [],
    historicalCountryNames: [],
    ...extra,
  })
  const polity = (id: string, name: string, startYear: number, endYear: number) => ({
    countryId: null,
    historicalCountryId: id,
    name,
    startYear,
    endYear,
  })
  const context: TenureSuggestionContext = {
    polities: [
      polity('hc-uk', '영국', 1801, 1922),
      polity('hc-sicily', '시칠리아 왕국', 1130, 1816),
      polity('hc-naples', '나폴리 왕국', 1282, 1816),
    ],
    definitions: [
      definition('pm', '총리', { positionType: 'HEAD_OF_GOVERNMENT' }),
      definition('pm-uk', '총리', {
        positionType: 'HEAD_OF_GOVERNMENT',
        historicalCountryNames: ['영국'],
      }),
      definition('envoy', '대사', { positionType: 'DIPLOMATIC_POST' }),
      definition('king', '국왕', { positionType: 'HEAD_OF_STATE', isMonarchical: true }),
      definition('shogun', '쇼군', { historicalCountryNames: ['에도 막부'] }),
    ],
    saved: [
      {
        polityId: 'hc-uk',
        definitionId: 'pm-uk',
        title: '총리',
        isMonarchical: false,
        startYear: 1855,
        endYear: 1858,
      },
      {
        polityId: 'hc-sicily',
        definitionId: 'king',
        title: '국왕',
        isMonarchical: true,
        startYear: 1816,
        endYear: 1825,
      },
    ],
    birthYear: 1784,
    deathYear: 1865,
  }
  const build = (row: Record<string, unknown>) =>
    buildTenureSuggestions(
      [{ positionType: 'HEAD_OF_GOVERNMENT', isMonarchical: false, ...row }],
      context,
    )

  it('나라 키와 직책 이름을 목록의 것으로 맞추고, 그 나라 전용 직책을 먼저 고른다', () => {
    expect(
      build({ countryName: 'N1', positionTitle: '총리', startDate: '1859-06-12', endDate: '1865' }),
    ).toMatchObject([
      {
        historicalCountryId: 'hc-uk',
        countryName: '영국',
        positionDefinitionId: 'pm-uk',
        start: { year: 1859, month: 6, day: 12 },
        similarTitle: null,
      },
    ])
  })

  it('이미 적힌 자리는 빼되, 다시 지낸 자리는 남긴다', () => {
    expect(build({ countryName: 'N1', positionTitle: '총리', startDate: '1855' })).toEqual([])
    expect(build({ countryName: 'N1', positionTitle: '총리', startDate: '1859' })).toHaveLength(1)
  })

  it('같은 해에 다른 나라의 왕이 된 것은 남기고 비슷한 것으로 알린다', () => {
    const king = { positionTitle: '국왕', isMonarchical: true, startDate: '1816' }
    expect(build({ ...king, countryName: 'N2' })).toEqual([])
    expect(build({ ...king, countryName: 'N3' })).toMatchObject([
      { historicalCountryId: 'hc-naples', similarTitle: '국왕' },
    ])
  })

  it('살아 있던 때를 벗어난 자리는 버리고, 끝만 벗어나면 끝을 비운다', () => {
    expect(build({ countryName: 'N1', positionTitle: '총리', startDate: '1700' })).toEqual([])
    expect(build({ countryName: 'N1', positionTitle: '총리', startDate: '1880' })).toEqual([])
    expect(
      build({ countryName: 'N1', positionTitle: '총리', startDate: '1860', endDate: '1890' }),
    ).toMatchObject([{ end: { year: null } }])
  })

  it('목록에 없는 나라와 직책은 이름만 남긴다', () => {
    expect(
      build({ countryName: '피렌체 공국', positionTitle: '재상', startDate: '1820' }),
    ).toMatchObject([
      {
        historicalCountryId: null,
        countryId: null,
        countryName: '피렌체 공국',
        positionDefinitionId: null,
        positionTitle: '재상',
      },
    ])
    expect(
      build({ countryName: 'N99', positionTitle: '재상', startDate: '1820' }),
    ).toMatchObject([{ countryName: null }])
  })

  it('그 해에 없던 나라에는 붙이지 않고 사람이 고르게 둔다', () => {
    const [found] = buildTenureSuggestions(
      [
        {
          countryName: 'N1',
          positionTitle: '총리',
          positionType: 'HEAD_OF_GOVERNMENT',
          isMonarchical: false,
          startDate: '1924',
        },
      ],
      { ...context, birthYear: 1874, deathYear: 1965 },
    )
    expect(found).toMatchObject({
      historicalCountryId: null,
      countryName: '영국',
      positionDefinitionId: 'pm',
    })
  })

  it('다른 나라에서만 쓰는 직책에는 맞추지 않는다', () => {
    expect(
      build({ countryName: 'N1', positionTitle: '쇼군', startDate: '1830' }),
    ).toMatchObject([{ positionDefinitionId: null }])
  })

  it('자세한 직함은 직책 이름과 다를 때만 남긴다', () => {
    const envoy = { countryName: 'N1', positionTitle: '대사', startDate: '1830' }
    expect(build({ ...envoy, specificTitle: '주러시아 대사' })).toMatchObject([
      { positionDefinitionId: 'envoy', specificTitle: '주러시아 대사' },
    ])
    expect(build({ ...envoy, specificTitle: '대사' })).toMatchObject([{ specificTitle: null }])
  })

  it('물려줌은 군주에게만 남긴다', () => {
    const row = { countryName: 'N1', startDate: '1830', endReason: 'SUCCESSION_TRANSFER' }
    expect(build({ ...row, positionTitle: '대사' })).toMatchObject([{ endReason: null }])
    expect(build({ ...row, positionTitle: '국왕', isMonarchical: true })).toMatchObject([
      { endReason: 'SUCCESSION_TRANSFER' },
    ])
  })

  it('같은 답이 두 번 오면 하나만, 오래된 것부터', () => {
    const pm = { positionType: 'HEAD_OF_GOVERNMENT', isMonarchical: false, countryName: 'N1' }
    const years = buildTenureSuggestions(
      [
        { ...pm, positionTitle: '총리', startDate: '1859' },
        { ...pm, positionTitle: '총리', startDate: '1859-06' },
        { ...pm, positionTitle: '대사', startDate: '1830' },
      ],
      context,
    ).map((item) => item.start.year)
    expect(years).toEqual([1830, 1859])
  })
})
