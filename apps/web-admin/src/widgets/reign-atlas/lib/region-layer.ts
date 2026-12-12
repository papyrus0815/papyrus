/**
 * 수장 지도 영역 레이어 — 권역 보유 기록으로 "그해 이 땅의 주인"을 칠한다.
 *
 * 색 규칙
 * - 색은 **계열**(상위 왕국)을 따른다. 분국(PARTITION 소속)은 상위 왕국과 같은 색 계열에서 명도만 다르다.
 *   그래서 "한 왕국을 형제가 나눠 다스림"(같은 계열)과 "다른 나라"(다른 계열)가 한눈에 갈린다.
 * - 계열 색은 나라에 붙는다(연도를 넘겨도 바뀌지 않음). 같은 시기에 지도에 함께 나오는 계열끼리는
 *   다른 색을 받도록 전체 기록에서 한 번 배정한다. 8색이 모자라면 회색('기타') — 색을 돌려쓰지 않는다.
 * - 지도는 모든 색 쌍이 맞닿을 수 있어 색만으로는 3가지까지만 안전하다 — 주인 이름표를 늘 붙여
 *   색은 보조 신호로만 쓴다.
 *
 * 연도 규칙: 보유 기록은 `startYear ≤ Y < endYear`(끝 없으면 열림). 분국 소속도 같은 규칙.
 */
import type {
  RegionAtlas,
  RegionHolding,
  RegionHoldingKind,
} from '@/shared/api/region-holdings'

// ── 색 ────────────────────────────────────────────────────────

/**
 * 계열 8색 × 명도 4단계(밝음 → 어두움). `base`는 계열 대표색의 자리.
 * 범주 8색(검증된 기본 팔레트)의 순서를 그대로 쓰고, 단계는 validate_palette --ordinal로
 * 라이트(#ffffff)·다크(#191919) 모두 통과한 값이다. 라이트의 청록·노랑·분홍은 더 밝히면
 * 배경과 구분이 안 돼(2:1 미만) 어두운 쪽으로만 단계를 둔다.
 */
interface FamilyRamp {
  steps: [string, string, string, string]
  base: number
}

const LIGHT_RAMPS: FamilyRamp[] = [
  { steps: ['#66a4e9', '#257de0', '#1b5ba4', '#134174'], base: 1 },
  { steps: ['#f79c6e', '#f47230', '#b25323', '#7f3b19'], base: 1 },
  { steps: ['#00b894', '#009376', '#00725c', '#005544'], base: 0 },
  { steps: ['#f2a600', '#c28500', '#966700', '#6f4c00'], base: 0 },
  { steps: ['#ee7fac', '#be668a', '#944f6b', '#6d3a4f'], base: 0 },
  { steps: ['#4dad5d', '#008a17', '#006511', '#00480c'], base: 1 },
  { steps: ['#9782eb', '#6a4ce2', '#4d37a5', '#372876'], base: 1 },
  { steps: ['#f27e7e', '#ec4647', '#ac3334', '#7b2425'], base: 1 },
]

const DARK_RAMPS: FamilyRamp[] = [
  { steps: ['#89bcf5', '#338ced', '#286db9', '#1f548e'], base: 1 },
  { steps: ['#f1a680', '#e76624', '#b4501c', '#8b3d16'], base: 1 },
  { steps: ['#6bcdba', '#00a888', '#00836a', '#006552'], base: 1 },
  { steps: ['#e5bd6e', '#d28e05', '#a46f04', '#7e5503'], base: 1 },
  { steps: ['#ee98bc', '#e24d8b', '#b03c6c', '#882e53'], base: 1 },
  { steps: ['#71cf7f', '#0aac23', '#08861b', '#066715'], base: 1 },
  { steps: ['#c3b9f6', '#9887ef', '#7769ba', '#5b518f'], base: 1 },
  { steps: ['#f3a4a5', '#eb6263', '#b74c4d', '#8d3b3b'], base: 1 },
]

