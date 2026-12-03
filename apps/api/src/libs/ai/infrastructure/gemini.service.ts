import { Injectable, Logger } from '@nestjs/common'
import * as dotenv from 'dotenv'
import * as fs from 'fs'
import * as path from 'path'

import type { AiModelOptionDto } from '../domain/ai.types'

export const VECTOR_DIMENSION = 256

export const AVAILABLE_GEMINI_MODELS: AiModelOptionDto[] = [
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 2~5초',
    description: '빠른 응답과 안정적인 사료 요약 · 기본 추천',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 2~6초',
    description: '정교한 구조화 추출 · 서술 균형형 모델',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    series: 'GEMINI_4',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 10~18초',
    description: 'Gemini 4 경량 추론 모델 · 무료 키 사용 가능',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 1~3초',
    description: '초고속 경량 응답 · 빠른 초안 확인용',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    series: 'GEMINI_4',
    tierHint: 'PAID_ONLY',
    speedLabel: '약 5~12초',
    description: '고성능 추론 · 복합 사료 대조 특화 (유료 결제 연동 필요)',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    series: 'GEMINI_4',
    tierHint: 'PAID_ONLY',
    speedLabel: '약 12~25초',
    description: '최상위 심층 법률·조약 해석 모델 (유료 결제 연동 필요)',
  },
]

function sanitizeModelId(raw?: string | null): string | null {
  if (!raw) return null
  const cleaned = raw.trim().replace(/^models\//i, '')
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(cleaned)) {
    return null
  }
  return cleaned
}

function formatFallbackNotice(
  requestedModel: string,
  actualModel: string,
  statusCode: number,
  rawErrorMessage: string,
): string {
  if (statusCode === 499 || rawErrorMessage.includes('TIMEOUT:')) {
    return `선택한 ${requestedModel} 모델의 응답이 지연되어 ${actualModel} 모델로 자동 전환하여 응답했습니다.`
  }
  if (
    statusCode === 422 ||
    rawErrorMessage.includes('MAX_TOKENS') ||
    rawErrorMessage.includes('JSON_TRUNCATED')
  ) {
    return `선택한 ${requestedModel} 모델의 구조화 응답이 출력 한도로 중간에 잘려 ${actualModel} 모델로 자동 재시도하여 전체 항목을 채웠습니다.`
  }
  if (statusCode === 429 && rawErrorMessage.includes('limit: 0')) {
    return `선택한 ${requestedModel} 모델은 현재 API 키(무료 등급) 할당량이 0이어서 ${actualModel} 모델로 자동 전환하여 응답했습니다. (Google AI Studio 결제 연동 시 ${requestedModel} 직접 호출 가능)`
  }
  if (statusCode === 429) {
    return `선택한 ${requestedModel} 모델의 호출 한도에 도달하여 ${actualModel} 모델로 자동 전환했습니다.`
  }
  if (statusCode === 404) {
    return `선택한 모델(${requestedModel})을 찾을 수 없어 ${actualModel} 모델로 응답했습니다.`
  }
  return `선택한 ${requestedModel} 모델 오류(${rawErrorMessage.slice(0, 80)})로 ${actualModel} 모델로 자동 전환했습니다.`
}

export interface GeminiToolDeclaration {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface GeminiFunctionCall {
  name: string
  args: Record<string, unknown>
}

interface GeminiPart {
  text?: string
  thought?: boolean
  thoughtSignature?: string
  inlineData?: {
    mimeType: string
    data: string
  }
  functionCall?: GeminiFunctionCall
  functionResponse?: {
    name: string
    response: Record<string, unknown>
  }
}

interface GeminiContent {
  role: 'user' | 'model' | 'function'
  parts: GeminiPart[]
}

interface GeminiApiResponse {
  candidates?: Array<{
    finishReason?: string
    content?: {
      role?: string
      parts?: GeminiPart[]
    }
  }>
  error?: {
    code?: number
    message?: string
  }
}

interface GeminiBatchEmbedResponse {
  embeddings?: Array<{
    values?: number[]
  }>
}

function isCompleteJsonText(raw: string): boolean {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  if (!cleaned) return false
  try {
    const parsed = JSON.parse(cleaned)
    return parsed !== null && typeof parsed === 'object'
  } catch {
    return false
  }
}

@Injectable()
export class GeminiClientService {
  private readonly logger = new Logger(GeminiClientService.name)
  /**
   * 404 또는 무료 등급 429(limit: 0) 등으로 실패가 확인된 모델의 불필요한 재호출 왕복 지연을 막는 서킷 브레이커 캐시
   */
  private readonly modelCooldownUntil = new Map<
    string,
    { status: number; message: string; until: number }
  >()

