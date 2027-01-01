/**
 * 국면 — 묶음 사건 안의 구획(목차). 사건이 아니라서 깊이를 늘리지 않고, 하위 사건은 상위 바로 아래에 둔 채
 * '몇 국면'인지만 정한다. 손으로 넣은 국면(phaseId)이 우선, 없으면 시작일이 국면 기간에 드는 국면(날짜로 자동).
 *
 * 날짜 축은 부호 연도(BC 음수) × 10000 + 월 × 100 + 일. 국면 시작의 빈 월·일은 1월 1일, 끝의 빈 월·일은
 * 12월 31일로 둔다(연도만 적은 국면이 그해 전체를 덮게). 끝을 비운 국면은 다음 국면 시작 전날까지.
 */
import { parseIsoDateParts } from '@/shared/lib/iso-date'

import { astronomicalYear, dayNumber, isDayPrecise } from './event-facts.lib'

export interface PhasePoint {
  era?: 'BC' | 'AD' | null
  year?: number | null
  month?: number | null
  day?: number | null
}

export interface EventPhase {
  id: string
  title: string
  order: number
  startEra?: 'BC' | 'AD' | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: 'BC' | 'AD' | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  description?: string | null
}

export interface PhaseChild {
  id: string
  phaseId?: string | null
  startDate?: string | null
  startDatePrecision?: string | null
  startEra?: string | null
  startYear?: number | null
  /** 끝 — 여러 국면에 걸친 하위(1792–1797 전쟁)를 '2–4국면'으로 말하려고 */
  endDate?: string | null
  endDatePrecision?: string | null
}

const signed = (era: string | null | undefined, year: number) => (era === 'BC' ? -year : year)
const keyOf = (year: number, month: number, day: number) =>
  year < 0 ? year * 10000 - (1231 - (month * 100 + day)) : year * 10000 + month * 100 + day

/** 국면 시작 키 — 빈 월·일은 그해(그달) 첫날 */
export function phaseStartKey(phase: EventPhase): number | null {
  if (phase.startYear == null) return null
  return keyOf(signed(phase.startEra, phase.startYear), phase.startMonth ?? 1, phase.startDay ?? 1)
}

/** 국면 끝 키 — 빈 월·일은 그해(그달) 마지막 날 */
export function phaseEndKey(phase: EventPhase): number | null {
  if (phase.endYear == null) return null
  return keyOf(signed(phase.endEra, phase.endYear), phase.endMonth ?? 12, phase.endDay ?? 31)
}

/** 하위 사건 시작 키 — 연도만 아는 사건은 그해 7월 1일(1월 1일로 두면 앞 국면에 끌려간다) */
export function childStartKey(child: PhaseChild): number | null {
  const parts = parseIsoDateParts(child.startDate)
  if (parts) {
    if (child.startDatePrecision === 'month') return keyOf(parts.year, parts.month, 15)
    if (child.startDatePrecision === 'year' || !isDayPrecise(child.startDate as string, child.startDatePrecision)) {
      return keyOf(parts.year, 7, 1)
    }
    return keyOf(parts.year, parts.month, parts.day)
  }
  if (child.startYear != null) return keyOf(signed(child.startEra, child.startYear), 7, 1)
  return null
}

/**
 * 하위 사건 시작의 불확실 구간 [최소 키, 최대 키] — 연도만 아는 사건('524년')이 7월 1일(5240701) 한 점으로만
 * 계산되어 '523–524.6' 국면 끝(5240631)을 하루 차이로 빗나가 '국면 사이'로 빠지는 문제를 막는다.
 */