export const FAMILY_SLOT_COUNT = LIGHT_RAMPS.length
const STEP_COUNT = 4
/** 8색이 모자랄 때 — 이름표가 정체를 말한다 */
const OTHER_LIGHT = '#8a8a8a'
const OTHER_DARK = '#6e6e6e'

/** 계열 자리·명도 단계 → 칠할 색 */
export function regionFillColor(
  slot: number | null,
  step: number,
  isDark: boolean,
): string {
  if (slot == null) return isDark ? OTHER_DARK : OTHER_LIGHT
  const ramp = (isDark ? DARK_RAMPS : LIGHT_RAMPS)[slot]
  return ramp.steps[step] ?? ramp.steps[ramp.base]
}

/** 분국 단계 배정 순서 — 대표색을 먼저, 그다음 대표색에서 먼 단계부터 */
function stepPreference(slot: number | null, isDark: boolean): number[] {
  const base =
    slot == null ? 1 : (isDark ? DARK_RAMPS : LIGHT_RAMPS)[slot].base
  const others = Array.from({ length: STEP_COUNT }, (_, step) => step)
    .filter((step) => step !== base)
    .sort((left, right) => Math.abs(right - base) - Math.abs(left - base))
  return [base, ...others]
}

// ── 기간 ──────────────────────────────────────────────────────

interface Span {
  start: number
  /** null = 열림 */
  end: number | null
}

const NEG_INF = Number.NEGATIVE_INFINITY
const POS_INF = Number.POSITIVE_INFINITY

/** `start ≤ year < end` — start null은 처음부터 */
export function isActiveIn(
  year: number,
  start: number | null,
  end: number | null,
): boolean {
  return (start ?? NEG_INF) <= year && year < (end ?? POS_INF)
}

function spansOverlap(left: Span, right: Span): boolean {
  return left.start < (right.end ?? POS_INF) && right.start < (left.end ?? POS_INF)
}

/** 겹치거나 맞닿은 기간을 합친다 */
export function mergeSpans(spans: Span[]): Span[] {
  const sorted = [...spans].sort((left, right) => left.start - right.start)
  const merged: Span[] = []
  for (const span of sorted) {
    const last = merged[merged.length - 1]
    if (last && span.start <= (last.end ?? POS_INF)) {
      if (last.end != null && (span.end == null || span.end > last.end))
        last.end = span.end
      continue
    }
    merged.push({ ...span })
  }
  return merged
}

// ── 계열(상위 왕국) ───────────────────────────────────────────

/** 그해 이 나라를 분국으로 둔 상위 왕국 — 없으면 null */
export function partitionParentAt(
  atlas: Pick<RegionAtlas, 'partitions'>,
  countryId: string,
  year: number,
): { id: string; name: string } | null {
  const membership = atlas.partitions.find(
    (row) =>
      row.memberId === countryId && isActiveIn(year, row.startYear, row.endYear),
  )
  return membership ? { id: membership.parentId, name: membership.parentName } : null
}

/**
 * 보유 기록 한 줄을 분국 소속 경계에서 자른 조각들 — 조각마다 그 시기의 상위 왕국.
 * 예: 이탈리아 왕국 781~888 → 781~843(프랑크) · 843~855(중프랑크) · 855~888(자립)
 */
export function partitionPieces(
  atlas: Pick<RegionAtlas, 'partitions'>,
  holding: Pick<RegionHolding, 'historicalCountryId' | 'startYear' | 'endYear'>,
): Array<Span & { parent: { id: string; name: string } | null }> {
  const inside = (value: number | null): value is number =>
    value != null &&
    value > holding.startYear &&
    (holding.endYear == null || value < holding.endYear)
  const cuts = new Set<number>()
  for (const row of atlas.partitions) {
    if (row.memberId !== holding.historicalCountryId) continue
    if (inside(row.startYear)) cuts.add(row.startYear)
    if (inside(row.endYear)) cuts.add(row.endYear)
  }
  const starts = [holding.startYear, ...[...cuts].sort((left, right) => left - right)]
  return starts.map((start, index) => ({
    start,
    end: index + 1 < starts.length ? starts[index + 1] : holding.endYear,
    parent: partitionParentAt(atlas, holding.historicalCountryId, start),
  }))
}

