import { makeSideRootOf } from '../hero-countries.lib'
import {
  buildCountryRows,
  countDistinctNations,
  countrySideMapOf,
  delegationKeyOf,
  effectivePersonSide,
  enrichHistoricalCountryRows,
  formatPointShort,
  groupDelegations,
  isCrossSidePerson,
  parseCompactPoint,
  sortCountriesByImportance,
} from './actors.lib'

describe('대표단 묶기', () => {
  const rows = [
    { id: 'jp', isHistorical: true },
    { id: 'us', isHistorical: false },
  ]
  it('참여 국가로 나라 줄 밑에 — 순서 유지, 목록에 없는 나라·미지정은 따로', () => {
    const persons = [
      { name: '요시다', historicalCountryId: 'jp' },
      { name: '애치슨', countryId: 'us' },
      { name: '이치마다', historicalCountryId: 'jp' },
      { name: '그로미코', historicalCountryId: 'su' },
      { name: '미상' },
    ]
    const { byCountry, unassigned } = groupDelegations(rows, persons)
    expect(byCountry.get('h:jp')?.map((person) => person.name)).toEqual(['요시다', '이치마다'])
    expect(byCountry.get('m:us')?.map((person) => person.name)).toEqual(['애치슨'])
    expect(unassigned.map((person) => person.name)).toEqual(['그로미코', '미상'])
  })
  it('현대·역사가 같은 id여도 섞이지 않는다', () => {
    expect(delegationKeyOf({ countryId: 'x' })).toBe('m:x')
    expect(delegationKeyOf({ historicalCountryId: 'x' })).toBe('h:x')
  })
})

describe('parseCompactPoint — 가담·이탈 시점 한 줄 파싱', () => {
  it('연·연월·연월일과 기원전 표기를 파싱하고 빈 문자열은 null을 돌려준다', () => {
    expect(parseCompactPoint('   ')).toBeNull()
    expect(parseCompactPoint('1917')).toEqual({
      era: 'AD',
      year: 1917,
      month: null,
      day: null,
      precision: 'year',
    })
    expect(parseCompactPoint('1917.4')).toEqual({
      era: 'AD',
      year: 1917,
      month: 4,
      day: null,
      precision: 'month',
    })
    expect(parseCompactPoint('1918-03-03')).toEqual({
      era: 'AD',
      year: 1918,
      month: 3,
      day: 3,
      precision: 'day',
    })
    expect(parseCompactPoint('기원전 44.3')).toEqual({
      era: 'BC',
      year: 44,
      month: 3,
      day: null,
      precision: 'month',
    })
    expect(formatPointShort({ era: 'AD', year: 1918, month: 3, day: 3 })).toBe('1918.3.3')
  })

  it('잘못된 월·일·문자열은 invalid를 돌려준다', () => {
    expect(parseCompactPoint('1917.13')).toBe('invalid')
    expect(parseCompactPoint('알수없음')).toBe('invalid')
  })
})

describe('인물의 실효 진영(따로 정한 진영 ?? 소속국 진영)', () => {
  /* 베를린 1월 봉기 — 바이마르(과도정부 측) 사람인데 리프크네히트는 봉기 측 */
  const countrySideByKey = countrySideMapOf(
    [{ id: 'gb', sideId: 'side-uk' }],
    [
      { id: 'weimar', sideId: 'side-gov' },
      { id: 'neutral', sideId: null },
    ],
  )
  const sideRootOf = makeSideRootOf([
    { id: 'side-gov', name: '과도정부 측' },
    { id: 'side-gov-freikorps', name: '자유군단', parentSideId: 'side-gov' },
    { id: 'side-rebel', name: '봉기 측' },
    { id: 'side-uk', name: '영국 측' },
  ])

  it('인물 진영이 비어 있으면 소속국 진영을 따른다', () => {
    expect(effectivePersonSide({ countryId: 'gb' }, countrySideByKey)).toEqual({
      sideId: 'side-uk',
      source: 'country',
      countrySideId: 'side-uk',
    })
  })

  it('따로 정한 진영이 소속국 진영보다 앞선다', () => {
    expect(
      effectivePersonSide({ historicalCountryId: 'weimar', sideId: 'side-rebel' }, countrySideByKey),
    ).toEqual({ sideId: 'side-rebel', source: 'own', countrySideId: 'side-gov' })
  })

  it('소속국도 진영이 없으면 진영 밖', () => {
    expect(effectivePersonSide({ historicalCountryId: 'neutral' }, countrySideByKey).sideId).toBeNull()
    expect(effectivePersonSide({}, countrySideByKey).sideId).toBeNull()
  })

  it('소속국과 다른 편 — 맨 위 진영이 다를 때만', () => {
    expect(
      isCrossSidePerson({ historicalCountryId: 'weimar', sideId: 'side-rebel' }, countrySideByKey, sideRootOf),
    ).toBe(true)
    /* 하위 진영(자유군단)은 같은 편 */
    expect(
      isCrossSidePerson(
        { historicalCountryId: 'weimar', sideId: 'side-gov-freikorps' },
        countrySideByKey,
        sideRootOf,
      ),
    ).toBe(false)
    expect(isCrossSidePerson({ historicalCountryId: 'weimar' }, countrySideByKey, sideRootOf)).toBe(false)
    /* 소속국이 이 사건 참여국이 아니면 대표단에 들 일이 없다 */
    expect(isCrossSidePerson({ countryId: 'fr', sideId: 'side-rebel' }, countrySideByKey, sideRootOf)).toBe(false)
  })
})

