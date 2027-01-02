import type {
  EventPhaseInput,
  EventPhaseItem,
  SuggestedEventPhase,
} from '@/src/shared/api/event-extras.types'
import type { EventItem } from '@/src/shared/api/types'
import { formatStructuredDate, parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'

type PhaseSpan = Omit<SuggestedEventPhase, 'title' | 'description'>

const toStamp = (signedYear: number, month: number, day: number) =>
  signedYear * 10000 + month * 100 + day

/** 비어 있는 달과 날은 그해의 처음으로 본다 */
export function phaseStartStamp(phase: PhaseSpan): number | null {
  const year = toSignedYear(phase.startEra, phase.startYear)
  return year === null
    ? null
    : toStamp(year, phase.startMonth ?? 1, phase.startDay ?? 1)
}

/** 비어 있는 달과 날은 그해의 끝으로 본다 */
function phaseEndStamp(phase: PhaseSpan): number | null {
  const year = toSignedYear(phase.endEra, phase.endYear)
  return year === null
    ? null
    : toStamp(year, phase.endMonth ?? 12, phase.endDay ?? 31)
}

export const sortPhases = <Phase extends { order: number }>(
  phases: readonly Phase[],
): Phase[] => [...phases].sort((left, right) => left.order - right.order)

export const toPhaseInput = (phase: EventPhaseItem): EventPhaseInput => {
  const { order: _order, ...rest } = phase
  return rest
}

/** 새 국면은 시작한 때를 보고 제자리에 끼운다. 이미 있던 차례는 바꾸지 않는다 */
export function insertPhase(
  phases: readonly EventPhaseInput[],
  phase: EventPhaseInput,
): EventPhaseInput[] {
  const stamp = phaseStartStamp(phase) ?? Infinity
  const index = phases.findIndex((other) => (phaseStartStamp(other) ?? Infinity) > stamp)
  return index < 0
    ? [...phases, phase]
    : [...phases.slice(0, index), phase, ...phases.slice(index)]
}

export function formatPhasePeriod(phase: PhaseSpan): string | null {
  const start = formatStructuredDate({
    era: phase.startEra,
    year: phase.startYear,
    month: phase.startMonth,
    day: phase.startDay,
  })
  const end = formatStructuredDate({
    era: phase.endEra,
    year: phase.endYear,
    month: phase.endMonth,
    day: phase.endDay,
  })
  if (!start && !end) return null
  if (!end) return `${start}부터`
  if (!start) return `${end}까지`
  return start === end ? start : `${start} – ${end}`
}

/** 끝을 비운 국면은 다음 국면이 시작하기 전까지로 본다 */
function toRanges(phases: readonly EventPhaseItem[]) {
  return phases.map((phase, index) => {
    const nextStart = phases
      .slice(index + 1)
      .map(phaseStartStamp)
      .find((stamp) => stamp !== null)
    return {
      phase,
      from: phaseStartStamp(phase) ?? -Infinity,
      to: phaseEndStamp(phase) ?? (nextStart != null ? nextStart - 1 : Infinity),
    }
  })
}

/** 해만 아는 사건은 그해 한가운데로 — 1월 1일로 보면 앞 국면에 끌려간다 */
function eventStamp(event: EventItem): number | null {
  const parsed = parseEventIsoDate(event.startDate)
  const year = parsed ? toSignedYear(parsed.era, parsed.year) : null
  if (!parsed || year === null) return null
  const month = parsed.month ?? 7
  const day = parsed.day ?? 1
  const precision = event.startDatePrecision
  if (precision === 'year' || (!precision && month === 1 && day === 1))
    return toStamp(year, 7, 1)
  return toStamp(year, month, precision === 'month' ? 15 : day)
}

function eventStampSpan(event: EventItem): [number, number] | null {
  const parsed = parseEventIsoDate(event.startDate)
  const year = parsed ? toSignedYear(parsed.era, parsed.year) : null
  if (!parsed || year === null) return null
  const month = parsed.month ?? 1
  const day = parsed.day ?? 1
  const precision = event.startDatePrecision
  if (precision === 'year' || (!precision && month === 1 && day === 1)) {
    return [toStamp(year, 1, 1), toStamp(year, 12, 31)]
  }
  if (precision === 'month') {
    return [toStamp(year, month, 1), toStamp(year, month, 31)]
  }
  const exact = toStamp(year, month, day)
  return [exact, exact]
}

export interface Chapter {
  key: string
  /** 국면 밖의 사건을 모은 곳이면 null */
  phase: EventPhaseItem | null
  /** 1부터 */
  position: number
  label: string
  events: EventItem[]
}

/** 하위 사건을 국면마다 모은다. 어느 국면에도 들지 않는 것은 그 앞뒤 자리에 따로 둔다 */
export function buildChapters(
  phases: readonly EventPhaseItem[],
  events: readonly EventItem[],
): Chapter[] {
  const ranges = toRanges(phases)
  const inside = new Map<string, EventItem[]>(phases.map((phase) => [phase.id, []]))
  /** 몇 번째 국면 뒤에 오는가 (0이면 첫 국면 앞) */
  const outside = new Map<number, EventItem[]>()
  for (const event of events) {
    const stamp = eventStamp(event)
    let home =
      ranges.find((range) => range.phase.id === event.phaseId) ??
      (stamp === null
        ? undefined
        : ranges.find((range) => stamp >= range.from && stamp <= range.to))
    if (!home) {
      const span = eventStampSpan(event)
      if (span && span[0] < span[1]) {
        let bestOverlap = -1
        for (const range of ranges) {
          const overlapStart = Math.max(range.from, span[0])
          const overlapEnd = Math.min(range.to, span[1])
          if (overlapStart <= overlapEnd) {
            const width = overlapEnd - overlapStart
            if (width > bestOverlap) {
              bestOverlap = width
              home = range
            }
          }
        }
      }
    }
    if (home) {
      inside.get(home.phase.id)?.push(event)
      continue
    }
    const passed =
      stamp === null
        ? ranges.length
        : ranges.filter((range) => range.from <= stamp).length
    outside.set(passed, [...(outside.get(passed) ?? []), event])
  }

  const loose = (slot: number): Chapter[] => {
    const rows = outside.get(slot)
    if (!rows) return []
    const label =
      slot === 0 ? '첫 국면 앞' : slot === ranges.length ? '마지막 국면 뒤' : '국면 사이'
    return [{ key: `loose-${slot}`, phase: null, position: 0, label, events: rows }]
  }
  return [
    ...loose(0),
    ...phases.flatMap((phase, index): Chapter[] => [
      {
        key: phase.id,
        phase,
        position: index + 1,
        label: phase.title,
        events: inside.get(phase.id) ?? [],
      },
      ...loose(index + 1),
    ]),
  ]
}

/** 때가 겹치는 기존 국면 — 이름이 같아도 겹친 것으로 본다 */
export function findOverlap(
  phases: readonly EventPhaseItem[],
  candidate: SuggestedEventPhase,
): EventPhaseItem | null {
  const from = phaseStartStamp(candidate)
  const to = phaseEndStamp(candidate) ?? Infinity
  const hit = toRanges(phases).find(
    (range) =>
      range.phase.title.trim() === candidate.title.trim() ||
      (from !== null && range.from <= to && range.to >= from),
  )
  return hit?.phase ?? null
}
