/**
 * 최상위 사건 조망 — 순수 집계. 화면(event-overview.page)은 이 결과를 그리기만 한다.
 *
 * 축은 전개 타임라인과 같은 천문 연도 실수(`toAxisSpan`) — BC↔AD를 건너도 한 축이고,
 * 연·월 정밀도는 '모름'의 폭으로 그린다(1월 1일 점으로 그리면 아는 것보다 정확한 척한다).
 */
import {
  type AxisSpan,
  formatSpanLabel,
  toAxisSpan,
} from '@/pages/events/detail/components/development-timeline.lib'
import {
  type EventFacetKey,
  eventTypeDef,
  facetWeight,
} from '@/entities/event/model/event-type-registry'
import { eventCountryRoleLabel } from '@/entities/event/model/country-participant'
import { formatObservationValue } from '@/entities/evidence/lib/format-observation'
import { effectiveRangePrecision } from '@/shared/lib/iso-date'
import type {
  EventOverviewCountry,
  EventOverviewNode,
  EventOverviewPerson,
} from '@/shared/api/event-overview'

// ─── 시간축 ────────────────────────────────────────────────────────────────

export interface GanttRow extends AxisSpan {
  node: EventOverviewNode
  /** 화면의 번호(1부터) — 매트릭스·점검표 열/행과 같은 번호 */
  number: number
  leftPct: number
  widthPct: number
  dateLabel: string
  /** 손자 이하일 때 바로 위 사건 제목 */
  parentTitle: string | null
  /**
   * 상위 사건 기간 밖에서 시작·끝나는가 — 실측 30건 중 12건에서 발생(1차대전 7월 위기 9건은
   * 개전일 전). 데이터 오류(상위 기간이 좁다)인지 전사(前史)인지 화면이 말하지 않았다.
   */
  outside: 'before' | 'after' | null
  /** 확대한 축(시기 고르기) 밖 — 막대 대신 그 쪽 끝 표지만 */
  offWindow: 'before' | 'after' | null
}

export interface GanttLayout {
  rows: GanttRow[]
  /**
   * 상위 기간과 동떨어진 하위 — 축에서 뺀다. 연도 오타 하나가 축을 백 년 늘려 나머지를 한쪽에 눌렀다
   * (프랑스 혁명: 1790을 1890, 1789를 1989로 입력한 3건 때문에 축이 1992년까지 늘었다). 화면이 따로 알린다.
   */
  farOff: Array<{ node: EventOverviewNode; dateLabel: string }>
  /** 날짜가 없어 축에 못 놓은 사건 — 숨기지 않고 따로 센다 */
  undated: EventOverviewNode[]
  /**
   * 상위 사건 자신의 기간 띠 — 축의 98% 이상을 덮으면 null. 하위에 맞춘 축(기본)에서 상위 기간이
   * 축보다 넓으면 띠가 모든 줄 배경을 통째로 칠해 정보가 없었다(1차대전: 상위 1914~1918, 하위 1914.6~8).
   */
  parentBand: { leftPct: number; widthPct: number } | null
  /** 상위 사건의 시작·끝 중 축 안에 드는 것 — 띠 대신 이 경계가 정보다(개전 7.28 앞의 7월 위기) */
  parentEdges: Array<{ pct: number; side: 'start' | 'end'; label: string }>
  /** align — 축 양 끝 눈금은 가운데 정렬이면 반쯤 잘리거나 제목 열 밑에 숨는다. 안쪽으로 붙인다 */
  ticks: Array<{ pct: number; label: string; align: 'start' | 'center' | 'end' }>
  domain: [number, number]
  /**
   * 접은 빈 구간 — 하위가 하나도 없는 구간이 축의 30% 이상이면 좁은 틈(BREAK_PCT)으로 접는다.
   * 동인도회사는 1690~1746이 비어 축 절반이 공백이고 나머지 막대가 양 끝에 눌려 있었다.
   * 하위에 맞춘 축에서만 — '상위 기간 전체'는 공백을 보이려고 고르는 보기라 접지 않는다.
   */
  breaks: Array<{ pct: number; from: number; to: number; label: string }>
  /** 축 값 → 트랙 % (접은 구간을 반영한 조각 선형) — 빗금 등 화면이 따로 그리는 것도 이걸로 */
  toPct: (value: number) => number
}

/** 접은 구간 하나가 차지하는 트랙 폭(%) */
export const BREAK_PCT = 4
/** 빈 구간이 축의 이 비율 이상이면 접는다 */
const BREAK_MIN_SHARE = 0.3

/**
 * 조각 선형 축 — 빈 구간(`gaps`, 오름차순·겹치지 않음)을 BREAK_PCT 폭으로 접고 나머지가 폭을 나눠 쓴다.
 * 접은 구간 안의 값은 그 틈 안에서 비례로 놓는다(눈금은 따로 걸러 낸다).
 */
export function brokenAxis(
  low: number,
  high: number,
  gaps: Array<{ from: number; to: number }>,
): (value: number) => number {
  const keptLength = high - low - gaps.reduce((sum, gap) => sum + (gap.to - gap.from), 0)
  const keptPct = 100 - BREAK_PCT * gaps.length
  if (gaps.length === 0 || keptLength <= 0) return (value) => ((value - low) / (high - low)) * 100
  return (value) => {
    let pct = 0
    let cursor = low
    for (const gap of gaps) {
      if (value <= gap.from) return pct + ((value - cursor) / keptLength) * keptPct
      pct += ((gap.from - cursor) / keptLength) * keptPct
      if (value < gap.to) return pct + ((value - gap.from) / (gap.to - gap.from)) * BREAK_PCT
      pct += BREAK_PCT
      cursor = gap.to
    }
    return pct + ((value - cursor) / keptLength) * keptPct
  }
}

/** 하위 막대들의 합집합 사이 빈 구간 중 축의 `minShare` 이상인 것 */
export function emptyStretches(
  spans: AxisSpan[],
  low: number,
  high: number,
  minShare = BREAK_MIN_SHARE,
): Array<{ from: number; to: number }> {
  const sorted = [...spans].sort((left, right) => left.from - right.from)
  const stretches: Array<{ from: number; to: number }> = []
  let cursor = sorted.length > 0 ? sorted[0].to : low
  for (const span of sorted.slice(1)) {
    if (span.from - cursor >= (high - low) * minShare) stretches.push({ from: cursor, to: span.from })
    cursor = Math.max(cursor, span.to)
  }
  return stretches
}

const DAY = 1 / 365.25

/**
 * 축·라벨에 쓰는 날짜 — 정밀도 NULL 자리 표시(1월 1일·12월 31일)를 연 정밀도로 읽는다.
 * 안 그러면 연도만 아는 10세기 사건이 '974.1.1 ~ 974.12.31'로 표기됐다.
 */
function withEffectivePrecision(node: EventOverviewNode): EventOverviewNode {
  const precision = effectiveRangePrecision(
    node.startDate,
    node.endDate,
    node.startDatePrecision,
    node.endDatePrecision,
  )
  return {
    ...node,
    startDatePrecision: precision.startPrecision,
    endDatePrecision: precision.endPrecision,
  }
}
/**
 * 눈금 간격 — 주 단위(7·14일)까지. 7월 위기처럼 하위가 두세 달에 몰리면 월 눈금만으로는
 * 축에 눈금이 두 개뿐이었다.
 */
const WEEK = 7 * DAY
const TICK_STEPS = [WEEK, 2 * WEEK, 1 / 12, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]

