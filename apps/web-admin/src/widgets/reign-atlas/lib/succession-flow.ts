/**
 * 계승 흐름 — 한 왕국 계열이 어떻게 나뉘어 상속되고, 어떻게 다시 합쳐졌는지를 권역 주인 변화로 계산한다.
 *
 * 계열(lineage)
 * - 뿌리 왕국 + 그 분국(분국 소속 기록) + 사라진 계열 나라의 땅을 그해 새로 받은 나라(상속 후계).
 *   예: 843년 프랑크 왕국이 사라지며 동·서·중프랑크가 생김 → 셋 다 계열. 879년 서프랑크가 그대로 있는데
 *   하부 부르군트가 떨어져 나감 → 계열이 아니라 '이탈'.
 *
 * 띠 두께 = 그해 그 나라가 주인으로 가진 권역 넓이(경계 다각형 개략 면적). 종주(SUZERAIN)만 있는 땅은 뺀다.
 *
 * 연도 규칙은 영역 레이어와 같다: 기록은 `startYear ≤ Y < endYear`.
 */
import type { RegionAtlas, RegionHolding } from '@/shared/api/region-holdings'

import {
  type ColorPlan,
  holdingLabel,
  labelSegments,
  memberFill,
  partitionPieces,
} from './region-layer'

// ── 넓이 ─────────────────────────────────────────────────────

const KM_PER_DEGREE = 111.32

/** [위도, 경도] 다각형 넓이(km²) — 그 다각형 평균 위도에서 등장방형 근사 */
export function polygonAreaKm2(points: Array<[number, number]>): number {
  if (points.length < 3) return 0
  const meanLat = points.reduce((sum, point) => sum + point[0], 0) / points.length
  const lngScale = Math.cos((meanLat * Math.PI) / 180)
  let doubled = 0
  for (let index = 0; index < points.length; index += 1) {
    const [lat1, lng1] = points[index]
    const [lat2, lng2] = points[(index + 1) % points.length]
    doubled += lng1 * lngScale * lat2 - lng2 * lngScale * lat1
  }
  return Math.abs(doubled / 2) * KM_PER_DEGREE * KM_PER_DEGREE
}

// ── 모양 ─────────────────────────────────────────────────────

export type FlowEventKind =
  | 'split'
  | 'unify'
  | 'union'
  | 'dissolve'
  | 'merge'
  | 'redistribute'
  | 'transfer'
  | 'conquest'
  | 'breakaway'

export const FLOW_EVENT_LABEL: Record<FlowEventKind, string> = {
  split: '분할',
  unify: '통일',
  union: '한 군주 아래 재통일',
  dissolve: '해체',
  merge: '병합',
  redistribute: '분배',
  transfer: '이양',
  conquest: '편입',
  breakaway: '이탈',
}

/** 표지에 이름을 붙이는 큰 갈림길 — 나머지는 작은 점 */
const MAJOR_KINDS: FlowEventKind[] = ['split', 'unify', 'union', 'dissolve']
const KIND_ORDER: FlowEventKind[] = [
  'unify',
  'union',
  'dissolve',
  'split',
  'merge',
  'redistribute',
  'transfer',
  'conquest',
  'breakaway',
]

export interface FlowLane {
  id: string
  name: string
  fill: string
  /** 줄 번호 — 시기가 겹치지 않는 나라는 한 줄을 나눠 쓴다 */
  row: number
  /** 연도별 넓이·권역 수 (index = year - minYear) */
  areas: number[]
  counts: number[]
  /** 땅을 가진 연속 기간 (end는 그해 앞까지) */
  segments: Array<{ start: number; end: number }>
  /** 보유 메모 앞머리로 나눈 다스린 이 */
  rulerLabels: Array<{ start: number; end: number; label: string }>
  maxArea: number
}

export interface FlowTransfer {
  year: number
  fromId: string | null
  fromName: string | null
  toId: string | null
  toName: string | null
  /** 이쪽 계열 나라인가 */
  fromInside: boolean
  toInside: boolean
  area: number
  regionNames: string[]
}

