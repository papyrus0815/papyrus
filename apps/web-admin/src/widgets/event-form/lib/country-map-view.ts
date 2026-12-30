export interface MapPoint {
  lat: number
  lng: number
}

const WORLD_VIEW = { lat: 34, lng: 18, zoom: 2 }

/** 참여국들이 모두 들어오는 지도 자리 — 핀을 찍기 전, 세계 지도 대신 그 나라들 쪽을 비춘다 */
export function countryMapView(points: readonly MapPoint[]): MapPoint & { zoom: number } {
  if (points.length === 0) return WORLD_VIEW
  const lats = points.map((point) => point.lat)
  const lngs = points.map((point) => point.lng)
  const latSpread = Math.max(...lats) - Math.min(...lats)
  const lngSpread = Math.max(...lngs) - Math.min(...lngs)
  // 날짜 변경선을 사이에 둔 나라끼리는 평균이 엉뚱한 대륙을 가리킨다
  if (lngSpread > 150) return WORLD_VIEW
  const center = {
    lat: (Math.max(...lats) + Math.min(...lats)) / 2,
    lng: (Math.max(...lngs) + Math.min(...lngs)) / 2,
  }
  // 지도 칸은 가로로 길어(약 940×240) 세로 폭이 먼저 넘친다
  const spread = Math.max(latSpread * 3, lngSpread)
  const zoom = spread < 25 ? 5 : spread < 55 ? 4 : spread < 110 ? 3 : 2
  return { ...center, zoom }
}
