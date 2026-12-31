import {
  aiApi,
  historicalCountriesApi,
  militaryUnitsApi,
  personsApi,
} from '@/src/shared/api/endpoints'
import type {
  CreatePersonPayload,
  DateInfoPayload,
  EventAssistSideSlot,
  EventFormAssistParticipant,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedPerson,
  HistoricalCountryFormAssistResponse,
  PersonFormAssistResponse,
} from '@/src/shared/api/types'
import {
  formatPersonDisplayName,
  plainTextToParagraphHtml,
} from '@/src/shared/lib/text'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'

const VALID_NICKNAME_TYPES = new Set([
  'EPITHET',
  'PET_NAME',
  'HONORIFIC',
  'PEJORATIVE',
  'BIRTH_NAME',
  'CHILDHOOD_NAME',
  'COURTESY_NAME',
  'ART_NAME',
  'PEN_NAME',
  'POSTHUMOUS_NAME',
  'TEMPLE_NAME',
  'COURT_TITLE',
  'PSEUDONYM',
  'OTHER',
])

const VALID_DEATH_TYPES = new Set([
  'NATURAL',
  'ILLNESS',
  'BATTLE',
  'ASSASSINATION',
  'EXECUTION',
  'SUICIDE',
  'ACCIDENT',
  'OTHER',
])

function toValidDatePayload(dateObj?: {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
  isUnknown?: boolean
} | null): DateInfoPayload | null {
  if (!dateObj || dateObj.isUnknown || !dateObj.year) return null
  if (!Number.isInteger(dateObj.year) || dateObj.year < 1 || dateObj.year > 9999) {
    return null
  }
  const validMonth =
    dateObj.month && Number.isInteger(dateObj.month) && dateObj.month >= 1 && dateObj.month <= 12
      ? dateObj.month
      : undefined
  const validDay =
    validMonth &&
    dateObj.day &&
    Number.isInteger(dateObj.day) &&
    dateObj.day >= 1 &&
    dateObj.day <= 31
      ? dateObj.day
      : undefined

  return {
    era: dateObj.era === 'BC' ? 'BC' : 'AD',
    year: dateObj.year,
    month: validMonth,
    day: validDay,
  }
}

export interface FallbackCountryRef {
  countryId: string | null
  historicalCountryId: string | null
}

export function buildPersonPayloadFromAiDraft(
  draft: PersonFormAssistResponse,
  candidateName: string,
  fallbackCountry: FallbackCountryRef | null,
): CreatePersonPayload {
  const resolvedHistId =
    draft.matchedHistoricalCountryId || fallbackCountry?.historicalCountryId || null
  const resolvedModernId = resolvedHistId
    ? null
    : draft.matchedCountryId || fallbackCountry?.countryId || null

  const birthPayload = toValidDatePayload(draft.birth)
  const isAlive = Boolean(draft.isAlive)
  const deathPayload = isAlive ? null : toValidDatePayload(draft.death)

  const birthPlaceText =
    draft.birthPlace?.historicalLabel?.trim() ||
    draft.birthPlace?.modernName?.trim() ||
    null
  const deathPlaceText = isAlive
    ? null
    : draft.deathPlace?.historicalLabel?.trim() ||
      draft.deathPlace?.modernName?.trim() ||
      null

  const normalizedDeathType =
    !isAlive && draft.deathType && VALID_DEATH_TYPES.has(draft.deathType)
      ? draft.deathType
      : null

  const validInfluence =
    typeof draft.influence === 'number' &&
    Number.isFinite(draft.influence) &&
    draft.influence >= 0 &&
    draft.influence <= 100
      ? Math.round(draft.influence)
      : null

  return {
    name: draft.name?.trim() || candidateName.trim(),
    surname: draft.surname?.trim() || null,
    middleName: draft.middleName?.trim() || null,
    originalName: draft.originalName?.trim() || null,
    nameDisplayOrder: draft.nameDisplayOrder ?? null,
    gender: draft.gender ?? null,
    birth: birthPayload,
    isBirthDateUnknown: birthPayload ? false : true,
    isBirthDateApproximate: Boolean(birthPayload && draft.birth?.isApproximate),
    birthPlaceText,
    isAlive,
    death: deathPayload,
    isDeathDateUnknown: isAlive ? false : deathPayload ? false : true,
    isDeathDateApproximate: isAlive
      ? false
      : Boolean(deathPayload && draft.death?.isApproximate),
    deathType: normalizedDeathType,
    deathCause: isAlive ? null : draft.deathCause?.trim() || null,
    deathPlaceText,
    countryId: resolvedModernId,
    historicalCountryId: resolvedHistId,
    dynastyId: draft.matchedDynastyId || null,
    fatherId: draft.father?.personId || null,
    motherId: draft.mother?.personId || null,
    influence: validInfluence,
    biography: draft.biography?.trim() || null,
    nicknames: (draft.nicknames ?? [])
      .filter((nick) => Boolean(nick.nickname?.trim()))
      .map((nick, index) => ({
        nickname: nick.nickname.trim(),
        type: VALID_NICKNAME_TYPES.has(nick.type) ? nick.type : 'EPITHET',
        priority: index,
        reason: nick.reason?.trim() || null,
      })),
    sections: (draft.sections ?? [])
      .filter((sec) => Boolean(sec.title?.trim() && sec.content?.trim()))
      .map((sec, index) => ({
        title: sec.title.trim(),
        content: plainTextToParagraphHtml(sec.content),
        order: index,
      })),
  }
}

