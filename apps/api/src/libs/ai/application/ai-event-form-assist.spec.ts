import {
  AiEventFormAssistService,
  normalizeMilitaryEventType,
  scoreEventTitleMatch,
} from './ai-event-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

/**
 * 사건 등록 도우미 — 날짜는 문자열('1597-10-26')로 받는다.
 * 정수 연·월·일 칸이면 모델이 연도 칸에서 숫자를 끝없이 이어 써(19400510100000…) 응답이 잘린다.
 */
describe('AiEventFormAssistService.assistEventForm — 날짜', () => {
  function createService(geminiJson: Record<string, unknown>) {
    const prisma = {
      aiAuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      // 개인정보 가명 처리(보안 감사)가 현대 인물 목록을 본다
      person: { findMany: jest.fn().mockResolvedValue([]) },
    }
    const geminiClient = {
      isConfigured: jest.fn().mockReturnValue(true),
      generateTextOrJson: jest.fn().mockResolvedValue({
        text: JSON.stringify(geminiJson),
        modelName: 'gemini-3-flash-preview',
        fallbackNotice: null,
      }),
    }
    const service = new AiEventFormAssistService(
      prisma as never,
      geminiClient as never,
      {} as never,
      new AiSecurityAuditService(prisma as never),
    )
    const internals = service as unknown as Record<string, unknown>
    internals.matchParticipantCountries = jest.fn().mockResolvedValue([])
    internals.matchEventStep4Entities = jest.fn().mockResolvedValue({
      sides: null,
      persons: [],
      unmatchedPersons: [],
      treaty: null,
      organizations: [],
      parentEvent: null,
      relatedEvents: [],
      unmatchedRelatedHints: [],
      unmatchedOrganizations: [],
    })
    return { service, geminiClient, internals }
  }

  const base = {
    title: '명량 해전',
    domain: 'MILITARY',
    kind: 'SINGLE',
    description: '조선 수군이 울돌목에서 일본 수군을 격파한 해전.',
    keywords: [],
    participants: [],
  }

  it('YYYY-MM-DD 문자열을 날짜로 쓰고, 지시문·스키마도 문자열 날짜를 요구한다', async () => {
    const { service, geminiClient, internals } = createService({
      ...base,
      startEra: 'AD',
      startDate: '1597-10-26',
      endEra: null,
      endDate: null,
    })

    const res = await service.assistEventForm(
      { promptOrText: '명량 해전' },
      'acc-1',
    )

    expect(res.startDate).toBe('1597-10-26')
    expect(res.startDatePrecision).toBe('day')
    expect(res.endDate).toBeNull()
    // 참여국은 요청 계정 소유 나라에서만 맞춘다(국가는 계정별 소유)
    expect(internals.matchParticipantCountries).toHaveBeenCalledWith([], 1597, 'acc-1')

    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    const schema = call.responseJsonSchema as {
      properties: Record<string, unknown>
      required: string[]
    }
    expect(schema.properties).toHaveProperty('startDate')
    expect(schema.properties).not.toHaveProperty('startYear')
    expect(schema.required).toEqual(
      expect.arrayContaining(['startDate', 'persons', 'parentEventHint']),
    )
    expect(call.systemInstruction).toContain('"YYYY-MM-DD"')
  })

  it('최근 일은 인터넷에서 먼저 확인하고, 옛일은 바로 쓴다', async () => {
    const { service, geminiClient } = createService({
      ...base,
      title: '한미 정상회담',
      startEra: 'AD',
      startDate: '2026-12-18',
    })
    const draft = await geminiClient.generateTextOrJson()
    geminiClient.generateTextOrJson.mockClear()
    geminiClient.generateTextOrJson
      .mockResolvedValueOnce({
        text: '확인: 예\n시작일: 2026-12-18',
        groundingSources: [{ title: 'korea.kr', uri: 'https://example.com' }],
      })
      .mockResolvedValueOnce(draft)
    const recent = await service.assistEventForm(
      { promptOrText: '가장 최근의 한미 정상회담' },
      'acc-1',
    )
    const calls = geminiClient.generateTextOrJson.mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0][0].useGoogleSearch).toBe(true)
    expect(calls[1][0].userPrompt).toContain('시작일: 2026-12-18')
    expect(recent.webCheck).toBe('checked')
    expect(recent.webSources).toHaveLength(1)

    geminiClient.generateTextOrJson.mockClear()
    const old = await service.assistEventForm(
      { promptOrText: '1882년 조미수호통상조약' },
      'acc-1',
    )
    expect(geminiClient.generateTextOrJson).toHaveBeenCalledTimes(1)
    expect(old.webCheck).toBeNull()
  })

  it('연·월까지만 아는 기간 사건과 기원전 사건', async () => {
    const { service } = createService({
      ...base,
      title: '베스트팔렌 평화 회의',
      startEra: 'AD',
      startDate: '1643-12',
      endEra: 'AD',
      endDate: '1648-10-24',
    })
    const res = await service.assistEventForm(
      { promptOrText: '베스트팔렌 평화 회의' },
      'acc-1',
    )
    expect(res.startDate).toBe('1643-12-01')
    expect(res.startDatePrecision).toBe('month')
    expect(res.endDate).toBe('1648-10-24')

    const { service: bcService } = createService({
      ...base,
      title: '카이사르 암살',
      startEra: 'BC',
      startDate: '44-03-15',
      endDate: null,
    })
    const bc = await bcService.assistEventForm(
      { promptOrText: '카이사르 암살' },
      'acc-1',
    )
    expect(bc.startDatePrecision).toBe('day')
    expect(bc.startDate).toMatch(/03-15$/)
  })

  it('폭주한 숫자 날짜는 버린다', async () => {
    const { service } = createService({
      ...base,
      startEra: 'AD',
      startDate: '19400510100000000000',
      endDate: null,
    })
    const res = await service.assistEventForm(
      { promptOrText: '명량 해전' },
      'acc-1',
    )
    expect(res.startDate).toBeNull()
  })
})

