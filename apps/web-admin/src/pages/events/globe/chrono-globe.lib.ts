/**
 * 4D 시공 지구본(Chrono-Globe) 순수 데이터 모델 및 구면 기하 계산.
 *
 * - 정밀 좌표(locationLatitude/Longitude)가 있는 사건은 해당 지점에 바로 꽂고,
 *   좌표가 아직 없는 사건도 역사국가 좌표 → 현대국가 수도/중심 좌표 → 상위 사건 좌표 순으로
 *   자동 폴백해 DB 내 대부분의 사건이 지구본 위에 누락 없이 투영되도록 한다.
 * - 동일 좌표(예: 파리·베를린·서울)에 여러 사건이 몰릴 때 기둥이 하나로 겹치지 않도록
 *   황금각(Golden Angle) 나선 오프셋을 적용한다.
 */
import { type EventDomainKey, eventDomainDef } from '@/entities/event/model/event-domain'
import { isArmedConflictType, type EventTypeKey } from '@/entities/event/model/event-type-registry'
import type { YearScrubberMilestone } from '@/shared/ui/year-scrubber'
import { parseIsoDateParts } from '@/shared/lib/iso-date'

export type CoordinatePrecision = 'exact' | 'country' | 'parent'

export interface CountryCoordinateRef {
  id: string
  name: string
  latitude?: number | null
  longitude?: number | null
  code?: string | null
}

export interface GlobeParticipantRef {
  id: string
  name: string
  role?: string | null
  flagEmoji?: string | null
}

export interface GlobeEventSource {
  id: string
  title: string
  subtitle?: string | null
  domain: EventDomainKey
  type?: EventTypeKey | null
  kind?: 'SINGLE' | 'COLLECTION'
  startDate?: string | null
  endDate?: string | null
  location?: string | null
  locationLatitude?: number | null
  locationLongitude?: number | null
  parentEventId?: string | null
  relatedCount?: number
  descendantCount?: number
  relatedCountries?: GlobeParticipantRef[] | null
  relatedHistoricalCountries?: GlobeParticipantRef[] | null
}

export interface GlobeBeacon {
  id: string
  title: string
  subtitle: string | null
  domain: EventDomainKey
  domainLabel: string
  type: EventTypeKey | null
  isCollection: boolean
  color: string
  lat: number
  lng: number
  rawLat: number
  rawLng: number
  precision: CoordinatePrecision
  locationLabel: string
  startYear: number | null
  endYear: number | null
  yearLabel: string
  participantCount: number
  descendantCount: number
  /** 0.04 ~ 0.34 (지구 반지름 1.0 기준 기둥 높이) */
  pillarHeight: number
  /** 1 ~ 10 중요도 가중치 */
  weight: number
  parentEventId: string | null
}

export type GlobeArcKind = 'conflict' | 'campaign' | 'causal-in' | 'causal-out'

export interface GlobeArc {
  id: string
  kind: GlobeArcKind
  fromLat: number
  fromLng: number
  toLat: number
  toLng: number
  label: string
  color: string
  fromEventId?: string
  toEventId?: string
}

export interface Cartesian3D {
  posX: number
  posY: number
  posZ: number
}

/**
 * 주요 현대·역사 국가명 → 대표 좌표(수도·중심점) 사전.
 * 국가 마스터 API에 위경도가 비어 있는 현대국가가 참여국일 때도 지구본 투영을 보장한다.
 */
