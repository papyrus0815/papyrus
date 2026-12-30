import type { DatePickerPrecision } from '@/shared/ui/date-picker/date-picker-modal'

/**
 * 시작–종료 사이의 길이를 사람이 세는 말로 — '3일간'(양 끝 날 포함) · '약 4개월' · '30년'.
 * 연·월까지만 아는 날짜의 일수는 채움값이라 세지 않는다.
 */
export function periodSpanText(input: {
  dayDiff: number | null
  yearDiff: number | null
  startPrecision?: DatePickerPrecision
  endPrecision?: DatePickerPrecision
}): string {
  const { dayDiff, yearDiff, startPrecision = 'day', endPrecision = 'day' } = input
  if (startPrecision === 'year' || endPrecision === 'year') {
    if (yearDiff == null || yearDiff < 0) return ''
    return yearDiff === 0 ? '한 해 안' : `약 ${yearDiff}년`
  }
  if (dayDiff == null || dayDiff < 0) return ''
  if (startPrecision === 'day' && endPrecision === 'day' && dayDiff < 60)
    return dayDiff === 0 ? '하루' : `${dayDiff + 1}일간`
  const months = Math.round(dayDiff / 30.44)
  if (months < 1) return '한 달 안'
  return months < 24 ? `약 ${months}개월` : `약 ${Math.round(dayDiff / 365.25)}년`
}