describe('scoreEventTitleMatch — AI 연관 사건 이름과 DB 사건 제목', () => {
  it('일반어(사건·체결)를 빼고 핵심 낱말이 모두 있으면 잇는다', () => {
    expect(scoreEventTitleMatch('사라예보 사건', '사라예보 암살 사건')).toBeGreaterThan(60)
    expect(scoreEventTitleMatch('베르사유 조약', '베르사유 강화조약 체결')).toBeGreaterThan(60)
    expect(scoreEventTitleMatch('30년 전쟁', '30년 전쟁')).toBe(100)
    expect(scoreEventTitleMatch('러시아의 총동원령', '러시아 총동원령 (1914)')).toBeGreaterThan(60)
    expect(
      scoreEventTitleMatch('국제 연맹 창설', '국제연맹(League of Nations) 공식 출범'),
    ).toBeGreaterThan(60)
  })

  it('짧은 이름이 긴 제목 한구석에 들어 있으면, 길이가 비슷한 제목보다 낮게 본다', () => {
    const close = scoreEventTitleMatch('베르사유 조약', '베르사유 강화조약 체결')
    const buried = scoreEventTitleMatch(
      '베르사유 조약',
      '독일 샤이데만 내각 총사퇴(베르사유 조약 수용 거부)',
    )
    expect(close).toBeGreaterThan(buried)
  })

  it('핵심 낱말이 하나라도 없으면 잇지 않는다', () => {
    expect(scoreEventTitleMatch('사라예보 사건', '베르사유 강화조약 체결')).toBe(0)
    expect(scoreEventTitleMatch('사건', '사라예보 암살 사건')).toBe(0)
  })
})

