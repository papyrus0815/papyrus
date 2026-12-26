import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  HistoricalTransitionAssistRequestDto,
  HistoricalTransitionAssistResponseDto,
  HistoricalTransitionCandidateDto,
} from '../domain/ai-historical-transition.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  type AiTransitionMention,
  classifyTransitionCandidate,
  type ExistingTransitionRef,
  matchingRowsFor,
  parseAiTransitions,
  periodLabelFromYears,
  searchNamesFor,
  signedCountryYear,
  toTransitionMatchDto,
  TRANSITION_EVENT_TYPES,
  type TransitionCountryRow,
  type TransitionEgoContext,
} from '../domain/historical-transition-match'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

const TRANSITION_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    direction: { type: 'STRING', enum: ['predecessor', 'successor'] },
    name: { type: 'STRING' },
    originalName: { type: 'STRING', nullable: true },
    startYear: { type: 'INTEGER', nullable: true },
    endYear: { type: 'INTEGER', nullable: true },
    eventType: { type: 'STRING', enum: [...TRANSITION_EVENT_TYPES] },
    transitionScope: { type: 'STRING', enum: ['STATE_SUCCESSION', 'REGIME_CHANGE'], nullable: true },
    evidence: { type: 'STRING' },
  },
  required: ['direction', 'name', 'eventType', 'evidence'],
}

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: { transitions: { type: 'ARRAY', items: TRANSITION_SCHEMA } },
  required: ['transitions'],
}

const COUNTRY_ROW_SELECT = {
  id: true,
  name: true,
  enName: true,
  startEra: true,
  startYear: true,
  endEra: true,
  endYear: true,
} as const

const ENTITY_KIND_LABEL: Record<string, string> = {
  STATE: '국가',
  REGIME: '정권·군정',
  PERIOD: '시대',
  PEOPLE: '집단',
}

const MAX_DESCRIPTION_CHARS = 1_500

