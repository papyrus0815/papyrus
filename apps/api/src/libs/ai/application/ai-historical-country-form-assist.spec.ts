import { AiFormAssistService } from './ai-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

/**
 * 역사 국가 등록 도우미 — 건국·멸망일은 문자열('918-07-25')로 받는다.
 * 정수 연·월·일 칸이면 모델이 연도 칸에서 숫자를 끝없이 이어 써 응답이 잘릴 수 있다.
 */
describe('AiFormAssistService.assistHistoricalCountryForm — 날짜·분량', () => {
  function createService(
    geminiJson: Record<string, unknown>,
    historical: Array<{ id: string; name: string }> = [],
  ) {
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
    internals.getPolityReferenceLists = jest
      .fn()
      .mockResolvedValue({ modern: [], historical })
    return { service, geminiClient }
  }

  const base = {
    name: '고려',
    enName: 'Goryeo',
    stateType: 'DYNASTY',
    entityKind: 'STATE',
    nameOrigin: '고구려를 계승한다는 뜻.',
    description: '한반도의 왕조.',
    history: '918년 왕건이 건국했다.',
    modernCountryNames: [],
    successorHistoricalCountryNames: [],
    transitionEventType: null,
  }

  it('건국·멸망일 문자열을 날짜로 쓰고, 스키마·지시문도 문자열 날짜와 긴 서술을 요구한다', async () => {
    const { service, geminiClient } = createService({
      ...base,
      startEra: 'AD',
      startDate: '918-07-25',
      isOngoing: false,
      endEra: 'AD',
      endDate: '1392-07',
    })

    const res = await service.assistHistoricalCountryForm(
      { promptOrText: '고려' },
      'acc-1',
    )

    expect(res.start).toEqual({ era: 'AD', year: 918, month: 7, day: 25 })
    expect(res.end).toEqual({ era: 'AD', year: 1392, month: 7, day: null })

    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    const schema = call.responseJsonSchema as {
      properties: Record<string, unknown>
      required: string[]
    }
    expect(schema.properties).toHaveProperty('startDate')
    expect(schema.properties).not.toHaveProperty('startYear')
    expect(schema.required).toEqual(
      expect.arrayContaining(['startDate', 'endDate', 'history']),
    )
    expect(call.systemInstruction).toContain('"YYYY-MM-DD"')
    expect(call.systemInstruction).toContain('최소 600자')
  })

  it('기원전 건국과 폭주한 숫자 날짜', async () => {
    const { service } = createService({
      ...base,
      name: '로마 공화정',
      startEra: 'BC',
      startDate: '509',
      isOngoing: false,
      endEra: 'BC',
      endDate: '27000000000000000000',
    })
    const res = await service.assistHistoricalCountryForm(
      { promptOrText: '로마 공화정' },
      'acc-1',
    )
    expect(res.start).toEqual({ era: 'BC', year: 509, month: null, day: null })
    expect(res.end.year).toBeNull()
  })
  describe('상위국과 후신 구분', () => {
    const franks = { id: 'hc-franks', name: '프랑크 왕국' }
    const thuringiaDuchy = {
      ...base,
      name: '튀링겐 공국',
      enName: 'Duchy of Thuringia',
      stateType: 'PRINCIPALITY',
      startEra: 'AD',
      startDate: '631',
      isOngoing: false,
      endEra: 'AD',
      endDate: '719',
    }

    it('상위국을 후신에도 넣으면 후신에서 빼고 상위국(속국)으로만 돌려준다', async () => {
      const { service, geminiClient } = createService(
        {
          ...thuringiaDuchy,
          successorHistoricalCountryNames: ['프랑크 왕국'],
          transitionEventType: 'DISSOLVED',
          transitionScope: 'STATE_SUCCESSION',
          suzerainHistoricalCountryName: '프랑크 왕국',
          suzerainRole: 'VASSAL_STATE',
        },
        [franks],
      )

      const res = await service.assistHistoricalCountryForm(
        { promptOrText: '튀링겐 공국' },
        'acc-1',
      )

      expect(res.matchedSuzerainHistoricalCountry).toEqual(franks)
      expect(res.suzerainRole).toBe('VASSAL_STATE')
      expect(res.matchedSuccessorHistoricalCountries).toEqual([])
      expect(res.transitionScope).toBeNull()

      const call = geminiClient.generateTextOrJson.mock.calls[0][0]
      expect(call.responseJsonSchema.required).toEqual(
        expect.arrayContaining(['suzerainHistoricalCountryName', 'suzerainRole', 'transitionScope']),
      )
      expect(call.systemInstruction).toContain('상위국을 후신에 넣지 말고')
    })

    it('독립국 정복은 후신과 전환 성격을 그대로 두고, 모르는 관계는 속국으로 본다', async () => {
      const { service } = createService(
        {
          ...thuringiaDuchy,
          name: '프리슬란트 왕국',
          successorHistoricalCountryNames: ['프랑크 왕국'],
          transitionEventType: 'CONQUEST',
          transitionScope: 'STATE_SUCCESSION',
          suzerainHistoricalCountryName: null,
          suzerainRole: null,
        },
        [franks],
      )
      const conquered = await service.assistHistoricalCountryForm(
        { promptOrText: '프리슬란트 왕국' },
        'acc-1',
      )
      expect(conquered.matchedSuccessorHistoricalCountries).toEqual([franks])
      expect(conquered.transitionScope).toBe('STATE_SUCCESSION')
      expect(conquered.matchedSuzerainHistoricalCountry).toBeNull()
      expect(conquered.suzerainRole).toBeNull()

      const { service: second } = createService(
        { ...thuringiaDuchy, suzerainHistoricalCountryName: '프랑크 왕국', suzerainRole: '봉신' },
        [franks],
      )
      const vassal = await second.assistHistoricalCountryForm(
        { promptOrText: '튀링겐 공국' },
        'acc-1',
      )
      expect(vassal.suzerainRole).toBe('VASSAL_STATE')
    })
  })
})