const COUNTRY_NAME_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  대한민국: [37.5665, 126.978],
  한국: [37.5665, 126.978],
  조선: [37.5796, 126.977],
  고려: [37.9704, 126.5544],
  북한: [39.0392, 125.7625],
  조선민주주의인민공화국: [39.0392, 125.7625],
  일본: [35.6762, 139.6503],
  일본제국: [35.6762, 139.6503],
  중국: [39.9042, 116.4074],
  중화인민공화국: [39.9042, 116.4074],
  중화민국: [25.033, 121.5654],
  대만: [25.033, 121.5654],
  청나라: [39.9163, 116.3972],
  명나라: [39.9163, 116.3972],
  몽골: [47.8864, 106.9057],
  미국: [38.9072, -77.0369],
  미합중국: [38.9072, -77.0369],
  캐나다: [45.4215, -75.6972],
  멕시코: [19.4326, -99.1332],
  브라질: [-15.7975, -47.8919],
  아르헨티나: [-34.6037, -58.3816],
  칠레: [-33.4489, -70.6693],
  쿠바: [23.1136, -82.3666],
  영국: [51.5072, -0.1276],
  대영제국: [51.5072, -0.1276],
  잉글랜드: [51.5072, -0.1276],
  프랑스: [48.8566, 2.3522],
  독일: [52.52, 13.405],
  나치독일: [52.52, 13.405],
  독일제국: [52.52, 13.405],
  프로이센: [52.52, 13.405],
  서독: [50.7374, 7.0982],
  동독: [52.52, 13.405],
  오스트리아: [48.2082, 16.3738],
  오스트리아헝가리: [48.2082, 16.3738],
  합스부르크: [48.2082, 16.3738],
  이탈리아: [41.9028, 12.4964],
  로마: [41.9028, 12.4964],
  로마제국: [41.9028, 12.4964],
  교황령: [41.9029, 12.4534],
  바티칸: [41.9029, 12.4534],
  스페인: [40.4168, -3.7038],
  에스파냐: [40.4168, -3.7038],
  포르투갈: [38.7223, -9.1393],
  네덜란드: [52.3676, 4.9041],
  벨기에: [50.8503, 4.3517],
  스위스: [46.948, 7.4474],
  폴란드: [52.2297, 21.0122],
  체코: [50.0755, 14.4378],
  체코슬로바키아: [50.0755, 14.4378],
  헝가리: [47.4979, 19.0402],
  루마니아: [44.4268, 26.1025],
  불가리아: [42.6977, 23.3219],
  세르비아: [44.7866, 20.4489],
  유고슬라비아: [44.7866, 20.4489],
  그리스: [37.9838, 23.7275],
  비잔티움제국: [41.0082, 28.9784],
  동로마제국: [41.0082, 28.9784],
  오스만제국: [41.0082, 28.9784],
  튀르키예: [39.9334, 32.8597],
  터키: [39.9334, 32.8597],
  러시아: [55.7558, 37.6173],
  러시아제국: [55.9343, 30.3351],
  소련: [55.7558, 37.6173],
  소비에트연방: [55.7558, 37.6173],
  우크라이나: [50.4501, 30.5234],
  스웨덴: [59.3293, 18.0686],
  노르웨이: [59.9139, 10.7522],
  덴마크: [55.6761, 12.5683],
  핀란드: [60.1699, 24.9384],
  이집트: [30.0444, 31.2357],
  이스라엘: [31.7683, 35.2137],
  팔레스타인: [31.9038, 35.2034],
  이란: [35.6892, 51.389],
  페르시아: [35.6892, 51.389],
  이라크: [33.3152, 44.3661],
  시리아: [33.5138, 36.2765],
  사우디아라비아: [24.7136, 46.6753],
  아프가니스탄: [34.5553, 69.2075],
  인도: [28.6139, 77.209],
  파키스탄: [33.6844, 73.0479],
  베트남: [21.0278, 105.8342],
  태국: [13.7563, 100.5018],
  인도네시아: [-6.2088, 106.8456],
  필리핀: [14.5995, 120.9842],
  싱가포르: [1.3521, 103.8198],
  말레이시아: [3.139, 101.6869],
  호주: [-35.2809, 149.13],
  오스트레일리아: [-35.2809, 149.13],
  남아프리카공화국: [-25.7479, 28.2293],
  에티오피아: [9.032, 38.7469],
}

const ROLE_PRIORITY: Readonly<Record<string, number>> = {
  TARGET: 1,
  VICTIM: 2,
  FOUNDED: 3,
  DISSOLVED: 4,
  INITIATOR: 5,
  PARTICIPANT: 6,
  ALLY: 7,
  ADVERSARY: 8,
  MEDIATOR: 9,
  OBSERVER: 10,
}

