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
  if (statusCode === 503) {
    return `선택한 ${requestedModel} 모델의 요청 혼잡(503)으로 ${actualModel} 모델로 자동 전환하여 응답했습니다.`
  }
  if (statusCode === 404) {
    return `선택한 모델(${requestedModel})을 찾을 수 없어 ${actualModel} 모델로 응답했습니다.`
  }
  return `선택한 ${requestedModel} 모델 오류(${formatGeminiErrorForUser(rawErrorMessage, statusCode)})로 ${actualModel} 모델로 자동 전환했습니다.`
}

/**
 * Google Gemini API 원문 에러(영문)를 사용자가 즉시 원인과 조치 방법을 알 수 있는 한국어 안내문으로 변환한다.
 */
export function formatGeminiErrorForUser(
  rawErrorMessage: string,
  statusCode?: number,
): string {
  const raw = (rawErrorMessage || '').trim()
  const lower = raw.toLowerCase()

  if (
    lower.includes('prepayment credits are depleted') ||
    (lower.includes('prepayment') && lower.includes('depleted'))
  ) {
    return 'AI Studio 선불 크레딧 소진 — 연결된 프로젝트의 크레딧 잔액이 0원입니다. AI Studio에서 크레딧을 충전하거나 결제가 연결되지 않은 무료(Free tier) 프로젝트의 새 API 키로 교체해 주세요.'
  }

  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    statusCode === 401
  ) {
    return '유효하지 않은 API 키 — 설정된 GEMINI_API_KEY가 잘못되었거나 만료되었습니다. 환경 설정(.env)의 API 키를 확인해 주세요.'
  }

  if (
    lower.includes('billing account') ||
    lower.includes('billing must be enabled')
  ) {
    return '결제 계정 확인 필요 — 선택한 프로젝트의 결제 상태에 문제가 있습니다. AI Studio 프로젝트 결제 설정을 확인하거나 무료 프로젝트 API 키로 교체해 주세요.'
  }

  const quota = readQuotaTag(raw)
  if (quota) {
    const modelPart = quota.model ? `${quota.model} 모델의 ` : ''
    const tierPart = quota.freeTier ? '무료 등급 ' : ''
    const retryPart =
      quota.retryDelaySec !== null
        ? `${quota.retryDelaySec}초 뒤 다시 시도하거나`
        : '잠시 후 다시 시도하거나'
    if (quota.limit === 0) {
      return `무료 등급 미지원 모델/기능 — ${modelPart || '선택한 모델(또는 검색 기능)의 '}${tierPart}할당량이 0입니다. 이 키로는 기다려도 호출되지 않으니 Flash 계열 모델을 선택하거나 AI Studio 결제를 연동해 주세요.`
    }
    if (quota.searchQuota) {
      return `구글 검색 그라운딩 호출 한도(할당량) 초과 — ${tierPart}검색 도구 한도${quota.limit !== null ? `(${quota.limit}회)` : ''}에 도달했습니다. ${retryPart} 검색 없이 생성해 주세요.`
    }
    if (quota.scope === 'DAY') {
      return `일일 호출 한도(할당량) 초과 — ${modelPart}${tierPart}하루 요청 한도${quota.limit !== null ? `(${quota.limit}회)` : ''}를 모두 썼습니다. 몇 분 기다려도 풀리지 않으며, 태평양 시간 자정(한국 시간 오후 4~5시)에 초기화됩니다. 다른 모델을 선택하거나 AI Studio 결제를 연동해 주세요.`
    }
    if (quota.scope === 'MINUTE') {
      const unit = quota.tokenQuota ? '입력 토큰' : '요청'
      return `분당 ${unit} 호출 한도(할당량) 초과 — ${modelPart}${tierPart}분당 ${unit} 한도${quota.limit !== null ? `(${quota.limit.toLocaleString('ko-KR')}${quota.tokenQuota ? '토큰' : '회'})` : ''}에 도달했습니다. ${retryPart} 다른 모델을 선택해 주세요.${quota.tokenQuota ? ' 입력 원문을 줄여도 도움이 됩니다.' : ''}`
    }
    return `API 호출 한도(할당량) 초과 — ${modelPart}${tierPart}호출 한도에 도달했습니다. ${retryPart} AI Studio에서 사용량(Rate Limit)을 확인해 주세요.`
  }

  if (
    lower.includes('limit: 0') &&
    (lower.includes('free_tier') || lower.includes('free tier'))
  ) {
    return '무료 등급 미지원 모델/기능 — 현재 무료(Free tier) API 키에서는 할당량이 0입니다. Flash 모델을 선택하거나 AI Studio 결제를 연동해 주세요.'
  }

  if (
    lower.includes('exceeded your current quota') ||
    lower.includes('quota exceeded') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    statusCode === 429
  ) {
    return 'API 호출 한도(할당량) 초과 — 분당 또는 일일 호출 한도에 도달했습니다. 잠시 후 다시 시도하거나 AI Studio에서 사용량(Rate Limit)을 확인해 주세요.'
  }

  if (
    lower.includes('experiencing high demand') ||
    lower.includes('overloaded') ||
    lower.includes('service unavailable') ||
    statusCode === 503
  ) {
    return 'Google AI 서버 일시 혼잡(503) — 현재 Gemini 모델에 요청이 몰려 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.'
  }

  if (
    lower.includes('timeout:') ||
    lower.includes('시간 초과') ||
    lower.includes('aborted') ||
    statusCode === 499 ||
    statusCode === 504
  ) {
    return 'AI 응답 시간 초과 — 입력 분량이 길거나 모델 응답이 지연되었습니다. 원문을 줄이거나 빠른 모델(Gemini 3.5 Flash)로 다시 시도해 주세요.'
  }

  if (
    lower.includes('max_tokens') ||
    lower.includes('json_truncated') ||
    lower.includes('구조화 응답 절단') ||
    statusCode === 422
  ) {
    return 'AI 응답 길이 한도 초과 — 생성 결과가 길어 중간에 잘렸습니다. 범위를 나누거나 다시 시도해 주세요.'
  }

  if (
    lower.includes('no longer available') ||
    lower.includes('not found') ||
    statusCode === 404
  ) {
    return '지원 종료 또는 없는 모델(404) — 요청한 모델을 사용할 수 없습니다. 기본 모델(Gemini 3.5 Flash)로 변경해 주세요.'
  }

  if (
    lower.includes('permission denied') ||
    lower.includes('caller does not have permission') ||
    statusCode === 403
  ) {
    return 'API 접근 권한 거부(403) — 현재 API 키에 해당 모델 또는 기능 호출 권한이 없습니다. AI Studio 프로젝트 설정을 확인해 주세요.'
  }

  return raw || 'Gemini API 호출 중 알 수 없는 오류가 발생했습니다.'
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