interface CountryDraftParams {
  candidate: EventFormAssistParticipant
  eventTitle: string
  preferredModel?: string
}

/** 나라 내용을 AI에게 받기만 한다 — 등록은 createHistoricalCountryFromDraft */
export async function draftHistoricalCountryFromAi(
  params: CountryDraftParams,
): Promise<HistoricalCountryFormAssistResponse> {
  const modelId = params.preferredModel || (await getPreferredAiModel())
  const promptText = params.eventTitle.trim()
    ? `${params.candidate.name} (${params.eventTitle.trim()})`
    : params.candidate.name

  return aiApi.assistHistoricalCountryForm({
    promptOrText: promptText,
    currentName: params.candidate.name,
    preferredModel: modelId,
  })
}

export async function createHistoricalCountryFromDraft(
  draft: HistoricalCountryFormAssistResponse,
  candidateName: string,
): Promise<{ id: string; name: string; isHistorical: true }> {
  if (draft.duplicateOf) {
    return {
      id: draft.duplicateOf.id,
      name: draft.duplicateOf.name,
      isHistorical: true,
    }
  }

  const created = await historicalCountriesApi.create({
    name: draft.name?.trim() || candidateName,
    enName: draft.enName ?? null,
    nameOrigin: draft.nameOrigin ?? null,
    description: draft.description ?? null,
    history: draft.history ?? null,
    startEra: draft.start.year != null ? draft.start.era : undefined,
    startYear: draft.start.year ?? undefined,
    startMonth: draft.start.month ?? undefined,
    startDay: draft.start.day ?? undefined,
    endEra: !draft.isOngoing && draft.end.year != null ? draft.end.era : undefined,
    endYear: !draft.isOngoing ? (draft.end.year ?? undefined) : undefined,
    endMonth: !draft.isOngoing ? (draft.end.month ?? undefined) : undefined,
    endDay: !draft.isOngoing ? (draft.end.day ?? undefined) : undefined,
    stateType: draft.stateType || 'OTHER',
    entityKind: draft.entityKind ?? null,
    parentModernCountryIds: (draft.matchedModernCountries ?? []).map(
      (modItem) => modItem.id,
    ),
    parentHistoricalCountryIds: (
      draft.matchedSuccessorHistoricalCountries ?? []
    ).map((histItem) => histItem.id),
    transitionEventType: draft.transitionEventType || 'SUCCESSION',
    transitionScope: draft.transitionScope ?? null,
  })

  return {
    id: created.id,
    name: created.name,
    isHistorical: true,
  }
}

async function quickCreateHistoricalCountryFromAi(params: CountryDraftParams) {
  const draft = await draftHistoricalCountryFromAi(params)
  return createHistoricalCountryFromDraft(draft, params.candidate.name)
}

interface PersonDraftParams {
  candidate: EventFormAssistUnmatchedPerson
  eventTitle: string
  fallbackCountry: FallbackCountryRef | null
  preferredModel?: string
}

