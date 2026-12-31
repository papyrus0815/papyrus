import { withOfficeHoldingRouter } from '../../person/infrastructure/office-holding.testing'
import {
  describeDeathAtEvent,
  describeExistenceMismatch,
  describeLifespanMismatch,
  inferParticipationCountries,
  resolveOfficesAtEvent,
} from './person-participation'

/** 헬퍼가 실제로 부르는 조회만 흉내 낸 최소 fake */
function fakeDb(data: {
  event?: {
    historicalCountryId: string | null
    countryRelations: Array<{ countryId: string | null; historicalCountryId: string | null }>
  } | null
  persons?: Array<{ id: string; countryId: string | null; historicalCountryId: string | null }>
  bridges?: Array<{ historicalCountryId: string; modernCountryId: string }>
  reigns?: unknown[]
  tenures?: unknown[]
  unitCommands?: unknown[]
  militaryCareers?: unknown[]
}) {
  return withOfficeHoldingRouter({
    event: { findUnique: jest.fn(async () => data.event ?? null) },
    person: { findMany: jest.fn(async () => data.persons ?? []) },
    historicalCountryModernCountry: {
      findMany: jest.fn(async () => data.bridges ?? []),
    },
    sovereignReign: { findMany: jest.fn(async () => data.reigns ?? []) },
    governmentPositionTenure: { findMany: jest.fn(async () => data.tenures ?? []) },
    militaryUnitCommander: { findMany: jest.fn(async () => data.unitCommands ?? []) },
    militaryCareer: { findMany: jest.fn(async () => data.militaryCareers ?? []) },
  } as any) as never
}

describe('inferParticipationCountries — 참여 자격 국가 추론', () => {
  it('역사국 국적이 참여국이면 그 역사국, 현대국 국적이 참여국이면 그 현대국', async () => {
    const db = fakeDb({
      event: {
        historicalCountryId: null,
        countryRelations: [
          { countryId: 'c-us', historicalCountryId: null },
          { countryId: null, historicalCountryId: 'h-joseon' },
        ],
      },
      persons: [
        { id: 'p1', countryId: 'c-us', historicalCountryId: null },
        { id: 'p2', countryId: 'c-kr', historicalCountryId: 'h-joseon' },
      ],
    })
    const result = await inferParticipationCountries(db, 'E', ['p1', 'p2'])
    expect(result.get('p1')).toEqual({ countryId: 'c-us', historicalCountryId: null })
    expect(result.get('p2')).toEqual({ countryId: null, historicalCountryId: 'h-joseon' })
  })

  it('주 무대 역사국도 참여국으로 본다', async () => {
    const db = fakeDb({
      event: { historicalCountryId: 'h-russia', countryRelations: [] },
      persons: [{ id: 'p1', countryId: null, historicalCountryId: 'h-russia' }],
    })
    const result = await inferParticipationCountries(db, 'E', ['p1'])
    expect(result.get('p1')?.historicalCountryId).toBe('h-russia')
  })

  it('현대국 국적 → 브리지로 이어진 역사 참여국이 딱 하나면 그 역사국', async () => {
    const db = fakeDb({
      event: {
        historicalCountryId: null,
        countryRelations: [{ countryId: null, historicalCountryId: 'h-russian-empire' }],
      },
      persons: [{ id: 'p1', countryId: 'c-russia', historicalCountryId: null }],
      bridges: [{ historicalCountryId: 'h-russian-empire', modernCountryId: 'c-russia' }],
    })
    const result = await inferParticipationCountries(db, 'E', ['p1'])
    expect(result.get('p1')).toEqual({ countryId: null, historicalCountryId: 'h-russian-empire' })
  })

  it('브리지 후보가 둘 이상이면 모호하므로 비워 둔다', async () => {
    const db = fakeDb({
      event: {
        historicalCountryId: null,
        countryRelations: [
          { countryId: null, historicalCountryId: 'h-a' },
          { countryId: null, historicalCountryId: 'h-b' },
        ],
      },
      persons: [{ id: 'p1', countryId: 'c-x', historicalCountryId: null }],
      bridges: [
        { historicalCountryId: 'h-a', modernCountryId: 'c-x' },
        { historicalCountryId: 'h-b', modernCountryId: 'c-x' },
      ],
    })
    const result = await inferParticipationCountries(db, 'E', ['p1'])
    expect(result.get('p1')).toEqual({ countryId: null, historicalCountryId: null })
  })
})