function normalizeCountryLookupName(name: string): string {
  return name.replace(/\s+/g, '').replace(/[()·\-_]/g, '')
}

function isValidLatLng(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

export function lookupCountryCoord(
  countryId: string,
  countryName: string,
  catalogById: ReadonlyMap<string, readonly [number, number]>,
): readonly [number, number] | null {
  const fromCatalog = catalogById.get(countryId)
  if (fromCatalog) return fromCatalog

  const normalized = normalizeCountryLookupName(countryName)
  if (COUNTRY_NAME_COORDS[normalized]) {
    return COUNTRY_NAME_COORDS[normalized]
  }
  for (const [key, coords] of Object.entries(COUNTRY_NAME_COORDS)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return coords
    }
  }
  return null
}

export function formatGlobeYear(year: number | null): string {
  if (year == null) return '연도 미상'
  return year < 0 ? `BC ${Math.abs(year)}` : `${year}년`
}

export function extractSignedYearSpan(
  startDate?: string | null,
  endDate?: string | null,
): { startYear: number | null; endYear: number | null; yearLabel: string } {
  const startYear = parseIsoDateParts(startDate ?? null)?.year ?? null
  const rawEndYear = parseIsoDateParts(endDate ?? null)?.year ?? null
  const endYear =
    rawEndYear != null && startYear != null
      ? Math.max(startYear, rawEndYear)
      : (rawEndYear ?? startYear)

  if (startYear == null) {
    return { startYear: null, endYear: null, yearLabel: '시기 미상' }
  }
  if (endYear != null && endYear !== startYear) {
    return {
      startYear,
      endYear,
      yearLabel: `${formatGlobeYear(startYear)} ~ ${formatGlobeYear(endYear)}`,
    }
  }
  return {
    startYear,
    endYear: startYear,
    yearLabel: formatGlobeYear(startYear),
  }
}

/**
 * 구면 위경도(도) → Three.js 3D 직교 좌표 (Y축 = 북극, 경도 0° = +Z 또는 표준 Equirectangular 텍스처 정렬).
 * Three.js SphereGeometry UV 매핑과 정확히 일치하도록 변환한다:
 *  phi = (90 - lat) * DEG2RAD
 *  theta = (lng + 180) * DEG2RAD
 *  x = -R * sin(phi) * cos(theta)
 *  y =  R * cos(phi)
 *  z =  R * sin(phi) * sin(theta)
 */
export function latLngToCartesian(lat: number, lng: number, radius = 1): Cartesian3D {
  const phi = ((90 - lat) * Math.PI) / 180
  const theta = ((lng + 180) * Math.PI) / 180
  return {
    posX: -radius * Math.sin(phi) * Math.cos(theta),
    posY: radius * Math.cos(phi),
    posZ: radius * Math.sin(phi) * Math.sin(theta),
  }
}

/** 두 위경도 사이의 대원 각거리(라디안, 0 ~ π) */
export function greatCircleRadians(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = Math.PI / 180
  const phi1 = lat1 * toRad
  const phi2 = lat2 * toRad
  const deltaLat = (lat2 - lat1) * toRad
  const deltaLng = (lng2 - lng1) * toRad
  const hav =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLng / 2) ** 2
  return 2 * Math.asin(Math.min(1, Math.sqrt(hav)))
}

export function buildCountryCoordinateIndex(
  countries: ReadonlyArray<CountryCoordinateRef>,
  historicalCountries: ReadonlyArray<CountryCoordinateRef>,
): Map<string, readonly [number, number]> {
  const indexMap = new Map<string, readonly [number, number]>()
  for (const hist of historicalCountries) {
    if (isValidLatLng(hist.latitude, hist.longitude)) {
      indexMap.set(`h:${hist.id}`, [Number(hist.latitude), Number(hist.longitude)])
    }
  }
  for (const modern of countries) {
    if (isValidLatLng(modern.latitude, modern.longitude)) {
      indexMap.set(`c:${modern.id}`, [Number(modern.latitude), Number(modern.longitude)])
    }
  }
  return indexMap
}

