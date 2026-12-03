import { AiFormAssistService } from './ai-form-assist.service'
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
