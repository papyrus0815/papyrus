import { AiEventNarrativeComposeService } from './ai-event-narrative-compose.service'
import { GeminiCallError } from '../infrastructure/gemini.service'
import {
  buildComposeInstruction,
  type ComposedDraft,
  dropFutureSections,
  firstYearInTitle,
  normalizeKinds,
  parseComposeResponse,
  removeRepeatedSentences,
} from '../domain/event-narrative-compose'

describe('사건 서술 한 번에 — 갈래·응답', () => {
  it('묶음 사건은 전개를 빼고, 순서는 배경→전개→여파로 맞춘다', () => {
    expect(normalizeKinds(['aftermath', 'background'], false)).toEqual(['background', 'aftermath'])
    expect(normalizeKinds(undefined, true)).toEqual(['background', 'aftermath'])
    expect(normalizeKinds(['narrative', 'bogus'], false)).toEqual(['narrative'])
  })

  it('응답을 읽을 때 빈 단락과 [C5]·[C1, C6]·[1] 같은 참고 번호 찌꺼기를 걷어 내고 전개의 요약은 받지 않는다', () => {
    const draft = parseComposeResponse(
      JSON.stringify({
        background: {
          lead: ' 도입 설명이다 [C2]. ',
          sections: [
            {
              title: '원인 [C1]',
              content:
                '거대한 유목 제국을 건설하였다 [C5]. 막대한 금은보화를 그곳에 축적하였다 [C1, C6]. 또한 동맹을 맺었다 [1, 3].',
            },
            { title: '', content: 'x' },
          ],
        },
        narrative: { lead: '쓰면 안 됨', sections: [{ title: '개전', content: '내용' }] },
      }),
      ['background', 'narrative'],
    )
    expect(draft?.background).toEqual({
      lead: '도입 설명이다.',
      sections: [
        {
          title: '원인',
          content:
            '거대한 유목 제국을 건설하였다. 막대한 금은보화를 그곳에 축적하였다. 또한 동맹을 맺었다.',
        },
      ],
    })
    expect(draft?.narrative?.lead).toBe('')
    expect(parseComposeResponse('not json', ['background'])).toBeNull()
  })

  it('최근 사건이면 장기 평가 금지, 오늘 날짜를 알려 준다', () => {
    const recent = buildComposeInstruction({ kinds: ['aftermath'], format: 'prose', todayIso: '2026-12-07', isRecent: true })
    expect(recent).toContain('오늘은 2026-12-07')
    expect(recent).toContain("'역사적 평가'")
    expect(recent).not.toContain('최소 300자')
  })

  it('역사 사건(비어 있는 갈래)은 검증된 역사 지식과 밀도 있는 다문장(280~550자) 서술을 요구하고, 이미 단락이 있는 갈래만 보충 모드로 전환한다', () => {
    const historicalFresh = buildComposeInstruction({
      kinds: ['background', 'narrative', 'aftermath'],
      format: 'prose',
      todayIso: '2026-12-07',
      isRecent: false,
      existingSectionKinds: ['background'],
    })
    expect(historicalFresh).toContain('검증된 세계사·한국사·외교사·제도사·군사사 지식')
    expect(historicalFresh).toContain('600~1,100자')
    expect(historicalFresh).toContain('background(배경): 사건 시작 **전**의 일만(사건 당일 이후의 경과·사후 여파 침범 금지). [이미 써 둔 서술]에 없는')
    expect(historicalFresh).toContain('narrative(전개): 사건 개막부터 종결까지의 기간 **안**에 일어난 일만 시간순으로')
  })
})