function pickPrimaryParticipantCoord(
  eventItem: GlobeEventSource,
  countryCoords: ReadonlyMap<string, readonly [number, number]>,
): { coord: readonly [number, number]; label: string } | null {
  const candidates: Array<{
    key: string
    name: string
    priority: number
  }> = []

  for (const hist of eventItem.relatedHistoricalCountries ?? []) {
    candidates.push({
      key: `h:${hist.id}`,
      name: hist.name,
      priority: ROLE_PRIORITY[hist.role ?? ''] ?? 20,
    })
  }
  for (const modern of eventItem.relatedCountries ?? []) {
    candidates.push({
      key: `c:${modern.id}`,
      name: modern.name,
      priority: (ROLE_PRIORITY[modern.role ?? ''] ?? 20) + 0.5,
    })
  }

  candidates.sort((left, right) => left.priority - right.priority)

  for (const candidate of candidates) {
    const found = lookupCountryCoord(candidate.key, candidate.name, countryCoords)
    if (found) {
      return { coord: found, label: `${candidate.name} (참여국 기준)` }
    }
  }
  return null
}

/**
 * 사건 배열 → 3D 지구본 비콘 배열.
 * 동일 좌표 클러스터에는 황금각(137.5°) 나선 분산을 적용해 기둥 겹침을 방지한다.
 */