describe('AiEventFormAssistService.matchEventStep4Entities — 핵심 인물 매칭', () => {
  function personRow(overrides: Record<string, unknown>) {
    return {
      id: 'person-x',
      name: '',
      middleName: null,
      surname: null,
      originalName: null,
      nameDisplayOrder: 'western',
      birthEra: 'AD',
      birthDate: null,
      deathEra: 'AD',
      deathDate: null,
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      countryId: null,
      historicalCountryId: 'bohemia',
      nicknames: [],
      GovernmentTenures: [],
      ...overrides,
    }
  }

  async function match(persons: unknown[], rawPersons: unknown[]) {
    const prisma = {
      person: { findMany: jest.fn().mockResolvedValue(persons) },
      treaty: { findMany: jest.fn().mockResolvedValue([]) },
      organization: { findMany: jest.fn().mockResolvedValue([]) },
      politicalParty: { findMany: jest.fn().mockResolvedValue([]) },
      event: { findMany: jest.fn().mockResolvedValue([]) },
    }
    const service = new AiEventFormAssistService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    )
    const internals = service as unknown as {
      matchEventStep4Entities: (params: unknown) => Promise<{
        persons: Array<{ personId: string }>
        unmatchedPersons: Array<{
          name: string
          possibleMatches?: Array<{ personId: string; lifeLabel: string | null }>
        }>
      }>
    }
    return internals.matchEventStep4Entities({
      title: '스피티흐네프 1세의 레겐스부르크 제국회의 출석',
      description: '',
      kind: 'SINGLE',
      eventType: null,
      signedEventYear: 895,
      rawPersons,
      rawTreatyName: null,
      rawOrganizations: [],
      parentEventHint: null,
      relatedEventHints: [],
    })
  }

  it('성이 왕조 이름인 기존 인물은 새로 만들라 하지 않고 "이미 등록된 인물일 수 있음"으로 붙인다', async () => {
    const result = await match(
      [
        personRow({
          id: 'premyslid-spytihnev',
          surname: '프르셰미슬',
          name: '스피티흐네',
          birthDate: new Date(Date.UTC(875, 5, 1)),
          deathDate: new Date(Date.UTC(915, 5, 1)),
        }),
      ],
      [{ name: '스피티흐네프 1세', originalName: 'Spytihněv I', role: '국가원수' }],
    )
    expect(result.persons).toEqual([])
    expect(result.unmatchedPersons).toHaveLength(1)
    expect(result.unmatchedPersons[0].possibleMatches).toEqual([
      expect.objectContaining({ personId: 'premyslid-spytihnev', lifeLabel: '875–915' }),
    ])
  })

  it('원어 이름이 같으면 표기가 달라도 바로 잇는다', async () => {
    const result = await match(
      [
        personRow({
          id: 'spytihnev-1',
          name: '스피티흐네프 1세',
          originalName: 'Spytihněv I.',
          birthDate: new Date(Date.UTC(875, 5, 1)),
          deathDate: new Date(Date.UTC(915, 5, 1)),
        }),
      ],
      [{ name: '스피티흐네 1세', originalName: 'Spytihněv I', role: '국가원수' }],
    )
    expect(result.persons.map((person) => person.personId)).toEqual(['spytihnev-1'])
    expect(result.unmatchedPersons).toEqual([])
  })
})