/** 천문 연도 실수 → 눈금 라벨. 1년 미만은 월, 주 간격은 월.일 */
function tickLabel(value: number, step: number): string {
  const yearFloor = Math.floor(value + 1e-9)
  const signed = yearFloor <= 0 ? yearFloor - 1 : yearFloor
  const year = signed < 0 ? `기원전 ${-signed}` : String(signed)
  if (step >= 1) return year
  const fraction = value - yearFloor
  if (step < 1 / 12) {
    // 해 안의 날짜 — 윤년 오차(하루 안팎)는 눈금 라벨에서 무시한다
    const dayOfYear = Math.floor(fraction * 365.25)
    const date = new Date(Date.UTC(2001, 0, 1 + dayOfYear))
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`
  }
  const month = Math.round(fraction * 12) + 1
  return month === 1 ? year : `${month}월`
}

/**
 * 한 달 미만 간격은 **달력 날짜**에 맞춘다 — 0년부터 7일씩 자르면 '7.3 · 7.10'처럼 임의 날짜에 섰다.
 * 1주 간격은 1·8·15·22일, 2주 간격은 1·15일. 축 값은 pointOf와 같은 규칙(연 + (월−1)/12 + (일−1)일).
 */
function calendarTicks(low: number, high: number, step: number): Array<{ value: number; label: string }> {
  const days = step <= WEEK + 1e-9 ? [1, 8, 15, 22] : [1, 15]
  const ticks: Array<{ value: number; label: string }> = []
  for (let year = Math.floor(low); year <= Math.floor(high); year += 1) {
    for (let month = 0; month < 12; month += 1) {
      for (const day of days) {
        const value = year + month / 12 + (day - 1) * DAY
        if (value < low - 1e-9 || value > high + 1e-9) continue
        ticks.push({
          value,
          // 1월 1일은 해가 바뀌는 자리라 연도로
          label: month === 0 && day === 1 ? tickLabel(value, 1) : `${month + 1}.${day}`,
        })
      }
    }
  }
  return ticks
}

/** 눈금 — 화면에 8개 안팎 */
export function axisTicks(
  low: number,
  high: number,
  maxTicks = 8,
): Array<{ value: number; label: string }> {
  const range = high - low
  const step = TICK_STEPS.find((candidate) => range / candidate <= maxTicks) ?? 1000
  if (step < 1 / 12) return calendarTicks(low, high, step)
  const ticks: Array<{ value: number; label: string }> = []
  for (let value = Math.ceil(low / step) * step; value <= high + 1e-9; value += step) {
    ticks.push({ value, label: tickLabel(value, step) })
  }
  return ticks
}

/**
 * 간트 — 하위 사건 하나에 한 줄. 레인을 접지 않는다: 조망은 '전부 체크'가 목적이라 사건마다
 * 제목이 한 줄씩 보여야 한다.
 *
 * 줄 순서는 **트리 순**이다 — 직계 자식은 시작 시점 순, 각 자식 바로 아래에 그 하위(역시 시점 순).
 * 시점만으로 세우면 월 정밀도 손자('1914년 9월' = 9월 1일 시작)가 9월 5일에 시작한 부모보다
 * 위로 올라가 계보가 끊겨 읽힌다.
 */
/**
 * 축 범위:
 * - `children`(기본) 하위 사건이 펼쳐진 범위 — 1차세계대전 하위 18건은 전부 1914년 6~8월(7월 위기)
 *   이라, 상위 기간(1914~1918)에 맞추면 막대가 왼쪽 5% 안에 뭉쳐 읽히지 않았다.
 * - `parent` 상위 기간까지 포함 — 하위가 상위 기간의 어디쯤에 몰렸는지를 볼 때.
 */
export type GanttFit = 'children' | 'parent'

/**
 * 동떨어짐 판정의 최소 여유(년). 연도 오타는 대개 백 년·천 년 단위(1790→1890, 1789→1989)로 어긋나고,
 * 실제 후일담은 수십 년 안이다(보헤미아 공작령 867~870의 후일담 883·895).
 */
const FAR_MIN_YEARS = 50

/**
 * 상위 기간에서 크게 동떨어졌나 — 상위 기간 앞뒤로 '상위 기간 길이의 2배'(최소 50년)보다 더 떨어지면.
 * 끝을 모르는 상위(진행 중·종료일 미입력)는 뒤쪽을 판정하지 않는다 — 언제까지 이어졌는지 모른다.
 * 실데이터(2026-11-02) 전 하위에서 걸리는 것은 연도 오타 3건뿐이었다.
 */
export function isFarFromParent(
  span: AxisSpan,
  rootSpan: AxisSpan | null,
  rootHasEnd = true,
): boolean {
  if (!rootSpan) return false
  const margin = Math.max((rootSpan.to - rootSpan.from) * 2, FAR_MIN_YEARS)
  const tooEarly = span.to < rootSpan.from - margin
  const tooLate = rootHasEnd && span.from > rootSpan.to + margin
  return tooEarly || tooLate
}

/** 동떨어진 하위의 id — 즉위 표지 구간 등 축 밖 계산도 같은 기준으로 뺀다 */
export function farOffIds(root: EventOverviewNode, descendants: EventOverviewNode[]): Set<string> {
  const rootSpan = toAxisSpan(withEffectivePrecision(root))
  const ids = new Set<string>()
  for (const node of descendants) {
    const span = toAxisSpan(withEffectivePrecision(node))
    if (span && isFarFromParent(span, rootSpan, Boolean(root.endDate))) ids.add(node.id)
  }
  return ids
}

export function buildGantt(
  root: EventOverviewNode,
  descendants: EventOverviewNode[],
  fit: GanttFit = 'children',
  /**
   * 축 확대 — 시기 분포에서 고른 시기(?when=)를 축 전체로. 6년 전쟁을 한 축에 놓으면 하루가 0.14px라 전투 절반이
   * 2px 미만이었다(인포그래픽 검토 §4). 순서·번호는 확대와 무관하게 전체 기준 그대로(다른 보기가 같은 번호를 쓴다).
   */
  zoom: { from: number; to: number } | null = null,
): GanttLayout {
  const titleById = new Map([root, ...descendants].map((node) => [node.id, node.title]))
  const placed: Array<{ node: EventOverviewNode; span: AxisSpan }> = []
  const undated: EventOverviewNode[] = []
  const farOff: GanttLayout['farOff'] = []
  const rootSpanForFar = toAxisSpan(withEffectivePrecision(root))
  for (const node of descendants) {
    const span = toAxisSpan(withEffectivePrecision(node))
    if (!span) undated.push(node)
    else if (isFarFromParent(span, rootSpanForFar, Boolean(root.endDate))) {
      farOff.push({ node, dateLabel: formatSpanLabel(withEffectivePrecision(node)) })
    } else placed.push({ node, span })
  }
  const spanById = new Map(placed.map((entry) => [entry.node.id, entry.span]))
  const startOf = (item: EventOverviewNode) => spanById.get(item.id)?.from ?? Infinity
  const childrenOf = new Map<string, EventOverviewNode[]>()
  for (const item of descendants) {
    const key = item.parentEventId ?? root.id
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), item])
  }
  const treeOrder: EventOverviewNode[] = []
  const visit = (parentId: string) => {
    const children = [...(childrenOf.get(parentId) ?? [])].sort(
      (left, right) => startOf(left) - startOf(right),
    )
    for (const child of children) {
      treeOrder.push(child)
      visit(child.id)
    }
  }
  visit(root.id)
  // 계보가 루트에 닿지 않는 고아(이론상 없음)도 잃지 않는다
  for (const item of descendants) if (!treeOrder.includes(item)) treeOrder.push(item)
  const orderIndex = new Map(treeOrder.map((item, index) => [item.id, index]))
  placed.sort(
    (left, right) => (orderIndex.get(left.node.id) ?? 0) - (orderIndex.get(right.node.id) ?? 0),
  )

  const rootSpan = toAxisSpan(withEffectivePrecision(root))
  // 하루 오차는 기간 안으로 본다 — 같은 날을 시각 반올림으로 밖이라 하지 않게
  const outsideOf = (span: AxisSpan): GanttRow['outside'] =>
    !rootSpan
      ? null
      : span.from < rootSpan.from - DAY
        ? 'before'
        : span.to > rootSpan.to + DAY
          ? 'after'
          : null
  const froms = placed.map((entry) => entry.span.from)
  const tos = placed.map((entry) => entry.span.to)
  if (rootSpan && (fit === 'parent' || placed.length === 0)) {
    froms.push(rootSpan.from)
    tos.push(rootSpan.to)
  }
  let low = froms.length > 0 ? Math.min(...froms) : 0
  let high = tos.length > 0 ? Math.max(...tos) : 1
  if (high - low < DAY * 7) high = low + DAY * 7
  const padding = (high - low) * 0.02
  low -= padding
  high += padding
  if (zoom && zoom.to > zoom.from) {
    low = zoom.from
    high = zoom.to
  }
  // 빈 구간은 막대 사이에서만 찾는다 — 축 양 끝(여백·상위 기간)은 접지 않는다. 확대한 축은 접지 않는다
  const stretches =
    fit === 'children' && !zoom ? emptyStretches(placed.map((entry) => entry.span), low, high) : []
  const toPct = brokenAxis(low, high, stretches)
  const clampPct = (value: number) => Math.min(100, Math.max(0, value))

  const rows: GanttRow[] = placed.map(({ node, span }, index) => ({
    ...span,
    node,
    number: index + 1,
    leftPct: clampPct(toPct(span.from)),
    widthPct: Math.max(clampPct(toPct(span.to)) - clampPct(toPct(span.from)), 0),
    offWindow: span.to <= low ? 'before' : span.from >= high ? 'after' : null,
    dateLabel: formatSpanLabel(withEffectivePrecision(node)),
    parentTitle:
      node.depth >= 2 && node.parentEventId ? (titleById.get(node.parentEventId) ?? null) : null,
    outside: outsideOf(span),
  }))
  // 하위에 맞춘 축에서는 상위 띠가 축 밖으로 나간다 — 보이는 만큼만 자르고, 거의 다 덮으면 그리지 않는다
  const parentBand = rootSpan
    ? (() => {
        const left = Math.max(0, toPct(rootSpan.from))
        const right = Math.min(100, toPct(rootSpan.to))
        if (right <= left || right - left >= 98) return null
        return { leftPct: left, widthPct: right - left }
      })()
    : null
  const [rootStartLabel, rootEndLabel] = formatSpanLabel(withEffectivePrecision(root)).split(' ~ ')
  const parentEdges: GanttLayout['parentEdges'] = []
  if (rootSpan) {
    const startPct = toPct(rootSpan.from)
    const endPct = toPct(rootSpan.to)
    if (startPct > 0.5 && startPct < 99.5) {
      parentEdges.push({ pct: startPct, side: 'start', label: `상위 시작 ${rootStartLabel}` })
    }
    // 끝을 모르는(진행 중·하루짜리) 상위는 끝 경계가 없다
    if (rootEndLabel && endPct > 0.5 && endPct < 99.5) {
      parentEdges.push({ pct: endPct, side: 'end', label: `상위 끝 ${rootEndLabel}` })
    }
  }
  // 날짜 없는 사건도 번호는 이어 매긴다 — 매트릭스·점검표가 같은 번호를 쓴다
  return {
    rows,
    undated,
    farOff,
    parentBand,
    parentEdges,
    ticks: brokenTicks(low, high, stretches)
      .map((tick) => {
        const pct = toPct(tick.value)
        return { pct, label: tick.label, align: pct < 4 ? 'start' : pct > 96 ? 'end' : 'center' } as const
      })
      // 접힌 틈 표지와 겹치는 눈금은 뺀다
      .filter((tick) =>
        stretches.every((stretch) => Math.abs(tick.pct - (toPct(stretch.from) + BREAK_PCT / 2)) >= BREAK_PCT),
      ),
    domain: [low, high],
    breaks: stretches.map((stretch) => ({
      ...stretch,
      pct: toPct(stretch.from) + BREAK_PCT / 2,
      label: `${monthLabel(stretch.from)} ~ ${monthLabel(stretch.to)} 하위 없음`,
    })),
    toPct,
  }
}

/**
 * 접은 축의 눈금 — 남은 조각마다 따로 매기고(조각 길이에 비례한 개수), 접힌 틈 안 눈금은 버린다.
 * 한 벌로 매기면 56년 공백에 눈금이 몰리고 막대가 있는 조각엔 하나도 안 남았다.
 */
function brokenTicks(
  low: number,
  high: number,
  stretches: Array<{ from: number; to: number }>,
): Array<{ value: number; label: string }> {
  if (stretches.length === 0) return axisTicks(low, high)
  const pieces: Array<{ from: number; to: number }> = []
  let cursor = low
  for (const stretch of stretches) {
    pieces.push({ from: cursor, to: stretch.from })
    cursor = stretch.to
  }
  pieces.push({ from: cursor, to: high })
  const keptLength = pieces.reduce((sum, piece) => sum + (piece.to - piece.from), 0)
  return pieces.flatMap((piece) =>
    axisTicks(piece.from, piece.to, Math.max(2, Math.round((8 * (piece.to - piece.from)) / keptLength))),
  )
}

/**
 * 막대 날짜 라벨 자리 — 오른쪽 → 왼쪽 → 막대 안 → (어디도 안 들어가면) 트랙 오른쪽 끝에 붙인 칩('pinned').
 * 예전 마지막 수는 '여유가 큰 쪽'이라 그쪽도 모자라면 트랙 밖으로 잘렸다(1차대전 18줄 중 9줄).
 * 예전엔 '막대 끝이 축의 78% 안이면 오른쪽'으로 % 만 봤다 — 420px 트랙에서 남는 22%는 92px인데
 * '1914.7.28 ~ 1914.8.4'(약 120px)가 패널 밖으로 넘쳐 가로 스크롤을 만들었다.
 */
export function chooseLabelPlace({
  leftPct,
  widthPct,
  trackPx,
  label,
  uncertain,
}: {
  leftPct: number
  widthPct: number
  trackPx: number
  label: string
  uncertain: boolean
}): 'right' | 'left' | 'inside' | 'pinned' {
  /** 11.5px 숫자·기호 글꼴의 대략 폭 + 막대와의 틈 */
  const labelPx = label.length * 6.6 + 10
  const rightRoom = ((100 - leftPct - widthPct) / 100) * trackPx
  const leftRoom = (leftPct / 100) * trackPx
  const barPx = (widthPct / 100) * trackPx
  if (rightRoom >= labelPx) return 'right'
  if (leftRoom >= labelPx) return 'left'
  // 점선(연·월만 아는) 막대 안은 비어 있어 글자가 떠 보인다 — 안쪽은 채운 막대만
  if (!uncertain && barPx >= labelPx) return 'inside'
  // 막대 위에 겹치더라도 글자가 다 보이는 편이 낫다 — 칩 바탕이 막대를 가린다
  return 'pinned'
}

export interface CoverageGap {
  from: number
  to: number
  /** '1914.8 ~ 1918.11' */
  label: string
  /** 상위 기간 대비 비율 0~1 */
  share: number
}

/** 천문 연도 실수 → '1914.8' (기원전은 '기원전 44.3') */
function monthLabel(value: number): string {
  const yearFloor = Math.floor(value + 1e-9)
  const signed = yearFloor <= 0 ? yearFloor - 1 : yearFloor
  const year = signed < 0 ? `기원전 ${-signed}` : String(signed)
  const month = Math.min(12, Math.floor((value - yearFloor) * 12 + 1e-6) + 1)
  return `${year}.${month}`
}

/**
 * 상위 기간 중 하위 사건이 **하나도 덮지 않는** 구간 — 점검 지면의 가장 큰 결론.
 * 1차대전은 하위 18건이 개전 첫 두 달에 몰려 1914.8 ~ 1918.11이 비어 있었다(상위 기간의 99%).
 * 축을 하위 범위에 맞추면 이 공백은 화면 밖이라, 줄로 짚어 준다.
 *
 * 문턱: 상위 기간의 20% 이상이면서 한 달 이상 — 짧은 숨 고르기까지 경고하지 않는다.
 */
export function coverageGaps(
  root: EventOverviewNode,
  descendants: EventOverviewNode[],
): CoverageGap[] {
  const rootSpan = toAxisSpan(withEffectivePrecision(root))
  if (!rootSpan || rootSpan.to - rootSpan.from <= 1 / 12) return []
  const length = rootSpan.to - rootSpan.from
  const spans = descendants
    .map((node) => toAxisSpan(withEffectivePrecision(node)))
    .filter((span): span is AxisSpan => span !== null)
    .map((span) => ({ from: Math.max(span.from, rootSpan.from), to: Math.min(span.to, rootSpan.to) }))
    .filter((span) => span.to > span.from)
    .sort((left, right) => left.from - right.from)

  const gaps: CoverageGap[] = []
  let cursor = rootSpan.from
  const pushGap = (from: number, to: number) => {
    if (to - from >= Math.max(length * 0.2, 1 / 12)) {
      gaps.push({ from, to, label: `${monthLabel(from)} ~ ${monthLabel(to)}`, share: (to - from) / length })
    }
  }
  for (const span of spans) {
    if (span.from > cursor) pushGap(cursor, span.from)
    cursor = Math.max(cursor, span.to)
  }
  if (rootSpan.to > cursor) pushGap(cursor, rootSpan.to)
  return gaps
}

/**
 * 개요 번호 — 직계는 1·2·3, 그 아래는 3-1·3-2, 더 아래는 3-1-1. 상세 '전개'와 같은 규칙이다.
 * 예전엔 1~20 일련번호라 '9번'이 어느 묶음 아래인지 번호만으론 알 수 없었다.
 * 형제 순서는 `ordered`(간트 순 → 날짜 없는 것) 그대로.
 */
export function outlineNumbers(ordered: EventOverviewNode[], rootId: string): Map<string, string> {
  const ids = new Set(ordered.map((node) => node.id))
  const childrenOf = new Map<string, EventOverviewNode[]>()
  for (const node of ordered) {
    // 상위가 목록에 없으면(고아) 직계로 센다
    const parentKey = node.parentEventId && ids.has(node.parentEventId) ? node.parentEventId : rootId
    childrenOf.set(parentKey, [...(childrenOf.get(parentKey) ?? []), node])
  }
  const numbers = new Map<string, string>()
  const visit = (parentId: string, prefix: string) => {
    ;(childrenOf.get(parentId) ?? []).forEach((child, index) => {
      const label = prefix ? `${prefix}-${index + 1}` : String(index + 1)
      numbers.set(child.id, label)
      visit(child.id, label)
    })
  }
  visit(rootId, '')
  return numbers
}

/** 개요 번호 비교 — '3' < '3-1' < '3-2' < '10' */
export const compareOutline = (left: string, right: string) =>
  left.localeCompare(right, undefined, { numeric: true })

/** 화면 전체가 쓰는 하위 사건 순서 — 간트 순(날짜 있는 것) 뒤에 날짜 없는 것 */
export function orderedDescendants(gantt: GanttLayout): EventOverviewNode[] {
  return [...gantt.rows.map((row) => row.node), ...gantt.undated]
}

// ─── 묶음 ──────────────────────────────────────────────────────────────────

/** 직계 하위 중 묶음(아래에 사건이 있거나 묶음 종류) 하나 — 그 묶음과 그 아래 전부 */
export interface OverviewGroup {
  /** 묶음 사건 자신의 id */
  id: string
  title: string
  /** 묶음 순번(0부터) — 색을 고른다 */
  index: number
  /** 묶음 아래 사건 id(묶음 자신 제외, 손자 이하 포함) */
  memberIds: string[]
  /** 묶음 자신과 아래 전부가 덮는 축 범위 — 날짜가 하나도 없으면 null */
  span: { from: number; to: number } | null
  /** '1876.6 ~ 1877.2' */
  spanLabel: string | null
}

export interface OverviewGrouping {
  groups: OverviewGroup[]
  /** 사건 id → 속한 묶음 id(묶음 자신도 자기 묶음). 개별 사건은 없음 */
  groupIdOf: Map<string, string>
  /** 묶음에 안 든 직계 개별 사건 id */
  singleIds: string[]
}

/** 묶음 거르기 값 — 묶음 id, 또는 묶음에 안 든 개별 사건 */
export const SINGLES_GROUP_KEY = 'singles'

/**
 * 묶음별로 가른다 — 조망은 하위 전부를 한 판에 펼쳐서 '어느 묶음의 사건인가'가 들여쓰기·↳ 표기로만
 * 보였다(대동방위기: 20건 중 9건이 '제1차 세르비아-튀르크 전쟁' 아래). 직계 하위 중 아래에 사건이 있거나
 * 묶음 종류인 것을 묶음으로, 나머지 직계는 개별로 센다. 순서는 간트 순(트리 순)이다.
 */
export function collectionGroups(
  ordered: EventOverviewNode[],
  gantt: GanttLayout,
): OverviewGrouping {
  const byParent = new Map<string, EventOverviewNode[]>()
  for (const node of ordered) {
    if (!node.parentEventId) continue
    byParent.set(node.parentEventId, [...(byParent.get(node.parentEventId) ?? []), node])
  }
  const rowById = new Map(gantt.rows.map((row) => [row.node.id, row]))
  const subtree = (id: string): string[] =>
    (byParent.get(id) ?? []).flatMap((child) => [child.id, ...subtree(child.id)])
  const groups: OverviewGroup[] = []
  const groupIdOf = new Map<string, string>()
  const singleIds: string[] = []
  for (const node of ordered) {
    if (node.depth !== 1) continue
    const memberIds = subtree(node.id)
    if (memberIds.length === 0 && node.kind !== 'COLLECTION') {
      singleIds.push(node.id)
      continue
    }
    const spans = [node.id, ...memberIds]
      .map((id) => rowById.get(id))
      .filter((row): row is GanttRow => row !== undefined)
    const span =
      spans.length > 0
        ? { from: Math.min(...spans.map((row) => row.from)), to: Math.max(...spans.map((row) => row.to)) }
        : null
    groups.push({
      id: node.id,
      title: node.title,
      index: groups.length,
      memberIds,
      span,
      spanLabel: span ? spanMonthsLabel(span.from, span.to) : null,
    })
    groupIdOf.set(node.id, node.id)
    for (const id of memberIds) groupIdOf.set(id, node.id)
  }
  return { groups, groupIdOf, singleIds }
}

/** '1876.6 ~ 1877.2' — 같은 달이면 한 번 */
function spanMonthsLabel(from: number, to: number): string {
  const start = monthLabel(from)
  // 끝은 마지막 순간이라 하루 당겨 그 달로 읽는다
  const end = monthLabel(Math.max(from, to - DAY))
  return start === end ? start : `${start} ~ ${end}`
}

/** 묶음 거르기에 걸리는 사건인가 */
export function inGroupFilter(grouping: OverviewGrouping, id: string, groupKey: string): boolean {
  const groupId = grouping.groupIdOf.get(id)
  return groupKey === SINGLES_GROUP_KEY ? groupId === undefined : groupId === groupKey
}

/**
 * 연속한 같은 묶음 구간 — 매트릭스 머리 줄·점검표 묶음 머리가 쓴다.
 * 날짜 없는 사건은 순서 끝에 모여 같은 묶음이 두 번 나올 수 있다(그대로 두 구간).
 */
export function groupRuns(
  ids: string[],
  grouping: OverviewGrouping,
): Array<{ groupId: string | null; start: number; length: number }> {
  const runs: Array<{ groupId: string | null; start: number; length: number }> = []
  ids.forEach((id, index) => {
    const groupId = grouping.groupIdOf.get(id) ?? null
    const last = runs[runs.length - 1]
    if (last && last.groupId === groupId) last.length += 1
    else runs.push({ groupId, start: index, length: 1 })
  })
  return runs
}

// ─── 참여국 ────────────────────────────────────────────────────────────────

/**
 * 배역의 시각 분류 — 12종을 색 12개로 그리면 읽히지 않는다. 넷으로 접는다.
 * lead=주도, target=대상·피해·적대, statehood=건국·멸망, neutral=그 밖의 관여.
 */
export type RoleTone = 'lead' | 'target' | 'statehood' | 'neutral'

export function roleTone(role: string | null | undefined): RoleTone {
  if (role === 'INITIATOR') return 'lead'
  if (role === 'TARGET' || role === 'VICTIM' || role === 'ADVERSARY') return 'target'
  if (role === 'FOUNDED' || role === 'DISSOLVED') return 'statehood'
  return 'neutral'
}

export interface MatrixCountry {
  key: string
  name: string
  flagEmoji: string | null
  kind: EventOverviewCountry['kind']
  /** 하위 사건 몇 건에 나오나 */
  eventCount: number
  /** 상위 사건 자신에도 참여국으로 걸려 있나 */
  inRoot: boolean
  /** 상위 사건 자신에서의 배역 */
  rootRole: string | null
  /** 하위 사건 id → 배역 */
  roleByEvent: Map<string, string | null>
}

/** 국가 × 하위 사건 — 많이 나오는 나라부터 */
export function buildCountryMatrix(
  root: EventOverviewNode,
  descendants: EventOverviewNode[],
): MatrixCountry[] {
  const byKey = new Map<string, MatrixCountry>()
  const ensure = (country: EventOverviewCountry) => {
    let entry = byKey.get(country.key)
    if (!entry) {
      entry = {
        key: country.key,
        name: country.name,
        flagEmoji: country.flagEmoji ?? null,
        kind: country.kind,
        eventCount: 0,
        inRoot: false,
        rootRole: null,
        roleByEvent: new Map(),
      }
      byKey.set(country.key, entry)
    }
    return entry
  }
  for (const country of root.countries) {
    const entry = ensure(country)
    entry.inRoot = true
    entry.rootRole = country.role ?? null
  }
  for (const node of descendants) {
    for (const country of node.countries) {
      const entry = ensure(country)
      if (!entry.roleByEvent.has(node.id)) entry.eventCount += 1
      entry.roleByEvent.set(node.id, country.role ?? null)
    }
  }
  return [...byKey.values()].sort(
    (left, right) =>
      right.eventCount - left.eventCount ||
      Number(right.inRoot) - Number(left.inRoot) ||
      left.name.localeCompare(right.name),
  )
}

export interface MissingRootCountry {
  key: string
  id: string
  kind: EventOverviewCountry['kind']
  name: string
  /** 하위 사건 몇 건에 나오나 */
  eventCount: number
}

/**
 * 하위 사건에는 나오는데 상위 사건 자신엔 걸리지 않은 나라 — 1차대전은 상위 0개국·하위 6개국이라
 * 국가 대시보드·나라별 사건 목록에서 '1차세계대전'이 어느 나라에도 잡히지 않았다.
 * 많이 나오는 나라부터.
 */
export function missingRootCountries(
  root: EventOverviewNode,
  descendants: EventOverviewNode[],
): MissingRootCountry[] {
  const inRoot = new Set(root.countries.map((country) => country.key))
  const byKey = new Map<string, MissingRootCountry>()
  for (const node of descendants) {
    const seen = new Set<string>()
    for (const country of node.countries) {
      if (inRoot.has(country.key) || seen.has(country.key)) continue
      seen.add(country.key)
      const entry = byKey.get(country.key) ?? {
        key: country.key,
        id: country.id,
        kind: country.kind,
        name: country.name,
        eventCount: 0,
      }
      entry.eventCount += 1
      byKey.set(country.key, entry)
    }
  }
  return [...byKey.values()].sort(
    (left, right) => right.eventCount - left.eventCount || left.name.localeCompare(right.name),
  )
}

/**
 * 상위 사건 참여국 PUT 본문 — 서버는 자연키 병합(목록에 없는 줄은 삭제, 생략한 필드는 유지)이다.
 * 그래서 기존 줄은 **키만** 보내 배역·설명·가담 시점을 하나도 건드리지 않고, 새 나라는 '참여국'으로.
 *
 * ⚠️ 조망의 상위 참여국에는 사건 본체의 역사국가 칸에서 합류한 줄(배역 null)이 섞일 수 있다
 * (상세 응답과 같은 규칙). 그건 관계표의 줄이 아니라 보내면 새 줄이 생기므로 뺀다 — 실제 줄은
 * 배역이 늘 있다.
 */
export function rootCountriesPayload(
  root: EventOverviewNode,
  adding: MissingRootCountry[],
): Array<{ countryId?: string; historicalCountryId?: string; role?: 'PARTICIPANT' }> {
  const keyOf = (kind: EventOverviewCountry['kind'], id: string) =>
    kind === 'modern' ? { countryId: id } : { historicalCountryId: id }
  return [
    ...root.countries
      .filter((country) => country.role != null)
      .map((country) => keyOf(country.kind, country.id)),
    ...adding.map((country) => ({ ...keyOf(country.kind, country.id), role: 'PARTICIPANT' as const })),
  ]
}

export const roleLabel = (role: string | null | undefined, eventType?: string | null) =>
  eventCountryRoleLabel(role, eventType) ?? '관여'

export interface WarDeclarationEventItem {
  /** 고유 행 키 — 정본 WarDeclaration은 `wd:<id>`, 미백필 하위 사건은 `ev:<id>` */
  rowKey?: string
  /** 연결된 보조 사건(Event) id — 순수 국가 원장 기록(사건 미연결)이면 빈 문자열 */
  eventId: string
  title: string
  dateLabel: string
  sortKey: number
  initiators: EventOverviewCountry[]
  targets: EventOverviewCountry[]
  others: EventOverviewCountry[]
  casusBelli?: string | null
  chamberVoteLabel?: string | null
}

export interface WarParticipationMilestone {
  key: string
  country: EventOverviewCountry
  kind: 'join' | 'withdraw'
  dateLabel: string
  sortKey: number
  reason: string | null
  sideName: string | null
}

export interface WarDeclarationFlow {
  declarations: WarDeclarationEventItem[]
  milestones: WarParticipationMilestone[]
}

function structuredPointSortKey(point: {
  era: 'BC' | 'AD'
  year: number
  month?: number | null
  day?: number | null
}): number {
  const astroYear = point.era === 'BC' ? -(point.year - 1) : point.year
  const monthPart = ((point.month ?? 1) - 1) / 12
  const dayPart = ((point.day ?? 1) - 1) * DAY
  return astroYear + monthPart + dayPart
}

function formatStructuredPointLabel(point: {
  era: 'BC' | 'AD'
  year: number
  month?: number | null
  day?: number | null
}): string {
  const yearText = point.era === 'BC' ? `기원전 ${point.year}` : String(point.year)
  if (point.month && point.day) return `${yearText}.${point.month}.${point.day}`
  if (point.month) return `${yearText}.${point.month}`
  return `${yearText}년`
}

export interface CanonicalOverviewWarDeclaration {
  id: string
  kind: string
  displayTitle: string
  casusBelli: string | null
  declaredEra: 'BC' | 'AD' | null
  declaredYear: number | null
  declaredMonth: number | null
  declaredDay: number | null
  declaredPrecision: string | null
  declaringCountry: {
    key: string
    id: string
    kind: 'modern' | 'historical'
    name: string
    flagEmoji: string | null
  } | null
  targetCountry: {
    key: string
    id: string
    kind: 'modern' | 'historical'
    name: string
    flagEmoji: string | null
  } | null
  approvedChamberName: string | null
  yeas: number | null
  nays: number | null
  warEventId: string | null
  narrativeEventId: string | null
}

/**
 * 전쟁 내 국가 선전포고·개전 정본(WarDeclaration) + 미연결 WAR_DECLARATION 하위 사건 흐름 및 상위 전쟁 참전·이탈 집계.
 * 사건 문서(Event)를 따로 만들지 않고 국가 원장에만 등록한 선전포고도 시간순 도미노에 온전히 포함하며,
 * 보조 사건(narrativeEventId)이 연결된 정본은 해당 하위 사건과 중복되지 않게 병합한다.
 */
export function buildWarDeclarationFlow(
  root: EventOverviewNode,
  descendants: EventOverviewNode[],
  canonicalWarDeclarations: CanonicalOverviewWarDeclaration[] = [],
): WarDeclarationFlow {
  const coveredNarrativeEventIds = new Set<string>()
  const canonicalItems: WarDeclarationEventItem[] = canonicalWarDeclarations.map(
    (wd) => {
      if (wd.narrativeEventId) coveredNarrativeEventIds.add(wd.narrativeEventId)
      const hasDate = wd.declaredYear != null
      const point = hasDate
        ? {
            era: wd.declaredEra ?? 'AD',
            year: wd.declaredYear!,
            month:
              wd.declaredPrecision === 'year' ? null : (wd.declaredMonth ?? null),
            day:
              wd.declaredPrecision === 'year' || wd.declaredPrecision === 'month'
                ? null
                : (wd.declaredDay ?? null),
          }
        : null
      const dateLabel = point ? formatStructuredPointLabel(point) : '날짜 미상'
      const sortKey = point ? structuredPointSortKey(point) : Infinity
      const toOverviewCountry = (
        c: CanonicalOverviewWarDeclaration['declaringCountry'],
        role: string,
      ): EventOverviewCountry[] =>
        c
          ? [
              {
                key: c.key,
                id: c.id,
                kind: c.kind,
                name: c.name,
                flagEmoji: c.flagEmoji,
                role,
                sideId: null,
              },
            ]
          : []
      const chamberVoteLabel = wd.approvedChamberName
        ? wd.yeas != null && wd.nays != null
          ? `${wd.approvedChamberName} (${wd.yeas}:${wd.nays})`
          : wd.approvedChamberName
        : null
      return {
        rowKey: `wd:${wd.id}`,
        eventId: wd.narrativeEventId ?? '',
        title: wd.displayTitle,
        dateLabel,
        sortKey,
        initiators: toOverviewCountry(wd.declaringCountry, 'INITIATOR'),
        targets: toOverviewCountry(wd.targetCountry, 'TARGET'),
        others: [],
        casusBelli: wd.casusBelli ?? null,
        chamberVoteLabel,
      }
    },
  )

  const legacyEventItems: WarDeclarationEventItem[] = descendants
    .filter(
      (node) =>
        node.type === 'WAR_DECLARATION' && !coveredNarrativeEventIds.has(node.id),
    )
    .map((node) => {
      const effective = withEffectivePrecision(node)
      const span = toAxisSpan(effective)
      const dateLabel = formatSpanLabel(effective) || '날짜 미상'
      const sortKey = span?.from ?? Infinity
      const initiators = node.countries.filter((country) => country.role === 'INITIATOR')
      const targets = node.countries.filter((country) => country.role === 'TARGET')
      const others = node.countries.filter(
        (country) => country.role !== 'INITIATOR' && country.role !== 'TARGET',
      )
      return {
        rowKey: `ev:${node.id}`,
        eventId: node.id,
        title: node.title,
        dateLabel,
        sortKey,
        initiators,
        targets,
        others,
      }
    })

  const declarations: WarDeclarationEventItem[] = [
    ...canonicalItems,
    ...legacyEventItems,
  ].sort(
    (left, right) =>
      left.sortKey - right.sortKey || left.title.localeCompare(right.title),
  )

  const sideNameById = new Map(root.sides.map((side) => [side.id, side.name]))
  const milestones: WarParticipationMilestone[] = []

  for (const country of root.countries) {
    const sideName = country.sideId ? (sideNameById.get(country.sideId) ?? null) : null
    if (country.join) {
      milestones.push({
        key: `${country.key}:join`,
        country,
        kind: 'join',
        dateLabel: formatStructuredPointLabel(country.join),
        sortKey: structuredPointSortKey(country.join),
        reason: country.joinReason?.trim() || country.roleDescription?.trim() || null,
        sideName,
      })
    }
    if (country.withdraw) {
      milestones.push({
        key: `${country.key}:withdraw`,
        country,
        kind: 'withdraw',
        dateLabel: formatStructuredPointLabel(country.withdraw),
        sortKey: structuredPointSortKey(country.withdraw),
        reason: country.withdrawReason?.trim() || null,
        sideName,
      })
    }
  }

  milestones.sort(
    (left, right) =>
      left.sortKey - right.sortKey ||
      (left.kind === right.kind ? 0 : left.kind === 'join' ? -1 : 1) ||
      left.country.name.localeCompare(right.country.name),
  )

  return { declarations, milestones }
}

// ─── 분포 ──────────────────────────────────────────────────────────────────

/** 분포·거르기에서 '세부 없음'의 키 — URL(?type=NONE)에 그대로 실린다 */
export const NO_SUBTYPE_KEY = 'NONE'

/** 하위 사건의 세부 키 — 없으면 NO_SUBTYPE_KEY */
export const subtypeKeyOf = (node: Pick<EventOverviewNode, 'type'>): string =>
  eventTypeDef(node.type)?.key ?? NO_SUBTYPE_KEY

export interface CountBar {
  /** 거르기 키 — 세부 분야(EventType). 세부 없음은 NO_SUBTYPE_KEY */
  key: string
  label: string
  count: number
  /** 이 세부를 가진 하위 사건들에서 가장 많은 분야(키) — 막대 색(분야 팔레트 한 벌만 쓴다) */
  domain: string | null
}

/**
 * 하위 사건의 **세부 분야** 분포 — 묶음이 무엇으로 이뤄졌나(전투 8 · 선언·통첩 2 · 조약 1).
 * 전쟁의 하위는 분야로는 거의 다 '군사'라 한 색이지만 세부로는 전투·회담·조약이 갈린다. 세부 없음은 키 NO_SUBTYPE_KEY.
 */
export function typeBreakdown(descendants: EventOverviewNode[]): CountBar[] {
  const counts = new Map<string, number>()
  const domains = new Map<string, Map<string, number>>()
  for (const node of descendants) {
    const key = subtypeKeyOf(node)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    const domain = node.domain
    const byDomain = domains.get(key) ?? new Map<string, number>()
    byDomain.set(domain, (byDomain.get(domain) ?? 0) + 1)
    domains.set(key, byDomain)
  }
  const dominant = (key: string) =>
    [...(domains.get(key) ?? [])].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null
  return [...counts]
    .map(([key, count]) => ({ key, label: eventTypeDef(key)?.label ?? '세부 없음', count, domain: dominant(key) }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label))
}

export interface TimeBin {
  label: string
  /** 칸의 축 범위 [from, to) — 막대를 눌러 그 시기로 거를 때 쓴다 */
  from: number
  to: number
  /** 이 칸에서 **시작한** 하위 수 */
  started: number
  /** 이 칸에 **진행 중이던** 하위 수(시작 포함) */
  active: number
  /** 거르기가 걸렸을 때 — 걸린 사건만 센 같은 두 값. 걸리지 않았으면 위와 같다 */
  matchedStarted: number
  matchedActive: number
}

/**
 * 시기별 밀도 — 칸마다 '진행 중'과 '새로 시작'을 함께 센다.
 *
 * 시작만 세면 25년짜리 차관 사건(1888~1914)도 1888년 한 칸에 잡혀, 1900년대가 비어 보였다.
 * 칸 단위는 하위가 펼쳐진 전체 범위(가장 이른 시작 ~ 가장 늦은 끝)에 맞춘다
 * (4개월 이하 주, 2년 이하 월, 6년 이하 분기, 40년 이하 연, 400년 이하 10년, 그 위 100년). 주 단위가 없을 땐
 * 7월 위기처럼 석 달에 몰린 묶음이 막대 3개짜리였다(간트는 주 눈금까지 내려간다).
 *
 * `visibleIds`를 주면 걸린 사건만 센 값(matched*)도 함께 — 화면은 전체를 옅은 윤곽으로, 걸린 것을 진하게 겹친다.
 */
export function timeHistogram(gantt: GanttLayout, visibleIds: Set<string> | null = null): TimeBin[] {
  if (gantt.rows.length === 0) return []
  const from = Math.min(...gantt.rows.map((row) => row.from))
  // 끝은 '마지막 순간'이 아니라 마지막 칸 안에 들도록 하루 당겨 잡는다(월 정밀도 9월 = 10월 1일 0시까지)
  const to = Math.max(...gantt.rows.map((row) => Math.max(row.from, row.to - DAY)))
  const span = to - from
  // 2~6년은 분기 — 연 단위면 3년짜리 대동방위기가 막대 4개뿐이라 1876년 여름의 몰림이 한 칸에 뭉갰다
  const unit =
    span <= 1 / 3 ? WEEK : span <= 2 ? 1 / 12 : span <= 6 ? 1 / 4 : span <= 40 ? 1 : span <= 400 ? 10 : 100
  const start = Math.floor(from / unit + 1e-9) * unit
  const binCount = Math.max(1, Math.floor((to - start) / unit + 1e-9) + 1)
  const bins: TimeBin[] = Array.from({ length: binCount }, (_, index) => ({
    label: binLabel(start + index * unit, unit),
    from: start + index * unit,
    to: start + (index + 1) * unit,
    started: 0,
    active: 0,
    matchedStarted: 0,
    matchedActive: 0,
  }))
  const indexOf = (value: number) =>
    Math.min(binCount - 1, Math.max(0, Math.floor((value - start) / unit + 1e-9)))
  for (const row of gantt.rows) {
    const matched = !visibleIds || visibleIds.has(row.node.id)
    bins[indexOf(row.from)].started += 1
    if (matched) bins[indexOf(row.from)].matchedStarted += 1
    const last = indexOf(Math.max(row.from, row.to - DAY))
    for (let index = indexOf(row.from); index <= last; index += 1) {
      bins[index].active += 1
      if (matched) bins[index].matchedActive += 1
    }
  }
  return bins
}

/** 시기 거르기 — URL `?when=<from>_<to>`(축 값, 소수 넷째 자리) */
export interface PeriodFilter {
  from: number
  to: number
}

export const periodParam = (period: PeriodFilter) =>
  `${period.from.toFixed(4)}_${period.to.toFixed(4)}`

export function parsePeriodParam(raw: string | null): PeriodFilter | null {
  if (!raw) return null
  const [from, to] = raw.split('_').map(Number)
  return Number.isFinite(from) && Number.isFinite(to) && to > from ? { from, to } : null
}

/** 이 사건이 그 시기에 걸쳐 있었나 — 진행 중 막대와 같은 규칙(끝은 하루 당겨 잡는다) */
export const overlapsPeriod = (row: Pick<GanttRow, 'from' | 'to'>, period: PeriodFilter) =>
  row.from < period.to - 1e-9 && Math.max(row.from, row.to - DAY) >= period.from - 1e-9

function binLabel(value: number, unit: number): string {
  const yearFloor = Math.floor(value + 1e-9)
  const signed = yearFloor <= 0 ? yearFloor - 1 : yearFloor
  const year = signed < 0 ? `기원전 ${-signed}` : String(signed)
  if (unit < 1 / 12) {
    // 주 단위 — 칸이 시작하는 날(월.일). 윤년 오차(하루 안팎)는 라벨에서 무시한다
    const date = new Date(Date.UTC(2001, 0, 1 + Math.floor((value - yearFloor) * 365.25)))
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`
  }
  if (unit === 1 / 4) return `${year}년 ${Math.round((value - yearFloor) * 4) + 1}분기`
  if (unit < 1) return `${year}.${Math.round((value - yearFloor) * 12) + 1}`
  if (unit === 1) return year
  return `${year}~`
}

