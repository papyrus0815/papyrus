import {
  GeminiCallError,
  GeminiClientService,
  formatGeminiErrorForUser,
  isGeminiQuotaOrBillingError,
  parseGeminiQuotaInfo,
} from './gemini.service'

/** Google이 실제로 돌려주는 429 RESOURCE_EXHAUSTED 본문 모양(QuotaFailure + RetryInfo) */
function quotaExceededBody(params: {
  quotaId: string
  quotaMetric: string
  quotaValue: string
  model?: string
  retryDelay?: string
}) {
  return {
    error: {
      code: 429,
      status: 'RESOURCE_EXHAUSTED',
      message:
        'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.',
      details: [
        {
          '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
          violations: [
            {
              quotaMetric: params.quotaMetric,
              quotaId: params.quotaId,
              quotaDimensions: params.model
                ? { location: 'global', model: params.model }
                : { location: 'global' },
              quotaValue: params.quotaValue,
            },
          ],
        },
        ...(params.retryDelay
          ? [
              {
                '@type': 'type.googleapis.com/google.rpc.RetryInfo',
                retryDelay: params.retryDelay,
              },
            ]
          : []),
      ],
    },
  }
}

const freeTierDailyBody = (model: string) =>
  quotaExceededBody({
    quotaMetric:
      'generativelanguage.googleapis.com/generate_content_free_tier_requests',
    quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
    quotaValue: '20',
    model,
    retryDelay: '41s',
  })