describe('사건 서술 한 번에 — 걸러내기', () => {
  it('소제목 시기가 올해 뒤인 단락을 뺀다', () => {
    expect(firstYearInTitle('신냉전적 공존의 고착화 (2027년 이후)')).toBe(2027)
    expect(firstYearInTitle('카르타고 멸망 (기원전 146년)')).toBe(-146)
    expect(firstYearInTitle('제목만')).toBeNull()
    const draft: ComposedDraft = {
      aftermath: {
        lead: '',
        sections: [
          { title: '무역 휴전 (2026년 10월)', content: 'a' },
          { title: '역사적 평가 (2027년 이후)', content: 'b' },
        ],
      },
    }
    expect(dropFutureSections(draft, 2026)).toBe(1)
    expect(draft.aftermath?.sections.map((section) => section.title)).toEqual(['무역 휴전 (2026년 10월)'])
  })

  it('앞 갈래·이미 써 둔 글과 거의 같은 문장은 빼고, 비게 된 단락은 지운다', () => {
    const repeated = '정상회담 직전인 2026년 9월 21일 비무장지대 내 지뢰 폭발 사건이 발생하며 한반도의 군사적 긴장이 최고조에 달했습니다.'
    const draft: ComposedDraft = {
      background: { lead: '', sections: [{ title: '한반도 긴장', content: repeated }] },
      narrative: {
        lead: '',
        sections: [
          { title: '셋째 날', content: `${repeated.replace('달했습니다', '달했다')} 양국 정상은 9월 26일 공동 성명을 발표했습니다.` },
          { title: '반복뿐', content: repeated },
        ],
      },
      aftermath: { lead: '회담은 트럼프 행정부 2기의 출범 이후 고조된 양국 간 무역 갈등을 관리하기 위한 자리였습니다.', sections: [] },
    }
    const result = removeRepeatedSentences(draft, [
      '이번 회담은 트럼프 행정부 2기의 출범 이후 고조된 양국 간 무역 갈등을 관리하기 위한 자리였습니다.',
    ])
    expect(result.removed).toBe(3)
    expect(draft.background?.sections).toHaveLength(1)
    expect(draft.narrative?.sections).toEqual([{ title: '셋째 날', content: '양국 정상은 9월 26일 공동 성명을 발표했습니다.' }])
    expect(draft.aftermath?.lead).toBe('')
  })

  it('여러 앞선 문장에 흩어진 고유명사·연도·어미가 누적되더라도 새로운 사실을 담은 후반 문장은 오탐 삭제하지 않는다', () => {
    const existingOverview =
      '768년 9월 24일 프랑크 왕국의 국왕 피핀 3세가 생드니에서 병사하였다. 이에 따라 두 아들인 카롤루스 1세와 칼로만 1세가 프랑크 왕국을 분할 상속받았다.'
    const draft: ComposedDraft = {
      background: {
        lead: '',
        sections: [
          {
            title: '분할 상속 관습 (768년)',
            content:
              '메로빙거 왕조 이래 프랑크 왕국은 국왕이 사망하면 적자들에게 영토를 나누어 물려주는 분할 상속 전통을 유지하였다.',
          },
        ],
      },
      narrative: {
        lead: '',
        sections: [
          {
            title: '노용과 수아송의 대관식 (768년 10월 9일)',
            content:
              '768년 10월 9일 카롤루스 1세는 노용에서, 칼로만 1세는 수아송에서 각각 귀족들의 추대를 받아 프랑크 왕국의 국왕으로 즉위하였다.',
          },
        ],
      },
      aftermath: {
        lead: '',
        sections: [
          {
            title: '공동 통치의 갈등과 단독 왕권 수립 (769–771년)',
            content:
              '즉위 직후 아키텐 반란 진압을 둘러싸고 카롤루스 1세와 칼로만 1세의 갈등이 깊어졌으나, 771년 칼로만 1세가 사망하면서 카롤루스 1세가 프랑크 왕국 전체를 통합하였다.',
          },
        ],
      },
    }

    const result = removeRepeatedSentences(draft, [existingOverview])
    expect(result.removed).toBe(0)
    expect(draft.narrative?.sections).toHaveLength(1)
    expect(draft.aftermath?.sections).toHaveLength(1)
  })

  it('짧은 연결문과 목록 줄의 다른 내용은 그대로 둔다', () => {
    const draft: ComposedDraft = {
      background: { lead: '', sections: [{ title: 'a', content: '전투가 끝났다.' }] },
      narrative: {
        lead: '',
        sections: [{ title: 'b', content: '전투가 끝났다.\n* 소련 참전: 8월 9일 소련이 만주로 진격했다.\n* 묵살 표기: 7월 28일 스즈키 총리가 선언을 묵살한다고 말했다.' }],
      },
    }
    expect(removeRepeatedSentences(draft, []).removed).toBe(0)
    expect(draft.narrative?.sections[0].content.split('\n')).toHaveLength(3)
  })
})

