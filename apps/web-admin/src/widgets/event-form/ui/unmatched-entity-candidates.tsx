/**
 * AI 사건 채우기에서 DB와 맞지 않은 참여국·조직·연관 사건 안내.
 *
 * 예전에는 못 맞춘 참여국·조직·연관 사건을 말없이 버리거나 메뉴로 나가 등록하라고만 안내했다.
 * 이제 이름을 남기고 각 칸 옆에서:
 * - 표기만 비슷한 기존 항목이 있으면 [잇기]로 바로 붙이고
 * - 참여국은 후보가 없어도 '기존 나라에서 찾기'로 국가 고르기 창을 열어 직접 잇고(표기만 살짝 달라
 *   서버가 못 맞춘 경우 — 등록만 남으면 같은 나라를 또 만들게 된다),
 *   인라인 AI 역사국가 초안으로 원클릭 생성·잇기하거나 국가명이 채워진 폼으로 등록하고
 * - 조직·정당·기업은 같은 모달 안에서 바로 등록해 잇고
 * - 미등록 연관 사건은 저장 직후 '다음 사건으로 이어 작성'하도록 예약할 수 있다.
 * 미등록 인물 후보와 같은 평평한 띠 — 카드 안 카드를 만들지 않는다.
 */
import { Suspense, lazy, useContext, useEffect, useRef, useState } from 'react'

import { QueryClientContext } from '@tanstack/react-query'
import { FiCheck, FiPlus, FiRefreshCw, FiSearch, FiX } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import {
  invalidateFormEntities,
  upsertFormHistoricalCountry,
} from '@/entities/event-form/model'
import { eventCountryRoleLabel } from '@/entities/event/model'
import { onContentRegistered } from '@/entities/gamification'
import {
  assistHistoricalCountryForm,
  type EventFormAssistParticipant,
  type EventFormAssistPossibleCountryMatch,
  type EventFormAssistSideSlot,
  type EventFormAssistUnmatchedOrganization,
  type EventFormAssistUnmatchedRelatedEvent,
  type HistoricalCountryFormAssistResponse,
} from '@/shared/api/ai-copilot'
import { companyApi } from '@/shared/api/company'
import { getApiConnection } from '@/shared/api/client'
import {
  assistCompanyForm,
  type CompanyFormAssistResponse,
} from '@/shared/api/company-ai-assist'
import {
  createHistoricalCountry,
  type HistoricalCountryResponseDto,
  type HistoricalStateType,
  linkSuzerainMembership,
} from '@/shared/api/historical-countries'
import {
  assistOrganizationForm,
  type OrganizationFormAssistResponse,
} from '@/shared/api/organization-ai-assist'
import {
  createOrganization,
  isInternationalOrgType,
  ORGANIZATION_TYPE_LABEL,
  type OrganizationScope,
  type OrganizationType,
} from '@/shared/api/organizations'
import {
  labelPoliticalPartyKind,
  POLITICAL_POSITION_LABEL,
  politicalPartyApi,
} from '@/shared/api/political-party'
import {
  assistPoliticalPartyForm,
  type PoliticalPartyFormAssistResponse,
} from '@/shared/api/political-party-ai-assist'
import { plainTextToRichTextHtml } from '@/shared/lib/rich-text-read-view'
import type { CountryPickerProps } from '@/shared/ui/country-picker'
import {
  HistoricalCountryCreateHost,
  useCanCreateHistoricalCountry,
} from '@/shared/ui/country-picker-create/historical-country-create'
import { notify } from '@/shared/ui/toast'

import { InlineCountryQuickPicker } from './inline-entity-pickers'

const LazyCountryPicker = lazy(() =>
  import('@/shared/ui/country-picker').then((mod) => ({
    default: mod.CountryPicker,
  })),
)

const LazyOrganizationQuickCreateModal = lazy(() =>
  import('@/widgets/organization/organization-quick-create-modal').then(
    (mod) => ({ default: mod.OrganizationQuickCreateModal }),
  ),
)

const LazyCompanyRegisterModal = lazy(() =>
  import('@/widgets/company-form').then((mod) => ({
    default: mod.CompanyRegisterModal,
  })),
)

const LazyPartyRegisterModal = lazy(() =>
  import('@/widgets/political-party/party-register-modal').then((mod) => ({
    default: mod.PartyRegisterModal,
  })),
)

export type UnmatchedOrganizationMatch =
  EventFormAssistUnmatchedOrganization['possibleMatches'][number]

export type UnmatchedRelatedEventMatch = NonNullable<
  EventFormAssistUnmatchedRelatedEvent['possibleMatches']
>[number]

export interface UnmatchedEntityCandidatesProps {
  participants: EventFormAssistParticipant[]
  organizations: EventFormAssistUnmatchedOrganization[]
  relatedEvents?: EventFormAssistUnmatchedRelatedEvent[]
  /** AI 초안 보강에 함께 보낼 사건명 문맥 */
  eventTitle?: string
  defaultCountryId?: string
  defaultHistoricalCountryId?: string
  modernCountries: CountryPickerProps['modernCountries']
  historicalCountries: CountryPickerProps['historicalCountries']
  /** 사건 연도(부호, BC 음수) — '기존 나라에서 찾기'에서 그 무렵 존속한 나라를 위로 올린다 */
  eventYear?: number | null
  /** 참여국을 기존(또는 방금 등록한) 나라에 잇는다 */
  onLinkParticipant: (
    participant: EventFormAssistParticipant,
    country: { id: string; isHistorical: boolean; name?: string },
  ) => void
  onLinkOrganization: (
    organization: EventFormAssistUnmatchedOrganization,
    match: UnmatchedOrganizationMatch,
  ) => void
  onLinkRelatedEvent?: (
    related: EventFormAssistUnmatchedRelatedEvent,
    match: UnmatchedRelatedEventMatch,
  ) => void
  /** 저장 직후 이어서 작성할 다음 사건으로 예약 */
  onQueueNextRelatedEvent?: (
    related: EventFormAssistUnmatchedRelatedEvent | null,
  ) => void
  queuedNextRelatedTitle?: string | null
  onSkipParticipant: (participant: EventFormAssistParticipant) => void
  onSkipOrganization: (
    organization: EventFormAssistUnmatchedOrganization,
  ) => void
  onSkipRelatedEvent?: (related: EventFormAssistUnmatchedRelatedEvent) => void
  onDismiss: () => void
  /** 참여국 칸·인물 칸·연관 사건 칸 안에 끼울 때 — 머리줄과 왼쪽 선을 빼고 줄부터 그린다 */
  embedded?: boolean
  /** 모달 팝업 대신 해당 줄 아래에 인라인 검색창을 펼친다 (AI 스튜디오 사이드바용) */
  inlineMode?: boolean
  /** 후보 하나만 담은 등록 창 — 이름 줄은 창 제목이 대신한다 */
  solo?: boolean
}

type CountryDraftState =
  | { status: 'loading' }
  | { status: 'ready'; response: HistoricalCountryFormAssistResponse }
  | { status: 'error'; message: string }

type CompanyDraftState =
  | { status: 'loading' }
  | { status: 'ready'; response: CompanyFormAssistResponse }
  | { status: 'error'; message: string }

type OrganizationDraftState =
  | { status: 'loading' }
  | { status: 'ready'; response: OrganizationFormAssistResponse }
  | { status: 'error'; message: string }

type PartyDraftState =
  | { status: 'loading' }
  | { status: 'ready'; response: PoliticalPartyFormAssistResponse }
  | { status: 'error'; message: string }

function formatPartyDraftSpan(
  draft: PoliticalPartyFormAssistResponse,
): string | null {
  const fmt = (era: 'BC' | 'AD', year: number | null) =>
    year == null ? null : era === 'BC' ? `기원전 ${year}` : String(year)
  const startLabel = fmt(draft.founded.era, draft.founded.year)
  const endLabel = draft.isOngoing
    ? '현재'
    : fmt(draft.dissolved.era, draft.dissolved.year)
  if (!startLabel && !endLabel) return null
  return `${startLabel ?? '?'}–${endLabel ?? '?'}`
}

