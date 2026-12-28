/**
 * 진영 시간 띠 — 나라마다 한 줄, 사건 기간 위에 '언제 어느 편이었나'를 진영 색 막대로.
 *
 * 한 나라가 편을 바꾸면(참여국 줄이 둘) 한 줄 안에 막대가 이어 붙고, 이음매에 '편 바꿈' 표지가 선다.
 * 가담이 비면 사건 시작부터, 이탈이 비면 사건 끝까지로 읽는다.
 */

export interface TimelinePoint {
  era: 'BC' | 'AD'
  year: number
  month?: number | null
  day?: number | null
}

export interface SideTimelineInputRow {
  /** 나라 신원 — `m:<id>` | `h:<id>` */
  key: string
  name: string
  flagEmoji?: string | null
  participantId: string | null
  sideId: string | null
  join?: TimelinePoint | null
  joinReason?: string | null
  withdraw?: TimelinePoint | null
  withdrawReason?: string | null
  /** 편을 바꿔 생긴 뒷줄인가 — 지우기 단추는 이 줄에만 */
  isSwitch?: boolean
}

export interface SideTimelineSegment {
  participantId: string | null
  sideId: string
  sideName: string
  color: string
  from: number
  to: number
  /** 0~100 (%) */
  left: number
  width: number
  fromLabel: string
  toLabel: string
  joinReason: string | null
  withdrawReason: string | null
  isSwitch: boolean
  /** 앞 막대와 다른 진영으로 이어지는가 — 이음매 표지 */
  switchedFromPrevious: boolean
}

export interface SideTimelineLane {
  key: string
  name: string
  flagEmoji: string | null
  segments: SideTimelineSegment[]
  switched: boolean
}

export interface SideTimeline {
  start: number
  end: number
  startLabel: string
  endLabel: string
  ticks: Array<{ value: number; left: number; label: string }>
  lanes: SideTimelineLane[]
  switchCount: number
  /**
   * 띠가 진영 카드 이상을 말하는가 — 편을 바꾼 나라가 있거나, 사건 기간과 다르게 들고 난 나라가 있을 때.
   * 모두가 처음부터 끝까지 같은 편이면 막대가 다 같은 길이라 진영 카드를 한 번 더 그릴 뿐이다.
   */
  informative: boolean
}

/** 시점 → 부호 있는 소수 연도. BC 44 = -44 (표시 축이라 0년 문제는 무시한다) */
export function pointToValue(point: TimelinePoint): number {
  const signed = point.era === 'BC' ? -point.year : point.year
  const month = point.month ?? 1
  const day = point.day ?? 1
  return signed + (month - 1) / 12 + (day - 1) / 365
}

/** 사건 날짜 문자열('1939-09-01', ISO, BC는 '-0044-03-15') → 소수 연도 */
export function eventDateToValue(
  raw: string | null | undefined,
  precision?: string | null,
  asEnd = false,
): number | null {
  if (!raw) return null
  const match = raw.match(/^(-)?(\d{1,6})-(\d{2})(?:-(\d{2}))?/)
  if (!match) return null
  const year = Number(match[2])
  if (!Number.isFinite(year) || year === 0) return null
  const era: 'BC' | 'AD' = match[1] ? 'BC' : 'AD'
  if (precision === 'year') return pointToValue({ era, year }) + (asEnd ? 1 : 0)
  const month = Number(match[3])
  if (precision === 'month') return pointToValue({ era, year, month }) + (asEnd ? 1 / 12 : 0)
  const day = match[4] ? Number(match[4]) : 1
  return pointToValue({ era, year, month, day })
}

export function valueLabel(value: number): string {
  const year = Math.floor(value)
  const month = Math.floor((value - year) * 12 + 1e-6) + 1
  const yearLabel = year < 0 ? `기원전 ${-year}` : String(year)
  return month > 1 ? `${yearLabel}.${month}` : yearLabel
}

function pointLabel(point: TimelinePoint): string {
  const year = point.era === 'BC' ? `기원전 ${point.year}` : String(point.year)
  if (point.month && point.day) return `${year}.${point.month}.${point.day}`
  return point.month ? `${year}.${point.month}` : year
}

const TICK_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]

