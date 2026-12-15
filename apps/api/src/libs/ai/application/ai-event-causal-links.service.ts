/**
 * 사건 상세 인과 도미노 'AI로 찾기' — 이 사건의 원인 쪽(전신·배경·도화선)과 결과 쪽(후속·대응) 사건 제안.
 *
 * 등록 AI(assistEventForm)를 다시 돌리지 않는다 — 양식 전체를 채우는 질문이라 관련 사건은 덤(최대 5개)이고
 * 원인·결과 구분이 흐리다. 여기서는 이 사건 앞뒤 시기·같은 나라의 등록 사건을 짧은 키(E1…)로 넘겨
 * AI가 키로 답하게 한다. 목록 밖 사건은 제목으로 한 번 더 맞추고, 그래도 없으면 미등록으로 돌려준다.
 * 저장은 하지 않는다 — 화면이 고른 것만 관련 사건 API로 잇는다.
 */
import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  EventCausalLinksRequestDto,
  EventCausalLinksResponseDto,
  EventCausalLinksSide,
  EventCausalMatchDto,
  EventCausalRelationType,
  EventCausalSuggestionDto,
} from '../domain/ai-event-causal-links.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { scoreEventTitleMatch } from './ai-event-form-assist.service'
import { normalizeLookupName } from './ai-form-assist.shared'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { RegisteredNameSpellingService } from './registered-name-spelling'
import { htmlToNarrativeText } from './narrative-text-html'

const MAX_RECORD_CHARS = 5_000
const MAX_SECTION_CHARS = 500
/** AI에 넘기는 등록 후보 수 — 많으면 프롬프트가 길어지고 엉뚱한 키를 고른다 */
const MAX_CANDIDATES = 60
/** 원인은 이 사건 시작 전, 결과는 끝 뒤로 이만큼까지 후보로 본다 */
const CANDIDATE_WINDOW_YEARS = 80
/** 한 칸에 많아야 이만큼 */
const MAX_PER_SIDE = 8
/** 목록 밖 이름을 등록 사건과 같은 것으로 볼 제목 점수 — 미만(60~)은 '비슷한 사건'으로만 */
const TITLE_MATCH_THRESHOLD = 75

const RELATION_TYPES: ReadonlySet<string> = new Set(['LED_TO', 'INFLUENCED', 'RESPONSE_TO'])

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          ref: { type: 'STRING' },
          title: { type: 'STRING' },
          side: { type: 'STRING' },
          relationType: { type: 'STRING' },
          year: { type: 'INTEGER' },
          reason: { type: 'STRING' },
        },
        required: ['side', 'relationType'],
      },
    },
  },
  required: ['items'],
}

/** 후보·제목 맞추기에 쓰는 사건 한 줄 — 연도는 부호 연도(기원전 음수) */
export interface CausalEventRow {
  id: string
  title: string
  subtitle: string | null
  signedStart: number | null
  signedEnd: number | null
  /** 'm:국가id' · 'h:역사국가id' */
  countryKeys: string[]
}

export interface CausalSelf {
  id: string
  title: string
  signedStart: number | null
  signedEnd: number | null
  countryKeys: ReadonlySet<string>
}

export interface CausalAiOutput {
  items: Array<{
    ref?: string
    title?: string
    side?: string
    relationType?: string
    year?: number
    reason?: string
  }>
}

export function signedYear(
  era: string | null | undefined,
  year: number | null | undefined,
  date: Date | null | undefined,
): number | null {
  if (year != null) return era === 'BC' ? -year : year
  if (date) return date.getUTCFullYear()
  return null
}

function yearText(year: number): string {
  return year < 0 ? `기원전 ${Math.abs(year)}` : String(year)
}

export function formatRowSpan(row: Pick<CausalEventRow, 'signedStart' | 'signedEnd'>): string | null {
  if (row.signedStart == null) return null
  if (row.signedEnd != null && row.signedEnd !== row.signedStart) {
    return `${yearText(row.signedStart)} ~ ${yearText(row.signedEnd)}`
  }
  return yearText(row.signedStart)
}

function toMatch(row: CausalEventRow): EventCausalMatchDto {
  return { id: row.id, title: row.title, dateLabel: formatRowSpan(row) }
}

/**
 * AI에 넘길 등록 후보 — 찾는 쪽의 시기 창 안에서, 같은 나라가 얽힌 사건을 먼저, 그다음 가까운 시기 순.
 * 이 사건·이미 이은 사건·상위/하위 사건은 뺀다. 이 사건 연도를 모르면 시기로 거르지 않는다.
 */