// ─── 인물·진영·수치 ────────────────────────────────────────────────────────

export interface PersonAggregate {
  person: EventOverviewPerson
  events: Array<{
    id: string
    title: string
    role: string | null
    deathAtEvent?: NonNullable<EventOverviewPerson['deathAtEvent']> | null
  }>
  /** 하위(또는 루트) 사건 중 사건에 의해 사망(violent !== false)한 기록 */
  causalDeath?: {
    eventId: string
    eventTitle: string
    label: string
    dateLabel: string | null
    cause: string | null
  } | null
}

/** 하위(와 상위) 사건에 걸친 인물 — 많이 나오는 사람부터 */
export function aggregatePersons(nodes: EventOverviewNode[]): PersonAggregate[] {
  const byId = new Map<string, PersonAggregate>()
  for (const node of nodes) {
    for (const person of node.persons) {
      const entry = byId.get(person.personId) ?? {
        person,
        events: [],
        causalDeath: null,
      }
      const death = person.deathAtEvent ?? null
      const existingEvent = entry.events.find((event) => event.id === node.id)
      if (!existingEvent) {
        entry.events.push({
          id: node.id,
          title: node.title,
          role: person.role ?? null,
          deathAtEvent: death,
        })
      } else if (!existingEvent.deathAtEvent && death) {
        existingEvent.deathAtEvent = death
      }
      if (!entry.causalDeath && death && death.violent !== false) {
        entry.causalDeath = {
          eventId: node.id,
          eventTitle: node.title,
          label: death.label,
          dateLabel: death.dateLabel,
          cause: death.cause,
        }
      }
      byId.set(person.personId, entry)
    }
  }
  return [...byId.values()].sort((left, right) => right.events.length - left.events.length)
}

