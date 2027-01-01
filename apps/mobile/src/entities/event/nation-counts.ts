import type { EventItem } from '@/src/shared/api/types'

/** 사건마다 적힌 참여국을 세어 나라별 사건 수를 낸다 */
export function countEventsByNation(events: readonly EventItem[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const event of events) {
    // 오늘날 나라와 옛 나라가 따로 담겨 온다
    const nations = [
      ...(event.relatedCountries ?? []),
      ...(event.relatedHistoricalCountries ?? []),
    ]
    for (const id of new Set(nations.map((nation) => nation.id))) {
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  return counts
}
