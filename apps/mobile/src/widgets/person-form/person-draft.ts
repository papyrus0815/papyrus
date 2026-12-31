import type {
  CreatePersonPayload,
  DateInfoPayload,
  PersonDetail,
  PersonFormAssistResponse,
} from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import {
  formatPersonDisplayName,
  preserveRichHtmlIfUnchanged,
  stripHtmlToPlain,
} from '@/src/shared/lib/text'
import type { HistoricalDateFieldValue } from '@/src/shared/ui/date-line'

export interface NicknameDraft {
  nickname: string
  type: string | null
  reason: string
}

export interface PersonSectionDraft {
  id?: string
  title: string
  content: string
  /** 앱에는 고르는 자리가 없지만 웹에서 정한 종류를 그대로 돌려보낸다 */
  sectionType?: string | null
}

export interface ParentDraft {
  id: string
  name: string
}

export interface PersonDraft {
  profileImageUrl: string | null
  surname: string
  name: string
  middleName: string
  originalName: string
  nameDisplayOrder: 'korean' | 'western' | null
  gender: string | null
  birth: HistoricalDateFieldValue
  birthPlace: string
  isAlive: boolean
  death: HistoricalDateFieldValue
  deathType: string | null
  deathCause: string
  deathPlace: string
  nation: { id: string; isHistorical: boolean } | null
  dynastyId: string | null
  father: ParentDraft | null
  mother: ParentDraft | null
  influence: string
  biography: string
  nicknames: NicknameDraft[]
  sections: PersonSectionDraft[]
}

const EMPTY_DATE: HistoricalDateFieldValue = {
  era: 'AD',
  year: '',
  month: '',
  day: '',
  isUnknown: false,
  isApproximate: false,
}

export function emptyPersonDraft(preset?: {
  countryId?: string
  dynastyId?: string
}): PersonDraft {
  return {
    profileImageUrl: null,
    surname: '',
    name: '',
    middleName: '',
    originalName: '',
    nameDisplayOrder: null,
    gender: null,
    birth: { ...EMPTY_DATE },
    birthPlace: '',
    isAlive: false,
    death: { ...EMPTY_DATE },
    deathType: null,
    deathCause: '',
    deathPlace: '',
    nation: preset?.countryId
      ? { id: preset.countryId, isHistorical: false }
      : null,
    dynastyId: preset?.dynastyId ?? null,
    father: null,
    mother: null,
    influence: '',
    biography: '',
    nicknames: [],
    sections: [],
  }
}

function dateField(source: {
  era?: string | null
  year?: number | null
  month?: number | null
  day?: number | null
  precision?: string | null
  isUnknown?: boolean | null
  isApproximate?: boolean | null
}): HistoricalDateFieldValue {
  // 연도까지만 아는 날짜에 자리만 채운 1월 1일이 딸려 와도 아는 데까지만 보인다
  const knowsMonth = source.precision !== 'year'
  const knowsDay = knowsMonth && source.precision !== 'month'
  return {
    era: source.era === 'BC' ? 'BC' : 'AD',
    year: source.year ? String(source.year) : '',
    month: knowsMonth && source.month ? String(source.month) : '',
    day: knowsDay && source.day ? String(source.day) : '',
    isUnknown: Boolean(source.isUnknown),
    isApproximate: Boolean(source.isApproximate),
  }
}

