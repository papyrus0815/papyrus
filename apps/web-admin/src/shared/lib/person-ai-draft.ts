/**
 * AI 인물 초안(`/ai/assist/person-form` 응답) → 인물 생성 페이로드.
 *
 * 사건 AI 초안의 '미등록 연관 후보 빠른 생성'이 쓴다. 예전엔 이름·국적·생몰만 골라 저장해서
 * 약력·장소·별칭·가족이 버려졌다. 여기서는 인물 등록 폼이 AI 초안을 받아 저장할 때와 같은
 * 규칙(장소 라벨·별칭 유형·배우자 서열 귀속)으로 **응답 전체**를 한 번의 생성 요청에 싣는다.
 * 약력과, 폼에 칸이 없는 단락·영향력도 생성 API가 받으므로 함께 넣는다.
 */
import type {
  PersonFormAssistDate,
  PersonFormAssistPlace,
  PersonFormAssistResponse,
} from '@/shared/api/ai-copilot'
import type { CreatePersonDto } from '@/shared/api/persons'
import { normalizeNicknameType } from '@/shared/lib/nickname-type-labels'

export type PersonAiDraftGender = 'MALE' | 'FEMALE'

export interface PersonAiDraftCountry {
  countryId: string | null
  historicalCountryId: string | null
  /** AI가 국적을 못 맞춰 사건 참여국으로 대신 채웠는가 */
  fromFallback: boolean
}

interface DateInfo {
  era: 'BC' | 'AD'
  year: number
  month?: number
  day?: number
}

/**
 * 국적 — AI 매칭이 우선, 없으면 사건 참여국. 둘 다 없으면 null(저장 불가).
 * 인물 폼과 같이 주 국적은 하나만 — 역사 국가가 있으면 그쪽만 쓴다.
 */
export function resolvePersonAiDraftCountry(
  draft: Pick<
    PersonFormAssistResponse,
    'matchedCountryId' | 'matchedHistoricalCountryId'
  > | null,
  fallback: {
    countryId?: string | null
    historicalCountryId?: string | null
  } | null,
): PersonAiDraftCountry | null {
  const countryId = draft?.matchedCountryId || null
  const historicalCountryId = draft?.matchedHistoricalCountryId || null
  if (countryId || historicalCountryId) {
    return {
      countryId: historicalCountryId ? null : countryId,
      historicalCountryId,
      fromFallback: false,
    }
  }
  const fallbackCountryId = fallback?.countryId || null
  const fallbackHistoricalId = fallback?.historicalCountryId || null
  if (fallbackCountryId || fallbackHistoricalId) {
    return {
      countryId: fallbackHistoricalId ? null : fallbackCountryId,
      historicalCountryId: fallbackHistoricalId,
      fromFallback: true,
    }
  }
  return null
}

const isIntInRange = (
  value: number | null | undefined,
  min: number,
  max: number,
) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max

export function toPersonAiDateInfo(
  date:
    | (Pick<PersonFormAssistDate, 'era' | 'year' | 'month' | 'day'> & {
        isUnknown?: boolean
      })
    | null
    | undefined,
): DateInfo | null {
  if (!date || date.isUnknown || !isIntInRange(date.year, 1, 9999)) return null
  return {
    era: date.era === 'BC' ? 'BC' : 'AD',
    year: date.year as number,
    ...(isIntInRange(date.month, 1, 12) ? { month: date.month as number } : {}),
    ...(isIntInRange(date.month, 1, 12) && isIntInRange(date.day, 1, 31)
      ? { day: date.day as number }
      : {}),
  }
}