export interface MilitaryUnitAggregate {
  militaryUnitId: string
  name: string
  unitType: string | null
  branch: string | null
  sideName: string
  sideColor: string | null
  events: Array<{
    id: string
    title: string
    role: string | null
    sideName: string
    outcome: string | null
  }>
}

/** 하위(와 상위) 사건에 걸친 참전 군사 부대 — 많이 나온 부대부터 */
export function aggregateMilitaryUnits(nodes: EventOverviewNode[]): MilitaryUnitAggregate[] {
  const byUnitId = new Map<string, MilitaryUnitAggregate>()
  for (const node of nodes) {
    for (const side of node.sides ?? []) {
      const extSide = side as typeof side & {
        outcome?: string | null
        deployedUnits?: Array<{
          id: string
          militaryUnitId: string
          name: string
          unitType: string | null
          branch: string | null
          role: string | null
        }>
      }
      for (const deployed of extSide.deployedUnits ?? []) {
        let entry = byUnitId.get(deployed.militaryUnitId)
        if (!entry) {
          entry = {
            militaryUnitId: deployed.militaryUnitId,
            name: deployed.name,
            unitType: deployed.unitType,
            branch: deployed.branch,
            sideName: side.name,
            sideColor: side.color,
            events: [],
          }
          byUnitId.set(deployed.militaryUnitId, entry)
        }
        if (!entry.events.some((ev) => ev.id === node.id)) {
          entry.events.push({
            id: node.id,
            title: node.title,
            role: deployed.role,
            sideName: side.name,
            outcome: extSide.outcome ?? null,
          })
        }
      }
    }
  }
  return [...byUnitId.values()].sort(
    (left, right) =>
      right.events.length - left.events.length || left.name.localeCompare(right.name),
  )
}