export interface FlowEvent {
  year: number
  kinds: FlowEventKind[]
  title: string
  /** 한 줄씩 — "프랑크 왕국 → 아우스트라시아 분국·파리 분국" */
  details: string[]
  eventId: string | null
  eventTitle: string | null
  major: boolean
  /** 그해 지도에 이름을 써 줄 나라 — 분할로 생긴 나라, 통일한 나라, 한 군주 아래 묶인 나라 */
  focusIds: string[]
  /** 그해 시작한 한 군주 아래 묶음 */
  union: FlowUnion | null
}

export interface FlowKeyYear {
  year: number
  title: string
  detail: string
  focusIds: string[]
  union: FlowUnion | null
}

export interface FlowUnion {
  start: number
  end: number
  label: string
  laneIds: string[]
}

export interface SuccessionFlow {
  rootId: string
  rootName: string
  minYear: number
  /** 그림 끝(그해 앞까지) */
  maxYear: number
  lanes: FlowLane[]
  rowCount: number
  transfers: FlowTransfer[]
  events: FlowEvent[]
  unions: FlowUnion[]
  /** 핵심 연도 지도 카드 — 시작·큰 갈림길·끝 */
  keyYears: FlowKeyYear[]
  lineageIds: Set<string>
  /** 연도별 계열 전체 넓이 (index = year - minYear) */
  totalAreas: number[]
  maxArea: number
}

// ── 그해의 주인 ───────────────────────────────────────────────

const PRIMARY_ORDER: Array<RegionHolding['kind']> = ['DIRECT', 'OCCUPIED', 'CONTESTED']

interface OwnerGrid {
  startYear: number
  endYear: number
  regionIds: string[]
  regionNames: Map<string, string>
  regionAreas: Map<string, number>
  /** regionId → 연도별 주인 기록(없으면 null) */
  owners: Map<string, Array<RegionHolding | null>>
}

function buildOwnerGrid(atlas: RegionAtlas): OwnerGrid | null {
  const primaries = atlas.holdings.filter((holding) => holding.kind !== 'SUZERAIN')
  if (primaries.length === 0) return null
  const finiteEnds = primaries.flatMap((holding) => (holding.endYear == null ? [] : [holding.endYear]))
  const startYear = Math.min(...primaries.map((holding) => holding.startYear))
  // 끝 없는 기록은 다른 기록의 가장 늦은 끝까지 그린다
  const endYear = Math.max(
    ...finiteEnds,
    ...primaries.map((holding) => holding.startYear + 1),
  )
  const regionAreas = new Map<string, number>()
  const regionNames = new Map<string, string>()
  for (const region of atlas.regions) {
    regionNames.set(region.id, region.name)
    regionAreas.set(
      region.id,
      (region.boundary?.coordinates ?? []).reduce(
        (sum, polygon) => sum + polygonAreaKm2(polygon as Array<[number, number]>),
        0,
      ),
    )
  }
  const byRegion = new Map<string, RegionHolding[]>()
  for (const holding of primaries) {
    byRegion.set(holding.placeId, [...(byRegion.get(holding.placeId) ?? []), holding])
  }
  const owners = new Map<string, Array<RegionHolding | null>>()
  for (const [regionId, holdings] of byRegion) {
    const row: Array<RegionHolding | null> = []
    for (let year = startYear; year < endYear; year += 1) {
      const active = holdings.filter(
        (holding) => holding.startYear <= year && year < (holding.endYear ?? endYear),
      )
      row.push(
        PRIMARY_ORDER.map((kind) => active.find((holding) => holding.kind === kind)).find(
          (holding): holding is RegionHolding => !!holding,
        ) ?? null,
      )
    }
    owners.set(regionId, row)
    if (!regionNames.has(regionId)) regionNames.set(regionId, holdings[0].placeName)
  }
  return {
    startYear,
    endYear,
    regionIds: [...owners.keys()],
    regionNames,
    regionAreas,
    owners,
  }
}

/** 나라별 연도별 넓이 */
function areaTable(grid: OwnerGrid): Map<string, number[]> {
  const length = grid.endYear - grid.startYear
  const table = new Map<string, number[]>()
  for (const regionId of grid.regionIds) {
    const area = grid.regionAreas.get(regionId) ?? 0
    grid.owners.get(regionId)!.forEach((holding, index) => {
      if (!holding) return
      const row = table.get(holding.historicalCountryId) ?? new Array<number>(length).fill(0)
      row[index] += area
      table.set(holding.historicalCountryId, row)
    })
  }
  return table
}