export function buildGlobeBeacons(
  events: ReadonlyArray<GlobeEventSource>,
  countryCoords: ReadonlyMap<string, readonly [number, number]>,
): GlobeBeacon[] {
  const rawResolved = new Map<
    string,
    {
      lat: number
      lng: number
      precision: CoordinatePrecision
      locationLabel: string
    }
  >()

  // 1차 패스: 자체 정밀 좌표 및 참여국 폴백
  for (const eventItem of events) {
    if (isValidLatLng(eventItem.locationLatitude, eventItem.locationLongitude)) {
      rawResolved.set(eventItem.id, {
        lat: Number(eventItem.locationLatitude),
        lng: Number(eventItem.locationLongitude),
        precision: 'exact',
        locationLabel: eventItem.location?.trim() || '지정 좌표',
      })
      continue
    }
    const participantFallback = pickPrimaryParticipantCoord(eventItem, countryCoords)
    if (participantFallback) {
      rawResolved.set(eventItem.id, {
        lat: participantFallback.coord[0],
        lng: participantFallback.coord[1],
        precision: 'country',
        locationLabel: eventItem.location?.trim() || participantFallback.label,
      })
    }
  }

  // 2차 패스: 상위 사건 좌표 폴백
  for (const eventItem of events) {
    if (rawResolved.has(eventItem.id) || !eventItem.parentEventId) continue
    const parentCoord = rawResolved.get(eventItem.parentEventId)
    if (parentCoord) {
      rawResolved.set(eventItem.id, {
        lat: parentCoord.lat,
        lng: parentCoord.lng,
        precision: 'parent',
        locationLabel: eventItem.location?.trim() || '상위 사건 지역',
      })
    }
  }

  // 클러스터별 황금각 나선 오프셋
  const clusterBuckets = new Map<string, string[]>()
  for (const eventItem of events) {
    const resolved = rawResolved.get(eventItem.id)
    if (!resolved) continue
    const bucketKey = `${resolved.lat.toFixed(1)}:${resolved.lng.toFixed(1)}`
    const list = clusterBuckets.get(bucketKey) ?? []
    list.push(eventItem.id)
    clusterBuckets.set(bucketKey, list)
  }

  const jitterOffsetById = new Map<string, readonly [number, number]>()
  const GOLDEN_ANGLE = 2.399963229728653
  for (const ids of clusterBuckets.values()) {
    if (ids.length <= 1) continue
    ids.forEach((eventId, slotIndex) => {
      if (slotIndex === 0) return
      const ringRadius = Math.min(2.4, 0.42 * Math.sqrt(slotIndex))
      const angle = slotIndex * GOLDEN_ANGLE
      jitterOffsetById.set(eventId, [
        ringRadius * Math.sin(angle),
        ringRadius * Math.cos(angle),
      ])
    })
  }

  const beacons: GlobeBeacon[] = []
  for (const eventItem of events) {
    const resolved = rawResolved.get(eventItem.id)
    if (!resolved) continue

    const jitter = jitterOffsetById.get(eventItem.id) ?? [0, 0]
    const lat = Math.max(-85, Math.min(85, resolved.lat + jitter[0]))
    let lng = resolved.lng + jitter[1] / Math.max(0.25, Math.cos((resolved.lat * Math.PI) / 180))
    if (lng > 180) lng -= 360
    if (lng < -180) lng += 360

    const domainMeta = eventDomainDef(eventItem.domain)
    const participantCount =
      (eventItem.relatedCountries?.length ?? 0) +
      (eventItem.relatedHistoricalCountries?.length ?? 0)
    const descendantCount = eventItem.descendantCount ?? 0
    const relatedCount = eventItem.relatedCount ?? 0
    const isCollection = eventItem.kind === 'COLLECTION' || descendantCount > 0

    const rawWeight =
      1 +
      Math.log2(1 + descendantCount) * 1.9 +
      Math.log2(1 + participantCount) * 0.9 +
      Math.log2(1 + relatedCount) * 0.5 +
      (isCollection ? 1.5 : 0)
    const weight = Math.min(10, Math.max(1, Number(rawWeight.toFixed(2))))
    const pillarHeight = Number((0.035 + (weight / 10) * 0.28).toFixed(3))

    const { startYear, endYear, yearLabel } = extractSignedYearSpan(
      eventItem.startDate,
      eventItem.endDate,
    )

    beacons.push({
      id: eventItem.id,
      title: eventItem.title,
      subtitle: eventItem.subtitle ?? null,
      domain: eventItem.domain,
      domainLabel: domainMeta.label,
      type: eventItem.type ?? null,
      isCollection,
      color: domainMeta.soft.textDark,
      lat,
      lng,
      rawLat: resolved.lat,
      rawLng: resolved.lng,
      precision: resolved.precision,
      locationLabel: resolved.locationLabel,
      startYear,
      endYear,
      yearLabel,
      participantCount,
      descendantCount,
      pillarHeight,
      weight,
      parentEventId: eventItem.parentEventId ?? null,
    })
  }

  return beacons
}

/**
 * 4D 시대 재생 모드에서 특정 연도에 활성화된 비콘 및 당해 점화(ignited) 여부 계산.
 */
export function filterBeaconsByYear(
  beacons: ReadonlyArray<GlobeBeacon>,
  activeYear: number,
  windowYears = 0,
): { active: GlobeBeacon[]; ignitedIds: Set<string> } {
  const active: GlobeBeacon[] = []
  const ignitedIds = new Set<string>()

  for (const beacon of beacons) {
    if (beacon.startYear == null) continue
    const endYear = beacon.endYear ?? beacon.startYear
    const inRange =
      activeYear >= beacon.startYear - windowYears &&
      activeYear <= endYear + windowYears
    if (!inRange) continue
    active.push(beacon)
    if (Math.abs(beacon.startYear - activeYear) <= Math.max(0, windowYears)) {
      ignitedIds.add(beacon.id)
    }
  }

  return { active, ignitedIds }
}

/**
 * 사건 간 3D 탄도 아크 생성:
 * 1) 무력 충돌 사건의 주도국 ↔ 대상국 교전 아크
 * 2) 같은 상위 사건 아래 하위 사건들의 시간순 전선 이동 아크
 * 3) 선택된 사건의 인과 관계(원인 ← / 결과 →) 도미노 아크
 */