describe('resolveOfficesAtEvent — 사건 당시 직위', () => {
  const tenure = (start: string, end: string | null, title: string) => ({
    personId: 'p1',
    startDate: new Date(start),
    endDate: end ? new Date(end) : null,
    title,
    positionDefinition: null,
    country: { name: '미국' },
    historicalCountry: null,
  })

  it('사건 날짜와 겹치는 재임만 — 연도만 아는 사건은 그해 전체와 겹침을 본다', async () => {
    const db = fakeDb({
      tenures: [
        tenure('1993-01-20T00:00:00Z', '2001-01-20T00:00:00Z', '대통령'),
        tenure('1979-01-01T00:00:00Z', '1981-01-01T00:00:00Z', '아칸소 주지사'),
      ],
    })
    const result = await resolveOfficesAtEvent(db, { startYear: 1999, startEra: 'AD' }, ['p1'])
    expect(result.get('p1')).toEqual(['미국 대통령'])
  })

  it('끝이 없는 재임은 진행 중으로 본다', async () => {
    const db = fakeDb({ tenures: [tenure('2020-01-01T00:00:00Z', null, '총리')] })
    const result = await resolveOfficesAtEvent(db, { startYear: 2025 }, ['p1'])
    expect(result.get('p1')).toEqual(['미국 총리'])
  })

  it('기원전 재위는 구조화 날짜로 비교한다', async () => {
    const db = fakeDb({
      reigns: [
        {
          personId: 'p1',
          startEra: 'BC', startYear: 27, startMonth: null, startDay: null, startDate: null,
          endEra: 'AD', endYear: 14, endMonth: null, endDay: null, endDate: null,
          regnalName: '아우구스투스',
          positionDefinition: { title: '황제' },
          country: null,
          historicalCountry: { name: '로마 제국' },
        },
      ],
    })
    const result = await resolveOfficesAtEvent(db, { startEra: 'BC', startYear: 9 }, ['p1'])
    expect(result.get('p1')).toEqual(['로마 제국 황제 아우구스투스'])
  })

  it('사건 날짜를 모르면 아무것도 붙이지 않는다', async () => {
    const db = fakeDb({ tenures: [tenure('1993-01-20T00:00:00Z', null, '대통령')] })
    const result = await resolveOfficesAtEvent(db, {}, ['p1'])
    expect(result.size).toBe(0)
  })

  it('군사 부대 지휘관 임기(MilitaryUnitCommander)가 사건 시점과 겹치면 부대 지휘관 직책을 파생한다', async () => {
    const db = fakeDb({
      unitCommands: [
        {
          personId: 'p-bock',
          startDate: new Date('1941-04-01T00:00:00Z'),
          endDate: new Date('1941-12-19T00:00:00Z'),
          rank: '원수',
          role: '사령관',
          unit: {
            name: '중부집단군',
            historicalCountry: { name: '나치 독일' },
            country: null,
          },
        },
      ],
    })
    const result = await resolveOfficesAtEvent(
      db,
      { startEra: 'AD', startYear: 1941, startMonth: 6, startDay: 22 },
      ['p-bock'],
    )
    expect(result.get('p-bock')).toEqual(['나치 독일 중부집단군 사령관 (원수)'])
  })

  it('다년·기간 사건(포즈담 회담·크림 전쟁 등) 중간에 취임한 인물도 사건 기간과 겹치면 직위를 파생한다', async () => {
    const db = fakeDb({
      tenures: [
        {
          personId: 'p-attlee',
          startDate: new Date('1945-07-26T00:00:00Z'),
          endDate: new Date('1951-10-26T00:00:00Z'),
          title: '총리',
          positionDefinition: null,
          country: { name: '영국' },
          historicalCountry: null,
        },
      ],
    })
    const result = await resolveOfficesAtEvent(
      db,
      {
        startEra: 'AD',
        startYear: 1945,
        startMonth: 7,
        startDay: 17,
        endEra: 'AD',
        endYear: 1945,
        endMonth: 8,
        endDay: 2,
      },
      ['p-attlee'],
    )
    expect(result.get('p-attlee')).toEqual(['영국 총리'])
  })
})