describe('AiEventFormAssistService — 못 찾은 참여국·조직', () => {
  function createService(prismaOverrides: Record<string, unknown> = {}) {
    const prisma = {
      person: { findMany: jest.fn().mockResolvedValue([]) },
      treaty: { findMany: jest.fn().mockResolvedValue([]) },
      organization: { findMany: jest.fn().mockResolvedValue([]) },
      politicalParty: { findMany: jest.fn().mockResolvedValue([]) },
      event: { findMany: jest.fn().mockResolvedValue([]) },
      country: { findMany: jest.fn().mockResolvedValue([]) },
      historicalCountry: { findMany: jest.fn().mockResolvedValue([]) },
      ...prismaOverrides,
    }
    return new AiEventFormAssistService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    ) as unknown as {
      matchParticipantCountries: (
        raw: unknown[],
        year: number | null,
      ) => Promise<
        Array<{
          name: string
          matchedHistoricalCountryId: string | null
          possibleMatches?: Array<{ id: string; periodLabel: string | null }>
        }>
      >
      matchEventStep4Entities: (params: unknown) => Promise<{
        organizations: Array<{ id: string }>
        unmatchedOrganizations: Array<{
          name: string
          kindHint?: string
          side?: string | null
          possibleMatches: Array<{ id: string }>
        }>
        election: { id: string; name: string } | null
        treaty: Record<string, unknown>
        unmatchedRelatedEvents: Array<Record<string, unknown>>
      }>
    }
  }

  it('DB에 없는 참여국은 버리지 않고, 표기만 비슷한 나라를 후보로 붙인다(사건 연도에 존속한 나라 먼저)', async () => {
    const service = createService({
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'nitra-late',
            name: '니트라 후국',
            enName: null,
            startEra: 'AD',
            startYear: 1050,
            endEra: 'AD',
            endYear: 1110,
          },
          {
            id: 'nitra',
            name: '니트라 후국',
            enName: 'Principality of Nitra',
            startEra: 'AD',
            startYear: 800,
            endEra: 'AD',
            endYear: 833,
          },
        ]),
      },
    })
    const result = await service.matchParticipantCountries(
      [{ name: '니트라 공국', role: 'TARGET' }],
      830,
    )
    expect(result).toHaveLength(1)
    // 꼬리 말만 다른 나라는 자동으로 잇지 않고 후보로 — 사건 연도(830)에 존속한 쪽이 먼저
    expect(result[0].matchedHistoricalCountryId).toBeNull()
    expect(result[0].possibleMatches?.map((match) => match.id)).toEqual([
      'nitra',
      'nitra-late',
    ])
  })

  it('정확·포함 일치가 없을 때만 후보로 돌린다', async () => {
    const service = createService({
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'great-moravia',
            name: '대모라비아',
            enName: 'Great Moravia',
            startEra: 'AD',
            startYear: 833,
            endEra: 'AD',
            endYear: 906,
          },
        ]),
      },
    })
    const result = await service.matchParticipantCountries(
      [{ name: '대모라비야 공국', role: 'TARGET' }],
      870,
    )
    expect(result[0].matchedHistoricalCountryId).toBeNull()
    expect(result[0].possibleMatches).toEqual([
      expect.objectContaining({ id: 'great-moravia', periodLabel: '833–906' }),
    ])
  })

  it('한글 표기가 달라도 AI 영문명이 DB 영문명과 같으면 바로 잇는다', async () => {
    const service = createService({
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'byzantium',
            name: '비잔티움 제국(동로마 제국)',
            enName: 'Byzantine Empire',
            startEra: 'AD',
            startYear: 330,
            endEra: 'AD',
            endYear: 1453,
          },
        ]),
      },
    })
    const result = await service.matchParticipantCountries(
      [{ name: '비잔틴 제국', enName: 'Byzantine Empire', role: 'ADVERSARY' }],
      1071,
    )
    expect(result[0].matchedHistoricalCountryId).toBe('byzantium')
  })

  it('영문명이 조금 다르거나 음역만 다르면 후보로 붙인다', async () => {
    const service = createService({
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'byzantium',
            name: '비잔티움 제국(동로마 제국)',
            enName: 'Byzantine Empire',
            startEra: 'AD',
            startYear: 330,
            endEra: 'AD',
            endYear: 1453,
          },
        ]),
      },
    })
    const byEnglish = await service.matchParticipantCountries(
      [{ name: '로마이오이', enName: 'Byzantium', role: 'ADVERSARY' }],
      1071,
    )
    expect(byEnglish[0].matchedHistoricalCountryId).toBeNull()
    expect(byEnglish[0].possibleMatches?.map((match) => match.id)).toEqual(['byzantium'])

    // '비잔틴 제국'은 동의어 표로 바로 잇히므로, 표에 없는 음역으로 본다
    const byPrefix = await service.matchParticipantCountries(
      [{ name: '비잔티온', role: 'ADVERSARY' }],
      1071,
    )
    expect(byPrefix[0].matchedHistoricalCountryId).toBeNull()
    expect(byPrefix[0].possibleMatches?.map((match) => match.id)).toEqual(['byzantium'])
  })

  it('DB에 없는 조직은 unmatchedOrganizations로 돌리고, 비슷한 조직을 후보로 붙인다', async () => {
    const service = createService({
      organization: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'hansa', name: '한자 동맹', shortName: null, localName: null },
        ]),
      },
    })
    const result = await service.matchEventStep4Entities({
      title: '슈트랄준트 조약',
      description: '',
      kind: 'SINGLE',
      eventType: null,
      signedEventYear: 1370,
      rawPersons: [],
      rawTreatyName: null,
      rawOrganizations: [
        { name: '한사 동맹', role: 'PRINCIPAL', side: 'A' },
        { name: '칼마르 연합', role: 'PARTICIPANT' },
      ],
      parentEventHint: null,
      relatedEventHints: [],
    })
    expect(result.organizations).toEqual([])
    expect(result.unmatchedOrganizations.map((org) => org.name)).toEqual([
      '한사 동맹',
      '칼마르 연합',
    ])
    expect(result.unmatchedOrganizations[0].possibleMatches).toEqual([
      expect.objectContaining({ id: 'hansa' }),
    ])
    expect(result.unmatchedOrganizations[1].possibleMatches).toEqual([])
  })

  it('미등록 조직의 기업·정당 성격(kindHint)을 추론하고, 미등록 연관 사건 후보(possibleMatches)와 선거·조약 요지를 매칭한다', async () => {
    const service = createService({
      organization: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      election: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'elec-1932',
            name: '1932년 7월 독일 국가의회 선거',
            shortName: '1932년 7월 총선',
            pollDate: new Date('1932-07-31T00:00:00.000Z'),
            countryId: null,
            historicalCountryId: 'weimar',
          },
        ]),
      },
      event: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'evt-bruning',
            title: '브뤼닝 내각 붕괴',
            subtitle: null,
            kind: 'SINGLE',
            startEra: 'AD',
            startYear: 1932,
            endEra: null,
            endYear: null,
            startDate: new Date('1932-05-30T00:00:00.000Z'),
            endDate: null,
          },
        ]),
      },
    })
    const result = await service.matchEventStep4Entities({
      title: '1932년 7월 독일 총선',
      description: '',
      kind: 'SINGLE',
      eventType: 'ELECTION',
      signedEventYear: 1932,
      matchedCountryIds: [],
      matchedHistoricalCountryIds: ['weimar'],
      rawPersons: [],
      rawTreatyName: '로잔 배상 협정',
      rawTreatySummary: '제1차 세계대전 독일 배상금을 사실상 종결한 협정.',
      rawElectionHint: '1932년 7월 독일 국가의회 선거',
      rawOrganizations: [
        { name: '영국 동인도회사', role: 'PRINCIPAL', side: 'C' },
        { name: '독일 사회민주당', role: 'PARTICIPANT', side: 'B' },
      ],
      parentEventHint: null,
      relatedEventHints: [
        {
          title: '히틀러 내각 출범',
          relationRole: 'EFFECT',
          description: '총선 약진 이후 정권 장악으로 이어짐',
        },
      ],
    })

    expect(result.election).toEqual({
      id: 'elec-1932',
      name: '1932년 7월 독일 국가의회 선거',
    })
    expect(result.treaty).toEqual({
      mode: 'create',
      name: '로잔 배상 협정',
      summary: '제1차 세계대전 독일 배상금을 사실상 종결한 협정.',
    })
    expect(result.unmatchedOrganizations).toEqual([
      expect.objectContaining({
        name: '영국 동인도회사',
        kindHint: 'COMPANY',
        side: 'C',
      }),
      expect.objectContaining({
        name: '독일 사회민주당',
        kindHint: 'POLITICAL_PARTY',
        side: 'B',
      }),
    ])
    expect(result.unmatchedRelatedEvents).toEqual([
      expect.objectContaining({
        title: '히틀러 내각 출범',
        relationType: 'LED_TO',
        direction: 'outgoing',
        description: '총선 약진 이후 정권 장악으로 이어짐',
      }),
    ])
  })
})