export function buildGlobeArcs(params: {
  visibleBeacons: ReadonlyArray<GlobeBeacon>
  sourceEventsById: ReadonlyMap<string, GlobeEventSource>
  countryCoords: ReadonlyMap<string, readonly [number, number]>
  allBeaconsById: ReadonlyMap<string, GlobeBeacon>
  selectedEventId?: string | null
  selectedRelations?: ReadonlyArray<{
    id: string
    direction: 'incoming' | 'outgoing'
    relationLabel: string
    counterpartId: string
  }>
}): GlobeArc[] {
  const {
    visibleBeacons,
    sourceEventsById,
    countryCoords,
    allBeaconsById,
    selectedEventId,
    selectedRelations = [],
  } = params

  const arcs: GlobeArc[] = []
  const seenKeys = new Set<string>()
  const addArc = (arc: GlobeArc) => {
    const dist = greatCircleRadians(arc.fromLat, arc.fromLng, arc.toLat, arc.toLng)
    if (dist < 0.012) return
    const dedupeKey = `${arc.kind}:${arc.fromLat.toFixed(1)},${arc.fromLng.toFixed(1)}->${arc.toLat.toFixed(1)},${arc.toLng.toFixed(1)}`
    if (seenKeys.has(dedupeKey)) return
    seenKeys.add(dedupeKey)
    arcs.push(arc)
  }

  // 1) 선택된 사건의 인과 도미노 아크 (최우선 강조)
  if (selectedEventId) {
    const centerBeacon = allBeaconsById.get(selectedEventId)
    if (centerBeacon) {
      for (const rel of selectedRelations) {
        const targetBeacon = allBeaconsById.get(rel.counterpartId)
        if (!targetBeacon) continue
        const isOutgoing = rel.direction === 'outgoing'
        addArc({
          id: `causal-${rel.id}`,
          kind: isOutgoing ? 'causal-out' : 'causal-in',
          fromLat: isOutgoing ? centerBeacon.lat : targetBeacon.lat,
          fromLng: isOutgoing ? centerBeacon.lng : targetBeacon.lng,
          toLat: isOutgoing ? targetBeacon.lat : centerBeacon.lat,
          toLng: isOutgoing ? targetBeacon.lng : centerBeacon.lng,
          label: rel.relationLabel,
          color: isOutgoing ? '#f97316' : '#38bdf8',
          fromEventId: isOutgoing ? centerBeacon.id : targetBeacon.id,
          toEventId: isOutgoing ? targetBeacon.id : centerBeacon.id,
        })
      }
    }
  }

  // 2) 같은 상위 사건에 속한 하위 사건들의 시간순 전선 이동 궤적
  const childrenByParent = new Map<string, GlobeBeacon[]>()
  for (const beacon of visibleBeacons) {
    if (!beacon.parentEventId) continue
    const group = childrenByParent.get(beacon.parentEventId) ?? []
    group.push(beacon)
    childrenByParent.set(beacon.parentEventId, group)
  }
  for (const [parentId, siblings] of childrenByParent.entries()) {
    if (siblings.length < 2) continue
    const ordered = siblings
      .slice()
      .sort((left, right) => (left.startYear ?? 0) - (right.startYear ?? 0))
    const cap = Math.min(ordered.length - 1, 18)
    for (let index = 0; index < cap; index += 1) {
      const current = ordered[index]
      const next = ordered[index + 1]
      addArc({
        id: `campaign-${parentId}-${current.id}-${next.id}`,
        kind: 'campaign',
        fromLat: current.lat,
        fromLng: current.lng,
        toLat: next.lat,
        toLng: next.lng,
        label: `${current.title} → ${next.title}`,
        color: '#a78bfa',
        fromEventId: current.id,
        toEventId: next.id,
      })
    }
  }

  // 3) 무력 충돌 사건의 당사국 간 교전 투사 아크 (최대 32개 상한으로 시각 과밀 방지)
  let conflictArcCount = 0
  for (const beacon of visibleBeacons) {
    if (conflictArcCount >= 32) break
    const source = sourceEventsById.get(beacon.id)
    if (!source) continue
    if (!isArmedConflictType(source.type) && source.domain !== 'MILITARY') continue

    const allParticipants = [
      ...(source.relatedHistoricalCountries ?? []).map((item) => ({
        coord: lookupCountryCoord(`h:${item.id}`, item.name, countryCoords),
        role: item.role,
        name: item.name,
      })),
      ...(source.relatedCountries ?? []).map((item) => ({
        coord: lookupCountryCoord(`c:${item.id}`, item.name, countryCoords),
        role: item.role,
        name: item.name,
      })),
    ].filter(
      (entry): entry is { coord: readonly [number, number]; role: string | null | undefined; name: string } =>
        entry.coord !== null,
    )

    if (allParticipants.length < 2) continue
    const initiators = allParticipants.filter(
      (entry) => entry.role === 'INITIATOR' || entry.role === 'ALLY',
    )
    const targets = allParticipants.filter(
      (entry) =>
        entry.role === 'TARGET' ||
        entry.role === 'ADVERSARY' ||
        entry.role === 'VICTIM',
    )

    const origin = initiators[0] ?? allParticipants[0]
    const destination =
      targets[0] ??
      allParticipants.find((entry) => entry.name !== origin.name)
    if (!origin || !destination) continue

    addArc({
      id: `conflict-${beacon.id}`,
      kind: 'conflict',
      fromLat: origin.coord[0],
      fromLng: origin.coord[1],
      toLat: destination.coord[0],
      toLng: destination.coord[1],
      label: `${beacon.title} (${origin.name} ↔ ${destination.name})`,
      color: '#ef4444',
      fromEventId: beacon.id,
      toEventId: beacon.id,
    })
    conflictArcCount += 1
  }

  return arcs
}

