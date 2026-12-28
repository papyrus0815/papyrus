/**
 * 사건 상세 참여 탭 'AI로 진영 정리'.
 *
 * 등록 AI(assistEventForm)를 다시 돌리지 않는다 — 평균 20초가 넘고, AI가 쓴 이름을 DB와 다시 맞춰야 한다.
 * 여기서는 이미 이어진 참여자를 짧은 키(C1·P1·O1·G1)로 넘겨 AI가 키로만 답하게 하므로 이름 맞추기가 없다.
 * AI 답은 `buildSidesSuggestion`이 거른다 — 비어 있는 칸과 아직 진영이 없는 참여자만 남긴다.
 */
import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import { requireActorId } from '../../shared/actor-context'
import type {
  EventSidesAssistActorKind,
  EventSidesAssistAssignmentDto,
  EventSidesAssistOutcome,
  EventSidesAssistPointDto,
  EventSidesAssistRequestDto,
  EventSidesAssistResponseDto,
  EventSidesAssistSideDto,
} from '../domain/ai-event-sides-assist.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText } from './narrative-text-html'

/** 진영은 많아야 넷 — 사건 폼의 진영 판과 같은 상한 */
const MAX_SIDES = 4
const MAX_RECORD_CHARS = 6_000
const MAX_SECTION_CHARS = 600
const MAX_ACTORS_PER_KIND = 40

const OUTCOMES: ReadonlySet<string> = new Set([
  'VICTORY',
  'DEFEAT',
  'DRAW',
  'WITHDRAWAL',
  'INCONCLUSIVE',
])

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    sides: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          ref: { type: 'STRING' },
          name: { type: 'STRING' },
          outcome: { type: 'STRING' },
          outcomeNote: { type: 'STRING' },
          description: { type: 'STRING' },
        },
        required: ['name'],
      },
    },
    assignments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          actor: { type: 'STRING' },
          side: { type: 'INTEGER' },
          join: { type: 'STRING' },
          joinReason: { type: 'STRING' },
          withdraw: { type: 'STRING' },
          withdrawReason: { type: 'STRING' },
        },
        required: ['actor', 'side'],
      },
    },
  },
  required: ['sides', 'assignments'],
}

/** 기본 이름('진영 1') — 아직 이름을 짓지 않은 진영 */
export function isPlaceholderSideName(name: string | null | undefined): boolean {
  return /^진영\s*\d+$/.test(name?.trim() ?? '')
}

export interface SidesRecordSide {
  id: string
  name: string
  outcome: string | null
  outcomeNote: string | null
  description: string | null
}

/** AI에 넘기는 참여자 한 줄 — key는 프롬프트용 짧은 키 */
export interface SidesRecordActor {
  key: string
  kind: EventSidesAssistActorKind
  targetId: string
  name: string
  role: string | null
  /** 지금(실효) 진영 — 인물은 소속국 진영을 따른 것까지 */
  sideId: string | null
  /** 국가 전용 — 이미 가담/이탈 시점이 기록되어 있으면 true(덮어쓰지 않음) */
  hasJoin?: boolean
  hasWithdraw?: boolean
}

export interface SidesEventBounds {
  start?: { era?: string | null; year?: number | null; month?: number | null; day?: number | null }
  end?: { era?: string | null; year?: number | null; month?: number | null; day?: number | null }
}

export interface SidesAiOutput {
  sides: Array<{
    ref?: string
    name?: string
    outcome?: string
    outcomeNote?: string
    description?: string
  }>
  assignments: Array<{
    actor?: string
    side?: number
    join?: string
    joinReason?: string
    withdraw?: string
    withdrawReason?: string
  }>
}

function trimmed(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text.slice(0, maxLength) : null
}

