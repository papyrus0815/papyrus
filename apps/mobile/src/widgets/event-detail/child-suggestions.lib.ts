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
  parseEventIsoDate,
} from '@/src/shared/lib/date'
import {
  EVENT_TYPE_LABELS,
  getEventMarkDomain,
} from '@/src/shared/theme/tokens'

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

/** 일어난 순서 — 더 찾아 뒤에 붙은 것도 제자리에 섞는다 */
export function compareSuggestedStart(
  left: SuggestedChildEvent,
  right: SuggestedChildEvent,
): number {
  const keyOf = (candidate: SuggestedChildEvent) => {
    const year = candidate.startYear ?? 9999
    const monthDay = (candidate.startMonth ?? 0) * 100 + (candidate.startDay ?? 0)
    return (candidate.startEra === 'BC' ? -year : year) * 10000 + monthDay
  }
  return keyOf(left) - keyOf(right)
}

/** 끝난 때가 시작한 때보다 앞선가 — 모르는 달과 날은 따지지 않는다 */
export function endsBeforeStart(candidate: SuggestedChildEvent): boolean {
  if (candidate.startYear === null || candidate.endYear === null) return false
  const signed = (era: SuggestedChildEvent['startEra'], year: number) =>
    era === 'BC' ? -year : year
  const pairs = [
    [signed(candidate.startEra, candidate.startYear), signed(candidate.endEra, candidate.endYear)],
    [candidate.startMonth, candidate.endMonth],
    [candidate.startDay, candidate.endDay],
  ]
  for (const [start, end] of pairs) {
    if (start === null || end === null || start === end) {
      if (start !== end) return false
      continue
    }
    return end < start
  }
  return false
}

/** 괄호 속 원어 이름을 빼고 두 글자씩 끊어 얼마나 겹치는지 (0~1) */
function measureLikeness(left: string, right: string): number {
  const toPairs = (title: string) => {
    const letters = title.replace(/\(.*?\)/g, '').replace(/[^\p{L}\p{N}]/gu, '')
    return new Set(
      Array.from({ length: Math.max(letters.length - 1, 0) }, (_unused, index) =>
        letters.slice(index, index + 2),
      ),
    )
  }
  const leftPairs = toPairs(left)
  const rightPairs = toPairs(right)
  const total = leftPairs.size + rightPairs.size
  if (total === 0) return 0
  const shared = [...leftPairs].filter((pair) => rightPairs.has(pair)).length
  return (shared * 2) / total
}

const ALIKE_ENOUGH = 0.5

export interface SameDayFinding {
  /** 같은 날로 이미 담긴 하위 사건 가운데 이름이 가장 닮은 것 */
  title: string
  count: number
  /** 같은 일로 보여 처음부터 빼 둘 것인가 */
  isLikelySame: boolean
}

/**
 * 같은 날로 이미 담긴 하위 사건을 찾는다.
 * 개전일처럼 한 날에 여러 일이 몰리면 날짜만으로는 같은 일이라 할 수 없어,
 * 이름이 닮았거나 그날 하나뿐인 사건과 종류까지 같을 때만 같은 일로 본다.
 */
export function findSameDay(
  candidate: SuggestedChildEvent,
  children: readonly EventItem[],
): SameDayFinding | null {
  if (!candidate.startYear || !candidate.startMonth || !candidate.startDay) return null
  const sameDay = children
    .filter((child) => {
      if (child.startDatePrecision && child.startDatePrecision !== 'day') return false
      const start = parseEventIsoDate(child.startDate)
      return (
        start?.era === candidate.startEra &&
        start.year === candidate.startYear &&
        start.month === candidate.startMonth &&
        start.day === candidate.startDay
      )
    })
    .map((child) => ({
      child,
      likeness: measureLikeness(child.title, candidate.title),
    }))
    .sort((left, right) => right.likeness - left.likeness)
  if (sameDay.length === 0) return null
  const [{ child, likeness }] = sameDay
  return {
    title: child.title,
    count: sameDay.length,
    isLikelySame:
      likeness >= ALIKE_ENOUGH ||
      (sameDay.length === 1 && child.type === candidate.eventType),
  }
}

/** 찾은 것이 걸친 해 — '2024–2026년' */
export function formatYearSpan(candidates: readonly SuggestedChildEvent[]): string | null {
  const years = candidates.flatMap(({ startEra, startYear }) =>
    startYear === null ? [] : [startEra === 'BC' ? -startYear : startYear],
  )
  if (years.length === 0) return null
  const label = (year: number) => (year < 0 ? `기원전 ${-year}` : String(year))
  const first = Math.min(...years)
  const last = Math.max(...years)
  return first === last ? `${label(first)}년` : `${label(first)}–${label(last)}년`
}

/** 모델 이름이 적힌 긴 안내는 쉬운 말로 줄인다 */
export function simplifyNotice(notice: string | null): string | null {
  return (
    notice?.replace(
      /선택한 \S+ 모델.*$/s,
      '평소 쓰던 AI가 느려서 다른 AI가 대신 찾았어요.',
    ) ?? null
  )
}

/** 누가 이겼나 — 진영 이름 뒤의 괄호(나라 목록)는 길어서 뺀다 */
export function formatSuggestedOutcome(
  candidate: SuggestedChildEvent,
): string | null {
  if (candidate.battleOutcomeKind === 'DRAW') return '무승부'
  if (candidate.battleOutcomeKind !== 'SIDE_VICTORY') return null
  const winner = candidate.winnerSideName?.replace(/\s*\([^)]*\)\s*$/, '').trim()
  // 줄 끝에서 '측 / 승리'로 갈라지지 않게 붙여 둔다
  return winner ? `${winner} 승리`.replace(/ /g, '\u00a0') : null
}

/** 참고한 웹 자료 한 줄 — 같은 곳은 한 번만, 셋까지 이름을 보인다 */
export function formatSources(
  sources: readonly { title: string }[],
  uncheckedCount: number,
): string {
  const names = [...new Set(sources.map((source) => source.title.trim()))].filter(
    Boolean,
  )
  if (names.length === 0) {
    return '웹에서 확인하지 못한 내용이에요. 등록하기 전에 한번 읽어 보세요.'
  }
  const rest = names.length - 3
  const line = `참고한 웹 자료: ${names.slice(0, 3).join(', ')}${rest > 0 ? ` 외 ${rest}곳` : ''}`
  return uncheckedCount > 0
    ? `${line}\n${uncheckedCount}건은 웹에서 확인하지 못했어요. 등록하기 전에 읽어 보세요.`
    : line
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
    domain: getEventMarkDomain(parent.domain, candidate.eventType),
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
