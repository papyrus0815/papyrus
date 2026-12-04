/**
 * 인물 AI 초안의 인간관계 후보 — 모델 출력(JSON) 정리와 상대 인물 고르기.
 *
 * 인물 등록 도우미가 가족 밖에서 이 인물과 관계가 분명한 사람(스승·제자·맹우·정적·라이벌 등)을 최대 5명 제안한다.
 * 저장은 인물을 만든 뒤 등록 4단계에서 사람이 확인하고 한다 — 여기서는 저장하지 않는다.
 *
 * AI에게 받는 값은 일부러 좁다: 상대 이름, 유형(사제·일반)과 사제 방향, 태그, 친밀도, 시기, 근거 한두 문장.
 * 신뢰도·권력 우위·격식은 사료에 숫자로 남는 값이 아니라 모델이 지어내기 쉬워서 받지 않는다(사람이 4단계에서 조정).
 */
import type {
  PersonFormAssistRelationshipDateDto,
  PersonFormAssistRelationshipTag,
} from '../domain/ai.types'

import { parseDateField } from './person-tenure-suggestions'

export const MAX_PERSON_RELATIONSHIP_SUGGESTIONS = 5

export const PERSON_RELATIONSHIP_TAGS: readonly PersonFormAssistRelationshipTag[] = [
  'FRIEND',
  'CLOSE_FRIEND',
  'LOVER',
  'RIVAL',
  'ENEMY',
  'ALLY',
  'COLLEAGUE',
  'PATRON',
  'CLIENT',
  'RELATIVE',
  'OTHER',
]

const TAG_SET = new Set<string>(PERSON_RELATIONSHIP_TAGS)

/**
 * 근거 문장이 혈족이라고 말하면 버린다 — 모델이 '가족 제외' 지시에도 형제·이복 누이를 관계로 넣는다
 * (실호출: 정약용→정약전 '둘째 형으로', 표트르→소피아 '이복 누나로'). 상대가 DB에 없으면 부모로 가릴 수 없어서
 * 문장으로 거른다. '형'처럼 한 글자는 형조·형벌과 겹쳐서 서수·수식어가 붙은 꼴만 본다.
 */
const KINSHIP_NOTE_PATTERN =
  /(형제|자매|남매|누나|누이|오빠|언니|아우|사촌|조카|숙부|삼촌|고모|이모|이복|배다른|친(형|동생|누나|오빠|언니)|(둘째|셋째|넷째|큰|맏|작은|막내)\s?(형|아들|딸|동생|오빠|누나))/

/**
 * 근거 문장이 직접 만난 적 없다고 말하면 관계가 아니다(유형과 상관없이 버린다) — 사제로 못 넣게 하자 모델이
 * 같은 사람을 일반 관계로 바꿔 '직접 대면하지는 못했으나 유고를 읽으며'라고 썼다.
 */
const NO_CONTACT_NOTE_PATTERN =
  /(직접\s?(대면|만나|만난|교류)[^.]{0,6}(못|않|없)|만난\s?적[이은]?\s?없|사후에|사숙|私淑)/

/**
 * 사제 관계인데 근거가 책·유고로 배운 것이면 버린다 — 생전에 직접 배운 관계만 사제로 둔다
 * (실호출: 정약용→이익 '유고를 읽고 감명받아'. 이익은 정약용이 한 살 때 죽었다).
 */
const INDIRECT_MENTOR_NOTE_PATTERN = /(사숙|私淑|유고|유저|저서를\s?(읽|통해)|저작을\s?통해|책을\s?읽)/

/** 사제 관계엔 붙이지 않는 태그 — 방향은 사제 역할이 말해 준다(모델이 '후원받은 자'를 제자 뜻으로 쓴다) */
const MENTOR_EXCLUDED_TAGS = new Set<string>(['PATRON', 'CLIENT'])