  private getModelCooldown(
    modelId: string,
  ): { status: number; message: string } | null {
    const entry = this.modelCooldownUntil.get(modelId)
    if (!entry) return null
    if (entry.until <= Date.now()) {
      this.modelCooldownUntil.delete(modelId)
      return null
    }
    return { status: entry.status, message: entry.message }
  }

  private recordModelFailure(
    modelId: string,
    status: number,
    message: string,
  ): void {
    if (status === 404 || (status === 429 && message.includes('limit: 0'))) {
      this.modelCooldownUntil.set(modelId, {
        status,
        message,
        until: Date.now() + 5 * 60_000,
      })
    } else if (
      status === 429 ||
      status === 503 ||
      status === 499 ||
      status === 422
    ) {
      this.modelCooldownUntil.set(modelId, {
        status,
        message,
        until: Date.now() + 90_000,
      })
    }
  }

  /**
   * 서버 재시작 없이도 .env 또는 env.development에 추가된 GEMINI_API_KEY를 즉시 감지한다.
   */
  resolveApiKey(): string | null {
    const direct =
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      ''
    if (direct) return direct

    const candidateFiles = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(process.cwd(), '.env.development'),
      path.resolve(process.cwd(), 'env.development'),
    ]
    for (const filePath of candidateFiles) {
      try {
        if (fs.existsSync(filePath)) {
          const parsed = dotenv.parse(fs.readFileSync(filePath, 'utf8'))
          const fromFile =
            parsed.GEMINI_API_KEY?.trim() || parsed.GOOGLE_API_KEY?.trim() || ''
          if (fromFile) {
            process.env.GEMINI_API_KEY = fromFile
            return fromFile
          }
        }
      } catch {
        // 환경 파일 파싱 실패 시 다음 경로 시도
      }
    }
    return null
  }

