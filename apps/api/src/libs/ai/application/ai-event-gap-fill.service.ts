import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  EventGapFillRequestDto,
  EventGapFillResponseDto,
} from '../domain/ai-event-gap-fill.types'
import type { EventFormAssistResponseDto } from '../domain/ai.types'
import {
  AiEventFormAssistService,
  normalizeMilitaryEventType,
} from './ai-event-form-assist.service'

/** 등록 AI에 넘기는 기록 본문의 상한 — 등록 AI가 원문을 10,000자에서 자른다 */
const MAX_RECORD_CHARS = 8_000
/** 서술 단락 하나에서 가져오는 글자 수 — 단락이 많아도 앞부분 맥락이 고루 들어가게 */
const MAX_SECTION_CHARS = 700

function stripHtml(html: string | null | undefined): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 키워드 비교용 — 띄어쓰기·대소문자 차이는 같은 키워드로 본다 */
function keywordKey(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase()
}

function readKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (item): item is string => typeof item === 'string' && item.trim() !== '',
  )
}

function dateLabel(parts: {
  era: string | null
  year: number | null
  month: number | null
  day: number | null
}): string | null {
  if (parts.year == null) return null
  const prefix = parts.era === 'BC' ? '기원전 ' : ''
  return [
    `${prefix}${parts.year}년`,
    parts.month ? `${parts.month}월` : '',
    parts.day ? `${parts.day}일` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

@Injectable()
export class AiEventGapFillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly formAssist: AiEventFormAssistService,
  ) {}

  async fillEventGaps(
    dto: EventGapFillRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventGapFillResponseDto> {
    const startedAt = Date.now()
    const event = await this.prisma.event.findFirst({
      where: { id: dto.eventId, deletedAt: null },
      select: {
        id: true,
        title: true,
        subtitle: true,
        domain: true,
        type: true,
        description: true,
        background: true,
        aftermath: true,
        location: true,
        keywords: true,
        parentEventId: true,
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
        countryRelations: {
          select: {
            countryId: true,
            historicalCountryId: true,
            country: { select: { name: true } },
            historicalCountry: { select: { name: true } },
          },
        },
        persons: {
          select: { personId: true, person: { select: { name: true } } },
        },
        organizationRelations: { select: { organizationId: true } },
        sides: {
          select: {
            deployedUnits: {
              select: {
                militaryUnitId: true,
                militaryUnit: { select: { name: true } },
              },
            },
          },
        },
        relatedEvents: { select: { relatedEventId: true } },
        relatedByEvents: { select: { eventId: true } },
      },
    })
    if (!event) {
      throw new NotFoundException('사건을 찾을 수 없습니다.')
    }

    const draft = await this.formAssist.assistEventForm(
      {
        promptOrText: this.buildRecordText(event, dto.extraText),
        currentTitle: event.title,
        currentDomain: event.domain,
        preferredModel: dto.preferredModel,
      },
      actorAccountId,
    )

    return {
      ...this.pickGaps(event, draft),
      modelName: draft.modelName,
      fallbackNotice: draft.fallbackNotice ?? null,
      errorDetail: draft.errorDetail ?? null,
      latencyMs: Date.now() - startedAt,
    }
  }

  /** 사건의 지금 기록을 등록 AI가 읽을 원문으로 — 이미 이어진 나라·인물도 맥락으로 넣는다 */
  private buildRecordText(
    event: GapFillEventRecord,
    extraText: string | undefined,
  ): string {
    const start = dateLabel({
      era: event.startEra,
      year: event.startYear,
      month: event.startMonth,
      day: event.startDay,
    })
    const end = dateLabel({
      era: event.endEra,
      year: event.endYear,
      month: event.endMonth,
      day: event.endDay,
    })
    const countryNames = event.countryRelations
      .map(
        (relation) =>
          relation.country?.name ?? relation.historicalCountry?.name ?? null,
      )
      .filter((name): name is string => Boolean(name))
    const personNames = event.persons
      .map((link) => link.person?.name ?? null)
      .filter((name): name is string => Boolean(name))
    const sectionText = event.eventSections
      .map((section) => {
        const body = stripHtml(section.content).slice(0, MAX_SECTION_CHARS)
        return body ? `## ${section.title}\n${body}` : ''
      })
      .filter(Boolean)
      .join('\n\n')

    const lines = [
      `사건명: ${event.title}`,
      event.subtitle ? `부제: ${event.subtitle}` : '',
      start ? `시기: ${start}${end && end !== start ? ` ~ ${end}` : ''}` : '',
      event.location ? `장소: ${event.location}` : '',
      countryNames.length ? `이미 이어진 참여국: ${countryNames.join(', ')}` : '',
      personNames.length ? `이미 이어진 인물: ${personNames.join(', ')}` : '',
      stripHtml(event.description) ? `요약: ${stripHtml(event.description)}` : '',
      stripHtml(event.background) ? `배경: ${stripHtml(event.background)}` : '',
      stripHtml(event.aftermath) ? `여파: ${stripHtml(event.aftermath)}` : '',
      sectionText ? `서술 단락:\n${sectionText}` : '',
      extraText?.trim() ? `참고 원문·메모:\n${extraText.trim()}` : '',
    ].filter(Boolean)
    return lines.join('\n').slice(0, MAX_RECORD_CHARS)
  }

  /** 등록 AI 결과에서 이 사건에 아직 없는 것만 고른다 */
  private pickGaps(
    event: GapFillEventRecord,
    draft: EventFormAssistResponseDto,
  ): Omit<
    EventGapFillResponseDto,
    'modelName' | 'fallbackNotice' | 'errorDetail' | 'latencyMs'
  > {
    const linkedCountryIds = new Set(
      event.countryRelations
        .map((relation) => relation.countryId)
        .filter((id): id is string => Boolean(id)),
    )
    const linkedHistoricalIds = new Set(
      event.countryRelations
        .map((relation) => relation.historicalCountryId)
        .filter((id): id is string => Boolean(id)),
    )
    const linkedPersonIds = new Set(event.persons.map((link) => link.personId))
    const linkedOrgIds = new Set(
      event.organizationRelations.map((relation) => relation.organizationId),
    )
    const relatedIds = new Set([
      ...event.relatedEvents.map((relation) => relation.relatedEventId),
      ...event.relatedByEvents.map((relation) => relation.eventId),
    ])

    // 이미 있는 키워드에 더해 제목·이어진 참여국 이름도 키워드로 다시 들이지 않는다(이미 화면에 있는 말)
    const existingKeywords = new Set([
      ...readKeywords(event.keywords).map(keywordKey),
      keywordKey(event.title),
      ...event.countryRelations
        .flatMap((relation) => [relation.country?.name, relation.historicalCountry?.name])
        .filter((name): name is string => Boolean(name))
        .map(keywordKey),
    ])
    const keywords: string[] = []
    for (const keyword of draft.keywords ?? []) {
      const trimmed = keyword.trim()
      const key = keywordKey(trimmed)
      if (!trimmed || existingKeywords.has(key)) continue
      existingKeywords.add(key)
      keywords.push(trimmed)
    }

    // 등록된 나라와 맞춘 것만 — 못 맞춘 이름은 상세에서 바로 이을 수 없다
    const seenParticipants = new Set<string>()
    const participants = (draft.participants ?? []).filter((participant) => {
      const key = participant.matchedHistoricalCountryId
        ? `H:${participant.matchedHistoricalCountryId}`
        : participant.matchedCountryId
          ? `C:${participant.matchedCountryId}`
          : null
      if (!key || seenParticipants.has(key)) return false
      seenParticipants.add(key)
      if (participant.matchedHistoricalCountryId) {
        return !linkedHistoricalIds.has(participant.matchedHistoricalCountryId)
      }
      return !linkedCountryIds.has(participant.matchedCountryId as string)
    })

    // 못 맞춘 참여국은 버리지 않는다 — 표기만 다른 기존 나라에 잇거나 등록할 수 있게 넘긴다
    const linkedCountryNames = new Set(
      event.countryRelations
        .map((relation) =>
          (relation.historicalCountry?.name ?? relation.country?.name)?.replace(/\s+/g, ''),
        )
        .filter((name): name is string => Boolean(name)),
    )
    const seenUnmatchedNames = new Set<string>()
    const unmatchedParticipants = (draft.participants ?? []).filter((participant) => {
      if (participant.matchedCountryId || participant.matchedHistoricalCountryId) return false
      const nameKey = participant.name.replace(/\s+/g, '')
      if (seenUnmatchedNames.has(nameKey) || linkedCountryNames.has(nameKey)) return false
      seenUnmatchedNames.add(nameKey)
      return !(participant.possibleMatches ?? []).some((match) =>
        match.isHistorical ? linkedHistoricalIds.has(match.id) : linkedCountryIds.has(match.id),
      )
    })

    const seenPersons = new Set<string>()
    const persons = (draft.persons ?? []).filter((person) => {
      if (linkedPersonIds.has(person.personId) || seenPersons.has(person.personId)) {
        return false
      }
      seenPersons.add(person.personId)
      return true
    })
    // 이미 이어진 인물이 표기만 달라 미등록으로 나온 경우는 뺀다
    const linkedNames = new Set(
      event.persons
        .map((link) => link.person?.name?.replace(/\s+/g, ''))
        .filter((name): name is string => Boolean(name)),
    )
    const unmatchedPersons = (draft.unmatchedPersons ?? []).filter(
      (candidate) =>
        !linkedNames.has(candidate.name.replace(/\s+/g, '')) &&
        !(candidate.possibleMatches ?? []).some((match) =>
          linkedPersonIds.has(match.personId),
        ),
    )

    const seenOrgs = new Set<string>()
    const organizations = (draft.organizations ?? []).filter((organization) => {
      if (linkedOrgIds.has(organization.id) || seenOrgs.has(organization.id)) {
        return false
      }
      seenOrgs.add(organization.id)
      return true
    })

    const deployedUnitIds = new Set(
      (event.sides ?? []).flatMap((sideItem) =>
        (sideItem.deployedUnits ?? []).map((unitLink) => unitLink.militaryUnitId),
      ),
    )
    const deployedUnitNames = new Set(
      (event.sides ?? [])
        .flatMap((sideItem) =>
          (sideItem.deployedUnits ?? []).map((unitLink) =>
            unitLink.militaryUnit?.name?.replace(/\s+/g, ''),
          ),
        )
        .filter((unitName): unitName is string => Boolean(unitName)),
    )
    const seenUnits = new Set<string>()
    const militaryUnits = (draft.militaryUnits ?? []).filter((unitItem) => {
      if (
        deployedUnitIds.has(unitItem.militaryUnitId) ||
        seenUnits.has(unitItem.militaryUnitId)
      ) {
        return false
      }
      seenUnits.add(unitItem.militaryUnitId)
      return true
    })
    const seenUnmatchedUnitNames = new Set<string>()
    const unmatchedMilitaryUnits = (draft.unmatchedMilitaryUnits ?? []).filter(
      (candidate) => {
        const nameKey = candidate.name.replace(/\s+/g, '')
        if (
          !nameKey ||
          deployedUnitNames.has(nameKey) ||
          seenUnmatchedUnitNames.has(nameKey)
        ) {
          return false
        }
        if (
          (candidate.possibleMatches ?? []).some((match) =>
            deployedUnitIds.has(match.militaryUnitId),
          )
        ) {
          return false
        }
        seenUnmatchedUnitNames.add(nameKey)
        return true
      },
    )

    const parentEvent =
      !event.parentEventId &&
      draft.parentEvent &&
      draft.parentEvent.id !== event.id
        ? draft.parentEvent
        : null

    const seenRelated = new Set<string>()
    const relatedEvents = (draft.relatedEvents ?? []).filter((related) => {
      const id = related.relatedEventId
      if (
        id === event.id ||
        id === event.parentEventId ||
        id === parentEvent?.id ||
        relatedIds.has(id) ||
        seenRelated.has(id)
      ) {
        return false
      }
      seenRelated.add(id)
      return true
    })

    const subtitle =
      !event.subtitle?.trim() && draft.subtitle?.trim() ? draft.subtitle.trim() : null
    const correctedCurrentType =
      event.type === 'ATTACK' && event.domain === 'MILITARY'
        ? normalizeMilitaryEventType({
            domain: 'MILITARY',
            eventType: 'ATTACK',
            title: event.title,
            contextText: stripHtml(event.description),
          })
        : event.type
    const suggestedEventType =
      !event.type && draft.eventType
        ? draft.eventType
        : event.type === 'ATTACK' && correctedCurrentType === 'BATTLE'
          ? 'BATTLE'
          : null

    const hasExistingSides = (event.sides ?? []).length > 0
    const hasDraftSides = Boolean(
      draft.sides?.sideAName?.trim() || draft.sides?.sideBName?.trim(),
    )
    const sides = !hasExistingSides && hasDraftSides ? draft.sides : null

    const location =
      !event.location?.trim() && draft.location?.trim()
        ? {
            location: draft.location.trim(),
            locationNote: draft.locationNote?.trim() || null,
            latitude: draft.locationLatitude ?? null,
            longitude: draft.locationLongitude ?? null,
          }
        : null

    const isEmpty =
      !subtitle &&
      !suggestedEventType &&
      !sides &&
      !location &&
      keywords.length === 0 &&
      participants.length === 0 &&
      unmatchedParticipants.length === 0 &&
      persons.length === 0 &&
      unmatchedPersons.length === 0 &&
      organizations.length === 0 &&
      militaryUnits.length === 0 &&
      unmatchedMilitaryUnits.length === 0 &&
      !parentEvent &&
      relatedEvents.length === 0

    return {
      eventId: event.id,
      subtitle,
      suggestedEventType,
      sides,
      location,
      keywords,
      participants,
      unmatchedParticipants,
      persons,
      unmatchedPersons,
      organizations,
      militaryUnits,
      unmatchedMilitaryUnits,
      parentEvent,
      relatedEvents,
      isEmpty,
    }
  }
}

type GapFillEventRecord = {
  id: string
  title: string
  subtitle: string | null
  domain: string
  type?: string | null
  description: string | null
  background: string | null
  aftermath: string | null
  location: string | null
  keywords: unknown
  parentEventId: string | null
  startEra: string | null
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: string | null
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  eventSections: Array<{ title: string; content: string }>
  countryRelations: Array<{
    countryId: string | null
    historicalCountryId: string | null
    country: { name: string } | null
    historicalCountry: { name: string } | null
  }>
  persons: Array<{ personId: string; person: { name: string } | null }>
  organizationRelations: Array<{ organizationId: string }>
  sides?: Array<{
    deployedUnits: Array<{
      militaryUnitId: string
      militaryUnit: { name: string } | null
    }>
  }>
  relatedEvents: Array<{ relatedEventId: string }>
  relatedByEvents: Array<{ eventId: string }>
}