/** 인물 내용을 AI에게 받기만 한다 — 등록은 createPersonFromPayload */
export async function draftPersonFromAi(params: PersonDraftParams): Promise<{
  payload: CreatePersonPayload
  /** AI가 스스로 찾은 나라 이름 — 사건의 참여국을 물려받으면 null */
  countryName: string | null
}> {
  const modelId = params.preferredModel || (await getPreferredAiModel())
  const personPrompt = `${params.candidate.name}${
    params.candidate.originalName ? ` [${params.candidate.originalName}]` : ''
  }`.trim()
  const contextHint = params.eventTitle.trim()
    ? `‘${params.eventTitle.trim()}’에 관련된 인물`
    : null

  const draft = await aiApi.assistPersonForm({
    promptOrText: personPrompt,
    contextHint,
    countryId: params.fallbackCountry?.countryId ?? null,
    historicalCountryId: params.fallbackCountry?.historicalCountryId ?? null,
    preferredModel: modelId,
  })

  return {
    payload: buildPersonPayloadFromAiDraft(
      draft,
      params.candidate.name,
      params.fallbackCountry,
    ),
    countryName:
      draft.matchedHistoricalCountryId || draft.matchedCountryId
        ? draft.matchedCountryName
        : null,
  }
}

export async function createPersonFromPayload(
  payload: CreatePersonPayload,
): Promise<{
  personId: string
  displayName: string
  countryId: string | null
  historicalCountryId: string | null
}> {
  const created = await personsApi.create(payload)
  return {
    personId: created.id,
    displayName: formatPersonDisplayName(created),
    countryId: payload.countryId ?? null,
    historicalCountryId: payload.historicalCountryId ?? null,
  }
}

async function quickCreatePersonFromAi(params: PersonDraftParams) {
  const { payload } = await draftPersonFromAi(params)
  return createPersonFromPayload(payload)
}

export async function quickCreateMilitaryUnitFromAi(params: {
  candidate: EventFormAssistUnmatchedMilitaryUnit
  fallbackCountry: FallbackCountryRef | null
}): Promise<{
  militaryUnitId: string
  name: string
  unitType: string | null
  branch: string | null
  countryId: string | null
  historicalCountryId: string | null
}> {
  const targetHistId =
    params.candidate.matchedHistoricalCountryId ||
    params.fallbackCountry?.historicalCountryId ||
    null
  const targetModId =
    params.candidate.matchedCountryId ||
    (!targetHistId ? params.fallbackCountry?.countryId ?? null : null)

  const created = await militaryUnitsApi.create({
    name: params.candidate.name.trim(),
    abbreviation: params.candidate.abbreviation?.trim() || null,
    nameLocal: params.candidate.originalName?.trim() || null,
    unitType: params.candidate.unitType ?? null,
    branch: params.candidate.branch ?? null,
    countryId: targetModId,
    historicalCountryId: targetHistId,
    isActive: !targetHistId,
  })

  return {
    militaryUnitId: created.id,
    name: created.name,
    unitType: created.unitType ?? params.candidate.unitType,
    branch: created.branch ?? params.candidate.branch,
    countryId: created.countryId ?? targetModId,
    historicalCountryId: created.historicalCountryId ?? targetHistId,
  }
}

async function runWithConcurrency(
  tasks: (() => Promise<void>)[],
  concurrency = 3,
): Promise<void> {
  if (tasks.length === 0) return
  let nextIdx = 0
  const workerCount = Math.min(Math.max(1, concurrency), tasks.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIdx < tasks.length) {
      const currentIdx = nextIdx
      nextIdx += 1
      const fn = tasks[currentIdx]
      if (fn) await fn()
    }
  })
  await Promise.all(workers)
}