function defaultOrgScopeForType(orgType: OrganizationType): OrganizationScope {
  if (orgType === 'INTERGOVERNMENTAL_ORG' || orgType === 'MULTILATERAL_FORUM') {
    return 'INTERNATIONAL'
  }
  if (orgType === 'MILITARY_ALLIANCE') {
    return 'REGIONAL'
  }
  return 'NATIONAL'
}

function formatOrganizationDraftSpan(
  draft: OrganizationFormAssistResponse,
): string | null {
  const formatYear = (year: number | null) =>
    year == null ? null : year < 0 ? `기원전 ${-year}` : String(year)
  const startLabel = formatYear(draft.foundedYear)
  const endLabel = formatYear(draft.dissolvedYear)
  if (!startLabel && !endLabel) return null
  return `${startLabel ?? '?'}–${endLabel ?? '현재'}`
}

const COMPANY_STATUS_LABEL_KO: Record<string, string> = {
  ACTIVE: '활동 중',
  DISSOLVED: '해산',
  MERGED: '합병',
  SUSPENDED: '중단',
  OTHER: '기타',
}

function formatCompanyDraftSpan(draft: CompanyFormAssistResponse): string | null {
  const startLabel =
    draft.foundedAt ??
    (draft.foundedYearRaw != null
      ? draft.foundedYearRaw < 0
        ? `기원전 ${-draft.foundedYearRaw}`
        : String(draft.foundedYearRaw)
      : null)
  const endLabel =
    draft.status === 'ACTIVE'
      ? '현재'
      : (draft.dissolvedAt ??
        (draft.dissolvedYearRaw != null
          ? draft.dissolvedYearRaw < 0
            ? `기원전 ${-draft.dissolvedYearRaw}`
            : String(draft.dissolvedYearRaw)
          : null))
  if (!startLabel && !endLabel) return null
  return `${startLabel ?? '?'}–${endLabel ?? '?'}`
}

const STATE_TYPE_LABEL_KO: Record<string, string> = {
  EMPIRE: '제국',
  KINGDOM: '왕국',
  DYNASTY: '왕조',
  PRINCIPALITY: '공국',
  ELECTORATE: '선제후국',
  MARGRAVIATE: '변경백령',
  CALIPHATE: '칼리프국',
  SULTANATE: '술탄국',
  PERSONAL_UNION: '동군연합',
  REPUBLIC: '공화국',
  FEDERATION: '연방',
  CONFEDERATION: '연합',
  CITY_STATE: '도시국가',
  THEOCRACY: '신정 국가',
  SHOGUNATE: '막부',
  HEREDITARY: '세습 정권',
  KHANATE: '칸국',
  NOMADIC_EMPIRE: '유목 제국',
  TRIBAL_STATE: '부족 국가·연맹',
  OTHER: '기타',
}

/** 나라 이름 끝의 형태 말 — 검색어에서 떼어 표기가 조금 달라도 걸리게 */
const COUNTRY_FORM_WORDS =
  /(선제후국|대공국|공화국|술탄국|칼리프국|토후국|공국|왕국|제국|후국|칸국|왕조|연방|연합|나라)$/

/**
 * '기존 나라에서 찾기' 검색어 — 괄호를 빼고 형태 말을 뗀 뒤 앞 두 글자만 둔다.
 * AI 표기와 DB 표기는 대개 뒷부분이 다르다(비잔틴 제국 ↔ 비잔티움 제국, 프랑크 왕국 ↔ 프랑크족).
 */
export function countrySearchSeed(name: string): string {
  const core = name
    .replace(/[(（][^)）]*[)）]/g, ' ')
    .replace(/\s+/g, '')
    .replace(COUNTRY_FORM_WORDS, '')
  const base = core || name.replace(/\s+/g, '')
  return [...base].slice(0, 2).join('')
}

function sideLabel(side: EventFormAssistSideSlot): string {
  return `${'ABCD'.indexOf(side) + 1}진영`
}

function countryMatchLabel(match: EventFormAssistPossibleCountryMatch): string {
  if (!match.isHistorical) return '현대 국가'
  return match.periodLabel ? `역사 국가 · ${match.periodLabel}` : '역사 국가'
}

function formatDraftSpan(draft: HistoricalCountryFormAssistResponse): string | null {
  const fmt = (era: 'BC' | 'AD', year: number | null) =>
    year == null ? null : era === 'BC' ? `기원전 ${year}` : String(year)
  const startLabel = fmt(draft.start.era, draft.start.year)
  const endLabel = draft.isOngoing ? '현재' : fmt(draft.end.era, draft.end.year)
  if (!startLabel && !endLabel) return null
  return `${startLabel ?? '?'}–${endLabel ?? '?'}`
}

function relationLabelKo(item: EventFormAssistUnmatchedRelatedEvent): string {
  if (item.relationType === 'CONCURRENT') return '동시대 사건'
  if (item.relationType === 'INFLUENCED' && item.direction === 'incoming') {
    return '배경 사건'
  }
  return item.direction === 'outgoing' ? '후속 결과 사건' : '선행 원인 사건'
}