/** 겹치는 햇수 — 열린 끝은 시작에서 100년으로 어림 */
function overlapYears(left: Span[], right: Span[]): number {
  let total = 0
  for (const own of left) {
    for (const other of right) {
      const start = Math.max(own.start, other.start)
      const end = Math.min(own.end ?? own.start + 100, other.end ?? other.start + 100)
      if (end > start) total += end - start
    }
  }
  return total
}

/** 직할·점령·분쟁 줄이 그 권역의 '주인'이고, 종주는 위에서 거느리는 쪽 */
const PRIMARY_ORDER: RegionHoldingKind[] = ['DIRECT', 'OCCUPIED', 'CONTESTED']

export interface ColorPlan {
  /** 계열(상위 왕국) id → 색 자리 (null = 기타) */
  familySlot: Map<string, number | null>
  /** `${계열 id}:${나라 id}` → 명도 단계 */
  memberStep: Map<string, number>
}

/**
 * 색 배정 — 전체 기록에서 한 번. 같은 시기에 나오는 계열끼리, 같은 계열 안의 분국끼리 겹치지 않게
 * 시작이 이른 순서로 빈 자리를 준다(구간 색칠). 연도를 넘겨도 색이 바뀌지 않는다.
 */
export function planColors(atlas: RegionAtlas, isDark: boolean): ColorPlan {
  // 줄마다 계열을 정한다 — 분국 소속이 바뀌는 해에서 잘라 조각마다
  const familySpans = new Map<string, Span[]>()
  const memberSpans = new Map<string, Span[]>()
  for (const holding of atlas.holdings) {
    if (holding.kind === 'SUZERAIN') continue
    for (const piece of partitionPieces(atlas, holding)) {
      const familyId = piece.parent?.id ?? holding.historicalCountryId
      const span = { start: piece.start, end: piece.end }
      familySpans.set(familyId, [...(familySpans.get(familyId) ?? []), span])
      const memberKey = `${familyId}:${holding.historicalCountryId}`
      memberSpans.set(memberKey, [...(memberSpans.get(memberKey) ?? []), span])
    }
  }

  const familySlot = new Map<string, number | null>()
  const placedFamilies: Array<{ spans: Span[]; slot: number }> = []
  const families = [...familySpans.entries()]
    .map(([id, spans]) => ({ id, spans: mergeSpans(spans) }))
    .sort(
      (left, right) =>
        left.spans[0].start - right.spans[0].start ||
        left.id.localeCompare(right.id),
    )
  for (const family of families) {
    const taken = new Set(
      placedFamilies
        .filter((placed) =>
          placed.spans.some((span) =>
            family.spans.some((own) => spansOverlap(own, span)),
          ),
        )
        .map((placed) => placed.slot),
    )
    const free = Array.from({ length: FAMILY_SLOT_COUNT }, (_, index) => index).find(
      (slot) => !taken.has(slot),
    )
    familySlot.set(family.id, free ?? null)
    if (free != null) placedFamilies.push({ spans: family.spans, slot: free })
  }

  const memberStep = new Map<string, number>()
  const placedMembers = new Map<string, Array<{ spans: Span[]; step: number }>>()
  const members = [...memberSpans.entries()]
    .map(([key, spans]) => ({
      key,
      familyId: key.split(':')[0],
      countryId: key.split(':')[1],
      spans: mergeSpans(spans),
    }))
    // 상위 왕국 자신이 먼저 대표색을 갖는다
    .sort(
      (left, right) =>
        Number(right.familyId === right.countryId) -
          Number(left.familyId === left.countryId) ||
        left.spans[0].start - right.spans[0].start ||
        left.countryId.localeCompare(right.countryId),
    )
  for (const member of members) {
    const placed = placedMembers.get(member.familyId) ?? []
    const taken = new Set(
      placed
        .filter((other) =>
          other.spans.some((span) =>
            member.spans.some((own) => spansOverlap(own, span)),
          ),
        )
        .map((other) => other.step),
    )
    const preference = stepPreference(
      familySlot.get(member.familyId) ?? null,
      isDark,
    )
    // 단계가 모자라면(분국 넷 이상이 함께) 함께 있던 햇수가 가장 적은 단계를 나눠 쓴다
    const leastShared = () =>
      [...preference].sort(
        (left, right) =>
          overlapYears(
            member.spans,
            placed.filter((other) => other.step === left).flatMap((other) => other.spans),
          ) -
          overlapYears(
            member.spans,
            placed.filter((other) => other.step === right).flatMap((other) => other.spans),
          ),
      )[0]
    const step = preference.find((candidate) => !taken.has(candidate)) ?? leastShared()
    memberStep.set(member.key, step)
    placedMembers.set(member.familyId, [...placed, { spans: member.spans, step }])
  }
  return { familySlot, memberStep }
}