function parseAiPoint(raw: unknown): EventSidesAssistPointDto | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (!text) return null
  let era: 'BC' | 'AD' = 'AD'
  let rest = text
  const bcMatch = rest.match(/^(?:기원전|BC|B\.C\.)\s*(.+)$/i)
  if (bcMatch) {
    era = 'BC'
    rest = bcMatch[1].trim()
  } else if (rest.startsWith('-')) {
    era = 'BC'
    rest = rest.slice(1).trim()
  }
  const match = rest.match(/^(\d{1,4})(?:[.\-/](\d{1,2})(?:[.\-/](\d{1,2}))?)?$/)
  if (!match) return null
  const year = Number(match[1])
  const month = match[2] !== undefined ? Number(match[2]) : null
  const day = match[3] !== undefined ? Number(match[3]) : null
  if (!Number.isInteger(year) || year <= 0) return null
  if (month !== null && (month < 1 || month > 12)) return null
  if (day !== null && (day < 1 || day > 31)) return null
  const precision: EventSidesAssistPointDto['precision'] =
    day !== null ? 'day' : month !== null ? 'month' : 'year'
  return { era, year, month, day, precision }
}

function pointOrderKey(
  point: { era?: string | null; year?: number | null; month?: number | null; day?: number | null },
  fill: 'min' | 'max',
): number | null {
  if (point.year == null) return null
  const signedYear = point.era === 'BC' ? -Math.abs(point.year) : Math.abs(point.year)
  const month = point.month ?? (fill === 'min' ? 1 : 12)
  const day = point.day ?? (fill === 'min' ? 1 : 31)
  return signedYear * 10_000 + month * 100 + day
}

function filterCountryPeriod(
  raw: SidesAiOutput['assignments'][number],
  actor: SidesRecordActor,
  bounds?: SidesEventBounds,
): {
  join: EventSidesAssistPointDto | null
  joinReason: string | null
  withdraw: EventSidesAssistPointDto | null
  withdrawReason: string | null
} {
  if (actor.kind !== 'COUNTRY') {
    return { join: null, joinReason: null, withdraw: null, withdrawReason: null }
  }
  let join = actor.hasJoin ? null : parseAiPoint(raw.join)
  let withdraw = actor.hasWithdraw ? null : parseAiPoint(raw.withdraw)

  if (join && bounds?.start?.year != null) {
    const startMax = pointOrderKey(bounds.start, 'max')
    const joinMax = pointOrderKey(join, 'max')
    const startMin = pointOrderKey(bounds.start, 'min')
    const joinMin = pointOrderKey(join, 'min')
    // 사건 시작보다 앞서거나 시작 시점과 구분되지 않으면(개전 당사국) 후발 가담으로 보지 않는다
    if (
      (startMin != null && joinMax != null && joinMax < startMin) ||
      (startMax != null && joinMin != null && joinMax != null && joinMin <= startMax && joinMax <= startMax)
    ) {
      join = null
    }
  }
  if (join && bounds?.end?.year != null) {
    const endMax = pointOrderKey(bounds.end, 'max')
    const joinMin = pointOrderKey(join, 'min')
    if (endMax != null && joinMin != null && joinMin > endMax) {
      join = null
    }
  }

  if (withdraw && bounds?.end?.year != null) {
    const endMin = pointOrderKey(bounds.end, 'min')
    const withdrawMin = pointOrderKey(withdraw, 'min')
    const endMax = pointOrderKey(bounds.end, 'max')
    const withdrawMax = pointOrderKey(withdraw, 'max')
    // 사건 종료 시점 이후이거나 종전과 같으면 중도 이탈이 아니다
    if (
      (endMax != null && withdrawMin != null && withdrawMin > endMax) ||
      (endMin != null && withdrawMin != null && withdrawMax != null && withdrawMin >= endMin && withdrawMax >= endMin)
    ) {
      withdraw = null
    }
  }
  if (withdraw && bounds?.start?.year != null) {
    const startMin = pointOrderKey(bounds.start, 'min')
    const withdrawMax = pointOrderKey(withdraw, 'max')
    if (startMin != null && withdrawMax != null && withdrawMax < startMin) {
      withdraw = null
    }
  }

  if (join && withdraw) {
    const joinMin = pointOrderKey(join, 'min')
    const withdrawMax = pointOrderKey(withdraw, 'max')
    if (joinMin != null && withdrawMax != null && joinMin > withdrawMax) {
      withdraw = null
    }
  }

  return {
    join,
    joinReason: join ? trimmed(raw.joinReason, 60) : null,
    withdraw,
    withdrawReason: withdraw ? trimmed(raw.withdrawReason, 60) : null,
  }
}

