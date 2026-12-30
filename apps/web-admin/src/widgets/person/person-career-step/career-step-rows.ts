/** 인물 상세 응답의 학력·경력·수상 → 6단계 목록 줄 */
import { type LifeSpan, isoToLifePoint } from '@/shared/ui/life-axis/life-axis.lib'
import type { PersonAwardEditTarget } from '@/widgets/person/award-register-modal/award-register-modal'
import type { PersonCareerEditTarget } from '@/widgets/person/career-register-modal/career-register-modal'
import type { PersonEducationEditTarget } from '@/widgets/person/education-register-modal/education-register-modal'
import {
  formatIsoDateKo,
  isoDateSortKey,
} from '@/widgets/person/person-detail-panel/helpers'

const spanOf = (item: {
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
}): LifeSpan => ({
  start: isoToLifePoint(item.startDate, item.startDatePrecision),
  end: isoToLifePoint(item.endDate, item.endDatePrecision),
})

export type CareerRecordKind = 'education' | 'career' | 'award'

export interface CareerStepSource {
  educations?: PersonEducationEditTarget[] | null
  careers?: PersonCareerEditTarget[] | null
  awards?: PersonAwardEditTarget[] | null
}

export interface CareerStepRow {
  id: string
  title: string
  meta: string
  period: string
  /** 생애 축 위의 자리 */
  span: LifeSpan
  careerKind?: string
  education?: PersonEducationEditTarget
  career?: PersonCareerEditTarget
  award?: PersonAwardEditTarget
}

const CAREER_KIND_LABEL: Record<string, string> = {
  military: '군사',
  business: '기업',
  academic: '학계',
  religious: '종교',
  artist: '예술',
  athlete: '체육',
  media: '언론',
  legal: '법조',
  medical: '의료',
}

const joinParts = (parts: Array<string | null | undefined>) =>
  parts.filter(Boolean).join(' · ')

/** 끝을 모르면 '현재'로 단정하지 않고 비워 둔다 — 역사 인물이 많다 */
function formatRange(item: {
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
}): string {
  const startLabel = formatIsoDateKo(item.startDate, item.startDatePrecision)
  const endLabel = formatIsoDateKo(item.endDate, item.endDatePrecision)
  if (!startLabel && !endLabel) return ''
  return `${startLabel} ~ ${endLabel}`.trim()
}

/** 오래된 것부터, 날짜 없는 것은 맨 뒤 */
function sortByDate<Item>(
  items: Item[] | null | undefined,
  pickDate: (item: Item) => string | null | undefined,
): Item[] {
  return [...(items ?? [])].sort((left, right) => {
    const leftKey = isoDateSortKey(pickDate(left))
    const rightKey = isoDateSortKey(pickDate(right))
    return leftKey === rightKey ? 0 : leftKey - rightKey
  })
}

export const toEducationRows = (
  items: CareerStepSource['educations'],
): CareerStepRow[] =>
  sortByDate(items, (item) => item.startDate).map((item) => ({
    id: item.id,
    title: item.organization?.name ?? '학교 미상',
    meta: joinParts([
      item.degree,
      item.major,
      item.department,
      item.classNumber != null ? `${item.classNumber}기` : null,
      item.status,
    ]),
    period: formatRange(item),
    span: spanOf(item),
    education: item,
  }))

export const toCareerRows = (
  items: CareerStepSource['careers'],
): CareerStepRow[] =>
  sortByDate(items, (item) => item.startDate).map((item) => {
    const affiliation = item.militaryUnit?.name ?? item.organization?.name
    const role = joinParts([item.rank?.name, item.title])
    return {
      id: item.id,
      title: affiliation || role || '경력',
      meta: joinParts([
        CAREER_KIND_LABEL[item.kind] ?? item.kind,
        affiliation ? role : null,
        item.branch,
        item.department,
        item.termNumber != null ? `${item.termNumber}대` : null,
      ]),
      period: formatRange(item),
      span: spanOf(item),
      careerKind: item.kind,
      career: item,
    }
  })

export const toAwardRows = (
  items: CareerStepSource['awards'],
): CareerStepRow[] =>
  sortByDate(items, (item) => item.awardDate).map((item) => ({
    id: item.id,
    title: item.awardName ?? '이름 없음',
    meta: joinParts([item.category, item.awardingBody]),
    period: formatIsoDateKo(item.awardDate, item.awardDatePrecision),
    span: { start: isoToLifePoint(item.awardDate, item.awardDatePrecision), end: null, isPoint: true },
    award: item,
  }))
