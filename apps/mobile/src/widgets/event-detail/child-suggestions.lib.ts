import { eventsApi } from '@/src/shared/api/endpoints'
import type {
  CreateEventPayload,
  EventItem,
  EventParticipantInput,
  SuggestedChildEvent,
} from '@/src/shared/api/types'
import {
  buildEventIsoString,
  formatEventPeriodShort,
} from '@/src/shared/lib/date'
import { EVENT_TYPE_LABELS } from '@/src/shared/theme/tokens'

function toIso(
  era: SuggestedChildEvent['startEra'],
  year: number | null,
  month: number | null,
  day: number | null,
) {
  return buildEventIsoString({
    era,
    yearText: year === null ? '' : String(Math.abs(year)),
    monthText: month === null ? '' : String(month),
    dayText: day === null ? '' : String(day),
  })
}

function periodOf(candidate: SuggestedChildEvent) {
  const start = toIso(
    candidate.startEra,
    candidate.startYear,
    candidate.startMonth,
    candidate.startDay,
  )
  const end = toIso(
    candidate.endEra,
    candidate.endYear,
    candidate.endMonth,
    candidate.endDay,
  )
  return {
    startDate: start.iso,
    startDatePrecision: start.precision,
    endDate: end.iso,
    endDatePrecision: end.precision,
  }
}

export function formatSuggestedPeriod(candidate: SuggestedChildEvent): string {
  return formatEventPeriodShort(periodOf(candidate))
}

/** 하위 사건이 물려받는 나라 — 웹과 같은 규칙: 주도·대상은 참여로 낮추고, 건국·소멸은 뺀다 */
export function inheritCountries(parent: EventItem): EventParticipantInput[] {
  const toRole = (role?: string | null) =>
    !role || role === 'INITIATOR' || role === 'TARGET' ? 'PARTICIPANT' : role
  const isCarried = (row: { role?: string | null }) =>
    row.role !== 'FOUNDED' && row.role !== 'DISSOLVED'
  const inherited: EventParticipantInput[] = [
    ...(parent.relatedHistoricalCountries ?? []).filter(isCarried).map((row) => ({
      historicalCountryId: row.id,
      role: toRole(row.role),
    })),
    ...(parent.relatedCountries ?? []).filter(isCarried).map((row) => ({
      countryId: row.id,
      role: toRole(row.role),
    })),
  ]
  const seenKeys = new Set<string>()
  return inherited.filter((row) => {
    const key = row.historicalCountryId ?? row.countryId ?? ''
    if (seenKeys.has(key)) return false
    seenKeys.add(key)
    return true
  })
}

export function buildChildPayload(
  parent: EventItem,
  candidate: SuggestedChildEvent,
): CreateEventPayload {
  const inherited = inheritCountries(parent)
  const hasPoint =
    Number.isFinite(candidate.locationLatitude ?? NaN) &&
    Number.isFinite(candidate.locationLongitude ?? NaN)
  return {
    title: candidate.title,
    description: candidate.summary ?? undefined,
    parentEventId: parent.id,
    domain: parent.domain,
    kind: 'SINGLE',
    type:
      candidate.eventType && candidate.eventType in EVENT_TYPE_LABELS
        ? candidate.eventType
        : undefined,
    ...periodOf(candidate),
    location: candidate.location?.trim() || undefined,
    ...(hasPoint
      ? {
          locationLatitude: candidate.locationLatitude,
          locationLongitude: candidate.locationLongitude,
        }
      : {}),
    ...(inherited.length > 0 ? { relatedCountries: inherited } : {}),
  }
}

/**
 * 하위 사건 한 건 등록 + 편의 승패·국면 잇기.
 * 사건은 등록됐는데 뒤의 것만 실패하면 던지지 않고 무엇이 빠졌는지 돌려준다.
 */
export async function createSuggestedChild(
  parent: EventItem,
  candidate: SuggestedChildEvent,
): Promise<{ missed: string[] }> {
  const created = await eventsApi.create(buildChildPayload(parent, candidate))
  const missed: string[] = []

  const parentSides = parent.sides ?? []
  const winnerName = candidate.winnerSideName?.trim().toLowerCase() ?? ''
  const winner = parentSides.find(
    (side) =>
      side.id === candidate.winnerSideId ||
      (winnerName.length > 0 && side.name.trim().toLowerCase() === winnerName),
  )
  const isDraw = candidate.battleOutcomeKind === 'DRAW'
  if (
    parentSides.length >= 2 &&
    (isDraw || (candidate.battleOutcomeKind === 'SIDE_VICTORY' && winner))
  ) {
    try {
      await eventsApi.syncSides(
        created.id,
        parentSides.map((side) => ({
          name: side.name,
          level: 'COALITION' as const,
          color: side.color,
          parentSideId: side.id,
          outcome: isDraw
            ? ('DRAW' as const)
            : side.id === winner?.id
              ? ('VICTORY' as const)
              : ('DEFEAT' as const),
        })),
      )
    } catch {
      missed.push('승패')
    }
  }

  if (candidate.matchedPhaseId) {
    try {
      await eventsApi.update(created.id, { phaseId: candidate.matchedPhaseId })
    } catch {
      missed.push('국면')
    }
  }
  return { missed }
}
