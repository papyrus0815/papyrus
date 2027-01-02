export type Era = 'BC' | 'AD'
export type DatePrecision = 'year' | 'month' | 'day'

export interface StructuredHistoricalDate {
  era: Era
  year: number
  month?: number
  day?: number
}

/**
 * 구조화 연/월/일 표시 (BC/AD 및 정밀도 대응)
 */
export function formatStructuredDate(params: {
  era?: string | null
  year?: number | null
  month?: number | null
  day?: number | null
  precision?: string | null
  approximate?: boolean | null
}): string | null {
  const { era, year, month, day, precision, approximate } = params
  if (year == null || Number.isNaN(year) || year <= 0) return null

  const prefix = approximate ? '약 ' : ''
  const eraPrefix = era === 'BC' ? '기원전 ' : ''
  const y = `${eraPrefix}${Math.abs(year)}년`

  // 어림한 날이 1월 1일이면 해만 아는 것을 채워 둔 것이다
  const yearOnly = precision === 'year' || (approximate && month === 1 && day === 1)
  if (yearOnly) return `${prefix}${y}`
  if (precision === 'month') {
    return month ? `${prefix}${y} ${month}월` : `${prefix}${y}`
  }
  if (month && day) return `${prefix}${y} ${month}월 ${day}일`
  if (month) return `${prefix}${y} ${month}월`
  return `${prefix}${y}`
}

/** 나라·가문·자리가 이어진 기간. 끝을 모르면 '현재까지'라고 단정하지 않고 '부터'로만 적는다 */
export function formatEraSpan(period: {
  startEra?: string | null
  startYear?: number | null
  endEra?: string | null
  endYear?: number | null
}): string | null {
  const start = formatStructuredDate({
    era: period.startEra,
    year: period.startYear,
    precision: 'year',
  })
  const end = formatStructuredDate({
    era: period.endEra,
    year: period.endYear,
    precision: 'year',
  })
  if (!start && !end) return null
  if (start && !end) return `${start}부터`
  // 기원전에 서서 서기에 끝났으면 뒤쪽도 기원전으로 읽히지 않게
  const crossesEra = period.startEra === 'BC' && period.endEra !== 'BC'
  return start === end ? start : `${start ?? '?'} – ${crossesEra ? '서기 ' : ''}${end}`
}

/**
 * 사건 ISO 날짜 문자열 파싱 ("1592-04-13", "-0221-01-01T00:00:00.000Z" 등)
 */
export function parseEventIsoDate(iso?: string | null): StructuredHistoricalDate | null {
  if (!iso || typeof iso !== 'string') return null
  const trimmed = iso.trim()
  if (!trimmed) return null

  const match = /^(-)?(\d{1,6})-(\d{2})-(\d{2})/.exec(trimmed)
  if (match) {
    const isNegative = Boolean(match[1])
    const yearNum = parseInt(match[2], 10)
    const monthNum = parseInt(match[3], 10)
    const dayNum = parseInt(match[4], 10)
    if (!yearNum && !isNegative) return null
    return {
      era: isNegative ? 'BC' : 'AD',
      year: Math.abs(yearNum),
      month: monthNum >= 1 && monthNum <= 12 ? monthNum : undefined,
      day: dayNum >= 1 && dayNum <= 31 ? dayNum : undefined,
    }
  }

  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return null
  const fullYear = d.getUTCFullYear()
  return {
    era: fullYear < 0 ? 'BC' : 'AD',
    year: Math.abs(fullYear),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  }
}

/**
 * 일어난 순서로 늘어놓은 새 배열 — 날짜를 모르는 것은 맨 뒤.
 * 서버는 서기 1000년 이전 사건을 순서 없이 내려주므로 받은 순서를 믿지 않는다.
 */
export function sortByStart<Item extends { startDate?: string | null }>(
  items: readonly Item[],
): Item[] {
  const keyOf = (item: Item) => {
    const parsed = parseEventIsoDate(item.startDate)
    if (!parsed) return Number.POSITIVE_INFINITY
    const signedYear = parsed.era === 'BC' ? -parsed.year : parsed.year
    return signedYear * 10000 + (parsed.month ?? 0) * 100 + (parsed.day ?? 0)
  }
  return items
    .map((item) => ({ item, key: keyOf(item) }))
    .sort((left, right) =>
      left.key === right.key ? 0 : left.key < right.key ? -1 : 1,
    )
    .map(({ item }) => item)
}