function plainText(html: string | null | undefined): string {
  return (html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

@Injectable()
export class AiHistoricalTransitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async findTransitions(
    dto: HistoricalTransitionAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<HistoricalTransitionAssistResponseDto> {
    const startedAt = Date.now()
    const ego = await this.prisma.historicalCountry.findUnique({
      where: { id: dto.historicalCountryId },
      select: { ...COUNTRY_ROW_SELECT, description: true, entityKind: true },
    })
    if (!ego) throw new NotFoundException('역사국가를 찾을 수 없습니다.')

    const [transitions, memberships] = await Promise.all([
      this.prisma.historicalCountryTransition.findMany({
        where: { OR: [{ predecessorId: ego.id }, { successorId: ego.id }] },
        select: {
          id: true,
          eventType: true,
          transitionScope: true,
          predecessorId: true,
          successorId: true,
          predecessor: { select: { name: true } },
          successor: { select: { name: true } },
        },
      }),
      this.prisma.historicalCountryMembership.findMany({
        where: { OR: [{ historicalCountryId: ego.id }, { memberCountryId: ego.id }] },
        select: {
          historicalCountryId: true,
          memberCountryId: true,
          role: true,
          historicalCountry: { select: { name: true } },
          memberCountry: { select: { name: true } },
        },
      }),
    ])

    const transitionRef = (row: (typeof transitions)[number]): ExistingTransitionRef => ({
      id: row.id,
      eventType: row.eventType,
      transitionScope: row.transitionScope,
    })
    const rolesBy = (pairs: Array<[string, string]>) => {
      const map = new Map<string, Set<string>>()
      for (const [countryId, role] of pairs) {
        map.set(countryId, (map.get(countryId) ?? new Set<string>()).add(role))
      }
      return map
    }
    const egoContext: TransitionEgoContext = {
      id: ego.id,
      endEra: ego.endEra,
      endYear: ego.endYear,
      predecessors: new Map(
        transitions
          .filter((row) => row.successorId === ego.id)
          .map((row) => [row.predecessorId, transitionRef(row)]),
      ),
      successors: new Map(
        transitions
          .filter((row) => row.predecessorId === ego.id)
          .map((row) => [row.successorId, transitionRef(row)]),
      ),
      parentRoles: rolesBy(
        memberships
          .filter((row) => row.memberCountryId === ego.id)
          .map((row): [string, string] => [row.historicalCountryId, row.role]),
      ),
      memberRoles: rolesBy(
        memberships
          .filter((row) => row.historicalCountryId === ego.id)
          .map((row): [string, string] => [row.memberCountryId, row.role]),
      ),
    }
    const linkedNames = (names: string[]) => (names.length > 0 ? names.join(', ') : '없음')
    const predecessorNames = transitions
      .filter((row) => row.successorId === ego.id)
      .map((row) => row.predecessor.name)
    const successorNames = transitions
      .filter((row) => row.predecessorId === ego.id)
      .map((row) => row.successor.name)
    const parentNames = memberships
      .filter((row) => row.memberCountryId === ego.id)
      .map((row) => row.historicalCountry.name)
    const memberNames = memberships
      .filter((row) => row.historicalCountryId === ego.id)
      .map((row) => row.memberCountry.name)

    const egoPeriod =
      periodLabelFromYears(
        signedCountryYear(ego.startYear, ego.startEra),
        signedCountryYear(ego.endYear, ego.endEra),
      ) ?? '미상'
    const description = plainText(ego.description)
    const parsedDoc = parseStructuredDocument({
      title: ego.name,
      rawText: description.slice(0, MAX_DESCRIPTION_CHARS) || ego.name,
    })
    const piiSession = await this.securityAudit.preparePiiSession(parsedDoc.normalizedText, actorAccountId, {
      skipLivingPersonNames: true,
    })

    let modelName = 'papyrus-historical-transition-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let mentions: AiTransitionMention[] | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 국가의 계승·변천을 정리하는 Papyrus 아카이브 편집자입니다. 주어진 나라의 바로 앞 나라(전신)와 바로 뒤 나라(후신)를 transitions 배열로 답하십시오.',
        'direction: predecessor(이 나라가 생기기 직전에 그 땅·정치체를 다스리던 나라, 이 나라가 갈라져 나오거나 이어받은 나라), successor(이 나라가 끝나며 그 땅·정치체를 이어받은 나라). 각 방향 최대 6.',
        'name: 가장 널리 쓰이는 한국어 나라 이름(예: 프랑크 왕국, 서프랑크 왕국, 고려). originalName: 영어 이름(예: West Francia), 모르면 원어.',
        'startYear·endYear: 그 나라(전신·후신 자신)의 건국 연도와 멸망 연도. 같은 이름의 나라를 가려내는 데 쓰므로 둘 다 반드시 채우십시오 — 정말 알 수 없을 때만 null. 기원전은 음수.',
        'eventType(그 나라에서 다음 나라로 넘어간 방식): FOUNDED 건국, CONQUEST 정복·병합, TREATY 조약, INDEPENDENCE 독립, UNIFICATION 통일, UNION 합병·연합, DISSOLVED 멸망, SUCCESSION 계승(왕조 교체·국호 변경 등), SECULARIZATION 세속화, SPLIT 분열, OTHER.',
        'transitionScope: STATE_SUCCESSION(나라 자체가 바뀜) 또는 REGIME_CHANGE(같은 나라 안의 정권·왕조 교체). 모르면 null.',
        'evidence: 그 이어짐을 보여 주는 사실 한 문장(연도 포함, 40~120자).',
        'eventType은 이미 연결된 나라라도 기록에 비추어 스스로 판단하십시오(기존 값을 따르지 마십시오).',
        '규칙: 상위국(종주국·제국)과 그 안의 하위국(분국·속국·제후국·구성국)은 계승이 아니라 소속 관계이므로 넣지 마십시오. 다만 상위국이 이 나라를 병합해 끝냈다면 successor로 넣고 eventType은 CONQUEST·UNION·TREATY 중 하나로 하십시오.',
        '영토 일부만 가져간 이웃 나라, 잠깐 점령했다 물러난 나라, 수백 년 떨어진 나라는 넣지 마십시오. 역사 기록에 분명한 이어짐만 넣고 나라를 지어내지 마십시오.',
        '이미 연결된 나라도 기록에 맞으면 그대로 넣으십시오(확인용).',
      ].join('\n')
      const userPrompt = [
        `나라: ${ego.name}${ego.enName ? ` (${ego.enName})` : ''}`,
        `종류: ${ENTITY_KIND_LABEL[ego.entityKind ?? 'STATE'] ?? '국가'}`,
        `존속: ${egoPeriod}`,
        '[지금 연결된 계승]',
        `전신: ${linkedNames(predecessorNames)}`,
        `후신: ${linkedNames(successorNames)}`,
        '[소속 관계 — 계승으로 넣지 말 것]',
        `상위국: ${linkedNames([...new Set(parentNames)])}`,
        `이 나라 안의 나라: ${linkedNames([...new Set(memberNames)].slice(0, 20))}`,
        description ? '[개요(참고)]' : null,
        description ? wrapUntrustedDocumentBoundary(piiSession.maskedText) : null,
      ]
        .filter(Boolean)
        .join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
          // 첫 모델이 오래 걸리면(폴란드-리투아니아 58초) 다음 모델로 넘어가게 짧게
          primaryTimeoutMs: 35_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        mentions = parseAiTransitions(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!mentions) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const candidates = mentions
      ? await this.matchMentions(mentions, egoContext, actorAccountId)
      : []
    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: mentions ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[계승 찾기] ${ego.name.slice(0, 40)} · 후보 ${candidates.length}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return { candidates, modelName, fallbackNotice, errorDetail, latencyMs }
  }

  private async matchMentions(
    mentions: AiTransitionMention[],
    ego: TransitionEgoContext,
    /** 요청 계정 — 나라는 계정별 소유라 이 계정 나라에서만 맞춘다 */
    actorAccountId: string | undefined,
  ): Promise<HistoricalTransitionCandidateDto[]> {
    const searchNames = [...new Set(mentions.flatMap((mention) => searchNamesFor(mention)))]
    const rows: TransitionCountryRow[] =
      searchNames.length > 0
        ? await this.prisma.historicalCountry.findMany({
            where: {
              ...(actorAccountId ? { accountId: actorAccountId } : {}),
              id: { not: ego.id },
              OR: searchNames.flatMap((searchName) => [
                { name: { contains: searchName } },
                { enName: { contains: searchName } },
              ]),
            },
            select: COUNTRY_ROW_SELECT,
            take: 600,
          })
        : []

    return mentions
      .map((mention) => {
        const { status, matches, suzerainAnnexation, existing } = classifyTransitionCandidate(
          mention,
          matchingRowsFor(mention, rows, ego.id),
          ego,
        )
        return {
          direction: mention.direction,
          name: mention.name,
          originalName: mention.originalName,
          periodLabel: periodLabelFromYears(mention.startYear, mention.endYear),
          eventType: mention.eventType,
          transitionScope: mention.transitionScope,
          evidence: mention.evidence,
          status,
          matches: matches.map(toTransitionMatchDto),
          suzerainAnnexation,
          existingTransition: existing,
        }
      })
      .sort((left, right) => (left.direction === right.direction ? 0 : left.direction === 'predecessor' ? -1 : 1))
  }
}
