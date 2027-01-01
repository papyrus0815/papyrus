import { NotFoundException } from '@nestjs/common'

import { AiEventCollectionPlanService } from './ai-event-collection-plan.service'

describe('AiEventCollectionPlanService', () => {
  const createMocks = () => {
    const prisma = {
      event: {
        findFirst: jest.fn(),
      },
    }
    const geminiClient = {
      isConfigured: jest.fn().mockReturnValue(true),
      generateTextOrJson: jest.fn(),
    }
    const securityAudit = {
      preparePiiSession: jest.fn().mockImplementation(async (text: string) => ({
        maskedText: text,
        restoreMap: new Map<string, string>(),
        redactedCount: 0,
        categories: [],
      })),
      recordAudit: jest.fn().mockResolvedValue(undefined),
    }

    const service = new AiEventCollectionPlanService(
      prisma as never,
      geminiClient as never,
      securityAudit as never,
    )

    return { service, prisma, geminiClient, securityAudit }
  }

  it('이미 등록된 하위 사건과 중복되는 항목은 제외하고 기존 국면 기간에 맞는 matchedPhaseId를 계산한다', async () => {
    const { service, prisma, geminiClient, securityAudit } = createMocks()

    prisma.event.findFirst.mockResolvedValue({
      id: 'ev-polish-teutonic',
      title: '폴란드-튜턴 전쟁 (1519~1521)',
      subtitle: '기수 전쟁',
      domain: 'MILITARY',
      type: 'WAR',
      description: '<p>폴란드 왕국과 튜턴 기사단의 마지막 전쟁.</p>',
      background: null,
      aftermath: null,
      startEra: 'AD',
      startYear: 1519,
      startMonth: 12,
      startDay: null,
      endEra: 'AD',
      endYear: 1521,
      endMonth: 4,
      endDay: 5,
      countryRelations: [
        {
          country: null,
          historicalCountry: { name: '폴란드 왕국' },
        },
        {
          country: null,
          historicalCountry: { name: '튜턴 기사단국' },
        },
      ],
      sides: [],
      phases: [
        {
          id: 'phase-1',
          title: '개전과 초기 공세',
          order: 0,
          startEra: 'AD',
          startYear: 1519,
          startMonth: 12,
          startDay: null,
          endEra: 'AD',
          endYear: 1520,
          endMonth: 10,
          endDay: null,
        },
        {
          id: 'phase-2',
          title: '올슈틴 방어전과 휴전',
          order: 1,
          startEra: 'AD',
          startYear: 1520,
          startMonth: 11,
          startDay: null,
          endEra: 'AD',
          endYear: 1521,
          endMonth: 4,
          endDay: 5,
        },
      ],
      childEvents: [
        {
          id: 'child-1',
          title: '브라니에보 점령',
          startEra: 'AD',
          startYear: 1520,
          startMonth: 1,
          startDay: 1,
          endEra: null,
          endYear: null,
          endMonth: null,
          endDay: null,
        },
      ],
    })

    geminiClient.generateTextOrJson.mockResolvedValue({
      text: JSON.stringify({
        phases: [
          {
            title: '개전과 폴란드 공세',
            startEra: 'AD',
            startYear: 1519,
            startMonth: 12,
            startDay: null,
            endEra: 'AD',
            endYear: 1520,
            endMonth: 10,
            endDay: null,
            description: '폴란드군이 바르미아와 삼비아로 진격한 초기 국면이다.',
          },
        ],
        childEvents: [
          {
            title: '브라니에보 점령 (1520)',
            eventType: 'SIEGE',
            startEra: 'AD',
            startYear: 1520,
            startMonth: 1,
            startDay: 1,
            endEra: 'AD',
            endYear: null,
            endMonth: null,
            endDay: null,
            summary: '이미 등록된 사건이므로 중복 제외되어야 한다.',
            suggestedPhaseIndex: 0,
          },
          {
            title: '올슈틴 성 방어전',
            eventType: 'SIEGE',
            startEra: 'AD',
            startYear: 1521,
            startMonth: 1,
            startDay: 26,
            endEra: 'AD',
            endYear: 1521,
            endMonth: 1,
            endDay: 26,
            summary: '코페르니쿠스가 올슈틴 성의 방비를 지휘해 기사단의 공격을 막아냈다.',
            suggestedPhaseIndex: 1,
          },
          {
            title: '토룬 휴전 협정',
            eventType: 'ARMISTICE',
            startEra: 'AD',
            startYear: 1521,
            startMonth: 4,
            startDay: 5,
            endEra: 'AD',
            endYear: null,
            endMonth: null,
            endDay: null,
            summary: '합스부르크 중재로 4년간의 휴전에 합의했다.',
            suggestedPhaseIndex: 1,
          },
        ],
      }),
      modelName: 'gemini-2.5-flash',
      requestedModel: 'gemini-2.5-flash',
      fallbackNotice: null,
      groundingSources: [],
    })

    const result = await service.assistEventCollectionPlan(
      { eventId: 'ev-polish-teutonic', mode: 'both' },
      'acc-1',
    )

    expect(result.suggestedPhases).toHaveLength(1)
    expect(result.suggestedPhases[0]).toMatchObject({
      title: '개전과 폴란드 공세',
      startYear: 1519,
      startMonth: 12,
    })

    expect(result.suggestedChildEvents).toHaveLength(2)
    expect(result.suggestedChildEvents.map((row) => row.title)).toEqual([
      '올슈틴 성 방어전',
      '토룬 휴전 협정',
    ])
    expect(result.suggestedChildEvents[0]).toMatchObject({
      eventType: 'BATTLE',
      matchedPhaseId: 'phase-2',
    })
    expect(result.suggestedChildEvents[1]).toMatchObject({
      eventType: 'TREATY',
      matchedPhaseId: 'phase-2',
    })
    expect(securityAudit.recordAudit).toHaveBeenCalledTimes(1)
  })

  it('하위 사건 개요는 사건 등록 AI와 같은 길이를 지시하고 그 길이를 자르지 않는다', async () => {
    const { service, prisma, geminiClient } = createMocks()
    prisma.event.findFirst.mockResolvedValue({
      id: 'ev-1',
      title: '크림 전쟁',
      domain: 'MILITARY',
      countryRelations: [],
      sides: [],
      phases: [],
      childEvents: [],
    })
    const summary = '연합군이 요새를 포위해 포격을 이어 갔다. '.repeat(19).trim()
    geminiClient.generateTextOrJson.mockResolvedValue({
      text: JSON.stringify({
        phases: [],
        childEvents: [
          { title: '세바스토폴 공방전', eventType: 'ATTACK', startEra: 'AD', startYear: 1854, summary },
        ],
      }),
      modelName: 'gemini-test',
      requestedModel: 'gemini-test',
      fallbackNotice: null,
      groundingSources: [],
    })

    const result = await service.assistEventCollectionPlan(
      { eventId: 'ev-1', mode: 'children' },
      'acc-1',
    )

    expect(summary.length).toBeGreaterThan(400)
    expect(result.suggestedChildEvents[0].summary).toBe(summary)
    // 요새 공략이 '습격·테러'로 들어가지 않는다
    expect(result.suggestedChildEvents[0].eventType).toBe('BATTLE')
    expect(
      geminiClient.generateTextOrJson.mock.calls[0][0].systemInstruction,
    ).toContain('250~450자')
  })

  it('더 찾기에서는 이미 보여 준 제안을 빼고, 참고한 웹 자료를 함께 돌려준다', async () => {
    const { service, prisma, geminiClient } = createMocks()
    prisma.event.findFirst.mockResolvedValue({
      id: 'ev-1',
      title: '크림 전쟁',
      domain: 'MILITARY',
      countryRelations: [],
      sides: [],
      phases: [],
      childEvents: [],
    })
    geminiClient.generateTextOrJson.mockResolvedValue({
      text: JSON.stringify({
        phases: [],
        childEvents: [
          { title: '카르스 포위전', startEra: 'AD', startYear: 1855 },
          { title: '체르나야 전투', startEra: 'AD', startYear: 1855 },
          { title: '실리스트리아 포위전', startEra: 'AD', startYear: 1854 },
        ],
      }),
      modelName: 'gemini-test',
      requestedModel: 'gemini-test',
      fallbackNotice: null,
      groundingSources: [{ title: 'wikipedia.org', uri: 'https://example.com/a' }],
    })

    const result = await service.assistEventCollectionPlan(
      { eventId: 'ev-1', mode: 'children', excludeTitles: ['카르스 포위전'] },
      'acc-1',
    )

    expect(result.suggestedChildEvents.map((child) => child.title)).toEqual([
      '실리스트리아 포위전',
      '체르나야 전투',
    ])
    expect(result.sources).toEqual([
      { title: 'wikipedia.org', uri: 'https://example.com/a' },
    ])
    expect(
      geminiClient.generateTextOrJson.mock.calls[0][0].userPrompt,
    ).toContain('카르스 포위전')
  })

  it('요즘까지 이어지는 사건은 최근 일을 인터넷에서 먼저 찾아 함께 넘긴다', async () => {
    const { service, prisma, geminiClient } = createMocks()
    const thisYear = new Date().getFullYear()
    prisma.event.findFirst.mockResolvedValue({
      id: 'ev-war',
      title: '미국-이란 전쟁',
      domain: 'MILITARY',
      type: 'WAR',
      startEra: 'AD',
      startYear: 1979,
      endYear: null,
      countryRelations: [],
      sides: [],
      phases: [],
      childEvents: [{ id: 'child', title: '공습', startEra: 'AD', startYear: thisYear - 2 }],
    })
    geminiClient.generateTextOrJson.mockImplementation(async (request) =>
      request.responseJsonSchema
        ? {
            text: JSON.stringify({ phases: [], childEvents: [] }),
            modelName: 'gemini',
            fallbackNotice: null,
            groundingSources: [],
          }
        : {
            text: '확인: 예\n최근에 벌어진 일',
            // 검색하고도 출처를 빠뜨린 답도 검색한 것으로 본다
            searchedWeb: true,
            groundingSources: request.systemInstruction.includes(`${thisYear}년 안에서`)
              ? [{ title: 'news', uri: 'https://news.example' }]
              : [],
          },
    )

    const result = await service.assistEventCollectionPlan(
      { eventId: 'ev-war', mode: 'children' },
      'acc-1',
    )
    const calls = geminiClient.generateTextOrJson.mock.calls
    // 해마다 나눠 찾고, 마지막에 정리한다
    expect(calls.length).toBeGreaterThan(2)
    expect(calls.at(-1)?.[0].userPrompt).toContain('최근에 벌어진 일')
    expect(calls.at(-1)?.[0].useGoogleSearch).toBe(false)
    expect(result.sources).toHaveLength(1)
    expect(result.fallbackNotice).toBeNull()
  })

  it('존재하지 않는 사건 ID 요청 시 NotFoundException을 던진다', async () => {
    const { service, prisma } = createMocks()
    prisma.event.findFirst.mockResolvedValue(null)

    await expect(
      service.assistEventCollectionPlan({ eventId: 'missing-id' }, 'acc-1'),
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})