// ── 계열 ─────────────────────────────────────────────────────

function lineageOf(
  atlas: RegionAtlas,
  grid: OwnerGrid,
  areas: Map<string, number[]>,
  rootId: string,
): Set<string> {
  const lineage = new Set([rootId])
  const areaAt = (countryId: string, index: number) => areas.get(countryId)?.[index] ?? 0
  const neverAgain = (countryId: string, index: number) =>
    !(areas.get(countryId) ?? []).slice(index).some((area) => area > 0)
  let grew = true
  while (grew) {
    grew = false
    for (const row of atlas.partitions) {
      if (lineage.has(row.parentId) && !lineage.has(row.memberId)) {
        lineage.add(row.memberId)
        grew = true
      }
    }
    // 사라진(그 뒤로 다시 땅을 갖지 않는) 계열 나라의 땅을 그해 처음 받은 나라 = 상속 후계.
    // 분국에 다 나눠 주고 잠시 직할지가 없던 해(602~613 프랑크)는 사라진 것이 아니다.
    for (const regionId of grid.regionIds) {
      const row = grid.owners.get(regionId)!
      for (let index = 1; index < row.length; index += 1) {
        const from = row[index - 1]?.historicalCountryId
        const to = row[index]?.historicalCountryId
        if (!from || !to || from === to || !lineage.has(from) || lineage.has(to)) continue
        if (areaAt(to, index - 1) === 0 && neverAgain(from, index)) {
          lineage.add(to)
          grew = true
        }
      }
    }
  }
  return lineage
}

/** 흐름을 그릴 뿌리 왕국들 — 분국을 둔 왕국 중 다른 왕국의 계열에 들지 않는 것 */
export function successionRoots(atlas: RegionAtlas): Array<{ id: string; name: string }> {
  const grid = buildOwnerGrid(atlas)
  if (!grid) return []
  const areas = areaTable(grid)
  const parents = new Map<string, string>()
  for (const row of atlas.partitions) parents.set(row.parentId, row.parentName)
  const lineages = [...parents.keys()].map((id) => ({ id, lineage: lineageOf(atlas, grid, areas, id) }))
  return lineages
    .filter(
      (candidate) =>
        !lineages.some((other) => other.id !== candidate.id && other.lineage.has(candidate.id)),
    )
    .map((candidate) => ({ id: candidate.id, name: parents.get(candidate.id) ?? '' }))
}

/** 나라 id → 그 나라가 들어 있는 흐름의 뿌리 id */
export function successionRootIndex(atlas: RegionAtlas): Map<string, string> {
  const index = new Map<string, string>()
  const grid = buildOwnerGrid(atlas)
  if (!grid) return index
  const areas = areaTable(grid)
  for (const root of successionRoots(atlas)) {
    for (const countryId of lineageOf(atlas, grid, areas, root.id)) {
      if (!index.has(countryId)) index.set(countryId, root.id)
    }
  }
  return index
}

// ── 흐름 ─────────────────────────────────────────────────────

/** 한 줄을 나눠 쓸 때 앞 나라 끝과 뒤 나라 시작 사이 최소 햇수 */
const ROW_GAP_YEARS = 12
/** 폭 1000px 안팎에서 11px 글자 하나 ≈ 4.5년 */
const DEFAULT_LABEL_YEARS_PER_CHAR = 4.5