// ── 그해의 영역 ──────────────────────────────────────────────

export interface RegionFeature {
  regionId: string
  regionName: string
  polygons: Array<Array<[number, number]>>
  boundaryNote: string | null
  holding: RegionHolding
  /** 계열(상위 왕국) — 분국이 아니면 주인 자신 */
  familyId: string
  familyName: string
  isPartition: boolean
  /** 그 위에서 거느리는 나라 (종주 기록) */
  suzerain: { id: string; name: string } | null
  fill: string
  slot: number | null
}

export function buildRegionFeatures(
  atlas: RegionAtlas,
  year: number,
  plan: ColorPlan,
  isDark: boolean,
): RegionFeature[] {
  const byRegion = new Map<string, RegionHolding[]>()
  for (const holding of atlas.holdings) {
    if (!isActiveIn(year, holding.startYear, holding.endYear)) continue
    byRegion.set(holding.placeId, [...(byRegion.get(holding.placeId) ?? []), holding])
  }
  const features: RegionFeature[] = []
  for (const region of atlas.regions) {
    if (!region.boundary) continue
    const active = byRegion.get(region.id) ?? []
    const primary = PRIMARY_ORDER.map((kind) =>
      active.find((holding) => holding.kind === kind),
    ).find(Boolean)
    const suzerainHolding = active.find((holding) => holding.kind === 'SUZERAIN')
    // 종주 기록만 있으면 그 나라를 주인처럼 칠한다(영향권)
    const holding = primary ?? suzerainHolding
    if (!holding) continue
    const parent = partitionParentAt(atlas, holding.historicalCountryId, year)
    const familyId = parent?.id ?? holding.historicalCountryId
    const slot = plan.familySlot.get(familyId) ?? null
    const step =
      plan.memberStep.get(`${familyId}:${holding.historicalCountryId}`) ??
      stepPreference(slot, isDark)[0]
    features.push({
      regionId: region.id,
      regionName: region.name,
      polygons: region.boundary.coordinates,
      boundaryNote: region.boundaryNote,
      holding,
      familyId,
      familyName: parent?.name ?? holding.historicalCountryName,
      isPartition: !!parent,
      suzerain:
        primary && suzerainHolding
          ? {
              id: suzerainHolding.historicalCountryId,
              name: suzerainHolding.historicalCountryName,
            }
          : null,
      fill: regionFillColor(slot, step, isDark),
      slot,
    })
  }
  return features
}

// ── 이름표 ───────────────────────────────────────────────────

/** 다각형 넓이(평면 근사, 부호 없음)와 무게중심 */
function polygonCentroid(points: Array<[number, number]>): {
  area: number
  lat: number
  lng: number
} {
  let doubleArea = 0
  let latSum = 0
  let lngSum = 0
  for (let index = 0; index < points.length; index += 1) {
    const [lat1, lng1] = points[index]
    const [lat2, lng2] = points[(index + 1) % points.length]
    const cross = lng1 * lat2 - lng2 * lat1
    doubleArea += cross
    lngSum += (lng1 + lng2) * cross
    latSum += (lat1 + lat2) * cross
  }
  if (Math.abs(doubleArea) < 1e-9) {
    const lat = points.reduce((sum, point) => sum + point[0], 0) / points.length
    const lng = points.reduce((sum, point) => sum + point[1], 0) / points.length
    return { area: 0, lat, lng }
  }
  return {
    area: Math.abs(doubleArea / 2),
    lat: latSum / (3 * doubleArea),
    lng: lngSum / (3 * doubleArea),
  }
}

