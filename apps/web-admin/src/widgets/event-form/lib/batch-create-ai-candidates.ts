/**
 * 사건 등록 AI 스튜디오의 미등록 후보(참여국·군부대·인물) 중 중복 의심이 없는 신규 후보를
 * 원클릭으로 정본 DB에 생성하고 사건 양식에 연결하는 공용 일괄 처리기.
 *
 * 1단계로 미등록 역사국가를 먼저 생성·연결한 뒤, 생성된 역사국가 ID를 이어받아
 * 2단계에서 해당 국가·진영 소속의 군부대·인물 후보를 병렬 생성한다.
 *
 * 우측 AI 사이드바의 '확실한 후보 한 번에 생성' 단추와, 미해결 후보가 남은 채
 * '사건 등록'을 눌렀을 때 뜨는 증발 방지 저장 가드('함께 생성하고 저장') 두 곳이 공유한다.
 * 다수 후보 처리 시 순차 대기로 느려지지 않도록 제한 동시성(기본 3개 병렬)과 실시간 진행률 콜백을 지원한다.
 */
import {
  invalidateFormEntities,
  upsertFormHistoricalCountry,
} from '@/entities/event-form/model'
import {
  assistHistoricalCountryForm,
  assistPersonForm,
  type EventFormAssistParticipant,
  type EventFormAssistSideSlot,
  type EventFormAssistUnmatchedMilitaryUnit,
  type EventFormAssistUnmatchedOrganization,
  type EventFormAssistUnmatchedPerson,
} from '@/shared/api/ai-copilot'
import { getApiConnection } from '@/shared/api/client'
import { companyApi } from '@/shared/api/company'
import { assistCompanyForm } from '@/shared/api/company-ai-assist'
import {
  createHistoricalCountry,
  type HistoricalStateType,
  linkSuzerainMembership,
} from '@/shared/api/historical-countries'
import {
  militaryUnitApi,
  type MilitaryUnitType,
} from '@/shared/api/military-unit'
import { assistOrganizationForm } from '@/shared/api/organization-ai-assist'
import {
  createOrganization,
  isInternationalOrgType,
  type OrganizationScope,
  type OrganizationType,
} from '@/shared/api/organizations'
import { createPerson } from '@/shared/api/persons'
import { politicalPartyApi } from '@/shared/api/political-party'
import { assistPoliticalPartyForm } from '@/shared/api/political-party-ai-assist'
import {
  buildPersonCreateFromAiDraft,
  resolvePersonAiDraftCountry,
} from '@/shared/lib/person-ai-draft'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { plainTextToRichTextHtml } from '@/shared/lib/rich-text-read-view'
import { notify } from '@/shared/ui/toast'

import type { UnmatchedOrganizationMatch } from '../ui/unmatched-entity-candidates'
import type { LinkedMilitaryUnitTarget } from '../ui/unmatched-military-unit-candidates'
import type { LinkedPersonSummary } from '../ui/unmatched-person-candidates'

const DEFAULT_BATCH_CONCURRENCY = 3

async function runTasksWithConcurrency(
  taskFns: ReadonlyArray<() => Promise<void>>,
  concurrency: number,
): Promise<void> {
  if (taskFns.length === 0) return
  let nextTaskIndex = 0
  const workerCount = Math.min(Math.max(1, concurrency), taskFns.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextTaskIndex < taskFns.length) {
      const currentIndex = nextTaskIndex
      nextTaskIndex += 1
      const taskFn = taskFns[currentIndex]
      if (taskFn) {
        await taskFn()
      }
    }
  })
  await Promise.all(workers)
}

export interface BatchCountryRef {
  countryId?: string | null
  historicalCountryId?: string | null
}

function defaultBatchOrgScope(orgType: OrganizationType): OrganizationScope {
  if (orgType === 'INTERGOVERNMENTAL_ORG' || orgType === 'MULTILATERAL_FORUM') {
    return 'INTERNATIONAL'
  }
  if (orgType === 'MILITARY_ALLIANCE') {
    return 'REGIONAL'
  }
  return 'NATIONAL'
}