export function selectCausalCandidates(params: {
  self: CausalSelf
  rows: ReadonlyArray<CausalEventRow>
  excludedIds: ReadonlySet<string>
  side: EventCausalLinksSide
  limit?: number
}): CausalEventRow[] {
  const { self, rows, excludedIds, side } = params
  const limit = params.limit ?? MAX_CANDIDATES
  const selfStart = self.signedStart
  const selfEnd = self.signedEnd ?? self.signedStart
  const inWindow = (row: CausalEventRow): boolean => {
    if (selfStart == null || selfEnd == null) return true
    if (row.signedStart == null) return false
    const beforeOk =
      row.signedStart >= selfStart - CANDIDATE_WINDOW_YEARS && row.signedStart <= selfEnd
    const afterOk =
      row.signedStart >= selfStart && row.signedStart <= selfEnd + CANDIDATE_WINDOW_YEARS
    if (side === 'BEFORE') return beforeOk
    if (side === 'AFTER') return afterOk
    return beforeOk || afterOk
  }
  const distance = (row: CausalEventRow): number => {
    if (selfStart == null || selfEnd == null || row.signedStart == null) return CANDIDATE_WINDOW_YEARS
    if (row.signedStart < selfStart) return selfStart - row.signedStart
    if (row.signedStart > selfEnd) return row.signedStart - selfEnd
    return 0
  }
  return rows
    .filter((row) => row.id !== self.id && !excludedIds.has(row.id) && inWindow(row))
    .map((row) => {
      const sharedCountries = row.countryKeys.filter((key) => self.countryKeys.has(key)).length
      return { row, score: Math.min(sharedCountries, 3) * 100 - distance(row) }
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map((entry) => entry.row)
}

function trimmed(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLength)
}

/**
 * 날짜가 칸과 반대인가 — 원인 쪽인데 이 사건이 끝난 뒤 시작, 결과 쪽인데 이 사건 시작 전에 시작.
 * 어느 쪽 연도든 모르면 판단하지 않는다.
 */
export function isDateConflict(
  side: 'BEFORE' | 'AFTER',
  otherStart: number | null,
  self: Pick<CausalSelf, 'signedStart' | 'signedEnd'>,
): boolean {
  if (otherStart == null || self.signedStart == null) return false
  const selfEnd = self.signedEnd ?? self.signedStart
  return side === 'BEFORE' ? otherStart > selfEnd : otherStart < self.signedStart
}

/**
 * AI 답 → 화면 제안. 키는 후보 목록에서만 받고, 목록 밖 이름은 등록 사건 제목과 한 번 더 맞춘다.
 * 이 사건·이미 이은 사건·상위/하위는 버리고, 같은 사건이 두 번 나오면 앞의 것만 둔다.
 */
export function buildCausalSuggestions(params: {
  output: CausalAiOutput
  side: EventCausalLinksSide
  self: CausalSelf
  candidatesByKey: ReadonlyMap<string, CausalEventRow>
  allRows: ReadonlyArray<CausalEventRow>
  excludedIds: ReadonlySet<string>
}): EventCausalSuggestionDto[] {
  const { output, side, self, candidatesByKey, allRows, excludedIds } = params
  const selfNorm = normalizeLookupName(self.title)
  const seenIds = new Set<string>()
  const seenTitles = new Set<string>()
  const countBySide = { BEFORE: 0, AFTER: 0 }
  const suggestions: EventCausalSuggestionDto[] = []
  const usable = (row: CausalEventRow) => row.id !== self.id && !excludedIds.has(row.id)

  for (const raw of output.items) {
    const itemSide = trimmed(raw.side, 10).toUpperCase()
    if (itemSide !== 'BEFORE' && itemSide !== 'AFTER') continue
    if (side !== 'BOTH' && itemSide !== side) continue
    if (countBySide[itemSide] >= MAX_PER_SIDE) continue
    const typeRaw = trimmed(raw.relationType, 20).toUpperCase()
    const relationType = (RELATION_TYPES.has(typeRaw) ? typeRaw : 'LED_TO') as EventCausalRelationType
    const reason = trimmed(raw.reason, 200)
    const aiTitle = trimmed(raw.title, 100)
    const aiYear = typeof raw.year === 'number' && Number.isInteger(raw.year) && raw.year !== 0 ? raw.year : null

    const ref = trimmed(raw.ref, 10).toUpperCase()
    let matchedRow: CausalEventRow | null = null
    let possibleMatches: EventCausalMatchDto[] = []
    const fromKey = ref ? candidatesByKey.get(ref) : undefined
    if (fromKey && usable(fromKey)) {
      matchedRow = fromKey
    } else if (aiTitle) {
      if (normalizeLookupName(aiTitle) === selfNorm) continue
      const referenceYear = aiYear ?? self.signedStart
      // 이미 이은·상위/하위 사건까지 함께 맞춰 본다 — 그 사건을 이름으로 부른 답이면 미등록으로 다시 내지 않는다
      const scored = allRows
        .map((row) => {
          let score = Math.max(
            scoreEventTitleMatch(aiTitle, row.title),
            row.subtitle ? scoreEventTitleMatch(aiTitle, row.subtitle) : 0,
          )
          if (score > 0 && referenceYear != null && row.signedStart != null) {
            const gap = Math.abs(row.signedStart - referenceYear)
            if (gap > CANDIDATE_WINDOW_YEARS) score = 0
            else score += Math.max(0, 10 - Math.floor(gap / 5))
          }
          return { row, score }
        })
        .filter((entry) => entry.score >= 60)
        .sort((left, right) => right.score - left.score)
      if (scored[0] && scored[0].score >= TITLE_MATCH_THRESHOLD) {
        if (!usable(scored[0].row)) continue
        matchedRow = scored[0].row
      } else {
        possibleMatches = scored
          .filter((entry) => usable(entry.row))
          .slice(0, 3)
          .map((entry) => toMatch(entry.row))
      }
    } else {
      // 키도 이름도 쓸 수 없는 답
      continue
    }

    if (matchedRow) {
      if (seenIds.has(matchedRow.id)) continue
      seenIds.add(matchedRow.id)
    } else {
      const titleKey = normalizeLookupName(aiTitle)
      if (!titleKey || seenTitles.has(titleKey)) continue
      seenTitles.add(titleKey)
    }

    countBySide[itemSide] += 1
    suggestions.push({
      key: `${itemSide === 'BEFORE' ? 'B' : 'A'}${countBySide[itemSide]}`,
      side: itemSide,
      relationType,
      direction: itemSide === 'BEFORE' ? 'incoming' : 'outgoing',
      title: matchedRow ? matchedRow.title : aiTitle,
      year: matchedRow ? matchedRow.signedStart : aiYear,
      reason,
      match: matchedRow ? toMatch(matchedRow) : null,
      possibleMatches,
      dateConflict: isDateConflict(itemSide, matchedRow ? matchedRow.signedStart : aiYear, self),
    })
  }
  // 원인 쪽 먼저, 칸 안에서는 AI가 준 순서(중요한 것 먼저)
  return suggestions.sort((left, right) =>
    left.side === right.side ? 0 : left.side === 'BEFORE' ? -1 : 1,
  )
}

export function parseCausalAiOutput(text: string): CausalAiOutput | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed: unknown = JSON.parse(cleaned)
    if (!parsed || typeof parsed !== 'object') return null
    const record = parsed as { items?: unknown }
    return { items: Array.isArray(record.items) ? (record.items as CausalAiOutput['items']) : [] }
  } catch {
    return null
  }
}