describe('AiEventFormAssistService — 즉위·권력 승계 사건의 인물 배역(사망·취임·퇴위) 보정', () => {
  function buildPerson(overrides: Record<string, unknown>) {
    return {
      id: 'person-default',
      name: '',
      middleName: null,
      surname: null,
      originalName: null,
      nameDisplayOrder: 'western',
      birthEra: 'AD',
      birthDate: null,
      deathEra: 'AD',
      deathDate: null,
      deathDatePrecision: 'day',
      deathType: null,
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      countryId: null,
      historicalCountryId: 'francia',
      nicknames: [],
      GovernmentTenures: [],
      ...overrides,
    }
  }

  function createMatchService(persons: unknown[]) {
    const prisma = {
      person: { findMany: jest.fn().mockResolvedValue(persons) },
      treaty: { findMany: jest.fn().mockResolvedValue([]) },
      organization: { findMany: jest.fn().mockResolvedValue([]) },
      politicalParty: { findMany: jest.fn().mockResolvedValue([]) },
      event: { findMany: jest.fn().mockResolvedValue([]) },
    }
    return new AiEventFormAssistService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    ) as unknown as {
      matchEventStep4Entities: (params: Record<string, unknown>) => Promise<{
        persons: Array<{
          personId: string
          name: string
          role: string | null
          isPowerHolder: boolean
        }>
        unmatchedPersons: Array<{
          name: string
          role: string | null
          isPowerHolder: boolean
        }>
      }>
    }
  }

  it('카롤루스 1세 즉위처럼 선왕(피핀 3세)이 이미 사망해 승계가 일어난 사건에서 AI가 국가원수로 잘못 적어도 사망으로 교정한다', async () => {
    const pepinDeath = new Date(0)
    pepinDeath.setUTCFullYear(768, 8, 24) // 768-09-24
    const charlemagneDeath = new Date(0)
    charlemagneDeath.setUTCFullYear(814, 0, 28) // 814-01-28

    const service = createMatchService([
      buildPerson({
        id: 'charlemagne',
        name: '카롤루스 1세',
        originalName: 'Carolus Magnus',
        deathDate: charlemagneDeath,
      }),
      buildPerson({
        id: 'pepin-3',
        name: '피핀 3세',
        originalName: 'Pepin the Short',
        deathDate: pepinDeath,
        deathType: 'ILLNESS',
      }),
    ])

    const result = await service.matchEventStep4Entities({
      title: '카롤루스 1세 즉위',
      description:
        '768년 9월 24일 프랑크 국왕 피핀 3세가 사망하자 아들 카롤루스 1세가 노용에서 국왕으로 즉위하였다.',
      kind: 'SINGLE',
      eventType: 'POWER_CHANGE',
      signedEventYear: 768,
      startPoint: { signedYear: 768, month: 10, day: 9 },
      endPoint: null,
      rawPersons: [
        {
          name: '카롤루스 1세',
          originalName: 'Carolus Magnus',
          role: '국가원수',
          isPowerHolder: true,
        },
        {
          name: '피핀 3세',
          originalName: 'Pepin the Short',
          role: '국가원수',
          isPowerHolder: false,
        },
      ],
      rawTreatyName: null,
      rawOrganizations: [],
      parentEventHint: null,
      relatedEventHints: [],
    })

    expect(result.persons).toEqual([
      expect.objectContaining({
        personId: 'charlemagne',
        role: '취임·즉위',
        isPowerHolder: true,
      }),
      expect.objectContaining({
        personId: 'pepin-3',
        role: '사망',
        isPowerHolder: false,
      }),
    ])
  })

  it('DB 미등록 인물이어도 즉위 사건 본문에 선왕의 사망이 명시되어 있으면 국가원수를 사망으로 교정하되 다른 주어는 건드리지 않는다', async () => {
    const service = createMatchService([])

    const result = await service.matchEventStep4Entities({
      title: '카롤루스 1세 즉위',
      description:
        '교황 스테파누스 3세는 피핀 3세의 사망 이후 즉위한 프랑크 국왕들과 외교 관계를 조율하였다.',
      kind: 'SINGLE',
      eventType: 'POWER_CHANGE',
      signedEventYear: 768,
      startPoint: { signedYear: 768, month: 10, day: 9 },
      endPoint: null,
      rawPersons: [
        {
          name: '피핀 3세',
          role: '국가원수',
          isPowerHolder: false,
        },
        {
          name: '스테파누스 3세',
          role: '국가원수',
          isPowerHolder: false,
        },
      ],
      rawTreatyName: null,
      rawOrganizations: [],
      parentEventHint: null,
      relatedEventHints: [],
    })

    expect(result.unmatchedPersons).toEqual([
      expect.objectContaining({ name: '피핀 3세', role: '사망' }),
      expect.objectContaining({ name: '스테파누스 3세', role: '국가원수' }),
    ])
  })

  it('양위·퇴위로 물러난 전임 군주(사망 연도는 훨씬 뒤)는 즉위 사건에서 퇴위·실각으로 교정한다', async () => {
    const edwardDeath = new Date(Date.UTC(1972, 4, 28))
    const service = createMatchService([
      buildPerson({
        id: 'edward-8',
        name: '에드워드 8세',
        originalName: 'Edward VIII',
        deathDate: edwardDeath,
        GovernmentTenures: [
          {
            regnalName: '에드워드 8세',
            endEra: 'AD',
            endYear: 1936,
            endReason: 'ABDICATION',
          },
        ],
      }),
    ])

    const result = await service.matchEventStep4Entities({
      title: '조지 6세 즉위',
      description:
        '에드워드 8세가 양위 문서에 서명함에 따라 동생 조지 6세가 영국 국왕으로 즉위하였다.',
      kind: 'SINGLE',
      eventType: 'POWER_CHANGE',
      signedEventYear: 1936,
      startPoint: { signedYear: 1936, month: 12, day: 11 },
      endPoint: null,
      rawPersons: [
        {
          name: '에드워드 8세',
          originalName: 'Edward VIII',
          role: '국가원수',
          isPowerHolder: false,
        },
      ],
      rawTreatyName: null,
      rawOrganizations: [],
      parentEventHint: null,
      relatedEventHints: [],
    })

    expect(result.persons).toEqual([
      expect.objectContaining({
        personId: 'edward-8',
        role: '퇴위·실각',
      }),
    ])
  })

  it('단답 배역 대신 구체적 배역 구절(role)과 사건 내 주요 행적(note)을 보존하고, 선왕의 단순 군주 직함도 사망 구절로 보정한다', async () => {
    const pepinDeath = new Date(0)
    pepinDeath.setUTCFullYear(768, 8, 24)
    const service = createMatchService([
      buildPerson({
        id: 'pepin-3',
        name: '피핀 3세',
        originalName: 'Pepin the Short',
        deathDate: pepinDeath,
        deathType: 'ILLNESS',
      }),
    ])

    const result = await service.matchEventStep4Entities({
      title: '카롤루스 1세 즉위',
      description:
        '768년 9월 24일 피핀 3세가 병사함에 따라 프랑크 왕국이 분할되어 카롤루스 1세가 노용에서 즉위하였다.',
      kind: 'SINGLE',
      eventType: 'POWER_CHANGE',
      signedEventYear: 768,
      startPoint: { signedYear: 768, month: 10, day: 9 },
      endPoint: null,
      rawPersons: [
        {
          name: '피핀 3세',
          originalName: 'Pepin the Short',
          role: '프랑크 국왕',
          note: '생드니에서 병사하기 직전 프랑크 왕국을 두 아들에게 분할 상속하도록 유언하였다.',
          isPowerHolder: false,
        } as never,
        {
          name: '카를로만 1세',
          originalName: 'Carloman I',
          role: '프랑크 공동 국왕 즉위 · 수아송 대관',
          note: '형 카롤루스 1세와 같은 날 수아송에서 대관식을 치르고 남부 영지를 분할 통치하였다.',
          isPowerHolder: true,
        } as never,
      ],
      rawTreatyName: null,
      rawOrganizations: [],
      parentEventHint: null,
      relatedEventHints: [],
    })

    expect(result.persons).toEqual([
      expect.objectContaining({
        personId: 'pepin-3',
        role: '프랑크 국왕 · 사망',
        note: '생드니에서 병사하기 직전 프랑크 왕국을 두 아들에게 분할 상속하도록 유언하였다.',
      }),
    ])
    expect(result.unmatchedPersons).toEqual([
      expect.objectContaining({
        name: '카를로만 1세',
        role: '프랑크 공동 국왕 즉위 · 수아송 대관',
        note: '형 카롤루스 1세와 같은 날 수아송에서 대관식을 치르고 남부 영지를 분할 통치하였다.',
      }),
    ])
  })
})