export function childStartSpan(child: PhaseChild): [number, number] | null {
  const parts = parseIsoDateParts(child.startDate)
  if (parts) {
    if (child.startDatePrecision === 'month') {
      return [keyOf(parts.year, parts.month, 1), keyOf(parts.year, parts.month, 31)]
    }
    if (child.startDatePrecision === 'year' || !isDayPrecise(child.startDate as string, child.startDatePrecision)) {
      return [keyOf(parts.year, 1, 1), keyOf(parts.year, 12, 31)]
    }
    const exact = keyOf(parts.year, parts.month, parts.day)
    return [exact, exact]
  }
  if (child.startYear != null) {
    const signedYear = signed(child.startEra, child.startYear)
    return [keyOf(signedYear, 1, 1), keyOf(signedYear, 12, 31)]
  }
  return null
}

export interface PhaseAssignment {
  phaseId: string | null
  /** 손으로 넣은 국면인가(아니면 날짜로 자동) */
  manual: boolean
}

/** 국면 순서대로, 끝을 비운 국면은 다음 국면 시작 전까지로 채운 [시작, 끝] 구간 */
export function phaseRanges(phases: ReadonlyArray<EventPhase>): Array<{ phase: EventPhase; from: number; to: number }> {
  const sorted = [...phases].sort((left, right) => left.order - right.order)
  return sorted.map((phase, index) => {
    const from = phaseStartKey(phase) ?? Number.NEGATIVE_INFINITY
    const nextStart = sorted.slice(index + 1).map(phaseStartKey).find((key): key is number => key != null)
    const to = phaseEndKey(phase) ?? (nextStart != null ? nextStart - 1 : Number.POSITIVE_INFINITY)
    return { phase, from, to }
  })
}

/**
 * 하위 사건마다 국면 — 손 지정이 이 국면 목록에 있으면 그것, 아니면 시작일로.
 * 대표점(연 정밀도는 7.1, 월 정밀도는 15일)이 국면 안이면 그 국면을 쓰고, 대표점이 국면 틈에 빠졌더라도
 * 연·월 불확실 구간([1.1, 12.31] 또는 [M.1, M.31])이 특정 국면과 겹치면 가장 넓게 겹치는 국면에 배정한다.
 */
export function assignPhases(
  phases: ReadonlyArray<EventPhase>,
  children: ReadonlyArray<PhaseChild>,
): Map<string, PhaseAssignment> {
  const ranges = phaseRanges(phases)
  const known = new Set(phases.map((phase) => phase.id))
  const result = new Map<string, PhaseAssignment>()
  for (const child of children) {
    if (child.phaseId && known.has(child.phaseId)) {
      result.set(child.id, { phaseId: child.phaseId, manual: true })
      continue
    }
    const key = childStartKey(child)
    let hit = key == null ? undefined : ranges.find((range) => key >= range.from && key <= range.to)
    if (!hit) {
      const span = childStartSpan(child)
      if (span && span[0] < span[1]) {
        let bestOverlap = -1
        for (const range of ranges) {
          const overlapStart = Math.max(range.from, span[0])
          const overlapEnd = Math.min(range.to, span[1])
          if (overlapStart <= overlapEnd) {
            const width = overlapEnd - overlapStart
            if (width > bestOverlap) {
              bestOverlap = width
              hit = range
            }
          }
        }
      }
    }
    result.set(child.id, { phaseId: hit?.phase.id ?? null, manual: false })
  }
  return result
}

/** '1791.10–1792.3' · '1792.8.10–' · '기원전 49–기원전 44' */
export function phaseRangeLabel(phase: EventPhase): string {
  const point = (era: string | null | undefined, year?: number | null, month?: number | null, day?: number | null) => {
    if (year == null) return ''
    const head = era === 'BC' ? `기원전 ${year}` : String(year)
    return [head, month, month != null ? day : null].filter((part) => part != null).join('.')
  }
  const start = point(phase.startEra, phase.startYear, phase.startMonth, phase.startDay)
  const end = point(phase.endEra, phase.endYear, phase.endMonth, phase.endDay)
  if (!start && !end) return ''
  return `${start}–${end}`
}

/**
 * 국면 기간 입력 — '1791.10' · '1792.8.10' · '1792-08-10' · '기원전 49' · 'BC 49'. 비면 null(기간 없음),
 * 읽을 수 없으면 undefined(입력 오류).
 */