interface GeminiGroundingChunk {
  web?: {
    uri?: string
    title?: string
  }
}

interface GeminiApiResponse {
  candidates?: Array<{
    finishReason?: string
    content?: {
      role?: string
      parts?: GeminiPart[]
    }
    groundingMetadata?: {
      groundingChunks?: GeminiGroundingChunk[]
      webSearchQueries?: string[]
    }
  }>
  error?: GeminiApiError
}

interface GeminiApiError {
  code?: number
  message?: string
  status?: string
  details?: Array<Record<string, unknown>>
}

/**
 * 429 RESOURCE_EXHAUSTED 응답에서 "어떤 한도가 몇으로, 어느 모델에서" 막혔는지 뽑아낸 정보.
 * 영문 원문은 길고 핵심(limit·model·metric)이 뒤쪽에 있어 잘리면 원인 구분이 불가능하므로 구조화해 보존한다.
 */
export interface GeminiQuotaInfo {
  /** DAY: 일일 한도, MINUTE: 분당 한도, UNKNOWN: 구분 불가 */
  scope: 'DAY' | 'MINUTE' | 'UNKNOWN'
  freeTier: boolean
  limit: number | null
  model: string | null
  /** 요청 수가 아니라 입력 토큰 한도에 걸린 경우 */
  tokenQuota: boolean
  /** 구글 검색 그라운딩 도구 자체 한도에 걸린 경우 */
  searchQuota: boolean
  retryDelaySec: number | null
}

const QUOTA_TAG_PREFIX = '[quota '

