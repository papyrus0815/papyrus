import { BadRequestException, Injectable } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  EventNarrativeComposeKindDto,
  EventNarrativeComposeRefDto,
  EventNarrativeComposeRequestDto,
  EventNarrativeComposeResponseDto,
} from '../domain/ai-event-narrative-compose.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  buildComposeInstruction,
  type ComposedDraft,
  composeResponseSchema,
  dropFutureSections,
  NARRATIVE_KIND_LABEL,
  type NarrativeKind,
  normalizeKinds,
  parseComposeResponse,
  RECENT_EVENT_YEARS,
  removeRepeatedSentences,
} from '../domain/event-narrative-compose'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import {
  GeminiClientService,
  isGeminiQuotaOrBillingError,
} from '../infrastructure/gemini.service'
import { QdrantVectorService, toSignedYear } from '../infrastructure/qdrant-vector.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { RegisteredNameSpellingService } from './registered-name-spelling'
import { htmlToNarrativeText, narrativeTextToHtml } from './narrative-text-html'

/** 이미 써 둔 서술을 AI에 넘기는 상한 — 단락당·전체 */
const EXISTING_SECTION_CHARS = 700
const EXISTING_TOTAL_CHARS = 9000
const AVOID_TOTAL_CHARS = 6000
/**
 * 첫 갈래 호출이 끝나기를 기다리는 최대 시간. 할당량·크레딧 문제는 대개 1초 안에 거절되므로
 * 그 사이 첫 갈래가 막히면 나머지 갈래는 보내지 않아 실패 요청 폭주와 남은 한도 낭비를 막는다.
 */
const FIRST_KIND_GATE_MS = 2500

function kindOfSectionType(sectionType: string | null): NarrativeKind {
  return sectionType === 'background' ? 'background' : sectionType === 'aftermath' ? 'aftermath' : 'narrative'
}

function yearLabel(era: string | null, year: number | null, month: number | null, day: number | null): string | null {
  if (year == null) return null
  return `${era === 'BC' ? '기원전 ' : ''}${year}년${month != null ? ` ${month}월` : ''}${day != null ? ` ${day}일` : ''}`
}

/**
 * 사건 상세 '서술 한 번에'와 갈래별 'AI 작성'이 함께 쓰는 서술 AI.
 * 한 요청에서 갈래를 나눠 쓰게 하고, 이미 써 둔 서술을 함께 주며, 응답에서 겹치는 문장·미래 단락을 거른다.
 * (예전 assistEventNarrative는 ai-event-form-assist.service로 옮겨 두었다)
 */