export function parsePhasePoint(text: string): PhasePoint | null | undefined {
  const trimmed = text.trim()
  if (!trimmed) return null
  const bc = /^(기원전|BC|B\.C\.)\s*/i.test(trimmed)
  const body = trimmed.replace(/^(기원전|BC|B\.C\.)\s*/i, '').replace(/년|월/g, '.').replace(/일/g, '').replace(/\s+/g, '')
  const match = body.match(/^(\d{1,4})(?:[.\-/](\d{1,2}))?(?:[.\-/](\d{1,2}))?\.?$/)
  if (!match) return undefined
  const year = Number(match[1])
  const month = match[2] ? Number(match[2]) : null
  const day = match[3] ? Number(match[3]) : null
  if (year < 1 || (month != null && (month < 1 || month > 12)) || (day != null && (day < 1 || day > 31))) return undefined
  return { era: bc ? 'BC' : 'AD', year, month, day }
}

/** 입력칸에 되돌려 쓰는 표기 — parsePhasePoint의 역 */
export function formatPhasePoint(era?: string | null, year?: number | null, month?: number | null, day?: number | null): string {
  if (year == null) return ''
  const head = era === 'BC' ? `기원전 ${year}` : String(year)
  return [head, month, month != null ? day : null].filter((part) => part != null).join('.')
}

export interface DatedPhase {
  phase: EventPhase
  /** 1부터 — '2국면' */
  position: number
  startDate: string | null
  startDatePrecision: 'year' | 'month' | 'day' | null
  endDate: string | null
  endDatePrecision: 'year' | 'month' | 'day' | null
}

const pad = (value: number, width: number) => String(value).padStart(width, '0')
const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** 국면 시작 → 사건 날짜 꼴(부호 연도 ISO + 정밀도) — 시간축(toAxisSpan)에 그대로 얹는다 */
function startIso(era: string | null | undefined, year: number, month?: number | null, day?: number | null) {
  const signedYear = signed(era, year)
  const iso = `${signedYear < 0 ? '-' : ''}${pad(Math.abs(signedYear), 4)}-${pad(month ?? 1, 2)}-${pad(day ?? 1, 2)}`
  const precision: DatedPhase['startDatePrecision'] = day != null ? 'day' : month != null ? 'month' : 'year'
  return { iso, precision }
}

/** 국면 끝 — 빈 월·일은 그해(그달) 마지막 날까지 덮게 */
function endIso(era: string | null | undefined, year: number, month?: number | null, day?: number | null) {
  const signedYear = signed(era, year)
  const endMonth = month ?? 12
  const endDay = day ?? lastDay(Math.abs(signedYear), endMonth)
  const iso = `${signedYear < 0 ? '-' : ''}${pad(Math.abs(signedYear), 4)}-${pad(endMonth, 2)}-${pad(endDay, 2)}`
  return { iso, precision: 'day' as const }
}

/**
 * 국면을 시간축에 얹을 날짜 꼴로 — 끝을 비운 국면은 다음 국면 시작까지(마지막이면 끝 없음).
 * 시작이 없는 국면은 그릴 수 없어 뺀다.
 */
export function datedPhases(phases: ReadonlyArray<EventPhase>): DatedPhase[] {
  const sorted = [...phases].sort((left, right) => left.order - right.order)
  return sorted.flatMap((phase, index) => {
    if (phase.startYear == null) return []
    const start = startIso(phase.startEra, phase.startYear, phase.startMonth, phase.startDay)
    let end: { iso: string; precision: DatedPhase['endDatePrecision'] } | null = null
    if (phase.endYear != null) {
      end = endIso(phase.endEra, phase.endYear, phase.endMonth, phase.endDay)
    } else {
      const next = sorted.slice(index + 1).find((item) => item.startYear != null)
      if (next?.startYear != null) {
        const nextStart = startIso(next.startEra, next.startYear, next.startMonth, next.startDay)
        end = { iso: nextStart.iso, precision: nextStart.precision }
      }
    }
    return [
      {
        phase,
        position: index + 1,
        startDate: start.iso,
        startDatePrecision: start.precision,
        endDate: end?.iso ?? null,
        endDatePrecision: end?.precision ?? null,
      },
    ]
  })
}