export interface HolderLabel {
  holderId: string
  holderName: string
  /** 분국이면 상위 왕국 이름 */
  familyName: string | null
  lat: number
  lng: number
  regionCount: number
}

/**
 * 주인마다 이름표 하나 — 그 주인이 가진 다각형 중 가장 넓은 것의 무게중심에 둔다.
 */
export function buildHolderLabels(features: RegionFeature[]): HolderLabel[] {
  const best = new Map<
    string,
    { feature: RegionFeature; area: number; lat: number; lng: number }
  >()
  const regionCount = new Map<string, number>()
  for (const feature of features) {
    const holderId = feature.holding.historicalCountryId
    regionCount.set(holderId, (regionCount.get(holderId) ?? 0) + 1)
    for (const polygon of feature.polygons) {
      const centroid = polygonCentroid(polygon)
      const current = best.get(holderId)
      if (!current || centroid.area > current.area) {
        best.set(holderId, { feature, ...centroid })
      }
    }
  }
  return [...best.entries()].map(([holderId, entry]) => ({
    holderId,
    holderName: entry.feature.holding.historicalCountryName,
    familyName: entry.feature.isPartition ? entry.feature.familyName : null,
    lat: entry.lat,
    lng: entry.lng,
    regionCount: regionCount.get(holderId) ?? 0,
  }))
}

// ── 연표 ─────────────────────────────────────────────────────

export interface PartitionLane {
  holderId: string
  holderName: string
  fill: string
  spans: Span[]
  /** 보유 메모 앞머리("테우데리크 1세 — …")로 나눈 막대 이름표 — 군주 재위 기록이 없는 분국용 */
  noteLabels: Array<{ start: number; end: number | null; label: string }>
}

/** 보유 메모의 " — " 앞부분 — 그 시기를 다스린 이를 적는 관례 */
export function holdingLabel(note: string | null): string | null {
  if (!note) return null
  const head = note.split(' — ')[0]?.trim()
  return head && head !== note.trim() ? head : null
}

/**
 * 한 줄의 보유 기간들을 이름표 구간으로 — 겹치는 곳은 가장 늦게 시작한 기록의 이름을 쓰고,
 * 이웃한 같은 이름은 잇는다.
 */
export function labelSegments(
  entries: Array<{ start: number; end: number | null; label: string | null }>,
): Array<{ start: number; end: number | null; label: string }> {
  const labelled = entries.filter(
    (entry): entry is { start: number; end: number | null; label: string } => entry.label != null,
  )
  if (labelled.length === 0) return []
  const OPEN = Number.POSITIVE_INFINITY
  const cuts = [
    ...new Set(labelled.flatMap((entry) => [entry.start, entry.end ?? OPEN])),
  ].sort((left, right) => left - right)
  const result: Array<{ start: number; end: number | null; label: string }> = []
  for (let index = 0; index < cuts.length - 1; index += 1) {
    const from = cuts[index]
    const to = cuts[index + 1]
    const active = labelled
      .filter((entry) => entry.start <= from && (entry.end ?? OPEN) >= to)
      .sort((left, right) => right.start - left.start)[0]
    if (!active) continue
    const last = result[result.length - 1]
    const end = to === OPEN ? null : to
    if (last && last.label === active.label && last.end === from) last.end = end
    else result.push({ start: from, end, label: active.label })
  }
  return result
}

export interface PartitionTimeline {
  familyId: string
  familyName: string
  /** 상위 왕국 자신이 맨 위, 분국은 처음 나온 순 */
  lanes: PartitionLane[]
  /** 주인이 바뀐 해 — 근거 사건 이름과 함께 */
  changes: Array<{ year: number; label: string; eventId: string | null }>
  minYear: number
  maxYear: number
}

