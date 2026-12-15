import {
  AiCompanyAssistService,
  cleanCompanyPartialDate,
  normalizeCompanyAssistName,
} from './ai-company-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

function createService(
  geminiJson: Record<string, unknown> | null,
  options?: { configured?: boolean },
) {
  const persons = [
    {
      id: 'p-krupp',
      name: '프리드리히',
      middleName: null,
      surname: '크루프',
      originalName: 'Friedrich Krupp',
      nameDisplayOrder: 'western',
      birthEra: 'AD',
      birthDate: new Date('1787-07-17T00:00:00.000Z'),
      deathEra: 'AD',
      deathDate: new Date('1826-10-08T00:00:00.000Z'),
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      nicknames: [],
    },
    {
      id: 'p-lee',
      name: '병철',
      middleName: null,
      surname: '이',
      originalName: '李秉喆',
      nameDisplayOrder: 'korean',
      birthEra: 'AD',
      birthDate: new Date('1910-02-12T00:00:00.000Z'),
      deathEra: 'AD',
      deathDate: new Date('1987-11-19T00:00:00.000Z'),
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      nicknames: [{ nickname: '호암' }],
    },
    {
      id: 'p-dup-1',
      name: '스미스',
      middleName: null,
      surname: '존',
      originalName: null,
      nameDisplayOrder: 'western',
      birthEra: null,
      birthDate: null,
      deathEra: null,
      deathDate: null,
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      nicknames: [],
    },
    {
      id: 'p-dup-2',
      name: '스미스',
      middleName: null,
      surname: '존',
      originalName: null,
      nameDisplayOrder: 'western',
      birthEra: null,
      birthDate: null,
      deathEra: null,
      deathDate: null,
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      nicknames: [],
    },
  ]

  const cities = [
    {
      id: 'city-london-gb',
      name: '런던',
      localName: 'London',
      historicalNames: null,
      countryId: 'c-gb',
      historicalCountryId: null,
    },
    {
      id: 'city-london-ca',
      name: '런던',
      localName: 'London',
      historicalNames: null,
      countryId: 'c-ca',
      historicalCountryId: null,
    },
    {
      id: 'city-essen',
      name: '에센',
      localName: 'Essen',
      historicalNames: null,
      countryId: 'c-de',
      historicalCountryId: null,
    },
  ]

  const prisma = {
    aiAuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    person: {
      findMany: jest.fn().mockImplementation((args?: { where?: { OR?: unknown[] } }) =>
        Promise.resolve(args?.where?.OR ? persons : []),
      ),
    },
    city: {
      findMany: jest.fn().mockResolvedValue(cities),
    },
    historicalCountry: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'hc-england',
          name: '잉글랜드 왕국',
          enName: 'Kingdom of England',
          startEra: 'AD',
          startYear: 927,
          endEra: 'AD',
          endYear: 1707,
        },
        {
          id: 'hc-prussia',
          name: '프로이센 왕국',
          enName: 'Kingdom of Prussia',
          startEra: 'AD',
          startYear: 1701,
          endEra: 'AD',
          endYear: 1918,
        },
      ]),
    },
    country: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'c-gb', name: '영국', fullName: '그레이트브리튼 북아일랜드 연합왕국', localName: 'United Kingdom' },
        { id: 'c-ca', name: '캐나다', fullName: '캐나다', localName: 'Canada' },
        { id: 'c-de', name: '독일', fullName: '독일연방공화국', localName: 'Deutschland' },
        { id: 'c-us', name: '미국', fullName: '아메리카 합중국', localName: 'United States' },
        { id: 'c-kr', name: '대한민국', fullName: '대한민국', localName: '대한민국' },
      ]),
    },
    company: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'comp-eic',
          organization: {
            name: '영국 동인도회사',
            shortName: 'EIC',
            localName: 'East India Company',
            aliases: [{ name: '동인도회사' }],
          },
        },
      ]),
    },
  }

  const geminiClient = {
    isConfigured: jest.fn().mockReturnValue(options?.configured ?? true),
    generateTextOrJson: jest.fn().mockResolvedValue({
      text: geminiJson ? JSON.stringify(geminiJson) : 'not json',
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
    }),
  }

  const service = new AiCompanyAssistService(
    prisma as never,
    geminiClient as never,
    new AiSecurityAuditService(prisma as never),
  )

  return { service, geminiClient, prisma }
}

