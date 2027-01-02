import type { EventItem } from '@/src/shared/api/types'
import type { SplitSectionInput, SplitTarget } from '@/src/shared/api/event-extras.types'
import { dateProblem } from '@/src/shared/lib/date-field'
import { buildEventIsoString } from '@/src/shared/lib/date'
import { stripHtmlToPlain } from '@/src/shared/lib/text'
import type { HistoricalDateFieldValue } from '@/src/shared/ui/date-line'

export interface SplitRow {
  sectionId: string
  sectionTitle: string
  preview: string
  /** 이미 어느 하위 사건을 이야기하는 단락이면 새로 만들지 않고 그리로 옮긴다 */
  subjectTitle: string | null
  to: SplitTarget
  title: string
  start: HistoricalDateFieldValue
  end: HistoricalDateFieldValue
}

const EMPTY_DATE: HistoricalDateFieldValue = { era: 'AD', year: '', month: '', day: '' }

/** 묶음 사건에는 둘 수 없는 단락 — 배경도 그 뒤도 아닌 것 모두 */
export const isDevelopmentSection = (section: { sectionType?: string | null }) =>
  section.sectionType !== 'background' && section.sectionType !== 'aftermath'

const TRAILING_PERIOD = /\s*\(([^()]*\d[^()]*)\)\s*$/
const DATE_TEXT =
  /^(BC|기원전)?\s*(\d{1,4})\s*[년.\-/]?\s*(?:(\d{1,2})\s*[월.\-/]?\s*(?:(\d{1,2})\s*일?)?)?$/i

function readDate(text: string): HistoricalDateFieldValue | null {
  const match = DATE_TEXT.exec(text.trim())
  if (!match) return null
  const [, bcMark, year, month = '', day = ''] = match
  // '8월 – 10일'의 10처럼 해가 아닌 수를 해로 읽지 않는다
  if (!bcMark && year.length < 3) return null
  const field: HistoricalDateFieldValue = {
    era: bcMark ? 'BC' : 'AD',
    year: String(Number(year)),
    month: month && String(Number(month)),
    day: day && String(Number(day)),
  }
  return dateProblem(field, '') ? null : field
}

/** '개전 (1700–1706)'처럼 제목 끝에 적힌 때를 날짜 칸으로 옮긴다. 못 읽으면 제목 그대로 둔다 */
function draftFromTitle(text: string): Pick<SplitRow, 'title' | 'start' | 'end'> {
  const whole = { title: text.trim(), start: EMPTY_DATE, end: EMPTY_DATE }
  const match = TRAILING_PERIOD.exec(text)
  if (!match || match.index === 0) return whole
  const [startText, endText, ...rest] = match[1]
    .replace(/(\d{3,4})-(\d{3,4})(?!\d)/, '$1~$2')
    .split(/[~–—]/)
  const start = readDate(startText)
  const end = endText === undefined ? EMPTY_DATE : readDate(endText)
  if (!start || !end || rest.length > 0) return whole
  return { title: text.slice(0, match.index).trim(), start, end }
}

export function toSplitRows(event: EventItem): SplitRow[] {
  return [...(event.eventSections ?? [])]
    .sort((left, right) => left.order - right.order)
    .filter(isDevelopmentSection)
    .map((section) => {
      const preview = stripHtmlToPlain(section.content)
      const subject = section.subjectEventId
        ? event.childEvents?.find((child) => child.id === section.subjectEventId)
        : undefined
      return {
        sectionId: section.id,
        sectionTitle: section.title ?? '',
        preview,
        subjectTitle: section.subjectEventId ? (subject?.title ?? '이어진 사건') : null,
        to: 'CHILD',
        ...draftFromTitle(section.title ?? ''),
      }
    })
}

/** 이 줄을 이대로 보낼 수 없는 까닭 */
export function splitRowProblem(row: SplitRow): string | null {
  if (row.to !== 'CHILD' || row.subjectTitle) return null
  if (!row.title.trim()) return '하위 사건의 이름을 적어 주세요.'
  return dateProblem(row.start, '시작한') ?? dateProblem(row.end, '끝난')
}

const toIso = (field: HistoricalDateFieldValue) =>
  buildEventIsoString({
    era: field.era,
    yearText: field.year,
    monthText: field.month,
    dayText: field.day,
  })

export function toSplitInput(row: SplitRow): SplitSectionInput {
  if (row.to !== 'CHILD' || row.subjectTitle) return { sectionId: row.sectionId, to: row.to }
  const start = toIso(row.start)
  const end = toIso(row.end)
  return {
    sectionId: row.sectionId,
    to: 'CHILD',
    title: row.title.trim(),
    startDate: start.iso,
    startDatePrecision: start.precision,
    endDate: end.iso,
    endDatePrecision: end.precision,
  }
}