export async function batchCreateEventAiCandidates(params: {
  eventTitle: string
  unmatchedCountries: EventFormAssistParticipant[]
  unmatchedPersons: EventFormAssistUnmatchedPerson[]
  unmatchedUnits: EventFormAssistUnmatchedMilitaryUnit[]
  resolveFallbackCountryForSlot: (
    slot?: EventAssistSideSlot | null,
  ) => FallbackCountryRef | null
  onCountryCreated: (
    candidate: EventFormAssistParticipant,
    created: { id: string; name: string; isHistorical: true },
  ) => void
  onPersonCreated: (
    candidate: EventFormAssistUnmatchedPerson,
    created: {
      personId: string
      displayName: string
      countryId: string | null
      historicalCountryId: string | null
    },
  ) => void
  onUnitCreated: (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
    created: {
      militaryUnitId: string
      name: string
      unitType: string | null
      branch: string | null
      countryId: string | null
      historicalCountryId: string | null
    },
  ) => void
  onProgress?: (done: number, total: number) => void
}): Promise<{ createdCount: number; failedCount: number }> {
  const preferredModel = await getPreferredAiModel()
  const total =
    params.unmatchedCountries.length +
    params.unmatchedPersons.length +
    params.unmatchedUnits.length

  if (total === 0) return { createdCount: 0, failedCount: 0 }

  let doneCount = 0
  let createdCount = 0
  let failedCount = 0

  params.onProgress?.(0, total)
  const stepDone = () => {
    doneCount += 1
    params.onProgress?.(doneCount, total)
  }

  let firstCreatedHistId: string | null = null
  const createdHistBySide = new Map<EventAssistSideSlot, string>()
  const createdHistByName = new Map<string, string>()

  // 1단계: 미등록 역사국가 먼저 생성 (2단계 인물·부대의 소속국으로 승계)
  const countryTasks = params.unmatchedCountries.map((countryCand) => async () => {
    try {
      const created = await quickCreateHistoricalCountryFromAi({
        candidate: countryCand,
        eventTitle: params.eventTitle,
        preferredModel,
      })
      if (!firstCreatedHistId) firstCreatedHistId = created.id
      createdHistByName.set(countryCand.name.trim().toLowerCase(), created.id)
      createdHistByName.set(created.name.trim().toLowerCase(), created.id)
      if (countryCand.side) {
        createdHistBySide.set(countryCand.side, created.id)
      }
      params.onCountryCreated(countryCand, created)
      createdCount += 1
    } catch {
      failedCount += 1
    } finally {
      stepDone()
    }
  })

  await runWithConcurrency(countryTasks, 3)

  const pickFallbackForSlot = (
    slot?: EventAssistSideSlot | null,
    countryNameHint?: string | null,
  ): FallbackCountryRef | null => {
    if (countryNameHint) {
      const byName = createdHistByName.get(countryNameHint.trim().toLowerCase())
      if (byName) return { countryId: null, historicalCountryId: byName }
    }
    if (slot) {
      const bySide = createdHistBySide.get(slot)
      if (bySide) return { countryId: null, historicalCountryId: bySide }
    }
    const existingForSlot = params.resolveFallbackCountryForSlot(slot)
    if (existingForSlot?.countryId || existingForSlot?.historicalCountryId) {
      return existingForSlot
    }
    if (firstCreatedHistId) {
      return { countryId: null, historicalCountryId: firstCreatedHistId }
    }
    return null
  }

  // 2단계: 인물 + 군부대 병렬 생성
  const secondStageTasks = [
    ...params.unmatchedPersons.map((personCand) => async () => {
      try {
        const created = await quickCreatePersonFromAi({
          candidate: personCand,
          eventTitle: params.eventTitle,
          fallbackCountry: pickFallbackForSlot(personCand.side),
          preferredModel,
        })
        params.onPersonCreated(personCand, created)
        createdCount += 1
      } catch {
        failedCount += 1
      } finally {
        stepDone()
      }
    }),
    ...params.unmatchedUnits.map((unitCand) => async () => {
      try {
        const fallbackRef = pickFallbackForSlot(
          unitCand.side,
          unitCand.countryName,
        )
        if (
          !unitCand.matchedCountryId &&
          !unitCand.matchedHistoricalCountryId &&
          !fallbackRef
        ) {
          failedCount += 1
          return
        }
        const created = await quickCreateMilitaryUnitFromAi({
          candidate: unitCand,
          fallbackCountry: fallbackRef,
        })
        params.onUnitCreated(unitCand, created)
        createdCount += 1
      } catch {
        failedCount += 1
      } finally {
        stepDone()
      }
    }),
  ]

  await runWithConcurrency(secondStageTasks, 3)

  return { createdCount, failedCount }
}
