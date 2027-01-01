import type { EventItem } from '@/src/shared/api/types'
import {
  formatEventDate,
  formatEventPeriod,
  formatEventPeriodShort,
  parseEventIsoDate,
} from '@/src/shared/lib/date'

/** 끝난 때를 적지 않은 묶음 사건에서 가장 나중에 벌어진 하위 사건의 때 */
function findLatestChildDate(
  event: EventItem,
): { iso: string; precision: string | null } | null {
  const start = parseEventIsoDate(event.startDate)
  if (event.kind !== 'COLLECTION' || event.endDate || !start) return null
  const rank = (iso?: string | null) => {
    const parsed = parseEventIsoDate(iso)
    if (!parsed) return null
    const days = (parsed.month ?? 1) * 31 + (parsed.day ?? 1)
    return (parsed.era === 'BC' ? -parsed.year : parsed.year) * 400 + days
  }
  let latest: { iso: string; precision: string | null; order: number } | null = null
  for (const child of event.childEvents ?? []) {
    const ends = [
      { iso: child.endDate, precision: child.endDatePrecision },
      { iso: child.startDate, precision: child.startDatePrecision },
    ]
    for (const { iso, precision } of ends) {
      const order = rank(iso)
      if (iso && order !== null && (!latest || order > latest.order)) {
        latest = { iso, precision: precision ?? null, order }
      }
    }
  }
  const startOrder = rank(event.startDate)
  return latest && startOrder !== null && latest.order > startOrder ? latest : null
}

/** 상세에 적는 기간 — 아직 끝을 모르는 묶음은 하루짜리로 보이지 않게 '부터'를 붙인다 */
export function describeEventSpan(event: EventItem): {
  period: string
  latest: string | null
} {
  const period = formatEventPeriod(event)
  const latest = findLatestChildDate(event)
  if (!latest) return { period, latest: null }
  return {
    period: `${period}부터`,
    latest: formatEventDate(latest.iso, latest.precision),
  }
}

/** 목록에 적는 짧은 기간 */
export function formatEventSpanShort(event: EventItem): string {
  const period = formatEventPeriodShort(event)
  return findLatestChildDate(event) ? `${period}부터` : period
}
