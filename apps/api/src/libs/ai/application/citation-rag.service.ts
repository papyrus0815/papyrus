import { Injectable } from '@nestjs/common'
import { EntityGraphService } from '../../entity-graph/application/entity-graph.service'
import { ObservationService } from '../../evidence/application/observation.service'

import type {
  RagDisputedMetricRow,
  RagGraphEdgeSummary,
  RagQueryRequestDto,
  RagQueryResponseDto,
} from '../domain/ai.types'
import { sanitizePromptInjection } from '../domain/document-parser'
import { restorePseudonymsInText } from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import {
  QdrantVectorService,
  toSignedYear,
} from '../infrastructure/qdrant-vector.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

@Injectable()
export class CitationRagService {
  constructor(
    private readonly vectorService: QdrantVectorService,
    private readonly geminiClient: GeminiClientService,
    private readonly entityGraph: EntityGraphService,
    private readonly observationService: ObservationService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async queryGroundedRag(
    dto: RagQueryRequestDto,
    actorAccountId: string | undefined,
  ): Promise<RagQueryResponseDto> {
    const startedAt = Date.now()
    const topK = Math.min(Math.max(dto.topK ?? 6, 3), 12)
    const includeSecret = Boolean(dto.includeSecretClauses)
    const signedCutoff = toSignedYear(dto.cutoffEra ?? 'AD', dto.cutoffYear)

    const injectionCheck = sanitizePromptInjection(dto.question)
    const safeQuestion = injectionCheck.sanitized

    const citations = await this.vectorService.searchHybrid({
      query: safeQuestion,
      actorAccountId,
      includeSecretClauses: includeSecret,
      signedCutoffYear: signedCutoff,
      domainFilter: dto.domainFilter ?? null,
      topK,
      mode: 'v3',
    })

    // 상위 사건·조약 엔티티에 대해 1-Hop 지식그래프 및 정량 측정값(학설 대립 포함) 병렬 보강
    const topEventIds = [
      ...new Set(
        citations
          .filter((cit) => cit.docKind === 'EVENT_SECTION')
          .map((cit) => cit.subjectId),
      ),
    ].slice(0, 3)

    const topTreatyIds = [
      ...new Set(
        citations
          .filter((cit) => cit.docKind === 'TREATY_TERM')
          .map((cit) => cit.subjectId),
      ),
    ].slice(0, 2)

    const graphConnections: RagGraphEdgeSummary[] = []
    const disputedMetrics: RagDisputedMetricRow[] = []

    await Promise.all([
      ...topEventIds.map(async (eventId) => {
        try {
          const [graph, observations] = await Promise.all([
            this.entityGraph.connections('event', eventId, actorAccountId),
            this.observationService.listForEvent(eventId),
          ])
          for (const edge of graph.edges.slice(0, 5)) {
            graphConnections.push({
              fromLabel: graph.subject.label,
              relationLabel: edge.relationLabel,
              toLabel: edge.target.label,
              toKind: edge.target.kind,
              toId: edge.target.id,
            })
          }
          const groupedByMetric = new Map<
            string,
            Array<(typeof observations)[number]>
          >()
          for (const obs of observations) {
            const list = groupedByMetric.get(obs.metric.name) ?? []
            list.push(obs)
            groupedByMetric.set(obs.metric.name, list)
          }
          for (const [metricName, obsRows] of groupedByMetric.entries()) {
            const preferred = obsRows.find(
              (row) => row.estimateRole === 'PREFERRED' || obsRows.length === 1,
            )
            const others = obsRows.filter((row) => row !== preferred)
            disputedMetrics.push({
              eventTitle: graph.subject.label,
              metricName,
              preferredValue: preferred ? formatObsRow(preferred) : null,
              disputedOrAltValues: others.map(
                (row) =>
                  `${formatObsRow(row)} (${row.estimateRole ?? '대안'})`,
              ),
              qualifierNote:
                preferred?.qualifier ?? others[0]?.qualifier ?? null,
            })
          }
        } catch {
          // 권한 범위 밖이거나 삭제된 대상은 조용히 스킵
        }
      }),
      ...topTreatyIds.map(async (treatyId) => {
        try {
          const graph = await this.entityGraph.connections(
            'treaty',
            treatyId,
            actorAccountId,
          )
          for (const edge of graph.edges.slice(0, 5)) {
            graphConnections.push({
              fromLabel: graph.subject.label,
              relationLabel: edge.relationLabel,
              toLabel: edge.target.label,
              toKind: edge.target.kind,
              toId: edge.target.id,
            })
          }
        } catch {
          // 스킵
        }
      }),
    ])

    const containsSecret = citations.some((cit) => cit.isSecret)
    const temporalCutoffLabel =
      dto.cutoffYear != null
        ? `${dto.cutoffEra === 'BC' ? 'BC ' : 'AD '}${dto.cutoffYear}년 이전 시점 제한 적용 (미래 사료 차단)`
        : null

    const contextBlock = buildGroundedContextPrompt(
      citations,
      disputedMetrics,
      graphConnections,
    )

    let answer = ''
    let routeKind: RagQueryResponseDto['routeKind'] = 'DETERMINISTIC_GUARD'
    let modelName = 'papyrus-extractive-citation-guard'
    let requestedModel: string | null = dto.preferredModel?.trim() || null
    let fallbackNotice: string | null = null
    let externalCallBlocked = false
    let piiRedactedCount = 0
    let piiCategories: Array<'RRN' | 'PHONE' | 'EMAIL' | 'FINANCIAL' | 'ADDRESS' | 'LIVING_PERSON'> = []

    const systemInstruction = [
      '당신은 Papyrus의 무환각(Zero-Hallucination) 법률·조약·사료 근거 기반 전문 분석 AI입니다.',
      '반드시 제공된 [근거 청크 C1~Cn], [정량 측정값 정본], [엔티티 관계 그래프] 안의 사실만 사용하여 한국어로 답변하십시오.',
      '규칙:',
      '1. 모든 핵심 문장 끝에 반드시 인라인 각주(예: [C1], [C1][C3])를 표기하십시오.',
      '2. 제공된 근거에 없는 사실·조항 번호·수치는 절대 추측하지 말고 "등록된 사료·법령 내에서 확인되지 않습니다"라고 명시하십시오.',
      '3. 정량 측정값에 채택값(PREFERRED)과 대안/논쟁 학설(ALTERNATIVE/DISPUTED)이 함께 있으면 양측 수치를 반드시 병기하십시오.',
      temporalCutoffLabel
        ? `4. 시점 제한 브리핑 모드(${temporalCutoffLabel}): 기준 연도 이후의 후대 결과를 암시하지 말고 당대 시점의 정세·효력 규범 기준으로 서술하십시오.`
        : '4. 법령·조약 언급 시 조항 위치(제N조 등)와 발효·파기 맥락을 명확히 구분하십시오.',
    ].join('\n')

    if (citations.length === 0) {
      answer =
        '현재 권한 범위 및 지정된 시점 필터 내에서 질의와 일치하는 등록된 사료·법령·조약 근거를 찾지 못했습니다. (환각 방지를 위해 근거 없는 생성을 수행하지 않습니다.)'
    } else if (containsSecret) {
      // 기밀 조항 포함 시 외부 Gemini Cloud 호출을 엄격히 차단한다.
      externalCallBlocked = true
      const localRes = await this.geminiClient.generateConfidentialLocal({
        systemInstruction,
        userPrompt: `질문: ${safeQuestion}\n\n${contextBlock}`,
      })
      if (localRes) {
        answer = localRes.text
        routeKind = 'LOCAL_CONFIDENTIAL_LLM'
        modelName = localRes.modelName
      } else {
        answer = buildDeterministicGroundedAnswer(
          safeQuestion,
          citations,
          disputedMetrics,
          graphConnections,
          true,
          temporalCutoffLabel,
        )
        routeKind = 'DETERMINISTIC_GUARD'
        modelName = 'confidential-local-extractive-guard'
      }
    } else if (this.geminiClient.isConfigured()) {
      const piiSession = await this.securityAudit.preparePiiSession(
        `질문: ${safeQuestion}\n\n${contextBlock}`,
        actorAccountId,
      )
      piiRedactedCount = piiSession.redactedCount
      piiCategories = piiSession.categories

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: piiSession.maskedText,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        answer = restorePseudonymsInText(cloudRes.text, piiSession.restoreMap)
        routeKind = 'GEMINI_CLOUD'
        modelName = cloudRes.modelName
        requestedModel = cloudRes.requestedModel
        fallbackNotice = cloudRes.fallbackNotice
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'API 호출 예외'
        answer =
          buildDeterministicGroundedAnswer(
            safeQuestion,
            citations,
            disputedMetrics,
            graphConnections,
            false,
            temporalCutoffLabel,
          ) + `\n\n*(참고: 외부 Gemini 호출 중 예외[${errMsg}]가 발생하여 서버 내 결정론적 근거 합성 가드로 전환되었습니다.)*`
      }
    } else {
      answer = buildDeterministicGroundedAnswer(
        safeQuestion,
        citations,
        disputedMetrics,
        graphConnections,
        false,
        temporalCutoffLabel,
      )
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: temporalCutoffLabel ? 'TIME_BRIEFING' : 'RAG_QUERY',
      routeKind,
      modelName,
      containsSecretClause: containsSecret,
      externalCallBlocked,
      piiRedactedCount,
      piiCategories,
      promptInjectionDetected: injectionCheck.detected,
      promptSourceForHash: `${safeQuestion}::${citations.map((cit) => cit.chunkId).join(',')}`,
      latencyMs,
      referencedEntityIds: citations.map((cit) => cit.subjectId),
      note: `검색 근거 ${citations.length}건 · 그래프 ${graphConnections.length}건`,
    })