export function draftFromPerson(person: PersonDetail): PersonDraft {
  const historicalId =
    person.historicalCountryId ??
    (person.country?.isHistorical ? person.country.id : null)
  return {
    profileImageUrl: person.profileImageUrl ?? null,
    surname: person.surname ?? '',
    name: person.name ?? '',
    middleName: person.middleName ?? '',
    originalName: person.originalName ?? '',
    nameDisplayOrder:
      person.nameDisplayOrder === 'korean' ||
      person.nameDisplayOrder === 'western'
        ? person.nameDisplayOrder
        : null,
    gender: person.gender ?? null,
    birth: dateField({
      era: person.birthEra,
      year: person.birthYear,
      month: person.birthMonth,
      day: person.birthDay,
      precision: person.birthDatePrecision,
      isUnknown: person.isBirthDateUnknown,
      isApproximate: person.isBirthDateApproximate,
    }),
    // 상세 화면이 보여 주는 이름과 같은 것을 고치게 한다
    birthPlace: person.birthPlaceHistoricalLabel || person.birthPlaceText || '',
    isAlive: Boolean(person.isAlive),
    death: dateField({
      era: person.deathEra,
      year: person.deathYear,
      month: person.deathMonth,
      day: person.deathDay,
      precision: person.deathDatePrecision,
      isUnknown: person.isDeathDateUnknown,
      isApproximate: person.isDeathDateApproximate,
    }),
    deathType: person.deathType ?? null,
    deathCause: person.deathCause ?? '',
    deathPlace: person.deathPlaceHistoricalLabel || person.deathPlaceText || '',
    nation: historicalId
      ? { id: historicalId, isHistorical: true }
      : person.countryId
        ? { id: person.countryId, isHistorical: false }
        : null,
    dynastyId: person.dynastyId ?? null,
    father: person.father
      ? { id: person.father.id, name: formatPersonDisplayName(person.father) }
      : null,
    mother: person.mother
      ? { id: person.mother.id, name: formatPersonDisplayName(person.mother) }
      : null,
    influence:
      typeof person.influence === 'number' ? String(person.influence) : '',
    biography: stripHtmlToPlain(person.biography),
    nicknames: (person.nicknames ?? []).map((alias) => ({
      nickname: alias.nickname,
      type: alias.type,
      reason: alias.reason ?? '',
    })),
    sections: (person.biographySections ?? []).map((section) => ({
      id: section.id,
      title: section.title,
      content: stripHtmlToPlain(section.content),
      sectionType: section.sectionType,
    })),
  }
}

function numberOf(text: string): number | null {
  const parsed = parseInt(text.trim(), 10)
  return Number.isNaN(parsed) ? null : parsed
}

function datePayload(field: HistoricalDateFieldValue): DateInfoPayload | null {
  const year = numberOf(field.year)
  if (field.isUnknown || !year) return null
  const month = numberOf(field.month) ?? undefined
  return {
    era: field.era,
    year,
    month,
    day: month ? (numberOf(field.day) ?? undefined) : undefined,
  }
}

/** 저장할 수 없는 날짜면 무엇이 이상한지. 괜찮으면 null */
function dateProblem(
  field: HistoricalDateFieldValue,
  what: string,
): string | null {
  if (field.isUnknown) return null
  const year = numberOf(field.year)
  const month = numberOf(field.month)
  const day = numberOf(field.day)
  if (!year) {
    return month || day ? `${what} 해를 적어 주세요.` : null
  }
  if (month === null) {
    return day !== null ? `${what} 달을 적어 주세요.` : null
  }
  if (month < 1 || month > 12) return `${what} 달은 1월부터 12월까지예요.`
  if (day === null) return null
  // 옛 달력에는 없던 날도 있어 가장 긴 달력으로만 거른다
  const lastDay = month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31
  return day < 1 || day > lastDay ? `${month}월은 ${lastDay}일까지예요.` : null
}