export function UnmatchedEntityCandidates({
  participants,
  organizations,
  relatedEvents = [],
  eventTitle = '',
  defaultCountryId,
  defaultHistoricalCountryId,
  modernCountries,
  historicalCountries,
  eventYear = null,
  onLinkParticipant,
  onLinkOrganization,
  onLinkRelatedEvent,
  onQueueNextRelatedEvent,
  queuedNextRelatedTitle,
  onSkipParticipant,
  onSkipOrganization,
  onSkipRelatedEvent,
  onDismiss,
  embedded = false,
  inlineMode = false,
  solo = false,
}: UnmatchedEntityCandidatesProps) {
  const queryClient = useContext(QueryClientContext)
  const canCreateHistorical = useCanCreateHistoricalCountry()
  const [creatingFor, setCreatingFor] =
    useState<EventFormAssistParticipant | null>(null)
  /** '기존 나라에서 찾기'로 국가 고르기 창을 연 참여국 */
  const [searchingFor, setSearchingFor] =
    useState<EventFormAssistParticipant | null>(null)
  const [openCountryDraftFor, setOpenCountryDraftFor] = useState<string | null>(
    null,
  )
  const [countryDrafts, setCountryDrafts] = useState<
    Record<string, CountryDraftState>
  >({})
  const [creatingQuickCountryName, setCreatingQuickCountryName] = useState<
    string | null
  >(null)
  const [openCompanyDraftFor, setOpenCompanyDraftFor] = useState<string | null>(
    null,
  )
  const [companyDrafts, setCompanyDrafts] = useState<
    Record<string, CompanyDraftState>
  >({})
  const [creatingQuickCompanyName, setCreatingQuickCompanyName] = useState<
    string | null
  >(null)
  const [openOrgDraftFor, setOpenOrgDraftFor] = useState<string | null>(null)
  const [orgDrafts, setOrgDrafts] = useState<
    Record<string, OrganizationDraftState>
  >({})
  const [creatingQuickOrgName, setCreatingQuickOrgName] = useState<
    string | null
  >(null)
  const [openPartyDraftFor, setOpenPartyDraftFor] = useState<string | null>(
    null,
  )
  const [partyDrafts, setPartyDrafts] = useState<
    Record<string, PartyDraftState>
  >({})
  const [creatingQuickPartyName, setCreatingQuickPartyName] = useState<
    string | null
  >(null)
  const [creatingOrgTarget, setCreatingOrgTarget] = useState<{
    org: EventFormAssistUnmatchedOrganization
    modal: 'ORGANIZATION' | 'POLITICAL_PARTY' | 'COMPANY'
  } | null>(null)

  const loadCountryDraft = (participant: EventFormAssistParticipant) => {
    setCountryDrafts((prev) => ({
      ...prev,
      [participant.name]: { status: 'loading' },
    }))
    const prompt = eventTitle.trim()
      ? `${participant.name} (${eventTitle.trim()})`
      : participant.name
    void assistHistoricalCountryForm({
      promptOrText: prompt,
      currentName: participant.name,
    })
      .then((response) => {
        setCountryDrafts((prev) => ({
          ...prev,
          [participant.name]: { status: 'ready', response },
        }))
      })
      .catch((error: unknown) => {
        setCountryDrafts((prev) => ({
          ...prev,
          [participant.name]: {
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'AI 역사국가 초안을 받지 못했습니다.',
          },
        }))
      })
  }

  const toggleCountryAiDraft = (participant: EventFormAssistParticipant) => {
    if (openCountryDraftFor === participant.name) {
      setOpenCountryDraftFor(null)
      return
    }
    setOpenCountryDraftFor(participant.name)
    if (!countryDrafts[participant.name]) {
      loadCountryDraft(participant)
    }
  }

  const handleQuickCreateCountry = async (
    participant: EventFormAssistParticipant,
    draft: HistoricalCountryFormAssistResponse,
  ) => {
    if (creatingQuickCountryName) return
    setCreatingQuickCountryName(participant.name)
    try {
      const created = await createHistoricalCountry({
        name: draft.name?.trim() || participant.name,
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
        endMonth: !draft.isOngoing ? (draft.end.month ?? undefined) : undefined,
        endDay: !draft.isOngoing ? (draft.end.day ?? undefined) : undefined,
        stateType: (draft.stateType || 'OTHER') as HistoricalStateType,
        entityKind: draft.entityKind ?? null,
        parentModernCountryIds: draft.matchedModernCountries.map((mc) => mc.id),
        parentHistoricalCountryIds:
          draft.matchedSuccessorHistoricalCountries.map((hc) => hc.id),
        transitionEventType: draft.transitionEventType || 'SUCCESSION',
        transitionScope: draft.transitionScope ?? null,
      })
      if (draft.matchedSuzerainHistoricalCountry) {
        // 상위국(종주국)은 후임이 아니라 소속으로 잇는다 — 실패해도 참여국 연결은 계속한다
        await linkSuzerainMembership({
          memberCountryId: created.id,
          suzerainCountryId: draft.matchedSuzerainHistoricalCountry.id,
          role: draft.suzerainRole ?? 'VASSAL_STATE',
          start: draft.start,
          end: draft.isOngoing ? {} : draft.end,
        }).catch((linkError: unknown) => {
          notify.error(
            `상위국(${draft.matchedSuzerainHistoricalCountry?.name}) 소속 연결 실패: ${linkError instanceof Error ? linkError.message : '알 수 없는 오류'}`,
          )
        })
      }
      upsertFormHistoricalCountry(created)
      invalidateFormEntities(['historicalCountries', 'countries'])
      if (queryClient) {
        queryClient.setQueriesData<HistoricalCountryResponseDto[]>(
          { queryKey: ['historical-countries'] },
          (oldList) => {
            if (!Array.isArray(oldList)) return oldList
            return oldList.some((entry) => entry.id === created.id)
              ? oldList
              : [created, ...oldList]
          },
        )
        void queryClient.invalidateQueries({
          queryKey: ['historical-countries'],
        })
        void queryClient.invalidateQueries({
          queryKey: ['historicalCountries'],
        })
        void queryClient.invalidateQueries({ queryKey: ['countries'] })
      }
      onContentRegistered(
        (created.thumbnailUrl ? 1 : 0) +
          (created.description ? 1 : 0) +
          (created.nameOrigin ? 1 : 0),
      )
      notify.success(`역사 국가 ‘${created.name}’을(를) 등록해 참여국에 이었습니다.`)
      setOpenCountryDraftFor(null)
      onLinkParticipant(participant, {
        id: created.id,
        isHistorical: true,
        name: created.name,
      })
    } catch (error) {
      notify.error(
        `역사 국가 등록 실패: ${error instanceof Error ? error.message : '알 수 없는 오류'}`,
      )
    } finally {
      setCreatingQuickCountryName(null)
    }
  }

  const loadCompanyDraft = (organization: EventFormAssistUnmatchedOrganization) => {
    setCompanyDrafts((prev) => ({
      ...prev,
      [organization.name]: { status: 'loading' },
    }))
    const prompt = eventTitle.trim()
      ? `${organization.name} (관련 역사 사건: ${eventTitle.trim()})`
      : organization.name
    void assistCompanyForm({
      promptOrText: prompt,
      currentName: organization.name,
      contextCountryId: defaultCountryId,
      contextHistoricalCountryId: defaultHistoricalCountryId,
    })
      .then((response) => {
        if (response.errorDetail) {
          setCompanyDrafts((prev) => ({
            ...prev,
            [organization.name]: {
              status: 'error',
              message: response.fallbackNotice || response.errorDetail!,
            },
          }))
          return
        }
        setCompanyDrafts((prev) => ({
          ...prev,
          [organization.name]: { status: 'ready', response },
        }))
      })
      .catch((error: unknown) => {
        setCompanyDrafts((prev) => ({
          ...prev,
          [organization.name]: {
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'AI 기업 초안을 받지 못했습니다.',
          },
        }))
      })
  }

  const toggleCompanyAiDraft = (organization: EventFormAssistUnmatchedOrganization) => {
    if (openCompanyDraftFor === organization.name) {
      setOpenCompanyDraftFor(null)
      return
    }
    setOpenCompanyDraftFor(organization.name)
    if (!companyDrafts[organization.name]) {
      loadCompanyDraft(organization)
    }
  }

  const handleQuickCreateCompany = async (
    organization: EventFormAssistUnmatchedOrganization,
    draft: CompanyFormAssistResponse,
  ) => {
    if (creatingQuickCompanyName) return
    setCreatingQuickCompanyName(organization.name)
    try {
      const resolvedHistId =
        draft.affiliation?.historicalCountryId ??
        (!draft.affiliation?.countryId && !defaultCountryId
          ? defaultHistoricalCountryId ?? null
          : null)
      const resolvedCountryId =
        draft.affiliation?.countryId ??
        (!resolvedHistId ? defaultCountryId ?? null : null)
      const created = await companyApi.create({
        name: draft.name?.trim() || organization.name,
        shortName: draft.shortName?.trim() || null,
        localName: draft.localName?.trim() || null,
        status: draft.status || 'ACTIVE',
        foundedAt: draft.foundedAt || null,
        dissolvedAt: draft.dissolvedAt || null,
        websiteUrl: draft.websiteUrl?.trim() || null,
        countryId: resolvedCountryId,
        historicalCountryId: resolvedHistId,
        founderId: draft.founder?.id ?? null,
        headquartersCityId: draft.headquartersCity?.id ?? null,
        description: plainTextToRichTextHtml(draft.description ?? '') || null,
      })
      notify.success(`기업 ‘${created.name}’을(를) 등록해 사건에 이었습니다.`)
      setOpenCompanyDraftFor(null)
      if (!created.organizationId) return
      onLinkOrganization(organization, {
        id: created.organizationId,
        name: created.name,
        isPoliticalParty: false,
      })
    } catch (error) {
      notify.error(
        `기업 등록 실패: ${error instanceof Error ? error.message : '알 수 없는 오류'}`,
      )
    } finally {
      setCreatingQuickCompanyName(null)
    }
  }

  const loadOrganizationDraft = (
    organization: EventFormAssistUnmatchedOrganization,
  ) => {
    setOrgDrafts((prev) => ({
      ...prev,
      [organization.name]: { status: 'loading' },
    }))
    const prompt = eventTitle.trim()
      ? `${organization.name} (관련 역사 사건: ${eventTitle.trim()})`
      : organization.name
    void assistOrganizationForm({
      promptOrText: prompt,
      currentName: organization.name,
      contextCountryId: defaultCountryId,
      contextHistoricalCountryId: defaultHistoricalCountryId,
    })
      .then((response) => {
        if (response.errorDetail) {
          setOrgDrafts((prev) => ({
            ...prev,
            [organization.name]: {
              status: 'error',
              message: response.fallbackNotice || response.errorDetail!,
            },
          }))
          return
        }
        setOrgDrafts((prev) => ({
          ...prev,
          [organization.name]: { status: 'ready', response },
        }))
      })
      .catch((error: unknown) => {
        setOrgDrafts((prev) => ({
          ...prev,
          [organization.name]: {
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'AI 기구·조직 초안을 받지 못했습니다.',
          },
        }))
      })
  }

  const toggleOrganizationAiDraft = (
    organization: EventFormAssistUnmatchedOrganization,
  ) => {
    if (openOrgDraftFor === organization.name) {
      setOpenOrgDraftFor(null)
      return
    }
    setOpenOrgDraftFor(organization.name)
    if (!orgDrafts[organization.name]) {
      loadOrganizationDraft(organization)
    }
  }

  const handleQuickCreateOrganization = async (
    organization: EventFormAssistUnmatchedOrganization,
    draft: OrganizationFormAssistResponse,
  ) => {
    if (creatingQuickOrgName) return
    setCreatingQuickOrgName(organization.name)
    try {
      const orgType: OrganizationType = draft.type || 'NGO'
      const isInternational = isInternationalOrgType(orgType)
      const resolvedHistId = isInternational
        ? null
        : (draft.seatHistoricalCountry?.id ??
          (!draft.seatCountry?.id && !defaultCountryId
            ? defaultHistoricalCountryId ?? null
            : null))
      const resolvedCountryId = isInternational
        ? null
        : (draft.seatCountry?.id ??
          (!resolvedHistId ? defaultCountryId ?? null : null))
      const foundedIso =
        draft.foundedYear != null &&
        draft.foundedYear >= 1000 &&
        draft.foundedYear <= 9999
          ? `${String(draft.foundedYear).padStart(4, '0')}-01-01T00:00:00.000Z`
          : null

      const created = await createOrganization(getApiConnection(), {
        name: draft.name?.trim() || organization.name,
        shortName: draft.shortName?.trim() || null,
        localName: draft.localName?.trim() || null,
        type: orgType,
        scope: draft.scope ?? defaultOrgScopeForType(orgType),
        foundedDate: foundedIso,
        countryId: resolvedCountryId,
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
      if (queryClient) {
        void queryClient.invalidateQueries({ queryKey: ['organizations'] })
        void queryClient.invalidateQueries({
          queryKey: ['register-record-candidates', 'organizations'],
        })
      }
      notify.success(`기구·조직 ‘${created.name}’을(를) 등록해 사건에 이었습니다.`)
      setOpenOrgDraftFor(null)
      onLinkOrganization(organization, {
        id: created.id,
        name: created.name,
        isPoliticalParty: false,
      })
    } catch (error) {
      notify.error(
        `기구·조직 등록 실패: ${error instanceof Error ? error.message : '알 수 없는 오류'}`,
      )
    } finally {
      setCreatingQuickOrgName(null)
    }
  }

  const loadPartyDraft = (
    organization: EventFormAssistUnmatchedOrganization,
  ) => {
    setPartyDrafts((prev) => ({
      ...prev,
      [organization.name]: { status: 'loading' },
    }))
    const prompt = eventTitle.trim()
      ? `${organization.name} (관련 역사 사건: ${eventTitle.trim()})`
      : organization.name
    void assistPoliticalPartyForm({
      promptOrText: prompt,
      currentName: organization.name,
      contextCountryId: defaultCountryId,
      contextHistoricalCountryId: defaultHistoricalCountryId,
    })
      .then((response) => {
        if (response.errorDetail) {
          setPartyDrafts((prev) => ({
            ...prev,
            [organization.name]: {
              status: 'error',
              message: response.fallbackNotice || response.errorDetail!,
            },
          }))
          return
        }
        setPartyDrafts((prev) => ({
          ...prev,
          [organization.name]: { status: 'ready', response },
        }))
      })
      .catch((error: unknown) => {
        setPartyDrafts((prev) => ({
          ...prev,
          [organization.name]: {
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'AI 정당 초안을 받지 못했습니다.',
          },
        }))
      })
  }

  const togglePartyAiDraft = (
    organization: EventFormAssistUnmatchedOrganization,
  ) => {
    if (openPartyDraftFor === organization.name) {
      setOpenPartyDraftFor(null)
      return
    }
    setOpenPartyDraftFor(organization.name)
    if (!partyDrafts[organization.name]) {
      loadPartyDraft(organization)
    }
  }

  const handleQuickCreateParty = async (
    organization: EventFormAssistUnmatchedOrganization,
    draft: PoliticalPartyFormAssistResponse,
  ) => {
    if (creatingQuickPartyName) return
    setCreatingQuickPartyName(organization.name)
    try {
      const resolvedHistId =
        draft.affiliation?.historicalCountryId ??
        (!draft.affiliation?.countryId && !defaultCountryId
          ? defaultHistoricalCountryId ?? null
          : null)
      const resolvedCountryId =
        draft.affiliation?.countryId ??
        (!resolvedHistId ? defaultCountryId ?? null : null)
      const created = await politicalPartyApi.create({
        name: draft.name?.trim() || organization.name,
        shortName: draft.shortName?.trim() || null,
        localName: draft.localName?.trim() || null,
        kind: draft.kind || 'PARTY',
        position: draft.position ?? null,
        ideologyIds: draft.ideologies.map((item) => item.id),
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
        countryId: resolvedCountryId,
        historicalCountryId: resolvedHistId,
      })
      if (queryClient) {
        void queryClient.invalidateQueries({ queryKey: ['political-parties'] })
      }
      notify.success(`정당 ‘${created.name}’을(를) 등록해 사건에 이었습니다.`)
      setOpenPartyDraftFor(null)
      onLinkOrganization(organization, {
        id: created.id,
        name: created.name,
        isPoliticalParty: true,
      })
    } catch (error) {
      notify.error(
        `정당 등록 실패: ${error instanceof Error ? error.message : '알 수 없는 오류'}`,
      )
    } finally {
      setCreatingQuickPartyName(null)
    }
  }

  /* 후보 하나만 담은 창 — 비슷한 기존 자료가 없으면 AI 초안부터 바로 받는다 */
  const soloOpenedRef = useRef(false)
  useEffect(() => {
    if (!solo || soloOpenedRef.current) return
    soloOpenedRef.current = true
    const [participant] = participants
    const [organization] = organizations
    if (participant && canCreateHistorical && !participant.possibleMatches?.length) {
      toggleCountryAiDraft(participant)
    } else if (organization && organization.possibleMatches.length === 0) {
      if (organization.kindHint === 'COMPANY') toggleCompanyAiDraft(organization)
      else if (organization.kindHint === 'POLITICAL_PARTY') togglePartyAiDraft(organization)
      else toggleOrganizationAiDraft(organization)
    }
  })

  if (
    participants.length === 0 &&
    organizations.length === 0 &&
    relatedEvents.length === 0
  ) {
    return null
  }

  return (
    <Region
      role="region"
      aria-label="DB에서 못 찾은 참여국·조직"
      $embedded={embedded}
    >
      {!embedded && (
        <Head>
          <LeadLabel>DB에서 못 찾은 참여국·조직</LeadLabel>
          <HeadHint>비슷한 항목이 있으면 잇고, 없으면 등록하거나 빼세요</HeadHint>
          <DismissBtn
            type="button"
            aria-label="못 찾은 참여국·조직 안내 닫기"
            title="닫기"
            onClick={onDismiss}
          >
            <FiX size={13.5} aria-hidden="true" />
          </DismissBtn>
        </Head>
      )}

      <Rows>
        {participants.map((participant) => {
          const matches = participant.possibleMatches ?? []
          const roleLabel = eventCountryRoleLabel(participant.role)
          const isDraftOpen = openCountryDraftFor === participant.name
          const draftState = countryDrafts[participant.name]
          const isSavingThis = creatingQuickCountryName === participant.name

          return (
            <Row key={`country:${participant.name}`}>
              {!solo && (
              <RowHead>
                <Category>참여국</Category>
                <strong>{participant.name}</strong>
                {roleLabel && <Sub>{roleLabel}</Sub>}
                {participant.side && <Sub>{sideLabel(participant.side)}</Sub>}
                <SkipBtn
                  type="button"
                  onClick={() => onSkipParticipant(participant)}
                >
                  빼기
                </SkipBtn>
              </RowHead>
              )}
              {matches.length > 0 && (
                <Matches>
                  <MatchLead>이미 등록된 나라일 수 있음</MatchLead>
                  {matches.map((match) => (
                    <MatchBtn
                      key={match.id}
                      type="button"
                      title={`‘${participant.name}’을(를) ‘${match.name}’에 잇습니다`}
                      onClick={() =>
                        onLinkParticipant(participant, {
                          id: match.id,
                          isHistorical: match.isHistorical,
                        })
                      }
                    >
                      <strong>{match.name}</strong>
                      <span>{countryMatchLabel(match)}</span>
                    </MatchBtn>
                  ))}
                </Matches>
              )}
              <CreateLine>
                <TextBtn
                  type="button"
                  title={`‘${participant.name}’과(와) 같은 나라를 등록된 국가·역사 국가에서 골라 잇습니다`}
                  onClick={() =>
                    setSearchingFor((prev) =>
                      inlineMode && prev?.name === participant.name
                        ? null
                        : participant,
                    )
                  }
                >
                  <FiSearch size={12} aria-hidden="true" />
                  {inlineMode && searchingFor?.name === participant.name
                    ? '국가 검색 접기'
                    : matches.length > 0
                      ? '다른 기존 나라 찾기'
                      : '기존 나라에서 찾기'}
                </TextBtn>
                {canCreateHistorical && (
                  <>
                    <TextBtn
                      type="button"
                      onClick={() => toggleCountryAiDraft(participant)}
                    >
                      <FiPlus size={12} aria-hidden="true" />
                      {isDraftOpen
                        ? 'AI 초안 접기'
                        : 'AI 초안으로 바로 등록·잇기'}
                    </TextBtn>
                    <ActionDot aria-hidden="true">·</ActionDot>
                    <SecondaryTextBtn
                      type="button"
                      onClick={() => setCreatingFor(participant)}
                    >
                      {matches.length > 0
                        ? '다른 나라면 역사 국가로 등록'
                        : '역사 국가로 직접 등록하고 잇기'}
                    </SecondaryTextBtn>
                  </>
                )}
              </CreateLine>
              {inlineMode && searchingFor?.name === participant.name && (
                <InlineCountryQuickPicker
                  initialQuery={countrySearchSeed(participant.name)}
                  eventYear={eventYear}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  ariaLabel={`‘${participant.name}’ 인라인 국가 검색`}
                  onSelect={(pick) => {
                    onLinkParticipant(participant, {
                      id: pick.id,
                      isHistorical: pick.isHistorical,
                      name: pick.name,
                    })
                    setSearchingFor(null)
                  }}
                  onClose={() => setSearchingFor(null)}
                />
              )}
              {isDraftOpen && draftState && (
                <InlineDraftPane>
                  {draftState.status === 'loading' && (
                    <Note>‘{participant.name}’ 역사 국가 초안을 작성하는 중…</Note>
                  )}
                  {draftState.status === 'error' && (
                    <InlineDraftErrorRow>
                      <Note>{draftState.message}</Note>
                      <SecondaryTextBtn
                        type="button"
                        onClick={() => loadCountryDraft(participant)}
                      >
                        <FiRefreshCw size={11} aria-hidden="true" />
                        다시 시도
                      </SecondaryTextBtn>
                    </InlineDraftErrorRow>
                  )}
                  {draftState.status === 'ready' && (
                    <>
                      <InlineDraftMeta>
                        <strong>
                          {draftState.response.name || participant.name}
                        </strong>
                        {draftState.response.enName && (
                          <span>{draftState.response.enName}</span>
                        )}
                        <span>
                          {STATE_TYPE_LABEL_KO[draftState.response.stateType] ??
                            draftState.response.stateType}
                        </span>
                        {formatDraftSpan(draftState.response) && (
                          <span>{formatDraftSpan(draftState.response)}</span>
                        )}
                        {draftState.response.matchedModernCountries.length >
                          0 && (
                          <span>
                            현 영역:{' '}
                            {draftState.response.matchedModernCountries
                              .map((mc) => mc.name)
                              .join('·')}
                          </span>
                        )}
                        {draftState.response.matchedSuzerainHistoricalCountry && (
                          <span>
                            상위국:{' '}
                            {draftState.response.matchedSuzerainHistoricalCountry.name}
                          </span>
                        )}
                      </InlineDraftMeta>
                      {draftState.response.duplicateOf && (
                        <InlineDraftErrorRow>
                          <Note>
                            이미 등록된 역사 국가 ‘{draftState.response.duplicateOf.name}’과(와) 같은 나라일 수 있습니다.
                          </Note>
                          <TextBtn
                            type="button"
                            onClick={() => {
                              const dup = draftState.response.duplicateOf!
                              setOpenCountryDraftFor(null)
                              onLinkParticipant(participant, {
                                id: dup.id,
                                isHistorical: true,
                                name: dup.name,
                              })
                            }}
                          >
                            기존 ‘{draftState.response.duplicateOf.name}’(으)로 잇기
                          </TextBtn>
                        </InlineDraftErrorRow>
                      )}
                      {draftState.response.description && (
                        <InlineDraftSummary>
                          {draftState.response.description}
                        </InlineDraftSummary>
                      )}
                      <CreateLine>
                        <PrimaryInlineActionBtn
                          type="button"
                          disabled={isSavingThis}
                          onClick={() => {
                            void handleQuickCreateCountry(
                              participant,
                              draftState.response,
                            )
                          }}
                        >
                          <FiCheck size={12} aria-hidden="true" />
                          {isSavingThis
                            ? '등록·연결 중…'
                            : '이 초안으로 등록·잇기'}
                        </PrimaryInlineActionBtn>
                        <SecondaryTextBtn
                          type="button"
                          onClick={() => setCreatingFor(participant)}
                        >
                          자세히 편집 후 등록
                        </SecondaryTextBtn>
                      </CreateLine>
                    </>
                  )}
                </InlineDraftPane>
              )}
            </Row>
          )
        })}

        {organizations.map((organization) => {
          const kind = organization.kindHint ?? 'ORGANIZATION'
          const primaryModal: 'ORGANIZATION' | 'POLITICAL_PARTY' | 'COMPANY' =
            kind === 'COMPANY'
              ? 'COMPANY'
              : kind === 'POLITICAL_PARTY'
                ? 'POLITICAL_PARTY'
                : 'ORGANIZATION'
          const primaryLabel =
            primaryModal === 'COMPANY'
              ? '기업으로 등록하고 잇기'
              : primaryModal === 'POLITICAL_PARTY'
                ? '정당으로 등록하고 잇기'
                : '조직·기구로 등록하고 잇기'
          const isCompanyDraftOpen = openCompanyDraftFor === organization.name
          const companyDraftState = companyDrafts[organization.name]
          const isSavingCompanyThis = creatingQuickCompanyName === organization.name
          const isOrgDraftOpen = openOrgDraftFor === organization.name
          const orgDraftState = orgDrafts[organization.name]
          const isSavingOrgThis = creatingQuickOrgName === organization.name
          const isPartyDraftOpen = openPartyDraftFor === organization.name
          const partyDraftState = partyDrafts[organization.name]
          const isSavingPartyThis = creatingQuickPartyName === organization.name

          return (
            <Row key={`org:${organization.name}`}>
              {!solo && (
              <RowHead>
                <Category>
                  {primaryModal === 'COMPANY'
                    ? '기업'
                    : primaryModal === 'POLITICAL_PARTY'
                      ? '정당'
                      : '조직'}
                </Category>
                <strong>{organization.name}</strong>
                {organization.side && <Sub>{sideLabel(organization.side)}</Sub>}
                <SkipBtn
                  type="button"
                  onClick={() => onSkipOrganization(organization)}
                >
                  빼기
                </SkipBtn>
              </RowHead>
              )}
              {organization.possibleMatches.length > 0 ? (
                <Matches>
                  <MatchLead>이미 등록된 조직일 수 있음</MatchLead>
                  {organization.possibleMatches.map((match) => (
                    <MatchBtn
                      key={`${match.isPoliticalParty ? 'party' : 'org'}:${match.id}`}
                      type="button"
                      title={`‘${organization.name}’을(를) ‘${match.name}’에 잇습니다`}
                      onClick={() => onLinkOrganization(organization, match)}
                    >
                      <strong>{match.name}</strong>
                      <span>{match.isPoliticalParty ? '정당' : '조직'}</span>
                    </MatchBtn>
                  ))}
                </Matches>
              ) : (
                <Note>
                  비슷한 기존 항목이 없습니다. 아래에서 바로 등록해 이 사건에 연결하거나 조직 메뉴에서 먼저 등록할 수 있습니다.
                </Note>
              )}
              <CreateLine>
                {primaryModal === 'ORGANIZATION' && (
                  <TextBtn
                    type="button"
                    onClick={() => toggleOrganizationAiDraft(organization)}
                  >
                    <FiPlus size={12} aria-hidden="true" />
                    {isOrgDraftOpen
                      ? 'AI 초안 접기'
                      : 'AI 초안으로 바로 등록·잇기'}
                  </TextBtn>
                )}
                {primaryModal === 'COMPANY' && (
                  <TextBtn
                    type="button"
                    onClick={() => toggleCompanyAiDraft(organization)}
                  >
                    <FiPlus size={12} aria-hidden="true" />
                    {isCompanyDraftOpen
                      ? 'AI 초안 접기'
                      : 'AI 초안으로 바로 등록·잇기'}
                  </TextBtn>
                )}
                {primaryModal === 'POLITICAL_PARTY' && (
                  <TextBtn
                    type="button"
                    onClick={() => togglePartyAiDraft(organization)}
                  >
                    <FiPlus size={12} aria-hidden="true" />
                    {isPartyDraftOpen
                      ? 'AI 초안 접기'
                      : 'AI 초안으로 바로 등록·잇기'}
                  </TextBtn>
                )}
                <TextBtn
                  type="button"
                  onClick={() =>
                    setCreatingOrgTarget({
                      org: organization,
                      modal: primaryModal,
                    })
                  }
                >
                  <FiPlus size={12} aria-hidden="true" />
                  {primaryLabel}
                </TextBtn>
                {primaryModal !== 'ORGANIZATION' && (
                  <>
                    <ActionDot aria-hidden="true">·</ActionDot>
                    <SecondaryTextBtn
                      type="button"
                      onClick={() =>
                        setCreatingOrgTarget({
                          org: organization,
                          modal: 'ORGANIZATION',
                        })
                      }
                    >
                      조직·기구로 등록
                    </SecondaryTextBtn>
                  </>
                )}
                {primaryModal !== 'POLITICAL_PARTY' && (
                  <>
                    <ActionDot aria-hidden="true">·</ActionDot>
                    <SecondaryTextBtn
                      type="button"
                      onClick={() =>
                        setCreatingOrgTarget({
                          org: organization,
                          modal: 'POLITICAL_PARTY',
                        })
                      }
                    >
                      정당으로 등록
                    </SecondaryTextBtn>
                  </>
                )}
                {primaryModal !== 'COMPANY' && (
                  <>
                    <ActionDot aria-hidden="true">·</ActionDot>
                    <SecondaryTextBtn
                      type="button"
                      onClick={() =>
                        setCreatingOrgTarget({
                          org: organization,
                          modal: 'COMPANY',
                        })
                      }
                    >
                      기업으로 등록
                    </SecondaryTextBtn>
                  </>
                )}
              </CreateLine>
              {isPartyDraftOpen && partyDraftState && (
                <InlineDraftPane>
                  {partyDraftState.status === 'loading' && (
                    <Note>‘{organization.name}’ 정당 초안을 작성하는 중…</Note>
                  )}
                  {partyDraftState.status === 'error' && (
                    <InlineDraftErrorRow>
                      <Note>{partyDraftState.message}</Note>
                      <SecondaryTextBtn
                        type="button"
                        onClick={() => loadPartyDraft(organization)}
                      >
                        <FiRefreshCw size={11} aria-hidden="true" />
                        다시 시도
                      </SecondaryTextBtn>
                    </InlineDraftErrorRow>
                  )}
                  {partyDraftState.status === 'ready' &&
                    (partyDraftState.response.belongsElsewhere ? (
                      <Note>
                        AI 판별 결과 ‘{partyDraftState.response.name || organization.name}’은(는) 정당이 아닌 다른 분류({partyDraftState.response.belongsElsewhere})에 가깝습니다 — 위 버튼에서 조직·기구 또는 기업 등록을 선택해 주세요.
                      </Note>
                    ) : (
                      <>
                        <InlineDraftMeta>
                          <strong>
                            {partyDraftState.response.name || organization.name}
                          </strong>
                          {partyDraftState.response.shortName && (
                            <span>{partyDraftState.response.shortName}</span>
                          )}
                          {partyDraftState.response.localName && (
                            <span>{partyDraftState.response.localName}</span>
                          )}
                          <span>
                            {labelPoliticalPartyKind(partyDraftState.response.kind)}
                          </span>
                          {partyDraftState.response.position && (
                            <span>
                              {POLITICAL_POSITION_LABEL[partyDraftState.response.position] ??
                                partyDraftState.response.position}
                            </span>
                          )}
                          {formatPartyDraftSpan(partyDraftState.response) && (
                            <span>
                              {formatPartyDraftSpan(partyDraftState.response)}
                            </span>
                          )}
                          {partyDraftState.response.affiliation && (
                            <span>
                              소속: {partyDraftState.response.affiliation.name}
                            </span>
                          )}
                          {partyDraftState.response.ideologies.length > 0 && (
                            <span>
                              이념:{' '}
                              {partyDraftState.response.ideologies
                                .map((ideo) => ideo.name)
                                .join('·')}
                            </span>
                          )}
                        </InlineDraftMeta>
                        {partyDraftState.response.duplicateOf && (
                          <Note>
                            이미 등록된 정당 ‘{partyDraftState.response.duplicateOf.name}’과(와) 같은 정당일 수 있습니다.
                          </Note>
                        )}
                        {partyDraftState.response.description && (
                          <InlineDraftSummary>
                            {partyDraftState.response.description}
                          </InlineDraftSummary>
                        )}
                        <CreateLine>
                          <PrimaryInlineActionBtn
                            type="button"
                            disabled={isSavingPartyThis}
                            onClick={() => {
                              void handleQuickCreateParty(
                                organization,
                                partyDraftState.response,
                              )
                            }}
                          >
                            <FiCheck size={12} aria-hidden="true" />
                            {isSavingPartyThis
                              ? '등록·연결 중…'
                              : '이 초안으로 등록·잇기'}
                          </PrimaryInlineActionBtn>
                          <SecondaryTextBtn
                            type="button"
                            onClick={() =>
                              setCreatingOrgTarget({
                                org: organization,
                                modal: 'POLITICAL_PARTY',
                              })
                            }
                          >
                            자세히 편집 후 등록
                          </SecondaryTextBtn>
                        </CreateLine>
                      </>
                    ))}
                </InlineDraftPane>
              )}
              {isOrgDraftOpen && orgDraftState && (
                <InlineDraftPane>
                  {orgDraftState.status === 'loading' && (
                    <Note>‘{organization.name}’ 기구·조직 초안을 작성하는 중…</Note>
                  )}
                  {orgDraftState.status === 'error' && (
                    <InlineDraftErrorRow>
                      <Note>{orgDraftState.message}</Note>
                      <SecondaryTextBtn
                        type="button"
                        onClick={() => loadOrganizationDraft(organization)}
                      >
                        <FiRefreshCw size={11} aria-hidden="true" />
                        다시 시도
                      </SecondaryTextBtn>
                    </InlineDraftErrorRow>
                  )}
                  {orgDraftState.status === 'ready' &&
                    (orgDraftState.response.belongsElsewhere ? (
                      <Note>
                        AI 판별 결과 ‘{orgDraftState.response.name || organization.name}’은(는) 다른 전용 분류({orgDraftState.response.belongsElsewhere})에 가깝습니다 — 위 버튼에서 정당 또는 기업 등록을 선택해 주세요.
                      </Note>
                    ) : (
                      <>
                        <InlineDraftMeta>
                          <strong>
                            {orgDraftState.response.name || organization.name}
                          </strong>
                          {orgDraftState.response.shortName && (
                            <span>{orgDraftState.response.shortName}</span>
                          )}
                          {orgDraftState.response.localName && (
                            <span>{orgDraftState.response.localName}</span>
                          )}
                          <span>
                            {ORGANIZATION_TYPE_LABEL[orgDraftState.response.type] ??
                              orgDraftState.response.type}
                          </span>
                          {formatOrganizationDraftSpan(orgDraftState.response) && (
                            <span>
                              {formatOrganizationDraftSpan(orgDraftState.response)}
                            </span>
                          )}
                          {(orgDraftState.response.seatHistoricalCountry ||
                            orgDraftState.response.seatCountry) && (
                            <span>
                              소재:{' '}
                              {orgDraftState.response.seatHistoricalCountry?.name ??
                                orgDraftState.response.seatCountry?.name}
                            </span>
                          )}
                          {orgDraftState.response.countryMemberships.length > 0 && (
                            <span>
                              회원국 {orgDraftState.response.countryMemberships.length}개국
                            </span>
                          )}
                          {orgDraftState.response.members.length > 0 && (
                            <span>
                              인물 {orgDraftState.response.members.length}명
                            </span>
                          )}
                        </InlineDraftMeta>
                        {orgDraftState.response.duplicateOf && (
                          <Note>
                            이미 등록된 기구·조직 ‘{orgDraftState.response.duplicateOf.name}’과(와) 같은 항목일 수 있습니다.
                          </Note>
                        )}
                        {orgDraftState.response.description && (
                          <InlineDraftSummary>
                            {orgDraftState.response.description}
                          </InlineDraftSummary>
                        )}
                        <CreateLine>
                          <PrimaryInlineActionBtn
                            type="button"
                            disabled={isSavingOrgThis}
                            onClick={() => {
                              void handleQuickCreateOrganization(
                                organization,
                                orgDraftState.response,
                              )
                            }}
                          >
                            <FiCheck size={12} aria-hidden="true" />
                            {isSavingOrgThis
                              ? '등록·연결 중…'
                              : '이 초안으로 등록·잇기'}
                          </PrimaryInlineActionBtn>
                          <SecondaryTextBtn
                            type="button"
                            onClick={() =>
                              setCreatingOrgTarget({
                                org: organization,
                                modal: 'ORGANIZATION',
                              })
                            }
                          >
                            자세히 편집 후 등록
                          </SecondaryTextBtn>
                        </CreateLine>
                      </>
                    ))}
                </InlineDraftPane>
              )}
              {isCompanyDraftOpen && companyDraftState && (
                <InlineDraftPane>
                  {companyDraftState.status === 'loading' && (
                    <Note>‘{organization.name}’ 기업 초안을 작성하는 중…</Note>
                  )}
                  {companyDraftState.status === 'error' && (
                    <InlineDraftErrorRow>
                      <Note>{companyDraftState.message}</Note>
                      <SecondaryTextBtn
                        type="button"
                        onClick={() => loadCompanyDraft(organization)}
                      >
                        <FiRefreshCw size={11} aria-hidden="true" />
                        다시 시도
                      </SecondaryTextBtn>
                    </InlineDraftErrorRow>
                  )}
                  {companyDraftState.status === 'ready' &&
                    (companyDraftState.response.belongsElsewhere ? (
                      <Note>
                        AI 판별 결과 ‘{companyDraftState.response.name}’은(는) 영리 기업이 아닌 다른 분류({companyDraftState.response.belongsElsewhere})에 가깝습니다 — 위 버튼에서 조직·기구 또는 정당 등록을 선택해 주세요.
                      </Note>
                    ) : (
                      <>
                        <InlineDraftMeta>
                          <strong>
                            {companyDraftState.response.name || organization.name}
                          </strong>
                          {companyDraftState.response.shortName && (
                            <span>{companyDraftState.response.shortName}</span>
                          )}
                          {companyDraftState.response.localName && (
                            <span>{companyDraftState.response.localName}</span>
                          )}
                          <span>
                            {COMPANY_STATUS_LABEL_KO[companyDraftState.response.status] ??
                              companyDraftState.response.status}
                          </span>
                          {formatCompanyDraftSpan(companyDraftState.response) && (
                            <span>
                              {formatCompanyDraftSpan(companyDraftState.response)}
                            </span>
                          )}
                          {companyDraftState.response.affiliation && (
                            <span>
                              소속: {companyDraftState.response.affiliation.name}
                            </span>
                          )}
                          {companyDraftState.response.founder && (
                            <span>
                              창립자: {companyDraftState.response.founder.name}
                            </span>
                          )}
                          {companyDraftState.response.headquartersCity && (
                            <span>
                              본사: {companyDraftState.response.headquartersCity.name}
                            </span>
                          )}
                        </InlineDraftMeta>
                        {companyDraftState.response.duplicateOf && (
                          <Note>
                            이미 등록된 기업 ‘{companyDraftState.response.duplicateOf.name}’과(와) 같은 기업일 수 있습니다.
                          </Note>
                        )}
                        {companyDraftState.response.description && (
                          <InlineDraftSummary>
                            {companyDraftState.response.description}
                          </InlineDraftSummary>
                        )}
                        <CreateLine>
                          <PrimaryInlineActionBtn
                            type="button"
                            disabled={isSavingCompanyThis}
                            onClick={() => {
                              void handleQuickCreateCompany(
                                organization,
                                companyDraftState.response,
                              )
                            }}
                          >
                            <FiCheck size={12} aria-hidden="true" />
                            {isSavingCompanyThis
                              ? '등록·연결 중…'
                              : '이 초안으로 등록·잇기'}
                          </PrimaryInlineActionBtn>
                          <SecondaryTextBtn
                            type="button"
                            onClick={() =>
                              setCreatingOrgTarget({
                                org: organization,
                                modal: 'COMPANY',
                              })
                            }
                          >
                            자세히 편집 후 등록
                          </SecondaryTextBtn>
                        </CreateLine>
                      </>
                    ))}
                </InlineDraftPane>
              )}
            </Row>
          )
        })}

        {relatedEvents.map((rel) => {
          const matches = rel.possibleMatches ?? []
          const isQueued = queuedNextRelatedTitle === rel.title
          return (
            <Row key={`rel:${rel.title}`}>
              <RowHead>
                <Category>{relationLabelKo(rel)}</Category>
                <strong>{rel.title}</strong>
                {rel.description && <Sub>{rel.description}</Sub>}
                {onSkipRelatedEvent && (
                  <SkipBtn
                    type="button"
                    onClick={() => onSkipRelatedEvent(rel)}
                  >
                    빼기
                  </SkipBtn>
                )}
              </RowHead>
              {matches.length > 0 && onLinkRelatedEvent && (
                <Matches>
                  <MatchLead>이미 등록된 사건일 수 있음</MatchLead>
                  {matches.map((match) => (
                    <MatchBtn
                      key={match.id}
                      type="button"
                      title={`‘${match.title}’ 사건을 연관 사건으로 잇습니다`}
                      onClick={() => onLinkRelatedEvent(rel, match)}
                    >
                      <strong>{match.title}</strong>
                      {match.dateLabel && <span>{match.dateLabel}</span>}
                    </MatchBtn>
                  ))}
                </Matches>
              )}
              {onQueueNextRelatedEvent && (
                <CreateLine>
                  <TextBtn
                    type="button"
                    aria-pressed={isQueued}
                    title={
                      isQueued
                        ? '예약 해제'
                        : '지금 사건을 저장한 뒤, 이 사건을 연관 관계가 이어진 채로 바로 등록합니다'
                    }
                    onClick={() =>
                      onQueueNextRelatedEvent(isQueued ? null : rel)
                    }
                  >
                    {isQueued ? (
                      <>
                        <FiCheck size={12} aria-hidden="true" />
                        저장 후 이어서 등록 예약됨 · 해제
                      </>
                    ) : (
                      <>
                        <FiPlus size={12} aria-hidden="true" />
                        저장 후 이 사건 이어서 등록 (예약)
                      </>
                    )}
                  </TextBtn>
                  {isQueued && (
                    <Sub>
                      저장 완료 창에서 &lsquo;이어서 등록&rsquo;을 누르면 제목과 연관 관계가 채워진 새 폼이 열려요.
                    </Sub>
                  )}
                </CreateLine>
              )}
            </Row>
          )
        })}
      </Rows>

      {(() => {
        const preloadedCountryState = creatingFor
          ? countryDrafts[creatingFor.name]
          : undefined
        const preloadedCountryDraft =
          preloadedCountryState?.status === 'ready'
            ? preloadedCountryState.response
            : null
        return (
          <HistoricalCountryCreateHost
            isOpen={creatingFor !== null}
            onClose={() => setCreatingFor(null)}
            initialName={creatingFor?.name}
            initialAiDraft={preloadedCountryDraft}
            autoRunAi={!preloadedCountryDraft}
            aiContextHint={eventTitle.trim() || undefined}
            modernCountries={modernCountries}
            historicalCountries={historicalCountries}
            onCreated={(country) => {
              if (creatingFor) {
                onLinkParticipant(creatingFor, {
                  id: country.id,
                  isHistorical: true,
                  name: country.name,
                })
              }
              setOpenCountryDraftFor(null)
              setCreatingFor(null)
            }}
          />
        )
      })()}

      {!inlineMode && searchingFor && (
        <Suspense fallback={null}>
          <LazyCountryPicker
            isOpen
            onClose={() => setSearchingFor(null)}
            mode="single"
            title={`‘${searchingFor.name}’ — 기존 나라에서 찾아 잇기`}
            placeholder="나라 이름 일부로 찾아보세요 (예: 비잔, 프랑크)"
            modernCountries={modernCountries}
            historicalCountries={historicalCountries}
            initialSearchTerm={countrySearchSeed(searchingFor.name)}
            {...(eventYear != null
              ? { hintYearRange: { startYear: eventYear, endYear: eventYear } }
              : { initialKind: 'historical' as const })}
            onSelect={(pick) => {
              onLinkParticipant(searchingFor, {
                id: pick.id,
                isHistorical: pick.isHistorical,
                name: pick.name,
              })
              setSearchingFor(null)
            }}
          />
        </Suspense>
      )}

      {creatingOrgTarget?.modal === 'ORGANIZATION' && (() => {
        const preloadedOrgState = orgDrafts[creatingOrgTarget.org.name]
        const preloadedOrgDraft =
          preloadedOrgState?.status === 'ready' &&
          !preloadedOrgState.response.belongsElsewhere
            ? preloadedOrgState.response
            : null
        return (
          <Suspense fallback={null}>
            <LazyOrganizationQuickCreateModal
              defaultName={creatingOrgTarget.org.name}
              defaultCountryId={defaultCountryId}
              defaultHistoricalCountryId={defaultHistoricalCountryId}
              initialAiDraft={preloadedOrgDraft}
              autoRunAi={!preloadedOrgDraft}
              aiContextHint={eventTitle.trim() || undefined}
              onClose={() => setCreatingOrgTarget(null)}
              onCreated={(created) => {
                const targetOrg = creatingOrgTarget.org
                setCreatingOrgTarget(null)
                setOpenOrgDraftFor(null)
                onLinkOrganization(targetOrg, {
                  id: created.id,
                  name: created.name,
                  isPoliticalParty: false,
                })
              }}
            />
          </Suspense>
        )
      })()}

      {creatingOrgTarget?.modal === 'COMPANY' && (() => {
        const preloadedDraftState = companyDrafts[creatingOrgTarget.org.name]
        const preloadedDraft =
          preloadedDraftState?.status === 'ready' &&
          !preloadedDraftState.response.belongsElsewhere
            ? preloadedDraftState.response
            : null
        return (
          <Suspense fallback={null}>
            <LazyCompanyRegisterModal
              isOpen
              defaultName={creatingOrgTarget.org.name}
              defaultCountryId={defaultCountryId}
              defaultHistoricalCountryId={defaultHistoricalCountryId}
              autoRunAi={!preloadedDraft}
              aiContextHint={eventTitle.trim() || undefined}
              initialAiDraft={preloadedDraft}
              onClose={() => setCreatingOrgTarget(null)}
              onSaved={(created) => {
                const targetOrg = creatingOrgTarget.org
                setCreatingOrgTarget(null)
                setOpenCompanyDraftFor(null)
                if (!created.organizationId) return
                onLinkOrganization(targetOrg, {
                  id: created.organizationId,
                  name: created.name,
                  isPoliticalParty: false,
                })
              }}
            />
          </Suspense>
        )
      })()}

      {creatingOrgTarget?.modal === 'POLITICAL_PARTY' && (() => {
        const preloadedPartyState = partyDrafts[creatingOrgTarget.org.name]
        const preloadedPartyDraft =
          preloadedPartyState?.status === 'ready' &&
          !preloadedPartyState.response.belongsElsewhere
            ? preloadedPartyState.response
            : null
        return (
          <Suspense fallback={null}>
            <LazyPartyRegisterModal
              defaultName={creatingOrgTarget.org.name}
              defaultCountryId={defaultCountryId}
              defaultHistoricalCountryId={defaultHistoricalCountryId}
              initialAiDraft={preloadedPartyDraft}
              autoRunAi={!preloadedPartyDraft}
              aiContextHint={eventTitle.trim() || undefined}
              onClose={() => setCreatingOrgTarget(null)}
              onSaved={(saved) => {
                const targetOrg = creatingOrgTarget.org
                setCreatingOrgTarget(null)
                setOpenPartyDraftFor(null)
                onLinkOrganization(targetOrg, {
                  id: saved.id,
                  name: saved.name,
                  isPoliticalParty: true,
                })
              }}
            />
          </Suspense>
        )
      })()}
    </Region>
  )
}

const accent = css`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const Region = styled.div<{ $embedded?: boolean }>`
  margin-bottom: ${({ $embedded }) => ($embedded ? '0' : '14px')};
  padding: ${({ $embedded }) => ($embedded ? '0' : '8px 12px')};
  border-radius: ${({ $embedded }) => ($embedded ? '0' : '10px')};
  border: ${({ $embedded, theme }) =>
    $embedded
      ? 'none'
      : `1px solid ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.156)' : 'rgba(128, 128, 128, 0.2)'}`};
  background: ${({ $embedded, theme }) =>
    $embedded
      ? 'transparent'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.05)'
        : 'rgba(128, 128, 128, 0.025)'};
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
`

const Head = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const LeadLabel = styled.strong`
  font-weight: 650;
  ${accent}
`

const HeadHint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const DismissBtn = styled.button`
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Rows = styled.div`
  display: flex;
  flex-direction: column;
`

const Row = styled.div`
  padding: 8px 0;
  display: flex;
  flex-direction: column;
  gap: 6px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const RowHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;

  strong {
    font-size: 13px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Category = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.18)'
      : 'rgba(128, 128, 128, 0.09)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  font-size: 11px;
  font-weight: 650;
`

const Sub = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.5px;
`

const textButton = css`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const SkipBtn = styled.button`
  ${textButton}
  margin-left: auto;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  &:hover {
    text-decoration: none;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.05)'};
  }
`

const TextBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.234)'
        : 'rgba(128, 128, 128, 0.26)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.14)'
      : '#ffffff'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background-color 0.12s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : '#f0f0f0'};
  }

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`

const SecondaryTextBtn = styled.button`
  ${textButton}
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ActionDot = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11px;
`

const Matches = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const MatchLead = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const MatchBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background-color 0.12s ease;

  strong {
    font-weight: 650;
  }

  span {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11px;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.14)'
        : '#f0f0f0'};
  }
`

const CreateLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const InlineDraftPane = styled.div`
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  display: flex;
  flex-direction: column;
  gap: 5px;
`

const InlineDraftErrorRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const InlineDraftMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const InlineDraftSummary = styled.p`
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PrimaryInlineActionBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.button.primary};
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;

  &:disabled {
    opacity: 0.7;
    cursor: wait;
  }
`

const Note = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`
