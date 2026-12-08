import { BadRequestException, Injectable, Logger } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  ResourceDepositAssistResource,
  ResourceDepositAssistStatus,
  ResourceDepositAssistType,
  ResourceDepositFormAssistRequestDto,
  ResourceDepositFormAssistResponseDto,
} from '../domain/ai-resource-deposit.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { clipToSentence } from './ai-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

const DEPOSIT_TYPES: ReadonlySet<string> = new Set([
  'COALFIELD',
  'OILFIELD',
  'GASFIELD',
  'MINE',
  'OTHER',
])
const DEPOSIT_STATUSES: ReadonlySet<string> = new Set([
  'DEVELOPING',
  'ACTIVE',
  'CLOSED',
])

const TYPE_LABEL: Record<ResourceDepositAssistType, string> = {
  COALFIELD: '탄전',
  OILFIELD: '유전',
  GASFIELD: '가스전',
  MINE: '광산',
  OTHER: '기타',
}

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    type: {
      type: 'STRING',
      enum: ['COALFIELD', 'OILFIELD', 'GASFIELD', 'MINE', 'OTHER'],
    },
    name: { type: 'STRING' },
    localName: { type: 'STRING', nullable: true },
    region: { type: 'STRING', nullable: true },
    latitude: { type: 'NUMBER', nullable: true },
    longitude: { type: 'NUMBER', nullable: true },
    isOffshore: { type: 'BOOLEAN' },
    areaSqKm: { type: 'NUMBER', nullable: true },
    status: {
      type: 'STRING',
      enum: ['DEVELOPING', 'ACTIVE', 'CLOSED'],
      nullable: true,
    },
    discoveredYear: { type: 'INTEGER', nullable: true },
    productionStartYear: { type: 'INTEGER', nullable: true },
    productionEndYear: { type: 'INTEGER', nullable: true },
    reserves: { type: 'STRING', nullable: true },
    production: { type: 'STRING', nullable: true },
    operatorName: { type: 'STRING', nullable: true },
    description: { type: 'STRING' },
    resources: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          isPrimary: { type: 'BOOLEAN' },
        },
        required: ['name', 'isPrimary'],
      },
    },
    historicalCountryName: { type: 'STRING', nullable: true },
    parentName: { type: 'STRING', nullable: true },
  },
  required: [
    'type',
    'name',
    'localName',
    'region',
    'latitude',
    'longitude',
    'isOffshore',
    'areaSqKm',
    'status',
    'discoveredYear',
    'productionStartYear',
    'productionEndYear',
    'reserves',
    'production',
    'operatorName',
    'description',
    'resources',
    'historicalCountryName',
    'parentName',
  ],
}