/**
 * 사건 날짜 포맷 (precision 반영)
 */
export function formatEventDate(
  iso?: string | null,
  precision?: string | null,
): string | null {
  const parsed = parseEventIsoDate(iso)
  if (!parsed) return null
  const effPrecision: DatePrecision =
    precision === 'year' || precision === 'month' || precision === 'day'
      ? precision
      : 'day'
  return formatStructuredDate({
    era: parsed.era,
    year: parsed.year,
    month: effPrecision === 'year' ? undefined : parsed.month,
    day: effPrecision === 'day' ? parsed.day : undefined,
    precision: effPrecision,
  })
}

/**
 * 사건 기간 포맷 ("1592년 4월 13일 ~ 1598년 11월 19일")
 */
export function formatEventPeriod(event: {
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
}): string {
  const start = formatEventDate(event.startDate, event.startDatePrecision)
  const end = formatEventDate(event.endDate, event.endDatePrecision)
  if (start && end) {
    return start === end ? start : `${start} – ${end}`
  }
  if (start) return start
  if (end) return `~ ${end}`
  return '연대 미상'
}

/**
 * 목록용 짧은 기간 ("2026.9.24–26", "1853.10.16 – 1856.3.30", "기원전 480")
 * 앞쪽과 겹치는 연·월은 뒤쪽에서 생략한다.
 */
export function formatEventPeriodShort(event: {
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
}): string {
  const toParts = (iso?: string | null, precision?: string | null) => {
    const parsed = parseEventIsoDate(iso)
    if (!parsed) return null
    return {
      year: `${parsed.era === 'BC' ? '기원전 ' : ''}${parsed.year}`,
      month: precision === 'year' ? undefined : parsed.month,
      day:
        precision === 'year' || precision === 'month' ? undefined : parsed.day,
    }
  }
  const start = toParts(event.startDate, event.startDatePrecision)
  const end = toParts(event.endDate, event.endDatePrecision)
  const join = (parts: (string | number | undefined)[]) =>
    parts.filter((part) => part != null).join('.')

  if (!start) return end ? `~ ${join([end.year, end.month, end.day])}` : '연대 미상'
  const startText = join([start.year, start.month, start.day])
  if (!end) return startText
  const endText = join([end.year, end.month, end.day])
  if (startText === endText) return startText
  if (start.year !== end.year || !end.month || !start.month) {
    return `${startText} – ${endText}`
  }
  if (start.month === end.month && start.day && end.day) {
    return `${startText}–${end.day}`
  }
  return `${startText} – ${join([end.month, end.day])}`
}

/**
 * 지속 기간 ("3일", "5개월", "2년 5개월"). 월 단위까지 알 때만 계산한다.
 */
export function formatEventDuration(event: {
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
}): string | null {
  const start = parseEventIsoDate(event.startDate)
  const end = parseEventIsoDate(event.endDate)
  if (!start || !end || start.era !== 'AD' || end.era !== 'AD') return null
  if (event.startDatePrecision === 'year' || event.endDatePrecision === 'year') {
    return null
  }
  if (!start.month || !end.month) return null
  const hasDays =
    event.startDatePrecision !== 'month' &&
    event.endDatePrecision !== 'month' &&
    Boolean(start.day && end.day)

  let months = (end.year - start.year) * 12 + (end.month - start.month)
  if (hasDays && end.day! < start.day!) months -= 1
  if (months < 1) {
    if (!hasDays) return null
    const toUtc = (date: StructuredHistoricalDate) => {
      const stamp = new Date(0)
      stamp.setUTCFullYear(date.year, date.month! - 1, date.day!)
      return stamp.getTime()
    }
    const days = Math.round((toUtc(end) - toUtc(start)) / 86_400_000) + 1
    return days > 1 ? `${days}일` : null
  }
  const years = Math.floor(months / 12)
  const restMonths = months % 12
  return [years ? `${years}년` : null, restMonths ? `${restMonths}개월` : null]
    .filter(Boolean)
    .join('\u00a0')
}

/**
 * 구조화 날짜 입력값 → 서버 CreateEventDto startDate / endDate ISO 문자열 변환
 * BC는 음수 4자리 패딩("-0221-01-01"), AD는 "1592-04-13"
 */
