/**
 * 참여 인물 초상 줄 — 누구를 어떤 순서로 세울지, 사건 때 몇 살이었는지. 화면 없이 테스트한다.
 */
import {
  comparePersons,
  contextScore,
  lifeSpanOf,
  type PersonPickerContext,
  type PickerPerson,
  signedYear,
} from '@/shared/ui/person-picker/person-picker.lib'

/** 초상 줄에 한 번에 서는 사람 수 / 더 보기까지 폈을 때 */
export const LINEUP_FIRST = 6
export const LINEUP_MAX = 12

const ADULT_AGE = 15

export interface EventMoment {
  year: number
  /** 모르면 null — 나이를 '무렵'으로 적는다 */
  month: number | null
  day: number | null
}

/** 사건 시작일 문자열에서 때를 읽는다. 1월 1일은 연도만 아는 사건의 자리 채움일 수 있어 월·일을 모르는 것으로 본다 */
export function eventMomentOf(
  startDate: string | null | undefined,
  year: number | null | undefined,
): EventMoment | null {
  if (year === null || year === undefined) return null
  const matched = /^-?\d{1,6}-(\d{2})(?:-(\d{2}))?/.exec(startDate ?? '')
  const month = matched ? Number(matched[1]) : null
  const day = matched?.[2] ? Number(matched[2]) : null
  if (month === 1 && (day === null || day === 1)) return { year, month: null, day: null }
  return { year, month, day }
}

/** 사건 때의 나이. 태어나기 전이거나 이미 세상을 떠난 뒤면 null */
export function ageAt(
  person: PickerPerson,
  moment: EventMoment | null,
): { age: number; approximate: boolean } | null {
  const birth = signedYear(person.birthEra, person.birthYear)
  if (!moment || birth === null) return null
  const death = signedYear(person.deathEra, person.deathYear)
  if (birth > moment.year || (death !== null && death < moment.year)) return null
  const age = moment.year - birth
  const { birthMonth, birthDay } = person
  if (!birthMonth || moment.month === null) return { age, approximate: true }
  if (birthMonth !== moment.month) {
    return { age: Math.max(0, birthMonth < moment.month ? age : age - 1), approximate: false }
  }
  if (!birthDay || moment.day === null) return { age, approximate: true }
  return { age: Math.max(0, birthDay <= moment.day ? age : age - 1), approximate: false }
}

/** '당시 45세' · '당시 45세 무렵' */
export function ageLabel(person: PickerPerson, moment: EventMoment | null): string | null {
  const found = ageAt(person, moment)
  if (!found) return null
  return `당시 ${found.age}세${found.approximate ? ' 무렵' : ''}`
}

/** 그 사건에 나설 수 있던 사람인지 — 태어나기 전·세상을 떠난 뒤·어린아이면 아니다. 생년을 모르면 막지 않는다 */
export function couldTakePart(person: PickerPerson, moment: EventMoment | null): boolean {
  if (!moment || holdsOfficeAt(person, moment)) return true
  const birth = signedYear(person.birthEra, person.birthYear)
  const death = signedYear(person.deathEra, person.deathYear)
  if (death !== null && death < moment.year) return false
  if (birth === null) return true
  const found = ageAt(person, moment)
  return found !== null && found.age >= ADULT_AGE
}

// ── 그때의 직위 ─────────────────────────────────────────────────────────────

interface OfficeRecord {
  positionType?: string | null
  title?: string | null
  positionDefinition?: { title?: string | null; positionType?: string | null } | null
  country?: { id?: string; name?: string | null } | null
  historicalCountry?: { id?: string; name?: string | null } | null
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: string | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
}

const officesOf = (person: PickerPerson): OfficeRecord[] => [
  ...((person as { sovereignReigns?: OfficeRecord[] }).sovereignReigns ?? []),
  ...((person as { governmentTenures?: OfficeRecord[] }).governmentTenures ?? []),
]

/** 때를 앞뒤로 견준다 — 어느 한쪽이라도 월·일을 모르면 거기까지는 같은 때로 본다 */
function compareMoments(left: EventMoment, right: EventMoment): number {
  if (left.year !== right.year) return left.year - right.year
  if (!left.month || !right.month) return 0
  if (left.month !== right.month) return left.month - right.month
  if (!left.day || !right.day) return 0
  return left.day - right.day
}

type OfficePhase = 'now' | 'before' | 'after'

function phaseOf(office: OfficeRecord, moment: EventMoment): OfficePhase | null {
  const startYear = signedYear(office.startEra, office.startYear)
  if (startYear === null) return null
  const start = { year: startYear, month: office.startMonth ?? null, day: office.startDay ?? null }
  if (compareMoments(start, moment) > 0) return 'after'
  const endYear = signedYear(office.endEra, office.endYear)
  if (endYear === null) return 'now'
  const end = { year: endYear, month: office.endMonth ?? null, day: office.endDay ?? null }
  return compareMoments(end, moment) < 0 ? 'before' : 'now'
}

const typeOf = (office: OfficeRecord) => office.positionDefinition?.positionType ?? office.positionType ?? ''
const LEADER_TYPES = ['HEAD_OF_STATE', 'REGENT', 'HEAD_OF_GOVERNMENT']
const officeWeight = (office: OfficeRecord) => {
  const order = LEADER_TYPES.indexOf(typeOf(office))
  return order < 0 ? LEADER_TYPES.length : order
}