describe('AiEventFormAssistService — 정규 군부대(루프트바페·흑해 함대)와 조직(Organization) 분리', () => {
  it('AI가 organizations에 잘못 넣은 루프트바페·소련 흑해 함대를 unmatchedOrganizations에서 빼고 군부대 도메인으로 구출·매칭한다', async () => {
    const prisma = {
      person: { findMany: jest.fn().mockResolvedValue([]) },
      treaty: { findMany: jest.fn().mockResolvedValue([]) },
      organization: { findMany: jest.fn().mockResolvedValue([]) },
      politicalParty: { findMany: jest.fn().mockResolvedValue([]) },
      event: { findMany: jest.fn().mockResolvedValue([]) },
      election: { findMany: jest.fn().mockResolvedValue([]) },
      country: { findMany: jest.fn().mockResolvedValue([]) },
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'hc-nazi',
            name: '나치 독일',
            enName: 'Nazi Germany',
            startEra: 'AD',
            startYear: 1933,
            endEra: 'AD',
            endYear: 1945,
          },
          {
            id: 'hc-ussr',
            name: '소비에트 연방',
            enName: 'Soviet Union',
            startEra: 'AD',
            startYear: 1922,
            endEra: 'AD',
            endYear: 1991,
          },
        ]),
      },
      militaryUnit: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'unit-black-sea-fleet',
            name: '흑해 함대',
            nameLocal: 'Черноморский флот',
            nameEn: 'Black Sea Fleet',
            abbreviation: null,
            nickname: null,
            unitType: 'FLEET',
            branch: 'NAVY',
            countryId: null,
            historicalCountryId: 'hc-ussr',
            country: null,
            historicalCountry: { name: '소비에트 연방' },
          },
        ]),
      },
    }
    const service = new AiEventFormAssistService(
      prisma as never,
      { isConfigured: () => false } as never,
      {} as never,
      {} as never,
    ) as unknown as {
      matchEventStep4Entities: (
        params: Record<string, unknown>,
      ) => Promise<{
        unmatchedOrganizations: Array<{ name: string }>
        militaryUnits: Array<{
          militaryUnitId: string
          name: string
          side: string | null
        }>
        unmatchedMilitaryUnits: Array<{
          name: string
          unitType: string | null
          branch: string | null
          matchedHistoricalCountryId: string | null
          side: string | null
        }>
      }>
    }

    const result = await service.matchEventStep4Entities({
      title: '세바스토폴 포위전',
      description: '1941~1942년 크림반도 세바스토폴 요새를 둘러싼 공방전.',
      kind: 'SINGLE',
      eventType: 'BATTLE',
      signedEventYear: 1941,
      participants: [
        {
          name: '나치 독일',
          role: 'INITIATOR',
          roleDescription: '포위 공격',
          side: 'A',
          matchedCountryId: null,
          matchedHistoricalCountryId: 'hc-nazi',
        },
        {
          name: '소비에트 연방',
          role: 'TARGET',
          roleDescription: '요새 수비',
          side: 'B',
          matchedCountryId: null,
          matchedHistoricalCountryId: 'hc-ussr',
        },
      ],
      rawPersons: [],
      rawTreatyName: null,
      rawOrganizations: [
        { name: '루프트바페', role: 'PARTICIPANT', side: 'A' },
        { name: '소련 흑해 함대', role: 'PARTICIPANT', side: 'B' },
        { name: '국제적십자위원회', role: 'OTHER', side: null },
      ],
      rawMilitaryUnits: [],
      parentEventHint: null,
      relatedEventHints: [],
    })

    // 진짜 국제기구만 unmatchedOrganizations에 남고, 루프트바페와 소련 흑해 함대는 절대 조직 후보에 섞이지 않는다
    expect(result.unmatchedOrganizations.map((org) => org.name)).toEqual([
      '국제적십자위원회',
    ])
    expect(result.militaryUnits).toEqual([
      expect.objectContaining({
        militaryUnitId: 'unit-black-sea-fleet',
        name: '흑해 함대',
        side: 'B',
      }),
    ])
    expect(result.unmatchedMilitaryUnits).toEqual([
      expect.objectContaining({
        name: '루프트바페',
        unitType: 'SERVICE_HQ',
        branch: 'AIR_FORCE',
        matchedHistoricalCountryId: 'hc-nazi',
        side: 'A',
      }),
    ])
  })
})

