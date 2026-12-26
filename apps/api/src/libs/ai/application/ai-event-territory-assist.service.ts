import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import {
  TERRITORY_TRANSFER_METHODS,
  type TerritoryTransferMethodValue,
} from '../../event/presentation/dto/territory-transfer.dto'
import type {
  EventTerritoryAssistPartyDto,
  EventTerritoryAssistRequestDto,
  EventTerritoryAssistResponseDto,
  EventTerritoryAssistSuggestionDto,
} from '../domain/ai-event-territory-assist.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText } from './narrative-text-html'

const MAX_SUGGESTIONS = 12
const MAX_SECTION_CHARS = 700
const MAX_RECORD_CHARS = 6500

const VALID_METHODS = new Set<string>(TERRITORY_TRANSFER_METHODS)

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    transfers: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          fromParty: { type: 'STRING' },
          toParty: { type: 'STRING' },
          regionName: { type: 'STRING' },
          method: { type: 'STRING' },
          areaKm2: { type: 'INTEGER' },
          population: { type: 'INTEGER' },
          note: { type: 'STRING' },
        },
        required: ['fromParty', 'toParty', 'regionName', 'method'],
      },
    },
  },
  required: ['transfers'],
}

export interface TerritoryAssistAiRow {
  fromParty?: string
  toParty?: string
  regionName?: string
  method?: string
  areaKm2?: number | null
  population?: number | null
  note?: string | null
}

export interface CountryCandidateRef {
  countryId: string | null
  historicalCountryId: string | null
  name: string
  aliases: string[]
  isEventParticipant: boolean
  startSignedYear: number | null
  endSignedYear: number | null
}

function normalizeLookupName(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .replace(/\([^)]*\)/g, '')
    .replace(/[\s·\-_]/g, '')
    .toLowerCase()
    .trim()
}

function toSignedYear(era: string | null | undefined, year: number | null | undefined): number | null {
  if (year == null) return null
  return era === 'BC' ? -year : year
}

export function resolveTerritoryParty(
  rawInput: string | undefined,
  candidates: ReadonlyArray<CountryCandidateRef>,
  byRefCode: ReadonlyMap<string, CountryCandidateRef>,
  eventSignedYear: number | null,
): EventTerritoryAssistPartyDto {
  const cleaned = (rawInput ?? '').trim()
  if (!cleaned) {
    return { countryId: null, historicalCountryId: null, name: null, matched: false }
  }

  const refHit = byRefCode.get(cleaned.toUpperCase())
  if (refHit) {
    return {
      countryId: refHit.countryId,
      historicalCountryId: refHit.historicalCountryId,
      name: refHit.name,
      matched: true,
    }
  }

  const targetNorm = normalizeLookupName(cleaned)
  if (!targetNorm) {
    return { countryId: null, historicalCountryId: null, name: cleaned.slice(0, 100), matched: false }
  }

  let bestCandidate: CountryCandidateRef | null = null
  let bestScore = -1

  for (const candidate of candidates) {
    const candidateNames = [candidate.name, ...candidate.aliases]
      .map(normalizeLookupName)
      .filter(Boolean)
    const isExact = candidateNames.includes(targetNorm)
    const isPartial =
      !isExact &&
      targetNorm.length >= 2 &&
      candidateNames.some(
        (candNorm) =>
          candNorm.length >= 2 &&
          (candNorm === `${targetNorm}왕국` ||
            candNorm === `${targetNorm}제국` ||
            candNorm === `${targetNorm}공국` ||
            targetNorm === `${candNorm}족`),
      )
    if (!isExact && !isPartial) continue

    let score = isExact ? 100 : 60
    if (candidate.isEventParticipant) score += 50
    if (candidate.historicalCountryId) score += 10
    if (
      eventSignedYear != null &&
      candidate.startSignedYear != null &&
      eventSignedYear >= candidate.startSignedYear - 30 &&
      (candidate.endSignedYear == null || eventSignedYear <= candidate.endSignedYear + 30)
    ) {
      score += 25
    }
    if (score > bestScore) {
      bestScore = score
      bestCandidate = candidate
    }
  }

  if (bestCandidate) {
    return {
      countryId: bestCandidate.countryId,
      historicalCountryId: bestCandidate.historicalCountryId,
      name: bestCandidate.name,
      matched: true,
    }
  }

  return {
    countryId: null,
    historicalCountryId: null,
    name: cleaned.slice(0, 100),
    matched: false,
  }
}

