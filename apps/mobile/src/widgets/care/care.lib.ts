import type { EventItem, Person } from '@/src/shared/api/types'
import {
  formatEventPeriodShort,
  formatPersonLifespan,
  parseEventIsoDate,
  toSignedYear,
} from '@/src/shared/lib/date'
import { nav, type RecordKind } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, splitNameNote } from '@/src/shared/lib/text'

/** 어딘가 이상해 보이는 기록. 맞는 것일 수도 있어 사람이 보고 정한다 */
export interface Doubt {
  /** 넘긴 것을 기억하는 열쇠 — 적힌 값이 바뀌면 다시 묻는다 */
  key: string
  kind: RecordKind
  title: string
  imageUrl?: string | null
  /** 무엇이 이상한지 한마디 */
  reason: string
  /** 견주어 볼 때와 이름 */
  detail: string
  open: () => void
}

/** 상위 사건의 앞뒤로 이만큼은 벗어나도 이상하지 않다 */
const LOOSE_YEARS = 5
const LONGEST_LIFE = 105
const YOUNGEST_PARENT = 13
/** 이름이 비슷해도 이보다 멀면 다른 일이다 */
const SAME_EVENT_YEARS = 30
const SHORTEST_NAME = 5

function yearOf(iso?: string | null): number | null {
  const parsed = parseEventIsoDate(iso)
  return parsed ? toSignedYear(parsed.era, parsed.year) : null
}

/** 앞뒤를 견줄 수. 달이나 날을 모르면 그해·그달의 끝으로 보아 억울한 일이 없게 한다 */
function dayKey(
  iso: string | null | undefined,
  precision: string | null | undefined,
  isEnd: boolean,
): number | null {
  const parsed = parseEventIsoDate(iso)
  const year = yearOf(iso)
  if (!parsed || year === null) return null
  const loose = isEnd ? 99 : 0
  const month = precision === 'year' ? loose : (parsed.month ?? loose)
  const day =
    precision === 'year' || precision === 'month' ? loose : (parsed.day ?? loose)
  return year * 10000 + month * 100 + day
}

const yearText = (year: number) => (year < 0 ? `기원전 ${-year}` : `${year}`)