/** 장소 — 인물 폼의 PlaceResult → 페이로드 규칙과 같다(역사 지명 우선, 수동 입력이면 이름을 라벨로). */
export function toPersonAiPlaceFields(
  place: PersonFormAssistPlace | null | undefined,
) {
  if (!place) return null
  const shortName =
    place.modernName?.trim() || place.historicalLabel?.trim() || ''
  const historicalLabel = place.historicalLabel?.trim() || ''
  if (!place.matchedPlaceId && !shortName) return null
  const isManual = !place.matchedPlaceId && place.latitude == null
  return {
    placeId: place.matchedPlaceId || null,
    cityId: place.matchedCityId || undefined,
    adminDivisionId: place.matchedAdminDivisionId || undefined,
    historicalLabel: historicalLabel || (isManual ? shortName : null) || null,
    text: historicalLabel || shortName || null,
  }
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 단락 본문 — 상세 편집기와 같은 `<p>` 단위로 */
export function toParagraphHtml(text: string): string {
  return text
    .split(/\n{2,}|\r\n\r\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map(
      (paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`,
    )
    .join('')
}

export interface BuildPersonFromAiDraftOptions {
  /** AI가 이름을 못 줬을 때 쓰는 후보 이름 */
  candidateName: string
  country: PersonAiDraftCountry
  /** 카드에서 사람이 고른 성별 — AI 값보다 우선. 둘 다 없으면 보내지 않는다(말없이 '남성' 금지). */
  gender?: PersonAiDraftGender | null
}

export function buildPersonCreateFromAiDraft(
  draft: PersonFormAssistResponse | null,
  { candidateName, country, gender }: BuildPersonFromAiDraftOptions,
): CreatePersonDto {
  const resolvedGender = gender ?? draft?.gender ?? null
  const trimmedOrNull = (value: string | null | undefined) =>
    value?.trim() || null
  const payload: Record<string, unknown> = {
    name: trimmedOrNull(draft?.name) ?? candidateName.trim(),
    countryId: country.countryId ?? undefined,
    historicalCountryId: country.historicalCountryId ?? undefined,
    ...(resolvedGender ? { gender: resolvedGender } : {}),
  }
  if (!draft) {
    return {
      ...payload,
      isBirthDateUnknown: true,
      isDeathDateUnknown: true,
    } as CreatePersonDto
  }

  const optionalText = {
    surname: draft.surname,
    middleName: draft.middleName,
    originalName: draft.originalName,
    surnameMeaning: draft.surnameMeaning,
    nameMeaning: draft.nameMeaning,
    middleNameMeaning: draft.middleNameMeaning,
  }
  for (const [key, value] of Object.entries(optionalText)) {
    const text = trimmedOrNull(value)
    if (text) payload[key] = text
  }
  if (draft.nameDisplayOrder) payload.nameDisplayOrder = draft.nameDisplayOrder
  if (draft.matchedDynastyId) payload.dynastyId = draft.matchedDynastyId
  if (draft.matchedReligionId) payload.religionId = draft.matchedReligionId

  // 생몰
  const birth = toPersonAiDateInfo(draft.birth)
  if (birth) {
    payload.birth = birth
    payload.isBirthDateApproximate = Boolean(draft.birth.isApproximate)
  } else {
    payload.isBirthDateUnknown = true
  }
  if (trimmedOrNull(draft.birthNote))
    payload.birthNote = draft.birthNote?.trim()

  payload.isAlive = Boolean(draft.isAlive)
  if (!draft.isAlive) {
    const death = toPersonAiDateInfo(draft.death)
    if (death) {
      payload.death = death
      payload.isDeathDateApproximate = Boolean(draft.death.isApproximate)
    } else {
      payload.isDeathDateUnknown = true
    }
    if (draft.deathType) payload.deathType = draft.deathType
    if (trimmedOrNull(draft.deathCause))
      payload.deathCause = draft.deathCause?.trim()
    if (trimmedOrNull(draft.deathNote))
      payload.deathNote = draft.deathNote?.trim()
  }
  if (isIntInRange(draft.floruitStartYear, 1, 9999)) {
    payload.floruitEra = draft.floruitEra ?? 'AD'
    payload.floruitStartYear = draft.floruitStartYear
    if (isIntInRange(draft.floruitEndYear, 1, 9999))
      payload.floruitEndYear = draft.floruitEndYear
  }

  // 장소
  const personPlaces: Array<Record<string, unknown>> = []
  const placeSlots = [
    ['BIRTH', 'birth', draft.birthPlace],
    ['DEATH', 'death', draft.isAlive ? null : draft.deathPlace],
    ['BURIAL', 'burial', draft.isAlive ? null : draft.burialPlace],
  ] as const
  for (const [role, prefix, place] of placeSlots) {
    const fields = toPersonAiPlaceFields(place)
    if (!fields) continue
    payload[`${prefix}PlaceId`] = fields.placeId
    payload[`${prefix}PlaceHistoricalLabel`] = fields.historicalLabel
    if (prefix !== 'burial') {
      if (fields.cityId) payload[`${prefix}CityId`] = fields.cityId
      if (fields.adminDivisionId)
        payload[`${prefix}AdminDivisionId`] = fields.adminDivisionId
      payload[`${prefix}PlaceText`] = fields.text
    }
    personPlaces.push({
      role,
      placeId: fields.placeId,
      historicalLabel: fields.text,
      estimateRole: 'PREFERRED',
      certainty: 'CERTAIN',
      sortOrder: 0,
    })
  }
  if (personPlaces.length) payload.personPlaces = personPlaces
  if (!draft.isAlive && trimmedOrNull(draft.burialNote))
    payload.burialNote = draft.burialNote?.trim()

  // 별칭 · 추가 국가 소속
  const nicknames = draft.nicknames
    .filter((nick) => nick.nickname?.trim())
    .map((nick, index) => ({
      nickname: nick.nickname.trim(),
      type: normalizeNicknameType(nick.type) || undefined,
      priority: index,
      reason: nick.reason?.trim() || undefined,
    }))
  if (nicknames.length) payload.nicknames = nicknames
  const affiliations = draft.countryAffiliations
    .filter((aff) => aff.matchedCountryId || aff.matchedHistoricalCountryId)
    .map((aff) => ({
      affiliationType: aff.affiliationType,
      countryId: aff.matchedCountryId ?? undefined,
      historicalCountryId: aff.matchedHistoricalCountryId ?? undefined,
      startDate: aff.startDate ?? undefined,
      endDate: aff.endDate ?? undefined,
      note: aff.note ?? undefined,
    }))
  if (affiliations.length) payload.countryAffiliations = affiliations

  // 가족 — AI가 DB에서 찾은(이미 등록된) 인물만 연결된다
  if (draft.father?.personId) payload.fatherId = draft.father.personId
  if (draft.mother?.personId) payload.motherId = draft.mother.personId
  if (draft.adoptiveFather?.personId)
    payload.adoptiveFatherId = draft.adoptiveFather.personId
  if (draft.adoptiveMother?.personId)
    payload.adoptiveMotherId = draft.adoptiveMother.personId
  if (draft.illegitimate) payload.illegitimate = true
  if (isIntInRange(draft.birthOrder, 1, 999))
    payload.birthOrder = draft.birthOrder
  if (isIntInRange(draft.genderBirthOrder, 1, 999))
    payload.genderBirthOrder = draft.genderBirthOrder

  const spouseRelations = draft.spouses
    .filter((spouse) => spouse.person?.personId)
    .map((spouse) => {
      const rank = spouse.marriageRank || null
      const isAsymmetricRank =
        rank === 'PRIMARY' || rank === 'SECONDARY' || rank === 'CONCUBINE'
      const selfGender = (resolvedGender ?? '').toUpperCase()
      const spouseGender = (spouse.person.gender ?? '').toUpperCase()
      // 인물 폼과 같은 귀속 추론 — 새 인물이 기본 귀속 주체가 아니면 배우자에게 서열을 단다
      const isSelfDefaultHolder =
        (selfGender === 'FEMALE' && spouseGender !== 'FEMALE') ||
        (spouseGender === 'MALE' && selfGender !== 'MALE')
      return {
        spouseId: spouse.person.personId,
        marriageStart: toPersonAiDateInfo(spouse.marriageStart),
        marriageEnd: toPersonAiDateInfo(spouse.marriageEnd),
        marriageRank: rank,
        marriageEndReason: spouse.marriageEndReason || null,
        ...(isAsymmetricRank && !isSelfDefaultHolder
          ? { rankHolderId: spouse.person.personId }
          : {}),
        note: spouse.note?.trim() || null,
      }
    })
  if (spouseRelations.length) payload.spouseRelations = spouseRelations

  // 약력 · 단락 · 영향력
  if (trimmedOrNull(draft.biography))
    payload.biography = draft.biography?.trim()
  const sections = draft.sections
    .filter((section) => section.title?.trim() && section.content?.trim())
    .map((section, index) => ({
      title: section.title.trim(),
      content: toParagraphHtml(section.content),
      order: index,
    }))
  if (sections.length) payload.sections = sections
  if (isIntInRange(draft.influence, 0, 100)) payload.influence = draft.influence

  return payload as unknown as CreatePersonDto
}

/**
 * 인물 폼에 칸이 없어 '자세히 등록' 뒤 따로 붙이는 부분 — 단락·영향력.
 * 약력은 폼에 칸이 생겨 폼이 직접 저장한다(사용자가 비운 약력을 여기서 되살리지 않는다).
 */
export function pickPersonAiDraftExtras(
  draft: PersonFormAssistResponse | null,
) {
  if (!draft) return null
  const full = buildPersonCreateFromAiDraft(draft, {
    candidateName: draft.name || '-',
    country: {
      countryId: null,
      historicalCountryId: null,
      fromFallback: false,
    },
  }) as unknown as Record<string, unknown>
  const extras: Record<string, unknown> = {}
  for (const key of ['sections', 'influence'] as const) {
    if (full[key] !== undefined) extras[key] = full[key]
  }
  return Object.keys(extras).length ? extras : null
}