describe('앞뒤 안 맞는 연결 경고', () => {
  const year = (start: number, end: number | null = null) => ({ start, end })

  it('생몰년 밖이면 문구, 안이면 null(태어난 해·죽은 해는 안)', () => {
    expect(describeLifespanMismatch(year(1700), 1770, 1861)).toBe('생몰(1770~1861) 밖의 사건입니다')
    expect(describeLifespanMismatch(year(1861), 1770, 1861)).toBeNull()
    expect(describeLifespanMismatch(year(1900), null, null)).toBeNull()
  })

  it('생몰년과 사건 기간이 겹치면 시작 연도가 밖이어도 맞다', () => {
    // 1차대전(1914~1918) — 1918년에 태어난 사람은 겹치고, 1919년에 태어난 사람은 겹치지 않는다
    expect(describeLifespanMismatch(year(1914, 1918), 1918, 2000)).toBeNull()
    expect(describeLifespanMismatch(year(1914, 1918), 1919, 2000)).toBe('생몰(1919~2000) 밖의 사건입니다')
  })

  it('존속 기간 밖이면 문구 — 건국·멸망 역할은 경계라 보지 않는다', () => {
    expect(describeExistenceMismatch(year(1911), 'PARTICIPANT', 1912, 1949)).toBe(
      '존속(1912~1949) 밖의 사건입니다',
    )
    expect(describeExistenceMismatch(year(1911), 'FOUNDED', 1912, 1949)).toBeNull()
    expect(describeExistenceMismatch(year(-100), 'PARTICIPANT', -27, 476)).toBe(
      '존속(기원전 27~476) 밖의 사건입니다',
    )
  })

  it('존속 기간과 사건 기간이 겹치면 맞다 — 프랑스 혁명의 제1공화국', () => {
    expect(describeExistenceMismatch(year(1789, 1799), 'PARTICIPANT', 1792, 1804)).toBeNull()
    expect(describeExistenceMismatch(year(1700, 1721), 'PARTICIPANT', 1701, 1918)).toBeNull()
    expect(describeExistenceMismatch(year(1789, 1791), 'PARTICIPANT', 1792, 1804)).toBe(
      '존속(1792~1804) 밖의 사건입니다',
    )
    // 끝이 시작보다 앞서게 잘못 적혔으면 시작 한 해로 본다
    expect(describeExistenceMismatch(year(1700, 1600), 'PARTICIPANT', 1650, 1690)).toBe(
      '존속(1650~1690) 밖의 사건입니다',
    )
  })
})