  getModelName(): string {
    const candidateFiles = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(process.cwd(), '.env.development'),
      path.resolve(process.cwd(), 'env.development'),
    ]
    for (const filePath of candidateFiles) {
      try {
        if (fs.existsSync(filePath)) {
          const parsed = dotenv.parse(fs.readFileSync(filePath, 'utf8'))
          if (parsed.GEMINI_MODEL?.trim()) {
            return parsed.GEMINI_MODEL.trim()
          }
        }
      } catch {
        // ignore
      }
    }
    return process.env.GEMINI_MODEL?.trim() || 'gemini-3-flash-preview'
  }

  getAvailableModels(): AiModelOptionDto[] {
    return AVAILABLE_GEMINI_MODELS
  }

  getFailoverModelChain(preferredModel?: string | null): string[] {
    const requested = sanitizeModelId(preferredModel)
    const primary = requested || this.getModelName()
    return [
      ...new Set([
        primary,
        'gemini-3-flash-preview',
        'gemini-3.5-flash-lite',
        'gemini-4-hydrogen',
      ]),
    ]
  }

  getEmbeddingModelName(): string {
    return process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001'
  }

  getConfidentialLocalLlmUrl(): string | null {
    const url = process.env.AI_CONFIDENTIAL_LOCAL_LLM_URL?.trim() || ''
    return url.length > 0 ? url : null
  }

  isConfigured(): boolean {
    return Boolean(this.resolveApiKey())
  }

  /**
   * 기밀 문서(isSecret=true) 전용 온프레미스 로컬 LLM 호출(OpenAI 호환 / Ollama 등).
   * 외부 클라우드 API로는 절대 트래픽을 내보내지 않는다.
   */
  async generateConfidentialLocal(params: {
    systemInstruction: string
    userPrompt: string
  }): Promise<{ text: string; modelName: string } | null> {
    const endpoint = this.getConfidentialLocalLlmUrl()
    if (!endpoint) return null

    const localModel =
      process.env.AI_CONFIDENTIAL_LOCAL_MODEL?.trim() || 'qwen2.5:7b-instruct'

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: localModel,
          temperature: 0.1,
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.userPrompt },
          ],
        }),
      })
      if (!response.ok) return null
      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const content = json.choices?.[0]?.message?.content?.trim()
      if (!content) return null
      return { text: content, modelName: `local:${localModel}` }
    } catch {
      return null
    }
  }

  /**
   * Gemini generateContent 호출 — 일반 텍스트 또는 JSON 스키마 강제 응답, PDF 멀티모달 입력 지원.
   */
  async generateTextOrJson(params: {
    systemInstruction: string
    userPrompt: string
    responseJsonSchema?: Record<string, unknown>
    pdfBase64?: string
    temperature?: number
    preferredModel?: string | null
    maxOutputTokens?: number
    timeoutMs?: number
    /**
     * 첫(요청한) 모델만 이만큼 기다린다 — 긴 서술을 쓰는 도우미가 기본 모델을 일찍 버리고
     * 경량 모델로 넘어가지 않게. 대체 모델은 원래 제한 시간을 쓴다.
     */
    primaryTimeoutMs?: number
  }): Promise<{
    text: string
    modelName: string
    requestedModel: string
    fallbackNotice: string | null
  }> {
    const apiKey = this.resolveApiKey()
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY가 설정되지 않았습니다.')
    }

    const userParts: GeminiPart[] = []
    if (params.pdfBase64) {
      const cleanBase64 = params.pdfBase64.replace(
        /^data:application\/pdf;base64,/,
        '',
      )
      userParts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: cleanBase64,
        },
      })
    }
    userParts.push({ text: params.userPrompt })

    const generationConfig: Record<string, unknown> = {
      temperature: params.temperature ?? 0.1,
      maxOutputTokens:
        params.maxOutputTokens ?? (params.responseJsonSchema ? 16384 : 4096),
    }
    if (params.responseJsonSchema) {
      generationConfig.responseMimeType = 'application/json'
      generationConfig.responseSchema = params.responseJsonSchema
      // 구조화 폼 추출 시 과도한 내부 사고(Chain-of-Thought)로 인한 30~45초 지연·출력 토큰 고갈 방지
      generationConfig.thinkingConfig = { thinkingLevel: 'LOW' }
    }

    const chain = this.getFailoverModelChain(params.preferredModel)
    const requestedModel = chain[0]
    let primaryFailure: { status: number; message: string } | null = null
    let lastErrorMsg = 'Gemini API 호출 실패'

    for (let idx = 0; idx < chain.length; idx += 1) {
      const candidateModel = chain[idx]
      const hasNextCandidate = idx < chain.length - 1
      const cooldown = hasNextCandidate
        ? this.getModelCooldown(candidateModel)
        : null
      if (cooldown) {
        if (idx === 0) {
          primaryFailure = cooldown
        }
        lastErrorMsg = cooldown.message
        continue
      }

      const attemptTimeoutMs =
        params.timeoutMs ??
        (idx === 0 && params.primaryTimeoutMs ? params.primaryTimeoutMs : null) ??
        (hasNextCandidate
          ? params.responseJsonSchema
            ? 24_000
            : 35_000
          : 50_000)

      const controller = new AbortController()
      const timeoutHandle = setTimeout(() => {
        controller.abort()
      }, attemptTimeoutMs)
      if (typeof timeoutHandle.unref === 'function') {
        timeoutHandle.unref()
      }

      let response: Response
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidateModel)}:generateContent?key=${encodeURIComponent(apiKey)}`
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: params.systemInstruction }],
            },
            contents: [{ role: 'user', parts: userParts }],
            generationConfig,
          }),
        })
      } catch (fetchErr) {
        clearTimeout(timeoutHandle)
        const isAbort =
          fetchErr instanceof Error &&
          (fetchErr.name === 'AbortError' || controller.signal.aborted)
        lastErrorMsg = isAbort
          ? `TIMEOUT: ${candidateModel} 응답 시간 초과 (${Math.round(attemptTimeoutMs / 1000)}s)`
          : fetchErr instanceof Error
            ? fetchErr.message
            : String(fetchErr)
        this.logger.warn(
          `[GeminiClient] ${candidateModel} 호출 실패: ${lastErrorMsg}`,
        )
        if (isAbort) {
          this.recordModelFailure(candidateModel, 499, lastErrorMsg)
        }
        if (idx === 0) {
          primaryFailure = { status: isAbort ? 499 : 503, message: lastErrorMsg }
        }
        if (hasNextCandidate) {
          continue
        }
        throw new Error(lastErrorMsg)
      } finally {
        clearTimeout(timeoutHandle)
      }

      const payload = (await response.json()) as GeminiApiResponse
      if (response.ok && !payload.error) {
        this.modelCooldownUntil.delete(candidateModel)
        const firstCandidate = payload.candidates?.[0]
        const finishReason = firstCandidate?.finishReason ?? 'STOP'
        const parts = firstCandidate?.content?.parts ?? []
        const combinedText = parts
          .filter((part) => !part.thought)
          .map((part) => part.text ?? '')
          .join('')
          .trim()

        if (params.responseJsonSchema) {
          const truncatedByMaxTokens = finishReason === 'MAX_TOKENS'
          const jsonValid = isCompleteJsonText(combinedText)
          if (truncatedByMaxTokens || !jsonValid) {
            const reasonTag = truncatedByMaxTokens
              ? `MAX_TOKENS (len=${combinedText.length})`
              : `JSON_TRUNCATED (finishReason=${finishReason}, len=${combinedText.length})`
            this.logger.warn(
              `[GeminiClient] ${candidateModel} 구조화 JSON 절단/파싱불가 감지: ${reasonTag} | snippet=${combinedText.slice(0, 180)}`,
            )
            lastErrorMsg = `${candidateModel} 구조화 응답 절단 (${reasonTag})`
            this.recordModelFailure(candidateModel, 422, lastErrorMsg)
            if (idx === 0) {
              primaryFailure = { status: 422, message: lastErrorMsg }
            }
            if (hasNextCandidate) {
              continue
            }
          }
        }

        const fallbackNotice =
          idx > 0 && primaryFailure
            ? formatFallbackNotice(
                requestedModel,
                candidateModel,
                primaryFailure.status,
                primaryFailure.message,
              )
            : null
        return {
          text: combinedText,
          modelName: candidateModel,
          requestedModel,
          fallbackNotice,
        }
      }

      lastErrorMsg =
        payload.error?.message || `Gemini API 오류 (HTTP ${response.status})`
      this.logger.warn(
        `[GeminiClient] ${candidateModel} HTTP ${response.status}: ${lastErrorMsg}`,
      )
      this.recordModelFailure(candidateModel, response.status, lastErrorMsg)
      if (idx === 0) {
        primaryFailure = { status: response.status, message: lastErrorMsg }
      }
      if (
        response.status !== 503 &&
        response.status !== 429 &&
        response.status !== 404 &&
        response.status !== 500 &&
        response.status !== 504
      ) {
        break
      }
    }

    this.logger.error(`[GeminiClient] 모든 후보 모델 호출 실패: ${lastErrorMsg}`)
    throw new Error(lastErrorMsg)
  }

  /**
   * Gemini Function Calling 기반 멀티스텝 AI 에이전트 루프 실행기.
   */
  async runAgentToolLoop(params: {
    systemInstruction: string
    userPrompt: string
    tools: GeminiToolDeclaration[]
    executeTool: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<Record<string, unknown>>
    maxIterations?: number
    preferredModel?: string | null
  }): Promise<{
    finalAnswer: string
    modelName: string
    requestedModel: string
    fallbackNotice: string | null
    toolLogs: Array<{
      toolName: string
      args: Record<string, unknown>
      output: Record<string, unknown>
      durationMs: number
    }>
  }> {
    const apiKey = this.resolveApiKey()
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY가 설정되지 않았습니다.')
    }

    const chain = this.getFailoverModelChain(params.preferredModel)
    const requestedModel = chain[0]
    let activeModel = requestedModel
    let fallbackNotice: string | null = null
    const maxSteps = params.maxIterations ?? 5

    const contents: GeminiContent[] = [
      { role: 'user', parts: [{ text: params.userPrompt }] },
    ]
    const toolLogs: Array<{
      toolName: string
      args: Record<string, unknown>
      output: Record<string, unknown>
      durationMs: number
    }> = []

    for (let stepIdx = 0; stepIdx < maxSteps; stepIdx += 1) {
      let payload: GeminiApiResponse | null = null
      let lastErr = 'Gemini Agent 호출 실패'
      let stepPrimaryFailure: { status: number; message: string } | null = null

      for (let idx = 0; idx < chain.length; idx += 1) {
        const candidateModel = chain[idx]
        const cooldown =
          idx < chain.length - 1 ? this.getModelCooldown(candidateModel) : null
        if (cooldown) {
          if (idx === 0) {
            stepPrimaryFailure = cooldown
          }
          lastErr = cooldown.message
          continue
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidateModel)}:generateContent?key=${encodeURIComponent(apiKey)}`
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: params.systemInstruction }],
            },
            contents,
            tools: [{ functionDeclarations: params.tools }],
            generationConfig: { temperature: 0.1 },
          }),
        })
        const jsonBody = (await response.json()) as GeminiApiResponse
        if (response.ok && !jsonBody.error) {
          this.modelCooldownUntil.delete(candidateModel)
          payload = jsonBody
          activeModel = candidateModel
          if (idx > 0 && stepPrimaryFailure && !fallbackNotice) {
            fallbackNotice = formatFallbackNotice(
              requestedModel,
              candidateModel,
              stepPrimaryFailure.status,
              stepPrimaryFailure.message,
            )
          }
          break
        }
        lastErr =
          jsonBody.error?.message || `Gemini Agent 호출 실패 (${response.status})`
        this.recordModelFailure(candidateModel, response.status, lastErr)
        if (idx === 0) {
          stepPrimaryFailure = { status: response.status, message: lastErr }
        }
        if (
          response.status !== 503 &&
          response.status !== 429 &&
          response.status !== 404
        ) {
          break
        }
      }

      if (!payload) {
        throw new Error(lastErr)
      }

      const modelParts = payload.candidates?.[0]?.content?.parts ?? []
      const functionCalls = modelParts
        .map((part) => part.functionCall)
        .filter((call): call is GeminiFunctionCall => Boolean(call))

      if (functionCalls.length === 0) {
        const finalAnswer = modelParts
          .filter((part) => !part.thought)
          .map((part) => part.text ?? '')
          .join('')
          .trim()
        return {
          finalAnswer,
          modelName: activeModel,
          requestedModel,
          fallbackNotice,
          toolLogs,
        }
      }

      contents.push({ role: 'model', parts: modelParts })

      const responseParts: GeminiPart[] = []
      for (const call of functionCalls) {
        const startedAt = Date.now()
        const output = await params.executeTool(call.name, call.args ?? {})
        const durationMs = Date.now() - startedAt
        toolLogs.push({
          toolName: call.name,
          args: call.args ?? {},
          output,
          durationMs,
        })
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: output,
          },
        })
      }

      contents.push({ role: 'user', parts: responseParts })
    }

    return {
      finalAnswer:
        '도구 호출 최대 단계에 도달하여 수집된 검증 결과를 바탕으로 리포트를 마무리합니다.',
      modelName: activeModel,
      requestedModel,
      fallbackNotice,
      toolLogs,
    }
  }

  /**
   * 배치 텍스트 임베딩 (256차원 정규화 벡터).
   * - 기밀 조항 포함 시 또는 API 키 미설정 시 로컬 결정론적 문자/어절 특징 해싱 임베딩(256차원)을 사용해
   *   기밀 유출을 원천 차단하면서도 Qdrant Dense 코사인 검색과 차원 호환성을 100% 유지한다.
   */
  async embedTexts(
    texts: string[],
    options?: { forceLocalConfidential?: boolean },
  ): Promise<{ vectors: number[][]; usedCloudEmbedding: boolean }> {
    if (texts.length === 0) {
      return { vectors: [], usedCloudEmbedding: false }
    }

    const apiKey = this.resolveApiKey()
    if (!apiKey || options?.forceLocalConfidential) {
      return {
        vectors: texts.map((txt) => computeLocalFeatureVector256(txt)),
        usedCloudEmbedding: false,
      }
    }

    const embedModel = this.getEmbeddingModelName()
    const fullModelName = embedModel.startsWith('models/')
      ? embedModel
      : `models/${embedModel}`
    const url = `https://generativelanguage.googleapis.com/v1beta/${fullModelName}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`

    const results: number[][] = []
    const batchSize = 50

    try {
      for (let offset = 0; offset < texts.length; offset += batchSize) {
        const slice = texts.slice(offset, offset + batchSize)
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: slice.map((txt) => ({
              model: fullModelName,
              content: { parts: [{ text: txt.slice(0, 6000) }] },
              outputDimensionality: VECTOR_DIMENSION,
            })),
          }),
        })
        if (!response.ok) {
          throw new Error(`Embedding HTTP ${response.status}`)
        }
        const data = (await response.json()) as GeminiBatchEmbedResponse
        const batchVectors = (data.embeddings ?? []).map((entry, idx) =>
          entry.values && entry.values.length === VECTOR_DIMENSION
            ? l2Normalize(entry.values)
            : computeLocalFeatureVector256(slice[idx]),
        )
        results.push(...batchVectors)
      }
      return { vectors: results, usedCloudEmbedding: true }
    } catch {
      return {
        vectors: texts.map((txt) => computeLocalFeatureVector256(txt)),
        usedCloudEmbedding: false,
      }
    }
  }
}