/** 하위 사건 끝 키 — 연·월만 아는 끝은 그해(그달) 마지막 날 */
export function childEndKey(child: PhaseChild): number | null {
  const parts = parseIsoDateParts(child.endDate)
  if (!parts) return null
  if (child.endDatePrecision === 'year' || (!child.endDatePrecision && !isDayPrecise(child.endDate as string, child.endDatePrecision))) {
    return keyOf(parts.year, 12, 31)
  }
  if (child.endDatePrecision === 'month') return keyOf(parts.year, parts.month, 31)
  return keyOf(parts.year, parts.month, parts.day)
}

export interface PhaseReach {
  /** 시작이 든 국면(1부터) — 없으면 null */
  from: number | null
  /** 끝이 든 국면 — 걸치지 않으면 from과 같다 */
  to: number | null
  /** 국면 밖이면 어디쯤인가 — 첫 국면 전·국면 사이·마지막 국면 후 */
  outside: 'before' | 'between' | 'after' | null
  manual: boolean
}

/**
 * 하위 사건이 국면 어디에 놓이나 — 시작이 든 국면부터 끝이 든 국면까지('2–4국면').
 * 손으로 넣은 국면이 있으면 그 하나. 국면 밖이면 첫 국면 전/사이/후 중 어디인지.
 */
export function phaseReach(phases: ReadonlyArray<EventPhase>, child: PhaseChild): PhaseReach {
  const ranges = phaseRanges(phases)
  const positionOf = (id: string | null | undefined) => {
    const index = ranges.findIndex((range) => range.phase.id === id)
    return index >= 0 ? index + 1 : null
  }
  const assigned = assignPhases(phases, [child]).get(child.id)
  if (assigned?.manual) {
    const position = positionOf(assigned.phaseId)
    return { from: position, to: position, outside: null, manual: true }
  }
  const from = positionOf(assigned?.phaseId)
  const startKey = childStartKey(child)
  const endKey = childEndKey(child)
  let to = from
  if (from != null && endKey != null) {
    for (let index = ranges.length - 1; index >= from; index -= 1) {
      if (endKey >= ranges[index].from) {
        to = index + 1
        break
      }
    }
  }
  let outside: PhaseReach['outside'] = null
  if (from == null && startKey != null && ranges.length > 0) {
    if (startKey < ranges[0].from) outside = 'before'
    else if (startKey > ranges[ranges.length - 1].to) outside = 'after'
    else outside = 'between'
  }
  return { from, to, outside, manual: false }
}

/**
 * 국면별로 모아 놓기 — 하위는 날짜 순으로 오는데, 손으로 3국면에 넣은 6.22 사건이 2국면 사건들 사이에 끼면
 * 장 머리가 3→2→3→2로 끊겨 같은 국면이 여러 번 섰다(독소전쟁 개전일 13건에 장 머리 6개).
 * 국면 순으로 모으고 국면 안은 들어온(날짜) 순서 그대로. 국면 전은 맨 앞, 국면 사이는 직전에 지난 국면 바로 뒤,
 * 국면 후·날짜 미상은 맨 끝.
 */
export function orderByPhase<T extends { id: string }>(
  rows: ReadonlyArray<T>,
  reachById: ReadonlyMap<string, PhaseReach>,
): T[] {
  let passed = 0
  const ranked = rows.map((row, position) => {
    const reach = reachById.get(row.id)
    let rank: number
    if (!reach) rank = passed
    else if (reach.from != null) rank = reach.from
    else if (reach.outside === 'before') rank = 0
    else if (reach.outside === 'between') rank = Math.floor(passed) + 0.5
    else rank = Number.POSITIVE_INFINITY
    if (Number.isFinite(rank)) passed = Math.max(passed, rank)
    return { row, rank, position }
  })
  return ranked
    .sort((left, right) => (left.rank === right.rank ? left.position - right.position : left.rank - right.rank))
    .map((entry) => entry.row)
}

