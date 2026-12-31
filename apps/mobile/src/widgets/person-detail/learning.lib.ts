import type { PersonAward, PersonEducation, SchoolType } from '@/src/shared/api/person-learning.types'
import { formatEventDate, formatStructuredDate, parseEventIsoDate, sortByStart } from '@/src/shared/lib/date'

export const SCHOOL_KINDS: { key: SchoolType; label: string }[] = [
  { key: 'EDUCATION', label: '학교·대학' },
  { key: 'MILITARY_ACADEMY', label: '군사학교' },
]

export const guessSchoolKind = (name: string): SchoolType =>
  /사관|군관|무관|육사|해사|공사|군사|military|naval/i.test(name)
    ? 'MILITARY_ACADEMY'
    : 'EDUCATION'

const STATUSES = ['졸업', '수료', '중퇴', '재학 중']
const DEGREES = ['학사', '석사', '박사', '명예박사']

/** 웹에서 자유롭게 적은 말도 고를 것에 함께 넣어 잃지 않는다 */
const withSaved = (choices: string[], saved?: string | null) =>
  saved && !choices.includes(saved) ? [...choices, saved] : choices

export const statusChoices = (saved?: string | null) => withSaved(STATUSES, saved)
export const degreeChoices = (saved?: string | null) => withSaved(DEGREES, saved)

const yearLabel = (iso?: string | null) => {
  const parsed = parseEventIsoDate(iso)
  return parsed ? formatStructuredDate({ ...parsed, precision: 'year' }) : null
}

function schoolYears({ startDate, endDate }: PersonEducation): string | null {
  const start = yearLabel(startDate)
  const end = yearLabel(endDate)
  if (start && end) return start === end ? start : `${start} – ${end}`
  if (start) return `${start}부터`
  return end ? `${end}까지` : null
}

export const schoolNameOf = (education: PersonEducation) =>
  education.organization?.name ?? '이름 없는 학교'

export const describeEducation = (education: PersonEducation) =>
  [
    schoolYears(education),
    education.classNumber ? `${education.classNumber}기` : null,
    education.major ?? education.department,
    education.degree,
    education.status,
  ]
    .filter(Boolean)
    .join(' · ')

export const describeAward = (award: PersonAward) =>
  [
    formatEventDate(award.awardDate, award.awardDatePrecision),
    award.category,
    award.awardingBody,
  ]
    .filter(Boolean)
    .join(' · ')

/** 다닌 순서대로 — 입학한 해를 모르면 마친 해로 견준다 */
export const educationsOf = (person: { educations?: PersonEducation[] }) =>
  sortByStart(
    (person.educations ?? []).map((education) => ({
      startDate: education.startDate ?? education.endDate,
      education,
    })),
  ).map(({ education }) => education)

export const awardsOf = (person: { awards?: PersonAward[] }) =>
  sortByStart(
    (person.awards ?? []).map((award) => ({ startDate: award.awardDate, award })),
  ).map(({ award }) => award)