const bareTitle = (title: string) =>
  title.replace(/\([^)]*\)|[\s·'‘’"“”,—–-]/g, '')

function findTwins(events: EventItem[]): Doubt[] {
  const entries = events.map((event) => ({
    event,
    bare: bareTitle(event.title),
    year: yearOf(event.startDate),
  }))
  const found: Doubt[] = []
  entries.forEach((short, index) => {
    if (short.bare.length < SHORTEST_NAME || short.year === null) return
    entries.forEach((long, otherIndex) => {
      if (index === otherIndex || long.year === null || !long.bare.endsWith(short.bare)) return
      // 이름이 똑같으면 한 번만
      if (long.bare === short.bare && index > otherIndex) return
      if (long.event.type !== short.event.type) return
      if (Math.abs(long.year - (short.year ?? 0)) > SAME_EVENT_YEARS) return
      if (
        long.event.parentEventId === short.event.id ||
        short.event.parentEventId === long.event.id
      )
        return
      found.push({
        key: `twin:${short.event.id}:${long.event.id}`,
        kind: 'event',
        title: long.event.title,
        imageUrl: long.event.thumbnail,
        reason: '같은 일이 두 번 적힌 것 같아요',
        detail: `${formatEventPeriodShort(long.event)} · ‘${short.event.title}’ ${formatEventPeriodShort(short.event)}`,
        open: () => nav.toEventDetail(long.event.id),
      })
    })
  })
  return found
}

function findEventDoubts(events: EventItem[]): Doubt[] {
  const byId = new Map(events.map((event) => [event.id, event]))
  const found: Doubt[] = []
  for (const event of events) {
    const startKey = dayKey(event.startDate, event.startDatePrecision, false)
    const endKey = dayKey(event.endDate, event.endDatePrecision, true)
    if (startKey !== null && endKey !== null && endKey < startKey)
      found.push({
        key: `order:${event.id}:${event.startDate}:${event.endDate}`,
        kind: 'event',
        title: event.title,
        imageUrl: event.thumbnail,
        reason: '끝난 날이 시작한 날보다 빨라요',
        detail: formatEventPeriodShort(event),
        open: () => nav.toEventEdit(event.id, 'basic'),
      })
    const parent = event.parentEventId ? byId.get(event.parentEventId) : undefined
    const start = yearOf(event.startDate)
    const parentStart = yearOf(parent?.startDate)
    const parentEnd = yearOf(parent?.endDate)
    if (!parent || start === null || parentStart === null) continue
    const isEarly = start < parentStart - LOOSE_YEARS
    const isLate = parentEnd !== null && start > parentEnd + LOOSE_YEARS
    if (isEarly || isLate)
      found.push({
        key: `range:${event.id}:${parent.id}:${start}`,
        kind: 'event',
        title: event.title,
        imageUrl: event.thumbnail,
        reason: isEarly ? '상위 사건보다 훨씬 먼저예요' : '상위 사건이 끝나고 한참 뒤예요',
        detail: `${yearText(start)} · ‘${splitNameNote(parent.title).main}’ ${yearText(parentStart)}${parentEnd === null || parentEnd === parentStart ? '' : ` – ${yearText(parentEnd)}`}`,
        open: () => nav.toEventDetail(event.id),
      })
  }
  return found
}

function findPersonDoubts(persons: Person[]): Doubt[] {
  const byId = new Map(persons.map((person) => [person.id, person]))
  const birthOf = (person?: Person) =>
    !person || person.isBirthDateUnknown
      ? null
      : toSignedYear(person.birthEra, person.birthYear)
  const found: Doubt[] = []
  for (const person of persons) {
    const birth = birthOf(person)
    if (birth === null) continue
    const add = (rule: string, reason: string, detail = formatPersonLifespan(person)) =>
      found.push({
        key: `${rule}:${person.id}:${birth}:${person.deathYear}`,
        kind: 'person',
        title: formatPersonDisplayName(person),
        imageUrl: person.profileImageUrl,
        reason,
        detail,
        open: () => nav.toPersonEdit(person.id, 'life'),
      })
    const death =
      person.isAlive || person.isDeathDateUnknown
        ? null
        : toSignedYear(person.deathEra, person.deathYear)
    if (death !== null && death < birth)
      add('life', '태어나기 전에 떠났다고 적혀 있어요')
    else if (death !== null && death - birth > LONGEST_LIFE)
      add('life', `${death - birth}년을 살았다고 적혀 있어요`)
    for (const parentId of [person.fatherId, person.motherId]) {
      const parent = parentId ? byId.get(parentId) : undefined
      const parentBirth = birthOf(parent)
      if (!parent || parentBirth === null || birth - parentBirth >= YOUNGEST_PARENT) continue
      add(
        `parent-${parent.id}`,
        '부모와 나이 차이가 맞지 않아요',
        `${formatPersonLifespan(person)} · ‘${formatPersonDisplayName(parent)}’ ${formatPersonLifespan(parent)}`,
      )
    }
  }
  return found
}

export function findDoubts(events: EventItem[], persons: Person[]): Doubt[] {
  return [...findPersonDoubts(persons), ...findTwins(events), ...findEventDoubts(events)]
}

export type GapKey = 'story' | 'nation' | 'photo' | 'biography'

export interface GapGroup {
  key: GapKey
  label: string
  /** 목록 머리 아래 한마디 */
  hint: string
  unit: string
  total: number
  records: {
    kind: RecordKind
    id: string
    title: string
    note: string
    imageUrl?: string | null
    domain?: string | null
    open: () => void
  }[]
}

const isBlank = (text?: string | null) => !text || text.replace(/<[^>]*>|&nbsp;|\s/g, '') === ''

/** 아직 비어 있는 칸 — 많이 얽힌 사건, 이름난 사람부터 채우게 늘어놓는다 */
export function findGaps(events: EventItem[], persons: Person[]): GapGroup[] {
  const weight = (event: EventItem) =>
    (event.childEvents?.length ?? 0) * 10 + (event.parentEventId ? 0 : 5)
  const eventGroup = (
    key: GapKey,
    label: string,
    hint: string,
    step: 'story' | 'participants',
    isEmpty: (event: EventItem) => boolean,
  ): GapGroup => ({
    key,
    label,
    hint,
    unit: '건',
    total: events.length,
    records: events
      .filter(isEmpty)
      .sort((left, right) => weight(right) - weight(left))
      .map((event) => ({
        kind: 'event',
        id: event.id,
        title: event.title,
        note: [
          formatEventPeriodShort(event),
          event.parentEvent ? `‘${event.parentEvent.title}’의 하위` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        imageUrl: event.thumbnail,
        domain: event.domain,
        open: () => nav.toEventEdit(event.id, step),
      })),
  })
  const personGroup = (
    key: GapKey,
    label: string,
    hint: string,
    step: 'name' | 'story',
    isEmpty: (person: Person) => boolean,
  ): GapGroup => ({
    key,
    label,
    hint,
    unit: '명',
    total: persons.length,
    records: persons
      .filter(isEmpty)
      .sort((left, right) => (right.influence ?? 0) - (left.influence ?? 0))
      .map((person) => ({
        kind: 'person',
        id: person.id,
        title: formatPersonDisplayName(person),
        note: [person.regnalName, formatPersonLifespan(person)].filter(Boolean).join(' · '),
        imageUrl: person.profileImageUrl,
        open: () => nav.toPersonEdit(person.id, step),
      })),
  })
  return [
    eventGroup(
      'story',
      '사건 개요',
      '누르면 이야기를 적는 칸이 바로 열려요',
      'story',
      (event) => isBlank(event.description),
    ),
    eventGroup(
      'nation',
      '사건에 얽힌 나라',
      '누르면 나라를 고르는 칸이 바로 열려요',
      'participants',
      (event) =>
        !event.relatedCountries?.length && !event.relatedHistoricalCountries?.length,
    ),
    personGroup(
      'photo',
      '인물 사진',
      '누르면 사진을 넣는 칸이 바로 열려요',
      'name',
      (person) => !person.profileImageUrl,
    ),
    personGroup(
      'biography',
      '인물 소개',
      '누르면 이야기를 적는 칸이 바로 열려요',
      'story',
      (person) => isBlank(person.biography),
    ),
  ]
}