/** Gemini responseJsonSchema 조각 — PERSON_ASSIST_JSON_SCHEMA.properties.relationships */
export const PERSON_RELATIONSHIP_SUGGESTIONS_JSON_SCHEMA: Record<string, unknown> = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      personName: { type: 'STRING' },
      relationshipType: { type: 'STRING' },
      /** MENTOR일 때 이 인물(등록 대상)의 역할 — 'MENTOR'(가르친 쪽) | 'STUDENT'(배운 쪽) */
      subjectRole: { type: 'STRING', nullable: true },
      tags: { type: 'ARRAY', items: { type: 'STRING' } },
      affinityLevel: { type: 'INTEGER', nullable: true },
      startEra: { type: 'STRING', nullable: true },
      startDate: { type: 'STRING', nullable: true },
      endEra: { type: 'STRING', nullable: true },
      endDate: { type: 'STRING', nullable: true },
      note: { type: 'STRING', nullable: true },
    },
    // 모두 필수(모르면 null) — 선택 칸이면 모델이 이름·태그만 쓰고 근거를 빼먹는다
    required: [
      'personName',
      'relationshipType',
      'subjectRole',
      'tags',
      'affinityLevel',
      'startEra',
      'startDate',
      'endEra',
      'endDate',
      'note',
    ],
  },
}

export interface RawPersonRelationshipSuggestion {
  personName?: unknown
  relationshipType?: unknown
  subjectRole?: unknown
  tags?: unknown
  affinityLevel?: unknown
  startEra?: unknown
  startDate?: unknown
  endEra?: unknown
  endDate?: unknown
  note?: unknown
}

/** 정리된 후보 — 아직 상대 인물을 DB에서 찾기 전 */
export interface NormalizedPersonRelationshipSuggestion {
  personName: string
  relationshipType: 'MENTOR' | 'GENERAL'
  /** MENTOR 전용 — true면 등록 대상이 스승. GENERAL이면 null */
  subjectIsMentor: boolean | null
  tags: PersonFormAssistRelationshipTag[]
  /** -2..+2, 모르면 null */
  affinityLevel: number | null
  start: PersonFormAssistRelationshipDateDto | null
  end: PersonFormAssistRelationshipDateDto | null
  note: string | null
}

/** 이름 비교용 — 공백·괄호·가운뎃점·하이픈을 없애고 소문자로(서비스의 normalizeLookupName과 같은 규칙) */
export function normalizeRelationshipName(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/[()（）·\-]/g, '').toLowerCase()
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLength) : null
}

function toRelationshipDate(
  eraRaw: unknown,
  dateRaw: unknown,
): PersonFormAssistRelationshipDateDto | null {
  const parsed = parseDateField(eraRaw, dateRaw, {
    year: null,
    month: null,
    day: null,
  })
  if (parsed.year == null) return null
  return {
    era: parsed.era,
    year: parsed.year,
    month: parsed.month,
    day: parsed.day,
  }
}

function signedYear(date: PersonFormAssistRelationshipDateDto | null): number | null {
  if (!date) return null
  return date.era === 'BC' ? -date.year : date.year
}

/**
 * 모델 출력 → 후보 목록.
 * - 이름이 없거나 등록 대상 자신(selfNames)·가족 이름(excludeNames)이면 버린다
 * - 유형이 MENTOR가 아니면 GENERAL. MENTOR인데 방향을 모르면 일반 관계로 내린다(방향 없는 사제 관계는 저장할 수 없다)
 * - 태그는 열거값만, 중복 없이. 친밀도는 -2..+2 정수만
 * - 끝이 시작보다 앞서면 끝을 버린다. 같은 이름은 하나로 접는다
 * - 근거 문장이 혈족이라 하거나, 사제 관계의 근거가 책·유고면 버린다(KINSHIP_NOTE_PATTERN 등)
 */