/** 비슷한 기존 자료를 못 찾아 새로 등록할 만한 후보 — 등록 전 명단과 건수가 같은 기준을 쓴다 */
export function listBatchReadyAiCandidates(params: {
  unmatchedParticipants?: ReadonlyArray<EventFormAssistParticipant>
  unmatchedMilitaryUnits: ReadonlyArray<EventFormAssistUnmatchedMilitaryUnit>
  unmatchedPersons: ReadonlyArray<EventFormAssistUnmatchedPerson>
  unmatchedOrganizations?: ReadonlyArray<EventFormAssistUnmatchedOrganization>
  primaryParticipantModernId?: string
  primaryParticipantHistId?: string
}) {
  const readyCountries = (params.unmatchedParticipants ?? []).filter(
    (countryItem) => (countryItem.possibleMatches?.length ?? 0) === 0,
  )
  const hasFallbackCountry = Boolean(
    params.primaryParticipantHistId ||
      params.primaryParticipantModernId ||
      readyCountries.length > 0,
  )
  const readyUnits = (params.unmatchedMilitaryUnits ?? []).filter(
    (unitItem) =>
      (unitItem.possibleMatches?.length ?? 0) === 0 &&
      Boolean(
        unitItem.matchedHistoricalCountryId ||
          unitItem.matchedCountryId ||
          hasFallbackCountry,
      ),
  )
  const readyPersons = (params.unmatchedPersons ?? []).filter(
    (personItem) => (personItem.possibleMatches?.length ?? 0) === 0,
  )
  const readyOrganizations = (params.unmatchedOrganizations ?? []).filter(
    (orgItem) => (orgItem.possibleMatches?.length ?? 0) === 0,
  )
  return {
    countries: readyCountries,
    units: readyUnits,
    persons: readyPersons,
    organizations: readyOrganizations,
  }
}

export function countBatchReadyAiCandidates(
  params: Parameters<typeof listBatchReadyAiCandidates>[0],
): number {
  const ready = listBatchReadyAiCandidates(params)
  return (
    ready.countries.length + ready.units.length + ready.persons.length + ready.organizations.length
  )
}

export interface RunBatchCreateAiCandidatesParams {
  eventTitle: string
  unmatchedParticipants?: ReadonlyArray<EventFormAssistParticipant>
  unmatchedMilitaryUnits: ReadonlyArray<EventFormAssistUnmatchedMilitaryUnit>
  unmatchedPersons: ReadonlyArray<EventFormAssistUnmatchedPerson>
  unmatchedOrganizations?: ReadonlyArray<EventFormAssistUnmatchedOrganization>
  primaryParticipantModernId?: string
  primaryParticipantHistId?: string
  fallbackCountryForPerson: (
    candidate: EventFormAssistUnmatchedPerson,
  ) => BatchCountryRef | null
  onLinkParticipant?: (
    participant: EventFormAssistParticipant,
    country: { id: string; isHistorical: boolean; name?: string },
  ) => void
  onLinkMilitaryUnit: (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
    unit: LinkedMilitaryUnitTarget,
  ) => void
  onLinkedPerson: (
    person: LinkedPersonSummary,
    candidate: EventFormAssistUnmatchedPerson,
  ) => void
  onLinkOrganization?: (
    organization: EventFormAssistUnmatchedOrganization,
    match: UnmatchedOrganizationMatch,
  ) => void
  onInvalidateCountries?: () => void
  onInvalidateMilitaryUnits?: () => void
  onInvalidateOrganizations?: () => void
  onProgress?: (completed: number, total: number) => void
  concurrency?: number
  silentIfZero?: boolean
}