export interface ContextLinkAggregate {
  key: string
  entityKind:
    | 'LAW'
    | 'SOCIAL_PHENOMENON'
    | 'NATURAL_FEATURE'
    | 'INFRASTRUCTURE'
    | 'CLIMATE'
    | 'RESOURCE'
    | 'COMPANY_FACILITY'
  entityName: string
  events: Array<{
    id: string
    title: string
    role: string
    sideName: string | null
    description: string | null
  }>
}

/** 하위(와 상위) 사건에 걸친 7대 도메인 맥락 연결 — 많이 나온 항목부터 */
export function aggregateContextLinks(nodes: EventOverviewNode[]): ContextLinkAggregate[] {
  const byKey = new Map<string, ContextLinkAggregate>()
  for (const node of nodes) {
    for (const link of node.contextLinks ?? []) {
      const key = `${link.entityKind}:${link.entityName}`
      let entry = byKey.get(key)
      if (!entry) {
        entry = {
          key,
          entityKind: link.entityKind,
          entityName: link.entityName,
          events: [],
        }
        byKey.set(key, entry)
      }
      if (!entry.events.some((ev) => ev.id === node.id && ev.role === link.role)) {
        entry.events.push({
          id: node.id,
          title: node.title,
          role: link.role,
          sideName: link.sideName,
          description: link.description,
        })
      }
    }
  }
  return [...byKey.values()].sort(
    (left, right) =>
      right.events.length - left.events.length || left.entityName.localeCompare(right.entityName),
  )
}