const kruppJson = {
  belongsElsewhere: null,
  name: '크루프',
  shortName: null,
  localName: 'Fried. Krupp AG',
  status: 'MERGED',
  foundedDate: '1811-11-20',
  foundedYear: 1811,
  dissolvedDate: '1999-03-17',
  dissolvedYear: 1999,
  websiteUrl: null,
  affiliationKind: 'HISTORICAL',
  historicalCountryName: '프로이센 왕국(1701–1918)',
  countryName: '독일',
  founderName: '프리드리히 크루프',
  founderOriginalName: 'Friedrich Krupp',
  headquartersCityName: '에센',
  headquartersCityLocalName: 'Essen',
  description: '1811년 프리드리히 크루프가 에센에서 세운 독일의 철강·군수 제조 기업이다.',
}

describe('AiCompanyAssistService.assistCompanyForm', () => {
  it('역사 국가 소속·성+이름 분리 창립자·본사 도시를 정본에 매칭하고 한 칸 규약을 지킨다', async () => {
    const { service } = createService(kruppJson)
    const result = await service.assistCompanyForm({ promptOrText: '크루프' }, 'acc-1')

    expect(result.belongsElsewhere).toBeNull()
    expect(result.name).toBe('크루프')
    expect(result.localName).toBe('Fried. Krupp AG')
    expect(result.status).toBe('MERGED')
    expect(result.foundedAt).toBe('1811-11-20')
    expect(result.dissolvedAt).toBe('1999-03-17')
    // 소속 국가 한 칸 규약: 역사 국가로 맞췄으면 countryId는 null
    expect(result.affiliation).toEqual({
      countryId: null,
      historicalCountryId: 'hc-prussia',
      name: '프로이센 왕국',
    })
    expect(result.founder).toEqual({
      id: 'p-krupp',
      name: '프리드리히 크루프',
    })
    expect(result.headquartersCity).toEqual({
      id: 'city-essen',
      name: '에센',
    })
    expect(result.duplicateOf).toBeNull()
  })

  it('동명 도시(영국 런던 vs 캐나다 런던)가 있어도 소속 국가 기준으로 정확히 고르고 중복 기업을 감지한다', async () => {
    const { service } = createService({
      ...kruppJson,
      name: '영국 동인도 회사',
      shortName: 'EIC',
      localName: 'East India Company',
      status: 'DISSOLVED',
      foundedDate: '1600-12-31',
      foundedYear: 1600,
      dissolvedDate: '1874-06-01',
      dissolvedYear: 1874,
      affiliationKind: 'HISTORICAL',
      historicalCountryName: '잉글랜드 왕국',
      countryName: '영국',
      founderName: null,
      founderOriginalName: null,
      headquartersCityName: '런던',
      headquartersCityLocalName: 'London',
    })
    const result = await service.assistCompanyForm({ promptOrText: 'EIC' }, 'acc-1')

    expect(result.affiliation).toEqual({
      countryId: null,
      historicalCountryId: 'hc-england',
      name: '잉글랜드 왕국',
    })
    expect(result.headquartersCity).toEqual({
      id: 'city-london-gb',
      name: '런던',
    })
    expect(result.duplicateOf).toEqual({
      id: 'comp-eic',
      name: '영국 동인도회사',
    })

    // 수정 모드에서 자기 자신이면 중복 경고를 띄우지 않는다
    const selfEdit = await service.assistCompanyForm(
      { promptOrText: 'EIC', editingCompanyId: 'comp-eic' },
      'acc-1',
    )
    expect(selfEdit.duplicateOf).toBeNull()
  })

  it('한국식 성·이름 분리 인물(이병철)도 창립자로 맞추고 영업 중(ACTIVE)이면 해산일을 비운다', async () => {
    const { service } = createService({
      ...kruppJson,
      name: '삼성전자',
      shortName: '005930',
      localName: 'Samsung Electronics Co., Ltd.',
      status: 'ACTIVE',
      foundedDate: '1969-01-13',
      foundedYear: 1969,
      dissolvedDate: '1999',
      dissolvedYear: 1999,
      websiteUrl: 'https://www.samsung.com',
      affiliationKind: 'MODERN',
      historicalCountryName: null,
      countryName: '대한민국',
      founderName: '이병철',
      founderOriginalName: '李秉喆',
      headquartersCityName: '수원',
      headquartersCityLocalName: 'Suwon',
    })
    const result = await service.assistCompanyForm({ promptOrText: '삼성전자' }, 'acc-1')

    expect(result.status).toBe('ACTIVE')
    expect(result.dissolvedAt).toBeNull()
    expect(result.websiteUrl).toBe('https://www.samsung.com')
    expect(result.affiliation).toEqual({
      countryId: 'c-kr',
      historicalCountryId: null,
      name: '대한민국',
    })
    expect(result.founder).toEqual({ id: 'p-lee', name: '이병철' })
    expect(result.headquartersCity).toBeNull()
    expect(result.unmatchedCityName).toBe('수원')
  })

  it('1000년 이전 설립 연도(곤고구미 578년)는 날짜 칸을 비우고 안내를 남긴다', async () => {
    const { service } = createService({
      ...kruppJson,
      name: '곤고구미',
      foundedDate: '578',
      foundedYear: 578,
      dissolvedDate: null,
      dissolvedYear: null,
      status: 'ACTIVE',
      founderName: '존 스미스',
      founderOriginalName: null,
    })
    const result = await service.assistCompanyForm({ promptOrText: '곤고구미' }, 'acc-1')

    expect(result.foundedAt).toBeNull()
    expect(result.foundedYearRaw).toBe(578)
    expect(result.unmatchedNotes.some((note) => note.includes('578년'))).toBe(true)
    // 동명이인(존 스미스 2명)이면 자동 연결하지 않고 알린다
    expect(result.founder).toBeNull()
    expect(result.unmatchedFounderName).toBe('존 스미스')
  })

  it('기업이 아닌 정당·국제기구·정규 군부대면 belongsElsewhere를 돌려준다', async () => {
    const { service } = createService({
      ...kruppJson,
      belongsElsewhere: 'INTERNATIONAL_ORG',
      name: '북대서양조약기구',
    })
    const result = await service.assistCompanyForm({ promptOrText: 'NATO' }, 'acc-1')
    expect(result.belongsElsewhere).toBe('INTERNATIONAL_ORG')
  })

  it('부분 날짜 정리 유틸은 아는 정밀도(YYYY · YYYY-MM · YYYY-MM-DD)만 보존한다', () => {
    expect(cleanCompanyPartialDate('1811', 1811)).toEqual({ ymd: '1811', yearRaw: 1811 })
    expect(cleanCompanyPartialDate('1851-03', 1851)).toEqual({ ymd: '1851-03', yearRaw: 1851 })
    expect(cleanCompanyPartialDate('1600-12-31', 1600)).toEqual({
      ymd: '1600-12-31',
      yearRaw: 1600,
    })
    expect(cleanCompanyPartialDate('BC 200', -200)).toEqual({ ymd: null, yearRaw: -200 })
    expect(normalizeCompanyAssistName('영국 동인도 회사(1600–1874)')).toBe('영국동인도회사')
  })
})
