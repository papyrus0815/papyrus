import { BadRequestException, Injectable } from '@nestjs/common'
import {
  CitationTargetType,
  EstimateMethod,
  EstimateRole,
  EventCountryRole,
  EventDomain,
  EventType,
  MetricAggregation,
  MetricValueKind,
  ObservationSubjectType,
  Prisma,
  SourceKind,
  SourceTier,
  TreatyType,
} from '@prisma/client'
import { PrismaService } from '../../../../prisma/prisma.service'
import { EntityGraphService } from '../../entity-graph/application/entity-graph.service'
import { requireActorId } from '../../shared/actor-context'
import { displayPersonName } from '../../shared/person-display-name'
import { normalizePoint } from '../../shared/structured-point'

import type {
  AgentReviewRequestDto,
  AgentReviewResponseDto,
  AgentToolStepView,
  CommitDraftRequestDto,
  CommitDraftResponseDto,
  ConsistencyWarningItem,
  DocumentParseRequestDto,
  DocumentParseResponseDto,
  DraftExtractRequestDto,
  DraftExtractResponseDto,
  EntityMatchCandidate,
  ExtractedEventDraft,
  ExtractedLawDraft,
  ExtractedObservationDraft,
  ExtractedSourceDraft,
  ExtractedTreatyDraft,
} from '../domain/ai.types'
import {
  type RawDocumentParsedInternal,
  extractBasicTextFromPdfBase64,
  extractStructuredTextFromHtml,
  parseStructuredDocument,
} from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import {
  GeminiClientService,
  type GeminiToolDeclaration,
} from '../infrastructure/gemini.service'
import {
  QdrantVectorService,
  toSignedYear,
} from '../infrastructure/qdrant-vector.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

const VALID_EVENT_DOMAINS = new Set<string>([
  'POLITICS',
  'DIPLOMACY',
  'MILITARY',
  'ECONOMY',
  'SOCIETY',
  'CULTURE',
  'RELIGION',
  'SCIENCE',
  'OTHER',
])

const VALID_EVENT_TYPES = new Set<string>([
  'WAR',
  'WAR_DECLARATION',
  'BATTLE',
  'UPRISING',
  'ATTACK',
  'PROTEST_VIOLENCE',
  'POLITICAL_VIOLENCE',
  'MOBILIZATION',
  'MILITARY_FORMATION',
  'TREATY',
  'SUMMIT',
  'DECLARATION',
  'VISIT',
  'CRISIS',
  'EXPANSION',
  'STATEHOOD',
  'TERRITORY',
  'POWER_CHANGE',
  'POWER_STRUGGLE',
  'ELECTION',
  'LAW_POLICY',
  'INSTITUTION',
  'INCIDENT',
  'MOVEMENT',
  'PARTY_RALLY',
  'JUSTICE',
  'ARREST_DETENTION',
  'CRIME',
  'COMPANY',
  'MARKET',
  'PRODUCT',
  'CONSTRUCTION',
  'DISASTER',
  'DISCOVERY',
  'CREATION',
  'PRESS_PUBLICATION',
  'CONVERSION',
  'MIGRATION',
  'PERSONAL',
])

const VALID_TREATY_TYPES = new Set<string>([
  'NON_AGGRESSION',
  'ALLIANCE',
  'TRADE',
  'TERRITORIAL',
  'PEACE',
  'FRIENDSHIP',
  'DISARMAMENT',
  'BORDER',
  'SECRET',
  'MULTILATERAL',
  'OTHER',
])

const VALID_COUNTRY_ROLES = new Set<string>([
  'INITIATOR',
  'TARGET',
  'PARTICIPANT',
  'ALLY',
  'ADVERSARY',
  'MEDIATOR',
  'OBSERVER',
  'VICTIM',
  'BENEFICIARY',
  'FOUNDED',
  'DISSOLVED',
  'OTHER',
])