/**
 * 한국어·영문·숫자 조항(제N조)·연도에 강건한 256차원 결정론적 Feature Hashing(Signed Random Projection) 벡터.
 */
export function computeLocalFeatureVector256(text: string): number[] {
  const vec = new Float64Array(VECTOR_DIMENSION)
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!normalized) {
    vec[0] = 1
    return Array.from(vec)
  }

  const tokens = normalized.split(' ')
  for (const token of tokens) {
    if (!token) continue
    // 어절 전체 가중치 (고유명사·조항번호 강조)
    accumulateHashFeature(vec, `w:${token}`, 2.2)

    // 한국어 조사 결합에 강건하도록 2-gram / 3-gram 문자 특징 추출
    for (let pos = 0; pos + 2 <= token.length; pos += 1) {
      accumulateHashFeature(vec, `c2:${token.slice(pos, pos + 2)}`, 1.0)
    }
    for (let pos = 0; pos + 3 <= token.length; pos += 1) {
      accumulateHashFeature(vec, `c3:${token.slice(pos, pos + 3)}`, 1.3)
    }
  }

  return l2Normalize(Array.from(vec))
}

function accumulateHashFeature(
  vec: Float64Array,
  feature: string,
  weight: number,
): void {
  let hashOne = 2166136261
  let hashTwo = 16777619
  for (let idx = 0; idx < feature.length; idx += 1) {
    const code = feature.charCodeAt(idx)
    hashOne ^= code
    hashOne = Math.imul(hashOne, 16777619)
    hashTwo ^= code
    hashTwo = Math.imul(hashTwo, 2166136261)
  }
  const bucket = (hashOne >>> 0) % VECTOR_DIMENSION
  const sign = (hashTwo & 1) === 0 ? 1 : -1
  vec[bucket] += sign * weight
}

function l2Normalize(values: number[]): number[] {
  let sumSq = 0
  for (const val of values) sumSq += val * val
  if (sumSq === 0) return values
  const norm = Math.sqrt(sumSq)
  return values.map((val) => Number((val / norm).toFixed(6)))
}