/**
 * 연도 스크러버용 대표 분수령(Milestone) 추출 — 대형·중요 사건의 시작 연도를 최대 18개 선정.
 */
export function buildGlobeMilestones(
  beacons: ReadonlyArray<GlobeBeacon>,
  maxCount = 16,
): { minYear: number; maxYear: number; defaultYear: number; milestones: YearScrubberMilestone[] } {
  const dated = beacons.filter(
    (beacon): beacon is GlobeBeacon & { startYear: number } =>
      beacon.startYear != null,
  )
  if (dated.length === 0) {
    return { minYear: 1900, maxYear: 2026, defaultYear: 1914, milestones: [] }
  }

  let minYear = dated[0].startYear
  let maxYear = dated[0].endYear ?? dated[0].startYear
  const countByYear = new Map<number, number>()

  for (const beacon of dated) {
    if (beacon.startYear < minYear) minYear = beacon.startYear
    const endYear = beacon.endYear ?? beacon.startYear
    if (endYear > maxYear) maxYear = endYear
    countByYear.set(
      beacon.startYear,
      (countByYear.get(beacon.startYear) ?? 0) + beacon.weight,
    )
  }

  let busiestYear = dated[0].startYear
  let busiestScore = -1
  for (const [year, score] of countByYear.entries()) {
    if (score > busiestScore) {
      busiestScore = score
      busiestYear = year
    }
  }

  const ranked = dated
    .slice()
    .sort((left, right) => right.weight - left.weight || left.startYear - right.startYear)
  const seenYears = new Set<number>()
  const milestones: YearScrubberMilestone[] = []

  for (const beacon of ranked) {
    if (milestones.length >= maxCount) break
    if (seenYears.has(beacon.startYear)) continue
    seenYears.add(beacon.startYear)
    const shortTitle =
      beacon.title.length > 14 ? `${beacon.title.slice(0, 14)}…` : beacon.title
    milestones.push({
      id: beacon.id,
      year: beacon.startYear,
      label: `${formatGlobeYear(beacon.startYear)} ${shortTitle}`,
    })
  }

  milestones.sort((left, right) => left.year - right.year)

  return {
    minYear,
    maxYear: Math.max(minYear + 1, maxYear),
    defaultYear: busiestYear,
    milestones,
  }
}