/** 태어나서 떠날 때까지의 햇수. 달·날까지 알면 만 나이, 아니면 어림 */
export function livedYears(
  draft: PersonDraft,
): { years: number; isExact: boolean } | null {
  if (draft.isAlive) return null
  const birth = datePayload(draft.birth)
  const death = datePayload(draft.death)
  if (!birth || !death) return null
  const birthYear = toSignedYear(birth.era, birth.year) ?? 0
  const deathYear = toSignedYear(death.era, death.year) ?? 0
  // 기원전 1년 다음은 서기 1년이다 — 0년이 없다
  const years = deathYear - birthYear - (birthYear < 0 && deathYear > 0 ? 1 : 0)
  if (!birth.month || !death.month || !birth.day || !death.day) {
    return { years, isExact: false }
  }
  const beforeBirthday =
    death.month * 100 + death.day < birth.month * 100 + birth.day
  return {
    years: beforeBirthday ? years - 1 : years,
    isExact: !draft.birth.isApproximate && !draft.death.isApproximate,
  }
}

export function lifeProblem(draft: PersonDraft): string | null {
  const birthProblem = dateProblem(draft.birth, '태어난')
  if (birthProblem) return birthProblem
  if (draft.isAlive) return null
  const deathProblem = dateProblem(draft.death, '떠난')
  if (deathProblem) return deathProblem
  const lived = livedYears(draft)
  return lived && lived.years < 0 ? '떠난 날이 태어난 날보다 앞서요.' : null
}

function fullPayload(
  draft: PersonDraft,
  original?: PersonDetail,
): CreatePersonPayload {
  const influence = numberOf(draft.influence)
  const whenDead = <Value,>(value: Value) => (draft.isAlive ? null : value)
  return {
    name: draft.name.trim(),
    surname: draft.surname.trim() || null,
    middleName: draft.middleName.trim() || null,
    originalName: draft.originalName.trim() || null,
    nameDisplayOrder: draft.nameDisplayOrder,
    gender: draft.gender,
    profileImageUrl: draft.profileImageUrl,
    birth: datePayload(draft.birth),
    isBirthDateUnknown: Boolean(draft.birth.isUnknown),
    isBirthDateApproximate: Boolean(
      !draft.birth.isUnknown && draft.birth.isApproximate,
    ),
    birthPlaceText: draft.birthPlace.trim() || null,
    isAlive: draft.isAlive,
    death: whenDead(datePayload(draft.death)),
    isDeathDateUnknown: !draft.isAlive && Boolean(draft.death.isUnknown),
    isDeathDateApproximate: Boolean(
      !draft.isAlive && !draft.death.isUnknown && draft.death.isApproximate,
    ),
    deathType: whenDead(draft.deathType),
    deathCause: whenDead(draft.deathCause.trim() || null),
    deathPlaceText: whenDead(draft.deathPlace.trim() || null),
    countryId:
      draft.nation && !draft.nation.isHistorical ? draft.nation.id : null,
    historicalCountryId: draft.nation?.isHistorical ? draft.nation.id : null,
    dynastyId: draft.dynastyId,
    fatherId: draft.father?.id ?? null,
    motherId: draft.mother?.id ?? null,
    influence:
      influence === null ? null : Math.min(100, Math.max(0, influence)),
    biography: original
      ? preserveRichHtmlIfUnchanged(original.biography, draft.biography)
      : draft.biography.trim() || null,
    nicknames: draft.nicknames
      .filter((alias) => alias.nickname.trim())
      .map((alias, aliasIndex) => ({
        nickname: alias.nickname.trim(),
        type: alias.type ?? undefined,
        priority: aliasIndex,
        reason: alias.reason.trim() || null,
      })),
    sections: draft.sections
      .filter((section) => section.title.trim() || section.content.trim())
      .map((section, sectionIndex) => {
        const before = original?.biographySections?.find(
          (existing) => existing.id === section.id,
        )
        return {
          id: section.id,
          title: section.title.trim() || `단락 ${sectionIndex + 1}`,
          // 글이 그대로면 웹에서 꾸민 서식까지 그대로 둔다
          content:
            (before
              ? preserveRichHtmlIfUnchanged(before.content, section.content)
              : section.content.trim()) ?? '',
          order: sectionIndex,
          sectionType: section.sectionType ?? undefined,
        }
      }),
  }
}

