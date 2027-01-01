import type { EventItem } from '@/src/shared/api/types'
import { parseEventIsoDate, sortByStart } from '@/src/shared/lib/date'
import type { MapSpot } from '@/src/shared/ui/map/map.lib'

export interface EventSpot extends MapSpot {
  event: EventItem
}

function toSpot(event: EventItem): EventSpot | null {
  if (event.locationLatitude == null || event.locationLongitude == null) return null
  const latitude = Number(event.locationLatitude)
  const longitude = Number(event.locationLongitude)
  const isReal =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0)
  return isReal ? { key: event.id, latitude, longitude, event } : null
}

export interface EventMapPlan {
  spots: EventSpot[]
  /** 하위 사건들이 여러 곳에서 벌어졌으면 차례대로 번호를 붙여 보여 준다 */
  isJourney: boolean
  /** 곳이 적히지 않아 지도에 없는 하위 사건 */
  missingCount: number
}

/** 이 사건을 지도에 어떻게 보일지 — 보여 줄 곳이 없으면 spots가 빈다 */
export function planEventMap(event: EventItem): EventMapPlan {
  const children = sortByStart(event.childEvents ?? [])
  const childSpots = children.flatMap((child) => toSpot(child) ?? [])
  const places = new Set(childSpots.map((spot) => `${spot.latitude},${spot.longitude}`))
  if (places.size >= 2) {
    return {
      spots: childSpots,
      isJourney: true,
      missingCount: children.length - childSpots.length,
    }
  }
  const own = toSpot(event)
  return { spots: own ? [own] : [], isJourney: false, missingCount: 0 }
}

/** 옛 사건에 오늘날 도시 이름을 먼저 들이밀지 않는다 */
export function startsWithCityNames(event: EventItem): boolean {
  const start = parseEventIsoDate(event.startDate)
  return Boolean(start && start.era === 'AD' && start.year >= 1950)
}
