import type { PersonDetail } from '@/src/shared/api/types'
import { parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { schoolNameOf } from './learning.lib'
import { tenuresOf, tenureTitle } from './tenure.lib'

export interface LifeMoment {
  key: string
  /** 기원전이면 음수 */
  year: number
  month: number | null
  day: number | null
  title: string
  note: string | null
  /** 그해 나이. 태어난 해를 모르거나 떠난 뒤의 일이면 null */
  age: string | null
  onPress?: () => void
}

interface Moment {
  year: number | null
  month: number | null
  day: number | null
}

/** 해·달·날이 따로 적혀 있으면 그것을, 아니면 날짜 글에서 아는 데까지만 읽는다 */
function momentOf(
  parts: {
    era?: string | null
    year?: number | null
    month?: number | null
    day?: number | null
  } | null,
  iso?: string | null,
  precision?: string | null,
): Moment {
  const source = parts?.year ? parts : parseEventIsoDate(iso)
  const knowsMonth = precision !== 'year'
  return {
    year: toSignedYear(source?.era, source?.year),
    month: knowsMonth ? (source?.month ?? null) : null,
    day: knowsMonth && precision !== 'month' ? (source?.day ?? null) : null,
  }
}

function ageAt(birth: Moment, moment: Moment): string | null {
  if (birth.year === null || moment.year === null) return null
  // 기원 0년은 없다
  const gap = birth.year < 0 && moment.year > 0 ? 1 : 0
  const years = moment.year - birth.year - gap
  if (years < 0) return null
  if (birth.month && moment.month && (birth.month !== moment.month || (birth.day && moment.day))) {
    const isBefore =
      moment.month < birth.month ||
      (moment.month === birth.month && (moment.day ?? 0) < (birth.day ?? 0))
    return `${Math.max(years - (isBefore ? 1 : 0), 0)}살`
  }
  return years === 0 ? null : `${years}살쯤`
}

/** 태어나서 떠날 때까지, 적힌 기록을 모두 때의 차례로 */
export function lifeMomentsOf(person: PersonDetail): LifeMoment[] {
  const birth: Moment = person.isBirthDateUnknown
    ? { year: null, month: null, day: null }
    : momentOf(
        {
          era: person.birthEra,
          year: person.birthYear,
          month: person.birthMonth,
          day: person.birthDay,
        },
        null,
        person.birthDatePrecision,
      )
  const death: Moment =
    person.isAlive || person.isDeathDateUnknown
      ? { year: null, month: null, day: null }
      : momentOf(
          {
            era: person.deathEra,
            year: person.deathYear,
            month: person.deathMonth,
            day: person.deathDay,
          },
          null,
          person.deathDatePrecision,
        )

  const found: (LifeMoment & { order: number })[] = []
  const add = (
    key: string,
    moment: Moment,
    title: string,
    note?: string | null,
    onPress?: () => void,
    /** 같은 해에 앞뒤를 가를 값 — 태어난 일이 맨 앞, 떠난 일이 맨 뒤 */
    edge = 0,
  ) => {
    if (moment.year === null) return
    const isAfterDeath = death.year !== null && moment.year > death.year
    found.push({
      key,
      year: moment.year,
      month: moment.month,
      day: moment.day,
      title,
      note: note?.trim() || null,
      age: edge < 0 || isAfterDeath ? null : ageAt(birth, moment),
      onPress,
      order:
        moment.year * 10000 +
        (edge < 0 ? -1 : edge > 0 && !moment.month ? 1300 : (moment.month ?? 0) * 100 + (moment.day ?? 0)) +
        (edge > 0 ? 0.5 : 0),
    })
  }

  add(
    'birth',
    birth,
    '태어남',
    person.birthPlaceHistoricalLabel || person.birthPlaceText,
    undefined,
    -1,
  )
  for (const education of person.educations ?? []) {
    const start = momentOf(null, education.startDate, 'year')
    const isStart = start.year !== null
    add(
      `school-${education.id}`,
      isStart ? start : momentOf(null, education.endDate, 'year'),
      `${schoolNameOf(education)} ${isStart ? '입학' : '마침'}`,
      education.major ?? education.department,
    )
  }
  for (const career of person.careers ?? []) {
    add(
      `career-${career.id}`,
      { year: career.startYear ?? null, month: null, day: null },
      career.title || career.organizationName || '일',
      career.title ? career.organizationName : null,
    )
  }
  for (const tenure of tenuresOf(person)) {
    add(
      `tenure-${tenure.id}`,
      momentOf(
        {
          era: tenure.startEra,
          year: tenure.startYear,
          month: tenure.startMonth,
          day: tenure.startDay,
        },
        tenure.startDate,
        tenure.startDatePrecision,
      ),
      `${tenureTitle(tenure)} ${tenure.isMonarchical ? '즉위' : '취임'}`,
      tenure.historicalCountry?.name ?? tenure.country?.name,
    )
  }
  for (const [index, relation] of (person.spouseRelations ?? []).entries()) {
    const { spouse } = relation
    add(
      `marriage-${relation.id ?? index}`,
      momentOf(
        {
          era: relation.marriageStartEra,
          year: relation.marriageStartYear,
          month: relation.marriageStartMonth,
          day: relation.marriageStartDay,
        },
        relation.marriageStartDate,
      ),
      '혼인',
      spouse ? formatPersonDisplayName(spouse) : null,
      spouse ? () => nav.toPersonDetail(spouse.id) : undefined,
    )
  }
  for (const child of person.children ?? []) {
    add(
      `child-${child.id}`,
      { year: toSignedYear(child.birthEra, child.birthYear), month: null, day: null },
      '자녀가 태어남',
      formatPersonDisplayName(child),
      () => nav.toPersonDetail(child.id),
    )
  }
  for (const entry of person.events ?? []) {
    const eventId = entry.event?.id ?? entry.eventId
    add(
      `event-${entry.id}`,
      momentOf(
        null,
        entry.event?.startDate ?? entry.startDate,
        entry.event?.startDatePrecision ?? entry.startDatePrecision,
      ),
      entry.event?.title || entry.title || '사건',
      // 맡은 일은 적지 않는다 — 오래 이어진 사건이면 시작한 해에 그 자리에 있던 것처럼 읽힌다
      null,
      eventId ? () => nav.toEventDetail(eventId) : undefined,
    )
  }
  for (const award of person.awards ?? []) {
    add(
      `award-${award.id}`,
      momentOf(null, award.awardDate, award.awardDatePrecision),
      `${award.awardName} 받음`,
      award.awardingBody,
    )
  }
  add('death', death, '세상을 떠남', person.deathCause, undefined, 1)
  return found.sort((left, right) => left.order - right.order)
}