    return {
      answer,
      routeKind,
      modelName,
      requestedModel,
      fallbackNotice,
      externalCallBlocked,
      temporalCutoffApplied: temporalCutoffLabel,
      aclScopeSummary: actorAccountId
        ? `공유 정본(PUBLIC) + 본인 소유 엔티티(${actorAccountId.slice(0, 8)}…) 격리 적용`
        : '공유 정본(PUBLIC) 전용 스코프',
      piiRedactedCount,
      citations,
      disputedMetrics: disputedMetrics.slice(0, 8),
      graphConnections: graphConnections.slice(0, 10),
      latencyMs,
    }
  }
}

function formatObsRow(row: {
  value: string | null
  low: string | null
  high: string | null
  approx: boolean
  metric: { unit: string | null }
}): string {
  const approxPrefix = row.approx ? '약 ' : ''
  const unitSuffix = row.metric.unit ? ` ${row.metric.unit}` : ''
  if (row.value != null) return `${approxPrefix}${row.value}${unitSuffix}`
  if (row.low != null && row.high != null) {
    return `${approxPrefix}${row.low}~${row.high}${unitSuffix}`
  }
  return '기록값'
}

function buildGroundedContextPrompt(
  citations: RagQueryResponseDto['citations'],
  metrics: RagDisputedMetricRow[],
  edges: RagGraphEdgeSummary[],
): string {
  const chunkLines = citations.map(
    (cit) =>
      `[${cit.refKey}] (${cit.docKind} | 제목: ${cit.title} | 위치: ${cit.locator ?? '본문'} | 층위: ${cit.sourceTier ?? '미분류'} | 시점: ${cit.yearLabel ?? '미상'}${cit.isSecret ? ' | 기밀조항' : ''})\n${cit.snippet}`,
  )

  const metricLines = metrics.map(
    (metric) =>
      `- ${metric.eventTitle} · ${metric.metricName}: 채택값=${metric.preferredValue ?? '없음'}${metric.disputedOrAltValues.length > 0 ? ` / 대안·논쟁=${metric.disputedOrAltValues.join(', ')}` : ''}${metric.qualifierNote ? ` (단서: ${metric.qualifierNote})` : ''}`,
  )

  const edgeLines = edges.map(
    (edge) => `- ${edge.fromLabel} --[${edge.relationLabel}]--> ${edge.toLabel}`,
  )

  return [
    '=== [근거 청크 목록] ===',
    chunkLines.join('\n\n'),
    metricLines.length > 0
      ? `\n=== [정량 측정값 정본 및 학설 비교] ===\n${metricLines.join('\n')}`
      : '',
    edgeLines.length > 0
      ? `\n=== [엔티티 지식 그래프 연결] ===\n${edgeLines.join('\n')}`
      : '',
  ]
    .filter((block) => block.length > 0)
    .join('\n')
}