export function buildSuccessionFlow(
  atlas: RegionAtlas,
  rootId: string,
  plan: ColorPlan,
  isDark: boolean,
): SuccessionFlow | null {
  const grid = buildOwnerGrid(atlas)
  if (!grid) return null
  const areas = areaTable(grid)
  const lineage = lineageOf(atlas, grid, areas, rootId)
  const rootName =
    atlas.partitions.find((row) => row.parentId === rootId)?.parentName ??
    atlas.holdings.find((holding) => holding.historicalCountryId === rootId)?.historicalCountryName ??
    ''

  // 그림 범위 = 계열이 땅을 가진 첫해 ~ 마지막 해
  const length = grid.endYear - grid.startYear
  let firstIndex = length
  let lastIndex = -1
  for (const countryId of lineage) {
    const row = areas.get(countryId)
    if (!row) continue
    row.forEach((area, index) => {
      if (area <= 0) return
      firstIndex = Math.min(firstIndex, index)
      lastIndex = Math.max(lastIndex, index)
    })
  }
  if (lastIndex < 0) return null
  const minYear = grid.startYear + firstIndex
  const maxYear = grid.startYear + lastIndex + 1
  const span = maxYear - minYear
  const slice = (row: number[]) => row.slice(firstIndex, lastIndex + 1)
  const yearIndex = (year: number) => year - minYear

  const names = new Map<string, string>()
  for (const holding of atlas.holdings) names.set(holding.historicalCountryId, holding.historicalCountryName)

  const counts = new Map<string, number[]>()
  for (const regionId of grid.regionIds) {
    grid.owners.get(regionId)!.forEach((holding, index) => {
      if (!holding || index < firstIndex || index > lastIndex) return
      const row = counts.get(holding.historicalCountryId) ?? new Array<number>(span).fill(0)
      row[index - firstIndex] += 1
      counts.set(holding.historicalCountryId, row)
    })
  }

  // 줄 색 — 그 나라가 가장 오래 속했던 계열 색(지도와 같은 규칙)
  const laneFill = (countryId: string) => {
    const familyYears = new Map<string, number>()
    for (const holding of atlas.holdings) {
      if (holding.historicalCountryId !== countryId || holding.kind === 'SUZERAIN') continue
      for (const piece of partitionPieces(atlas, holding)) {
        const familyId = piece.parent?.id ?? countryId
        const years = (piece.end ?? maxYear) - piece.start
        familyYears.set(familyId, (familyYears.get(familyId) ?? 0) + years)
      }
    }
    const familyId =
      [...familyYears.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? countryId
    return memberFill(plan, familyId, countryId, isDark)
  }

  const lanes: FlowLane[] = []
  for (const countryId of lineage) {
    const fullRow = areas.get(countryId)
    if (!fullRow) continue
    const laneAreas = slice(fullRow)
    if (!laneAreas.some((area) => area > 0)) continue
    const segments: FlowLane['segments'] = []
    laneAreas.forEach((area, index) => {
      if (area <= 0) return
      const last = segments[segments.length - 1]
      if (last && last.end === minYear + index) last.end += 1
      else segments.push({ start: minYear + index, end: minYear + index + 1 })
    })
    const labelEntries = atlas.holdings
      .filter((holding) => holding.historicalCountryId === countryId && holding.kind !== 'SUZERAIN')
      .map((holding) => ({
        start: Math.max(holding.startYear, minYear),
        end: Math.min(holding.endYear ?? maxYear, maxYear),
        label: holdingLabel(holding.note),
      }))
      .filter((entry) => entry.end > entry.start)
    lanes.push({
      id: countryId,
      name: names.get(countryId) ?? '',
      fill: laneFill(countryId),
      row: 0,
      areas: laneAreas,
      counts: counts.get(countryId) ?? new Array<number>(span).fill(0),
      segments,
      rulerLabels: labelSegments(labelEntries).map((entry) => ({
        start: entry.start,
        end: entry.end ?? maxYear,
        label: entry.label,
      })),
      maxArea: Math.max(...laneAreas),
    })
  }
  const laneById = new Map(lanes.map((lane) => [lane.id, lane]))
  const areaOf = (countryId: string, year: number) =>
    laneById.get(countryId)?.areas[yearIndex(year)] ?? 0

  // 주인이 바뀐 땅
  const transferMap = new Map<string, FlowTransfer>()
  for (const regionId of grid.regionIds) {
    const row = grid.owners.get(regionId)!
    for (let index = Math.max(1, firstIndex + 1); index <= lastIndex; index += 1) {
      const from = row[index - 1]
      const to = row[index]
      const fromId = from?.historicalCountryId ?? null
      const toId = to?.historicalCountryId ?? null
      if (fromId === toId) continue
      const fromInside = !!fromId && lineage.has(fromId)
      const toInside = !!toId && lineage.has(toId)
      if (!fromInside && !toInside) continue
      const year = grid.startYear + index
      const key = `${year}|${fromId}|${toId}`
      const transfer = transferMap.get(key) ?? {
        year,
        fromId,
        fromName: from?.historicalCountryName ?? null,
        toId,
        toName: to?.historicalCountryName ?? null,
        fromInside,
        toInside,
        area: 0,
        regionNames: [],
      }
      transfer.area += grid.regionAreas.get(regionId) ?? 0
      transfer.regionNames.push(grid.regionNames.get(regionId) ?? '')
      transferMap.set(key, transfer)
    }
  }
  const transfers = [...transferMap.values()].sort(
    (left, right) => left.year - right.year || right.area - left.area,
  )

  const unions = findUnions(atlas, lineage, minYear, maxYear)
  const events = classifyEvents({
    transfers,
    unions,
    lanes,
    areaOf,
    names,
    atlas,
    lineage,
  })

  const rows = layoutRows(lanes, transfers)
  for (const lane of lanes) lane.row = rows.get(lane.id) ?? 0

  const totalAreas = new Array<number>(span).fill(0)
  for (const lane of lanes) lane.areas.forEach((area, index) => (totalAreas[index] += area))

  const lastYear = maxYear - 1
  const lastLanes = lanes.filter((lane) => areaOf(lane.id, lastYear) > 0)
  const keyYears: FlowKeyYear[] = [
    { year: minYear, title: '시작', detail: rootName, focusIds: [rootId], union: null },
    ...events
      .filter((event) => event.major && event.year > minYear && event.year < maxYear)
      .map((event) => ({
        year: event.year,
        title: event.title,
        detail: event.details[0] ?? '',
        focusIds: event.focusIds,
        union: event.union,
      })),
    {
      year: lastYear,
      title: '기록 끝',
      detail: lastLanes.map((lane) => lane.name).join('·'),
      focusIds: lastLanes.map((lane) => lane.id),
      union: null,
    },
  ].filter(
    (entry, index, list) => list.findIndex((other) => other.year === entry.year) === index,
  )

  return {
    rootId,
    rootName,
    minYear,
    maxYear,
    lanes,
    rowCount: Math.max(0, ...lanes.map((lane) => lane.row)) + 1,
    transfers,
    events,
    unions,
    keyYears,
    lineageIds: lineage,
    totalAreas,
    maxArea: Math.max(0, ...lanes.map((lane) => lane.maxArea)),
  }
}

/**
 * 한 군주 아래 묶임(동군연합) — 같은 해에 시작한 보유 기록이 둘 이상의 계열 나라에서
 * 같은 다스린 이 이름(메모 앞머리)을 쓰면, 그 나라들은 그 기간 한 사람이 다스렸다.
 * 끝 = 그 이름을 쓰는 나라가 하나만 남는 해.
 */
function findUnions(
  atlas: RegionAtlas,
  lineage: Set<string>,
  minYear: number,
  maxYear: number,
): FlowUnion[] {
  const groups = new Map<string, Map<string, number>>()
  for (const holding of atlas.holdings) {
    if (holding.kind === 'SUZERAIN' || !lineage.has(holding.historicalCountryId)) continue
    const label = holdingLabel(holding.note)
    if (!label) continue
    const key = `${holding.startYear}|${label}`
    const ends = groups.get(key) ?? new Map<string, number>()
    const end = Math.min(holding.endYear ?? maxYear, maxYear)
    ends.set(holding.historicalCountryId, Math.max(ends.get(holding.historicalCountryId) ?? 0, end))
    groups.set(key, ends)
  }
  const unions: FlowUnion[] = []
  for (const [key, ends] of groups) {
    if (ends.size < 2) continue
    const [startText, ...labelParts] = key.split('|')
    const start = Number(startText)
    if (start < minYear) continue
    const sortedEnds = [...ends.values()].sort((left, right) => right - left)
    unions.push({
      start,
      end: sortedEnds[1],
      label: labelParts.join('|'),
      laneIds: [...ends.keys()],
    })
  }
  return unions.sort((left, right) => left.start - right.start)
}

function classifyEvents(input: {
  transfers: FlowTransfer[]
  unions: FlowUnion[]
  lanes: FlowLane[]
  areaOf: (countryId: string, year: number) => number
  names: Map<string, string>
  atlas: RegionAtlas
  lineage: Set<string>
}): FlowEvent[] {
  const { transfers, unions, lanes, areaOf, names, atlas, lineage } = input
  const nameOf = (countryId: string | null) => (countryId ? names.get(countryId) ?? '' : '주인 없음')
  const years = new Set([
    ...transfers.map((transfer) => transfer.year),
    ...unions.flatMap((union) => [union.start, union.end]),
  ])
  const events: FlowEvent[] = []
  for (const year of [...years].sort((left, right) => left - right)) {
    const kinds = new Set<FlowEventKind>()
    const details: string[] = []
    const focusIds = new Set<string>()
    let startedUnion: FlowUnion | null = null
    /** 그해 새로 맡은 이가 있으면 "아우스트라시아 분국(테우데리크 1세)" */
    const withRuler = (countryId: string) => {
      const ruler = rulerStartingAt(atlas, countryId, year)
      return `${nameOf(countryId)}${ruler ? `(${ruler})` : ''}`
    }
    const atYear = transfers.filter((transfer) => transfer.year === year)
    const started = (countryId: string) => areaOf(countryId, year) > 0 && areaOf(countryId, year - 1) === 0
    const ended = (countryId: string) => areaOf(countryId, year - 1) > 0 && areaOf(countryId, year) === 0
    const activeAfter = lanes.filter((lane) => areaOf(lane.id, year) > 0)

    // 계열 안에서 옮겨 간 땅 — 보낸 나라별로
    const internal = atYear.filter((transfer) => transfer.fromInside && transfer.toInside)
    const sources = [...new Set(internal.map((transfer) => transfer.fromId!))]
    const unifyInto = new Map<string, string[]>()
    for (const sourceId of sources) {
      const dests = [...new Set(internal.filter((transfer) => transfer.fromId === sourceId).map((transfer) => transfer.toId!))]
      const newDests = dests.filter(started)
      if (ended(sourceId) && dests.length === 1) {
        if (activeAfter.length === 1) {
          kinds.add('unify')
          unifyInto.set(dests[0], [...(unifyInto.get(dests[0]) ?? []), sourceId])
        } else {
          kinds.add('merge')
          details.push(`${nameOf(sourceId)} → ${nameOf(dests[0])}`)
        }
      } else if (newDests.length > 0) {
        kinds.add('split')
        details.push(`${nameOf(sourceId)} → ${newDests.map(withRuler).join('·')}`)
        newDests.forEach((destId) => focusIds.add(destId))
      } else if (ended(sourceId)) {
        kinds.add('redistribute')
        details.push(`${nameOf(sourceId)} → ${dests.map(nameOf).join('·')}`)
      } else {
        kinds.add('transfer')
        for (const destId of dests) {
          const moved = internal.filter((transfer) => transfer.fromId === sourceId && transfer.toId === destId)
          const regionCount = moved.reduce((sum, transfer) => sum + transfer.regionNames.length, 0)
          details.push(`${nameOf(sourceId)} → ${nameOf(destId)} ${regionCount}곳`)
        }
      }
    }
    for (const [destId, sourceIds] of unifyInto) {
      focusIds.add(destId)
      const ruler = rulerStartingAt(atlas, destId, year)
      details.unshift(
        `${sourceIds.map(nameOf).join('·')} → ${nameOf(destId)}${ruler ? ` (${ruler})` : ''}`,
      )
    }

    for (const union of unions) {
      if (union.start === year) {
        kinds.add('union')
        startedUnion = union
        union.laneIds.forEach((laneId) => focusIds.add(laneId))
        details.unshift(`${union.label} — ${union.laneIds.map(nameOf).join('·')}`)
      }
      if (union.end === year) {
        kinds.add('dissolve')
        const after = activeAfter.filter((lane) => union.laneIds.includes(lane.id) || started(lane.id))
        after.forEach((lane) => focusIds.add(lane.id))
        details.unshift(
          `${union.label} 이후 → ${after.map((lane) => `${lane.name}${rulerAt(atlas, lane.id, year) ? `(${rulerAt(atlas, lane.id, year)})` : ''}`).join('·')}`,
        )
      }
    }

    for (const transfer of atYear) {
      if (!transfer.fromInside && transfer.toInside && transfer.fromId) {
        kinds.add('conquest')
        details.push(`${nameOf(transfer.fromId)} → ${nameOf(transfer.toId)} ${transfer.regionNames.length}곳 (편입)`)
      }
      if (transfer.fromInside && !transfer.toInside) {
        kinds.add('breakaway')
        details.push(`${nameOf(transfer.fromId)} → ${nameOf(transfer.toId)} ${transfer.regionNames.length}곳 (떨어져 나감)`)
      }
    }
    if (kinds.size === 0) continue

    const linked = atlas.holdings.find(
      (holding) =>
        holding.startYear === year &&
        !!holding.eventId &&
        lineage.has(holding.historicalCountryId),
    )
    const ordered = KIND_ORDER.filter((kind) => kinds.has(kind))
    // 이름은 계열 안의 갈림길로 — 바깥과 주고받은 것뿐이면 그것으로
    const structural = ordered.filter((kind) => kind !== 'conquest' && kind !== 'breakaway')
    events.push({
      year,
      kinds: ordered,
      title: (structural.length > 0 ? structural : ordered)
        .map((kind) => FLOW_EVENT_LABEL[kind])
        .join('·'),
      details,
      eventId: linked?.eventId ?? null,
      eventTitle: linked?.eventTitle ?? null,
      major: ordered.some((kind) => MAJOR_KINDS.includes(kind)),
      focusIds: [...focusIds],
      union: startedUnion,
    })
  }
  return events
}

/** 그해 시작한 기록의 다스린 이 */
function rulerStartingAt(atlas: RegionAtlas, countryId: string, year: number): string | null {
  const holding = atlas.holdings.find(
    (row) => row.historicalCountryId === countryId && row.startYear === year && holdingLabel(row.note),
  )
  return holding ? holdingLabel(holding.note) : null
}

/** 그해 그 나라 기록 중 가장 늦게 시작한 것의 다스린 이 */
export function rulerAt(atlas: RegionAtlas, countryId: string, year: number): string | null {
  const active = atlas.holdings
    .filter(
      (row) =>
        row.historicalCountryId === countryId &&
        row.kind !== 'SUZERAIN' &&
        row.startYear <= year &&
        year < (row.endYear ?? Number.POSITIVE_INFINITY) &&
        holdingLabel(row.note),
    )
    .sort((left, right) => right.startYear - left.startYear)[0]
  return active ? holdingLabel(active.note) : null
}

/**
 * 줄 배치 — 시작 순으로, 그해 사라진 나라의 땅을 가장 많이 받은 나라는 그 나라 줄을 잇는다
 * (843년 프랑크 왕국 줄을 서프랑크가 이어 그리는 식). 아니면 비어 있는 첫 줄.
 * 띠 시작 위에 나라 이름을 쓰므로, 줄은 띠 끝과 이름 끝 중 늦은 쪽까지 찬 것으로 본다.
 *
 * @param labelYearsPerChar 이름 한 글자가 차지하는 햇수 — 그림 폭에 따라 다르다(좁을수록 크다)
 */
export function layoutRows(
  lanes: FlowLane[],
  transfers: FlowTransfer[],
  labelYearsPerChar = DEFAULT_LABEL_YEARS_PER_CHAR,
): Map<string, number> {
  const order = [...lanes].sort(
    (left, right) => left.segments[0].start - right.segments[0].start || right.maxArea - left.maxArea,
  )
  const rowEnds: number[] = []
  const rows = new Map<string, number>()
  const placed = new Map<string, FlowLane>()
  for (const lane of order) {
    const start = lane.segments[0].start
    const end = lane.segments[lane.segments.length - 1].end
    const labelEnd = start + lane.name.length * labelYearsPerChar + 2
    const heir = transfers
      .filter(
        (transfer) =>
          transfer.year === start &&
          transfer.toId === lane.id &&
          !!transfer.fromId &&
          placed.has(transfer.fromId),
      )
      .sort((left, right) => right.area - left.area)
      .map((transfer) => placed.get(transfer.fromId!)!)
      // 앞 나라가 바로 그해 끝났고, 그 줄을 아직 아무도 잇지 않았고, 이름도 이미 지나갔을 때만
      .find((source) => source.segments[source.segments.length - 1].end === start && rowEnds[rows.get(source.id)!] === start)
    const free = rowEnds.findIndex((rowEnd) => rowEnd + ROW_GAP_YEARS <= start)
    const row = heir ? rows.get(heir.id)! : free >= 0 ? free : rowEnds.length
    rows.set(lane.id, row)
    rowEnds[row] = Math.max(end, labelEnd)
    placed.set(lane.id, lane)
  }
  return rows
}