export function normalizePersonRelationshipSuggestions(
  raw: unknown,
  options: { selfNames?: string[]; excludeNames?: string[] } = {},
): NormalizedPersonRelationshipSuggestion[] {
  if (!Array.isArray(raw)) return []
  const blocked = new Set(
    [...(options.selfNames ?? []), ...(options.excludeNames ?? [])]
      .map((name) => normalizeRelationshipName(name ?? ''))
      .filter((name) => name.length >= 2),
  )
  const seen = new Set<string>()
  const result: NormalizedPersonRelationshipSuggestion[] = []
  for (const item of raw as RawPersonRelationshipSuggestion[]) {
    if (result.length >= MAX_PERSON_RELATIONSHIP_SUGGESTIONS) break
    if (!item || typeof item !== 'object') continue
    const personName = cleanText(item.personName, 80)
    if (!personName) continue
    const nameKey = normalizeRelationshipName(personName)
    if (nameKey.length < 2 || blocked.has(nameKey) || seen.has(nameKey)) continue

    const rawType = String(item.relationshipType ?? '').trim().toUpperCase()
    const rawRole = String(item.subjectRole ?? '').trim().toUpperCase()
    const mentorDirection =
      rawRole === 'MENTOR' ? true : rawRole === 'STUDENT' ? false : null
    const isMentor = rawType === 'MENTOR' && mentorDirection !== null

    const note = cleanText(item.note, 300)
    if (note && KINSHIP_NOTE_PATTERN.test(note)) continue
    if (note && NO_CONTACT_NOTE_PATTERN.test(note)) continue
    if (rawType === 'MENTOR' && note && INDIRECT_MENTOR_NOTE_PATTERN.test(note)) continue

    const tags: PersonFormAssistRelationshipTag[] = []
    if (Array.isArray(item.tags)) {
      for (const tagRaw of item.tags) {
        const tag = String(tagRaw ?? '').trim().toUpperCase()
        if (isMentor && MENTOR_EXCLUDED_TAGS.has(tag)) continue
        if (TAG_SET.has(tag) && !tags.includes(tag as PersonFormAssistRelationshipTag)) {
          tags.push(tag as PersonFormAssistRelationshipTag)
        }
      }
    }

    const affinityLevel =
      typeof item.affinityLevel === 'number' &&
      Number.isInteger(item.affinityLevel) &&
      item.affinityLevel >= -2 &&
      item.affinityLevel <= 2
        ? item.affinityLevel
        : null

    const start = toRelationshipDate(item.startEra, item.startDate)
    let end = toRelationshipDate(item.endEra, item.endDate)
    const startSigned = signedYear(start)
    const endSigned = signedYear(end)
    if (startSigned != null && endSigned != null && endSigned < startSigned) end = null

    seen.add(nameKey)
    result.push({
      personName,
      relationshipType: isMentor ? 'MENTOR' : 'GENERAL',
      subjectIsMentor: isMentor ? mentorDirection : null,
      tags: tags.slice(0, 3),
      affinityLevel,
      start,
      end,
      note,
    })
  }
  return result
}

/**
 * 두음법칙 표기 흔들림을 한쪽으로 — 이름 첫 음절의 초성 ㄹ·ㄴ을 남한식으로(류성룡→유성룡, 리순신→이순신, 로무현→노무현).
 * ㄹ은 ㅑㅕㅖㅛㅠㅣ 앞에서 ㅇ, 그 밖에서 ㄴ. ㄴ은 ㅑㅕㅛㅠㅣ 앞에서 ㅇ.
 */
export function normalizeInitialSound(name: string): string {
  const first = name.codePointAt(0) ?? 0
  if (first < 0xac00 || first > 0xd7a3) return name
  const index = first - 0xac00
  const initial = Math.floor(index / 588)
  const vowel = Math.floor((index % 588) / 28)
  const final = index % 28
  // 초성 번호: ㄴ=2, ㄹ=5, ㅇ=11 / 중성 번호: ㅑ=2 ㅕ=6 ㅖ=7 ㅛ=12 ㅠ=17 ㅣ=20
  const palatal = [2, 6, 7, 12, 17, 20].includes(vowel)
  let nextInitial = initial
  if (initial === 5) nextInitial = palatal ? 11 : 2
  else if (initial === 2 && palatal && vowel !== 7) nextInitial = 11
  if (nextInitial === initial) return name
  const replaced = String.fromCodePoint(0xac00 + nextInitial * 588 + vowel * 28 + final)
  return replaced + name.slice(1)
}

/** 상대 인물 후보 — 서비스가 DB 행을 이 모양으로 바꿔 넘긴다 */
export interface RelationshipCandidatePerson {
  id: string
  /** 비교할 이름들(성명 조합·원어명·별칭·재위 왕호) */
  names: string[]
  /** 친부모·양부모 id — 형제자매·자녀를 관계 후보에서 빼는 데 쓴다 */
  parentIds: string[]
  signedBirth: number | null
  signedDeath: number | null
  dynastyId: string | null
  countryId: string | null
  historicalCountryId: string | null
}

