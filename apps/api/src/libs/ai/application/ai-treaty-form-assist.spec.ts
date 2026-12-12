import { AiFormAssistService } from './ai-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

/**
 * 조약 등록 도우미 — 체결·발효·만료·파기일은 문자열('1648-10-24')로 받는다.
 * 정수 연·월·일 칸 16개면 모델이 연도 칸에서 숫자를 끝없이 이어 써 응답이 잘릴 수 있다.
 */
describe('AiFormAssistService.assistTreatyForm — 날짜', () => {
  function createService(geminiJson: Record<string, unknown>) {
    const prisma = {
      aiAuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      // 개인정보 가명 처리(보안 감사)가 현대 인물 목록을 본다
      person: { findMany: jest.fn().mockResolvedValue([]) },
      event: { findMany: jest.fn().mockResolvedValue([]) },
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
    return { service, geminiClient, prisma }
  }

  const base = {
    name: '독소 불가침 조약',
    alias: '몰로토프-리벤트로프 조약',
    treatyType: 'NON_AGGRESSION',
    location: '모스크바',
    summary: '독일과 소련이 상호 불가침을 약정한 조약.',
    parties: [],
    relatedEventHints: [],
  }

  it('체결·발효·파기일 문자열을 날짜로 쓰고, 스키마·지시문도 문자열 날짜를 요구한다', async () => {
    const { service, geminiClient } = createService({
      ...base,
      signEra: 'AD',
      signDate: '1939-08-23',
      effectiveEra: null,
      effectiveDate: '1939-08-24',
      expiryEra: null,
      expiryDate: null,
      violationEra: 'AD',
      violationDate: '1941-06-22',
      violationReason: '독일이 바르바로사 작전으로 소련을 침공했다.',
    })

    const res = await service.assistTreatyForm(
      { promptOrText: '독소 불가침 조약' },
      'acc-1',
    )

    expect(res.signDate).toBe('1939-08-23')
    expect(res.effectiveDate).toBe('1939-08-24')
    expect(res.expiryDate).toBeNull()
    expect(res.violationDate).toBe('1941-06-22')
    expect(res.violationReason).toContain('바르바로사')

    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    const schema = call.responseJsonSchema as {
      properties: Record<string, unknown>
      required: string[]
    }
    expect(schema.properties).toHaveProperty('signDate')
    expect(schema.properties).not.toHaveProperty('signYear')
    expect(schema.required).toEqual(
      expect.arrayContaining(['signDate', 'violationReason', 'relatedEventHints']),
    )
    expect(call.systemInstruction).toContain('"YYYY-MM-DD"')
  })

  it('파기일이 없으면 파기 사유를 버리고, 폭주한 숫자 날짜도 버린다', async () => {
    const { service } = createService({
      ...base,
      signEra: 'AD',
      signDate: '19390823000000000000',
      violationDate: null,
      violationReason: '파기되지 않았는데 적힌 사유',
    })
    const res = await service.assistTreatyForm(
      { promptOrText: '독소 불가침 조약' },
      'acc-1',
    )
    expect(res.signDate).toBeNull()
    expect(res.violationReason).toBeNull()
  })

  it('예전 정수 칸 응답도 읽는다', async () => {
    const { service } = createService({
      ...base,
      signEra: 'AD',
      signYear: 1648,
      signMonth: 10,
      signDay: 24,
    })
    const res = await service.assistTreatyForm(
      { promptOrText: '베스트팔렌 조약' },
      'acc-1',
    )
    expect(res.signDate).toBe('1648-10-24')
  })

  it('양자 당사국·가입국·배경 사건 같은 AI 어휘를 저장 가능한 DB 값으로 바꿔 준다', async () => {
    const { service, prisma } = createService({
      ...base,
      signEra: 'AD',
      signDate: '1939-08-23',
      parties: [
        { countryName: '나치 독일', participationType: 'BILATERAL_PARTY', role: null, note: null },
        { countryName: '소련', participationType: 'acceding', role: null, note: null },
        { countryName: '이탈리아 왕국', participationType: 'DEPOSITARY', role: null, note: null },
      ],
      relatedEventHints: [
        { title: '폴란드 침공', linkType: 'BACKGROUND' },
        { title: '바르바로사 작전', linkType: 'EXPIRY' },
      ],
    })
    prisma.event.findMany.mockResolvedValue([
      { id: 'event-poland', title: '폴란드 침공', startEra: 'AD', startYear: 1939, startDate: null },
      { id: 'event-barbarossa', title: '바르바로사 작전', startEra: 'AD', startYear: 1941, startDate: null },
    ])
    const internals = service as unknown as Record<string, unknown>
    internals.matchSinglePolity = jest.fn((mention: string) => ({
      countryId: null,
      historicalCountryId: `hc-${mention}`,
      countryName: mention,
    }))

    const res = await service.assistTreatyForm(
      { promptOrText: '독소 불가침 조약' },
      'acc-1',
    )

    expect(res.parties.map((party) => party.participationType)).toEqual([
      'SIGNATORY',
      'RATIFIER',
      'SIGNATORY',
    ])
    expect(res.relatedEvents.map((link) => link.linkType)).toEqual([
      'RELATED',
      'RELATED',
    ])
  })
})