describe('역할 중요도 정렬 및 역사 국가 보강', () => {
  it('주도국·대상국을 일반 참여·참관보다 앞세우되 같은 등급 안에서는 sortOrder를 지킨다', () => {
    const sorted = sortCountriesByImportance([
      { id: 'obs', role: 'OBSERVER', sortOrder: 0 },
      { id: 'ally-1', role: 'PARTICIPANT', sortOrder: 1 },
      { id: 'target', role: 'TARGET', sortOrder: 2 },
      { id: 'init-2', role: 'INITIATOR', sortOrder: 4 },
      { id: 'init-1', role: 'INITIATOR', sortOrder: 3 },
      { id: 'ally-2', role: 'ALLY', sortOrder: 5 },
    ])
    expect(sorted.map((item) => item.id)).toEqual([
      'init-1',
      'init-2',
      'target',
      'ally-1',
      'ally-2',
      'obs',
    ])
  })

  it('단일 계승국 역사 정체와 연속 정체는 국기·존속연대를 받고, 공존·대립하는 소왕국들은 현대 국기를 공유하지 않는다', () => {
    const historicalCatalog = [
      { id: 'fr-2emp', startEra: 'AD', startYear: 1852, endEra: 'AD', endYear: 1870, parentModernCountryIds: ['fr'] },
      { id: 'fr-3rep', startEra: 'AD', startYear: 1870, endEra: 'AD', endYear: 1940, parentModernCountryIds: ['fr'] },
      { id: 'prussia', startEra: 'AD', startYear: 1701, endEra: 'AD', endYear: 1918, parentModernCountryIds: ['de'] },
      { id: 'bavaria', startEra: 'AD', startYear: 1806, endEra: 'AD', endYear: 1918, parentModernCountryIds: ['de'] },
      { id: 'ah-emp', startEra: 'AD', startYear: 1867, endEra: 'AD', endYear: 1918, parentModernCountryIds: ['at', 'hu'] },
    ]
    const modernCatalog = [
      { id: 'fr', flagEmoji: '🇫🇷' },
      { id: 'de', flagEmoji: '🇩🇪' },
      { id: 'at', flagEmoji: '🇦🇹' },
    ]

    const rows = buildCountryRows(
      [],
      [
        { id: 'fr-2emp', name: '프랑스 제2제국', sideId: 'side-fr', sortOrder: 0 },
        { id: 'fr-3rep', name: '프랑스 제3공화국', sideId: 'side-fr', sortOrder: 1 },
        { id: 'prussia', name: '프로이센 왕국', sideId: 'side-pr', sortOrder: 2 },
        { id: 'bavaria', name: '바이에른 왕국', sideId: 'side-at', sortOrder: 3 },
        { id: 'ah-emp', name: '오스트리아-헝가리 제국', sideId: 'side-at', sortOrder: 4 },
      ],
    )
    const enriched = enrichHistoricalCountryRows(rows, historicalCatalog, modernCatalog)

    expect(enriched.find((row) => row.id === 'fr-2emp')?.flagEmoji).toBe('🇫🇷')
    expect(enriched.find((row) => row.id === 'fr-2emp')?.politySpanLabel).toBe('1852–1870')
    expect(enriched.find((row) => row.id === 'fr-3rep')?.flagEmoji).toBe('🇫🇷')
    /* 프로이센과 바이에른은 동시대 공존 + 반대 진영이므로 둘 다 현대 독일 국기로 찍지 않는다 */
    expect(enriched.find((row) => row.id === 'prussia')?.flagEmoji).toBeNull()
    expect(enriched.find((row) => row.id === 'bavaria')?.flagEmoji).toBeNull()
    /* 다중 계승국도 단일 현대 국기로 찍지 않는다 */
    expect(enriched.find((row) => row.id === 'ah-emp')?.flagEmoji).toBeNull()

    /* 실질 국가 수: 프랑스 연속 2정체 = 1개국 + 프로이센 1 + 바이에른 1 + 오헝 1 = 4개국 */
    expect(countDistinctNations(rows, historicalCatalog)).toBe(4)
  })
})