describe('normalizeMilitaryEventType — 군사 공습·기습 vs 암살·학살 교정', () => {
  it('군사 분야의 공습·기뢰 투하·폭격 사건이 ATTACK으로 잘못 분류되면 BATTLE로 교정한다', () => {
    expect(
      normalizeMilitaryEventType({
        eventType: 'ATTACK',
        domain: 'MILITARY',
        title: '세바스토폴 항구 기뢰 투하 및 공습',
        contextText: '독일 공군 제4항공함대가 흑해 함대 모항인 세바스토폴 항구에 자기기뢰를 투하하고 폭격한 작전.',
      }),
    ).toBe('BATTLE')

    expect(
      normalizeMilitaryEventType({
        eventType: 'ATTACK',
        domain: 'MILITARY',
        title: '진주만 기습',
        contextText: '일본 해군 항공대의 기습 공습 작전.',
      }),
    ).toBe('BATTLE')
  })

  it('실제 암살·학살·테러 사건은 ATTACK을 그대로 유지한다', () => {
    expect(
      normalizeMilitaryEventType({
        eventType: 'ATTACK',
        domain: 'MILITARY',
        title: '사라예보 암살 사건',
        contextText: '오스트리아 황태자 부부 암살.',
      }),
    ).toBe('ATTACK')

    expect(
      normalizeMilitaryEventType({
        eventType: 'ATTACK',
        domain: 'MILITARY',
        title: '난징 대학살',
        contextText: '일본군이 난징 점령 후 자행한 민간인 및 포로 학살.',
      }),
    ).toBe('ATTACK')
  })
})