@Injectable()
export class AiEventNarrativeComposeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
    private readonly vectorService: QdrantVectorService,
    private readonly nameSpelling: RegisteredNameSpellingService,
  ) {}

  async compose(
    dto: EventNarrativeComposeRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventNarrativeComposeResponseDto> {
    const startedAt = Date.now()
    const eventId = dto.eventId?.trim() ?? ''
    if (!eventId) throw new BadRequestException('대상 사건 ID가 필요합니다.')

    const eventRecord = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        parentEvent: { select: { title: true, description: true } },
        childEvents: { select: { title: true, startYear: true }, orderBy: { startYear: 'asc' }, take: 12 },
        countryRelations: {
          include: {
            country: { select: { name: true } },
            historicalCountry: { select: { name: true } },
          },
          orderBy: { sortOrder: 'asc' },
          take: 12,
        },
        persons: {
          include: { person: { select: { surname: true, middleName: true, name: true, nameDisplayOrder: true } } },
          orderBy: { sortOrder: 'asc' },
          take: 14,
        },
        organizationRelations: {
          include: { organization: { select: { name: true } } },
          take: 8,
        },
        politicalPartyRelations: {
          include: { party: { select: { name: true } } },
          orderBy: { sortOrder: 'asc' },
          take: 8,
        },
        territoryTransfers: {
          include: {
            fromCountry: { select: { name: true } },
            fromHistoricalCountry: { select: { name: true } },
            toCountry: { select: { name: true } },
            toHistoricalCountry: { select: { name: true } },
          },
          orderBy: { sortOrder: 'asc' },
          take: 8,
        },
        tenureAccessions: {
          include: {
            person: { select: { surname: true, middleName: true, name: true, nameDisplayOrder: true } },
            positionDefinition: { select: { title: true } },
          },
          take: 8,
        },
        treatyLinks: { include: { treaty: { select: { name: true, summary: true } } }, take: 5 },
        relatedByEvents: { include: { event: { select: { title: true } } }, take: 8 },
        relatedEvents: { include: { relatedEvent: { select: { title: true } } }, take: 8 },
        sides: {
          select: { name: true, outcome: true, outcomeNote: true, description: true },
          orderBy: { sortOrder: 'asc' },
          take: 4,
        },
        eventSections: { select: { title: true, content: true, sectionType: true }, orderBy: { order: 'asc' } },
      },
    })
    if (!eventRecord) throw new BadRequestException('사건 정보를 찾을 수 없습니다.')

    const kinds = normalizeKinds(dto.kinds, eventRecord.kind === 'COLLECTION')
    if (kinds.length === 0) throw new BadRequestException('쓸 갈래가 없습니다.')
    const format = dto.format === 'outline' ? 'outline' : 'prose'
    const now = new Date()
    const currentYear = now.getFullYear()
    const todayIso = now.toISOString().slice(0, 10)

    const startLabel = yearLabel(eventRecord.startEra, eventRecord.startYear, eventRecord.startMonth, eventRecord.startDay)
    const endLabel = yearLabel(eventRecord.endEra, eventRecord.endYear, eventRecord.endMonth, eventRecord.endDay)
    const periodLine =
      startLabel && endLabel && startLabel !== endLabel ? `${startLabel} ~ ${endLabel}` : (startLabel ?? '연대 미상')
    const signedStart = toSignedYear(eventRecord.startEra, eventRecord.startYear)
    const signedEnd = toSignedYear(eventRecord.endEra, eventRecord.endYear) ?? signedStart
    const isRecent = signedEnd != null && currentYear - signedEnd < RECENT_EVENT_YEARS

    /* 이미 써 둔 서술 — AI에 '다시 쓰지 말 것'으로 주고, 응답의 겹치는 문장도 이것과 비교한다 */
    const description = htmlToNarrativeText(eventRecord.description ?? '').trim()
    const existingByKind: Record<NarrativeKind, string[]> = { background: [], narrative: [], aftermath: [] }
    const backgroundLead = htmlToNarrativeText(eventRecord.background ?? '').trim()
    const aftermathLead = htmlToNarrativeText(eventRecord.aftermath ?? '').trim()
    if (backgroundLead) existingByKind.background.push(`(요약) ${backgroundLead}`)
    if (aftermathLead) existingByKind.aftermath.push(`(요약) ${aftermathLead}`)
    const existingSectionKindSet = new Set<NarrativeKind>()
    for (const section of eventRecord.eventSections) {
      const text = htmlToNarrativeText(section.content).trim()
      if (!text) continue
      const sectionKind = kindOfSectionType(section.sectionType)
      existingSectionKindSet.add(sectionKind)
      existingByKind[sectionKind].push(
        `「${section.title}」 ${text.slice(0, EXISTING_SECTION_CHARS)}`,
      )
    }
    let existingBudget = EXISTING_TOTAL_CHARS
    const existingBlock = (['background', 'narrative', 'aftermath'] as const)
      .map((kind) => {
        const items = existingByKind[kind].filter((item) => {
          if (existingBudget <= 0) return false
          existingBudget -= item.length
          return true
        })
        return items.length > 0 ? `- ${NARRATIVE_KIND_LABEL[kind]}: ${items.join(' / ')}` : null
      })
      .filter(Boolean)
      .join('\n')
    let avoidBudget = AVOID_TOTAL_CHARS
    const avoidTexts = (Array.isArray(dto.avoidTexts) ? dto.avoidTexts : [])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => {
        const sliced = item.trim().slice(0, Math.max(0, avoidBudget))
        avoidBudget -= sliced.length
        return sliced
      })
      .filter(Boolean)

    /* 참고 자료 — 사료·조약·연관 기록. 자기 사건 단락은 이미 위에서 줬으니 뺀다 */
    const ragHits = await this.vectorService
      .searchHybrid({
        query: [
          eventRecord.title,
          ...eventRecord.relatedByEvents.map((rel) => rel.event.title),
          ...eventRecord.treatyLinks.map((link) => link.treaty.name),
          (dto.focusPrompt ?? '').slice(0, 200),
        ]
          .filter(Boolean)
          .join(' '),
        actorAccountId,
        includeSecretClauses: false,
        signedCutoffYear: null,
        topK: 8,
        mode: 'v3',
      })
      .catch(() => [])
    const relevantHits = ragHits.filter((hit) => !(hit.docKind === 'EVENT_SECTION' && hit.subjectId === eventId)).slice(0, 6)
    const groundedRefs: EventNarrativeComposeRefDto[] = relevantHits.map((hit, index) => ({
      refKey: `C${index + 1}`,
      title: hit.title,
      locator: hit.locator,
      docKind: hit.docKind,
    }))
    const observations = await this.prisma.observation.findMany({
      where: { subjectType: 'EVENT', subjectId: eventId },
      include: { metric: { select: { name: true, unit: true } } },
      take: 8,
    })

    const focusRaw = dto.focusPrompt?.trim() ?? ''
    const parsedFocus = parseStructuredDocument({ title: eventRecord.title, rawText: focusRaw || eventRecord.title })
    const piiSession = await this.securityAudit.preparePiiSession(parsedFocus.normalizedText, actorAccountId)

    const personName = (person: { surname: string | null; middleName: string | null; name: string; nameDisplayOrder: string | null }) =>
      person.nameDisplayOrder === 'western'
        ? [person.name, person.middleName, person.surname].filter(Boolean).join(' ')
        : `${person.surname ?? ''}${person.name}`

    const parentDesc = htmlToNarrativeText(eventRecord.parentEvent?.description ?? '').trim()
    const userPrompt = [
      `사건명: ${eventRecord.title}${eventRecord.subtitle ? ` (${eventRecord.subtitle})` : ''}${eventRecord.originalTitle ? ` [원어: ${eventRecord.originalTitle}]` : ''}`,
      `분류: ${eventRecord.domain}${eventRecord.type ? ` › ${eventRecord.type}` : ''}`,
      `시기: ${periodLine}`,
      eventRecord.location
        ? `장소: ${eventRecord.location}${eventRecord.locationNote ? ` (${eventRecord.locationNote})` : ''}`
        : null,
      eventRecord.parentEvent
        ? `상위 사건: ${eventRecord.parentEvent.title}${parentDesc ? ` — ${parentDesc.slice(0, 260)}` : ''}`
        : null,
      description
        ? `[사건 개요 — 문장을 그대로 복제하지 말고 각 갈래에서 전후 맥락·구체적 경위로 깊이 있게 확장할 것]\n${description.slice(0, 1500)}`
        : null,
      eventRecord.countryRelations.length > 0
        ? `참여 국가: ${eventRecord.countryRelations
            .map((rel) => {
              const name = rel.historicalCountry?.name ?? rel.country?.name ?? ''
              const role = [rel.role, rel.roleDescription].filter(Boolean).join(' — ')
              return name ? (role ? `${name} (${role})` : name) : null
            })
            .filter(Boolean)
            .join(', ')}`
        : null,
      eventRecord.sides.length > 0
        ? `대립 진영: ${eventRecord.sides
            .map((side) => {
              const outcomePart = [side.outcome, side.outcomeNote].filter(Boolean).join(' · ')
              const base = outcomePart ? `${side.name} [${outcomePart}]` : side.name
              return side.description ? `${base} (${side.description.slice(0, 100)})` : base
            })
            .join(' vs ')}`
        : null,
      eventRecord.persons.length > 0
        ? `관련 인물: ${eventRecord.persons
            .map((rel) => {
              if (!rel.person) return null
              const detail = [rel.role, rel.note ? rel.note.slice(0, 80) : null]
                .filter(Boolean)
                .join(' — ')
              return `${personName(rel.person)}${detail ? ` (${detail})` : ''}`
            })
            .filter(Boolean)
            .join(', ')}`
        : null,
      eventRecord.tenureAccessions.length > 0
        ? `이 사건으로 즉위·취임한 직위: ${eventRecord.tenureAccessions
            .map((tenure) => {
              const holder = tenure.person ? personName(tenure.person) : ''
              const office = tenure.regnalName || tenure.positionDefinition?.title || '직위'
              const method = [tenure.appointmentMethod, tenure.appointmentDetail?.slice(0, 80)]
                .filter(Boolean)
                .join(' · ')
              return `${holder} — ${office}${method ? ` (${method})` : ''}`
            })
            .join(' / ')}`
        : null,
      eventRecord.organizationRelations.length > 0
        ? `관련 기구·조직: ${eventRecord.organizationRelations
            .map((rel) => {
              const info = [rel.role, rel.roleDescription].filter(Boolean).join(' — ')
              return info ? `${rel.organization.name} (${info})` : rel.organization.name
            })
            .join(', ')}`
        : null,
      eventRecord.politicalPartyRelations.length > 0
        ? `관련 정당: ${eventRecord.politicalPartyRelations
            .map((rel) => {
              const info = [rel.role, rel.roleDescription].filter(Boolean).join(' — ')
              return info ? `${rel.party.name} (${info})` : rel.party.name
            })
            .join(', ')}`
        : null,
      eventRecord.territoryTransfers.length > 0
        ? `영토 이전: ${eventRecord.territoryTransfers
            .map((transfer) => {
              const fromLabel =
                transfer.fromHistoricalCountry?.name ??
                transfer.fromCountry?.name ??
                transfer.fromName ??
                '이전 주체'
              const toLabel =
                transfer.toHistoricalCountry?.name ??
                transfer.toCountry?.name ??
                transfer.toName ??
                '인수 주체'
              return `${transfer.regionName} (${fromLabel} → ${toLabel}, ${transfer.method})`
            })
            .join(' / ')}`
        : null,
      eventRecord.relatedByEvents.length > 0
        ? `선행·배경 사건: ${eventRecord.relatedByEvents.map((rel) => (rel.relationDescription ? `${rel.event.title}: ${rel.relationDescription}` : rel.event.title)).join(' / ')}`
        : null,
      eventRecord.relatedEvents.length > 0
        ? `후속·관련 사건: ${eventRecord.relatedEvents.map((rel) => (rel.relationDescription ? `${rel.relatedEvent.title}: ${rel.relationDescription}` : rel.relatedEvent.title)).join(' / ')}`
        : null,
      eventRecord.treatyLinks.length > 0
        ? `관련 조약: ${eventRecord.treatyLinks.map((link) => (link.treaty.summary ? `${link.treaty.name} (${link.treaty.summary.slice(0, 120)})` : link.treaty.name)).join(' / ')}`
        : null,
      eventRecord.childEvents.length > 0 ? `하위 사건: ${eventRecord.childEvents.map((child) => child.title).join(', ')}` : null,
      existingBlock ? `[이미 써 둔 서술 — 이 사실은 다시 쓰지 말 것]\n${existingBlock}` : null,
      avoidTexts.length > 0 ? `[다른 갈래에 이미 나온 초안 — 이 사실도 다시 쓰지 말 것]\n${avoidTexts.join('\n')}` : null,
      relevantHits.length > 0
        ? `[참고 자료 — 사실 확인용 (본문에 번호·기호 인용 표기 금지)]\n${relevantHits
            .map((hit) => `- (${hit.docKind}) ${hit.title}${hit.locator ? ` · ${hit.locator}` : ''}: ${hit.snippet}`)
            .join('\n')}`
        : null,
      observations.length > 0
        ? `[등록된 수치 — 수치는 이것만 인용]\n${observations
            .map((obs) => {
              const unit = obs.metric.unit ? ` ${obs.metric.unit}` : ''
              const value =
                obs.value != null
                  ? `${obs.approx ? '약 ' : ''}${String(obs.value)}${unit}`
                  : obs.low != null && obs.high != null
                    ? `${String(obs.low)}~${String(obs.high)}${unit}`
                    : '기록값'
              return `- ${obs.metric.name}: ${value}`
            })
            .join('\n')}`
        : null,
      focusRaw ? `[사용자 요청·메모]\n${wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 8000))}` : null,
    ]
      .filter(Boolean)
      .join('\n')

    let modelName = 'papyrus-narrative-compose-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let draft: ComposedDraft | null = null
    let removedRepeats = 0
    let droppedFutureSections = 0

    if (parsedFocus.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 메모는 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      // 한 JSON 응답 안에 배경·전개·여파 3갈래를 동시에 우겨 넣으면 갈래당 출력 분량이 1/3로 압축된다.
      // 갈래마다 전용 호출을 병렬 실행해 각 갈래가 제미나이 웹 수준의 추론 깊이(thinkingLevel: AUTO)와
      // 실시간 구글 검색 근거(useGoogleSearch)로 충분한 분량을 확보하게 한 뒤, 서버에서 하나로 합쳐 중복·미래 단락을 정리한다.
      const existingSectionKinds = [...existingSectionKindSet]
      const seenWebUris = new Set<string>()
      const kindErrors: string[] = []
      const mergedDraft: ComposedDraft = {}

      let quotaBlockedMessage: string | null = null
      let releaseFirstKindGate: () => void = () => undefined
      const firstKindGate = new Promise<void>((resolve) => {
        releaseFirstKindGate = resolve
      })
      const gateTimer = setTimeout(() => releaseFirstKindGate(), FIRST_KIND_GATE_MS)
      if (typeof gateTimer.unref === 'function') gateTimer.unref()

      const perKindResults = await Promise.all(
        kinds.map(async (singleKind, kindIndex) => {
          if (kindIndex > 0) {
            await firstKindGate
            if (quotaBlockedMessage) {
              return {
                kind: singleKind,
                cloudResponse: null,
                parsedKindDraft: null,
                errorMessage: quotaBlockedMessage,
              }
            }
          }
          try {
            const cloudResponse = await this.geminiClient.generateTextOrJson({
              systemInstruction: buildComposeInstruction({
                kinds: [singleKind],
                format,
                todayIso,
                isRecent,
                existingSectionKinds,
              }),
              userPrompt,
              responseJsonSchema: composeResponseSchema([singleKind]),
              temperature: 0.45,
              maxOutputTokens: 32768,
              thinkingLevel: 'AUTO',
              useGoogleSearch: true,
              primaryTimeoutMs: 95_000,
              preferredModel: dto.preferredModel,
            })
            const parsedKindDraft = parseComposeResponse(
              restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap),
              [singleKind],
            )
            return {
              kind: singleKind,
              cloudResponse,
              parsedKindDraft,
              errorMessage: parsedKindDraft
                ? null
                : `모델(${cloudResponse.modelName}) ${NARRATIVE_KIND_LABEL[singleKind]} 응답을 읽지 못했습니다.`,
            }
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error)
            if (isGeminiQuotaOrBillingError(error)) {
              quotaBlockedMessage ??= errorMessage
            }
            return {
              kind: singleKind,
              cloudResponse: null,
              parsedKindDraft: null,
              errorMessage,
            }
          } finally {
            if (kindIndex === 0) releaseFirstKindGate()
          }
        }),
      )
      clearTimeout(gateTimer)

      for (const item of perKindResults) {
        if (item.cloudResponse) {
          modelName = item.cloudResponse.modelName
          if (!fallbackNotice && item.cloudResponse.fallbackNotice) {
            fallbackNotice = item.cloudResponse.fallbackNotice
          }
          for (const webSource of item.cloudResponse.groundingSources ?? []) {
            if (seenWebUris.has(webSource.uri) || groundedRefs.length >= 10) {
              continue
            }
            seenWebUris.add(webSource.uri)
            groundedRefs.push({
              refKey: `W${seenWebUris.size}`,
              title: webSource.title,
              locator: webSource.uri,
              docKind: 'WEB_SEARCH',
            })
          }
        }
        const kindEntry = item.parsedKindDraft?.[item.kind]
        if (kindEntry) {
          mergedDraft[item.kind] = kindEntry
        } else if (item.errorMessage) {
          kindErrors.push(item.errorMessage)
        }
      }

      if (Object.keys(mergedDraft).length > 0) {
        draft = mergedDraft
      } else if (kindErrors.length > 0) {
        errorDetail = kindErrors[0]
      }
    }

    if (draft) {
      droppedFutureSections = dropFutureSections(draft, currentYear)
      removedRepeats = removeRepeatedSentences(draft, [
        description,
        ...existingByKind.background,
        ...existingByKind.narrative,
        ...existingByKind.aftermath,
        ...avoidTexts,
      ]).removed
    }

    // 검색 사료의 다른 외래어 표기('킬데베르트')를 등록 표기('힐데베르트')로
    const align = (text: string) => this.nameSpelling.align(text)
    const drafts: EventNarrativeComposeKindDto[] = draft
      ? await Promise.all(
          kinds.map(async (kind) => ({
            targetKind: kind,
            leadSummaryHtml: draft?.[kind]?.lead ? narrativeTextToHtml(await align(draft[kind].lead)) : '',
            sections: await Promise.all(
              (draft?.[kind]?.sections ?? []).map(async (section) => ({
                title: await align(section.title),
                contentHtml: narrativeTextToHtml(await align(section.content)),
              })),
            ),
          })),
        )
      : []

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: draft ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedFocus.containsSecretClause,
      externalCallBlocked: parsedFocus.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedFocus.promptInjectionDetected,
      promptSourceForHash: `${eventRecord.title}:${kinds.join(',')}:${focusRaw}`.slice(0, 2000),
      latencyMs,
      note: `[사건 서술 ${kinds.map((kind) => NARRATIVE_KIND_LABEL[kind]).join('·')}] ${eventRecord.title.slice(0, 40)} · 단락 ${drafts.reduce((sum, item) => sum + item.sections.length, 0)} · 겹침 ${removedRepeats} · 미래 ${droppedFutureSections}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return {
      drafts,
      groundedRefs,
      removedRepeats,
      droppedFutureSections,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }
}