const SIDE_INSTRUCTION: Record<EventCausalLinksSide, string> = {
  BEFORE: '이번에는 원인 쪽(BEFORE)만 찾으십시오.',
  AFTER: '이번에는 결과 쪽(AFTER)만 찾으십시오.',
  BOTH: '원인 쪽(BEFORE)과 결과 쪽(AFTER)을 모두 찾으십시오.',
}

function countryKeysOf(
  relations: ReadonlyArray<{ countryId: string | null; historicalCountryId: string | null }>,
): string[] {
  const keys = new Set<string>()
  for (const relation of relations) {
    if (relation.historicalCountryId) keys.add(`h:${relation.historicalCountryId}`)
    if (relation.countryId) keys.add(`m:${relation.countryId}`)
  }
  return [...keys]
}

@Injectable()
export class AiEventCausalLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
    private readonly nameSpelling: RegisteredNameSpellingService,
  ) {}

  async suggestCausalLinks(
    dto: EventCausalLinksRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventCausalLinksResponseDto> {
    const startedAt = Date.now()
    const side: EventCausalLinksSide =
      dto.side === 'BEFORE' || dto.side === 'AFTER' ? dto.side : 'BOTH'
    const event = await this.prisma.event.findFirst({
      where: { id: dto.eventId, deletedAt: null },
      select: {
        id: true,
        title: true,
        subtitle: true,
        description: true,
        background: true,
        aftermath: true,
        startEra: true,
        startYear: true,
        startDate: true,
        endEra: true,
        endYear: true,
        endDate: true,
        parentEventId: true,
        parentEvent: { select: { title: true } },
        childEvents: { where: { deletedAt: null }, select: { id: true, title: true } },
        extraParentLinks: { select: { parentEventId: true, parentEvent: { select: { title: true } } } },
        extraChildLinks: { select: { childEventId: true } },
        eventSections: {
          select: { title: true, content: true },
          orderBy: { order: 'asc' },
        },
        countryRelations: { select: { countryId: true, historicalCountryId: true } },
        relatedEvents: {
          select: { relatedEventId: true, relationType: true, relatedEvent: { select: { title: true } } },
        },
        relatedByEvents: {
          select: { eventId: true, relationType: true, event: { select: { title: true } } },
        },
      },
    })
    if (!event) throw new NotFoundException('사건을 찾을 수 없습니다.')

    const emptyResponse = (errorDetail: string | null, modelName = 'papyrus-event-causal-guard') => ({
      eventId: event.id,
      side,
      suggestions: [],
      isEmpty: true,
      modelName,
      fallbackNotice: null,
      errorDetail,
      latencyMs: Date.now() - startedAt,
    })

    const self: CausalSelf = {
      id: event.id,
      title: event.title,
      signedStart: signedYear(event.startEra, event.startYear, event.startDate),
      signedEnd: signedYear(event.endEra, event.endYear, event.endDate),
      countryKeys: new Set(countryKeysOf(event.countryRelations)),
    }
    const hierarchyIds = new Set<string>(
      [
        event.parentEventId,
        ...event.childEvents.map((child) => child.id),
        ...event.extraParentLinks.map((link) => link.parentEventId),
        ...event.extraChildLinks.map((link) => link.childEventId),
      ].filter((id): id is string => Boolean(id)),
    )
    const linkedIds = new Set<string>([
      ...event.relatedEvents.map((relation) => relation.relatedEventId),
      ...event.relatedByEvents.map((relation) => relation.eventId),
    ])
    const excludedIds = new Set<string>([...hierarchyIds, ...linkedIds])

    const otherEvents = await this.prisma.event.findMany({
      where: { deletedAt: null, id: { not: event.id } },
      select: {
        id: true,
        title: true,
        subtitle: true,
        startEra: true,
        startYear: true,
        startDate: true,
        endEra: true,
        endYear: true,
        endDate: true,
        countryRelations: { select: { countryId: true, historicalCountryId: true } },
      },
    })
    const allRows: CausalEventRow[] = otherEvents.map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      signedStart: signedYear(row.startEra, row.startYear, row.startDate),
      signedEnd: signedYear(row.endEra, row.endYear, row.endDate),
      countryKeys: countryKeysOf(row.countryRelations),
    }))
    const candidates = selectCausalCandidates({ self, rows: allRows, excludedIds, side })
    const candidatesByKey = new Map(candidates.map((row, index) => [`E${index + 1}`, row]))

    // 이미 이은 사건 — 방향째 보여 줘야 AI가 같은 칸에 또 내지 않는다
    const linkedBefore: string[] = []
    const linkedAfter: string[] = []
    const linkedBeside: string[] = []
    for (const relation of event.relatedEvents) {
      const title = relation.relatedEvent.title
      if (relation.relationType === 'CONCURRENT' || relation.relationType === 'RELATED') linkedBeside.push(title)
      else linkedAfter.push(title)
    }
    for (const relation of event.relatedByEvents) {
      const title = relation.event.title
      if (relation.relationType === 'CONCURRENT' || relation.relationType === 'RELATED') linkedBeside.push(title)
      else linkedBefore.push(title)
    }

    const narrative = [
      htmlToNarrativeText(event.description ?? ''),
      htmlToNarrativeText(event.background ?? ''),
      htmlToNarrativeText(event.aftermath ?? ''),
      ...event.eventSections.map((section) => {
        const body = htmlToNarrativeText(section.content ?? '').slice(0, MAX_SECTION_CHARS)
        return body ? `## ${section.title}\n${body}` : ''
      }),
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, MAX_RECORD_CHARS)
    const period = formatRowSpan(self)
    const hierarchyTitles = [
      event.parentEvent?.title,
      ...event.extraParentLinks.map((link) => link.parentEvent.title),
      ...event.childEvents.map((child) => child.title),
    ].filter((title): title is string => Boolean(title))
    const listOrNone = (items: string[]) => (items.length ? items.map((item) => `- ${item}`).join('\n') : '(없음)')
    const recordText = [
      `사건명: ${event.title}`,
      event.subtitle ? `부제: ${event.subtitle}` : '',
      period ? `시기: ${period}` : '',
      narrative ? `기록:\n${narrative}` : '',
      '[이미 이은 원인 쪽 사건]',
      listOrNone(linkedBefore),
      '[이미 이은 결과 쪽 사건]',
      listOrNone(linkedAfter),
      linkedBeside.length ? `[이미 이은 동시대·기타 사건]\n${listOrNone(linkedBeside)}` : '',
      '[상위·하위 사건 — 제안 금지]',
      listOrNone(hierarchyTitles.slice(0, 30)),
      '[등록된 후보 사건]',
      candidates.length
        ? candidates
            .map((row, index) => `- E${index + 1} ${row.title}${formatRowSpan(row) ? ` (${formatRowSpan(row)})` : ''}`)
            .join('\n')
        : '(없음)',
    ]
      .filter(Boolean)
      .join('\n')

    const parsedDoc = parseStructuredDocument({ title: event.title, rawText: recordText })
    const piiSession = await this.securityAudit.preparePiiSession(parsedDoc.normalizedText, actorAccountId)

    let modelName = 'papyrus-event-causal-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let output: CausalAiOutput | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 아카이브 Papyrus의 편집자입니다. 주어진 사건과 인과로 이어진 다른 사건을 찾으십시오.',
        '용어:',
        '- 원인 쪽(BEFORE): 이 사건보다 앞선 사건. relationType은 LED_TO(이 사건을 직접 일으킨 계기·도화선), INFLUENCED(이 사건의 배경·전 단계·전신이 된 사건), RESPONSE_TO(이 사건이 맞서거나 대응한 사건) 중 하나.',
        '- 결과 쪽(AFTER): 이 사건 뒤에 이어진 사건. relationType은 LED_TO(이 사건이 직접 일으킨 사건), INFLUENCED(이 사건이 배경이 된 사건), RESPONSE_TO(이 사건에 대응·반작용으로 일어난 사건) 중 하나.',
        '규칙:',
        `1. ${SIDE_INSTRUCTION[side]} 한 쪽에 많아야 6개, 중요한 것부터 쓰십시오.`,
        '2. 역사학에서 널리 인정되는 연결만 쓰십시오. 막연히 같은 시대라는 이유로는 넣지 말고, 확실하지 않으면 빼십시오.',
        '3. [등록된 후보 사건]에 있는 사건이면 ref에 그 키(E1·E2…)를 쓰십시오. 목록에 없으면 ref를 빈 문자열로 두고 title에 한국어로 널리 쓰는 사건 이름(예: "사라예보 사건")을, year에 시작 연도(기원전은 음수)를 쓰십시오.',
        '4. 이 사건 자신, [이미 이은 …] 사건, [상위·하위 사건], 이 사건의 일부(그 안의 전투·국면·회의)는 제안하지 마십시오.',
        '5. reason에는 두 사건이 어떻게 이어지는지 한국어 한 문장(100자 이내)을 쓰십시오.',
        '6. 목록에 없는 키를 지어내지 마십시오.',
      ].join('\n')
      const userPrompt = ['[사건 기록과 후보 목록]', wrapUntrustedDocumentBoundary(piiSession.maskedText)].join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.2,
          primaryTimeoutMs: 45_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        output = parseCausalAiOutput(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!output) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
        // 사건 이름·사유 속 인물 표기를 등록 표기로 — 제목 맞추기도 등록 표기로 해야 맞는다
        if (output) {
          output = {
            items: await Promise.all(
              output.items.map(async (item) => ({
                ...item,
                title: typeof item.title === 'string' ? await this.nameSpelling.align(item.title) : item.title,
                reason: typeof item.reason === 'string' ? await this.nameSpelling.align(item.reason) : item.reason,
              })),
            ),
          }
        }
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const suggestions = output
      ? buildCausalSuggestions({ output, side, self, candidatesByKey, allRows, excludedIds })
      : []
    const latencyMs = Date.now() - startedAt

    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: output ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[인과 사건] ${event.title.slice(0, 60)} · ${side} · 후보 ${candidates.length} · 제안 ${suggestions.length}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    if (!output) return { ...emptyResponse(errorDetail, modelName), fallbackNotice, latencyMs }
    return {
      eventId: event.id,
      side,
      suggestions,
      isEmpty: suggestions.length === 0,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }
}