export function buildEventIsoString(input: {
  era: Era
  yearText: string
  monthText?: string
  dayText?: string
}): { iso?: string; precision?: DatePrecision } {
  const cleanYear = parseInt(input.yearText.trim(), 10)
  if (!cleanYear || Number.isNaN(cleanYear) || cleanYear < 1 || cleanYear > 9999) {
    return {}
  }

  const rawMonth = input.monthText?.trim() ? parseInt(input.monthText.trim(), 10) : undefined
  const rawDay = input.dayText?.trim() ? parseInt(input.dayText.trim(), 10) : undefined

  const validMonth = rawMonth && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : undefined
  const validDay = validMonth && rawDay && rawDay >= 1 && rawDay <= 31 ? rawDay : undefined

  const precision: DatePrecision = validDay ? 'day' : validMonth ? 'month' : 'year'
  const paddedYear = String(cleanYear).padStart(4, '0')
  const paddedMonth = String(validMonth ?? 1).padStart(2, '0')
  const paddedDay = String(validDay ?? 1).padStart(2, '0')
  const sign = input.era === 'BC' ? '-' : ''

  return {
    iso: `${sign}${paddedYear}-${paddedMonth}-${paddedDay}`,
    precision,
  }
}

/**
 * 인물 생몰년/활동연대 한 줄 요약
 */
export function formatPersonLifespan(person: {
  birthEra?: string | null
  birthYear?: number | null
  birthMonth?: number | null
  birthDay?: number | null
  birthDatePrecision?: string | null
  isBirthDateUnknown?: boolean | null
  isBirthDateApproximate?: boolean | null
  deathEra?: string | null
  deathYear?: number | null
  deathMonth?: number | null
  deathDay?: number | null
  deathDatePrecision?: string | null
  isDeathDateUnknown?: boolean | null
  isDeathDateApproximate?: boolean | null
  isAlive?: boolean | null
  floruitEra?: string | null
  floruitStartYear?: number | null
  floruitEndYear?: number | null
}): string {
  const formatYearOnly = (
    era?: string | null,
    year?: number | null,
    approx?: boolean | null,
  ) => {
    if (!year) return null
    return `${era === 'BC' ? '기원전 ' : ''}${year}${approx ? '년쯤' : ''}`
  }

  const b = person.isBirthDateUnknown
    ? '?'
    : formatYearOnly(person.birthEra, person.birthYear, person.isBirthDateApproximate)

  const d = person.isAlive
    ? '현재'
    : person.isDeathDateUnknown
      ? '?'
      : formatYearOnly(person.deathEra, person.deathYear, person.isDeathDateApproximate)

  if (b || (d && d !== '현재')) {
    return `${b ?? '?'} – ${d ?? (person.isAlive ? '현재' : '?')}`
  }

  if (person.floruitStartYear || person.floruitEndYear) {
    const fPrefix = person.floruitEra === 'BC' ? '기원전 ' : ''
    if (person.floruitStartYear && person.floruitEndYear) {
      return `활동 ${fPrefix}${person.floruitStartYear} – ${person.floruitEndYear}`
    }
    return `활동 ${fPrefix}${person.floruitStartYear ?? person.floruitEndYear}`
  }

  if (person.isAlive) return '생존'
  return '생몰 미상'
}

/** 이름이 같은 사람을 가려 볼 한 줄 — 왕호와 생몰년. 아무것도 모르면 빈 글 */
export function describePerson(
  person: Parameters<typeof formatPersonLifespan>[0] & { regnalName?: string | null },
): string {
  const isDated = person.birthYear || person.deathYear || person.floruitStartYear
  return [person.regnalName, isDated ? formatPersonLifespan(person) : null]
    .filter(Boolean)
    .join(' · ')
}

/**
 * 연도 정렬용 부호 있는 정수 변환 (BC 221 -> -221)
 */
export function toSignedYear(era?: string | null, year?: number | null): number | null {
  if (year == null || Number.isNaN(year)) return null
  return era === 'BC' ? -Math.abs(year) : Math.abs(year)
}

/**
 * 세기 라벨 ("기원전 3세기", "16세기")
 */
export function getCenturyLabel(era?: string | null, year?: number | null): string {
  if (!year || year <= 0) return '시대 미상'
  const c = Math.ceil(Math.abs(year) / 100)
  return era === 'BC' ? `기원전 ${c}세기` : `${c}세기`
}