function parseRetryDelaySeconds(raw: unknown): number | null {
  if (typeof raw !== 'string') return null
  const match = /^([\d.]+)s$/.exec(raw.trim())
  if (!match) return null
  const seconds = Math.ceil(Number(match[1]))
  return Number.isFinite(seconds) ? seconds : null
}

/**
 * Google API 오류 본문(details의 QuotaFailure·RetryInfo 또는 message 문구)에서 할당량 정보를 구조화한다.
 * 할당량 단서가 하나도 없으면 null.
 */
export function parseGeminiQuotaInfo(
  error: GeminiApiError | null | undefined,
): GeminiQuotaInfo | null {
  if (!error) return null
  const message = error.message ?? ''
  const details = Array.isArray(error.details) ? error.details : []

  const metricTexts: string[] = []
  let limit: number | null = null
  let model: string | null = null
  let retryDelaySec: number | null = null

  for (const detail of details) {
    const typeName = String(detail['@type'] ?? '')
    if (typeName.endsWith('google.rpc.QuotaFailure')) {
      const violations = Array.isArray(detail.violations)
        ? (detail.violations as Array<Record<string, unknown>>)
        : []
      for (const violation of violations) {
        metricTexts.push(
          `${String(violation.quotaMetric ?? '')} ${String(violation.quotaId ?? '')}`,
        )
        const dims = violation.quotaDimensions as
          | Record<string, unknown>
          | undefined
        if (!model && typeof dims?.model === 'string') model = dims.model
        if (limit === null && violation.quotaValue !== undefined) {
          const parsedLimit = Number(violation.quotaValue)
          if (Number.isFinite(parsedLimit)) limit = parsedLimit
        }
      }
    } else if (typeName.endsWith('google.rpc.RetryInfo')) {
      retryDelaySec = parseRetryDelaySeconds(detail.retryDelay)
    }
  }

  const metricInMessage = /quota exceeded for metric:\s*([^,\n]+)/i.exec(message)
  if (metricInMessage) metricTexts.push(metricInMessage[1])
  const limitInMessage = /limit:\s*(\d+)/i.exec(message)
  if (limit === null && limitInMessage) limit = Number(limitInMessage[1])
  const modelInMessage = /model:\s*([a-z0-9._-]+)/i.exec(message)
  if (!model && modelInMessage) model = modelInMessage[1]
  const retryInMessage = /retry in\s*([\d.]+)\s*s/i.exec(message)
  if (retryDelaySec === null && retryInMessage) {
    retryDelaySec = Math.ceil(Number(retryInMessage[1]))
  }

  if (metricTexts.length === 0 && limit === null && retryDelaySec === null) {
    return null
  }

  const metricBlob = metricTexts.join(' ').toLowerCase()
  const scope: GeminiQuotaInfo['scope'] =
    /perday|per_day|requests_per_day|daily/.test(metricBlob)
      ? 'DAY'
      : /perminute|per_minute|per minute/.test(metricBlob)
        ? 'MINUTE'
        : 'UNKNOWN'

  return {
    scope,
    freeTier: /free_tier|freetier|free tier/.test(metricBlob),
    limit,
    model,
    tokenQuota: /token/.test(metricBlob),
    searchQuota: /search|grounding/.test(metricBlob),
    retryDelaySec,
  }
}

/** 할당량 정보를 오류 문자열 끝에 붙이는 기계 판독용 태그(쿨다운 캐시·사용자 안내문 변환에 그대로 실려 간다) */
function formatQuotaTag(info: GeminiQuotaInfo): string {
  return `${QUOTA_TAG_PREFIX}scope=${info.scope} tier=${info.freeTier ? 'FREE' : 'PAID'} limit=${info.limit ?? '?'} model=${info.model ?? '?'} tokens=${info.tokenQuota ? 1 : 0} search=${info.searchQuota ? 1 : 0} retry=${info.retryDelaySec ?? '?'}]`
}

