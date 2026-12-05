import { AiResourceDepositAssistService } from './ai-resource-deposit-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

const JAPAN_ID = 'country-japan'

function createService(
  geminiJson: Record<string, unknown> | null,
  options?: { configured?: boolean },
) {
  const prisma = {
    aiAuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    // 개인정보 가명 처리(보안 감사)가 현대 인물 목록을 본다
    person: { findMany: jest.fn().mockResolvedValue([]) },
    country: { findUnique: jest.fn().mockResolvedValue({ name: '일본' }) },
    historicalCountryModernCountry: {
      findMany: jest.fn().mockResolvedValue([
        {
          historicalCountry: {
            id: 'hc-empire',
            name: '일본 제국',
            startEra: 'AD',
            startYear: 1868,
            endEra: 'AD',
            endYear: 1947,
          },
        },
        {
          historicalCountry: {
            id: 'hc-tokugawa',
            name: '도쿠가와 막부',
            startEra: 'AD',
            startYear: 1603,
            endEra: 'AD',
            endYear: 1868,
          },
        },
      ]),
    },
    resourceDeposit: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'rd-joban', name: '조반 탄전', type: 'COALFIELD' },
        ]),
    },
    resource: {
      findMany: jest.fn().mockResolvedValue([{ id: 'res-coal', name: '석탄' }]),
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
  const service = new AiResourceDepositAssistService(
    prisma as never,
    geminiClient as never,
    new AiSecurityAuditService(prisma as never),
  )
  return { service, geminiClient, prisma }
}

const baseJson = {
  type: 'COALFIELD',
  name: '○○ 탄광',
  localName: null,
  region: '후쿠시마현',
  latitude: 37.0,
  longitude: 140.8,
  isOffshore: false,
  areaSqKm: null,
  status: 'CLOSED',
  discoveredYear: null,
  productionStartYear: 1884,
  productionEndYear: 1971,
  reserves: null,
  production: null,
  operatorName: null,
  description: '탄광이다.',
  resources: [{ name: '석탄', isPrimary: true }],
  historicalCountryName: null,
  parentName: null,
}

describe('AiResourceDepositAssistService.assistResourceDepositForm', () => {
  it('당대 국가·상위 매장지를 목록 표기(괄호 기간·유형 포함)로 돌려줘도 맞춘다', async () => {
    const { service } = createService({
      ...baseJson,
      historicalCountryName: '일본 제국(1868–1947)',
      parentName: '조반 탄전(탄전)',
    })
    const result = await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(result.historicalCountryId).toBe('hc-empire')
    expect(result.historicalCountryName).toBe('일본 제국')
    expect(result.parentId).toBe('rd-joban')
    expect(result.unmatchedNotes).toEqual([])
  })

  it('연결되지 않은 당대 국가·없는 상위는 비우고 알려 준다', async () => {
    const { service } = createService({
      ...baseJson,
      historicalCountryName: '청나라',
      parentName: '이시카리 탄전',
    })
    const result = await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(result.historicalCountryId).toBeNull()
    expect(result.parentId).toBeNull()
    expect(result.unmatchedNotes).toHaveLength(2)
  })

  it('자원은 사전 ID를 붙이고, 중복을 빼고, 주 자원은 하나만 둔다', async () => {
    const { service } = createService({
      ...baseJson,
      resources: [
        { name: '석탄', isPrimary: false },
        { name: '석 탄', isPrimary: true },
        { name: '무연탄', isPrimary: true },
      ],
    })
    const result = await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(result.resources).toEqual([
      { name: '석탄', isPrimary: false, resourceId: 'res-coal' },
      { name: '무연탄', isPrimary: true, resourceId: null },
    ])
  })

  it('종료가 시작보다 빠르면 종료를 버리고, 종료 연도가 있는데 운영 중이면 폐광으로 본다', async () => {
    const reversed = createService({
      ...baseJson,
      productionStartYear: 1900,
      productionEndYear: 1850,
    })
    const reversedResult = await reversed.service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(reversedResult.productionEndYear).toBeNull()

    const contradictory = createService({
      ...baseJson,
      status: 'ACTIVE',
      productionEndYear: 1971,
    })
    const contradictoryResult =
      await contradictory.service.assistResourceDepositForm(
        { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
        'acc-1',
      )
    expect(contradictoryResult.status).toBe('CLOSED')
  })

  it('좌표가 범위를 벗어나거나 한쪽만 있으면 둘 다 비운다', async () => {
    const { service } = createService({
      ...baseJson,
      latitude: 137.0,
      longitude: 140.8,
    })
    const result = await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(result.latitude).toBeNull()
    expect(result.longitude).toBeNull()
  })

  it('프롬프트에 국가명·당대 국가 후보·등록된 매장지·자원 사전을 넣는다', async () => {
    const { service, geminiClient } = createService(baseJson)
    await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    expect(call.systemInstruction).toContain('"일본"')
    expect(call.userPrompt).toContain('일본 제국(1868–1947)')
    expect(call.userPrompt).toContain('조반 탄전(탄전)')
    expect(call.userPrompt).toContain('자원 사전: 석탄')
  })

  it('수정 중인 매장지는 상위 후보에서 뺀다', async () => {
    const { service, prisma } = createService(baseJson)
    await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID, editingId: 'rd-self' },
      'acc-1',
    )
    expect(prisma.resourceDeposit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { countryId: JAPAN_ID, id: { not: 'rd-self' } },
      }),
    )
  })

  it('응답 파싱에 실패하면 오류를 알리고, 이름으로 유형을 짐작한다', async () => {
    const { service } = createService(null)
    const result = await service.assistResourceDepositForm(
      { promptOrText: '가와르 유전', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(result.errorDetail).toContain('파싱 실패')
    expect(result.type).toBe('OILFIELD')
    expect(result.name).toBe('가와르 유전')
  })

  it('AI가 설정되지 않았으면 호출하지 않고 오류를 알린다', async () => {
    const { service, geminiClient } = createService(baseJson, {
      configured: false,
    })
    const result = await service.assistResourceDepositForm(
      { promptOrText: '○○ 탄광', countryId: JAPAN_ID },
      'acc-1',
    )
    expect(geminiClient.generateTextOrJson).not.toHaveBeenCalled()
    expect(result.errorDetail).toBe('AI 모델이 설정되지 않았습니다.')
  })
})