describe('GeminiClientService & formatGeminiErrorForUser', () => {
  const originalFetch = global.fetch
  const originalEnvKey = process.env.GEMINI_API_KEY

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-free-tier-key'
  })

  afterEach(() => {
    global.fetch = originalFetch
    if (originalEnvKey === undefined) {
      delete process.env.GEMINI_API_KEY
    } else {
      process.env.GEMINI_API_KEY = originalEnvKey
    }
    jest.restoreAllMocks()
  })

  it('useGoogleSearch: true 호출이 google_search 할당량 429로 거절되면 검색 도구를 빼고 즉시 성공하며 이후 호출은 검색을 생략한다', async () => {
    const fetchMock = jest.fn()
    global.fetch = fetchMock as unknown as typeof fetch

    // 1차 호출(google_search 포함) -> 429 할당량 초과
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 429,
            message:
              'You exceeded your current quota, please check your plan and billing details.',
          },
        }),
        { status: 429 },
      ),
    )
    // 2차 호출(동일 모델, google_search 제거) -> 200 성공
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ text: JSON.stringify({ summary: '서술 초안 성공' }) }],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    // 다음 병렬/후속 요청 -> 쿨다운 덕분에 google_search 없이 바로 1번 만에 200 성공
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ text: JSON.stringify({ summary: '두 번째 갈래 성공' }) }],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )

    const client = new GeminiClientService()
    const first = await client.generateTextOrJson({
      systemInstruction: '역사 서술 작성',
      userPrompt: '바이에른 총독 아우둘프 취임',
      responseJsonSchema: {
        type: 'OBJECT',
        properties: { summary: { type: 'STRING' } },
      },
      useGoogleSearch: true,
      preferredModel: 'gemini-3.5-flash',
    })

    expect(first.modelName).toBe('gemini-3.5-flash')
    expect(JSON.parse(first.text)).toEqual({ summary: '서술 초안 성공' })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const firstReqBody = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    const secondReqBody = JSON.parse(fetchMock.mock.calls[1][1].body as string)
    expect(firstReqBody.tools).toEqual([{ google_search: {} }])
    expect(secondReqBody.tools).toBeUndefined()

    const second = await client.generateTextOrJson({
      systemInstruction: '역사 서술 작성',
      userPrompt: '여파 갈래',
      responseJsonSchema: {
        type: 'OBJECT',
        properties: { summary: { type: 'STRING' } },
      },
      useGoogleSearch: true,
      preferredModel: 'gemini-3.5-flash',
    })

    expect(JSON.parse(second.text)).toEqual({ summary: '두 번째 갈래 성공' })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const thirdReqBody = JSON.parse(fetchMock.mock.calls[2][1].body as string)
    expect(thirdReqBody.tools).toBeUndefined()
  })

  it('모든 후보 모델이 실패하면 영문 원문 대신 한국어 원인·조치 안내문으로 에러를 던진다', async () => {
    const fetchMock = jest.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 429,
              message:
                'Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.',
            },
          }),
          { status: 429 },
        ),
    )
    global.fetch = fetchMock as unknown as typeof fetch

    const client = new GeminiClientService()
    await expect(
      client.generateTextOrJson({
        systemInstruction: '테스트',
        userPrompt: '테스트',
      }),
    ).rejects.toThrow(/AI Studio 선불 크레딧 소진/)
  })

  it('formatGeminiErrorForUser가 주요 Google API 에러 유형을 명확한 한국어 안내로 변환한다', () => {
    expect(
      formatGeminiErrorForUser(
        'Your prepayment credits are depleted. Please go to AI Studio...',
      ),
    ).toContain('AI Studio 선불 크레딧 소진')

    expect(
      formatGeminiErrorForUser(
        'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-4-carbon',
        429,
      ),
    ).toContain('무료 등급 미지원')

    expect(
      formatGeminiErrorForUser(
        'You exceeded your current quota, please check your plan and billing details.',
        429,
      ),
    ).toContain('API 호출 한도(할당량) 초과')

    expect(
      formatGeminiErrorForUser(
        'This model is currently experiencing high demand.',
        503,
      ),
    ).toContain('Google AI 서버 일시 혼잡(503)')

    expect(
      formatGeminiErrorForUser('API key not valid. Please pass a valid API key.', 400),
    ).toContain('유효하지 않은 API 키')

    expect(
      formatGeminiErrorForUser('TIMEOUT: gemini-3-flash-preview 응답 시간 초과 (45s)', 499),
    ).toContain('AI 응답 시간 초과')
  })
  it('429 본문의 QuotaFailure·RetryInfo에서 일일/분당·무료 등급·한도·모델·재시도 대기를 뽑는다', () => {
    expect(parseGeminiQuotaInfo(freeTierDailyBody('gemini-4-hydrogen').error)).toEqual({
      scope: 'DAY',
      freeTier: true,
      limit: 20,
      model: 'gemini-4-hydrogen',
      tokenQuota: false,
      searchQuota: false,
      retryDelaySec: 41,
    })
    expect(
      parseGeminiQuotaInfo(
        quotaExceededBody({
          quotaMetric:
            'generativelanguage.googleapis.com/generate_content_free_tier_input_token_count',
          quotaId: 'GenerateContentInputTokensPerModelPerMinute-FreeTier',
          quotaValue: '250000',
          model: 'gemini-3.5-flash',
          retryDelay: '12.4s',
        }).error,
      ),
    ).toEqual(
      expect.objectContaining({ scope: 'MINUTE', tokenQuota: true, limit: 250000, retryDelaySec: 13 }),
    )
    expect(
      parseGeminiQuotaInfo({
        message: 'You exceeded your current quota, please check your plan and billing details.',
      }),
    ).toBeNull()
  })

  it('일일 한도 429는 모델별로 넘어가되 같은 모델은 1시간 쉬고, 최종 안내는 "일일 한도"로 구분한다', async () => {
    const fetchMock = jest.fn().mockImplementation(async (url: string) => {
      const model = decodeURIComponent(/models\/([^:]+):/.exec(url)?.[1] ?? '')
      return new Response(JSON.stringify(freeTierDailyBody(model)), { status: 429 })
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const client = new GeminiClientService()
    const call = () =>
      client.generateTextOrJson({
        systemInstruction: '테스트',
        userPrompt: '테스트',
        preferredModel: 'gemini-4-hydrogen',
      })

    const firstError = await call().catch((error: unknown) => error)
    expect(firstError).toBeInstanceOf(GeminiCallError)
    expect(isGeminiQuotaOrBillingError(firstError)).toBe(true)
    expect((firstError as Error).message).toMatch(/^일일 호출 한도\(할당량\) 초과/)
    expect((firstError as Error).message).toContain('20회')
    const chainLength = client.getFailoverModelChain('gemini-4-hydrogen').length
    expect(fetchMock).toHaveBeenCalledTimes(chainLength)

    // 다시 눌러도 1시간 쿨다운 중인 모델은 건너뛰고 마지막 후보 하나만 확인한다
    fetchMock.mockClear()
    await expect(call()).rejects.toThrow(/일일 호출 한도/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('검색 도구가 아닌 생성 요청 한도로 429가 나면 검색을 뺀 재전송을 하지 않는다', async () => {
    const fetchMock = jest.fn().mockImplementation(async (url: string) => {
      const model = decodeURIComponent(/models\/([^:]+):/.exec(url)?.[1] ?? '')
      return new Response(JSON.stringify(freeTierDailyBody(model)), { status: 429 })
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const client = new GeminiClientService()
    await expect(
      client.generateTextOrJson({
        systemInstruction: '테스트',
        userPrompt: '테스트',
        useGoogleSearch: true,
        preferredModel: 'gemini-3.5-flash',
      }),
    ).rejects.toThrow(GeminiCallError)
    for (const [, init] of fetchMock.mock.calls) {
      expect(JSON.parse(init.body as string).tools).toEqual([{ google_search: {} }])
    }
    expect(fetchMock).toHaveBeenCalledTimes(
      client.getFailoverModelChain('gemini-3.5-flash').length,
    )
  })

  it('선불 크레딧 소진(402)이나 모델 무관 프로젝트 한도는 다음 모델로 넘어가지 않고 즉시 멈춘다', async () => {
    const fetchMock = jest.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 402,
              status: 'RESOURCE_EXHAUSTED',
              message:
                'Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.',
            },
          }),
          { status: 402 },
        ),
    )
    global.fetch = fetchMock as unknown as typeof fetch

    const client = new GeminiClientService()
    const error = await client
      .generateTextOrJson({ systemInstruction: '테스트', userPrompt: '테스트' })
      .catch((caught: unknown) => caught)
    expect((error as Error).message).toContain('AI Studio 선불 크레딧 소진')
    expect(isGeminiQuotaOrBillingError(error)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const projectWide = jest.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify(
            quotaExceededBody({
              quotaMetric: 'generativelanguage.googleapis.com/generate_requests_per_project',
              quotaId: 'GenerateRequestsPerMinutePerProject',
              quotaValue: '60',
              retryDelay: '30s',
            }),
          ),
          { status: 429 },
        ),
    )
    global.fetch = projectWide as unknown as typeof fetch
    await expect(
      new GeminiClientService().generateTextOrJson({
        systemInstruction: '테스트',
        userPrompt: '테스트',
      }),
    ).rejects.toThrow(/^분당 요청 호출 한도\(할당량\) 초과 — .*30초 뒤/)
    expect(projectWide).toHaveBeenCalledTimes(1)
  })
})