function tryParseJson(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed: unknown = JSON.parse(cleaned)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * 이름 비교용 — 끝에 붙은 괄호 설명(기간·유형)을 떼고, 공백·가운뎃점·괄호를 빼고 소문자로.
 * 모델이 후보 목록의 "일본 제국(1868–1947)" 표기를 그대로 돌려줘도 맞도록.
 */
function normalizeName(value: string): string {
  return value
    .replace(/\s*[(（][^()（）]*[)）]\s*$/, '')
    .toLowerCase()
    .replace(/[\s·・()（）[\]「」『』'"]/g, '')
    .trim()
}

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLength) : null
}

function cleanYear(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const year = Math.trunc(value)
  return year >= -9999 && year <= 9999 && year !== 0 ? year : null
}

function cleanNumberInRange(
  value: unknown,
  min: number,
  max: number,
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value >= min && value <= max ? value : null
}

/** 이름만 보고 유형을 짐작 — 모델이 실패했을 때의 바닥값 */
function guessTypeFromName(name: string): ResourceDepositAssistType | null {
  if (/탄전|탄광|炭田|炭鉱|coal/i.test(name)) return 'COALFIELD'
  if (/가스전|gas\s*field/i.test(name)) return 'GASFIELD'
  if (/유전|oil\s*field/i.test(name)) return 'OILFIELD'
  if (/광산|금광|은광|동광|철광|鉱山|mine/i.test(name)) return 'MINE'
  return null
}

/**
 * 자원 매장지 등록 AI 도우미 — 매장지 이름·참고 원문으로 등록 양식 초안을 만든다.
 * 저장하지 않는다: 폼이 빈 칸에 채워 보여 주고 사람이 확인해 저장한다.
 * 당대 국가·상위 매장지·자원은 DB의 후보 목록에서만 맞추고, 못 맞춘 이름은 알려 준다.
 */
@Injectable()
export class AiResourceDepositAssistService {
  private readonly logger = new Logger(AiResourceDepositAssistService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistResourceDepositForm(
    dto: ResourceDepositFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<ResourceDepositFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '매장지 이름이나 참고할 설명을 입력해 주세요.',
      )
    }
    const countryId = dto.countryId?.trim()
    if (!countryId) throw new BadRequestException('국가가 필요합니다.')

    const country = await this.prisma.country.findUnique({
      where: { id: countryId },
      select: { name: true },
    })
    if (!country) throw new BadRequestException('국가를 찾을 수 없습니다.')

    const [historicalLinks, existingDeposits, resourceDictionary] =
      await Promise.all([
        this.prisma.historicalCountryModernCountry.findMany({
          where: { modernCountryId: countryId },
          select: {
            historicalCountry: {
              select: {
                id: true,
                name: true,
                startEra: true,
                startYear: true,
                endEra: true,
                endYear: true,
              },
            },
          },
        }),
        this.prisma.resourceDeposit.findMany({
          where: {
            countryId,
            ...(dto.editingId ? { id: { not: dto.editingId } } : {}),
          },
          select: { id: true, name: true, type: true },
          orderBy: { name: 'asc' },
          take: 300,
        }),
        this.prisma.resource.findMany({
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
          take: 300,
        }),
      ])

    const historicalCandidates = historicalLinks
      .map((link) => link.historicalCountry)
      .filter(
        (historical, index, list) =>
          list.findIndex((other) => other.id === historical.id) === index,
      )

    const parsedDoc = parseStructuredDocument({
      title: dto.currentName,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-resource-deposit-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: Record<string, unknown> | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')

      const periodLabel = (
        era: string | null,
        startYear: number | null,
        endEra: string | null,
        endYear: number | null,
      ) => {
        const format = (yearEra: string | null, year: number | null) =>
          year == null ? '?' : yearEra === 'BC' ? `BC ${year}` : String(year)
        return `${format(era, startYear)}–${format(endEra, endYear)}`
      }

      const systemInstruction = [
        '당신은 세계사 아카이브 Papyrus의 자원 매장지(탄전·유전·가스전·광산) 등록 전문 어시스턴트입니다.',
        `대상 매장지는 현대 국가 "${country.name}" 영토에 있습니다. 사용자가 준 이름이나 사료를 바탕으로 등록 양식 JSON을 한국어로 정확히 작성하십시오.`,
        '필수 규칙:',
        '1. type: 매장 "지역"인 탄전은 COALFIELD, 유전은 OILFIELD, 가스전은 GASFIELD, 금속·비금속 광산은 MINE, 그 밖은 OTHER. 개별 탄광도 COALFIELD입니다.',
        '2. name에는 표준 한국어 명칭(예: 조반 탄전, 이시카리 탄전, 미이케 탄광, 가와르 유전, 사도 금광), localName에는 현지어 원문 표기(예: 常磐炭田, Ghawar)를 적으십시오.',
        '3. region에는 현대 행정구역이나 해역(예: "후쿠시마현·이바라키현", "북해 노르웨이 해역")을 적고, 해상 매장지면 isOffshore: true로 두십시오.',
        '4. latitude/longitude는 매장지 중심의 대략적인 WGS84 좌표를 소수로 적고, 확실하지 않으면 null로 두십시오.',
        '5. discoveredYear(발견), productionStartYear(채굴·상업 생산 시작), productionEndYear(폐광·생산 종료)는 서기 정수 연도로, 확인된 것만 적으십시오. 아직 생산 중이면 productionEndYear는 null, status는 ACTIVE입니다. 폐광·생산 종료면 CLOSED, 탐사·개발 단계면 DEVELOPING, 모르면 null.',
        '6. reserves(매장량)와 production(생산량)은 단위를 붙인 짧은 문구(예: "추정 약 30억 t", "최대 연 약 400만 t (1950년대)")로, 수치가 불확실하면 "약"·"추정"을 붙이고 모르면 null로 두십시오.',
        '7. operatorName에는 대표 운영 주체(기업·국영 기관)를 적으십시오. 시기마다 달랐다면 가장 대표적인 주체 하나만.',
        '8. resources에는 주요 산출 자원을 1~4개 적고 가장 중요한 하나만 isPrimary: true로 두십시오. 아래 "자원 사전"에 같은 자원이 있으면 반드시 그 이름 그대로 쓰십시오.',
        '9. historicalCountryName에는 아래 "당대 국가 후보" 중 이 매장지가 개발·전성기를 맞은 시기의 국가를 하나 골라 괄호 속 기간을 뺀 이름만(예: "일본 제국") 적고, 맞는 후보가 없으면 null로 두십시오.',
        '10. parentName에는 이 매장지가 더 큰 매장지의 일부(예: 탄전 안의 탄광)일 때 아래 "등록된 매장지" 중 상위를 골라 괄호 속 유형을 뺀 이름만 적고, 없으면 null로 두십시오.',
        '11. description은 백과사전 문체로 3~5문장, 200~450자로 쓰십시오 — 위치와 지질·매장 특성, 개발 경위와 주체, 전성기 생산 규모, 역사적 의미(관련 산업·노동·사건), 폐광 또는 현재 상황을 차례로 담고, 확실하지 않은 사실은 지어내지 마십시오.',
        '12. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null로 두십시오.',
      ].join('\n')

      const historicalLine =
        historicalCandidates.length > 0
          ? historicalCandidates
              .map(
                (historical) =>
                  `${historical.name}(${periodLabel(historical.startEra, historical.startYear, historical.endEra, historical.endYear)})`,
              )
              .join(', ')
          : '(없음)'
      const parentLine =
        existingDeposits.length > 0
          ? existingDeposits
              .map(
                (deposit) =>
                  `${deposit.name}(${TYPE_LABEL[deposit.type as ResourceDepositAssistType] ?? deposit.type})`,
              )
              .join(', ')
          : '(없음)'
      const dictionaryLine =
        resourceDictionary.length > 0
          ? resourceDictionary.map((resource) => resource.name).join(', ')
          : '(비어 있음)'

      const userPrompt = [
        `당대 국가 후보: ${historicalLine}`,
        `등록된 매장지: ${parentLine}`,
        `자원 사전: ${dictionaryLine}`,
        dto.currentType
          ? `사용자가 고른 유형(참고): ${TYPE_LABEL[dto.currentType] ?? dto.currentType}`
          : '',
        dto.currentName ? `현재 입력된 이름: ${dto.currentName}` : '',
        isBareQuery
          ? `분석 대상 매장지(검증된 지질·산업사 지식을 적극 활용하여 전체 JSON을 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          primaryTimeoutMs: 45_000,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudResponse.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson(restored)
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudResponse.modelName}) 응답 JSON 파싱 실패`
          fallbackNotice = `AI 모델(${cloudResponse.modelName}) 응답 파싱에 실패했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(
          `[assistResourceDepositForm] Gemini 호출 실패: ${errorDetail}`,
        )
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    } else if (parsedDoc.containsSecretClause) {
      errorDetail = '보안 표지가 있는 문서라 외부 AI 호출을 막았습니다.'
      fallbackNotice = errorDetail
    } else {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
      fallbackNotice = errorDetail
    }

    const name =
      cleanString(rawJson?.name, 150) ??
      cleanString(dto.currentName, 150) ??
      parsedDoc.documentTitle.slice(0, 150)

    const rawType = typeof rawJson?.type === 'string' ? rawJson.type : ''
    const type: ResourceDepositAssistType = DEPOSIT_TYPES.has(rawType)
      ? (rawType as ResourceDepositAssistType)
      : (guessTypeFromName(name) ?? dto.currentType ?? 'OTHER')

    const discoveredYear = cleanYear(rawJson?.discoveredYear)
    const productionStartYear = cleanYear(rawJson?.productionStartYear)
    let productionEndYear = cleanYear(rawJson?.productionEndYear)
    if (
      productionStartYear != null &&
      productionEndYear != null &&
      productionEndYear < productionStartYear
    ) {
      productionEndYear = null
    }

    const rawStatus = typeof rawJson?.status === 'string' ? rawJson.status : ''
    let status: ResourceDepositAssistStatus | null = DEPOSIT_STATUSES.has(
      rawStatus,
    )
      ? (rawStatus as ResourceDepositAssistStatus)
      : null
    // 종료 연도가 있는데 운영 중이라고 하면 종료 쪽을 믿는다
    if (productionEndYear != null && status === 'ACTIVE') status = 'CLOSED'

    const latitude = cleanNumberInRange(rawJson?.latitude, -90, 90)
    const longitude = cleanNumberInRange(rawJson?.longitude, -180, 180)
    const hasCoords = latitude != null && longitude != null

    const unmatchedNotes: string[] = []

    // 자원 — 사전에 있으면 ID를 붙이고, 이름 중복·주 자원 중복은 정리
    const dictionaryByName = new Map(
      resourceDictionary.map((resource) => [
        normalizeName(resource.name),
        resource,
      ]),
    )
    const resources: ResourceDepositAssistResource[] = []
    const seenResource = new Set<string>()
    const rawResources = Array.isArray(rawJson?.resources)
      ? (rawJson.resources as unknown[])
      : []
    for (const entry of rawResources.slice(0, 6)) {
      if (!entry || typeof entry !== 'object') continue
      const record = entry as Record<string, unknown>
      const resourceName = cleanString(record.name, 100)
      if (!resourceName) continue
      const key = normalizeName(resourceName)
      if (seenResource.has(key)) continue
      seenResource.add(key)
      const known = dictionaryByName.get(key)
      resources.push({
        name: known?.name ?? resourceName,
        isPrimary: record.isPrimary === true,
        resourceId: known?.id ?? null,
      })
    }
    const primaryIndex = resources.findIndex((resource) => resource.isPrimary)
    resources.forEach((resource, index) => {
      resource.isPrimary = index === (primaryIndex >= 0 ? primaryIndex : 0)
    })

    // 당대 국가 — 이 국가에 연결된 후보 안에서만
    const historicalName = cleanString(rawJson?.historicalCountryName, 100)
    const matchedHistorical = historicalName
      ? historicalCandidates.find(
          (historical) =>
            normalizeName(historical.name) === normalizeName(historicalName),
        )
      : undefined
    if (historicalName && !matchedHistorical) {
      unmatchedNotes.push(
        `당대 국가 "${historicalName}"는 ${country.name}에 연결된 역사 국가가 아니어서 비워 두었습니다.`,
      )
    }

    // 상위 매장지 — 같은 국가에 이미 있는 것만
    const parentName = cleanString(rawJson?.parentName, 150)
    const matchedParent =
      parentName && normalizeName(parentName) !== normalizeName(name)
        ? existingDeposits.find(
            (deposit) =>
              normalizeName(deposit.name) === normalizeName(parentName),
          )
        : undefined
    if (
      parentName &&
      !matchedParent &&
      normalizeName(parentName) !== normalizeName(name)
    ) {
      unmatchedNotes.push(
        `상위 매장지 "${parentName}"가 아직 등록되어 있지 않아 비워 두었습니다.`,
      )
    }

    const latencyMs = Date.now() - startedAt
    const diagnostics: string[] = [`처리 모델: ${modelName} (${latencyMs}ms)`]
    if (fallbackNotice) diagnostics.push(fallbackNotice)
    if (errorDetail) diagnostics.push(`오류 상세: ${errorDetail}`)
    diagnostics.push(...unmatchedNotes)
    if (hasCoords) diagnostics.push('좌표는 AI 추정값입니다 — 지도에서 확인하세요.')

    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: rawJson ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: errorDetail
        ? `[자원 매장지 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[자원 매장지 도우미] ${country.name} · ${name} (${TYPE_LABEL[type]})`,
    })

    return {
      type,
      name,
      localName: cleanString(rawJson?.localName, 150),
      region: cleanString(rawJson?.region, 150),
      latitude: hasCoords ? latitude : null,
      longitude: hasCoords ? longitude : null,
      isOffshore: rawJson?.isOffshore === true,
      areaSqKm: cleanNumberInRange(rawJson?.areaSqKm, 0, 10_000_000),
      status,
      discoveredYear,
      productionStartYear,
      productionEndYear,
      reserves: cleanString(rawJson?.reserves, 120),
      production: cleanString(rawJson?.production, 120),
      operatorName: cleanString(rawJson?.operatorName, 150),
      description: clipToSentence(cleanString(rawJson?.description, 2000), 1200),
      resources,
      historicalCountryId: matchedHistorical?.id ?? null,
      historicalCountryName: matchedHistorical?.name ?? null,
      parentId: matchedParent?.id ?? null,
      parentName: matchedParent?.name ?? null,
      unmatchedNotes,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics,
      latencyMs,
    }
  }
}