export interface DeployedWeaponAggregate {
  key: string
  assetKind: 'WEAPON' | 'GROUND_VEHICLE' | 'AIRCRAFT' | 'NAVAL_VESSEL'
  assetName: string
  sideName: string
  sideColor: string | null
  events: Array<{
    id: string
    title: string
    quantity: number | null
    note: string | null
  }>
}

/** 하위(와 상위) 사건에 걸친 투입 병기·장비 — 많이 나온 병기부터 */
export function aggregateDeployedWeapons(nodes: EventOverviewNode[]): DeployedWeaponAggregate[] {
  const byKey = new Map<string, DeployedWeaponAggregate>()
  for (const node of nodes) {
    for (const side of node.sides ?? []) {
      for (const weapon of side.deployedWeapons ?? []) {
        const key = `${weapon.assetKind}:${weapon.assetName}:${side.name}`
        let entry = byKey.get(key)
        if (!entry) {
          entry = {
            key,
            assetKind: weapon.assetKind,
            assetName: weapon.assetName,
            sideName: side.name,
            sideColor: side.color,
            events: [],
          }
          byKey.set(key, entry)
        }
        if (!entry.events.some((ev) => ev.id === node.id)) {
          entry.events.push({
            id: node.id,
            title: node.title,
            quantity: weapon.quantity,
            note: weapon.note,
          })
        }
      }
    }
  }
  return [...byKey.values()].sort(
    (left, right) =>
      right.events.length - left.events.length || left.assetName.localeCompare(right.assetName),
  )
}