/** 사건 때의 직위 — 여럿이면 국가원수·섭정·정부수반 순으로 하나 */
export function officeAt(person: PickerPerson, moment: EventMoment | null): OfficeRecord | null {
  if (!moment) return null
  const held = officesOf(person).filter((office) => phaseOf(office, moment) === 'now')
  return held.sort((left, right) => officeWeight(left) - officeWeight(right))[0] ?? null
}
const holdsOfficeAt = (person: PickerPerson, moment: EventMoment | null) => officeAt(person, moment) !== null

const officeText = (office: OfficeRecord): string | null => {
  const title = office.positionDefinition?.title ?? office.title
  if (!title) return null
  return [office.historicalCountry?.name ?? office.country?.name, title].filter(Boolean).join(' ')
}

/**
 * 그 사람을 알아보게 하는 직위 한 줄 — '프로이센 왕국 국왕' · '훗날 프로이센 왕국 국왕' · '전 사르데냐 왕국 국왕'.
 * 이름이 같은 두 사람(1815년의 프리드리히 빌헬름 3세와 왕자이던 4세)을 여기서 가른다.
 */
export function officeLabel(person: PickerPerson, moment: EventMoment | null): string | null {
  if (!moment) return null
  const now = officeAt(person, moment)
  if (now) return officeText(now)
  const past = (phase: OfficePhase) =>
    officesOf(person)
      .filter((office) => phaseOf(office, moment) === phase)
      .sort((left, right) => officeWeight(left) - officeWeight(right))[0]
  const before = past('before')
  const later = past('after')
  const text = before ? officeText(before) : later ? officeText(later) : null
  return text ? `${before ? '전' : '훗날'} ${text}` : null
}

/** 그 사람이 선 나라의 참여국 키(h:역사 국가 · m:현대 국가) — 그때 맡은 직위의 나라가 먼저, 다음이 국적 */
export function nationKeysOf(person: PickerPerson, moment: EventMoment | null): string[] {
  const office = officeAt(person, moment)
  return [
    office?.historicalCountry?.id && `h:${office.historicalCountry.id}`,
    office?.country?.id && `m:${office.country.id}`,
    person.historicalCountryId && `h:${person.historicalCountryId}`,
    person.countryId && `m:${person.countryId}`,
  ].filter((key): key is string => Boolean(key))
}

/** 나라의 진영을 따라 인물의 진영을 정한다 — 그 나라가 참여국이 아니거나 진영이 없으면 null */
export function sideFromNation<Slot extends string>(
  person: PickerPerson,
  moment: EventMoment | null,
  sideByNation: Partial<Record<string, Slot>>,
): Slot | null {
  for (const key of nationKeysOf(person, moment)) {
    const slot = sideByNation[key]
    if (slot) return slot
  }
  return null
}

/**
 * 초상 줄에 설 사람들 — 그때 살아 있던 어른(또는 그때 직위가 있던 사람)만.
 * 순서: 그때의 국가원수·수반 → 다른 직위에 있던 사람 → 사진 있는 사람 → 이름.
 * 참여국 밖의 사람은 섞지 않고 others로 가른다(워털루에 도쿠가와 쇼군이 끼지 않게).
 * 고른 사람도 제자리에 남는다(누를 때마다 줄이 당겨지면 다음 사람을 잘못 누른다).
 */
export function lineupPeople(
  persons: ReadonlyArray<PickerPerson>,
  context: PersonPickerContext | null | undefined,
  eventMoment?: EventMoment | null,
): { main: PickerPerson[]; others: PickerPerson[] } {
  if (!context) return { main: [], others: [] }
  const moment = eventMoment ?? eventMomentOf(null, context.fromYear)
  const nations = new Set(context.countryIds ?? [])
  const byRelevance = comparePersons('relevance', context)
  const weight = (person: PickerPerson) => {
    const office = officeAt(person, moment)
    if (!office) return 2
    return LEADER_TYPES.includes(typeOf(office)) ? 0 : 1
  }
  const isOurs = (person: PickerPerson) =>
    nations.size === 0 || nationKeysOf(person, moment).some((key) => nations.has(key.slice(2)))
  const standing = persons
    .filter((person) => {
      if (!moment) return isOurs(person)
      if (!couldTakePart(person, moment)) return false
      const span = lifeSpanOf(person)
      // 생몰도 활동기도 모르면 그때 사람인지 알 수 없다 — 참여국 인물만 세운다
      if (span.from === null && span.to === null) return nations.size > 0 && isOurs(person)
      return contextScore(person, { ...context, countryIds: [] }) > 0 || officeAt(person, moment) !== null
    })
    .map((person) => ({ person, weight: weight(person) }))
    .sort(
      (left, right) =>
        left.weight - right.weight ||
        Number(Boolean(right.person.profileImageUrl)) - Number(Boolean(left.person.profileImageUrl)) ||
        byRelevance(left.person, right.person),
    )
    .map((item) => item.person)
  return {
    main: standing.filter(isOurs).slice(0, LINEUP_MAX),
    others: standing.filter((person) => !isOurs(person)).slice(0, LINEUP_MAX),
  }
}
