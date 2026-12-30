/**
 * 생애 축 계산 — 기록(재위·재임·학력·경력·수상)을 태어난 해에서 세상을 떠난 해까지의 축 위 자리로 바꾼다.
 * 연도는 천문 연도(기원전 N년 = 1 − N)의 소수로 다뤄 기원전·기원후를 그대로 뺄 수 있다.
 */

/** 축 위의 한 시점 — value는 연도의 소수, isExact는 월까지 아는지 */
export interface LifePoint {
  value: number
  isExact: boolean
  /** 추정 연도 */
  isApproximate?: boolean
}

export interface LifeBounds {
  birth: LifePoint | null
  death: LifePoint | null
  isAlive: boolean
}

/** 기록 하나의 기간. isPoint면 한 시점(수상) */
export interface LifeSpan {
  start: LifePoint | null
  end: LifePoint | null
  isPoint?: boolean
}

export interface LifeAxisRange extends LifeBounds {
  from: number
  to: number
}

/** 한쪽 끝만 알 때 축을 그릴 어림 길이 */
const ASSUMED_YEARS = 70

export function toLifePoint(
  era: string | null | undefined,
  year: number | null | undefined,
  month?: number | null,
  day?: number | null,
): LifePoint | null {
  if (year == null) return null
  const signedYear = era === 'BC' ? 1 - Math.abs(year) : year
  return {
    value: signedYear + ((month ?? 1) - 1) / 12 + ((day ?? 1) - 1) / 372,
    isExact: month != null,
  }
}

/** ISO 날짜('-000050-01-01' = 기원전 50년) → 시점. precision이 year면 월·일은 채움값이라 버린다 */
export function isoToLifePoint(
  iso: string | null | undefined,
  precision?: string | null,
  era?: string | null,
): LifePoint | null {
  const match = /^([+-]?)(\d+)-(\d{2})-(\d{2})/.exec(iso ?? '')
  if (!match) return null
  const isBc = match[1] === '-' || era === 'BC'
  const level = precision?.toLowerCase()
  return toLifePoint(
    isBc ? 'BC' : 'AD',
    Number(match[2]),
    level === 'year' ? null : Number(match[3]),
    level === 'year' || level === 'month' ? null : Number(match[4]),
  )
}

/** 인물 상세 응답에서 생몰 — 구조화 연도가 있으면 그것을, 없으면 날짜 문자열을 */
export function lifeBoundsOf(detail: unknown): LifeBounds {
  const person = (detail ?? {}) as {
    birthEra?: string | null
    birthYear?: number | null
    birthMonth?: number | null
    birthDay?: number | null
    birthDate?: string | null
    birthDatePrecision?: string | null
    deathEra?: string | null
    deathYear?: number | null
    deathMonth?: number | null
    deathDay?: number | null
    deathDate?: string | null
    deathDatePrecision?: string | null
    isAlive?: boolean | null
    isBirthDateApproximate?: boolean | null
    isDeathDateApproximate?: boolean | null
  }
  // 추정 연도의 월·일은 채움값이다
  const mark = (point: LifePoint | null, isApproximate: boolean | null | undefined) =>
    point && isApproximate ? { value: point.value, isExact: false, isApproximate: true } : point
  const birth =
    toLifePoint(person.birthEra, person.birthYear, person.birthMonth, person.birthDay) ??
    isoToLifePoint(person.birthDate, person.birthDatePrecision, person.birthEra)
  const death =
    toLifePoint(person.deathEra, person.deathYear, person.deathMonth, person.deathDay) ??
    isoToLifePoint(person.deathDate, person.deathDatePrecision, person.deathEra)
  return {
    birth: mark(birth, person.isBirthDateApproximate),
    death: mark(death, person.isDeathDateApproximate),
    isAlive: Boolean(person.isAlive) && !death,
  }
}

export function buildLifeAxis(
  life: LifeBounds,
  spans: ReadonlyArray<LifeSpan>,
  now: Date = new Date(),
): LifeAxisRange | null {
  const values = spans
    .flatMap((span) => [span.start, span.end])
    .concat(life.birth, life.death)
    .filter((point): point is LifePoint => point !== null)
    .map((point) => point.value)
  if (values.length === 0) return null
  if (life.isAlive) values.push(now.getFullYear() + now.getMonth() / 12)
  let from = Math.min(...values)
  let to = Math.max(...values)
  if (life.birth && !life.death && !life.isAlive) to = Math.max(to, life.birth.value + ASSUMED_YEARS)
  if (life.death && !life.birth) from = Math.min(from, life.death.value - ASSUMED_YEARS)
  if (to - from < 1) {
    from -= 1
    to += 1
  }
  return { ...life, from, to }
}

/** 축 위 자리(0~100) */
export function axisPercent(axis: LifeAxisRange, value: number): number {
  return Math.min(100, Math.max(0, ((value - axis.from) / (axis.to - axis.from)) * 100))
}

export interface SpanPlacement {
  left: number
  width: number
  /** 한쪽 끝을 모르면 그쪽이 흐려진다 */
  fade: 'left' | 'right' | null
}

/** 끝을 모르는 기간은 단정하지 않고 짧게 흐려 놓는다 — 살아 있는 사람만 지금까지 이어진다 */
export function placeSpan(axis: LifeAxisRange, span: LifeSpan): SpanPlacement | null {
  const fadeWidth = 9
  if (span.start && span.end) {
    const left = axisPercent(axis, span.start.value)
    return { left, width: Math.max(0, axisPercent(axis, span.end.value) - left), fade: null }
  }
  if (span.start) {
    const left = axisPercent(axis, span.start.value)
    if (axis.isAlive) return { left, width: 100 - left, fade: 'right' }
    return { left, width: Math.min(fadeWidth, 100 - left), fade: 'right' }
  }
  if (span.end) {
    const right = axisPercent(axis, span.end.value)
    return { left: Math.max(0, right - fadeWidth), width: Math.min(fadeWidth, right), fade: 'left' }
  }
  return null
}

export function lifePointYear(point: LifePoint): string {
  const year = Math.floor(point.value + 1e-9)
  return `${point.isApproximate ? '약 ' : ''}${year <= 0 ? `기원전 ${1 - year}` : year}`
}

/** '10세에 즉위 · 39년' — 나이를 셈할 수 없으면 아는 것만 */
export function spanAgeText(life: LifeBounds, span: LifeSpan, verb: string): string {
  const parts: string[] = []
  if (life.birth && span.start) {
    const isExact = life.birth.isExact && span.start.isExact
    const age = isExact
      ? Math.floor(span.start.value - life.birth.value + 1e-9)
      : Math.floor(span.start.value + 1e-9) - Math.floor(life.birth.value + 1e-9)
    if (age >= 0 && (!life.death || span.start.value <= life.death.value + 1))
      parts.push(`${isExact ? '' : '약 '}${age}세에 ${verb}`)
  }
  if (!span.isPoint && span.start && span.end) {
    // 만 기간으로 세되, 임기가 하루 모자라게 끝나는 것(2017.1.20 – 2021.1.19)은 채운 것으로 본다
    const years = Math.floor(span.end.value - span.start.value + 0.08)
    if (span.end.value >= span.start.value) parts.push(years >= 1 ? `${years}년` : '1년 미만')
  }
  return parts.join(' · ')
}