export interface MetricRow {
  eventId: string
  eventTitle: string
  metricName: string
  /** 누구의 수치인가 — 진영 이름 · 참여국 이름 · 부대 이름 · 사건 전체면 null */
  subject: string | null
  subjectKind: 'EVENT' | 'SIDE' | 'PARTICIPANT' | 'UNIT'
  /** 단위까지 붙인 표기 — 진영·수치 탭과 같은 포매터('약 13.9만명', '약 1.8만~2만명', '1,000명 이상') */
  display: string
}

const numberFormat = new Intl.NumberFormat('ko-KR')

export function metricRows(nodes: EventOverviewNode[]): MetricRow[] {
  const rows: MetricRow[] = []
  for (const node of nodes) {
    for (const metric of node.metrics) {
      const raw = (value: number | null) => (value == null ? null : String(value))
      /* 옛 API 빌드는 scope·atLeast를 싣지 않는다 — 그땐 사건 전체 수치 */
      const scoped = metric as typeof metric & {
        atLeast?: boolean
        scope?: MetricRow['subjectKind']
        scopeLabel?: string | null
      }
      const display = formatObservationValue({
        value: raw(metric.value),
        low: raw(metric.low),
        high: raw(metric.high),
        approx: metric.approx,
        atLeast: scoped.atLeast ?? false,
        metric: { unit: metric.unit, valueKind: 'NUMBER' },
        currency: null,
      } as unknown as Parameters<typeof formatObservationValue>[0])
      rows.push({
        eventId: node.id,
        eventTitle: node.title,
        metricName: metric.metricName,
        subject: scoped.scopeLabel ?? null,
        subjectKind: scoped.scope ?? 'EVENT',
        display: display || '—',
      })
    }
  }
  return rows
}