/**
 * AI 답 → 화면에 보일 제안. 이미 있는 것은 덮어쓰지 않는다.
 * - 기존 진영: 비어 있는 결과·결과 설명·소개만, 이름은 기본 이름('진영 N')일 때만
 * - 새 진영: 기존 진영과 이름이 겹치지 않고, 합쳐 MAX_SIDES를 넘지 않을 때만
 * - 배정: 지금 진영이 없는 참여자(국가면 후발 가담·중도 이탈 시점 포함), 또는 이미 진영이 있는 국가 중
 *   비어 있는 후발 가담·중도 이탈 시점이 새로 제안된 경우만
 */
export function buildSidesSuggestion(
  existingSides: ReadonlyArray<SidesRecordSide>,
  actors: ReadonlyArray<SidesRecordActor>,
  output: SidesAiOutput,
  bounds?: SidesEventBounds,
): { sides: EventSidesAssistSideDto[]; assignments: EventSidesAssistAssignmentDto[] } {
  const existingByRef = new Map(existingSides.map((side, index) => [`S${index + 1}`, side]))
  const existingRefById = new Map(existingSides.map((side, index) => [side.id, `S${index + 1}`]))
  const usedNames = new Set(existingSides.map((side) => side.name.replace(/\s+/g, '')))
  const usedExistingIds = new Set<string>()
  /** AI 답의 진영 번호(1부터) → 응답의 sideKey */
  const keyByAiIndex = new Map<number, string>()
  const sides: EventSidesAssistSideDto[] = []
  let newCount = 0

  output.sides.forEach((raw, index) => {
    const aiIndex = index + 1
    const ref = typeof raw.ref === 'string' ? raw.ref.trim().toUpperCase() : ''
    const existing = existingByRef.get(ref)
    const outcomeRaw = typeof raw.outcome === 'string' ? raw.outcome.trim().toUpperCase() : ''
    const outcome = OUTCOMES.has(outcomeRaw) ? (outcomeRaw as EventSidesAssistOutcome) : null
    const outcomeNote = trimmed(raw.outcomeNote, 60)
    const description = trimmed(raw.description, 160)
    const name = trimmed(raw.name, 60)

    if (existing) {
      if (usedExistingIds.has(existing.id)) return
      usedExistingIds.add(existing.id)
      const sideKey = ref
      keyByAiIndex.set(aiIndex, sideKey)
      const rename =
        name &&
        isPlaceholderSideName(existing.name) &&
        !isPlaceholderSideName(name) &&
        !usedNames.has(name.replace(/\s+/g, ''))
          ? name
          : null
      if (rename) usedNames.add(rename.replace(/\s+/g, ''))
      sides.push({
        sideKey,
        existingSideId: existing.id,
        currentName: existing.name,
        name: rename,
        outcome: existing.outcome ? null : outcome,
        outcomeNote: existing.outcomeNote?.trim() ? null : outcomeNote,
        description: existing.description?.trim() ? null : description,
      })
      return
    }

    if (!name || isPlaceholderSideName(name)) return
    const nameKey = name.replace(/\s+/g, '')
    if (usedNames.has(nameKey)) return
    if (existingSides.length + newCount >= MAX_SIDES) return
    usedNames.add(nameKey)
    newCount += 1
    const sideKey = `N${newCount}`
    keyByAiIndex.set(aiIndex, sideKey)
    sides.push({
      sideKey,
      existingSideId: null,
      currentName: null,
      name,
      outcome,
      outcomeNote,
      description,
    })
  })

  const sideByKey = new Map(sides.map((side) => [side.sideKey, side]))
  const actorByKey = new Map(actors.map((actor) => [actor.key, actor]))
  const assignedTargets = new Set<string>()
  const assignments: EventSidesAssistAssignmentDto[] = []
  for (const raw of output.assignments) {
    const key = typeof raw.actor === 'string' ? raw.actor.trim().toUpperCase() : ''
    const actor = actorByKey.get(key)
    if (!actor) continue

    const period = filterCountryPeriod(raw, actor, bounds)
    const hasProposedPeriod = Boolean(period.join || period.withdraw)

    let resolvedSideKey: string | undefined
    let sideAlreadyAssigned = false

    if (actor.sideId) {
      if (!hasProposedPeriod) continue
      const existingRef = existingRefById.get(actor.sideId)
      if (!existingRef) continue
      // 기존 진영이 output.sides에서 빠졌더라도 시점 보강 제안을 담기 위해 보충한다
      if (!sideByKey.has(existingRef)) {
        const existingSide = existingByRef.get(existingRef)
        if (!existingSide) continue
        const placeholderSide: EventSidesAssistSideDto = {
          sideKey: existingRef,
          existingSideId: existingSide.id,
          currentName: existingSide.name,
          name: null,
          outcome: null,
          outcomeNote: null,
          description: null,
        }
        sides.push(placeholderSide)
        sideByKey.set(existingRef, placeholderSide)
      }
      resolvedSideKey = existingRef
      sideAlreadyAssigned = true
    } else {
      resolvedSideKey = typeof raw.side === 'number' ? keyByAiIndex.get(raw.side) : undefined
      if (!resolvedSideKey) continue
    }

    const targetKey = `${actor.kind}:${actor.targetId}`
    if (assignedTargets.has(targetKey)) continue
    assignedTargets.add(targetKey)
    assignments.push({
      kind: actor.kind,
      targetId: actor.targetId,
      name: actor.name,
      sideKey: resolvedSideKey,
      ...(sideAlreadyAssigned && { sideAlreadyAssigned: true }),
      ...(period.join && { join: period.join }),
      ...(period.joinReason && { joinReason: period.joinReason }),
      ...(period.withdraw && { withdraw: period.withdraw }),
      ...(period.withdrawReason && { withdrawReason: period.withdrawReason }),
    })
  }

  // 아무것도 바꾸지 않고 배정도 받지 않는 기존 진영은 보이지 않는다
  const referenced = new Set(assignments.map((assignment) => assignment.sideKey))
  const visibleSides = sides.filter(
    (side) =>
      side.existingSideId === null ||
      side.name ||
      side.outcome ||
      side.outcomeNote ||
      side.description ||
      referenced.has(side.sideKey),
  )
  return { sides: visibleSides, assignments }
}