describe('describeDeathAtEvent — 사건 중 전사·처형·피살 파생', () => {
  it('단기 전투·진압 기간 중 또는 직후(7일 이내) 처형·전사한 인물을 표시한다', () => {
    const suppressionEvent = {
      kind: 'SINGLE',
      startEra: 'AD',
      startYear: 1919,
      startDate: new Date('1919-01-10T00:00:00.000Z'),
      startDatePrecision: 'day',
      endEra: 'AD',
      endYear: 1919,
      endDate: new Date('1919-01-12T00:00:00.000Z'),
      endDatePrecision: 'day',
    }
    const liebknecht = {
      deathEra: 'AD',
      deathDate: new Date('1919-01-15T00:00:00.000Z'),
      deathDatePrecision: 'day',
      deathType: 'EXECUTION',
      deathCause: '근위기병소총사단(자유군단)에 체포되어 즉결 처형',
    }
    expect(describeDeathAtEvent(suppressionEvent, liebknecht)).toEqual({
      label: '처형',
      dateLabel: '1919.1.15',
      cause: '근위기병소총사단(자유군단)에 체포되어 즉결 처형',
      violent: true,
    })
  })

  it('같은 해라도 사건과 무관한 시점의 사망은 표시하지 않는다', () => {
    const suppressionEvent = {
      kind: 'SINGLE',
      startEra: 'AD',
      startYear: 1919,
      startDate: new Date('1919-01-10T00:00:00.000Z'),
      startDatePrecision: 'day',
      endEra: 'AD',
      endYear: 1919,
      endDate: new Date('1919-01-12T00:00:00.000Z'),
      endDatePrecision: 'day',
    }
    const laterDeath = {
      deathEra: 'AD',
      deathDate: new Date('1919-11-10T00:00:00.000Z'),
      deathDatePrecision: 'day',
      deathType: 'ASSASSINATION',
      deathCause: null,
    }
    expect(describeDeathAtEvent(suppressionEvent, laterDeath)).toBeNull()
  })

  const twelveDayWar = {
    kind: 'SINGLE',
    type: 'WAR',
    startEra: 'AD',
    startYear: 2025,
    startDate: new Date('2025-06-13T00:00:00.000Z'),
    startDatePrecision: 'day',
    endEra: 'AD',
    endYear: 2025,
    endDate: new Date('2025-06-24T00:00:00.000Z'),
    endDatePrecision: 'day',
  }
  const diedOnOpeningDay = {
    deathEra: 'AD',
    deathDate: new Date('2025-06-13T00:00:00.000Z'),
    deathDatePrecision: 'day',
    deathType: null,
    deathCause: null,
  }

  it('사망 유형이 비었으면 참여 역할 글의 단서로 사건 중 사망을 가린다', () => {
    expect(
      describeDeathAtEvent(twelveDayWar, diedOnOpeningDay, 'IRGC 총사령관 — 개전 첫날 사망'),
    ).toEqual({ label: '사망', dateLabel: '2025.6.13', cause: null, violent: true })
    expect(describeDeathAtEvent(twelveDayWar, diedOnOpeningDay, '사단장 · 전사')).toMatchObject({
      label: '전사',
      violent: true,
    })
  })

  it("맨 '사망'은 충돌·재해 사건에서만 사건 중 사망으로 읽는다 — 건설 중 병사한 기사는 기간 중 별세", () => {
    const construction = { ...twelveDayWar, type: 'CONSTRUCTION' }
    expect(
      describeDeathAtEvent(construction, diedOnOpeningDay, '총감독(1870-04 ~ 1871-11 사망)'),
    ).toMatchObject({ label: '사망', violent: false })
  })

  it('사망 유형이 있으면 유형이 정본 — 병사는 역할 글과 무관하게 기간 중 별세', () => {
    const illness = { ...diedOnOpeningDay, deathType: 'ILLNESS' }
    expect(describeDeathAtEvent(twelveDayWar, illness, '전사 보도가 있었으나 병사')).toMatchObject({
      label: '병사',
      violent: false,
    })
  })

  it('재해·사고(DISASTER) 사건에서 ACCIDENT(사고사)는 사건에 의한 사망(violent: true)으로 분류한다', () => {
    const disasterEvent = {
      kind: 'SINGLE',
      type: 'DISASTER',
      startEra: 'AD',
      startYear: 1912,
      startDate: new Date('1912-04-14T00:00:00.000Z'),
      startDatePrecision: 'day',
      endEra: 'AD',
      endYear: 1912,
      endDate: new Date('1912-04-15T00:00:00.000Z'),
      endDatePrecision: 'day',
    }
    const captain = {
      deathEra: 'AD',
      deathDate: new Date('1912-04-15T00:00:00.000Z'),
      deathDatePrecision: 'day',
      deathType: 'ACCIDENT',
      deathCause: '선박 침몰',
    }
    expect(describeDeathAtEvent(disasterEvent, captain, '선장')).toEqual({
      label: '사고사',
      dateLabel: '1912.4.15',
      cause: '선박 침몰',
      violent: true,
    })

    // 반면 회담(SUMMIT) 도중 별개의 교통사고로 사망한 경우는 기간 중 별세(violent: false)로 남는다
    const summitEvent = { ...disasterEvent, type: 'SUMMIT' }
    expect(describeDeathAtEvent(summitEvent, captain, '수행원')).toMatchObject({
      label: '사고사',
      violent: false,
    })
  })

  it('PersonDeathAgent.eventId 명시 연결(linkedViaDeathAgent)이 있으면 시차·다년 여부와 무관하게 사건 인과 사망으로 확정한다', () => {
    const assassinationEvent = {
      kind: 'SINGLE',
      type: 'ATTACK',
      startEra: 'AD',
      startYear: 1881,
      startDate: new Date('1881-07-02T00:00:00.000Z'),
      startDatePrecision: 'day',
      endEra: 'AD',
      endYear: 1881,
      endDate: new Date('1881-07-02T00:00:00.000Z'),
      endDatePrecision: 'day',
    }
    // 피격 79일 후 사망해 7일 유예를 넘겼더라도 가해 기록 사건 연결이 있으면 매칭된다
    const garfield = {
      deathEra: 'AD',
      deathDate: new Date('1881-09-19T00:00:00.000Z'),
      deathDatePrecision: 'day',
      deathType: 'ASSASSINATION',
      deathCause: '총상 합병증 및 패혈증',
    }
    expect(describeDeathAtEvent(assassinationEvent, garfield)).toBeNull()
    expect(
      describeDeathAtEvent(assassinationEvent, garfield, '제20대 미국 대통령', {
        linkedViaDeathAgent: true,
      }),
    ).toEqual({
      label: '피살',
      dateLabel: '1881.9.19',
      cause: '총상 합병증 및 패혈증',
      violent: true,
    })
  })

  it('다년 전쟁(COLLECTION)이라도 참여 역할에 전사·처형·피살 단서가 명시되면 사건 중 사망으로 표시한다', () => {
    const imjinWar = {
      kind: 'COLLECTION',
      type: 'WAR',
      startEra: 'AD',
      startYear: 1592,
      startDate: new Date('1592-05-23T00:00:00.000Z'),
      startDatePrecision: 'day',
      endEra: 'AD',
      endYear: 1598,
      endDate: new Date('1598-12-16T00:00:00.000Z'),
      endDatePrecision: 'day',
    }
    const yiSunSin = {
      deathEra: 'AD',
      deathDate: new Date('1598-12-16T00:00:00.000Z'),
      deathDatePrecision: 'day',
      deathType: 'BATTLE',
      deathCause: '노량 해전 유탄 피격',
    }
    // 역할 단서가 없는 다년 COLLECTION은 하위 사건 오탐 방지를 위해 생략
    expect(describeDeathAtEvent(imjinWar, yiSunSin, '삼도수군통제사')).toBeNull()
    // 참여 역할에 전사 등이 명시되어 있으면 다년 전쟁에서도 인정
    expect(describeDeathAtEvent(imjinWar, yiSunSin, '삼도수군통제사 · 노량 해전 전사')).toEqual({
      label: '전사',
      dateLabel: '1598.12.16',
      cause: '노량 해전 유탄 피격',
      violent: true,
    })
  })
})