export interface RelationshipMatchContext {
  /** 등록 대상의 생몰(부호 연도, BC는 음수) — 모르면 활동 시기 */
  selfStartSigned: number | null
  selfEndSigned: number | null
  dynastyId: string | null
  countryId: string | null
  historicalCountryId: string | null
  /** 이미 다른 역할(가족·다른 관계 후보)로 쓴 인물 — 고르지 않는다 */
  usedIds: Set<string>
  /** 등록 대상 id(수정 모드) — 이 사람을 부모로 둔 인물(자녀)은 가족이라 뺀다 */
  selfId?: string | null
  /** 등록 대상의 부모 id(가족 매칭 결과) — 부모가 같은 인물(형제자매)은 가족이라 뺀다 */
  selfParentIds?: Set<string>
}

/** 생애가 이 정도 이상 떨어지면 동명이인으로 본다(사후 숭배·사숙은 관계로 보지 않는다) */
const LIFESPAN_GAP_TOLERANCE = 5
/** 사망 연도를 모를 때 생애 끝을 출생 + 이만큼으로 본다 */
const ASSUMED_LIFESPAN = 90

/**
 * 이름이 맞는 후보 중 생애가 겹치는 사람을 고른다. 같은 가문·국적이면 가산점.
 * 이름이 정확히 같으면 100, 두음법칙 표기만 다르면 90, 세 글자 이상 서로 포함하면 72(가족 매칭과 같은 기준).
 * 형제자매(부모가 같음)·자녀는 가족이라 고르지 않는다.
 */
export function pickRelationshipCandidate(
  mention: string,
  candidates: RelationshipCandidatePerson[],
  context: RelationshipMatchContext,
): RelationshipCandidatePerson | null {
  const target = normalizeRelationshipName(mention)
  if (target.length < 2) return null

  const selfStart = context.selfStartSigned
  const selfEnd =
    context.selfEndSigned ?? (selfStart != null ? selfStart + ASSUMED_LIFESPAN : null)

  let best: { candidate: RelationshipCandidatePerson; score: number } | null = null
  const targetVariant = normalizeInitialSound(target)
  for (const candidate of candidates) {
    if (context.usedIds.has(candidate.id)) continue
    if (context.selfId && candidate.parentIds.includes(context.selfId)) continue
    if (
      context.selfParentIds &&
      candidate.parentIds.some((parentId) => context.selfParentIds?.has(parentId))
    ) {
      continue
    }

    const otherStart = candidate.signedBirth
    const otherEnd =
      candidate.signedDeath ?? (otherStart != null ? otherStart + ASSUMED_LIFESPAN : null)
    if (selfStart != null && otherEnd != null && otherEnd + LIFESPAN_GAP_TOLERANCE < selfStart) {
      continue
    }
    if (selfEnd != null && otherStart != null && otherStart - LIFESPAN_GAP_TOLERANCE > selfEnd) {
      continue
    }

    const names = candidate.names
      .map(normalizeRelationshipName)
      .filter((name) => name.length >= 2)
    let score = 0
    if (names.some((name) => name === target)) {
      score = 100
    } else if (
      target.length >= 2 &&
      names.some((name) => normalizeInitialSound(name) === targetVariant)
    ) {
      // 류성룡 ↔ 유성룡 — 같은 사람의 두음법칙 표기
      score = 90
    } else if (
      target.length >= 3 &&
      names.some(
        (name) => name.length >= 3 && (name.includes(target) || target.includes(name)),
      )
    ) {
      score = 72
    }
    if (score === 0) continue

    if (context.dynastyId && candidate.dynastyId === context.dynastyId) score += 20
    if (
      (context.historicalCountryId &&
        candidate.historicalCountryId === context.historicalCountryId) ||
      (context.countryId && candidate.countryId === context.countryId)
    ) {
      score += 12
    }
    if (!best || score > best.score) best = { candidate, score }
  }
  return best?.candidate ?? null
}