@Injectable()
export class LegalHistoricalAgentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly entityGraph: EntityGraphService,
    private readonly vectorService: QdrantVectorService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  /**
   * 1단계: 문서 레이아웃·조항(제N조·제M항)·표·각주 계층 파싱 + PII 가명처리 분석만 단독 수행.
   */
  async parseDocumentOnly(
    dto: DocumentParseRequestDto,
    actorAccountId: string | undefined,
  ): Promise<DocumentParseResponseDto> {
    const startedAt = Date.now()
    const resolved = await this.resolveDocumentRawInput(dto)
    const parsed = parseStructuredDocument({
      title: dto.title || resolved.inferredTitle || undefined,
      rawText: resolved.text,
      forceSecret: dto.forceSecret,
    })

    const piiSession = await this.securityAudit.preparePiiSession(
      parsed.normalizedText,
      actorAccountId,
    )
    const parseLatencyMs = Date.now() - startedAt

    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DOCUMENT_PARSE',
      routeKind: 'DETERMINISTIC_GUARD',
      modelName: 'papyrus-clause-ast-parser',
      containsSecretClause: parsed.containsSecretClause,
      externalCallBlocked: parsed.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsed.promptInjectionDetected,
      promptSourceForHash: parsed.normalizedText.slice(0, 4000),
      latencyMs: parseLatencyMs,
      note: `조항/단락 ${parsed.clauses.length}개 · 표 ${parsed.tables.length}개 · 각주 ${parsed.footnotes.length}개`,
    })

    return toDocumentParseDto(parsed, piiSession, parseLatencyMs)
  }

  /**
   * 2단계: 비정형 법령·조약·사료 문서 → 정형 초안 자동 추출 + 스키마 자기교정(Self-Correction) 루프
   * + 내부 DB 엔티티 매핑(Entity Disambiguation) + 에이전트 시점/규범 모순 검토.
   */
  async extractAndValidateDraft(
    dto: DraftExtractRequestDto,
    actorAccountId: string | undefined,
  ): Promise<DraftExtractResponseDto> {
    const startedAt = Date.now()
    const resolved = await this.resolveDocumentRawInput(dto)
    const parsed = parseStructuredDocument({
      title: dto.title || resolved.inferredTitle || undefined,
      rawText: resolved.text,
      forceSecret: dto.forceSecret,
    })

    const piiSession = await this.securityAudit.preparePiiSession(
      parsed.normalizedText,
      actorAccountId,
    )
    const parseDto = toDocumentParseDto(
      parsed,
      piiSession,
      Date.now() - startedAt,
    )

    let routeKind: DraftExtractResponseDto['routeKind'] = 'DETERMINISTIC_GUARD'
    let modelName = 'papyrus-ast-deterministic-extractor'
    let requestedModel: string | null = dto.preferredModel?.trim() || null
    let fallbackNotice: string | null = null
    let externalCallBlocked = false
    let selfCorrectionRetries = 0
    const validationErrorsResolved: string[] = []
    const agentSteps: AgentToolStepView[] = []

    agentSteps.push({
      step: 1,
      toolName: 'parse_clause_table_footnote_ast',
      inputSummary: `문서 길이 ${parsed.normalizedText.length}자`,
      outputSummary: `분류=${parsed.detectedKind}, 조항/단락=${parsed.clauses.length}건, 표=${parsed.tables.length}건, PII 마스킹=${piiSession.redactedCount}건`,
      durationMs: parseDto.parseLatencyMs,
    })

    let extractedBundle = buildDeterministicDraftFromAst(parsed, resolved.sourceUrl)

    if (parsed.containsSecretClause) {
      // 기밀 문서/비밀의정서는 외부 Gemini Cloud 전송을 차단하고 온프레미스 로컬 LLM 또는 서버 내 AST 추출기만 사용
      externalCallBlocked = true
      const localAttempt = await this.geminiClient.generateConfidentialLocal({
        systemInstruction: buildExtractionSystemPrompt(),
        userPrompt: wrapUntrustedDocumentBoundary(piiSession.maskedText),
      })
      if (localAttempt) {
        const parsedJson = tryParseDraftJson(
          restorePseudonymsInText(localAttempt.text, piiSession.restoreMap),
        )
        if (parsedJson) {
          extractedBundle = mergeWithAstGuarantees(parsedJson, parsed)
          routeKind = 'LOCAL_CONFIDENTIAL_LLM'
          modelName = localAttempt.modelName
        }
      }
    } else if (this.geminiClient.isConfigured()) {
      const llmStepStart = Date.now()
      let feedbackPrompt = ''

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const userPrompt = [
            wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 14000)),
            feedbackPrompt
              ? `\n[이전 생성본 스키마/불변식 검증 오류 — 반드시 수정하여 재생성하십시오]\n${feedbackPrompt}`
              : '',
          ].join('\n')

          const cloudRes = await this.geminiClient.generateTextOrJson({
            systemInstruction: buildExtractionSystemPrompt(),
            userPrompt,
            responseJsonSchema: EXTRACTION_RESPONSE_SCHEMA,
            pdfBase64: !parsed.containsSecretClause ? dto.pdfBase64 : undefined,
            temperature: 0.1,
            preferredModel: dto.preferredModel,
          })

          const restoredJsonText = restorePseudonymsInText(
            cloudRes.text,
            piiSession.restoreMap,
          )
          const candidate = tryParseDraftJson(restoredJsonText)
          if (!candidate) {
            selfCorrectionRetries += 1
            validationErrorsResolved.push('JSON 파싱 구문 오류 자동 보정')
            feedbackPrompt = '유효한 JSON 객체만 출력하십시오.'
            continue
          }

          const domainErrors = validateDraftInvariants(candidate)
          if (domainErrors.length > 0 && attempt === 0) {
            selfCorrectionRetries += 1
            validationErrorsResolved.push(...domainErrors)
            feedbackPrompt = domainErrors.join('\n')
            continue
          }

          extractedBundle = mergeWithAstGuarantees(
            sanitizeDraftInvariants(candidate),
            parsed,
          )
          routeKind = 'GEMINI_CLOUD'
          modelName = cloudRes.modelName
          requestedModel = cloudRes.requestedModel
          fallbackNotice = cloudRes.fallbackNotice
          break
        } catch {
          break
        }
      }

      agentSteps.push({
        step: agentSteps.length + 1,
        toolName: 'gemini_structured_extraction_with_self_correction',
        inputSummary: `마스킹 프롬프트 전송 (PII ${piiSession.redactedCount}건 치환)`,
        outputSummary: `모델=${modelName}, 자기교정 재시도=${selfCorrectionRetries}회`,
        durationMs: Date.now() - llmStepStart,
      })
    }

    // 3) 내부 DB 엔티티 매핑 (Entity Disambiguation)
    const entityStepStart = Date.now()
    const entityMatches = await this.disambiguateDraftEntities(
      extractedBundle.event,
      extractedBundle.treaty,
      actorAccountId,
    )
    agentSteps.push({
      step: agentSteps.length + 1,
      toolName: 'disambiguate_internal_db_entities',
      inputSummary: `국가·인물·조약 언급 후보 매칭`,
      outputSummary: `기존 정본 매칭 성공 ${entityMatches.filter((item) => item.matchedId !== null).length}/${entityMatches.length}건`,
      durationMs: Date.now() - entityStepStart,
    })

    // 4) 연대기·법령·조약 효력일·인용 누락 정합성 자동 검수
    const verifyStepStart = Date.now()
    const consistencyWarnings = await this.verifyDraftConsistency(
      extractedBundle,
      parsed.containsSecretClause,
      actorAccountId,
    )
    agentSteps.push({
      step: agentSteps.length + 1,
      toolName: 'verify_chronological_and_normative_consistency',
      inputSummary: `생몰년·국가존속·조약발효일·수치근거 불변식 대조`,
      outputSummary: `검토 의견 ${consistencyWarnings.length}건 도출`,
      durationMs: Date.now() - verifyStepStart,
    })

    if (dto.notifyInternalChannel && actorAccountId) {
      await this.dispatchInternalNotificationAndWebhook({
        actorAccountId,
        title: `[AI 문서 검토 완료] ${extractedBundle.event.title}`,
        preview: `조항 ${parsed.clauses.length}건 파싱 · 정합성 경고 ${consistencyWarnings.length}건`,
        entityLabel: extractedBundle.event.title,
      })
    }

    const aiProcessingMs = Date.now() - startedAt
    const extractedFieldCount = countExtractedFields(extractedBundle)
    const estimatedManualMs = estimateManualEntryDurationMs(
      parsed,
      extractedBundle,
    )
    const projectedReviewMs = 45_000
    const projectedTimeSavedRatio = Math.max(
      0,
      Math.min(
        0.96,
        Number(
          (
            1 -
            (aiProcessingMs + projectedReviewMs) / Math.max(estimatedManualMs, 1)
          ).toFixed(3),
        ),
      ),
    )

    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind,
      modelName,
      containsSecretClause: parsed.containsSecretClause,
      externalCallBlocked,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsed.promptInjectionDetected,
      promptSourceForHash: parsed.normalizedText.slice(0, 4000),
      latencyMs: aiProcessingMs,
      note: `추출 필드 ${extractedFieldCount}개 · 경고 ${consistencyWarnings.length}건`,
    })

    return {
      parseResult: parseDto,
      routeKind,
      modelName,
      requestedModel,
      fallbackNotice,
      externalCallBlocked,
      selfCorrectionRetries,
      validationErrorsResolved,
      source: extractedBundle.source,
      event: extractedBundle.event,
      treaty: extractedBundle.treaty,
      laws: extractedBundle.laws,
      observations: extractedBundle.observations,
      entityMatches,
      consistencyWarnings,
      agentSteps,
      telemetryPreview: {
        extractedFieldCount,
        aiProcessingMs,
        estimatedManualMs,
        projectedTimeSavedRatio,
      },
    }
  }

  /**
   * 3단계: 사내 시스템 Tool Calling 기반 자율 정합성 감사 및 업무 처리 AI Agent.
   */
  async runAutonomousReviewAgent(
    dto: AgentReviewRequestDto,
    actorAccountId: string | undefined,
  ): Promise<AgentReviewResponseDto> {
    const startedAt = Date.now()
    const steps: AgentToolStepView[] = []
    const collectedWarnings: ConsistencyWarningItem[] = []
    let notificationCreated = false
    let webhookDispatched = false

    const tools: GeminiToolDeclaration[] = [
      {
        name: 'find_unverified_or_conflicting_records',
        description:
          'DB 내 출처(Citation)가 누락된 정량 측정값이나 서명일·발효일·파기일 역전 조약, 연대기 모순 후보를 스캔합니다.',
        parameters: {
          type: 'OBJECT',
          properties: {
            limit: { type: 'INTEGER', description: '스캔 상한 건수 (기본 10)' },
          },
        },
      },
      {
        name: 'search_internal_entities',
        description:
          '사건, 인물, 조약, 법령, 국가를 키워드로 검색하여 UUID와 기본 연대 정보를 조회합니다.',
        parameters: {
          type: 'OBJECT',
          properties: {
            keyword: { type: 'STRING', description: '검색 키워드' },
          },
          required: ['keyword'],
        },
      },
      {
        name: 'inspect_entity_graph',
        description:
          '특정 사건(event) 또는 조약(treaty)의 연결 엔티티 지식그래프를 조회합니다.',
        parameters: {
          type: 'OBJECT',
          properties: {
            kind: {
              type: 'STRING',
              description: 'event 또는 treaty',
            },
            entityId: { type: 'STRING', description: '대상 UUID' },
          },
          required: ['kind', 'entityId'],
        },
      },
    ]

    const executeInternalTool = async (
      toolName: string,
      args: Record<string, unknown>,
    ): Promise<Record<string, unknown>> => {
      if (toolName === 'find_unverified_or_conflicting_records') {
        const limitNum = Number(args.limit ?? 10)
        const scanResult = await this.scanDatabaseConsistencyIssues(
          actorAccountId,
          Math.min(Math.max(limitNum, 3), 25),
        )
        collectedWarnings.push(...scanResult.warnings)
        return {
          scannedEvents: scanResult.scannedEvents,
          scannedTreaties: scanResult.scannedTreaties,
          warningsFound: scanResult.warnings,
        }
      }
      if (toolName === 'search_internal_entities') {
        const keyword = String(args.keyword ?? '').trim()
        return this.searchEntitiesForTool(keyword, actorAccountId)
      }
      if (toolName === 'inspect_entity_graph') {
        const kind = args.kind === 'treaty' ? 'treaty' : 'event'
        const entityId = String(args.entityId ?? '').trim()
        try {
          const connections = await this.entityGraph.connections(
            kind,
            entityId,
            actorAccountId,
          )
          return {
            subject: connections.subject,
            edgeCount: connections.edges.length,
            sampleEdges: connections.edges.slice(0, 12),
          }
        } catch {
          return { error: '대상을 찾을 수 없거나 접근 권한이 없습니다.' }
        }
      }
      return { error: `알 수 없는 도구: ${toolName}` }
    }

    let summaryReport = ''
    let routeKind: AgentReviewResponseDto['routeKind'] = 'DETERMINISTIC_GUARD'
    let modelName = 'papyrus-compliance-audit-agent'
    let requestedModel: string | null = dto.preferredModel?.trim() || null
    let fallbackNotice: string | null = null

    if (this.geminiClient.isConfigured()) {
      const piiSession = await this.securityAudit.preparePiiSession(
        dto.instruction,
        actorAccountId,
      )
      try {
        const loopRes = await this.geminiClient.runAgentToolLoop({
          systemInstruction: [
            '당신은 Papyrus 사내 데이터 정합성·규범·사료 감사 AI Agent입니다.',
            '사용자의 지시를 해결하기 위해 반드시 내부 시스템 도구(find_unverified_or_conflicting_records, search_internal_entities, inspect_entity_graph)를 먼저 호출하여 실제 DB 근거를 확보한 뒤 한국어로 체계적인 감사 리포트를 작성하십시오.',
          ].join('\n'),
          userPrompt: [
            `업무 지시: ${piiSession.maskedText}`,
            dto.targetEventId ? `대상 사건 ID: ${dto.targetEventId}` : '',
            dto.targetTreatyId ? `대상 조약 ID: ${dto.targetTreatyId}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          tools,
          executeTool: executeInternalTool,
          maxIterations: 4,
          preferredModel: dto.preferredModel,
        })

        loopRes.toolLogs.forEach((logItem, idx) => {
          steps.push({
            step: idx + 1,
            toolName: logItem.toolName,
            inputSummary: JSON.stringify(logItem.args).slice(0, 140),
            outputSummary: JSON.stringify(logItem.output).slice(0, 180),
            durationMs: logItem.durationMs,
          })
        })
        summaryReport = restorePseudonymsInText(
          loopRes.finalAnswer,
          piiSession.restoreMap,
        )
        routeKind = 'GEMINI_CLOUD'
        modelName = loopRes.modelName
        requestedModel = loopRes.requestedModel
        fallbackNotice = loopRes.fallbackNotice
      } catch {
        // 외부 호출 실패 시 아래 결정론적 멀티스텝 실행으로 폴백
      }
    }

    if (!summaryReport) {
      const stepOneStart = Date.now()
      const scanRes = await this.scanDatabaseConsistencyIssues(actorAccountId, 12)
      collectedWarnings.push(...scanRes.warnings)
      steps.push({
        step: 1,
        toolName: 'find_unverified_or_conflicting_records',
        inputSummary: `사건·조약·측정값 정합성 전수 샘플 스캔`,
        outputSummary: `사건 ${scanRes.scannedEvents}건 · 조약 ${scanRes.scannedTreaties}건 점검 → 경고 ${scanRes.warnings.length}건`,
        durationMs: Date.now() - stepOneStart,
      })

      const keywordMatch = /[가-힣A-Za-z0-9]{2,}/.exec(dto.instruction)
      if (keywordMatch) {
        const stepTwoStart = Date.now()
        const entityRes = await this.searchEntitiesForTool(
          keywordMatch[0],
          actorAccountId,
        )
        steps.push({
          step: 2,
          toolName: 'search_internal_entities',
          inputSummary: `키워드="${keywordMatch[0]}"`,
          outputSummary: `연관 엔티티 조회 완료`,
          durationMs: Date.now() - stepTwoStart,
        })
        void entityRes
      }

      summaryReport = formatDeterministicAuditReport(
        dto.instruction,
        collectedWarnings,
      )
    }

    if (dto.sendInternalAlert && actorAccountId) {
      const alertRes = await this.dispatchInternalNotificationAndWebhook({
        actorAccountId,
        title: `[AI 정합성 감사 리포트] 검토 항목 ${collectedWarnings.length}건 발견`,
        preview: dto.instruction.slice(0, 200),
        entityLabel: 'AI 규범·사료 감사 에이전트',
        recordId: dto.targetEventId,
      })
      notificationCreated = alertRes.notificationCreated
      webhookDispatched = alertRes.webhookDispatched
      steps.push({
        step: steps.length + 1,
        toolName: 'dispatch_internal_review_alert',
        inputSummary: '사내 알림 센터(Notification) 및 외부 웹훅 연동 발송',
        outputSummary: `내부알림=${notificationCreated ? '발송완료' : '생략'}, 웹훅=${webhookDispatched ? '전송완료' : '미설정'}`,
        durationMs: 12,
      })
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'AGENT_REVIEW',
      routeKind,
      modelName,
      containsSecretClause: false,
      externalCallBlocked: false,
      piiRedactedCount: 0,
      piiCategories: [],
      promptInjectionDetected: false,
      promptSourceForHash: dto.instruction,
      latencyMs,
      note: `에이전트 스텝 ${steps.length}회 · 경고 ${collectedWarnings.length}건`,
    })

    return {
      summaryReport,
      routeKind,
      modelName,
      requestedModel,
      fallbackNotice,
      steps,
      warnings: collectedWarnings,
      notificationCreated,
      webhookDispatched,
      latencyMs,
    }
  }

  /**
   * 4단계: 관리자 검토 완료(Human-in-the-Loop) 후 정본 RDB 원자적 일괄 반영 + 업무 단축 시간 텔레메트리 기록.
   */
  async commitApprovedDraft(
    dto: CommitDraftRequestDto,
    actorAccountId: string | undefined,
  ): Promise<CommitDraftResponseDto> {
    const actorId = requireActorId(actorAccountId)
    const commitStart = Date.now()

    const txResult = await this.prisma.$transaction(async (tx) => {
      // 1) 출처(Source) 정본 생성
      const createdSource = await tx.source.create({
        data: {
          kind: dto.source.kind || SourceKind.ARCHIVE,
          title: dto.source.title.slice(0, 490) || dto.documentTitle.slice(0, 490),
          authors: dto.source.authors?.slice(0, 490) ?? null,
          publisher: dto.source.publisher?.slice(0, 290) ?? null,
          publishedYear: dto.source.publishedYear ?? null,
          tier: dto.source.tier ?? SourceTier.PRIMARY,
          perspective: dto.source.perspective?.slice(0, 195) ?? null,
          url: dto.source.url?.slice(0, 990) ?? null,
          createdById: actorId,
        },
      })

      let committedEventId: string | null = null
      let committedTreatyId: string | null = null
      const committedLawIds: string[] = []
      let createdObservationCount = 0
      let createdCitationCount = 0

      // 2) 사건(Event) + 단락(EventSection) + 참여국/인물 + 출처 인용 생성
      if (dto.includeEvent && dto.event.title.trim()) {
        const startCols = buildEventDateFields(dto.event.start)
        const endCols = buildEventDateFields(dto.event.end)
        const safeDomain = VALID_EVENT_DOMAINS.has(dto.event.domain)
          ? dto.event.domain
          : EventDomain.DIPLOMACY
        const safeType =
          dto.event.eventType && VALID_EVENT_TYPES.has(dto.event.eventType)
            ? dto.event.eventType
            : null

        const createdEvent = await tx.event.create({
          data: {
            title: dto.event.title.trim().slice(0, 100),
            description: dto.event.summary || null,
            domain: safeDomain,
            type: safeType,
            kind: 'SINGLE',
            location: dto.event.location?.slice(0, 250) ?? null,
            startEra: startCols.era,
            startYear: startCols.year,
            startMonth: startCols.month,
            startDay: startCols.day,
            startDate: startCols.dateObj,
            startDatePrecision: startCols.precision,
            endEra: endCols.era,
            endYear: endCols.year,
            endMonth: endCols.month,
            endDay: endCols.day,
            endDate: endCols.dateObj,
            endDatePrecision: endCols.precision,
            createdById: actorId,
          },
        })
        committedEventId = createdEvent.id

        for (const [secIdx, sec] of dto.event.sections.entries()) {
          if (!sec.content.trim()) continue
          const createdSec = await tx.eventSection.create({
            data: {
              eventId: createdEvent.id,
              title: sec.title.slice(0, 200) || `단락 ${secIdx + 1}`,
              content: `<p>${escapeHtml(sec.content)}</p>`,
              order: secIdx,
              sectionType: 'content',
            },
          })
          await tx.citation.create({
            data: {
              sourceId: createdSource.id,
              targetType: CitationTargetType.EVENT_SECTION,
              targetId: createdSec.id,
              locator: sec.title.slice(0, 180) || `단락 ${secIdx + 1}`,
              quote: sec.content.slice(0, 500),
              sortOrder: secIdx,
            },
          })
          createdCitationCount += 1
        }

        for (const [cIdx, countryPart] of dto.event.participantCountries.entries()) {
          if (
            !countryPart.matchedCountryId &&
            !countryPart.matchedHistoricalCountryId
          ) {
            continue
          }
          const safeRole = VALID_COUNTRY_ROLES.has(countryPart.role)
            ? (countryPart.role as EventCountryRole)
            : EventCountryRole.PARTICIPANT
          await tx.eventCountryRelation.create({
            data: {
              eventId: createdEvent.id,
              countryId: countryPart.matchedCountryId,
              historicalCountryId: countryPart.matchedHistoricalCountryId,
              role: safeRole,
              roleDescription: `${countryPart.name} (${safeRole})`,
              sortOrder: cIdx,
            },
          })
        }

        for (const [pIdx, personPart] of dto.event.participantPersons.entries()) {
          if (!personPart.matchedPersonId) continue
          await tx.personEvent.create({
            data: {
              eventId: createdEvent.id,
              personId: personPart.matchedPersonId,
              role: personPart.role.slice(0, 95) || '참여자',
              sortOrder: pIdx,
            },
          })
        }
      }

      // 3) 조약(Treaty) + 조항(TreatyTerm · 비밀조항 isSecret 보존) + 사건 링크 생성
      if (dto.includeTreaty && dto.treaty && dto.treaty.name.trim()) {
        const safeTreatyType = VALID_TREATY_TYPES.has(dto.treaty.treatyType)
          ? (dto.treaty.treatyType as TreatyType)
          : TreatyType.OTHER
        const signDate = parseSafeDate(dto.treaty.signDateIso) ?? new Date()

        const createdTreaty = await tx.treaty.create({
          data: {
            name: dto.treaty.name.trim().slice(0, 195),
            alias: dto.treaty.alias?.slice(0, 195) ?? null,
            type: safeTreatyType,
            signDate,
            effectiveDate: parseSafeDate(dto.treaty.effectiveDateIso),
            expiryDate: parseSafeDate(dto.treaty.expiryDateIso),
            violationDate: parseSafeDate(dto.treaty.violationDateIso),
            violationReason: dto.treaty.violationReason?.slice(0, 490) ?? null,
            location: dto.treaty.location?.slice(0, 290) ?? null,
            summary: dto.treaty.summary ?? null,
            accountId: actorId,
          },
        })
        committedTreatyId = createdTreaty.id

        for (const [tIdx, term] of dto.treaty.terms.entries()) {
          await tx.treatyTerm.create({
            data: {
              treatyId: createdTreaty.id,
              order: term.order ?? tIdx,
              title: (term.title || term.clauseCode || '').slice(0, 195) || null,
              content: term.content,
              isSecret: Boolean(term.isSecret),
            },
          })
        }

        for (const sig of dto.treaty.signatories) {
          if (
            !sig.matchedCountryId &&
            !sig.matchedHistoricalCountryId &&
            !sig.matchedPersonId
          ) {
            continue
          }
          await tx.treatySignatory.create({
            data: {
              treatyId: createdTreaty.id,
              countryId: sig.matchedCountryId,
              historicalCountryId: sig.matchedHistoricalCountryId,
              personId: sig.matchedPersonId,
              role: sig.role?.slice(0, 190) ?? null,
            },
          })
        }

        if (committedEventId) {
          await tx.treatyEventLink.create({
            data: {
              treatyId: createdTreaty.id,
              eventId: committedEventId,
              linkType: 'SIGNING',
              note: 'AI 문서 구조화 파이프라인 자동 연결',
            },
          })
        }
      }

      // 4) 법령(Law — 제N조·제M항·표결·국가 및 법분류 귀속) 생성
      if (dto.includeLaws && dto.laws.length > 0) {
        const primaryPolity =
          dto.event.participantCountries.find(
            (part) => part.matchedCountryId || part.matchedHistoricalCountryId,
          ) ??
          dto.treaty?.signatories.find(
            (sig) => sig.matchedCountryId || sig.matchedHistoricalCountryId,
          )
        const lawTypesInDb = await tx.lawType.findMany({
          select: { id: true, name: true },
        })
        const inferLawTypeId = (lawTitle: string): string | null => {
          const targetKeyword = /헌법|기본법|장전/.test(lawTitle)
            ? '헌법'
            : /율령|대전|법전/.test(lawTitle)
              ? '율령'
              : /칙령|시행령|명령/.test(lawTitle)
                ? '칙령'
                : '법률'
          const found = lawTypesInDb.find((row) =>
            row.name.includes(targetKeyword),
          )
          return found?.id ?? null
        }

        for (const lawItem of dto.laws) {
          const cleanLawName = lawItem.name.trim()
          if (!cleanLawName) continue
          let resolvedCountryId =
            lawItem.matchedCountryId ?? primaryPolity?.matchedCountryId ?? null
          const resolvedHistId =
            lawItem.matchedHistoricalCountryId ??
            primaryPolity?.matchedHistoricalCountryId ??
            null
          // 역사 국가가 연결되어 있고 현대 국가 ID가 비어 있으면 현대 계승국 연결 조회
          if (!resolvedCountryId && resolvedHistId) {
            const histRow = await tx.historicalCountry.findUnique({
              where: { id: resolvedHistId },
              select: {
                modernConnections: {
                  select: { modernCountryId: true },
                  take: 1,
                },
              },
            })
            resolvedCountryId =
              histRow?.modernConnections[0]?.modernCountryId ?? null
          }

          const createdLaw = await tx.law.create({
            data: {
              name: cleanLawName.slice(0, 145),
              articleNumber: lawItem.articleNumber,
              paragraphNumber: lawItem.paragraphNumber,
              summary: lawItem.summary || null,
              startDate: parseSafeDate(lawItem.startDateIso),
              endDate: parseSafeDate(lawItem.endDateIso),
              yeas: lawItem.yeas,
              nays: lawItem.nays,
              abstentions: lawItem.abstentions,
              lawTypeId: inferLawTypeId(cleanLawName),
              countryId: resolvedCountryId,
              historicalCountryId: resolvedHistId,
            },
          })
          committedLawIds.push(createdLaw.id)
        }
      }

      // 5) 정량 측정값(Observation) + 근거 인용(Citation) 생성
      if (
        dto.includeObservations &&
        committedEventId &&
        dto.observations.length > 0
      ) {
        for (const [obsIdx, obsDraft] of dto.observations.entries()) {
          if (!obsDraft.value && !obsDraft.low && !obsDraft.high) continue
          const metricDef = await this.findOrCreateMetricDefinition(
            tx,
            obsDraft.metricKey,
            obsDraft.metricLabel,
            actorId,
          )
          const createdObs = await tx.observation.create({
            data: {
              subjectType: ObservationSubjectType.EVENT,
              subjectId: committedEventId,
              metricId: metricDef.id,
              value: parseSafeDecimal(obsDraft.value),
              low: parseSafeDecimal(obsDraft.low),
              high: parseSafeDecimal(obsDraft.high),
              approx: Boolean(obsDraft.approx),
              atLeast: Boolean(obsDraft.atLeast),
              qualifier: obsDraft.qualifier ?? null,
              estimateRole: obsDraft.estimateRole ?? EstimateRole.PREFERRED,
              method: obsDraft.method ?? EstimateMethod.ESTIMATED,
              startEra: dto.event.start?.era ?? null,
              startYear: dto.event.start?.year ?? null,
              sortOrder: obsIdx,
              createdById: actorId,
            },
          })
          createdObservationCount += 1

          await tx.citation.create({
            data: {
              sourceId: createdSource.id,
              targetType: CitationTargetType.OBSERVATION,
              targetId: createdObs.id,
              locator: obsDraft.locator?.slice(0, 190) ?? '정량 표·본문',
              quote: obsDraft.quote ?? null,
              sortOrder: 0,
            },
          })
          createdCitationCount += 1
        }
      }

      // 6) 처리시간 단축 및 수용률 실측 텔레메트리 저장
      const estimatedManualMs = Math.max(
        60_000,
        dto.parsedClauseCount * 75_000 + dto.extractedFieldCount * 18_000,
      )
      const totalActualMs = Math.max(1000, dto.aiProcessingMs + dto.humanReviewMs)
      const timeSavedRatio = Math.max(
        0,
        Math.min(
          0.98,
          Number((1 - totalActualMs / estimatedManualMs).toFixed(4)),
        ),
      )

      const telemetryRow = await tx.aiWorkflowTelemetry.create({
        data: {
          accountId: actorId,
          documentTitle: dto.documentTitle.slice(0, 290),
          documentKind: dto.documentKind,
          documentCharCount: dto.documentCharCount,
          parsedClauseCount: dto.parsedClauseCount,
          extractedFieldCount: Math.max(1, dto.extractedFieldCount),
          acceptedFieldCount: Math.max(0, dto.acceptedFieldCount),
          selfCorrectionRetries: dto.selfCorrectionRetries,
          consistencyWarningsCount: dto.consistencyWarningsCount,
          aiProcessingMs: dto.aiProcessingMs,
          humanReviewMs: dto.humanReviewMs,
          estimatedManualMs,
          timeSavedRatio,
          committedEventId,
          committedTreatyId,
          committedLawId: committedLawIds[0] ?? null,
        },
      })

      // 사내 알림 피드(NotificationBell) 자동 연동
      await tx.notification.create({
        data: {
          entityLabel: dto.event.title.slice(0, 240) || dto.documentTitle.slice(0, 240),
          method: 'CREATE',
          ownerType: committedEventId ? 'EVENT' : 'LAW',
          actorAccountId: actorId,
          recipientAccountId: actorId,
          recordId: committedEventId ?? committedTreatyId ?? null,
          title: `[AI 구조화 등록 완료] ${dto.event.title || dto.documentTitle}`,
          preview: `처리시간 ${Math.round(timeSavedRatio * 100)}% 단축 · 조항 ${dto.parsedClauseCount}건 · 측정값 ${createdObservationCount}건 반영`,
        },
      })

      return {
        committedSourceId: createdSource.id,
        committedEventId,
        committedTreatyId,
        committedLawIds,
        createdObservationCount,
        createdCitationCount,
        telemetryRow,
        totalActualMs,
      }
    })

    // 신규 등록 엔티티만 증분 색인(Incremental Upsert)하여 즉시 RAG 검색에 반영
    const syncRes = await this.vectorService.syncIncrementalEntities({
      eventIds: txResult.committedEventId ? [txResult.committedEventId] : [],
      treatyIds: txResult.committedTreatyId ? [txResult.committedTreatyId] : [],
      lawIds: txResult.committedLawIds,
      sourceIds: [txResult.committedSourceId],
    })

    await this.securityAudit.recordAudit({
      accountId: actorId,
      operation: 'COMMIT_DRAFT',
      routeKind: 'DETERMINISTIC_GUARD',
      modelName: 'prisma-atomic-committer',
      containsSecretClause: Boolean(
        dto.treaty?.terms.some((term) => term.isSecret),
      ),
      externalCallBlocked: false,
      piiRedactedCount: 0,
      piiCategories: [],
      promptInjectionDetected: false,
      promptSourceForHash: `${dto.documentTitle}:${txResult.committedEventId ?? ''}`,
      latencyMs: Date.now() - commitStart,
      referencedEntityIds: [
        txResult.committedEventId,
        txResult.committedTreatyId,
        txResult.committedSourceId,
      ].filter((val): val is string => Boolean(val)),
      note: `수용률 ${Math.round((dto.acceptedFieldCount / Math.max(dto.extractedFieldCount, 1)) * 100)}% · 시간단축 ${Math.round(txResult.telemetryRow.timeSavedRatio * 100)}%`,
    })

    return {
      committedEventId: txResult.committedEventId,
      committedTreatyId: txResult.committedTreatyId,
      committedLawIds: txResult.committedLawIds,
      committedSourceId: txResult.committedSourceId,
      createdObservationCount: txResult.createdObservationCount,
      createdCitationCount: txResult.createdCitationCount,
      indexedVectorCount: syncRes.indexedTotal,
      telemetry: {
        id: txResult.telemetryRow.id,
        aiProcessingMs: txResult.telemetryRow.aiProcessingMs,
        humanReviewMs: txResult.telemetryRow.humanReviewMs,
        totalActualMs: txResult.totalActualMs,
        estimatedManualMs: txResult.telemetryRow.estimatedManualMs,
        timeSavedRatio: txResult.telemetryRow.timeSavedRatio,
        acceptanceRate: Number(
          (
            dto.acceptedFieldCount / Math.max(dto.extractedFieldCount, 1)
          ).toFixed(4),
        ),
      },
    }
  }

  private async resolveDocumentRawInput(dto: {
    rawText?: string
    sourceUrl?: string
    pdfBase64?: string
  }): Promise<{
    text: string
    inferredTitle: string | null
    sourceUrl: string | null
  }> {
    const parts: string[] = []
    let inferredTitle: string | null = null
    let safeUrl: string | null = null

    if (dto.sourceUrl?.trim()) {
      const parsedUrl = validateExternalHttpUrl(dto.sourceUrl.trim())
      safeUrl = parsedUrl.toString()
      const response = await fetch(safeUrl, {
        headers: {
          'User-Agent': 'PapyrusDocumentParser/1.0',
        },
      })
      if (!response.ok) {
        throw new BadRequestException(
          `문서 URL을 불러오지 못했습니다 (HTTP ${response.status})`,
        )
      }
      const htmlText = await response.text()
      const extracted = extractStructuredTextFromHtml(htmlText)
      inferredTitle = extracted.title
      if (extracted.text) parts.push(extracted.text)
    }

    if (dto.pdfBase64?.trim()) {
      const pdfText = extractBasicTextFromPdfBase64(dto.pdfBase64)
      if (pdfText) {
        parts.push(pdfText)
      } else if (this.geminiClient.isConfigured() && !(dto as { forceSecret?: boolean }).forceSecret) {
        const ocrRes = await this.geminiClient.generateTextOrJson({
          systemInstruction:
            '첨부된 PDF 문서의 제목, 장·조·항 구조, 표(마크다운 파이프 표 형식), 각주를 원문 그대로 한국어/원어 텍스트로 정확히 전사하십시오.',
          userPrompt: 'PDF 원문을 구조화된 텍스트로 전사해 주세요.',
          pdfBase64: dto.pdfBase64,
          temperature: 0,
        })
        if (ocrRes.text) parts.push(ocrRes.text)
      }
    }

    if (dto.rawText?.trim()) {
      parts.push(dto.rawText.trim())
    }

    const combined = parts.join('\n\n').trim()
    if (!combined) {
      throw new BadRequestException(
        '분석할 원문 텍스트, 문서 URL 또는 PDF 파일 중 하나를 입력해 주세요.',
      )
    }

    return { text: combined, inferredTitle, sourceUrl: safeUrl }
  }

  private async disambiguateDraftEntities(
    eventDraft: ExtractedEventDraft,
    treatyDraft: ExtractedTreatyDraft | null,
    actorAccountId: string | undefined,
  ): Promise<EntityMatchCandidate[]> {
    const candidates: EntityMatchCandidate[] = []

    const countryMentions = new Set<string>()
    for (const part of eventDraft.participantCountries) {
      if (part.name.trim()) countryMentions.add(part.name.trim())
    }
    for (const sig of treatyDraft?.signatories ?? []) {
      if (sig.countryName.trim()) countryMentions.add(sig.countryName.trim())
    }

    for (const mention of countryMentions) {
      const [modern, historical] = await Promise.all([
        this.prisma.country.findFirst({
          where: {
            OR: [
              { name: { contains: mention } },
              { fullName: { contains: mention } },
              { localName: { contains: mention } },
            ],
          },
          select: { id: true, name: true, isoCode: true },
        }),
        this.prisma.historicalCountry.findFirst({
          where: {
            OR: [{ name: { contains: mention } }, { enName: { contains: mention } }],
          },
          select: {
            id: true,
            name: true,
            startEra: true,
            startYear: true,
            endEra: true,
            endYear: true,
          },
        }),
      ])

      const eventSignedYear = eventDraft.start
        ? toSignedYear(eventDraft.start.era, eventDraft.start.year)
        : null

      // 시대 적합성 우선 판정: 역사 국가 존속 연대와 겹치면 역사 국가 우선 연결
      const useHistorical =
        historical &&
        (eventSignedYear === null ||
          eventSignedYear < 1945 ||
          !modern)

      if (useHistorical && historical) {
        for (const part of eventDraft.participantCountries) {
          if (part.name.trim() === mention) {
            part.matchedHistoricalCountryId = historical.id
          }
        }
        for (const sig of treatyDraft?.signatories ?? []) {
          if (sig.countryName.trim() === mention) {
            sig.matchedHistoricalCountryId = historical.id
          }
        }
        candidates.push({
          mention,
          entityKind: 'historicalCountry',
          matchedId: historical.id,
          matchedName: historical.name,
          subtitle: `${historical.startYear ?? '?'}~${historical.endYear ?? '현재'}`,
          confidence: 0.92,
        })
      } else if (modern) {
        for (const part of eventDraft.participantCountries) {
          if (part.name.trim() === mention) {
            part.matchedCountryId = modern.id
          }
        }
        for (const sig of treatyDraft?.signatories ?? []) {
          if (sig.countryName.trim() === mention) {
            sig.matchedCountryId = modern.id
          }
        }
        candidates.push({
          mention,
          entityKind: 'country',
          matchedId: modern.id,
          matchedName: modern.name,
          subtitle: modern.isoCode ?? '현대 국가',
          confidence: 0.9,
        })
      } else {
        candidates.push({
          mention,
          entityKind: 'country',
          matchedId: null,
          matchedName: null,
          subtitle: '미등록 국가 (신규 매핑 필요)',
          confidence: 0,
        })
      }
    }

    const personMentions = new Set<string>()
    for (const part of eventDraft.participantPersons) {
      if (part.name.trim()) personMentions.add(part.name.trim())
    }
    for (const sig of treatyDraft?.signatories ?? []) {
      if (sig.personName?.trim()) personMentions.add(sig.personName.trim())
    }

    for (const mention of personMentions) {
      const matchedPerson = await this.prisma.person.findFirst({
        where: {
          ...(actorAccountId ? { accountId: actorAccountId } : {}),
          OR: [
            { name: { contains: mention } },
            { surname: { contains: mention } },
            { originalName: { contains: mention } },
          ],
        },
        select: {
          id: true,
          name: true,
          surname: true,
          middleName: true,
          nameDisplayOrder: true,
          birthDate: true,
          deathDate: true,
          country: { select: { defaultNameDisplayOrder: true } },
        },
      })

      if (matchedPerson) {
        const fullLabel = displayPersonName(matchedPerson)
        for (const part of eventDraft.participantPersons) {
          if (part.name.trim() === mention) {
            part.matchedPersonId = matchedPerson.id
          }
        }
        for (const sig of treatyDraft?.signatories ?? []) {
          if (sig.personName?.trim() === mention) {
            sig.matchedPersonId = matchedPerson.id
          }
        }
        const bYear = matchedPerson.birthDate?.getUTCFullYear() ?? '?'
        const dYear = matchedPerson.deathDate?.getUTCFullYear() ?? '생존/미상'
        candidates.push({
          mention,
          entityKind: 'person',
          matchedId: matchedPerson.id,
          matchedName: fullLabel,
          subtitle: `${bYear}~${dYear}`,
          confidence: 0.88,
        })
      } else {
        candidates.push({
          mention,
          entityKind: 'person',
          matchedId: null,
          matchedName: null,
          subtitle: '소유 인물 정본 내 미매칭',
          confidence: 0,
        })
      }
    }

    return candidates
  }

  private async verifyDraftConsistency(
    bundle: {
      event: ExtractedEventDraft
      treaty: ExtractedTreatyDraft | null
      laws: ExtractedLawDraft[]
      observations: ExtractedObservationDraft[]
    },
    containsSecretClause: boolean,
    actorAccountId: string | undefined,
  ): Promise<ConsistencyWarningItem[]> {
    const warnings: ConsistencyWarningItem[] = []

    if (containsSecretClause) {
      warnings.push({
        severity: 'INFO',
        code: 'CONFIDENTIAL_SECRET_PROTOCOL',
        subject: bundle.treaty?.name || bundle.event.title,
        message:
          '비밀의정서·기밀 조항(isSecret=true)이 감지되어 외부 클라우드 전송 차단 및 기밀 격리 플래그가 설정되었습니다.',
        evidenceDetail: `비밀 조항 ${bundle.treaty?.terms.filter((term) => term.isSecret).length ?? 1}건`,
      })
    }

    const eventStartSigned = bundle.event.start
      ? toSignedYear(bundle.event.start.era, bundle.event.start.year)
      : null
    const eventEndSigned = bundle.event.end
      ? toSignedYear(bundle.event.end.era, bundle.event.end.year)
      : eventStartSigned

    if (
      eventStartSigned !== null &&
      eventEndSigned !== null &&
      eventStartSigned > eventEndSigned
    ) {
      warnings.push({
        severity: 'ERROR',
        code: 'EVENT_DATE_ORDER_INVALID',
        subject: bundle.event.title,
        message: '사건 시작 연도가 종료 연도보다 뒤에 있습니다.',
        evidenceDetail: `시작=${eventStartSigned}, 종료=${eventEndSigned}`,
      })
    }

    // 참여 인물 생몰년과 사건 발생 연도 정합성 검증
    for (const part of bundle.event.participantPersons) {
      if (!part.matchedPersonId || eventStartSigned === null) continue
      const person = await this.prisma.person.findFirst({
        where: actorAccountId
          ? { id: part.matchedPersonId, accountId: actorAccountId }
          : { id: part.matchedPersonId },
        select: {
          name: true,
          surname: true,
          birthEra: true,
          birthDate: true,
          deathEra: true,
          deathDate: true,
        },
      })
      if (!person) continue

      const birthSigned = person.birthDate
        ? toSignedYear(person.birthEra, person.birthDate.getUTCFullYear())
        : null
      const deathSigned = person.deathDate
        ? toSignedYear(person.deathEra, person.deathDate.getUTCFullYear())
        : null

      if (birthSigned !== null && eventStartSigned < birthSigned) {
        warnings.push({
          severity: 'ERROR',
          code: 'ANACHRONISM_BEFORE_BIRTH',
          subject: part.name,
          message: `참여 인물 '${part.name}'의 출생(${birthSigned}년) 이전에 발생한 사건(${eventStartSigned}년)으로 매핑되었습니다.`,
          evidenceDetail: `출생연도=${birthSigned} > 사건연도=${eventStartSigned}`,
        })
      }
      if (deathSigned !== null && eventStartSigned > deathSigned) {
        warnings.push({
          severity: 'ERROR',
          code: 'ANACHRONISM_AFTER_DEATH',
          subject: part.name,
          message: `참여 인물 '${part.name}'의 사망(${deathSigned}년) 이후에 발생한 사건(${eventStartSigned}년)입니다.`,
          evidenceDetail: `사망연도=${deathSigned} < 사건연도=${eventStartSigned}`,
        })
      }
    }

    // 역사적 국가 존속 기간 검증
    for (const countryPart of bundle.event.participantCountries) {
      if (!countryPart.matchedHistoricalCountryId || eventStartSigned === null) {
        continue
      }
      const hist = await this.prisma.historicalCountry.findUnique({
        where: { id: countryPart.matchedHistoricalCountryId },
        select: {
          name: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
      })
      if (!hist) continue
      const polStart = toSignedYear(hist.startEra, hist.startYear)
      const polEnd = toSignedYear(hist.endEra, hist.endYear)
      if (polStart !== null && eventStartSigned < polStart) {
        warnings.push({
          severity: 'WARNING',
          code: 'POLITY_BEFORE_FOUNDING',
          subject: hist.name,
          message: `역사 국가 '${hist.name}' 성립(${polStart}년) 이전 시점(${eventStartSigned}년) 사건입니다.`,
          evidenceDetail: `국가 존속: ${polStart}~${polEnd ?? '미상'}`,
        })
      }
      if (polEnd !== null && eventStartSigned > polEnd) {
        warnings.push({
          severity: 'WARNING',
          code: 'POLITY_AFTER_DISSOLUTION',
          subject: hist.name,
          message: `역사 국가 '${hist.name}' 소멸(${polEnd}년) 이후 시점(${eventStartSigned}년) 사건입니다.`,
          evidenceDetail: `국가 존속: ${polStart ?? '미상'}~${polEnd}`,
        })
      }
    }

    // 조약 효력일·파기일 역전 검증
    if (bundle.treaty) {
      const signDt = parseSafeDate(bundle.treaty.signDateIso)
      const effDt = parseSafeDate(bundle.treaty.effectiveDateIso)
      const violDt = parseSafeDate(bundle.treaty.violationDateIso)

      if (signDt && effDt && signDt.getTime() > effDt.getTime()) {
        warnings.push({
          severity: 'ERROR',
          code: 'TREATY_EFFECTIVE_BEFORE_SIGNING',
          subject: bundle.treaty.name,
          message: '조약 발효일(effectiveDate)이 서명일(signDate)보다 앞섭니다.',
          evidenceDetail: `서명=${bundle.treaty.signDateIso}, 발효=${bundle.treaty.effectiveDateIso}`,
        })
      }
      if (effDt && violDt && effDt.getTime() > violDt.getTime()) {
        warnings.push({
          severity: 'ERROR',
          code: 'TREATY_VIOLATION_BEFORE_EFFECTIVE',
          subject: bundle.treaty.name,
          message: '조약 파기/위반일이 발효일보다 앞섭니다.',
          evidenceDetail: `발효=${bundle.treaty.effectiveDateIso}, 파기=${bundle.treaty.violationDateIso}`,
        })
      }
    }

    // 출처 구절 없는 정량 추정치 경고
    for (const obs of bundle.observations) {
      if (!obs.quote && !obs.locator) {
        warnings.push({
          severity: 'WARNING',
          code: 'OBSERVATION_MISSING_LOCATOR',
          subject: obs.metricLabel,
          message: `정량 지표 '${obs.metricLabel}'에 원문 인용구(quote) 또는 조항/쪽수(locator)가 비어 있습니다.`,
          evidenceDetail: `값=${obs.value ?? `${obs.low ?? ''}~${obs.high ?? ''}`}`,
        })
      }
    }

    return warnings
  }

  private async scanDatabaseConsistencyIssues(
    actorAccountId: string | undefined,
    limit: number,
  ): Promise<{
    scannedEvents: number
    scannedTreaties: number
    warnings: ConsistencyWarningItem[]
  }> {
    const warnings: ConsistencyWarningItem[] = []

    const [recentTreaties, observations, sampleEvents] = await Promise.all([
      this.prisma.treaty.findMany({
        take: limit,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          name: true,
          signDate: true,
          effectiveDate: true,
          violationDate: true,
          terms: { select: { id: true, isSecret: true } },
        },
      }),
      this.prisma.observation.findMany({
        take: limit * 2,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          subjectType: true,
          subjectId: true,
          value: true,
          metric: { select: { name: true } },
        },
      }),
      this.prisma.event.findMany({
        where: {
          deletedAt: null,
          ...(actorAccountId ? { createdById: actorAccountId } : {}),
        },
        take: limit,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          title: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
      }),
    ])

    for (const tr of recentTreaties) {
      if (
        tr.effectiveDate &&
        tr.signDate.getTime() > tr.effectiveDate.getTime()
      ) {
        warnings.push({
          severity: 'ERROR',
          code: 'DB_TREATY_DATE_INVERSION',
          subject: tr.name,
          message: `조약 '${tr.name}'의 발효일이 서명일보다 앞선 상태입니다.`,
          evidenceDetail: `treatyId=${tr.id}`,
        })
      }
      if (tr.terms.length === 0) {
        warnings.push({
          severity: 'INFO',
          code: 'DB_TREATY_NO_CLAUSES',
          subject: tr.name,
          message: `조약 '${tr.name}'에 세부 조항(TreatyTerm)이 아직 구조화되어 있지 않습니다.`,
          evidenceDetail: `treatyId=${tr.id}`,
        })
      }
    }

    if (observations.length > 0) {
      const obsIds = observations.map((obs) => obs.id)
      const citations = await this.prisma.citation.findMany({
        where: {
          targetType: CitationTargetType.OBSERVATION,
          targetId: { in: obsIds },
        },
        select: { targetId: true },
      })
      const citedSet = new Set(citations.map((cit) => cit.targetId))
      for (const obs of observations) {
        if (!citedSet.has(obs.id) && warnings.length < limit) {
          warnings.push({
            severity: 'WARNING',
            code: 'DB_OBSERVATION_UNCITED',
            subject: obs.metric.name,
            message: `측정값 '${obs.metric.name}'(${String(obs.value ?? '범위값')})에 연결된 사료 인용(Citation)이 없습니다.`,
            evidenceDetail: `observationId=${obs.id}`,
          })
        }
      }
    }

    for (const evt of sampleEvents) {
      const sYear = toSignedYear(evt.startEra, evt.startYear)
      const eYear = toSignedYear(evt.endEra, evt.endYear)
      if (sYear !== null && eYear !== null && sYear > eYear) {
        warnings.push({
          severity: 'ERROR',
          code: 'DB_EVENT_YEAR_INVERSION',
          subject: evt.title,
          message: `사건 '${evt.title}'의 시작 연도(${sYear})가 종료 연도(${eYear})보다 큽니다.`,
          evidenceDetail: `eventId=${evt.id}`,
        })
      }
    }

    return {
      scannedEvents: sampleEvents.length,
      scannedTreaties: recentTreaties.length,
      warnings: warnings.slice(0, limit),
    }
  }

  private async searchEntitiesForTool(
    keyword: string,
    actorAccountId: string | undefined,
  ): Promise<Record<string, unknown>> {
    if (!keyword) return { items: [] }
    const [events, treaties, laws] = await Promise.all([
      this.prisma.event.findMany({
        where: {
          deletedAt: null,
          title: { contains: keyword },
          ...(actorAccountId ? { createdById: actorAccountId } : {}),
        },
        select: { id: true, title: true, startYear: true, domain: true },
        take: 5,
      }),
      this.prisma.treaty.findMany({
        where: { name: { contains: keyword } },
        select: { id: true, name: true, signDate: true, type: true },
        take: 5,
      }),
      this.prisma.law.findMany({
        where: { name: { contains: keyword } },
        select: { id: true, name: true, articleNumber: true, startDate: true },
        take: 5,
      }),
    ])
    return { events, treaties, laws }
  }

  private async dispatchInternalNotificationAndWebhook(params: {
    actorAccountId: string
    title: string
    preview: string
    entityLabel: string
    recordId?: string
  }): Promise<{ notificationCreated: boolean; webhookDispatched: boolean }> {
    await this.prisma.notification.create({
      data: {
        entityLabel: params.entityLabel.slice(0, 240),
        method: 'UPDATE',
        ownerType: 'EVENT',
        actorAccountId: params.actorAccountId,
        recipientAccountId: params.actorAccountId,
        recordId: params.recordId ?? null,
        title: params.title.slice(0, 245),
        preview: params.preview.slice(0, 490),
      },
    })

    let webhookDispatched = false
    const webhookUrl = process.env.AI_INTERNAL_WEBHOOK_URL?.trim()
    if (webhookUrl) {
      try {
        const parsedWebhook = validateExternalHttpUrl(webhookUrl)
        const res = await fetch(parsedWebhook.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: `${params.title}\n${params.preview}`,
          }),
        })
        webhookDispatched = res.ok
      } catch {
        webhookDispatched = false
      }
    }

    return { notificationCreated: true, webhookDispatched }
  }

  private async findOrCreateMetricDefinition(
    tx: Prisma.TransactionClient,
    metricKey: string,
    metricLabel: string,
    actorId: string,
  ): Promise<{ id: string }> {
    const cleanKey =
      metricKey
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '_')
        .slice(0, 90) || 'historical.custom_count'

    const existing = await tx.metricDefinition.findUnique({
      where: { key: cleanKey },
      select: { id: true },
    })
    if (existing) return existing

    const anyExistingByName = await tx.metricDefinition.findFirst({
      where: { name: metricLabel.slice(0, 95) },
      select: { id: true },
    })
    if (anyExistingByName) return anyExistingByName

    return tx.metricDefinition.create({
      data: {
        key: `${cleanKey}_${Date.now().toString(36)}`.slice(0, 95),
        name: metricLabel.slice(0, 95) || '정량 지표',
        domain: cleanKey.split('.')[0] || 'military',
        valueKind: MetricValueKind.COUNT,
        aggregation: MetricAggregation.SUM,
        unit: 'person',
        createdById: actorId,
      },
    })
  }
}

function toDocumentParseDto(
  parsed: RawDocumentParsedInternal,
  piiSession: {
    redactedCount: number
    categories: Array<'RRN' | 'PHONE' | 'EMAIL' | 'FINANCIAL' | 'ADDRESS' | 'LIVING_PERSON'>
    maskedText: string
  },
  parseLatencyMs: number,
): DocumentParseResponseDto {
  return {
    documentTitle: parsed.documentTitle,
    detectedKind: parsed.detectedKind,
    charCount: parsed.normalizedText.length,
    containsSecretClause: parsed.containsSecretClause,
    promptInjectionDetected: parsed.promptInjectionDetected,
    clauses: parsed.clauses,
    tables: parsed.tables,
    footnotes: parsed.footnotes,
    contextualChunks: parsed.contextualChunks,
    piiSummary: {
      redactedCount: piiSession.redactedCount,
      categories: piiSession.categories,
      maskedPreview: piiSession.maskedText.slice(0, 600),
    },
    parseLatencyMs,
  }
}

function validateExternalHttpUrl(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new BadRequestException('유효한 URL 형식이 아닙니다.')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('http 또는 https URL만 허용됩니다.')
  }
  const host = parsed.hostname.toLowerCase()
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.internal')
  ) {
    throw new BadRequestException(
      '보안 정책상 내부망/루프백 주소로의 URL 수집은 차단됩니다.',
    )
  }
  return parsed
}

interface ExtractedBundleInternal {
  source: ExtractedSourceDraft
  event: ExtractedEventDraft
  treaty: ExtractedTreatyDraft | null
  laws: ExtractedLawDraft[]
  observations: ExtractedObservationDraft[]
}

function buildDeterministicDraftFromAst(
  parsed: RawDocumentParsedInternal,
  sourceUrl: string | null,
): ExtractedBundleInternal {
  const fullDateMatch = /(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/.exec(
    parsed.normalizedText,
  )
  const yearOnlyMatch = /(?:기원전\s*(\d{1,4})\s*년|(\d{4})\s*년)/.exec(
    parsed.normalizedText,
  )

  let startDraft: ExtractedEventDraft['start'] = null
  let signDateIso: string | null = null
  if (fullDateMatch) {
    const yr = Number.parseInt(fullDateMatch[1], 10)
    const mo = Number.parseInt(fullDateMatch[2], 10)
    const dy = Number.parseInt(fullDateMatch[3], 10)
    startDraft = { era: 'AD', year: yr, month: mo, day: dy }
    signDateIso = `${String(yr).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(dy).padStart(2, '0')}`
  } else if (yearOnlyMatch) {
    if (yearOnlyMatch[1]) {
      startDraft = {
        era: 'BC',
        year: Number.parseInt(yearOnlyMatch[1], 10),
        month: null,
        day: null,
      }
    } else if (yearOnlyMatch[2]) {
      const yr = Number.parseInt(yearOnlyMatch[2], 10)
      startDraft = { era: 'AD', year: yr, month: null, day: null }
      signDateIso = `${String(yr).padStart(4, '0')}-01-01`
    }
  }

  const domain: EventDomain =
    parsed.detectedKind === 'TREATY'
      ? EventDomain.DIPLOMACY
      : parsed.detectedKind === 'LAW'
        ? EventDomain.POLITICS
        : EventDomain.MILITARY

  const eventType: EventType =
    parsed.detectedKind === 'TREATY'
      ? EventType.TREATY
      : parsed.detectedKind === 'LAW'
        ? EventType.LAW_POLICY
        : EventType.DECLARATION

  const sections = parsed.clauses.slice(0, 8).map((clause, idx) => ({
    title: clause.title
      ? `${clause.clauseCode} · ${clause.title}`
      : clause.clauseCode,
    content: clause.content,
    order: idx,
  }))

  let treatyDraft: ExtractedTreatyDraft | null = null
  if (parsed.detectedKind === 'TREATY' || parsed.detectedKind === 'MIXED') {
    treatyDraft = {
      name: parsed.documentTitle,
      alias: null,
      treatyType: parsed.containsSecretClause ? 'SECRET' : 'NON_AGGRESSION',
      signDateIso,
      effectiveDateIso: signDateIso,
      expiryDateIso: null,
      violationDateIso: null,
      violationReason: null,
      location: null,
      summary: parsed.clauses[0]?.content.slice(0, 350) ?? null,
      signatories: [],
      terms: parsed.clauses.map((clause, idx) => ({
        order: idx,
        clauseCode: clause.clauseCode,
        title: clause.title,
        content: clause.content,
        isSecret: clause.isSecret,
      })),
    }
  }

  const laws: ExtractedLawDraft[] =
    parsed.detectedKind === 'LAW' || parsed.detectedKind === 'MIXED'
      ? parsed.clauses
          .filter((clause) => clause.articleNumber !== null)
          .slice(0, 10)
          .map((clause) => ({
            name: parsed.documentTitle,
            articleNumber: clause.articleNumber,
            paragraphNumber: clause.paragraphNumber,
            summary: clause.content.slice(0, 400),
            startDateIso: signDateIso,
            endDateIso: null,
            yeas: null,
            nays: null,
            abstentions: null,
          }))
      : []

  const observations: ExtractedObservationDraft[] = []
  for (const tbl of parsed.tables) {
    for (const row of tbl.rows.slice(0, 6)) {
      if (row.length < 2) continue
      const label = row[0]
      const rawVal = row[1]
      const rangeMatch = /([\d,]+)\s*[~∼\-–]\s*([\d,]+)/.exec(rawVal)
      const singleMatch = /([\d,]+)/.exec(rawVal)
      if (rangeMatch) {
        observations.push({
          metricKey: 'military.casualties',
          metricLabel: label || '표 추출 수치',
          value: null,
          low: rangeMatch[1].replace(/,/g, ''),
          high: rangeMatch[2].replace(/,/g, ''),
          approx: /약|추정/.test(rawVal),
          atLeast: false,
          qualifier: row[2] ?? null,
          estimateRole: /논쟁|주장|공식/.test(rawVal + (row[2] ?? ''))
            ? EstimateRole.DISPUTED
            : EstimateRole.PREFERRED,
          method: /공식/.test(rawVal + (row[2] ?? ''))
            ? EstimateMethod.OFFICIAL_CLAIM
            : EstimateMethod.ESTIMATED,
          quote: tbl.rawText.slice(0, 220),
          locator: `표 ${tbl.index + 1}`,
        })
      } else if (singleMatch) {
        observations.push({
          metricKey: 'military.personnel',
          metricLabel: label || '표 추출 수치',
          value: singleMatch[1].replace(/,/g, ''),
          low: null,
          high: null,
          approx: /약|추정/.test(rawVal),
          atLeast: /이상|\+/.test(rawVal),
          qualifier: row[2] ?? null,
          estimateRole: EstimateRole.PREFERRED,
          method: EstimateMethod.COUNTED,
          quote: tbl.rawText.slice(0, 220),
          locator: `표 ${tbl.index + 1}`,
        })
      }
    }
  }

  return {
    source: {
      kind:
        parsed.detectedKind === 'TREATY' || parsed.detectedKind === 'LAW'
          ? SourceKind.OFFICIAL
          : SourceKind.ARCHIVE,
      title: parsed.documentTitle,
      authors: null,
      publisher: parsed.footnotes[0]?.quote.slice(0, 120) ?? null,
      publishedYear: startDraft?.year ?? null,
      tier:
        parsed.detectedKind === 'TREATY' || parsed.detectedKind === 'LAW'
          ? SourceTier.PRIMARY
          : SourceTier.SECONDARY,
      perspective: null,
      url: sourceUrl,
    },
    event: {
      title: parsed.documentTitle.slice(0, 100),
      domain,
      eventType,
      summary:
        parsed.clauses[0]?.content.slice(0, 400) ??
        parsed.normalizedText.slice(0, 400),
      location: null,
      start: startDraft,
      end: startDraft,
      sections,
      participantCountries: [],
      participantPersons: [],
    },
    treaty: treatyDraft,
    laws,
    observations,
  }
}

function mergeWithAstGuarantees(
  llmBundle: ExtractedBundleInternal,
  parsed: RawDocumentParsedInternal,
): ExtractedBundleInternal {
  // AST 파서가 잡아낸 비밀 조항(isSecret) 플래그가 LLM 출력에서 누락되지 않도록 보강
  if (llmBundle.treaty && parsed.clauses.some((clause) => clause.isSecret)) {
    for (const term of llmBundle.treaty.terms) {
      if (
        /(비밀|극비|secret)/i.test(`${term.clauseCode} ${term.title ?? ''} ${term.content}`)
      ) {
        term.isSecret = true
      }
    }
    if (
      !llmBundle.treaty.terms.some((term) => term.isSecret) &&
      parsed.clauses.some((clause) => clause.isSecret)
    ) {
      for (const secretClause of parsed.clauses.filter((cl) => cl.isSecret)) {
        llmBundle.treaty.terms.push({
          order: llmBundle.treaty.terms.length,
          clauseCode: secretClause.clauseCode,
          title: secretClause.title,
          content: secretClause.content,
          isSecret: true,
        })
      }
    }
  }
  return llmBundle
}

function validateDraftInvariants(bundle: ExtractedBundleInternal): string[] {
  const errors: string[] = []
  if (!bundle.event?.title?.trim()) {
    errors.push('event.title은 비어 있을 수 없습니다.')
  }
  if (bundle.event?.domain && !VALID_EVENT_DOMAINS.has(bundle.event.domain)) {
    errors.push(`event.domain 값(${bundle.event.domain})이 허용 enum 밖입니다.`)
  }
  if (
    bundle.event?.eventType &&
    !VALID_EVENT_TYPES.has(bundle.event.eventType)
  ) {
    errors.push(
      `event.eventType 값(${bundle.event.eventType})이 허용 enum 밖입니다.`,
    )
  }
  if (bundle.event?.start) {
    try {
      normalizePoint(bundle.event.start, 'event.start')
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'event.start 날짜 오류')
    }
  }
  if (bundle.event?.end) {
    try {
      normalizePoint(bundle.event.end, 'event.end')
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'event.end 날짜 오류')
    }
  }
  return errors
}

function sanitizeDraftInvariants(
  bundle: ExtractedBundleInternal,
): ExtractedBundleInternal {
  if (!VALID_EVENT_DOMAINS.has(bundle.event.domain)) {
    bundle.event.domain = EventDomain.OTHER
  }
  if (
    bundle.event.eventType &&
    !VALID_EVENT_TYPES.has(bundle.event.eventType)
  ) {
    bundle.event.eventType = null
  }
  if (bundle.event.start) {
    try {
      normalizePoint(bundle.event.start, 'start')
    } catch {
      bundle.event.start = null
    }
  }
  if (bundle.event.end) {
    try {
      normalizePoint(bundle.event.end, 'end')
    } catch {
      bundle.event.end = null
    }
  }
  return bundle
}

function tryParseDraftJson(rawText: string): ExtractedBundleInternal | null {
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/```\s*$/, '')
      .trim()
    const parsed = JSON.parse(cleaned) as Partial<ExtractedBundleInternal>
    if (!parsed || typeof parsed !== 'object' || !parsed.event) return null
    return {
      source: {
        kind: parsed.source?.kind ?? SourceKind.OFFICIAL,
        title: parsed.source?.title ?? parsed.event.title ?? '추출 사료',
        authors: parsed.source?.authors ?? null,
        publisher: parsed.source?.publisher ?? null,
        publishedYear: parsed.source?.publishedYear ?? null,
        tier: parsed.source?.tier ?? SourceTier.PRIMARY,
        perspective: parsed.source?.perspective ?? null,
        url: parsed.source?.url ?? null,
      },
      event: {
        title: parsed.event.title ?? '추출 사건',
        domain: parsed.event.domain ?? EventDomain.DIPLOMACY,
        eventType: parsed.event.eventType ?? null,
        summary: parsed.event.summary ?? '',
        location: parsed.event.location ?? null,
        start: parsed.event.start ?? null,
        end: parsed.event.end ?? null,
        sections: Array.isArray(parsed.event.sections)
          ? parsed.event.sections
          : [],
        participantCountries: Array.isArray(parsed.event.participantCountries)
          ? parsed.event.participantCountries.map((countryItem) => ({
              name: countryItem.name ?? '',
              role: countryItem.role ?? 'PARTICIPANT',
              matchedCountryId: null,
              matchedHistoricalCountryId: null,
            }))
          : [],
        participantPersons: Array.isArray(parsed.event.participantPersons)
          ? parsed.event.participantPersons.map((personItem) => ({
              name: personItem.name ?? '',
              role: personItem.role ?? '참여자',
              matchedPersonId: null,
            }))
          : [],
      },
      treaty: parsed.treaty
        ? {
            name: parsed.treaty.name ?? parsed.event.title ?? '조약',
            alias: parsed.treaty.alias ?? null,
            treatyType: parsed.treaty.treatyType ?? 'OTHER',
            signDateIso: parsed.treaty.signDateIso ?? null,
            effectiveDateIso: parsed.treaty.effectiveDateIso ?? null,
            expiryDateIso: parsed.treaty.expiryDateIso ?? null,
            violationDateIso: parsed.treaty.violationDateIso ?? null,
            violationReason: parsed.treaty.violationReason ?? null,
            location: parsed.treaty.location ?? null,
            summary: parsed.treaty.summary ?? null,
            signatories: Array.isArray(parsed.treaty.signatories)
              ? parsed.treaty.signatories.map((sig) => ({
                  countryName: sig.countryName ?? '',
                  personName: sig.personName ?? null,
                  role: sig.role ?? null,
                  matchedCountryId: null,
                  matchedHistoricalCountryId: null,
                  matchedPersonId: null,
                }))
              : [],
            terms: Array.isArray(parsed.treaty.terms) ? parsed.treaty.terms : [],
          }
        : null,
      laws: Array.isArray(parsed.laws) ? parsed.laws : [],
      observations: Array.isArray(parsed.observations)
        ? parsed.observations
        : [],
    }
  } catch {
    return null
  }
}

function buildExtractionSystemPrompt(): string {
  return [
    '당신은 법률·조약·역사 사료 구조화 전문 AI 엔지니어입니다.',
    '입력된 사료/조약/법령 원문에서 정형 JSON을 추출하십시오.',
    '- event.domain 허용값: POLITICS, DIPLOMACY, MILITARY, ECONOMY, SOCIETY, CULTURE, RELIGION, SCIENCE, OTHER',
    '- event.eventType 허용값: WAR, WAR_DECLARATION, BATTLE, UPRISING, TREATY, SUMMIT, DECLARATION, CRISIS, STATEHOOD, TERRITORY, LAW_POLICY, JUSTICE, ELECTION, INCIDENT 등',
    '- 날짜(start/end): era는 BC 또는 AD, year는 양의 정수(1~9999), 일(day)이 있으면 반드시 월(month)도 채우십시오.',
    '- 조약 문서일 경우 treaty 객체와 세부 조항(terms)을 빠짐없이 분리하고, 비밀의정서/기밀 조항은 isSecret=true로 표시하십시오.',
    '- 법령 문서일 경우 laws 배열에 제N조(articleNumber), 제M항(paragraphNumber), 찬반 표결(yeas/nays)을 추출하십시오.',
    '- 병력·사상자·배상금·의석 등 모든 정량 수치는 observations 배열로 분리하고 범위(low/high), 근사 여부(approx), 단서(qualifier), 원문 인용(quote)과 위치(locator)를 함께 기록하십시오.',
  ].join('\n')
}

const EXTRACTION_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    source: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING' },
        title: { type: 'STRING' },
        authors: { type: 'STRING', nullable: true },
        publisher: { type: 'STRING', nullable: true },
        publishedYear: { type: 'INTEGER', nullable: true },
        tier: { type: 'STRING' },
        perspective: { type: 'STRING', nullable: true },
      },
      required: ['kind', 'title', 'tier'],
    },
    event: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        domain: { type: 'STRING' },
        eventType: { type: 'STRING', nullable: true },
        summary: { type: 'STRING' },
        location: { type: 'STRING', nullable: true },
        start: {
          type: 'OBJECT',
          nullable: true,
          properties: {
            era: { type: 'STRING' },
            year: { type: 'INTEGER' },
            month: { type: 'INTEGER', nullable: true },
            day: { type: 'INTEGER', nullable: true },
          },
          required: ['era', 'year'],
        },
        end: {
          type: 'OBJECT',
          nullable: true,
          properties: {
            era: { type: 'STRING' },
            year: { type: 'INTEGER' },
            month: { type: 'INTEGER', nullable: true },
            day: { type: 'INTEGER', nullable: true },
          },
          required: ['era', 'year'],
        },
        sections: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              content: { type: 'STRING' },
              order: { type: 'INTEGER' },
            },
            required: ['title', 'content', 'order'],
          },
        },
        participantCountries: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              role: { type: 'STRING' },
            },
            required: ['name', 'role'],
          },
        },
        participantPersons: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              role: { type: 'STRING' },
            },
            required: ['name', 'role'],
          },
        },
      },
      required: ['title', 'domain', 'summary', 'sections', 'participantCountries', 'participantPersons'],
    },
    treaty: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        name: { type: 'STRING' },
        alias: { type: 'STRING', nullable: true },
        treatyType: { type: 'STRING' },
        signDateIso: { type: 'STRING', nullable: true },
        effectiveDateIso: { type: 'STRING', nullable: true },
        expiryDateIso: { type: 'STRING', nullable: true },
        violationDateIso: { type: 'STRING', nullable: true },
        violationReason: { type: 'STRING', nullable: true },
        location: { type: 'STRING', nullable: true },
        summary: { type: 'STRING', nullable: true },
        signatories: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              countryName: { type: 'STRING' },
              personName: { type: 'STRING', nullable: true },
              role: { type: 'STRING', nullable: true },
            },
            required: ['countryName'],
          },
        },
        terms: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              order: { type: 'INTEGER' },
              clauseCode: { type: 'STRING' },
              title: { type: 'STRING', nullable: true },
              content: { type: 'STRING' },
              isSecret: { type: 'BOOLEAN' },
            },
            required: ['order', 'clauseCode', 'content', 'isSecret'],
          },
        },
      },
      required: ['name', 'treatyType', 'signatories', 'terms'],
    },
    laws: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          articleNumber: { type: 'INTEGER', nullable: true },
          paragraphNumber: { type: 'INTEGER', nullable: true },
          summary: { type: 'STRING' },
          startDateIso: { type: 'STRING', nullable: true },
          endDateIso: { type: 'STRING', nullable: true },
          yeas: { type: 'INTEGER', nullable: true },
          nays: { type: 'INTEGER', nullable: true },
          abstentions: { type: 'INTEGER', nullable: true },
        },
        required: ['name', 'summary'],
      },
    },
    observations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          metricKey: { type: 'STRING' },
          metricLabel: { type: 'STRING' },
          value: { type: 'STRING', nullable: true },
          low: { type: 'STRING', nullable: true },
          high: { type: 'STRING', nullable: true },
          approx: { type: 'BOOLEAN' },
          atLeast: { type: 'BOOLEAN' },
          qualifier: { type: 'STRING', nullable: true },
          estimateRole: { type: 'STRING', nullable: true },
          method: { type: 'STRING', nullable: true },
          quote: { type: 'STRING', nullable: true },
          locator: { type: 'STRING', nullable: true },
        },
        required: ['metricKey', 'metricLabel', 'approx', 'atLeast'],
      },
    },
  },
  required: ['source', 'event', 'laws', 'observations'],
}