/**
 * 한 계열(상위 왕국)의 분국 연표 — 상위 왕국과 그 분국들이 권역을 가진 기간을 줄마다.
 * 분국 소속이 한 번도 없던 계열이면 null(연표가 필요 없다).
 */
export function buildPartitionTimeline(
  atlas: RegionAtlas,
  familyId: string,
  plan: ColorPlan,
  isDark: boolean,
): PartitionTimeline | null {
  const memberIds = new Set(
    atlas.partitions
      .filter((row) => row.parentId === familyId)
      .map((row) => row.memberId),
  )
  if (memberIds.size === 0) return null
  const familyName =
    atlas.partitions.find((row) => row.parentId === familyId)?.parentName ?? ''
  const slot = plan.familySlot.get(familyId) ?? null

  const laneMap = new Map<string, Omit<PartitionLane, 'noteLabels'>>()
  const laneLabels = new Map<string, Array<{ start: number; end: number | null; label: string | null }>>()
  const changeMap = new Map<number, { label: string; eventId: string | null }>()
  for (const holding of atlas.holdings) {
    if (holding.kind === 'SUZERAIN') continue
    const holderId = holding.historicalCountryId
    if (holderId !== familyId && !memberIds.has(holderId)) continue
    // 분국 줄은 이 왕국의 분국이었던 조각만 (자립한 뒤의 기간은 뺀다)
    const pieces =
      holderId === familyId
        ? [{ start: holding.startYear, end: holding.endYear }]
        : partitionPieces(atlas, holding).filter((piece) => piece.parent?.id === familyId)
    if (pieces.length === 0) continue
    const lane = laneMap.get(holderId) ?? {
      holderId,
      holderName: holding.historicalCountryName,
      fill: regionFillColor(
        slot,
        plan.memberStep.get(`${familyId}:${holderId}`) ??
          stepPreference(slot, isDark)[0],
        isDark,
      ),
      spans: [],
    }
    const labels = laneLabels.get(holderId) ?? []
    for (const piece of pieces) {
      lane.spans.push({ start: piece.start, end: piece.end })
      labels.push({ start: piece.start, end: piece.end, label: holdingLabel(holding.note) })
    }
    laneMap.set(holderId, lane)
    laneLabels.set(holderId, labels)
    // 표지는 그 기록이 이 왕국 안에서 시작한 해에만
    if (pieces[0].start !== holding.startYear) continue
    const existing = changeMap.get(holding.startYear)
    if (!existing || (!existing.eventId && holding.eventId)) {
      changeMap.set(holding.startYear, {
        label: holding.eventTitle ?? holding.note ?? `${holding.historicalCountryName} 시작`,
        eventId: holding.eventId,
      })
    }
  }
  const lanes: PartitionLane[] = [...laneMap.values()].map((lane) => ({
    ...lane,
    spans: mergeSpans(lane.spans),
    noteLabels: labelSegments(laneLabels.get(lane.holderId) ?? []),
  }))
  if (lanes.length === 0) return null
  lanes.sort(
    (left, right) =>
      Number(right.holderId === familyId) - Number(left.holderId === familyId) ||
      left.spans[0].start - right.spans[0].start ||
      left.holderName.localeCompare(right.holderName, 'ko'),
  )
  const starts = lanes.flatMap((lane) => lane.spans.map((span) => span.start))
  const ends = lanes.flatMap((lane) =>
    lane.spans.map((span) => span.end ?? span.start + 1),
  )
  return {
    familyId,
    familyName,
    lanes,
    changes: [...changeMap.entries()]
      .map(([year, change]) => ({ year, ...change }))
      .sort((left, right) => left.year - right.year),
    minYear: Math.min(...starts),
    maxYear: Math.max(...ends),
  }
}

/** 분국 연표를 가진 계열들 — 연표 계열 고르기에 쓴다 */
export function familiesWithPartitions(atlas: RegionAtlas): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>()
  for (const row of atlas.partitions) seen.set(row.parentId, row.parentName)
  return [...seen.entries()].map(([id, name]) => ({ id, name }))
}
