/**
 * AI 인물 초안의 인간관계 후보 → 관계 등록 요청·등록 창 초기값.
 *
 * 인물 등록 4단계(인간관계)가 쓴다. 후보마다 친밀도는 화면에서 바로 조정할 수 있고, 조정한 값이 여기로 들어온다.
 *
 * 날짜: 관계의 시작·종료일 칸은 DATETIME이라 1000년 이전·기원전 연도를 담지 못한다(인물 생몰과 같은 한계).
 * 그런 시기는 날짜 칸을 비우고 메모 끝에 '(시기: 기원전 343 – 기원전 340)'으로 남긴다.
 * 월·일을 모르면 1일로 채운다(관계 칸에는 정밀도 칸이 없다) — 메모의 근거 문장이 연도를 함께 적는다.
 */
import type {
  PersonFormAssistFamilyMember,
  PersonFormAssistRelationship,
  PersonFormAssistRelationshipDate,
  PersonFormAssistResponse,
} from '@/shared/api/ai-copilot'
import {
  type CreatePersonHumanRelationshipBody,
  type PersonHumanRelationshipItem,
  type PersonRelationshipTag,
  RELATIONSHIP_TAG_META,
} from '@/shared/api/person-human-relationships'

/**
 * 양쪽에서 똑같이 말할 수 있는 태그 — 이것만 붙은 일반 관계는 '양쪽 합의된 관계'(isMutual)로 저장한다.
 * 그래야 상대 인물 페이지에서도 '상대의 시점'이 아니라 같은 관계로 보인다.
 * 후원자·후원받은 자·기타는 방향이 있거나 알 수 없어 이 인물 시점으로 둔다.
 */
const SYMMETRIC_TAGS = new Set<PersonRelationshipTag>([
  'FRIEND',
  'CLOSE_FRIEND',
  'LOVER',
  'RIVAL',
  'ENEMY',
  'ALLY',
  'COLLEAGUE',
  'RELATIVE',
])

/** 대칭 관계인가 — 일반 관계이고 태그가 하나 이상, 모두 대칭 태그 */
export function aiRelationshipIsMutual(
  suggestion: Pick<PersonFormAssistRelationship, 'relationshipType' | 'tags'>,
): boolean {
  return (
    suggestion.relationshipType === 'GENERAL' &&
    suggestion.tags.length > 0 &&
    suggestion.tags.every((tag) => SYMMETRIC_TAGS.has(tag))
  )
}

/** 연결된 인물의 생몰 — 동명이인을 사람이 가려낼 수 있게(예: '1542–1607', '기원전 470–기원전 399') */
export function formatAiMatchedLifespan(
  person: PersonFormAssistRelationship['matchedPerson'],
): string | null {
  if (!person) return null
  const part = (era: 'BC' | 'AD' | null, year: number | null) =>
    year == null ? null : `${era === 'BC' ? '기원전 ' : ''}${year}`
  const birth = part(person.birthEra, person.birthYear)
  const death = part(person.deathEra, person.deathYear)
  if (!birth && !death) return null
  return `${birth ?? '?'}–${death ?? ''}`
}

/** 관계 날짜 칸이 받는 가장 이른 연도(MySQL DATETIME) */
const MIN_STORABLE_YEAR = 1000

const pad2 = (value: number) => String(value).padStart(2, '0')