// ─── 기록 점검 ─────────────────────────────────────────────────────────────

export type CheckKey =
  | 'date'
  | 'description'
  | 'countries'
  | 'persons'
  | 'sections'
  | 'background'
  | 'aftermath'
  | 'images'
  | 'sides'
  | 'metrics'

export const CHECK_COLUMNS: ReadonlyArray<{ key: CheckKey; label: string; hint: string }> = [
  { key: 'date', label: '날짜', hint: '시작일 — 일 단위까지 알면 채움, 연·월만이면 부분' },
  { key: 'description', label: '개요', hint: '한 줄 설명' },
  { key: 'countries', label: '참여국', hint: '참여국 1개 이상' },
  { key: 'persons', label: '인물', hint: '참여 인물 1명 이상' },
  { key: 'sections', label: '본문', hint: '배경·전개·여파 번호 단락 1개 이상' },
  { key: 'background', label: '배경', hint: '배경 요약' },
  { key: 'aftermath', label: '여파', hint: '여파 요약' },
  { key: 'images', label: '이미지', hint: '이미지 1장 이상' },
  { key: 'sides', label: '진영', hint: '교전 양측 — 전쟁·전투·봉기에서만' },
  { key: 'metrics', label: '수치', hint: '세부·분야가 권하는 측정값 1개 이상' },
]

/**
 * 빈 칸을 채우러 갈 자리 — 사건 문서의 섹션 앵커(상세가 #해시로 그 탭을 열고 스크롤한다).
 * '' = 문서 맨 위(날짜·개요는 머리에서 고친다). 진영·수치는 모듈이 켜져 있어야 섹션이 있다 —
 * 없으면 모듈 탭이 열리고 거기서 켠다.
 */
export const CHECK_FILL_ANCHOR: Record<CheckKey, string> = {
  date: '',
  description: '',
  countries: 'actors',
  persons: 'actors',
  sections: 'narrative',
  background: 'background',
  aftermath: 'aftermath',
  images: 'appendix',
  sides: 'actors',
  metrics: 'module-metrics',
}

/** 채우러 가는 주소 — `/events/<id>/#background` */
export const checkFillHref = (detailPath: string, key: CheckKey) =>
  CHECK_FILL_ANCHOR[key] ? `${detailPath}#${CHECK_FILL_ANCHOR[key]}` : detailPath

/** full=채움, partial=일부(연·월 정밀도 날짜), empty=비어 있음, na=이 사건엔 해당 없음 */
export type CheckState = 'full' | 'partial' | 'empty' | 'na'

export function checkNode(node: EventOverviewNode): Record<CheckKey, CheckState> {
  const has = (value: boolean): CheckState => (value ? 'full' : 'empty')
  /**
   * 기록 칸은 **그 사건이 그 기록을 다루는지**로 가른다(레지스트리: 세부의 핵심·선택 + 분야가 권하는 선택).
   * 지수 마감에 '인물 없음', 최후통첩에 '사상자 없음'을 감점하면 충실도가 실제보다 나쁘게 읽혔다.
   * 다루지 않는 사건이어도 값이 있으면 채움으로 센다.
   */
  const byFacet = (facet: EventFacetKey, value: boolean): CheckState =>
    value ? 'full' : facetWeight(node.type, facet, node.domain) ? 'empty' : 'na'
  const { startPrecision } = effectiveRangePrecision(
    node.startDate,
    node.endDate,
    node.startDatePrecision,
    node.endDatePrecision,
  )
  const dateState: CheckState = !node.startDate
    ? 'empty'
    : startPrecision === 'year' || startPrecision === 'month'
      ? 'partial'
      : 'full'
  return {
    date: dateState,
    description: has(Boolean(node.description?.trim())),
    countries: byFacet('participants', node.countries.length > 0),
    persons: byFacet('persons', node.persons.length > 0),
    sections: has(node.sectionCount > 0),
    background: has(node.hasBackground),
    aftermath: has(node.hasAftermath),
    images: has(node.imageCount > 0),
    sides: byFacet('sides', node.sides.length > 0),
    metrics: byFacet('metrics', node.metrics.length > 0),
  }
}

/** 한 사건의 점수 — 해당 없음은 분모에서 뺀다. 부분은 반 칸 */
export function checkScore(checks: Record<CheckKey, CheckState>): {
  filled: number
  applicable: number
  pct: number
} {
  let filled = 0
  let applicable = 0
  for (const column of CHECK_COLUMNS) {
    const state = checks[column.key]
    if (state === 'na') continue
    applicable += 1
    filled += state === 'full' ? 1 : state === 'partial' ? 0.5 : 0
  }
  return { filled, applicable, pct: applicable === 0 ? 100 : Math.round((filled / applicable) * 100) }
}

/** 칸 단위 충실도(0~1) — 부분은 반으로, 해당 없음은 분모에서 뺀다 */
export function coverageRatio(nodes: EventOverviewNode[]): number {
  let filled = 0
  let applicable = 0
  for (const node of nodes) {
    const score = checkScore(checkNode(node))
    filled += score.filled
    applicable += score.applicable
  }
  return applicable === 0 ? 0 : filled / applicable
}

/** 열별로 그 칸이 해당하는 사건 수 — 빈 칸 비율의 분모 */
export function applicableCountByColumn(nodes: EventOverviewNode[]): Record<CheckKey, number> {
  const counts = Object.fromEntries(CHECK_COLUMNS.map((column) => [column.key, 0])) as Record<
    CheckKey,
    number
  >
  for (const node of nodes) {
    const checks = checkNode(node)
    for (const column of CHECK_COLUMNS) if (checks[column.key] !== 'na') counts[column.key] += 1
  }
  return counts
}

/** 열별로 비어 있는 하위 사건 수 — 점검표 머리글의 '빈 칸 N' */
export function emptyCountByColumn(nodes: EventOverviewNode[]): Record<CheckKey, number> {
  const counts = Object.fromEntries(CHECK_COLUMNS.map((column) => [column.key, 0])) as Record<
    CheckKey,
    number
  >
  for (const node of nodes) {
    const checks = checkNode(node)
    for (const column of CHECK_COLUMNS) if (checks[column.key] === 'empty') counts[column.key] += 1
  }
  return counts
}
