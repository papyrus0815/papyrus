import type { HistoricalCountry } from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'

export interface NationSpan {
  start: number
  end: number
  /** 끝난 때가 적혀 있지 않다 */
  isOpen: boolean
}

export function spanOfNation(nation: HistoricalCountry): NationSpan | null {
  const start = toSignedYear(nation.startEra, nation.startYear)
  if (start === null) return null
  const end = toSignedYear(nation.endEra, nation.endYear)
  return { start, end: end ?? new Date().getFullYear(), isOpen: end === null }
}

/** 18 → [1701, 1800], -1 → [-100, -1] */
const centuryYears = (century: number): [number, number] =>
  century > 0
    ? [(century - 1) * 100 + 1, century * 100]
    : [century * 100, (century + 1) * 100 - 1]

const centuryOf = (year: number) =>
  year > 0 ? Math.ceil(year / 100) : -Math.ceil(Math.abs(year) / 100)

/** 그 세기에 하루라도 있었던 나라 */
export function wasThereIn(nation: HistoricalCountry, century: number): boolean {
  const span = spanOfNation(nation)
  if (!span) return false
  const [first, last] = centuryYears(century)
  return span.start <= last && span.end >= first
}

/** 시대 이름이나 민족은 나라 수에 넣지 않는다 */
export const isNation = (nation: HistoricalCountry) =>
  nation.entityKind !== 'PERIOD' && nation.entityKind !== 'PEOPLE'

/** 나라가 있던 세기들을 옛날부터 */
export function centuriesOf(nations: readonly HistoricalCountry[]): number[] {
  const spans = nations.flatMap((nation) => spanOfNation(nation) ?? [])
  if (spans.length === 0) return []
  const first = centuryOf(Math.min(...spans.map((span) => span.start)))
  const last = centuryOf(Math.max(...spans.map((span) => span.end)))
  return Array.from({ length: last - first + 1 }, (_unused, index) => first + index).filter(
    (century) => century !== 0 && nations.some((nation) => wasThereIn(nation, century)),
  )
}