export async function runBatchCreateAiCandidates(
  params: RunBatchCreateAiCandidatesParams,
): Promise<{ createdCount: number; skippedCount: number }> {
  const batchableCountries = params.onLinkParticipant
    ? (params.unmatchedParticipants ?? []).filter(
        (countryItem) => (countryItem.possibleMatches?.length ?? 0) === 0,
      )
    : []
  const hasPotentialFallbackCountry = Boolean(
    params.primaryParticipantHistId ||
      params.primaryParticipantModernId ||
      batchableCountries.length > 0,
  )
  const batchableUnits = (params.unmatchedMilitaryUnits ?? []).filter(
    (unitItem) =>
      (unitItem.possibleMatches?.length ?? 0) === 0 &&
      Boolean(
        unitItem.matchedHistoricalCountryId ||
          unitItem.matchedCountryId ||
          hasPotentialFallbackCountry,
      ),
  )
  const batchablePersons = (params.unmatchedPersons ?? []).filter(
    (personItem) => (personItem.possibleMatches?.length ?? 0) === 0,
  )
  const batchableOrganizations = params.onLinkOrganization
    ? (params.unmatchedOrganizations ?? []).filter(
        (orgItem) => (orgItem.possibleMatches?.length ?? 0) === 0,
      )
    : []

  const totalCount =
    batchableCountries.length +
    batchableUnits.length +
    batchablePersons.length +
    batchableOrganizations.length
  let completedCount = 0
  let createdCount = 0
  let skippedCount = 0
  let createdCountryCount = 0
  let createdOrgCount = 0

  if (totalCount > 0) {
    params.onProgress?.(0, totalCount)
  }

  const advanceProgress = () => {
    completedCount += 1
    params.onProgress?.(completedCount, totalCount)
  }

  const concurrencyLimit = params.concurrency ?? DEFAULT_BATCH_CONCURRENCY
  let firstCreatedHistId: string | null = null
  const createdHistByName = new Map<string, string>()
  const createdHistBySide = new Map<EventFormAssistSideSlot, string>()

  // 1단계: 미등록 역사국가를 먼저 생성·연결해 소속 인물·군부대가 국적을 이어받을 수 있게 한다.
  if (batchableCountries.length > 0 && params.onLinkParticipant) {
    const linkParticipant = params.onLinkParticipant
    const countryTasks = batchableCountries.map(
      (participantCandidate) => async () => {
        const prompt = params.eventTitle.trim()
          ? `${participantCandidate.name} (${params.eventTitle.trim()})`
          : participantCandidate.name
        try {
          const draft = await assistHistoricalCountryForm({
            promptOrText: prompt,
            currentName: participantCandidate.name,
          })
          if (draft.errorDetail || draft.duplicateOf) {
            skippedCount += 1
            return
          }
          const createdCountry = await createHistoricalCountry({
            name: draft.name?.trim() || participantCandidate.name,
            enName: draft.enName ?? undefined,
            nameOrigin: draft.nameOrigin ?? undefined,
            description: draft.description ?? undefined,
            history: draft.history ?? undefined,
            startEra: draft.start.year != null ? draft.start.era : undefined,
            startYear: draft.start.year ?? undefined,
            startMonth: draft.start.month ?? undefined,
            startDay: draft.start.day ?? undefined,
            endEra:
              !draft.isOngoing && draft.end.year != null
                ? draft.end.era
                : undefined,
            endYear: !draft.isOngoing ? (draft.end.year ?? undefined) : undefined,
            endMonth: !draft.isOngoing
              ? (draft.end.month ?? undefined)
              : undefined,
            endDay: !draft.isOngoing ? (draft.end.day ?? undefined) : undefined,
            stateType: (draft.stateType || 'OTHER') as HistoricalStateType,
            entityKind: draft.entityKind ?? null,
            parentModernCountryIds: draft.matchedModernCountries.map(
              (modernMatch) => modernMatch.id,
            ),
            parentHistoricalCountryIds:
              draft.matchedSuccessorHistoricalCountries.map(
                (histMatch) => histMatch.id,
              ),
            transitionEventType: draft.transitionEventType || 'SUCCESSION',
            transitionScope: draft.transitionScope ?? null,
          })
          if (draft.matchedSuzerainHistoricalCountry) {
            await linkSuzerainMembership({
              memberCountryId: createdCountry.id,
              suzerainCountryId: draft.matchedSuzerainHistoricalCountry.id,
              role: draft.suzerainRole ?? 'VASSAL_STATE',
              start: draft.start,
              end: draft.isOngoing ? {} : draft.end,
            }).catch(() => undefined)
          }
          upsertFormHistoricalCountry(createdCountry)
          if (!firstCreatedHistId) {
            firstCreatedHistId = createdCountry.id
          }
          createdHistByName.set(
            participantCandidate.name.trim().toLowerCase(),
            createdCountry.id,
          )
          if (createdCountry.name) {
            createdHistByName.set(
              createdCountry.name.trim().toLowerCase(),
              createdCountry.id,
            )
          }
          if (participantCandidate.side) {
            createdHistBySide.set(participantCandidate.side, createdCountry.id)
          }
          linkParticipant(participantCandidate, {
            id: createdCountry.id,
            isHistorical: true,
            name: createdCountry.name,
          })
          createdCount += 1
          createdCountryCount += 1
        } catch {
          skippedCount += 1
        } finally {
          advanceProgress()
        }
      },
    )

    await runTasksWithConcurrency(countryTasks, concurrencyLimit)
    if (createdCountryCount > 0) {
      invalidateFormEntities(['historicalCountries', 'countries'])
      params.onInvalidateCountries?.()
    }
  }

  const effectivePrimaryHistId =
    params.primaryParticipantHistId || firstCreatedHistId || null

  const unitTasks = batchableUnits.map((unitCandidate) => async () => {
    const matchedCreatedHistId =
      (unitCandidate.countryName
        ? createdHistByName.get(unitCandidate.countryName.trim().toLowerCase())
        : undefined) ||
      (unitCandidate.side
        ? createdHistBySide.get(unitCandidate.side)
        : undefined) ||
      null
    const targetHistId =
      unitCandidate.matchedHistoricalCountryId ||
      matchedCreatedHistId ||
      effectivePrimaryHistId
    const targetModId =
      unitCandidate.matchedCountryId ||
      (!targetHistId ? params.primaryParticipantModernId || null : null)
    if (!targetHistId && !targetModId) {
      skippedCount += 1
      advanceProgress()
      return
    }
    try {
      const createdUnit = await militaryUnitApi.create({
        name: unitCandidate.name.trim(),
        abbreviation: unitCandidate.abbreviation?.trim() || null,
        nameLocal: unitCandidate.originalName?.trim() || null,
        unitType: (unitCandidate.unitType as MilitaryUnitType | null) ?? null,
        branch: unitCandidate.branch ?? null,
        countryId: targetModId,
        historicalCountryId: targetHistId,
        isActive: !targetHistId,
      })
      params.onLinkMilitaryUnit(unitCandidate, {
        militaryUnitId: createdUnit.id,
        name: createdUnit.name,
        unitType: createdUnit.unitType ?? unitCandidate.unitType,
        branch: createdUnit.branch ?? unitCandidate.branch,
        countryId: createdUnit.countryId ?? targetModId,
        historicalCountryId: createdUnit.historicalCountryId ?? targetHistId,
        countryName: unitCandidate.countryName,
      })
      createdCount += 1
    } catch {
      skippedCount += 1
    } finally {
      advanceProgress()
    }
  })

  const personTasks = batchablePersons.map((personCandidate) => async () => {
    const baseFallback = params.fallbackCountryForPerson(personCandidate)
    const sideCreatedHistId = personCandidate.side
      ? createdHistBySide.get(personCandidate.side)
      : undefined
    const fallbackRef: BatchCountryRef | null =
      baseFallback?.countryId || baseFallback?.historicalCountryId
        ? baseFallback
        : sideCreatedHistId || effectivePrimaryHistId
          ? {
              countryId: null,
              historicalCountryId:
                sideCreatedHistId ?? effectivePrimaryHistId,
            }
          : null
    const personPrompt = `${personCandidate.name}${personCandidate.originalName ? ` [${personCandidate.originalName}]` : ''}`.trim()
    const contextHint = params.eventTitle.trim()
      ? `‘${params.eventTitle.trim()}’에 관련된 인물`
      : null
    try {
      const draft = await assistPersonForm({
        promptOrText: personPrompt,
        contextHint,
        countryId: fallbackRef?.countryId ?? null,
        historicalCountryId: fallbackRef?.historicalCountryId ?? null,
      })
      if (draft.errorDetail) {
        skippedCount += 1
        return
      }
      const resolvedCountry = resolvePersonAiDraftCountry(draft, fallbackRef)
      if (!resolvedCountry || !draft.gender) {
        skippedCount += 1
        return
      }
      const createdPerson = await createPerson(
        buildPersonCreateFromAiDraft(draft, {
          candidateName: personCandidate.name,
          country: resolvedCountry,
          gender: draft.gender,
        }),
      )
      params.onLinkedPerson(
        {
          id: createdPerson.id,
          displayName: getPersonDisplayName(createdPerson),
          countryId: resolvedCountry.countryId,
          historicalCountryId: resolvedCountry.historicalCountryId,
        },
        personCandidate,
      )
      createdCount += 1
    } catch {
      skippedCount += 1
    } finally {
      advanceProgress()
    }
  })

  const orgTasks = batchableOrganizations.map((orgCandidate) => async () => {
    const linkOrganization = params.onLinkOrganization
    if (!linkOrganization) {
      skippedCount += 1
      advanceProgress()
      return
    }
    const sideHistId = orgCandidate.side
      ? createdHistBySide.get(orgCandidate.side)
      : undefined
    const ctxHistId = sideHistId ?? effectivePrimaryHistId ?? undefined
    const ctxModId = !ctxHistId ? params.primaryParticipantModernId : undefined
    const orgPrompt = params.eventTitle.trim()
      ? `${orgCandidate.name} (관련 역사 사건: ${params.eventTitle.trim()})`
      : orgCandidate.name
    const kind = orgCandidate.kindHint ?? 'ORGANIZATION'

    try {
      if (kind === 'COMPANY') {
        const draft = await assistCompanyForm({
          promptOrText: orgPrompt,
          currentName: orgCandidate.name,
          contextCountryId: ctxModId,
          contextHistoricalCountryId: ctxHistId,
        })
        if (draft.errorDetail || draft.belongsElsewhere || draft.duplicateOf) {
          skippedCount += 1
          return
        }
        const resolvedHistId =
          draft.affiliation?.historicalCountryId ??
          (!draft.affiliation?.countryId && !ctxModId ? ctxHistId ?? null : null)
        const resolvedModId =
          draft.affiliation?.countryId ??
          (!resolvedHistId ? ctxModId ?? null : null)
        const created = await companyApi.create({
          name: draft.name?.trim() || orgCandidate.name,
          shortName: draft.shortName?.trim() || null,
          localName: draft.localName?.trim() || null,
          status: draft.status || 'ACTIVE',
          foundedAt: draft.foundedAt || null,
          dissolvedAt: draft.dissolvedAt || null,
          websiteUrl: draft.websiteUrl?.trim() || null,
          countryId: resolvedModId,
          historicalCountryId: resolvedHistId,
          founderId: draft.founder?.id ?? null,
          headquartersCityId: draft.headquartersCity?.id ?? null,
          description: plainTextToRichTextHtml(draft.description ?? '') || null,
        })
        if (!created.organizationId) {
          skippedCount += 1
          return
        }
        linkOrganization(orgCandidate, {
          id: created.organizationId,
          name: created.name,
          isPoliticalParty: false,
        })
        createdCount += 1
        createdOrgCount += 1
        return
      }

      if (kind === 'POLITICAL_PARTY') {
        const draft = await assistPoliticalPartyForm({
          promptOrText: orgPrompt,
          currentName: orgCandidate.name,
          contextCountryId: ctxModId,
          contextHistoricalCountryId: ctxHistId,
        })
        if (draft.errorDetail || draft.belongsElsewhere || draft.duplicateOf) {
          skippedCount += 1
          return
        }
        const resolvedHistId =
          draft.affiliation?.historicalCountryId ??
          (!draft.affiliation?.countryId && !ctxModId ? ctxHistId ?? null : null)
        const resolvedModId =
          draft.affiliation?.countryId ??
          (!resolvedHistId ? ctxModId ?? null : null)
        if (!resolvedHistId && !resolvedModId) {
          skippedCount += 1
          return
        }
        const created = await politicalPartyApi.create({
          name: draft.name?.trim() || orgCandidate.name,
          shortName: draft.shortName?.trim() || null,
          localName: draft.localName?.trim() || null,
          kind: draft.kind || 'PARTY',
          position: draft.position ?? null,
          ideologyIds: draft.ideologies.map((ideo) => ideo.id),
          founded:
            draft.founded.year != null
              ? {
                  era: draft.founded.era,
                  year: draft.founded.year,
                  ...(draft.founded.month ? { month: draft.founded.month } : {}),
                  ...(draft.founded.day ? { day: draft.founded.day } : {}),
                }
              : null,
          dissolved:
            !draft.isOngoing && draft.dissolved.year != null
              ? {
                  era: draft.dissolved.era,
                  year: draft.dissolved.year,
                  ...(draft.dissolved.month
                    ? { month: draft.dissolved.month }
                    : {}),
                  ...(draft.dissolved.day ? { day: draft.dissolved.day } : {}),
                }
              : null,
          brandColor: draft.brandColor ?? null,
          colorPalette:
            draft.colorPalette.length > 0 ? draft.colorPalette : null,
          description: draft.description?.trim() || null,
          countryId: resolvedModId,
          historicalCountryId: resolvedHistId,
        })
        linkOrganization(orgCandidate, {
          id: created.id,
          name: created.name,
          isPoliticalParty: true,
        })
        createdCount += 1
        createdOrgCount += 1
        return
      }

      const draft = await assistOrganizationForm({
        promptOrText: orgPrompt,
        currentName: orgCandidate.name,
        contextCountryId: ctxModId,
        contextHistoricalCountryId: ctxHistId,
      })
      if (draft.errorDetail || draft.belongsElsewhere || draft.duplicateOf) {
        skippedCount += 1
        return
      }
      const orgType: OrganizationType = draft.type || 'NGO'
      const isInternational = isInternationalOrgType(orgType)
      const resolvedHistId = isInternational
        ? null
        : (draft.seatHistoricalCountry?.id ??
          (!draft.seatCountry?.id && !ctxModId ? ctxHistId ?? null : null))
      const resolvedModId = isInternational
        ? null
        : (draft.seatCountry?.id ?? (!resolvedHistId ? ctxModId ?? null : null))
      const foundedIso =
        draft.foundedYear != null &&
        draft.foundedYear >= 1000 &&
        draft.foundedYear <= 9999
          ? `${String(draft.foundedYear).padStart(4, '0')}-01-01T00:00:00.000Z`
          : null
      const created = await createOrganization(getApiConnection(), {
        name: draft.name?.trim() || orgCandidate.name,
        shortName: draft.shortName?.trim() || null,
        localName: draft.localName?.trim() || null,
        type: orgType,
        scope: draft.scope ?? defaultBatchOrgScope(orgType),
        foundedDate: foundedIso,
        countryId: resolvedModId,
        historicalCountryId: resolvedHistId,
        description: draft.description?.trim() || null,
        ...(draft.members.length > 0
          ? {
              members: draft.members.map((memberItem) => ({
                personId: memberItem.personId,
                roleTitle: memberItem.roleTitle?.trim() || '위원',
              })),
            }
          : {}),
        ...(draft.countryMemberships.length > 0
          ? {
              countryMemberships: draft.countryMemberships.map(
                (membershipItem, idx) => ({
                  countryId: membershipItem.countryId ?? null,
                  historicalCountryId:
                    membershipItem.historicalCountryId ?? null,
                  role: membershipItem.role,
                  sortOrder: idx,
                }),
              ),
            }
          : {}),
      })
      linkOrganization(orgCandidate, {
        id: created.id,
        name: created.name,
        isPoliticalParty: false,
      })
      createdCount += 1
      createdOrgCount += 1
    } catch {
      skippedCount += 1
    } finally {
      advanceProgress()
    }
  })

  await runTasksWithConcurrency(
    [...unitTasks, ...personTasks, ...orgTasks],
    concurrencyLimit,
  )

  if (batchableUnits.length > 0) {
    params.onInvalidateMilitaryUnits?.()
  }
  if (createdOrgCount > 0) {
    params.onInvalidateOrganizations?.()
  }

  if (createdCount > 0) {
    const tailNote =
      skippedCount > 0
        ? ` (직접 확인이 필요한 ${skippedCount}건은 목록에 남겼습니다)`
        : ''
    notify.success(
      `미등록 후보 ${createdCount}건을 한 번에 생성하고 양식에 연결했습니다.${tailNote}`,
    )
  } else if (!params.silentIfZero) {
    notify.info(
      '자동 확정할 수 없는 후보(국적·성별 확인 필요)입니다. 목록에서 직접 선택해 주세요.',
    )
  }

  return { createdCount, skippedCount }
}