function parseAiOutput(text: string): SidesAiOutput | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed: unknown = JSON.parse(cleaned)
    if (!parsed || typeof parsed !== 'object') return null
    const record = parsed as { sides?: unknown; assignments?: unknown }
    return {
      sides: Array.isArray(record.sides) ? (record.sides as SidesAiOutput['sides']) : [],
      assignments: Array.isArray(record.assignments)
        ? (record.assignments as SidesAiOutput['assignments'])
        : [],
    }
  } catch {
    return null
  }
}

function fullDateLabel(
  era: string | null,
  year: number | null,
  month?: number | null,
  day?: number | null,
): string | null {
  if (year == null) return null
  const yearPart = era === 'BC' ? `기원전 ${year}년` : `${year}년`
  if (month && day) return `${yearPart} ${month}월 ${day}일`
  if (month) return `${yearPart} ${month}월`
  return yearPart
}

function personDisplayName(person: { name: string; surname: string | null }): string {
  return [person.surname, person.name].filter(Boolean).join(' ').trim() || person.name
}

@Injectable()
export class AiEventSidesAssistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistEventSides(
    dto: EventSidesAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventSidesAssistResponseDto> {
    const startedAt = Date.now()
    const event = await this.prisma.event.findFirst({
      where: { id: dto.eventId, createdById: requireActorId(actorAccountId), deletedAt: null },
      select: {
        id: true,
        title: true,
        subtitle: true,
        description: true,
        background: true,
        aftermath: true,
        startEra: true,
        startYear: true,
        startMonth: true,
        startDay: true,
        endEra: true,
        endYear: true,
        endMonth: true,
        endDay: true,
        eventSections: {
          select: { title: true, content: true },
          orderBy: { order: 'asc' },
        },
        sides: {
          where: { parentSideId: null },
          select: {
            id: true,
            name: true,
            outcome: true,
            outcomeNote: true,
            description: true,
          },
          orderBy: { sortOrder: 'asc' },
        },
        countryRelations: {
          select: {
            countryId: true,
            historicalCountryId: true,
            role: true,
            sideId: true,
            joinYear: true,
            withdrawYear: true,
            country: { select: { name: true } },
            historicalCountry: { select: { name: true } },
          },
        },
        persons: {
          select: {
            personId: true,
            role: true,
            sideId: true,
            countryId: true,
            historicalCountryId: true,
            person: { select: { name: true, surname: true } },
          },
          orderBy: { sortOrder: 'asc' },
        },
        organizationRelations: {
          select: {
            id: true,
            role: true,
            sideId: true,
            organization: { select: { name: true } },
          },
        },
        politicalPartyRelations: {
          select: {
            id: true,
            role: true,
            sideId: true,
            party: { select: { name: true } },
          },
        },
      },
    })
    if (!event) throw new NotFoundException('사건을 찾을 수 없습니다.')

    const existingSides: SidesRecordSide[] = event.sides.map((side) => ({
      id: side.id,
      name: side.name,
      outcome: side.outcome,
      outcomeNote: side.outcomeNote,
      description: side.description,
    }))
    const actors = this.collectActors(event)
    const sideNameById = new Map(existingSides.map((side) => [side.id, side.name]))

    const emptyResponse = (
      extra: Partial<EventSidesAssistResponseDto>,
    ): EventSidesAssistResponseDto => ({
      eventId: event.id,
      sides: [],
      assignments: [],
      isEmpty: true,
      modelName: 'papyrus-event-sides-guard',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: Date.now() - startedAt,
      ...extra,
    })

    if (actors.length === 0 && existingSides.length === 0) {
      return emptyResponse({
        errorDetail: '이어진 참여국·인물·조직이 없어 진영을 정리할 수 없습니다. 참여자부터 이어 주세요.',
      })
    }

    const recordText = this.buildRecordText(event, existingSides, actors, sideNameById)
    const parsedDoc = parseStructuredDocument({ title: event.title, rawText: recordText })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-event-sides-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let output: SidesAiOutput | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 아카이브 Papyrus의 편집자입니다. 사건의 대립 진영을 정리하십시오.',
        '규칙:',
        '1. 이 사건에서 서로 맞선 편(진영)을 2~4개로 정하십시오. 전쟁·전투·내전·분쟁·선거·정쟁처럼 편이 갈린 사건만 해당합니다. 편이 갈리지 않는 사건(조약 체결·회담·건국·재해 등)이면 sides와 assignments를 빈 배열로 두십시오.',
        '2. [기존 진영]이 있으면 그 진영을 ref(S1·S2…)로 다시 쓰고, 정말 필요할 때만 새 진영(ref 빈 문자열)을 더하십시오. 기존 진영의 name은 그대로 옮기되, 이름이 "진영 1"처럼 기본 이름이면 알맞은 이름을 지어 주십시오.',
        '3. 진영 이름은 그 편을 가리키는 짧은 한국어 명사구(예: "연합국", "동맹국", "왕당파", "의회파")로 쓰십시오.',
        '4. outcome은 그 진영에게 사건이 어떻게 끝났는지: VICTORY(승리)·DEFEAT(패배)·DRAW(무승부·교착)·WITHDRAWAL(중도 철수)·INCONCLUSIVE(결론 없음) 중 하나, 모르면 빈 문자열. outcomeNote는 결과를 한마디로(40자 이내, 예: "결정적 승리", "전술적 패배·전략적 승리"), description은 진영 소개 한 문장(80자 이내).',
        '5. assignments: [진영이 없는 참여자]의 키(C·P·O·G로 시작)와 side(위 sides 배열에서의 순번, 1부터)를 쓰십시오. 기록과 일반 역사 지식으로 분명할 때만 배정하고, 중재국·관찰국·중립이거나 확실하지 않으면 빼십시오.',
        '6. 국가(C로 시작)가 사건 시작일 이후에 후발 참전·가담했거나 사건 종료일 전에 중도 이탈·단독 강화한 사실이 분명하면, join("YYYY", "YYYY-MM", "YYYY-MM-DD", 기원전은 "BC YYYY")·joinReason(30자 이내, 예: "무제한 잠수함 작전")·withdraw·withdrawReason(30자 이내, 예: "브레스트-리토프스크 조약")을 함께 적으십시오. 이미 기존 진영에 배정된 국가([기존 진영] 소속 중 시점 미기록 C키)도 후발 참전·중도 이탈이 분명하면 그 기존 진영 순번과 함께 시점을 제안할 수 있습니다. 처음부터 끝까지 참여한 국가는 join·withdraw를 비우십시오.',
        '7. 인물은 소속국과 같은 편이면 배정하지 않아도 됩니다(소속국 진영을 따릅니다). 같은 나라 사람이 반대편에 선 경우만 배정하십시오.',
        '8. 목록에 없는 참여자나 키를 지어내지 마십시오.',
      ].join('\n')
      const userPrompt = [
        '[사건 기록과 참여자 목록]',
        wrapUntrustedDocumentBoundary(piiSession.maskedText),
      ].join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 45_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        output = parseAiOutput(
          restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap),
        )
        if (!output) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const suggestion = output
      ? buildSidesSuggestion(existingSides, actors, output, {
          start: {
            era: event.startEra,
            year: event.startYear,
            month: event.startMonth,
            day: event.startDay,
          },
          end: {
            era: event.endEra,
            year: event.endYear,
            month: event.endMonth,
            day: event.endDay,
          },
        })
      : { sides: [], assignments: [] }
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
      note: `[진영 정리] ${event.title.slice(0, 60)} · 진영 ${suggestion.sides.length} · 배정 ${suggestion.assignments.length}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return {
      eventId: event.id,
      sides: suggestion.sides,
      assignments: suggestion.assignments,
      isEmpty: suggestion.sides.length === 0 && suggestion.assignments.length === 0,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }

  /** 이어진 참여자 → 프롬프트 키. 인물의 지금 진영은 소속국 진영을 따른 것까지(실효 진영) */
  private collectActors(event: {
    countryRelations: Array<{
      countryId: string | null
      historicalCountryId: string | null
      role: string
      sideId: string | null
      joinYear: number | null
      withdrawYear: number | null
      country: { name: string } | null
      historicalCountry: { name: string } | null
    }>
    persons: Array<{
      personId: string
      role: string | null
      sideId: string | null
      countryId: string | null
      historicalCountryId: string | null
      person: { name: string; surname: string | null }
    }>
    organizationRelations: Array<{
      id: string
      role: string
      sideId: string | null
      organization: { name: string }
    }>
    politicalPartyRelations: Array<{
      id: string
      role: string
      sideId: string | null
      party: { name: string }
    }>
  }): SidesRecordActor[] {
    const actors: SidesRecordActor[] = []
    const countrySideByKey = new Map<string, string | null>()
    event.countryRelations.slice(0, MAX_ACTORS_PER_KIND).forEach((relation, index) => {
      const targetId = relation.historicalCountryId
        ? `h:${relation.historicalCountryId}`
        : relation.countryId
          ? `m:${relation.countryId}`
          : null
      const name = relation.historicalCountry?.name ?? relation.country?.name ?? null
      if (!targetId || !name) return
      countrySideByKey.set(targetId, relation.sideId)
      actors.push({
        key: `C${index + 1}`,
        kind: 'COUNTRY',
        targetId,
        name,
        role: relation.role,
        sideId: relation.sideId,
        hasJoin: relation.joinYear != null,
        hasWithdraw: relation.withdrawYear != null,
      })
    })
    event.persons.slice(0, MAX_ACTORS_PER_KIND).forEach((link, index) => {
      const delegationKey = link.historicalCountryId
        ? `h:${link.historicalCountryId}`
        : link.countryId
          ? `m:${link.countryId}`
          : null
      const inherited = delegationKey ? (countrySideByKey.get(delegationKey) ?? null) : null
      actors.push({
        key: `P${index + 1}`,
        kind: 'PERSON',
        targetId: link.personId,
        name: personDisplayName(link.person),
        role: link.role,
        sideId: link.sideId ?? inherited,
      })
    })
    event.organizationRelations.slice(0, MAX_ACTORS_PER_KIND).forEach((relation, index) => {
      actors.push({
        key: `O${index + 1}`,
        kind: 'ORGANIZATION',
        targetId: relation.id,
        name: relation.organization.name,
        role: relation.role,
        sideId: relation.sideId,
      })
    })
    event.politicalPartyRelations.slice(0, MAX_ACTORS_PER_KIND).forEach((relation, index) => {
      actors.push({
        key: `G${index + 1}`,
        kind: 'POLITICAL_PARTY',
        targetId: relation.id,
        name: relation.party.name,
        role: relation.role,
        sideId: relation.sideId,
      })
    })
    return actors
  }

  private buildRecordText(
    event: {
      title: string
      subtitle: string | null
      description: string | null
      background: string | null
      aftermath: string | null
      startEra: string | null
      startYear: number | null
      startMonth: number | null
      startDay: number | null
      endEra: string | null
      endYear: number | null
      endMonth: number | null
      endDay: number | null
      eventSections: Array<{ title: string; content: string | null }>
      persons: Array<{
        personId: string
        countryId: string | null
        historicalCountryId: string | null
      }>
    },
    existingSides: ReadonlyArray<SidesRecordSide>,
    actors: ReadonlyArray<SidesRecordActor>,
    sideNameById: ReadonlyMap<string, string>,
  ): string {
    const start = fullDateLabel(
      event.startEra,
      event.startYear,
      event.startMonth,
      event.startDay,
    )
    const end = fullDateLabel(event.endEra, event.endYear, event.endMonth, event.endDay)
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

    const countryNameByKey = new Map(
      actors
        .filter((actor) => actor.kind === 'COUNTRY')
        .map((actor) => [actor.targetId, actor.name]),
    )
    const personCountryName = (personId: string) => {
      const link = event.persons.find((candidate) => candidate.personId === personId)
      if (!link) return null
      const key = link.historicalCountryId
        ? `h:${link.historicalCountryId}`
        : link.countryId
          ? `m:${link.countryId}`
          : null
      return key ? (countryNameByKey.get(key) ?? null) : null
    }
    const actorLine = (actor: SidesRecordActor) => {
      const details = [
        actor.role ? `역할 ${actor.role}` : null,
        actor.kind === 'PERSON' && personCountryName(actor.targetId)
          ? `소속국 ${personCountryName(actor.targetId)}`
          : null,
      ].filter(Boolean)
      return `- ${actor.key} ${actor.name}${details.length ? ` (${details.join(', ')})` : ''}`
    }
    const assigned = actors.filter((actor) => actor.sideId)
    const unassigned = actors.filter((actor) => !actor.sideId)

    const lines = [
      `사건명: ${event.title}`,
      event.subtitle ? `부제: ${event.subtitle}` : '',
      start ? `시기: ${start}${end && end !== start ? ` ~ ${end}` : ''}` : '',
      narrative ? `기록:\n${narrative}` : '',
      '[기존 진영]',
      existingSides.length
        ? existingSides
            .map((side, index) => {
              const members = assigned
                .filter((actor) => actor.sideId === side.id)
                .map((actor) =>
                  actor.kind === 'COUNTRY' && (!actor.hasJoin || !actor.hasWithdraw)
                    ? `${actor.key} ${actor.name}`
                    : actor.name,
                )
              return `- S${index + 1} ${side.name}${side.outcome ? ` (결과 ${side.outcome})` : ''}${members.length ? ` — 소속: ${members.join(', ')}` : ''}`
            })
            .join('\n')
        : '(없음)',
      '[진영이 없는 참여자]',
      unassigned.length ? unassigned.map(actorLine).join('\n') : '(없음)',
    ]
    // 하위 진영(parentSideId) 소속은 기존 진영 목록에 안 보이니 이름만 덧붙인다
    const orphanAssigned = assigned.filter((actor) => actor.sideId && !sideNameById.has(actor.sideId))
    if (orphanAssigned.length) {
      lines.push(`(하위 진영에 이미 배정된 참여자: ${orphanAssigned.map((actor) => actor.name).join(', ')})`)
    }
    return lines.filter(Boolean).join('\n')
  }
}
