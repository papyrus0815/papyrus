/**
 * 종교 창시일 표시·입력 변환.
 *
 * 서버는 `foundationDate`를 ISO 문자열(UTC 자정)로 준다. 연도만 아는 경우 1월 1일로 저장하므로
 * 표시할 때 `-01-01`이면 연도만 보여 준다(‘610년 1월 1일’처럼 없는 정밀도를 지어내지 않는다).
 */

/** ISO → `YYYY-MM-DD` (date input 값). 없거나 형식이 다르면 빈 문자열. */
export function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : ''
}

/** ISO → '610년' 또는 '1517년 10월 31일'. 없으면 null. */
export function formatFoundationDate(iso: string | null | undefined): string | null {
  const value = toDateInputValue(iso)
  if (!value) return null
  const [yearText, monthText, dayText] = value.split('-')
  const year = Number(yearText)
  if (monthText === '01' && dayText === '01') return `${year}년`
  return `${year}년 ${Number(monthText)}월 ${Number(dayText)}일`
}
