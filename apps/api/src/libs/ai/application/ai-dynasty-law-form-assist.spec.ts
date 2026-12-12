import { AiFormAssistService } from './ai-form-assist.service'
import { clipToSentence } from './ai-form-assist.shared'
import { AiSecurityAuditService } from './ai-security-audit.service'

function createService(geminiJson: Record<string, unknown>) {
  const prisma = {
    aiAuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    // 개인정보 가명 처리(보안 감사)가 현대 인물 목록을 본다
    person: { findMany: jest.fn().mockResolvedValue([]) },
    event: { findMany: jest.fn().mockResolvedValue([]) },
    treaty: { findMany: jest.fn().mockResolvedValue([]) },
    organization: { findMany: jest.fn().mockResolvedValue([]) },
    politicalParty: { findMany: jest.fn().mockResolvedValue([]) },
    country: { findUnique: jest.fn().mockResolvedValue(null) },
    historicalCountry: { findUnique: jest.fn().mockResolvedValue(null) },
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
    .mockResolvedValue({ modern: [], historical: [] })
  return { service, geminiClient }
}

describe('clipToSentence', () => {
  it('한도 안이면 그대로, 넘치면 한도 안 마지막 문장 끝에서 자른다', () => {
    expect(clipToSentence('짧은 문장이다.', 190)).toBe('짧은 문장이다.')
    const long = `${'가'.repeat(120)}다. ${'나'.repeat(120)}다.`
    expect(clipToSentence(long, 190)).toBe(`${'가'.repeat(120)}다.`)
  })

  it('문장 끝이 너무 앞이면 글자 수로 자른다', () => {
    const noBreak = '가'.repeat(300)
    expect(clipToSentence(noBreak, 190)).toHaveLength(190)
    expect(clipToSentence(null, 190)).toBeNull()
  })
})

describe('AiFormAssistService.assistDynastyForm — 날짜·경위 길이', () => {
  it('성립·단절일 문자열을 날짜로 쓰고, 경위는 VARCHAR(200) 안으로 자른다', async () => {
    const longReason = `${'가'.repeat(150)}다. ${'나'.repeat(150)}다.`
    const { service, geminiClient } = createService({
      name: '로마노프 왕조',
      description: '러시아의 왕조.',
      startEra: 'AD',
      startDate: '1613-02-21',
      isOngoing: false,
      endEra: 'AD',
      endDate: '1917-03',
      startReason: longReason,
      endReason: longReason,
      originPlace: '모스크바',
      founderText: '미하일 1세',
      motto: null,
    })

    const res = await service.assistDynastyForm(
      { promptOrText: '로마노프 왕조' },
      'acc-1',
    )

    expect(res.start).toEqual({ era: 'AD', year: 1613, month: 2, day: 21 })
    expect(res.end).toEqual({ era: 'AD', year: 1917, month: 3, day: null })
    expect(res.startReason?.length).toBeLessThanOrEqual(200)
    expect(res.endReason?.length).toBeLessThanOrEqual(200)

    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    const schema = call.responseJsonSchema as {
      properties: Record<string, unknown>
      required: string[]
    }
    expect(schema.properties).toHaveProperty('startDate')
    expect(schema.properties).not.toHaveProperty('startYear')
    expect(call.systemInstruction).toContain('"YYYY-MM-DD"')
  })
})

describe('AiFormAssistService.assistLawForm — 비고 길이', () => {
  it('비고는 law.note VARCHAR(191) 안으로 자르고, 모든 칸을 필수로 요구한다', async () => {
    const { service, geminiClient } = createService({
      name: '경국대전',
      lawTypeName: '율령',
      historicalCountryName: null,
      startDateIso: '1485-01-01',
      endDateIso: null,
      articleNumber: null,
      paragraphNumber: null,
      yeas: null,
      nays: null,
      abstentions: null,
      summary: '조선의 기본 법전.',
      note: `${'가'.repeat(120)}다. ${'나'.repeat(120)}다.`,
    })

    const res = await service.assistLawForm(
      { promptOrText: '경국대전' },
      'acc-1',
    )

    expect(res.note?.length).toBeLessThanOrEqual(191)
    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    const schema = call.responseJsonSchema as { required: string[] }
    expect(schema.required).toEqual(
      expect.arrayContaining(['note', 'endDateIso', 'yeas']),
    )
  })
})