export function createPayload(draft: PersonDraft): CreatePersonPayload {
  return fullPayload(draft)
}

type PayloadKey = keyof CreatePersonPayload

/** 하나가 바뀌면 함께 보내야 뜻이 맞는 칸들 */
const PAYLOAD_GROUPS: PayloadKey[][] = [
  ['birth', 'isBirthDateUnknown', 'isBirthDateApproximate'],
  ['isAlive', 'death', 'isDeathDateUnknown', 'isDeathDateApproximate'],
  ['countryId', 'historicalCountryId'],
]

/**
 * 고친 칸만 보낸다. 앱이 보여 주지 않는 것(옛 나라와 함께 이어 둔 오늘날 나라 등)을
 * 모르는 채로 덮어쓰지 않기 위해서다. 고친 것이 없으면 null.
 */
export function updatePayload(
  before: PersonDraft,
  after: PersonDraft,
  original: PersonDetail,
): Partial<CreatePersonPayload> | null {
  const beforePayload = fullPayload(before, original)
  const afterPayload = fullPayload(after, original)
  const changed = new Set<PayloadKey>(
    (Object.keys(afterPayload) as PayloadKey[]).filter(
      (key) =>
        JSON.stringify(beforePayload[key]) !== JSON.stringify(afterPayload[key]),
    ),
  )
  if (changed.size === 0) return null
  for (const group of PAYLOAD_GROUPS) {
    if (group.some((key) => changed.has(key))) {
      group.forEach((key) => changed.add(key))
    }
  }
  const payload: Partial<CreatePersonPayload> = Object.fromEntries(
    [...changed].map((key) => [key, afterPayload[key]]),
  )
  // 상세는 '그때 부르던 곳 이름'을 먼저 보인다 — 함께 고쳐야 고친 이름이 보인다
  if (changed.has('birthPlaceText')) {
    payload.birthPlaceHistoricalLabel = afterPayload.birthPlaceText
  }
  if (changed.has('deathPlaceText')) {
    payload.deathPlaceHistoricalLabel = afterPayload.deathPlaceText
  }
  return payload
}

const compact = (text: string) => text.replace(/[\s·-]+/g, '').toLowerCase()

