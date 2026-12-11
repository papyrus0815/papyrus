/**
 * 민족 목록의 공통 시간축 — 모든 민족의 활동 시기를 한 축에 놓아 '언제 활동했나'를 한눈에 비교한다.
 */
const NICE_STEPS = [10, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000]

export interface TimeAxis {
  min: number
  max: number
  ticks: number[]
}

/** 활동 시기들로 축을 만든다 — 눈금은 4~7개, 끝은 눈금에 맞춰 넓힌다. 연도가 없으면 null */
export function buildTimeAxis(spans: Array<{ start: number | null; end: number | null }>): TimeAxis | null {
  const years = spans.flatMap((span) => [span.start, span.end]).filter((year): year is number => year != null)
  if (years.length === 0) return null
  let low = Math.min(...years)
  let high = Math.max(...years)
  if (high - low < 10) {
    low -= 5
    high += 5
  }
  const step = NICE_STEPS.find((candidate) => (high - low) / candidate <= 6) ?? NICE_STEPS[NICE_STEPS.length - 1]
  const min = Math.floor(low / step) * step
  const max = Math.ceil(high / step) * step
  const ticks: number[] = []
  for (let tick = min; tick <= max; tick += step) ticks.push(tick)
  return { min, max, ticks }
}

/** 축 위 위치(0~100%) */
export function axisPercent(axis: TimeAxis, year: number): number {
  if (axis.max === axis.min) return 0
  return Math.min(100, Math.max(0, ((year - axis.min) / (axis.max - axis.min)) * 100))
}

/** 눈금 이름 — 0은 '기원', 음수는 '전 N' (좁은 칸용) */
export function tickLabel(year: number): string {
  if (year === 0) return '기원'
  return year < 0 ? `전 ${-year}` : String(year)
}

export interface EthnicitySpan {
  start: number
  end: number
  /** 자기 연도가 없어 하위 민족 시기를 모은 것 */
  derived: boolean
}

/**
 * 민족별 활동 시기 — 자기 연도가 있으면 그것, 없으면 하위 민족(그 아래까지) 시기를 모은다.
 * 게르만족처럼 큰 갈래는 자기 기록이 없어도 갈래 전체의 시기가 보이게.
 */
export function spansWithDescendants(
  list: Array<{ id: string; parentId: string | null; spanStartYear?: number | null; spanEndYear?: number | null }>,
): Map<string, EthnicitySpan> {
  const childrenOf = new Map<string, string[]>()
  list.forEach((item) => {
    if (item.parentId) childrenOf.set(item.parentId, [...(childrenOf.get(item.parentId) ?? []), item.id])
  })
  const byId = new Map(list.map((item) => [item.id, item]))
  const result = new Map<string, EthnicitySpan>()
  const visiting = new Set<string>()

  const resolve = (id: string): EthnicitySpan | null => {
    if (result.has(id)) return result.get(id) ?? null
    if (visiting.has(id)) return null // 순환 방어
    visiting.add(id)
    const item = byId.get(id)
    let span: EthnicitySpan | null = null
    if (item && item.spanStartYear != null && item.spanEndYear != null) {
      span = { start: item.spanStartYear, end: item.spanEndYear, derived: false }
    } else {
      const childSpans = (childrenOf.get(id) ?? [])
        .map(resolve)
        .filter((childSpan): childSpan is EthnicitySpan => childSpan != null)
      if (childSpans.length > 0) {
        span = {
          start: Math.min(...childSpans.map((childSpan) => childSpan.start)),
          end: Math.max(...childSpans.map((childSpan) => childSpan.end)),
          derived: true,
        }
      }
    }
    visiting.delete(id)
    if (span) result.set(id, span)
    return span
  }
  list.forEach((item) => resolve(item.id))
  return result
}