function buildTicks(start: number, end: number): Array<{ value: number; label: string }> {
  const span = end - start
  const step = TICK_STEPS.find((candidate) => span / candidate <= 7) ?? 1000
  const ticks: Array<{ value: number; label: string }> = []
  for (let value = Math.ceil(start / step) * step; value <= end + 1e-9; value += step) {
    ticks.push({ value, label: value < 0 ? `기원전 ${-value}` : String(value) })
  }
  return ticks
}

export function buildSideTimeline(input: {
  rows: ReadonlyArray<SideTimelineInputRow>
  sides: ReadonlyArray<{ id: string; name: string; color: string }>
  eventStart: number | null
  eventEnd: number | null
}): SideTimeline | null {
  const sideById = new Map(input.sides.map((side) => [side.id, side]))
  const rows = input.rows.filter((row) => row.sideId && sideById.has(row.sideId))
  if (rows.length === 0) return null

  const points = rows.flatMap((row) => [
    row.join ? pointToValue(row.join) : null,
    row.withdraw ? pointToValue(row.withdraw) : null,
  ]).filter((value): value is number => value != null)
  let start = input.eventStart ?? (points.length > 0 ? Math.min(...points) : null)
  let end = input.eventEnd ?? (points.length > 0 ? Math.max(...points) : null)
  if (start == null || end == null) return null
  start = Math.min(start, ...points)
  end = Math.max(end, ...points)
  if (end - start < 1 / 12) end = start + 1
  const span = end - start
  const pct = (value: number) => ((value - start!) / span) * 100

  const laneByKey = new Map<string, SideTimelineLane>()
  for (const row of rows) {
    const side = sideById.get(row.sideId!)!
    const from = row.join ? pointToValue(row.join) : start
    const to = row.withdraw ? pointToValue(row.withdraw) : end
    const segment: SideTimelineSegment = {
      participantId: row.participantId,
      sideId: side.id,
      sideName: side.name,
      color: side.color,
      from,
      to: Math.max(to, from),
      left: pct(from),
      width: Math.max(pct(Math.max(to, from)) - pct(from), 0.8),
      fromLabel: row.join ? pointLabel(row.join) : '처음부터',
      toLabel: row.withdraw ? pointLabel(row.withdraw) : '끝까지',
      joinReason: row.joinReason?.trim() || null,
      withdrawReason: row.withdrawReason?.trim() || null,
      isSwitch: Boolean(row.isSwitch),
      switchedFromPrevious: false,
    }
    const lane = laneByKey.get(row.key)
    if (lane) lane.segments.push(segment)
    else {
      laneByKey.set(row.key, {
        key: row.key,
        name: row.name,
        flagEmoji: row.flagEmoji ?? null,
        segments: [segment],
        switched: false,
      })
    }
  }

  let switchCount = 0
  const lanes = [...laneByKey.values()]
  for (const lane of lanes) {
    lane.segments.sort((left, right) => left.from - right.from)
    lane.segments.forEach((segment, index) => {
      const previous = lane.segments[index - 1]
      if (previous && previous.sideId !== segment.sideId) {
        segment.switchedFromPrevious = true
        lane.switched = true
        switchCount += 1
      }
    })
  }

  const edge = Math.max(span * 0.005, 1 / 365)
  const informative =
    switchCount > 0 ||
    lanes.some((lane) =>
      lane.segments.some((segment) => segment.from > start! + edge || segment.to < end! - edge),
    )

  return {
    informative,
    start,
    end,
    startLabel: valueLabel(start),
    endLabel: valueLabel(end),
    ticks: buildTicks(start, end).map((tick) => ({ ...tick, left: pct(tick.value) })),
    lanes,
    switchCount,
  }
}

/** 막대 하나의 설명 — 툴팁 */
export function segmentTip(lane: Pick<SideTimelineLane, 'name'>, segment: SideTimelineSegment): string {
  return [
    `${lane.name} — ${segment.sideName}`,
    `${segment.fromLabel} ~ ${segment.toLabel}`,
    segment.joinReason && `가담: ${segment.joinReason}`,
    segment.withdrawReason && `이탈: ${segment.withdrawReason}`,
  ]
    .filter(Boolean)
    .join('\n')
}
