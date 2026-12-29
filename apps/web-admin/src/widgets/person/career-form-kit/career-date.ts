/**
 * 학력·경력·수상 창의 날짜 값 — ISO 문자열 + 어디까지 아는지(연도만·연월까지·전체).
 *
 * 저장 칸은 DATETIME 하나와 정밀도 하나다. '1950년'만 알면 1950-01-01 + 'year'로 저장하고, 읽을 때
 * 정밀도를 보고 월·일을 감춘다. 정밀도가 없는 옛 기록은 전체 날짜로 다룬다.
 */
import type { DatePickerPrecision } from '@/shared/ui/date-picker/date-picker-modal'

export interface CareerDateValue {
  /** YYYY-MM-DD, 비었으면 '' */
  iso: string
  precision: DatePickerPrecision
  /** 정밀도 표시가 없던 옛 기록을 그대로 둔 상태 — 고치지 않고 저장하면 표시도 비워 둔다 */
  isLegacy?: boolean
}

export const EMPTY_CAREER_DATE: CareerDateValue = { iso: '', precision: 'day' }

/** 이 칸들의 저장 형식(DATETIME)은 1000년 이전을 안전하게 담지 못한다 */
export const UNSUPPORTED_YEAR_MESSAGE =
  '기원전이나 1000년 이전 날짜는 아직 저장할 수 없습니다. 비고에 적어 주세요.'

const KNOWN_PRECISIONS: ReadonlyArray<string> = ['year', 'month', 'day']

export function toCareerDate(
  iso: string | null | undefined,
  precision: string | null | undefined,
): CareerDateValue {
  if (!iso) return EMPTY_CAREER_DATE
  const isKnown = Boolean(precision) && KNOWN_PRECISIONS.includes(String(precision))
  return {
    iso: iso.slice(0, iso.startsWith('-') ? 11 : 10),
    precision: isKnown ? (precision as DatePickerPrecision) : 'day',
    ...(isKnown ? {} : { isLegacy: true }),
  }
}

export function isUnsupportedYear(iso: string): boolean {
  return Boolean(iso) && (iso.startsWith('-') || Number(iso.slice(0, 4)) < 1000)
}

/** 저장할 정밀도 — 날짜가 없거나 옛 기록 그대로면 null */
export const precisionToSave = (value: CareerDateValue): string | null =>
  value.iso && !value.isLegacy ? value.precision : null

const COMPARABLE_LENGTH: Record<DatePickerPrecision, number> = {
  year: 4,
  month: 7,
  day: 10,
}

/** 끝이 시작보다 앞서는지 — 덜 아는 쪽까지만 견준다('1950년 3월 ~ 1950년'은 정상) */
export function isDateRangeReversed(
  start: CareerDateValue,
  end: CareerDateValue,
): boolean {
  if (!start.iso || !end.iso) return false
  const length = Math.min(
    COMPARABLE_LENGTH[start.precision],
    COMPARABLE_LENGTH[end.precision],
  )
  return end.iso.slice(0, length) < start.iso.slice(0, length)
}
