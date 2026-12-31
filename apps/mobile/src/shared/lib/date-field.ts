import type { DateInfoPayload } from '@/src/shared/api/types'
import { type DatePrecision, parseEventIsoDate } from '@/src/shared/lib/date'
import type { HistoricalDateFieldValue } from '@/src/shared/ui/date-line'

/** 저장된 날짜를 입력칸 값으로. 해·달·날이 따로 없는 옛 기록은 날짜 글에서 읽는다 */
export function toDateField(
  parts: {
    era?: string | null
    year?: number | null
    month?: number | null
    day?: number | null
  } | null,
  legacyIso?: string | null,
): HistoricalDateFieldValue {
  const source = parts?.year ? parts : parseEventIsoDate(legacyIso)
  return {
    era: source?.era === 'BC' ? 'BC' : 'AD',
    year: source?.year?.toString() ?? '',
    month: source?.month?.toString() ?? '',
    day: source?.day?.toString() ?? '',
  }
}

export function numberOf(text: string): number | null {
  const parsed = parseInt(text.trim(), 10)
  return Number.isNaN(parsed) ? null : parsed
}

export function datePayload(field: HistoricalDateFieldValue): DateInfoPayload | null {
  const year = numberOf(field.year)
  if (field.isUnknown || !year) return null
  const month = numberOf(field.month) ?? undefined
  return {
    era: field.era,
    year,
    month,
    day: month ? (numberOf(field.day) ?? undefined) : undefined,
  }
}

/** 날짜 글 하나와 '어디까지 아는지'로 저장된 날짜를 아는 데까지만 입력칸에 옮긴다 */
export function toKnownDateField(
  iso?: string | null,
  precision?: string | null,
): HistoricalDateFieldValue {
  const field = toDateField(null, iso)
  if (precision === 'year') return { ...field, month: '', day: '' }
  return precision === 'month' ? { ...field, day: '' } : field
}

/** known은 날짜 글에서 정말 아는 앞부분의 길이 — 모르면 0 */
export function isoPayload(field: HistoricalDateFieldValue): {
  iso: string | null
  precision: DatePrecision | null
  known: number
} {
  const date = datePayload(field)
  if (!date) return { iso: null, precision: null, known: 0 }
  const pad = (part: number | undefined, length = 2) =>
    String(part ?? 1).padStart(length, '0')
  return {
    iso: `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`,
    precision: date.day ? 'day' : date.month ? 'month' : 'year',
    known: date.day ? 10 : date.month ? 7 : 4,
  }
}

/** 날짜 글로만 담는 칸은 1000년보다 앞선 때를 담지 못한다 */
export function isoDateProblem(
  field: HistoricalDateFieldValue,
  what: string,
): string | null {
  const problem = dateProblem(field, what)
  if (problem) return problem
  const year = numberOf(field.year)
  if (!year) return null
  if (field.era === 'BC' || year < 1000)
    return '1000년보다 앞선 때는 아직 담지 못해요. 날짜는 비우고 이야기에 적어 주세요.'
  const { iso } = isoPayload(field)
  return iso && new Date(iso).toISOString().slice(0, 10) !== iso
    ? `${year}년에는 없는 날짜예요.`
    : null
}

/** 저장할 수 없는 날짜면 무엇이 이상한지. 괜찮으면 null */
export function dateProblem(
  field: HistoricalDateFieldValue,
  what: string,
): string | null {
  if (field.isUnknown) return null
  const year = numberOf(field.year)
  const month = numberOf(field.month)
  const day = numberOf(field.day)
  if (!year) {
    return month || day ? `${what} 해를 적어 주세요.` : null
  }
  if (month === null) {
    return day !== null ? `${what} 달을 적어 주세요.` : null
  }
  if (month < 1 || month > 12) return `${what} 달은 1월부터 12월까지예요.`
  if (day === null) return null
  // 옛 달력에는 없던 날도 있어 가장 긴 달력으로만 거른다
  const lastDay = month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31
  return day < 1 || day > lastDay ? `${month}월은 ${lastDay}일까지예요.` : null
}