function readQuotaTag(raw: string): GeminiQuotaInfo | null {
  const start = raw.lastIndexOf(QUOTA_TAG_PREFIX)
  if (start < 0) return null
  const body = raw.slice(start + QUOTA_TAG_PREFIX.length).replace(/\].*$/s, '')
  const fields = new Map(
    body.split(/\s+/).map((pair) => {
      const eq = pair.indexOf('=')
      return [pair.slice(0, eq), pair.slice(eq + 1)] as const
    }),
  )
  const scope = fields.get('scope')
  const limitRaw = fields.get('limit')
  const retryRaw = fields.get('retry')
  const modelRaw = fields.get('model')
  return {
    scope: scope === 'DAY' || scope === 'MINUTE' ? scope : 'UNKNOWN',
    freeTier: fields.get('tier') === 'FREE',
    limit: limitRaw && limitRaw !== '?' ? Number(limitRaw) : null,
    model: modelRaw && modelRaw !== '?' ? modelRaw : null,
    tokenQuota: fields.get('tokens') === '1',
    searchQuota: fields.get('search') === '1',
    retryDelaySec: retryRaw && retryRaw !== '?' ? Number(retryRaw) : null,
  }
}

/**
 * generateTextOrJson이 모든 후보 모델에서 실패했을 때 던지는 오류.
 * message는 사용자용 한국어 안내문이고, 호출부는 quotaOrBilling으로 "다시 쏴도 소용없는 실패"인지 판단한다.
 */
export class GeminiCallError extends Error {
  constructor(
    message: string,
    readonly statusCode: number | undefined,
    readonly quotaOrBilling: boolean,
  ) {
    super(message)
    this.name = 'GeminiCallError'
  }
}

export function isGeminiQuotaOrBillingError(error: unknown): boolean {
  return error instanceof GeminiCallError && error.quotaOrBilling
}

function isQuotaOrBillingFailure(
  statusCode: number | undefined,
  rawErrorMessage: string,
): boolean {
  const lower = rawErrorMessage.toLowerCase()
  return (
    statusCode === 429 ||
    statusCode === 402 ||
    lower.includes('prepayment credits are depleted') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('billing account')
  )
}