function parseTerritoryAiJson(rawText: string): TerritoryAssistAiRow[] | null {
  try {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()
    const parsed = JSON.parse(cleaned) as { transfers?: unknown }
    if (!parsed || !Array.isArray(parsed.transfers)) return null
    return parsed.transfers as TerritoryAssistAiRow[]
  } catch {
    return null
  }
}

@Injectable()
export class AiEventTerritoryAssistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistEventTerritory(
    dto: EventTerritoryAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventTerritoryAssistResponseDto> {
    const startedAt = Date.now()
    if (!dto?.eventId?.trim()) {
      throw new BadRequestException('eventId가 필요합니다.')
    }

    const event = await this.prisma.event.findFirst({
      where: { id: dto.eventId.trim(), deletedAt: null },
      select: {
        id: true,
        title: true,
        subtitle: true,
        type: true,
        domain: true,
        description: true,
        background: true,
        aftermath: true,
        startEra: true,
        startYear: true,
        endEra: true,
        endYear: true,
        eventSections: {
          select: { title: true, content: true },
          orderBy: { order: 'asc' },
        },
        countryRelations: {
          select: {
            countryId: true,
            historicalCountryId: true,
            role: true,
            country: { select: { id: true, name: true, fullName: true, localName: true } },
            historicalCountry: {
              select: {
                id: true,
                name: true,
                enName: true,
                startEra: true,
                startYear: true,
                endEra: true,
                endYear: true,
              },
            },
          },
        },
        treatyLinks: {
          select: { treaty: { select: { id: true, name: true } } },
        },
        territoryTransfers: {
          select: {
            regionName: true,
            toCountryId: true,
            toHistoricalCountryId: true,
            toName: true,
          },
        },
      },
    })
    if (!event) throw new NotFoundException('사건을 찾을 수 없습니다.')

    const eventSignedYear =
      toSignedYear(event.endEra, event.endYear) ??
      toSignedYear(event.startEra, event.startYear)

    // 나라는 계정별 소유 — 요청 계정 나라에서만 맞춘다(화면 국가 목록과 같은 범위)
    const ownedWhere = actorAccountId ? { accountId: actorAccountId } : undefined
    const [allHistorical, allModern] = await Promise.all([
      this.prisma.historicalCountry.findMany({
        where: ownedWhere,
        select: {
          id: true,
          name: true,
          enName: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
      }),
      this.prisma.country.findMany({
        where: ownedWhere,
        select: { id: true, name: true, fullName: true, localName: true },
      }),
    ])

    const participantKeySet = new Set<string>()
    const participantPromptLines: string[] = []
    const byRefCode = new Map<string, CountryCandidateRef>()
    const candidates: CountryCandidateRef[] = []

    event.countryRelations.forEach((rel, index) => {
      const refCode = `C${index + 1}`
      if (rel.historicalCountry) {
        const hc = rel.historicalCountry
        const candidate: CountryCandidateRef = {
          countryId: null,
          historicalCountryId: hc.id,
          name: hc.name,
          aliases: [hc.enName ?? ''].filter(Boolean),
          isEventParticipant: true,
          startSignedYear: toSignedYear(hc.startEra, hc.startYear),
          endSignedYear: toSignedYear(hc.endEra, hc.endYear),
        }
        participantKeySet.add(`h:${hc.id}`)
        byRefCode.set(refCode, candidate)
        candidates.push(candidate)
        participantPromptLines.push(`${refCode}: ${hc.name} (역할: ${rel.role})`)
      } else if (rel.country) {
        const mc = rel.country
        const candidate: CountryCandidateRef = {
          countryId: mc.id,
          historicalCountryId: null,
          name: mc.name,
          aliases: [mc.fullName ?? '', mc.localName ?? ''].filter(Boolean),
          isEventParticipant: true,
          startSignedYear: null,
          endSignedYear: null,
        }
        participantKeySet.add(`m:${mc.id}`)
        byRefCode.set(refCode, candidate)
        candidates.push(candidate)
        participantPromptLines.push(`${refCode}: ${mc.name} (역할: ${rel.role})`)
      }
    })

    for (const hc of allHistorical) {
      if (participantKeySet.has(`h:${hc.id}`)) continue
      candidates.push({
        countryId: null,
        historicalCountryId: hc.id,
        name: hc.name,
        aliases: [hc.enName ?? ''].filter(Boolean),
        isEventParticipant: false,
        startSignedYear: toSignedYear(hc.startEra, hc.startYear),
        endSignedYear: toSignedYear(hc.endEra, hc.endYear),
      })
    }
    for (const mc of allModern) {
      if (participantKeySet.has(`m:${mc.id}`)) continue
      candidates.push({
        countryId: mc.id,
        historicalCountryId: null,
        name: mc.name,
        aliases: [mc.fullName ?? '', mc.localName ?? ''].filter(Boolean),
        isEventParticipant: false,
        startSignedYear: null,
        endSignedYear: null,
      })
    }

    const recordParts: string[] = [
      `사건명: ${event.title}`,
      event.subtitle ? `부제: ${event.subtitle}` : '',
      eventSignedYear != null
        ? `시점: ${eventSignedYear < 0 ? `기원전 ${Math.abs(eventSignedYear)}년` : `${eventSignedYear}년`}`
        : '',
      participantPromptLines.length > 0
        ? `[연결된 참여국]\n${participantPromptLines.join('\n')}`
        : '',
      event.description ? `[요약]\n${htmlToNarrativeText(event.description).slice(0, 1000)}` : '',
      event.background ? `[배경]\n${htmlToNarrativeText(event.background).slice(0, 900)}` : '',
      ...event.eventSections.slice(0, 5).map(
        (section) =>
          `[${section.title}]\n${htmlToNarrativeText(section.content).slice(0, MAX_SECTION_CHARS)}`,
      ),
      event.aftermath ? `[여파·결과]\n${htmlToNarrativeText(event.aftermath).slice(0, 1200)}` : '',
      dto.extraText?.trim() ? `[추가 참고 메모]\n${dto.extraText.trim().slice(0, 800)}` : '',
    ]
    const recordText = recordParts.filter(Boolean).join('\n\n').slice(0, MAX_RECORD_CHARS)

    const parsedDoc = parseStructuredDocument({ title: event.title, rawText: recordText })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-event-territory-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawAiRows: TerritoryAssistAiRow[] | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 아카이브 Papyrus의 영토 변천 편집자입니다.',
        '주어진 사건으로 인해 실제로 분할·할양·병합·매입·반환·점령·조차된 영토 내역을 줄 단위로 제안하십시오.',
        '규칙:',
        '1. 각 줄은 "어느 지역(regionName)이 내준 주체(fromParty)에서 받은 주체(toParty)로 어떤 방식(method)으로 넘어갔는가" 한 덩어리입니다.',
        '2. [연결된 참여국]에 해당하는 나라는 C1, C2 같은 키나 정확한 한국어 국호로 적고, 참여국에 없는 국가·부족·자유시는 정확한 한국어 명칭(예: "작센족", "단치히 자유시")으로 적으십시오.',
        '3. method는 반드시 PARTITION(분할), CESSION(할양), ANNEXATION(병합), EXCHANGE(교환), PURCHASE(매입), OCCUPATION(점령), RETROCESSION(반환), LEASE(조차), OTHER(기타) 중 하나만 쓰십시오.',
        '4. regionName은 구체적인 역사 지리 명칭(예: "운스트루트강 이남 튀링겐 본토", "운스트루트강 이북 북튀링겐", "알자스-로렌", "타이완 및 펑후 제도")으로 60자 이내로 적으십시오.',
        '5. areaKm2(면적 km²)와 population(인구)은 사료·통설상 수치가 알려진 근현대 사건일 때만 양의 정수로 적고, 고대·중세 등 불확실하면 0이나 추측치 대신 비우십시오(null).',
        '6. 영토 이전이 없는 사건이면 transfers를 빈 배열로 두십시오.',
      ].join('\n')

      const userPrompt = [
        '[사건 기록]',
        wrapUntrustedDocumentBoundary(piiSession.maskedText),
      ].join('\n')

      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.15,
          primaryTimeoutMs: 45_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        rawAiRows = parseTerritoryAiJson(
          restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap),
        )
        if (!rawAiRows) {
          errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
      }
    }

    const existingRegionSet = new Set(
      event.territoryTransfers.map((existing) => normalizeLookupName(existing.regionName)),
    )
    const defaultTreatyId = event.treatyLinks[0]?.treaty.id ?? null
    const suggestions: EventTerritoryAssistSuggestionDto[] = []

    for (const rawRow of (rawAiRows ?? []).slice(0, MAX_SUGGESTIONS)) {
      const regionName = (rawRow.regionName ?? '').trim().slice(0, 200)
      if (!regionName) continue
      const normRegion = normalizeLookupName(regionName)
      if (normRegion && existingRegionSet.has(normRegion)) continue

      const fromParty = resolveTerritoryParty(
        rawRow.fromParty,
        candidates,
        byRefCode,
        eventSignedYear,
      )
      const toParty = resolveTerritoryParty(
        rawRow.toParty,
        candidates,
        byRefCode,
        eventSignedYear,
      )
      const hasFrom = Boolean(fromParty.countryId || fromParty.historicalCountryId || fromParty.name)
      const hasTo = Boolean(toParty.countryId || toParty.historicalCountryId || toParty.name)
      if (!hasFrom && !hasTo) continue
      if (
        (fromParty.countryId && fromParty.countryId === toParty.countryId) ||
        (fromParty.historicalCountryId &&
          fromParty.historicalCountryId === toParty.historicalCountryId)
      ) {
        continue
      }

      const rawMethod = (rawRow.method ?? '').trim().toUpperCase()
      const method: TerritoryTransferMethodValue = VALID_METHODS.has(rawMethod)
        ? (rawMethod as TerritoryTransferMethodValue)
        : 'CESSION'

      const areaKm2 =
        typeof rawRow.areaKm2 === 'number' && Number.isFinite(rawRow.areaKm2) && rawRow.areaKm2 > 0
          ? Math.round(rawRow.areaKm2)
          : null
      const population =
        typeof rawRow.population === 'number' &&
        Number.isFinite(rawRow.population) &&
        rawRow.population > 0
          ? Math.round(rawRow.population)
          : null
      const note =
        typeof rawRow.note === 'string' && rawRow.note.trim()
          ? rawRow.note.trim().slice(0, 300)
          : null

      existingRegionSet.add(normRegion)
      suggestions.push({
        suggestionKey: `sug-${suggestions.length + 1}`,
        from: fromParty,
        to: toParty,
        regionName,
        method,
        areaKm2,
        population,
        treatyId: defaultTreatyId,
        note,
      })
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: rawAiRows ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[영토 이전 제안] ${event.title.slice(0, 60)} · ${suggestions.length}건${errorDetail ? ` · 오류 ${errorDetail.slice(0, 200)}` : ''}`,
    })

    return {
      eventId: event.id,
      suggestions,
      isEmpty: suggestions.length === 0,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }
}