describe('AiEventNarrativeComposeService — 갈래별 병렬 추론 및 검색 근거 결합', () => {
  it('세 갈래를 병렬 개별 호출(thinkingLevel: AUTO, useGoogleSearch: true)로 생성해 분량 압축을 막고 웹 출처를 groundedRefs에 모은다', async () => {
    const prisma = {
      event: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ev-768',
          title: '카롤루스 1세 즉위',
          subtitle: null,
          originalTitle: null,
          domain: 'POLITICS',
          type: 'POWER_CHANGE',
          kind: 'SINGLE',
          startEra: 'AD',
          startYear: 768,
          startMonth: 10,
          startDay: 9,
          endEra: null,
          endYear: null,
          endMonth: null,
          endDay: null,
          location: '노용',
          locationNote: null,
          description: '피핀 3세 사후 카롤루스 1세가 즉위하였다.',
          background: null,
          aftermath: null,
          parentEvent: null,
          childEvents: [],
          countryRelations: [],
          persons: [],
          organizationRelations: [],
          politicalPartyRelations: [],
          territoryTransfers: [],
          tenureAccessions: [],
          treatyLinks: [],
          relatedByEvents: [],
          relatedEvents: [],
          sides: [],
          eventSections: [],
        }),
      },
      observation: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    }
    const generateTextOrJson = jest
      .fn()
      .mockImplementation(async (callParams: { responseJsonSchema: { required: string[] } }) => {
        const targetKind = callParams.responseJsonSchema.required[0]
        const payloadByKind: Record<string, unknown> = {
          background: {
            background: {
              lead: '프랑크 왕국의 분할 상속 전통이 배경이 되었다.',
              sections: [{ title: '선왕 피핀 3세의 서거 (768년 9월)', content: '피핀 3세가 생드니에서 병사하며 왕국이 두 아들에게 분할되었다.' }],
            },
          },
          narrative: {
            narrative: {
              sections: [{ title: '노용 대관식 (768년 10월 9일)', content: '카롤루스 1세가 노용에서 귀족들의 추대를 받아 국왕으로 즉위하였다.' }],
            },
          },
          aftermath: {
            aftermath: {
              lead: '이후 단독 통치 체제로 나아갔다.',
              sections: [{ title: '프랑크 왕국 재통합 (771년)', content: '칼로만 1세 사망 뒤 카롤루스 1세가 전 왕국을 통합하였다.' }],
            },
          },
        }
        return {
          text: JSON.stringify(payloadByKind[targetKind]),
          modelName: 'gemini-3.5-flash',
          requestedModel: 'gemini-3.5-flash',
          fallbackNotice: null,
          groundingSources: [
            { title: 'Charlemagne - Britannica', uri: 'https://www.britannica.com/biography/Charlemagne' },
          ],
        }
      })
    const geminiClient = {
      isConfigured: () => true,
      generateTextOrJson,
    }
    const securityAudit = {
      preparePiiSession: jest.fn(async (rawText: string) => ({
        maskedText: rawText,
        redactedCount: 0,
        categories: [],
        restoreMap: new Map(),
      })),
      recordAudit: jest.fn().mockResolvedValue(undefined),
    }
    const vectorService = {
      searchHybrid: jest.fn().mockResolvedValue([]),
    }

    const service = new AiEventNarrativeComposeService(
      prisma as never,
      geminiClient as never,
      securityAudit as never,
      vectorService as never,
      { align: async (text: string) => text } as never,
    )

    const response = await service.compose(
      {
        eventId: 'ev-768',
        kinds: ['background', 'narrative', 'aftermath'],
        preferredModel: 'gemini-3.5-flash',
      },
      'acc-1',
    )

    expect(generateTextOrJson).toHaveBeenCalledTimes(3)
    for (const [callArg] of generateTextOrJson.mock.calls) {
      expect(callArg).toEqual(
        expect.objectContaining({
          thinkingLevel: 'AUTO',
          useGoogleSearch: true,
          maxOutputTokens: 32768,
          preferredModel: 'gemini-3.5-flash',
        }),
      )
    }
    expect(response.errorDetail).toBeNull()
    expect(response.drafts.map((item) => [item.targetKind, item.sections.length])).toEqual([
      ['background', 1],
      ['narrative', 1],
      ['aftermath', 1],
    ])
    expect(response.groundedRefs).toEqual([
      {
        refKey: 'W1',
        title: 'Charlemagne - Britannica',
        locator: 'https://www.britannica.com/biography/Charlemagne',
        docKind: 'WEB_SEARCH',
      },
    ])
  })
})