export interface GeminiGroundingSource {
  title: string
  uri: string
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
  /**
   * google_search 도구와 responseMimeType('application/json') 동시 사용을 거부(HTTP 400)한 모델 기록.
   * 해당 모델에서는 불필요한 400 왕복 없이 곧장 검색 + 텍스트 JSON 모드로 호출한다.
   */
  private readonly searchWithJsonSchemaUnsupportedModels = new Set<string>()
  /**
   * 무료 등급(Free tier) 키 등에서 google_search 그라운딩 도구 할당량이 429/403으로 거절된 경우
   * 일정 시간 동안 검색 도구를 자동으로 생략하고 일반 생성으로 곧바로 진행한다.
   */
  private googleSearchQuotaCooldownUntil = 0
  private lastResolvedApiKey: string | null = null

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
    const quota = status === 429 ? readQuotaTag(message) : null
    if (quota?.scope === 'DAY' && quota.model === modelId) {
      // 일일 한도는 몇 분 안에 풀리지 않는다: 같은 모델을 계속 두드려 실패 왕복·남은 한도를 낭비하지 않게 길게 막는다
      this.modelCooldownUntil.set(modelId, {
        status,
        message,
        until: Date.now() + 60 * 60_000,
      })
    } else if (
      status === 404 ||
      (status === 429 &&
        (message.includes('limit: 0') || quota?.limit === 0))
    ) {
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
   * 서버 재시작 없이도 .env 또는 env.development에 변경된 GEMINI_API_KEY를 즉시 감지한다.
   * API 키가 교체되면 이전 키에서 기록된 모델/검색 쿨다운 캐시도 함께 초기화한다.
   */
  resolveApiKey(): string | null {
    const applyResolved = (nextKey: string): string => {
      if (this.lastResolvedApiKey && this.lastResolvedApiKey !== nextKey) {
        this.modelCooldownUntil.clear()
        this.googleSearchQuotaCooldownUntil = 0
      }
      this.lastResolvedApiKey = nextKey
      process.env.GEMINI_API_KEY = nextKey
      return nextKey
    }

    if (process.env.NODE_ENV === 'test') {
      const testEnvKey =
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_API_KEY?.trim() ||
        ''
      if (testEnvKey) return applyResolved(testEnvKey)
    }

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
            return applyResolved(fromFile)
          }
        }
      } catch {
        // 환경 파일 파싱 실패 시 다음 경로 시도
      }
    }

    const direct =
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      ''
    return direct ? applyResolved(direct) : null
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
        'gemini-3.5-flash',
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
    /**
     * 내부 사고(Thinking) 깊이:
     * - 'LOW'(기본): 단답형 폼 추출용 빠른 응답
     * - 'AUTO': 장문 역사 서술·전기 작성용 — thinkingConfig 강제를 해제해 제미나이 웹처럼 모델 기본 추론 깊이를 모두 사용
     */
    thinkingLevel?: 'LOW' | 'AUTO'
    /**
     * Google Search Grounding 연동 여부 — 활성화 시 실시간 웹·사료·백과 검색을 근거로 삼아 세부 사실을 보강한다.
     */
    useGoogleSearch?: boolean
  }): Promise<{
    text: string
    modelName: string
    requestedModel: string
    fallbackNotice: string | null
    groundingSources: GeminiGroundingSource[]
    /** 검색을 하고도 출처 목록을 빠뜨린 답이 있어, 검색했는지는 이것으로 본다 */
    searchedWeb: boolean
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

    const effectiveThinking = params.thinkingLevel ?? 'LOW'
    const defaultMaxTokens = params.responseJsonSchema
      ? effectiveThinking === 'AUTO'
        ? 32768
        : 16384
      : 8192
    const baseGenerationConfig: Record<string, unknown> = {
      temperature: params.temperature ?? 0.1,
      maxOutputTokens: params.maxOutputTokens ?? defaultMaxTokens,
    }
    const schemaGenerationConfig: Record<string, unknown> = {
      ...baseGenerationConfig,
    }
    if (params.responseJsonSchema) {
      schemaGenerationConfig.responseMimeType = 'application/json'
      schemaGenerationConfig.responseSchema = params.responseJsonSchema
      if (effectiveThinking === 'LOW') {
        // 구조화 폼 추출 시 과도한 내부 사고(Chain-of-Thought)로 인한 30~45초 지연·출력 토큰 고갈 방지
        schemaGenerationConfig.thinkingConfig = { thinkingLevel: 'LOW' }
      }
    }

    const extractGroundingSources = (
      chunks: GeminiGroundingChunk[] | undefined,
    ): GeminiGroundingSource[] => {
      if (!chunks || chunks.length === 0) return []
      const seenUris = new Set<string>()
      const sources: GeminiGroundingSource[] = []
      for (const chunk of chunks) {
        const uri = chunk.web?.uri?.trim()
        if (!uri || seenUris.has(uri)) continue
        seenUris.add(uri)
        sources.push({
          title: chunk.web?.title?.trim() || uri,
          uri,
        })
        if (sources.length >= 6) break
      }
      return sources
    }

    const sendGenerateRequest = async (
      candidateModel: string,
      requestBody: Record<string, unknown>,
      attemptTimeoutMs: number,
    ): Promise<{ response: Response; payload: GeminiApiResponse }> => {
      const controller = new AbortController()
      const timeoutHandle = setTimeout(() => {
        controller.abort()
      }, attemptTimeoutMs)
      if (typeof timeoutHandle.unref === 'function') {
        timeoutHandle.unref()
      }
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidateModel)}:generateContent?key=${encodeURIComponent(apiKey)}`
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(requestBody),
        })
        const payload = (await response.json()) as GeminiApiResponse
        return { response, payload }
      } catch (fetchErr) {
        const isAbort =
          fetchErr instanceof Error &&
          (fetchErr.name === 'AbortError' || controller.signal.aborted)
        const wrappedError = new Error(
          isAbort
            ? `TIMEOUT: ${candidateModel} 응답 시간 초과 (${Math.round(attemptTimeoutMs / 1000)}s)`
            : fetchErr instanceof Error
              ? fetchErr.message
              : String(fetchErr),
        )
        ;(wrappedError as Error & { isAbort?: boolean }).isAbort = isAbort
        throw wrappedError
      } finally {
        clearTimeout(timeoutHandle)
      }
    }

    const chain = this.getFailoverModelChain(params.preferredModel)
    const requestedModel = chain[0]
    let primaryFailure: { status: number; message: string } | null = null
    let lastErrorMsg = 'Gemini API 호출 실패'
    let lastErrorStatus: number | undefined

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
        lastErrorStatus = cooldown.status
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

      let response: Response
      let payload: GeminiApiResponse
      try {
        const searchAllowed =
          Boolean(params.useGoogleSearch) &&
          this.googleSearchQuotaCooldownUntil <= Date.now()
        const canTrySearchWithSchema =
          searchAllowed &&
          (!params.responseJsonSchema ||
            !this.searchWithJsonSchemaUnsupportedModels.has(candidateModel))
        let usedSearchTool = false

        if (canTrySearchWithSchema) {
          usedSearchTool = true
          const firstAttempt = await sendGenerateRequest(
            candidateModel,
            {
              systemInstruction: {
                parts: [{ text: params.systemInstruction }],
              },
              contents: [{ role: 'user', parts: userParts }],
              tools: [{ google_search: {} }],
              generationConfig: schemaGenerationConfig,
            },
            attemptTimeoutMs,
          )
          response = firstAttempt.response
          payload = firstAttempt.payload

          // 일부 모델 버전은 tools(google_search)와 responseMimeType('application/json') 동시 지정을 400으로 거부한다
          if (response.status === 400 && params.responseJsonSchema) {
            this.searchWithJsonSchemaUnsupportedModels.add(candidateModel)
          }
        } else if (searchAllowed && params.responseJsonSchema) {
          response = new Response(null, { status: 400 })
          payload = {}
        } else {
          const normalAttempt = await sendGenerateRequest(
            candidateModel,
            {
              systemInstruction: {
                parts: [{ text: params.systemInstruction }],
              },
              contents: [{ role: 'user', parts: userParts }],
              generationConfig: schemaGenerationConfig,
            },
            attemptTimeoutMs,
          )
          response = normalAttempt.response
          payload = normalAttempt.payload
        }

        // google_search + JSON 스키마 동시 사용이 400으로 거부된 경우:
        // 1차로 google_search를 유지한 채 순수 JSON 텍스트 출력으로 시도하고, JSON이 아니면 스키마 전용으로 안전 복귀한다
        if (searchAllowed && params.responseJsonSchema && response.status === 400) {
          usedSearchTool = true
          const jsonPromptInstruction = `${params.systemInstruction}\n\n[출력 형식 절대 규칙]\n반드시 설명 문구나 마크다운 없이 다음 JSON 스키마를 만족하는 유효한 JSON 객체 하나만 출력하십시오:\n${JSON.stringify(params.responseJsonSchema)}`
          const searchTextAttempt = await sendGenerateRequest(
            candidateModel,
            {
              systemInstruction: {
                parts: [{ text: jsonPromptInstruction }],
              },
              contents: [{ role: 'user', parts: userParts }],
              tools: [{ google_search: {} }],
              generationConfig: baseGenerationConfig,
            },
            attemptTimeoutMs,
          )
          const searchTextCandidate = searchTextAttempt.payload.candidates?.[0]
          const searchCombinedText = (searchTextCandidate?.content?.parts ?? [])
            .filter((part) => !part.thought)
            .map((part) => part.text ?? '')
            .join('')
            .trim()
          if (
            searchTextAttempt.response.ok &&
            !searchTextAttempt.payload.error &&
            isCompleteJsonText(searchCombinedText)
          ) {
            response = searchTextAttempt.response
            payload = searchTextAttempt.payload
          } else if (
            searchTextAttempt.response.status === 429 ||
            searchTextAttempt.response.status === 403
          ) {
            response = searchTextAttempt.response
            payload = searchTextAttempt.payload
          } else {
            usedSearchTool = false
            const schemaOnlyAttempt = await sendGenerateRequest(
              candidateModel,
              {
                systemInstruction: {
                  parts: [{ text: params.systemInstruction }],
                },
                contents: [{ role: 'user', parts: userParts }],
                generationConfig: schemaGenerationConfig,
              },
              attemptTimeoutMs,
            )
            response = schemaOnlyAttempt.response
            payload = schemaOnlyAttempt.payload
          }
        }

        // 무료 등급 키 등에서 google_search 도구 자체의 할당량이 429/403으로 거절된 경우:
        // 모델 자체의 유료 전용(limit: 0 + model 명시) 에러가 아니라면 google_search를 빼고 동일 모델로 즉시 재시도한다.
        if (
          usedSearchTool &&
          (response.status === 429 || response.status === 403)
        ) {
          const errText = payload.error?.message ?? ''
          const isModelPaidOnlyZeroLimit =
            errText.includes('limit: 0') &&
            errText.includes(`model: ${candidateModel}`)
          const isPrepaymentDepleted = errText
            .toLowerCase()
            .includes('prepayment credits are depleted')
          // 검색 도구가 아니라 모델 생성 요청·토큰 한도에 걸린 것이 확인되면 검색을 빼도 똑같이 막히므로 재전송하지 않는다
          const rejectedQuota =
            response.status === 429 ? parseGeminiQuotaInfo(payload.error) : null
          const isGenerationQuota = Boolean(
            rejectedQuota && !rejectedQuota.searchQuota,
          )

          if (
            !isModelPaidOnlyZeroLimit &&
            !isPrepaymentDepleted &&
            !isGenerationQuota
          ) {
            const withoutSearchAttempt = await sendGenerateRequest(
              candidateModel,
              {
                systemInstruction: {
                  parts: [{ text: params.systemInstruction }],
                },
                contents: [{ role: 'user', parts: userParts }],
                generationConfig: schemaGenerationConfig,
              },
              attemptTimeoutMs,
            )
            if (
              withoutSearchAttempt.response.ok &&
              !withoutSearchAttempt.payload.error
            ) {
              this.googleSearchQuotaCooldownUntil = Date.now() + 5 * 60_000
              this.logger.warn(
                `[GeminiClient] ${candidateModel} google_search 그라운딩 할당량 제한(${response.status}) → 5분간 검색 도구를 생략하고 일반 생성으로 폴백`,
              )
            }
            response = withoutSearchAttempt.response
            payload = withoutSearchAttempt.payload
          }
        }
      } catch (fetchErr) {
        const isAbort = Boolean(
          (fetchErr as Error & { isAbort?: boolean })?.isAbort,
        )
        lastErrorMsg =
          fetchErr instanceof Error ? fetchErr.message : String(fetchErr)
        lastErrorStatus = isAbort ? 499 : 503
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
        throw new Error(formatGeminiErrorForUser(lastErrorMsg, lastErrorStatus))
      }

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
        const groundingSources = extractGroundingSources(
          firstCandidate?.groundingMetadata?.groundingChunks,
        )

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
          groundingSources,
          searchedWeb:
            groundingSources.length > 0 ||
            (firstCandidate?.groundingMetadata?.webSearchQueries?.length ?? 0) > 0,
        }
      }

      const quotaInfo =
        response.status === 429 ? parseGeminiQuotaInfo(payload.error) : null
      const rawMessage =
        payload.error?.message || `Gemini API 오류 (HTTP ${response.status})`
      lastErrorMsg = quotaInfo
        ? `${rawMessage} ${formatQuotaTag(quotaInfo)}`
        : rawMessage
      lastErrorStatus = response.status
      this.logger.warn(
        `[GeminiClient] ${candidateModel} HTTP ${response.status}: ${lastErrorMsg}`,
      )
      this.recordModelFailure(candidateModel, response.status, lastErrorMsg)
      if (idx === 0) {
        primaryFailure = { status: response.status, message: lastErrorMsg }
      }
      // 크레딧 소진·결제 문제나 모델과 무관한 프로젝트 단위 한도는 다음 모델로 넘어가도 똑같이 거절된다.
      // 남은 후보를 줄줄이 호출하면 실패 왕복만 늘고 다른 모델 한도까지 깎이므로 즉시 멈춘다.
      const lowerRaw = rawMessage.toLowerCase()
      const projectWideFailure =
        lowerRaw.includes('prepayment credits are depleted') ||
        lowerRaw.includes('billing account') ||
        lowerRaw.includes('billing must be enabled') ||
        Boolean(
          quotaInfo &&
            quotaInfo.limit !== null &&
            !quotaInfo.model &&
            !quotaInfo.searchQuota,
        )
      if (projectWideFailure) {
        break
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
    throw new GeminiCallError(
      formatGeminiErrorForUser(lastErrorMsg, lastErrorStatus),
      lastErrorStatus,
      isQuotaOrBillingFailure(lastErrorStatus, lastErrorMsg),
    )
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
        throw new Error(formatGeminiErrorForUser(lastErr, stepPrimaryFailure?.status))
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
