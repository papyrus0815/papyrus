import type { EventItem } from '@/src/shared/api/types'
import { parseEventIsoDate } from '@/src/shared/lib/date'

/** 사건이 시작된 세기. 기원전은 음수, 모르면 null */
export function getSignedCentury(eventItem: EventItem): number | null {
  const parsed = parseEventIsoDate(eventItem.startDate)
  if (!parsed || !parsed.year) return null
  const signedYear =
    parsed.era === 'BC' ? -Math.abs(parsed.year) : Math.abs(parsed.year)
  const century =
    signedYear < 0
      ? -(Math.floor((Math.abs(signedYear) - 1) / 100) + 1)
      : Math.floor((signedYear - 1) / 100) + 1
  return Math.abs(century) <= 21 ? century : null
}
