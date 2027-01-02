import type { Person } from '@/src/shared/api/types'

export interface Anniversary {
  person: Person
  kind: 'birth' | 'death'
  year: number
  month: number
  day: number
  /** 오늘이면 0 */
  daysAway: number
}

/** 이보다 먼 날은 '곧'이라 하기 어렵다 */
const LOOK_AHEAD_DAYS = 14

/**
 * 오늘부터 두 주 안에 태어나거나 떠난 날이 있는 사람 — 가까운 날, 얼굴이 있는 사람부터.
 * 날짜까지 아는 것만 센다.
 */
export function findAnniversaries(persons: Person[], now: Date): Anniversary[] {
  const dayKeys = new Map<string, number>()
  for (let daysAway = 0; daysAway <= LOOK_AHEAD_DAYS; daysAway += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAway)
    dayKeys.set(`${date.getMonth() + 1}-${date.getDate()}`, daysAway)
  }
  const found: Anniversary[] = []
  const check = (
    person: Person,
    kind: Anniversary['kind'],
    date: {
      era: string | null
      year: number | null
      month: number | null
      day: number | null
      precision: string | null
      isLoose?: boolean
    },
  ) => {
    const { era, year, month, day, precision, isLoose } = date
    if (era === 'BC' || isLoose || !year || !month || !day) return
    if (precision && precision !== 'day') return
    // 해만 아는 옛 기록은 1월 1일로 적혀 있다
    if (!precision && month === 1 && day === 1) return
    const daysAway = dayKeys.get(`${month}-${day}`)
    if (daysAway !== undefined) found.push({ person, kind, year, month, day, daysAway })
  }
  for (const person of persons) {
    check(person, 'birth', {
      era: person.birthEra,
      year: person.birthYear,
      month: person.birthMonth,
      day: person.birthDay,
      precision: person.birthDatePrecision,
      isLoose: person.isBirthDateUnknown || person.isBirthDateApproximate,
    })
    check(person, 'death', {
      era: person.deathEra,
      year: person.deathYear,
      month: person.deathMonth,
      day: person.deathDay,
      precision: person.deathDatePrecision,
      isLoose: person.isDeathDateUnknown || person.isDeathDateApproximate,
    })
  }
  const weight = ({ person }: Anniversary) =>
    (person.profileImageUrl ? 1000 : 0) + (person.influence ?? 0)
  return found.sort(
    (left, right) => left.daysAway - right.daysAway || weight(right) - weight(left),
  )
}

/** '302년 전 오늘 떠난 사람' · '1월 5일에 태어난 사람' */
export function describeAnniversary(
  { kind, year, month, day, daysAway }: Anniversary,
  now: Date,
): string {
  const deed = kind === 'birth' ? '태어난 사람' : '떠난 사람'
  if (daysAway > 0) return `${month}월 ${day}일에 ${deed}`
  const years = now.getFullYear() - year
  return years > 0 ? `${years}년 전 오늘 ${deed}` : `바로 오늘 ${deed}`
}