/** 저장할 수 있는 날짜면 'YYYY-MM-DD', 아니면 null(기원전·1000년 이전) */
export function aiRelationshipDateToIso(
  date: PersonFormAssistRelationshipDate | null | undefined,
): string | null {
  if (!date || date.era === 'BC' || date.year < MIN_STORABLE_YEAR) return null
  const month = date.month ?? 1
  const day = date.month != null ? (date.day ?? 1) : 1
  return `${String(date.year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

function formatAiDate(date: PersonFormAssistRelationshipDate): string {
  const base = `${date.era === 'BC' ? '기원전 ' : ''}${date.year}`
  if (date.month == null) return base
  return date.day == null
    ? `${base}.${date.month}`
    : `${base}.${date.month}.${date.day}`
}

/** '1591 – 1597' · '1591 –' · '– 1597' · 모르면 null */
export function formatAiRelationshipPeriod(
  suggestion: Pick<PersonFormAssistRelationship, 'start' | 'end'>,
): string | null {
  const start = suggestion.start ? formatAiDate(suggestion.start) : null
  const end = suggestion.end ? formatAiDate(suggestion.end) : null
  if (!start && !end) return null
  if (start && end) return `${start} – ${end}`
  return start ? `${start} –` : `– ${end}`
}

/** 날짜 칸에 못 담는 시기가 있는가(기원전·1000년 이전) */
export function aiRelationshipPeriodNeedsNote(
  suggestion: Pick<PersonFormAssistRelationship, 'start' | 'end'>,
): boolean {
  return (
    (suggestion.start != null && aiRelationshipDateToIso(suggestion.start) == null) ||
    (suggestion.end != null && aiRelationshipDateToIso(suggestion.end) == null)
  )
}

/** 저장할 메모 — 근거 문장 + (날짜 칸에 못 담은 시기) */
export function aiRelationshipNote(
  suggestion: Pick<PersonFormAssistRelationship, 'start' | 'end' | 'note'>,
): string {
  const note = suggestion.note?.trim() ?? ''
  if (!aiRelationshipPeriodNeedsNote(suggestion)) return note
  const period = formatAiRelationshipPeriod(suggestion)
  const periodText = period ? `(시기: ${period})` : ''
  return [note, periodText].filter(Boolean).join(' ')
}

/** 사제 관계 방향 문구 — 등록 대상 기준('스승' = 상대가 스승) */
export function aiRelationshipRoleLabel(
  suggestion: Pick<PersonFormAssistRelationship, 'relationshipType' | 'subjectIsMentor'>,
): string | null {
  if (suggestion.relationshipType !== 'MENTOR') return null
  return suggestion.subjectIsMentor ? '제자' : '스승'
}

export function aiRelationshipTagLabels(tags: PersonRelationshipTag[]): string[] {
  return tags.map((tag) => RELATIONSHIP_TAG_META[tag]?.label ?? tag)
}

/** 화면에 보일 상대 이름 — 인물 DB에서 찾았으면 DB 이름 */
export function aiRelationshipPersonName(suggestion: PersonFormAssistRelationship): string {
  return suggestion.matchedPerson?.name?.trim() || suggestion.personName
}

/** 이미 등록한 관계인가 — 같은 상대·같은 유형 (서버도 같은 기준으로 중복을 거절한다) */
export function aiRelationshipMatchesRow(
  suggestion: PersonFormAssistRelationship,
  row: Pick<PersonHumanRelationshipItem, 'relationshipType' | 'otherPerson'>,
): boolean {
  return (
    suggestion.matchedPerson != null &&
    row.otherPerson?.id === suggestion.matchedPerson.personId &&
    row.relationshipType === suggestion.relationshipType
  )
}

/**
 * 바로 추가용 요청 — 상대를 못 찾았으면 null(사람이 등록 창에서 골라야 한다).
 * affinity는 화면에서 조정한 값(undefined면 AI 값).
 */
export function buildRelationshipCreateFromAiSuggestion(
  suggestion: PersonFormAssistRelationship,
  affinity?: number | null,
): CreatePersonHumanRelationshipBody | null {
  if (!suggestion.matchedPerson) return null
  const startDate = aiRelationshipDateToIso(suggestion.start)
  const endDate = aiRelationshipDateToIso(suggestion.end)
  const note = aiRelationshipNote(suggestion)
  const isMentor = suggestion.relationshipType === 'MENTOR'
  return {
    relatedPersonId: suggestion.matchedPerson.personId,
    relationshipType: suggestion.relationshipType,
    affinityLevel: affinity === undefined ? suggestion.affinityLevel : affinity,
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(note ? { note } : {}),
    ...(isMentor ? { subjectIsMentor: Boolean(suggestion.subjectIsMentor) } : {}),
    ...(suggestion.tags.length > 0 ? { tags: suggestion.tags } : {}),
    ...(isMentor ? {} : { isMutual: aiRelationshipIsMutual(suggestion) }),
  }
}

/** '고쳐서' — 인간관계 등록 창을 이 값으로 채워 연다(관계 섹션의 createPreset) */
export interface RelationshipCreatePreset {
  relatedPersonId: string | null
  relationshipType: 'MENTOR' | 'GENERAL'
  affinity: number | null
  subjectIsMentor: boolean
  /** 일반 관계 — 양쪽 합의된 관계로 저장할지 */
  isMutual: boolean
  tags: PersonRelationshipTag[]
  startDate: string
  endDate: string
  note: string
}

export function toRelationshipCreatePreset(
  suggestion: PersonFormAssistRelationship,
  affinity?: number | null,
): RelationshipCreatePreset {
  return {
    relatedPersonId: suggestion.matchedPerson?.personId ?? null,
    relationshipType: suggestion.relationshipType,
    affinity: affinity === undefined ? suggestion.affinityLevel : affinity,
    subjectIsMentor:
      suggestion.relationshipType === 'MENTOR' ? Boolean(suggestion.subjectIsMentor) : true,
    isMutual: aiRelationshipIsMutual(suggestion),
    tags: suggestion.tags,
    startDate: aiRelationshipDateToIso(suggestion.start) ?? '',
    endDate: aiRelationshipDateToIso(suggestion.end) ?? '',
    note: aiRelationshipNote(suggestion),
  }
}

/**
 * 미등록 상대를 등록할 때 AI 인물 초안에 줄 입력 — 이름만 주면 동명이인을 고를 수 있어 관계 맥락을 단서로 붙인다.
 * 맥락은 입력 원문(promptOrText)이 아니라 contextHint로 — 원문에 섞으면 약력이 그 관계 위주로 쓰인다.
 */
export function aiRelationshipPersonRequest(
  suggestion: Pick<PersonFormAssistRelationship, 'personName'>,
  subjectName: string,
): { promptOrText: string; contextHint: string | null } {
  const context = subjectName.trim()
  return {
    promptOrText: suggestion.personName,
    contextHint: context ? `${context}와(과) 관계가 있는 인물` : null,
  }
}

/** 방금 AI 초안으로 등록한 인물 → 관계 후보의 matchedPerson(이름·생몰은 초안 값) */
export function matchedPersonFromAiDraft(
  personId: string,
  draft: PersonFormAssistResponse,
): PersonFormAssistFamilyMember {
  const name =
    draft.nameDisplayOrder === 'western'
      ? [draft.name, draft.middleName, draft.surname].filter(Boolean).join(' ')
      : `${draft.surname ?? ''}${draft.name}`
  return {
    personId,
    name: name || draft.name,
    surname: draft.surname ?? null,
    gender: draft.gender ?? null,
    birthEra: draft.birth?.year != null ? draft.birth.era : null,
    birthYear: draft.birth?.year ?? null,
    deathEra: !draft.isAlive && draft.death?.year != null ? draft.death.era : null,
    deathYear: !draft.isAlive ? (draft.death?.year ?? null) : null,
    dynastyId: draft.matchedDynastyId ?? null,
    countryId: draft.matchedCountryId ?? null,
    historicalCountryId: draft.matchedHistoricalCountryId ?? null,
  }
}
