import type { EventItem, HistoricalCountry, Person } from '@/src/shared/api/types'
import { parseEventIsoDate, sortByStart, toSignedYear } from '@/src/shared/lib/date'

/** 해는 모두 부호 있는 수로 다룬다 — 기원전 221년은 -221. 0년은 없다 */

export function yearLabel(year: number): string {
  return year < 0 ? `기원전 ${-year}년` : `${year}년`
}

export function stepYear(year: number, step: 1 | -1): number {
  const next = year + step
  return next === 0 ? step : next
}

/** 먼저 해에서 나중 해까지 몇 해인가 */
function yearsBetween(from: number, to: number): number {
  return to - from - (from < 0 && to > 0 ? 1 : 0)
}

/** '113년 전' · '올해' · '3년 뒤' */
export function describeDistance(year: number, thisYear: number): string {
  if (year === thisYear) return '올해'
  return year < thisYear
    ? `${yearsBetween(year, thisYear)}년 전`
    : `${yearsBetween(thisYear, year)}년 뒤`
}

/** '1914' · '1914년' · '기원전 221' · 'BC 221' — 해를 적은 것이 아니면 null */
export function parseYearQuery(text: string, thisYear: number): number | null {
  const match = /^(기원전|서기|bc|ad)?\s*(\d{1,4})\s*년?$/i.exec(text.trim())
  if (!match) return null
  const prefix = match[1]?.toLowerCase()
  const year = Number(match[2])
  // '7'이나 '30'만 적은 것은 해를 찾는 것인지 알 수 없다
  if (year === 0 || (!prefix && match[2].length < 3)) return null
  if (prefix === '기원전' || prefix === 'bc') return -year
  return year <= thisYear ? year : null
}

export function signedYearOf(iso?: string | null): number | null {
  const parsed = parseEventIsoDate(iso)
  return parsed ? toSignedYear(parsed.era, parsed.year) : null
}

export interface AliveEntry {
  person: Person
  age: number
  /** 그해에 맡고 있던 자리 */
  office: string | null
  /** 나라를 이끌던 자리가 2, 다른 자리가 1 */
  officeRank: number
}

export interface PolityEntry {
  polity: HistoricalCountry
  change: 'founded' | 'ended' | null
}

export interface YearPage {
  happened: EventItem[]
  /** 그 전에 시작해 그해에도 이어지던 일 */
  ongoing: EventItem[]
  /** 그해를 살던 사람 — 나라를 이끌던 사람, 자리에 있던 사람, 이름난 사람 차례 */
  alive: AliveEntry[]
  born: Person[]
  died: Person[]
  polities: PolityEntry[]
  /** 적힌 일이 있는 가장 가까운 앞뒤 해 */
  previous: number | null
  next: number | null
}

/** 태어나고 떠난 해가 모두 분명한 사람만 살아 있었다고 말한다 */
function lifeYears(person: Person) {
  return {
    birth: person.isBirthDateUnknown ? null : toSignedYear(person.birthEra, person.birthYear),
    death:
      person.isAlive || person.isDeathDateUnknown
        ? null
        : toSignedYear(person.deathEra, person.deathYear),
  }
}

const LEADING_POSITIONS = ['HEAD_OF_STATE', 'HEAD_OF_GOVERNMENT']

/** 그해에 맡고 있던 자리. 여럿이면 나라를 이끌던 자리 */
function officeIn(person: Person, year: number): Pick<AliveEntry, 'office' | 'officeRank'> {
  let office: string | null = null
  let officeRank = 0
  for (const tenure of [
    ...(person.sovereignReigns ?? []),
    ...(person.governmentTenures ?? []),
  ]) {
    const start = toSignedYear(tenure.startEra, tenure.startYear) ?? signedYearOf(tenure.startDate)
    const end = toSignedYear(tenure.endEra, tenure.endYear) ?? signedYearOf(tenure.endDate)
    // 끝을 모르면, 살아 있는 사람만 아직 그 자리에 있다고 본다
    if (start === null || start > year || (end === null ? !person.isAlive : end < year)) continue
    const rank = LEADING_POSITIONS.includes(tenure.positionType ?? '') ? 2 : 1
    const title = tenure.positionDefinition?.title ?? tenure.title
    if (!title || rank <= officeRank) continue
    office = title
    officeRank = rank
  }
  return { office, officeRank }
}

export function buildYearPage(
  year: number,
  {
    events,
    persons,
    polities,
  }: { events: EventItem[]; persons: Person[]; polities: HistoricalCountry[] },
): YearPage {
  const happened: EventItem[] = []
  const ongoing: EventItem[] = []
  let previous: number | null = null
  let next: number | null = null
  for (const event of events) {
    const start = signedYearOf(event.startDate)
    if (start === null) continue
    if (start === year) happened.push(event)
    else if (start < year) {
      if (previous === null || start > previous) previous = start
      const end = signedYearOf(event.endDate)
      if (end !== null && end >= year) ongoing.push(event)
    } else if (next === null || start < next) next = start
  }

  const alive: AliveEntry[] = []
  const born: Person[] = []
  const died: Person[] = []
  for (const person of persons) {
    const { birth, death } = lifeYears(person)
    if (birth === year) born.push(person)
    if (death === year) died.push(person)
    const isLiving = death !== null ? death > year : Boolean(person.isAlive)
    if (birth !== null && birth < year && isLiving)
      alive.push({ person, age: yearsBetween(birth, year), ...officeIn(person, year) })
  }
  const fame = ({ person }: AliveEntry) =>
    (person.profileImageUrl ? 1000 : 0) + (person.influence ?? 0)
  // 어린아이보다 그때 일을 하던 사람이 먼저
  alive.sort(
    (left, right) =>
      right.officeRank - left.officeRank ||
      Number(right.age >= 15) - Number(left.age >= 15) || fame(right) - fame(left),
  )

  const mentions = new Map<string, number>()
  for (const event of [...happened, ...ongoing])
    for (const polity of event.relatedHistoricalCountries ?? [])
      mentions.set(polity.id, (mentions.get(polity.id) ?? 0) + 1)
  const standing: PolityEntry[] = []
  for (const polity of polities) {
    if (polity.entityKind === 'PERIOD' || polity.entityKind === 'PEOPLE') continue
    const start = toSignedYear(polity.startEra, polity.startYear)
    const end = toSignedYear(polity.endEra, polity.endYear)
    if (start === null || start > year || (end !== null && end < year)) continue
    standing.push({
      polity,
      change: start === year ? 'founded' : end === year ? 'ended' : null,
    })
  }
  standing.sort(
    (left, right) =>
      Number(Boolean(right.change)) - Number(Boolean(left.change)) ||
      (mentions.get(right.polity.id) ?? 0) - (mentions.get(left.polity.id) ?? 0) ||
      left.polity.name.localeCompare(right.polity.name, 'ko'),
  )

  return {
    happened: sortByStart(happened),
    ongoing: sortByStart(ongoing).reverse(),
    alive,
    born,
    died,
    polities: standing,
    previous,
    next,
  }
}