function buildDeterministicGroundedAnswer(
  question: string,
  citations: RagQueryResponseDto['citations'],
  metrics: RagDisputedMetricRow[],
  edges: RagGraphEdgeSummary[],
  isConfidentialMode: boolean,
  temporalCutoffLabel: string | null,
): string {
  const lines: string[] = []
  if (isConfidentialMode) {
    lines.push(
      '🔒 **[보안 정책 안내]** 검색된 근거에 **기밀 조항(`isSecret=true`)** 이 포함되어 외부 클라우드 LLM 전송을 자동 차단하고 서버 내부 보안 합성 모드로 응답을 생성했습니다.\n',
    )
  }
  if (temporalCutoffLabel) {
    lines.push(`⏱️ **[시점 제한 브리핑]** ${temporalCutoffLabel}\n`)
  }

  lines.push(`### 질의 관련 핵심 사료·법령·조약 근거 요약 (${question})\n`)
  citations.slice(0, 5).forEach((cit) => {
    const tierBadge = cit.sourceTier ? ` · ${cit.sourceTier} 사료` : ''
    const secretBadge = cit.isSecret ? ' · 🔒비밀조항' : ''
    lines.push(
      `- **${cit.title}** (${cit.locator ?? '본문'}${cit.yearLabel ? `, ${cit.yearLabel}` : ''}${tierBadge}${secretBadge}): ${cit.snippet} **[${cit.refKey}]**`,
    )
  })

  if (metrics.length > 0) {
    lines.push('\n### 정량 지표 및 학설 대립 비교 (Observation 정본)')
    for (const metric of metrics.slice(0, 5)) {
      const altPart =
        metric.disputedOrAltValues.length > 0
          ? ` | 대안·논쟁 추정치: ${metric.disputedOrAltValues.join(', ')}`
          : ''
      lines.push(
        `- **${metric.eventTitle} — ${metric.metricName}**: 대표 채택값 \`${metric.preferredValue ?? '-'}\`${altPart}${metric.qualifierNote ? ` *(단서: ${metric.qualifierNote})*` : ''}`,
      )
    }
  }

  if (edges.length > 0) {
    lines.push('\n### 연관 엔티티 그래프 맥락')
    for (const edge of edges.slice(0, 5)) {
      lines.push(
        `- ${edge.fromLabel} → *${edge.relationLabel}* → **${edge.toLabel}**`,
      )
    }
  }

  return lines.join('\n')
}