/** AI가 찾은 것을 빈칸에 채운다. overwrite면 적어 둔 칸도 새로 쓴다 */
export function applyAiAnswer(
  draft: PersonDraft,
  answer: PersonFormAssistResponse,
  overwrite: boolean,
): { draft: PersonDraft; filledLabels: string[] } {
  const next: PersonDraft = { ...draft }
  const labels = new Set<string>()
  const canFill = (isEmpty: boolean) => overwrite || isEmpty

  // 이름 칸에 '이순신'을 통째로, '비스마르크'처럼 성만, 또는 'Bismarck'처럼 원어로 적었으면
  // 성과 이름으로 나눠 준다 — 그대로 두면 성이 두 번 붙는다
  const typedName = compact(draft.name)
  const wroteFullName =
    !draft.surname.trim() &&
    Boolean(answer.surname && answer.name && typedName) &&
    [
      `${answer.surname}${answer.name}`,
      `${answer.name}${answer.middleName ?? ''}${answer.surname}`,
      answer.surname ?? '',
      answer.originalName ?? '',
      ...(answer.originalName ?? '').split(/\s+/),
    ].some((candidate) => compact(candidate) === typedName)
  if (answer.surname && (canFill(!draft.surname.trim()) || wroteFullName)) {
    next.surname = answer.surname
    labels.add('이름')
  }
  if (answer.name && (canFill(!draft.name.trim()) || wroteFullName)) {
    next.name = answer.name
    labels.add('이름')
  }
  if (answer.middleName && canFill(!draft.middleName.trim())) {
    next.middleName = answer.middleName
    labels.add('이름')
  }
  if (answer.originalName && canFill(!draft.originalName.trim())) {
    next.originalName = answer.originalName
    labels.add('원어 이름')
  }
  if (
    answer.nameDisplayOrder &&
    (canFill(draft.nameDisplayOrder === null) || wroteFullName)
  ) {
    next.nameDisplayOrder = answer.nameDisplayOrder
  }
  if (answer.gender && canFill(!draft.gender)) {
    next.gender = answer.gender
    labels.add('성별')
  }

  const isBlankDate = (field: HistoricalDateFieldValue) =>
    !field.year.trim() && !field.isUnknown
  if (
    (answer.birth.year != null || answer.birth.isUnknown) &&
    canFill(isBlankDate(draft.birth))
  ) {
    next.birth = dateField(answer.birth)
    labels.add('태어난 날')
  }
  const birthPlace =
    answer.birthPlace?.historicalLabel || answer.birthPlace?.modernName
  if (birthPlace && canFill(!draft.birthPlace.trim())) {
    next.birthPlace = birthPlace
    labels.add('태어난 곳')
  }

  if (
    (answer.isAlive || answer.death.year != null || answer.death.isUnknown) &&
    canFill(isBlankDate(draft.death) && !draft.isAlive)
  ) {
    next.isAlive = answer.isAlive
    next.death = answer.isAlive ? { ...EMPTY_DATE } : dateField(answer.death)
    labels.add('떠난 날')
  }
  if (!answer.isAlive && !next.isAlive) {
    if (answer.deathType && canFill(!draft.deathType)) {
      next.deathType = answer.deathType
      labels.add('떠난 까닭')
    }
    if (answer.deathCause && canFill(!draft.deathCause.trim())) {
      next.deathCause = answer.deathCause
      labels.add('떠난 까닭')
    }
    const deathPlace =
      answer.deathPlace?.historicalLabel || answer.deathPlace?.modernName
    if (deathPlace && canFill(!draft.deathPlace.trim())) {
      next.deathPlace = deathPlace
      labels.add('떠난 곳')
    }
  }

  const nationId = answer.matchedHistoricalCountryId ?? answer.matchedCountryId
  if (nationId && canFill(!draft.nation)) {
    next.nation = {
      id: nationId,
      isHistorical: Boolean(answer.matchedHistoricalCountryId),
    }
    labels.add('나라')
  }
  if (answer.matchedDynastyId && canFill(!draft.dynastyId)) {
    next.dynastyId = answer.matchedDynastyId
    labels.add('가문')
  }
  if (answer.father && canFill(!draft.father)) {
    next.father = { id: answer.father.personId, name: answer.father.name }
    labels.add('부모')
  }
  if (answer.mother && canFill(!draft.mother)) {
    next.mother = { id: answer.mother.personId, name: answer.mother.name }
    labels.add('부모')
  }

  if (answer.nicknames.length > 0) {
    const found = answer.nicknames.map((alias) => ({
      nickname: alias.nickname,
      type: alias.type || 'EPITHET',
      reason: alias.reason ?? '',
    }))
    const known = new Set(
      draft.nicknames.map((alias) => compact(alias.nickname)),
    )
    const fresh = found.filter((alias) => !known.has(compact(alias.nickname)))
    if (overwrite) {
      next.nicknames = found
      labels.add('별칭')
    } else if (fresh.length > 0) {
      next.nicknames = [...draft.nicknames, ...fresh]
      labels.add('별칭')
    }
  }
  if (answer.biography && canFill(!draft.biography.trim())) {
    next.biography = answer.biography
    labels.add('생애')
  }
  if (answer.sections.length > 0 && canFill(draft.sections.length === 0)) {
    next.sections = answer.sections.map((section) => ({
      title: section.title,
      content: section.content,
    }))
    labels.add('단락')
  }
  if (answer.influence != null && canFill(!draft.influence.trim())) {
    next.influence = String(answer.influence)
    labels.add('영향력')
  }
  return { draft: next, filledLabels: [...labels] }
}