describe('AiEventNarrativeComposeService — 할당량·크레딧 실패 시 요청 폭주 차단', () => {
  function buildServiceWith(generateTextOrJson: jest.Mock) {
    const emptyRelations = {
      parentEvent: null,
      childEvents: [],
      countryRelations: [],
      persons: [],
      organizationRelations: [],
      politicalPartyRelations: [],
      territoryTransfers: [],
      tenureAccessions: [],
      treatyLinks: [],
      relatedByEvents: [],
      relatedEvents: [],
      sides: [],
      eventSections: [],
    }
    const prisma = {
      event: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ev-788',
          title: '바이에른 총독 게롤트 전사 및 아우둘프 취임',
          subtitle: null,
          originalTitle: null,
          domain: 'POLITICS',
          type: 'POWER_CHANGE',
          kind: 'SINGLE',
          startEra: 'AD',
          startYear: 799,
          startMonth: null,
          startDay: null,
          endEra: null,
          endYear: null,
          endMonth: null,
          endDay: null,
          location: null,
          locationNote: null,
          description: '게롤트가 아바르 원정 중 전사하고 아우둘프가 뒤를 이었다.',
          background: null,
          aftermath: null,
          ...emptyRelations,
        }),
      },
      observation: { findMany: jest.fn().mockResolvedValue([]) },
    }
    const securityAudit = {
      preparePiiSession: jest.fn(async (rawText: string) => ({
        maskedText: rawText,
        redactedCount: 0,
        categories: [],
        restoreMap: new Map(),
      })),
      recordAudit: jest.fn().mockResolvedValue(undefined),
    }
    const service = new AiEventNarrativeComposeService(
      prisma as never,
      { isConfigured: () => true, generateTextOrJson } as never,
      securityAudit as never,
      { searchHybrid: jest.fn().mockResolvedValue([]) } as never,
      { align: async (text: string) => text } as never,
    )
    return { service, securityAudit }
  }

  it('첫 갈래가 일일 한도로 막히면 나머지 두 갈래는 보내지 않고 같은 안내로 끝낸다', async () => {
    const dailyMessage =
      '일일 호출 한도(할당량) 초과 — gemini-4-hydrogen 모델의 무료 등급 하루 요청 한도(20회)를 모두 썼습니다.'
    const generateTextOrJson = jest
      .fn()
      .mockRejectedValue(new GeminiCallError(dailyMessage, 429, true))
    const { service, securityAudit } = buildServiceWith(generateTextOrJson)

    const response = await service.compose(
      { eventId: 'ev-788', kinds: ['background', 'narrative', 'aftermath'] },
      'acc-1',
    )

    expect(generateTextOrJson).toHaveBeenCalledTimes(1)
    expect(response.errorDetail).toBe(dailyMessage)
    const auditNote = securityAudit.recordAudit.mock.calls[0][0].note as string
    expect(auditNote).toContain(`· 오류 ${dailyMessage}`)
  })

  it('한도와 무관한 실패(형식 오류 등)면 나머지 갈래는 그대로 시도한다', async () => {
    const generateTextOrJson = jest
      .fn()
      .mockRejectedValue(new GeminiCallError('AI 응답 길이 한도 초과 — 잘렸습니다.', 422, false))
    const { service } = buildServiceWith(generateTextOrJson)

    await service.compose(
      { eventId: 'ev-788', kinds: ['background', 'narrative', 'aftermath'] },
      'acc-1',
    )

    expect(generateTextOrJson).toHaveBeenCalledTimes(3)
  })
})

describe('buildComposeInstruction — 읽기 쉬운 문장 규칙', () => {
  it('본문 날짜를 한국어로 쓰고 굵게·기호 축약을 줄이라는 규칙을 붙인다', () => {
    const instruction = buildComposeInstruction({
      kinds: ['background'],
      format: 'prose',
      todayIso: '2026-12-26',
      isRecent: false,
    })
    expect(instruction).toContain('[읽기 쉬운 문장 규칙')
    expect(instruction).toContain('"1950년 6월 25일"')
    expect(instruction).toContain('핵심어 1~2개')
  })
})
