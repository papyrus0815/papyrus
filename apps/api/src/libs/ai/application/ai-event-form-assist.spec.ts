import { AiFormAssistService, scoreEventTitleMatch } from './ai-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

/**
 * 사건 등록 도우미 — 날짜는 문자열('1597-10-26')로 받는다.
 * 정수 연·월·일 칸이면 모델이 연도 칸에서 숫자를 끝없이 이어 써(19400510100000…) 응답이 잘린다.
 */
describe('AiFormAssistService.assistEventForm — 날짜', () => {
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
    const service = new AiFormAssistService(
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
    expect(internals.matchParticipantCountries).toHaveBeenCalledWith([], 1597)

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

describe('AiFormAssistService.matchEventStep4Entities — 핵심 인물 매칭', () => {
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
    const service = new AiFormAssistService(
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

describe('AiFormAssistService — 못 찾은 참여국·조직', () => {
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
    return new AiFormAssistService(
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
          possibleMatches: Array<{ id: string }>
        }>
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
})