/** '2국면' · '2–4국면' · '국면 전' */
export function phaseReachLabel(reach: PhaseReach): string {
  if (reach.from == null) {
    return reach.outside === 'before' ? '국면 전' : reach.outside === 'after' ? '국면 후' : '국면 밖'
  }
  return reach.to != null && reach.to !== reach.from ? `${reach.from}–${reach.to}국면` : `${reach.from}국면`
}

/** 사건 날짜(ISO + 정밀도) → 국면 시점 — '골라서 국면으로'가 고른 사건의 처음·끝으로 기간을 채운다 */
export function isoToPhasePoint(iso: string | null | undefined, precision?: string | null): PhasePoint | null {
  const parts = parseIsoDateParts(iso)
  if (!parts) return null
  const resolved = precision === 'year' || precision === 'month' ? precision : isDayPrecise(iso as string, precision) ? 'day' : 'year'
  return {
    era: parts.year < 0 ? 'BC' : 'AD',
    year: Math.abs(parts.year),
    month: resolved === 'year' ? null : parts.month,
    day: resolved === 'day' ? parts.day : null,
  }
}

const serialOf = (era: string | null | undefined, year: number, month: number, day: number) =>
  dayNumber(astronomicalYear(signed(era, year)), month, day)

export interface PhaseBoundaryIssue {
  /** 앞 국면과 기간이 겹친다 — 겹친 구간의 사건은 앞 국면에만 들어간다 */
  overlap: boolean
  /** 앞 국면 끝과 이 국면 시작 사이 빈 날 수(하루 넘게 빌 때만) */
  gapDays: number | null
}

/** 국면 순서대로, 앞 국면과의 겹침·틈 — 첫 국면은 늘 문제 없음. 끝을 비운 국면은 다음 국면 전까지라 틈이 없다 */
export function phaseBoundaryIssues(phases: ReadonlyArray<EventPhase>): PhaseBoundaryIssue[] {
  return phases.map((phase, index) => {
    const previous = phases[index - 1]
    if (!previous || previous.endYear == null || phase.startYear == null) return { overlap: false, gapDays: null }
    const endMonth = previous.endMonth ?? 12
    const previousEnd = serialOf(
      previous.endEra,
      previous.endYear,
      endMonth,
      previous.endDay ?? lastDay(Math.abs(signed(previous.endEra, previous.endYear)), endMonth),
    )
    const start = serialOf(phase.startEra, phase.startYear, phase.startMonth ?? 1, phase.startDay ?? 1)
    if (start <= previousEnd) return { overlap: true, gapDays: null }
    const gap = start - previousEnd - 1
    return { overlap: false, gapDays: gap > 0 ? gap : null }
  })
}

/** 이 시점 바로 앞 — 같은 정밀도로(일 → 전날, 월 → 전달, 연 → 전해). 앞 국면 끝을 다음 국면 시작에 이어 붙일 때 */
export function pointBefore(point: PhasePoint): PhasePoint | null {
  if (point.year == null) return null
  const era = point.era ?? 'AD'
  const astro = astronomicalYear(signed(era, point.year))
  const fromAstro = (value: number) => (value <= 0 ? { era: 'BC' as const, year: 1 - value } : { era: 'AD' as const, year: value })
  if (point.month != null && point.day != null) {
    const date = new Date(Date.UTC(2000, point.month - 1, point.day - 1))
    const yearShift = point.month === 1 && point.day === 1 ? -1 : 0
    return { ...fromAstro(astro + yearShift), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
  }
  if (point.month != null) {
    return point.month === 1 ? { ...fromAstro(astro - 1), month: 12, day: null } : { era, year: point.year, month: point.month - 1, day: null }
  }
  return { ...fromAstro(astro - 1), month: null, day: null }
}