function countExtractedFields(bundle: ExtractedBundleInternal): number {
  let count = 5
  count += bundle.event.sections.length * 2
  count += bundle.event.participantCountries.length * 2
  count += bundle.event.participantPersons.length * 2
  if (bundle.treaty) {
    count += 6 + bundle.treaty.terms.length * 3 + bundle.treaty.signatories.length * 2
  }
  count += bundle.laws.length * 4
  count += bundle.observations.length * 5
  return count
}

function estimateManualEntryDurationMs(
  parsed: RawDocumentParsedInternal,
  bundle: ExtractedBundleInternal,
): number {
  const readingMs = Math.max(45_000, Math.round((parsed.normalizedText.length / 450) * 60_000))
  const fieldTypingMs = countExtractedFields(bundle) * 16_000
  return readingMs + fieldTypingMs
}

function buildEventDateFields(draft: ExtractedEventDraft['start']): {
  era: 'BC' | 'AD' | null
  year: number | null
  month: number | null
  day: number | null
  precision: string | null
  dateObj: Date | null
} {
  if (!draft) {
    return {
      era: null,
      year: null,
      month: null,
      day: null,
      precision: null,
      dateObj: null,
    }
  }
  try {
    const norm = normalizePoint(draft, 'date')
    const dateObj =
      norm.era === 'AD' && norm.year >= 1000
        ? new Date(
            Date.UTC(norm.year, (norm.month ?? 1) - 1, norm.day ?? 1),
          )
        : null
    return {
      era: norm.era,
      year: norm.year,
      month: norm.month,
      day: norm.day,
      precision: norm.precision,
      dateObj,
    }
  } catch {
    return {
      era: null,
      year: null,
      month: null,
      day: null,
      precision: null,
      dateObj: null,
    }
  }
}

function parseSafeDate(isoStr: string | null | undefined): Date | null {
  if (!isoStr) return null
  const parsed = new Date(isoStr)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseSafeDecimal(
  valStr: string | null | undefined,
): Prisma.Decimal | null {
  if (valStr == null || !String(valStr).trim()) return null
  const cleaned = String(valStr).replace(/,/g, '').trim()
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null
  return new Prisma.Decimal(cleaned)
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function formatDeterministicAuditReport(
  instruction: string,
  warnings: ConsistencyWarningItem[],
): string {
  const lines = [
    `### 사내 규범·사료 정합성 감사 결과 리포트`,
    `- **검토 지시**: ${instruction}`,
    `- **탐지된 정합성·출처 보완 항목**: 총 **${warnings.length}건**\n`,
  ]
  if (warnings.length === 0) {
    lines.push('- 스캔된 최근 사건·조약·측정값 범위에서 시점 역전이나 출처 누락이 발견되지 않았습니다.')
  } else {
    for (const warn of warnings.slice(0, 10)) {
      lines.push(
        `- **[${warn.severity} · ${warn.code}] ${warn.subject}**: ${warn.message} *(${warn.evidenceDetail})*`,
      )
    }
  }
  return lines.join('\n')
}
