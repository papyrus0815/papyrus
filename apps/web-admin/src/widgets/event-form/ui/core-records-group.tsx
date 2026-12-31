/**
 * 등록 모달 — **'기록' 묶음**: 고른 세부 분야의 핵심 기록을 등록하는 자리에서 바로 받는다.
 *
 * 무엇을 받을지는 세부 레지스트리의 `core`가 정한다(전투 → 진영·참여국, 조약 체결 → 맺어진 조약,
 * 건국·멸망 → 세워지거나 무너진 나라, 즉위·취임 → 취임한 인물, 기관·기업 설립 → 기관·기업 …). 참여국 자체는
 * 위 '연결' 묶음의 칸을 그대로 쓰고, 여기서는 그 참여국 위에 얹는 기록(진영 소속·성립/소멸 역할)을 단다.
 * 수치·작전 정보처럼 출처와 함께 적어야 하는 것은 등록 뒤 상세에서 — 무엇을 어디서 적는지만 안내한다.
 *
 * 받은 값은 초안(RegisterFacetDrafts)이고, 저장은 사건이 생긴 뒤 commitRegisterFacets가 각 정본 API로 한다.
 */
import { Fragment, lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from 'react'

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FiBriefcase,
  FiClock,
  FiDownload,
  FiFlag,
  FiPlus,
  FiShield,
  FiUser,
  FiUserPlus,
  FiUsers,
  FiX,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  type EventFacetKey,
  type EventTypeKey,
  typeFacets,
} from '@/entities/event/model/event-type-registry'
import {
  type EventCountryParticipant,
  type EventCountryRole,
  formatPointShort,
  membershipPeriodLabel,
  parseCompactPoint,
  participantKey,
} from '@/entities/event/model/country-participant'
import { ORGANIZATION_ROLE_OPTIONS } from '@/features/event-facets/model/organization-roles'
import {
  hasPopulatedSidesDraft,
  type PickedPerson,
  type RegisterFacetDrafts,
  SIDE_SLOTS,
  type SideSlot,
  suggestSideAssignment,
} from '@/features/event-facets/model/register-facets'
import { treatyNameFromEventTitle } from '@/features/event-facets/model/treaty-from-event'
import * as S from '@/pages/events/create/event-create.styles'
import { getElections } from '@/shared/api/election'
import type { SideOutcome } from '@/shared/api/event-sides'
import {
  getContemporaryLeadersForEvent,
  type EventOrganizationRole,
} from '@/shared/api/events'
import {
  getOrganizationCountryMemberships,
  getOrganizationMembers,
  getOrganizations,
  isInternationalOrgType,
  ORGANIZATION_TYPE_LABEL,
  resolveOrganizationMembershipRoleAtYear,
} from '@/shared/api/organizations'
import { getAllPersons, type PersonResponseDto } from '@/shared/api/persons'
import {
  getPersonGroup,
  listPersonGroups,
  type PersonGroup,
} from '@/shared/api/person-groups'
import {
  POLITICAL_POSITION_LABEL,
  politicalPartyApi,
} from '@/shared/api/political-party'
import { treatyApi } from '@/shared/api/treaty'
import { type MilitaryUnit, militaryUnitApi } from '@/shared/api/military-unit'
import { militaryUnitTypeLabelKo } from '@/shared/lib/military-unit-type-label'
import { nestiaApiService } from '@/shared/api/api.service'
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value'
import { signedYearFromIsoLike } from '@/shared/lib/country-period'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { personLifespanLabel } from '@/shared/ui/person-register-modal/relation-search-options'
import {
  KitAddButton,
  KitChipGroup,
  KitChoiceChip,
  KitRemoveButton,
  KitSelectedItem,
  KitSelectedItems,
} from '@/shared/ui/register-form-kit/register-form-kit'
import { PopoverMenu, type PopoverMenuEntry } from '@/shared/ui/popover-menu'
import { PersonPickerModal, type PersonPickerContext } from '@/shared/ui/person-picker'
import {
  comparePersons,
  headlineOffice,
  lifeSpanLabel,
  matchesQuery,
  searchHaystack,
} from '@/shared/ui/person-picker/person-picker.lib'
import { SelectModal, type SelectOption } from '@/shared/ui/select-modal/select-modal'
import { notify } from '@/shared/ui/toast'
import { confirm } from '@/shared/ui/confirm-dialog'
import { OrganizationQuickCreateModal } from '@/widgets/organization/organization-quick-create-modal'
import { PersonGroupCreateModal } from '@/widgets/person/person-group-create-modal/person-group-create-modal'

import {
  ageLabel,
  couldTakePart,
  eventMomentOf,
  lineupPeople,
  officeLabel,
  sideFromNation,
} from '../lib/person-lineup-model'
import { SIDE_SLOT_DOT } from '../lib/side-slot-dot'
import { IdentityMeta, IdentityText, PersonFace } from './participant-identity'
import { PersonLineup, PersonPortrait } from './person-lineup'
import * as SF from './sides-field.styles'

/* 새로 더해진 행·칩이 내려앉는 움직임(움직임 줄이기 설정이면 끔) — basic-info-section과 같은 곡선 */
const LazyCompanyRegisterModal = lazy(() =>
  import('@/widgets/company-form').then((m) => ({
    default: m.CompanyRegisterModal,
  })),
)

const LazyPartyRegisterModal = lazy(() =>
  import('@/widgets/political-party/party-register-modal').then((module) => ({
    default: module.PartyRegisterModal,
  })),
)

/** 등록 뒤 상세에서 정밀하게 적는 기록 */
const DETAIL_ONLY: EventFacetKey[] = ['metrics', 'military', 'cabinets']

type PickerKind = 'persons' | 'power' | 'organizations' | 'treaty' | 'election'

export const PERSON_ROLE_PRESETS = [
  '주도',
  '지휘관',
  '국가원수',
  '협상 대표',
  '집권',
  '취임·즉위',
  '퇴위·실각',
  '반대파',
  '숙청·처형',
  '피살',
  '전사',
  '사망',
  '중재',
] as const

export const SIDE_OUTCOME_OPTIONS: ReadonlyArray<{
  value: SideOutcome
  label: string
  shortBadge: string
}> = [
  { value: 'VICTORY', label: '승리·성공', shortBadge: '승리' },
  { value: 'DEFEAT', label: '패배·실패', shortBadge: '패배' },
  { value: 'DRAW', label: '무승부·타협', shortBadge: '무승부' },
  { value: 'WITHDRAWAL', label: '철수', shortBadge: '철수' },
] as const

/** 진영 칸의 참여자 종류 아이콘 */
const SIDE_MEMBER_ICON = {
  country: FiFlag,
  person: FiUser,
  organization: FiBriefcase,
  militaryUnit: FiShield,
} as const

interface CoreRecordsGroupProps {
  type: EventTypeKey | null
  /** 고른 분야 이름 — 세부와 함께 수치 성격을 정한다 */
  domain: string | null
  drafts: RegisterFacetDrafts
  onDraftsChange: (next: RegisterFacetDrafts) => void
  /** 위 '연결'의 참여국 줄 — 진영 소속·성립/소멸이 이 위에 얹힌다 */
  participants: EventCountryParticipant[]
  participantName: (row: EventCountryParticipant) => string
  /** 참여국 피커 열기 — 진영 칸에서 아직 참여국이 없을 때 바로 추가할 수 있게 한다 */
  onOpenCountryModal?: () => void
  /** 나라를 이 역할로 넣는다 — 성립·소멸 또는 선전포고 칸(국가 선택 모달을 역할을 정한 채로 연다) */
  onAddCountryWithRole: (role: 'FOUNDED' | 'DISSOLVED' | 'INITIATOR' | 'TARGET') => void
  /** 이미 참여국에 들어 있는 나라의 배역을 바로 지정한다 */
  onAssignParticipantRole?: (key: string, role: 'FOUNDED' | 'DISSOLVED' | 'INITIATOR' | 'TARGET') => void
  /** 진영 보드에서 참여국의 가담·이탈 시점 및 사유를 바로 수정한다 */
  onUpdateParticipant?: (key: string, patch: Partial<EventCountryParticipant>) => void
  /** 성립·소멸 및 진영 칸 안에서 인라인 빠른 검색으로 나라를 즉시 추가·역할 배정 */
  onQuickAddCountryWithRole?: (
    target: { countryId?: string; historicalCountryId?: string },
    role: EventCountryRole,
  ) => void
  availableCountries?: Array<{ id: string; name: string }>
  availableHistoricalCountries?: Array<{
    id: string
    name: string
    foundedYear?: number | null
    dissolvedYear?: number | null
  }>
  onRemoveParticipant: (key: string) => void
  eventTitle: string
  /** 사건 시작·종료 날짜(선택) — 참여 인물 피커에서 동시대·참여국 인물을 위로 올리는 데 쓴다 */
  startDate?: string
  endDate?: string
  /** 상위 사건에서 진영·인물·조직 구도를 원클릭으로 이어받는 슬롯 */
  parentRecordsSlot?: {
    parentTitle: string
    summaryLabel: string
    onImport: () => void
  }
  /** 연결된 국제기구·다자협의체·동맹의 회원국을 사건 참여국으로 일괄 추가 */
  onImportCountriesFromOrganization?: (
    incoming: EventCountryParticipant[],
    organizationName: string,
  ) => void
  playClickSound: () => void
  /**
   * 참여 인물 바로 아래 — AI 초안이 찾은 미등록 인물·조직과 인물 근거. 참여 인물 칸이 아직 접혀 있어도
   * 보인다(AI가 찾은 인물이 있는데 칸이 숨어 있으면 놓친다).
   */
  personsAside?: ReactNode
  /**
   * 진영 칸 바로 아래(진영이 없는 세부 유형이면 인물 위) — AI 초안이 찾은 미등록 군부대·사령부 후보.
   */
  militaryUnitsAside?: ReactNode
}

export function CoreRecordsGroup({
  type,
  domain,
  drafts,
  onDraftsChange,
  participants,
  participantName,
  onOpenCountryModal,
  onAddCountryWithRole,
  onAssignParticipantRole,
  onUpdateParticipant,
  onQuickAddCountryWithRole,
  availableCountries,
  availableHistoricalCountries,
  onRemoveParticipant,
  eventTitle,
  startDate,
  endDate,
  parentRecordsSlot,
  onImportCountriesFromOrganization,
  playClickSound,
  personsAside,
  militaryUnitsAside,
}: CoreRecordsGroupProps) {
  const facets = typeFacets(type, domain)
  const [picker, setPicker] = useState<PickerKind | null>(null)
  const [pickerInitialQuery, setPickerInitialQuery] = useState('')
  const [pickerInitialCreateMode, setPickerInitialCreateMode] = useState(false)
  const [creatingOrgOpen, setCreatingOrgOpen] = useState(false)
  const [creatingOrgInitialName, setCreatingOrgInitialName] = useState('')
  const [expandedOptional, setExpandedOptional] = useState<EventFacetKey[]>([])
  const [orgQuickQuery, setOrgQuickQuery] = useState('')
  const [activeOrgResultIndex, setActiveOrgResultIndex] = useState(0)
  const [isOrgQuickDismissed, setIsOrgQuickDismissed] = useState(false)
  const [isOrgSuggestionsExpanded, setIsOrgSuggestionsExpanded] = useState(false)
  const [electionQuickQuery, setElectionQuickQuery] = useState('')
  const [activeElectionResultIndex, setActiveElectionResultIndex] = useState(0)
  const [isElectionQuickDismissed, setIsElectionQuickDismissed] = useState(false)
  const update = (patch: Partial<RegisterFacetDrafts>) => onDraftsChange({ ...drafts, ...patch })
  const personContext = useMemo<PersonPickerContext | undefined>(() => {
    const fromYear = signedYearFromIsoLike(startDate)
    const toYear = signedYearFromIsoLike(endDate || startDate)
    const countryIds = participants
      .map((row) => row.countryId ?? row.historicalCountryId)
      .filter((id): id is string => Boolean(id))
    if (fromYear == null && toYear == null && countryIds.length === 0) return undefined
    return {
      fromYear,
      toYear,
      countryIds,
      label: '이 사건 무렵 · 참여국 인물',
    }
  }, [startDate, endDate, participants])

  const fieldFacets = facets.core.filter((facet) => facet !== 'participants' && !DETAIL_ONLY.includes(facet))
  const hasSides =
    fieldFacets.includes('sides') ||
    expandedOptional.includes('sides') ||
    hasPopulatedSidesDraft(drafts.sides)
  const activeSideSlots = useMemo(
    () =>
      SIDE_SLOTS.slice(
        0,
        Math.min(SIDE_SLOTS.length, Math.max(2, drafts.sides.names.length)),
      ),
    [drafts.sides.names.length],
  )
  const showOrganizations =
    fieldFacets.includes('organizations') ||
    expandedOptional.includes('organizations') ||
    drafts.organizations.length > 0
  const showPersons =
    fieldFacets.includes('persons') ||
    facets.optional.includes('persons') ||
    expandedOptional.includes('persons') ||
    drafts.persons.length > 0
  const canExpandOrganizations = !showOrganizations
  const canExpandPersons =
    facets.optional.includes('persons') && !showPersons

  useEffect(() => {
    const handleExpandForJump = (jumpEvent: Event) => {
      const detail = (jumpEvent as CustomEvent<{ facet?: string }>).detail
      const targetFacet = detail?.facet
      if (
        targetFacet === 'organizations' ||
        targetFacet === 'persons'
      ) {
        setExpandedOptional((prev) =>
          prev.includes(targetFacet) ? prev : [...prev, targetFacet],
        )
      }
    }
    window.addEventListener('papyrus:jump-core-record', handleExpandForJump)
    return () =>
      window.removeEventListener(
        'papyrus:jump-core-record',
        handleExpandForJump,
      )
  }, [])

  const defaultCountryId =
    participants.find((row) => row.countryId)?.countryId ?? undefined
  const defaultHistoricalCountryId =
    participants.find((row) => row.historicalCountryId)?.historicalCountryId ??
    undefined

  const [orgScopeFilter, setOrgScopeFilter] = useState<
    'orgs' | 'parties' | 'companies' | 'all'
  >(() => (type === 'COMPANY' ? 'companies' : 'orgs'))
  const [creatingCompanyOpen, setCreatingCompanyOpen] = useState(false)
  const [creatingPartyOpen, setCreatingPartyOpen] = useState(false)

  useEffect(() => {
    setOrgScopeFilter(type === 'COMPANY' ? 'companies' : 'orgs')
  }, [type])

  const matchesOrgScope = (orgType?: string | null) => {
    if (orgScopeFilter === 'parties') return false
    if (orgScopeFilter === 'companies') return orgType === 'COMPANY'
    if (orgScopeFilter === 'orgs') {
      return (
        orgType !== 'COMPANY' &&
        orgType !== 'POLITICAL_PARTY' &&
        orgType !== 'GOVERNMENT_AGENCY'
      )
    }
    return orgType !== 'POLITICAL_PARTY' && orgType !== 'GOVERNMENT_AGENCY'
  }

  const partyQuickSearchQuery = useQuery({
    queryKey: ['political-parties', 'all-for-quick-search'],
    queryFn: () => politicalPartyApi.getAll(),
    enabled:
      showOrganizations &&
      (orgScopeFilter === 'parties' ||
        (drafts.politicalParties?.length ?? 0) > 0),
    staleTime: 60_000,
  })

  const orgQuickSearchQuery = useQuery({
    queryKey: ['organizations', 'all-for-quick-search'],
    queryFn: () => getOrganizations(nestiaApiService.getConnection()),
    enabled:
      showOrganizations &&
      (orgQuickQuery.trim().length >= 1 ||
        drafts.organizations.length > 0 ||
        personContext?.fromYear != null ||
        type === 'SUMMIT' ||
        domain === 'DIPLOMACY'),
    staleTime: 60_000,
  })

  const orgTypeById = useMemo(() => {
    const map = new Map<string, string>()
    for (const org of orgQuickSearchQuery.data ?? []) {
      if (org.type) map.set(org.id, org.type)
    }
    return map
  }, [orgQuickSearchQuery.data])

  const suggestedOrganizations = useMemo(() => {
    const allOrgs = orgQuickSearchQuery.data ?? []
    if (allOrgs.length === 0) return []
    const isDiplomaticForumEvent =
      orgScopeFilter !== 'companies' &&
      (type === 'SUMMIT' || type === 'TREATY' || domain === 'DIPLOMACY')
    const countryIds = new Set(
      participants
        .map((row) => row.countryId)
        .filter((id): id is string => Boolean(id)),
    )
    const histCountryIds = new Set(
      participants
        .map((row) => row.historicalCountryId)
        .filter((id): id is string => Boolean(id)),
    )
    if (
      countryIds.size === 0 &&
      histCountryIds.size === 0 &&
      !isDiplomaticForumEvent
    ) {
      return []
    }
    const existingIds = new Set(drafts.organizations.map((org) => org.id))
    return allOrgs
      .filter(
        (org) =>
          !existingIds.has(org.id) &&
          matchesOrgScope(org.type) &&
          ((org.countryId && countryIds.has(org.countryId)) ||
            (org.historicalCountryId &&
              histCountryIds.has(org.historicalCountryId)) ||
            (isDiplomaticForumEvent && isInternationalOrgType(org.type))),
      )
      .slice(0, 6)
  }, [
    orgQuickSearchQuery.data,
    participants,
    drafts.organizations,
    type,
    domain,
    orgScopeFilter,
  ])

  const quickOrgMatches = useMemo(() => {
    const needle = orgQuickQuery.trim().toLowerCase()
    if (!needle) return []
    if (orgScopeFilter === 'parties') {
      const existingPartyIds = new Set(
        (drafts.politicalParties ?? []).map((p) => p.id),
      )
      return (partyQuickSearchQuery.data ?? [])
        .filter(
          (p) =>
            !existingPartyIds.has(p.id) &&
            (p.name.toLowerCase().includes(needle) ||
              (p.shortName ?? '').toLowerCase().includes(needle) ||
              (p.localName ?? '').toLowerCase().includes(needle)),
        )
        .slice(0, 6)
        .map((p) => ({
          id: p.id,
          name: p.name,
          shortName: p.shortName ?? null,
          isParty: true as const,
        }))
    }
    const existingIds = new Set(drafts.organizations.map((org) => org.id))
    return (orgQuickSearchQuery.data ?? [])
      .filter(
        (org) =>
          !existingIds.has(org.id) &&
          matchesOrgScope(org.type) &&
          (org.name.toLowerCase().includes(needle) ||
            (org.shortName ?? '').toLowerCase().includes(needle)),
      )
      .slice(0, 6)
      .map((org) => ({
        id: org.id,
        name: org.name,
        shortName: org.shortName,
        isParty: false as const,
      }))
  }, [
    orgQuickQuery,
    orgQuickSearchQuery.data,
    partyQuickSearchQuery.data,
    drafts.organizations,
    drafts.politicalParties,
    orgScopeFilter,
  ])

  const addQuickOrganization = (org: {
    id: string
    name: string
    isParty?: boolean
  }) => {
    if (org.isParty || orgScopeFilter === 'parties') {
      const currentParties = drafts.politicalParties ?? []
      if (currentParties.some((item) => item.id === org.id)) return
      playClickSound()
      update({
        politicalParties: [
          ...currentParties,
          { id: org.id, name: org.name, role: 'PRINCIPAL' as const },
        ],
      })
      setOrgQuickQuery('')
      setActiveOrgResultIndex(0)
      return
    }
    if (drafts.organizations.some((item) => item.id === org.id)) return
    playClickSound()
    update({
      organizations: [
        ...drafts.organizations,
        { id: org.id, name: org.name, role: 'PRINCIPAL' as const },
      ],
    })
    setOrgQuickQuery('')
    setActiveOrgResultIndex(0)
  }

  const electionQuickSearchQuery = useQuery({
    queryKey: ['elections', 'all-for-quick-search'],
    queryFn: () => getElections(),
    enabled:
      fieldFacets.includes('election') &&
      (electionQuickQuery.trim().length >= 1 || personContext?.fromYear != null),
    staleTime: 60_000,
  })

  const suggestedElections = useMemo(() => {
    if (drafts.election) return []
    const allElections = electionQuickSearchQuery.data ?? []
    if (allElections.length === 0) return []
    const targetYear = personContext?.fromYear ?? null
    const countryIds = new Set(
      participants
        .map((row) => row.countryId)
        .filter((id): id is string => Boolean(id)),
    )
    const histCountryIds = new Set(
      participants
        .map((row) => row.historicalCountryId)
        .filter((id): id is string => Boolean(id)),
    )
    return allElections
      .filter((election) => {
        const pollYear = signedYearFromIsoLike(election.pollDate)
        const yearMatches =
          targetYear != null && pollYear != null && Math.abs(pollYear - targetYear) <= 2
        const countryMatches =
          (election.countryId != null && countryIds.has(election.countryId)) ||
          (election.historicalCountryId != null &&
            histCountryIds.has(election.historicalCountryId))
        if (countryIds.size > 0 || histCountryIds.size > 0) {
          return countryMatches && (targetYear == null || yearMatches)
        }
        return yearMatches
      })
      .slice(0, 4)
  }, [
    drafts.election,
    electionQuickSearchQuery.data,
    participants,
    personContext?.fromYear,
  ])

  const quickElectionMatches = useMemo(() => {
    const needle = electionQuickQuery.trim().toLowerCase()
    if (!needle) return []
    return (electionQuickSearchQuery.data ?? [])
      .filter(
        (election) =>
          election.id !== drafts.election?.id &&
          election.name.toLowerCase().includes(needle),
      )
      .slice(0, 6)
  }, [electionQuickQuery, electionQuickSearchQuery.data, drafts.election?.id])

  const selectQuickElection = (election: { id: string; name: string }) => {
    playClickSound()
    update({ election: { id: election.id, name: election.name } })
    setElectionQuickQuery('')
    setActiveElectionResultIndex(0)
  }

  const togglePersonSideSlot = (personId: string, slot: SideSlot) => {
    const current = drafts.sides.personAssignment ?? {}
    const next = { ...current }
    if (next[personId] === slot) {
      delete next[personId]
    } else {
      next[personId] = slot
    }
    update({
      sides: {
        ...drafts.sides,
        personAssignment: next,
      },
    })
  }

  const toggleOrgSideSlot = (orgId: string, slot: SideSlot) => {
    const current = drafts.sides.organizationAssignment ?? {}
    const next = { ...current }
    if (next[orgId] === slot) {
      delete next[orgId]
    } else {
      next[orgId] = slot
    }
    update({
      sides: {
        ...drafts.sides,
        organizationAssignment: next,
      },
    })
  }

  const togglePartySideSlot = (partyId: string, slot: SideSlot) => {
    const current = drafts.sides.politicalPartyAssignment ?? {}
    const next = { ...current }
    if (next[partyId] === slot) {
      delete next[partyId]
    } else {
      next[partyId] = slot
    }
    update({
      sides: {
        ...drafts.sides,
        politicalPartyAssignment: next,
      },
    })
  }

  const importOrganizationCountries = async (
    organizationId: string,
    organizationName: string,
  ) => {
    if (!onImportCountriesFromOrganization) return
    try {
      const memberships = await getOrganizationCountryMemberships(
        nestiaApiService.getConnection(),
        organizationId,
      )
      const targetYear = signedYearFromIsoLike(startDate)
      const resolved = memberships
        .map((m) => ({
          membership: m,
          resolvedRole: resolveOrganizationMembershipRoleAtYear(m, targetYear),
        }))
        .filter(
          (
            entry,
          ): entry is {
            membership: (typeof memberships)[number]
            resolvedRole: NonNullable<
              ReturnType<typeof resolveOrganizationMembershipRoleAtYear>
            >
          } => entry.resolvedRole !== null,
        )
      if (resolved.length === 0) {
        notify.info(
          `‘${organizationName}’에 이 시점 기준 등록된 회원국·파트너국이 없습니다.`,
        )
        return
      }
      const incoming: EventCountryParticipant[] = resolved.map(
        ({ membership: m, resolvedRole }) => {
          const mappedRole =
            resolvedRole === 'OBSERVER' || resolvedRole === 'DIALOGUE_PARTNER'
              ? 'OBSERVER'
              : 'PARTICIPANT'
          return m.historicalCountryId
            ? {
                historicalCountryId: m.historicalCountryId,
                role: mappedRole,
              }
            : {
                countryId: m.countryId,
                role: mappedRole,
              }
        },
      )
      onImportCountriesFromOrganization(incoming, organizationName)
    } catch {
      notify.error('조직 회원국 목록을 불러오지 못했습니다.')
    }
  }

  const [importingContemporaryLeaders, setImportingContemporaryLeaders] =
    useState(false)
  const canImportContemporaryLeaders =
    participants.length > 0 && Boolean(startDate?.trim())

  /**
   * 새로 들어온 인물을 그 나라의 진영에 세운다('정상·수반 불러오기'와 같은 규칙).
   * 이미 있던 인물은 건드리지 않는다 — 카드에서 손으로 바꾸거나 뺀 진영이 되살아나면 안 된다.
   */
  const queryClient = useQueryClient()
  const sidesForNewPersons = (
    persons: ReadonlyArray<PickedPerson>,
    assignment: Record<string, SideSlot>,
  ): Record<string, SideSlot> => {
    if (!hasSides) return assignment
    const known = new Set(drafts.persons.map((person) => person.personId))
    const records = queryClient.getQueryData<PersonResponseDto[]>(['persons', 'all']) ?? []
    const moment = eventMomentOf(startDate, personContext?.fromYear)
    const next = { ...assignment }
    for (const { personId } of persons) {
      if (known.has(personId) || next[personId]) continue
      const record = records.find((person) => person.id === personId)
      const slot = record && sideFromNation(record, moment, drafts.sides.assignment)
      if (slot) next[personId] = slot
    }
    return next
  }
  const changePersons = (persons: PickedPerson[]) => {
    const current = drafts.sides.personAssignment
    const keptIds = new Set(persons.map((item) => item.personId))
    const kept = Object.fromEntries(
      Object.entries(current ?? {}).filter(([personId]) => keptIds.has(personId)),
    )
    const next = sidesForNewPersons(persons, kept)
    update(
      current || Object.keys(next).length > 0
        ? { persons, sides: { ...drafts.sides, personAssignment: next } }
        : { persons },
    )
  }

  const importContemporaryLeaders = async () => {
    if (!startDate?.trim() || participants.length === 0 || importingContemporaryLeaders) {
      return
    }
    setImportingContemporaryLeaders(true)
    try {
      const modernIds = participants
        .map((p) => p.countryId)
        .filter((id): id is string => Boolean(id))
      const histIds = participants
        .map((p) => p.historicalCountryId)
        .filter((id): id is string => Boolean(id))
      const leaders = await getContemporaryLeadersForEvent({
        date: startDate,
        countryIds: modernIds,
        historicalCountryIds: histIds,
      })
      if (leaders.length === 0) {
        notify.info(
          '사건 시점에 참여국의 등록된 국가원수·정부수반·군주 기록이 없습니다.',
        )
        return
      }
      const existingPersonIds = new Set(
        drafts.persons.map((person) => person.personId),
      )
      const nextPersons: PickedPerson[] = [...drafts.persons]
      const nextPersonAssignment: Record<string, SideSlot> = {
        ...(drafts.sides.personAssignment ?? {}),
      }
      let addedCount = 0
      for (const leader of leaders) {
        if (existingPersonIds.has(leader.personId)) continue
        existingPersonIds.add(leader.personId)
        nextPersons.push({
          personId: leader.personId,
          name: leader.personName,
          role: leader.suggestedRole,
          countryId: leader.countryId,
          historicalCountryId: leader.historicalCountryId,
        })
        addedCount += 1
        const countryKey = leader.historicalCountryId
          ? `h:${leader.historicalCountryId}`
          : leader.countryId
            ? `m:${leader.countryId}`
            : null
        const countrySide = countryKey
          ? drafts.sides.assignment[countryKey]
          : undefined
        if (countrySide && !nextPersonAssignment[leader.personId]) {
          nextPersonAssignment[leader.personId] = countrySide
        }
      }
      if (addedCount === 0) {
        notify.info('참여국 당시 수반·정상이 이미 모두 추가되어 있습니다.')
        return
      }
      setExpandedOptional((prev) =>
        prev.includes('persons') ? prev : [...prev, 'persons'],
      )
      update({
        persons: nextPersons,
        sides: {
          ...drafts.sides,
          personAssignment: nextPersonAssignment,
        },
      })
      notify.success(`참여국 당시 정상·수반 ${addedCount}명을 불러왔습니다.`)
    } catch {
      notify.error('참여국 당시 정상·수반 목록을 불러오지 못했습니다.')
    } finally {
      setImportingContemporaryLeaders(false)
    }
  }

  const importOrganizationMembers = async (
    organizationId: string,
    organizationName: string,
    overrideSlot?: SideSlot,
  ) => {
    try {
      const members = await getOrganizationMembers(
        nestiaApiService.getConnection(),
        organizationId,
      )
      if (members.length === 0) {
        notify.info(`‘${organizationName}’에 등록된 소속 인물이 없습니다.`)
        return
      }
      const existingPersonIds = new Set(
        drafts.persons.map((person) => person.personId),
      )
      const nextPersons: PickedPerson[] = [...drafts.persons]
      const assignedSlot =
        overrideSlot ?? drafts.sides.organizationAssignment?.[organizationId]
      const nextPersonAssignment: Record<string, SideSlot> = {
        ...(drafts.sides.personAssignment ?? {}),
      }
      let addedCount = 0
      for (const member of members) {
        const pid = member.person.id
        const displayName = getPersonDisplayName(member.person, true)
        if (!existingPersonIds.has(pid)) {
          existingPersonIds.add(pid)
          nextPersons.push({
            personId: pid,
            name: displayName,
            role: member.roleTitle ?? organizationName,
          })
          addedCount += 1
        }
        if (assignedSlot) {
          nextPersonAssignment[pid] = assignedSlot
        }
      }
      update({
        persons: nextPersons,
        ...(assignedSlot
          ? {
              sides: {
                ...drafts.sides,
                personAssignment: nextPersonAssignment,
              },
            }
          : {}),
      })
      notify.success(
        `‘${organizationName}’ 소속 인물 ${members.length}명을 참여 인물에 반영했습니다 (신규 ${addedCount}명)`,
      )
    } catch (error) {
      notify.error(
        error instanceof Error
          ? error.message
          : '기관·조직 소속 인물을 불러오지 못했습니다',
      )
    }
  }

  return (
    <>
      {parentRecordsSlot && (
        <ParentImportBanner role="region" aria-label="상위 사건 기록 이어받기">
          <ParentImportBannerText>
            상위 사건 <strong>‘{parentRecordsSlot.parentTitle}’</strong>의 구도({parentRecordsSlot.summaryLabel})를 그대로 이어받을 수 있습니다.
          </ParentImportBannerText>
          <ParentImportButton
            type="button"
            aria-label="상위 사건 기록 불러오기"
            onClick={() => {
              playClickSound()
              parentRecordsSlot.onImport()
            }}
          >
            <FiDownload size={13} aria-hidden />
            상위 사건 기록 불러오기 ({parentRecordsSlot.summaryLabel})
          </ParentImportButton>
        </ParentImportBanner>
      )}

      {hasSides && (
        <SidesField
          drafts={drafts}
          update={update}
          participants={participants}
          participantName={participantName}
          availableCountries={availableCountries}
          availableHistoricalCountries={availableHistoricalCountries}
          onQuickAddCountryWithRole={onQuickAddCountryWithRole}
          onUpdateParticipant={onUpdateParticipant}
          onOpenCountryModal={onOpenCountryModal}
          onImportOrgMembers={importOrganizationMembers}
          personContext={personContext}
          playClickSound={playClickSound}
        />
      )}
      {hasSides && militaryUnitsAside}

      {fieldFacets.includes('warDeclaration') && (
        <StatehoodField
          mode="warDeclaration"
          participants={participants}
          participantName={participantName}
          onAdd={onAddCountryWithRole}
          onAssignRole={onAssignParticipantRole}
          onQuickAddCountryWithRole={onQuickAddCountryWithRole}
          availableCountries={availableCountries}
          availableHistoricalCountries={availableHistoricalCountries}
          onRemove={onRemoveParticipant}
          playClickSound={playClickSound}
        />
      )}

      {fieldFacets.includes('statehood') && (
        <StatehoodField
          mode="statehood"
          participants={participants}
          participantName={participantName}
          onAdd={onAddCountryWithRole}
          onAssignRole={onAssignParticipantRole}
          onQuickAddCountryWithRole={onQuickAddCountryWithRole}
          availableCountries={availableCountries}
          availableHistoricalCountries={availableHistoricalCountries}
          onRemove={onRemoveParticipant}
          playClickSound={playClickSound}
        />
      )}

      {fieldFacets.includes('treaty') && (
        <TreatyField
          drafts={drafts}
          update={update}
          eventTitle={eventTitle}
          participantCount={participants.length}
          playClickSound={playClickSound}
          onPick={() => setPicker('treaty')}
        />
      )}

      {fieldFacets.includes('power') && (
        <PersonListField
          coreRecordKey="power"
          label="취임·즉위한 인물"
          people={drafts.power}
          onChange={(power) => update({ power })}
          onAdd={() => {
            setPickerInitialQuery('')
            setPickerInitialCreateMode(false)
            setPicker('power')
          }}
          onQuickCreate={(initialName) => {
            setPickerInitialQuery(initialName)
            setPickerInitialCreateMode(true)
            setPicker('power')
          }}
          addLabel="인물 고르기"
          personContext={personContext}
          eventStartDate={startDate}
          playClickSound={playClickSound}
        />
      )}

      {fieldFacets.includes('election') && (
        <S.FormRow data-core-record="election">
          <S.FormLabel as="span">
            선거<RecordOptionalTag>(선택)</RecordOptionalTag>
          </S.FormLabel>
          <S.FormField>
            {drafts.election && (
              <RowList>
                <OrgRow>
                  <PersonRowHeader>
                    <RowName>🗳️ {drafts.election.name}</RowName>
                    <PersonRowActions>
                      <KitAddButton
                        type="button"
                        onClick={() => setPicker('election')}
                      >
                        바꾸기
                      </KitAddButton>
                      <KitRemoveButton
                        type="button"
                        aria-label="선거 빼기"
                        onClick={() => update({ election: null })}
                      >
                        <FiX size={14} />
                      </KitRemoveButton>
                    </PersonRowActions>
                  </PersonRowHeader>
                </OrgRow>
              </RowList>
            )}
            <OrgActionRow>
              <QuickSearchAnchor
                onBlur={(blurEvent) => {
                  if (
                    !blurEvent.currentTarget.contains(
                      blurEvent.relatedTarget as Node | null,
                    )
                  ) {
                    setIsElectionQuickDismissed(true)
                  }
                }}
              >
                <QuickSearchInput
                  type="search"
                  aria-label="선거 빠른 검색"
                  placeholder="선거 이름 검색 후 Enter로 즉시 연결"
                  value={electionQuickQuery}
                  onFocus={() => setIsElectionQuickDismissed(false)}
                  onChange={(changeEvent) => {
                    setElectionQuickQuery(changeEvent.target.value)
                    setActiveElectionResultIndex(0)
                    setIsElectionQuickDismissed(false)
                  }}
                  onKeyDown={(keyEvent) => {
                    if (keyEvent.key === 'ArrowDown') {
                      if (quickElectionMatches.length > 0) {
                        keyEvent.preventDefault()
                        setIsElectionQuickDismissed(false)
                        setActiveElectionResultIndex(
                          (prev) => (prev + 1) % quickElectionMatches.length,
                        )
                      }
                    } else if (keyEvent.key === 'ArrowUp') {
                      if (quickElectionMatches.length > 0) {
                        keyEvent.preventDefault()
                        setIsElectionQuickDismissed(false)
                        setActiveElectionResultIndex(
                          (prev) =>
                            (prev - 1 + quickElectionMatches.length) %
                            quickElectionMatches.length,
                        )
                      }
                    } else if (keyEvent.key === 'Enter') {
                      if (quickElectionMatches.length > 0) {
                        keyEvent.preventDefault()
                        const target =
                          quickElectionMatches[
                            Math.min(
                              activeElectionResultIndex,
                              quickElectionMatches.length - 1,
                            )
                          ] ?? quickElectionMatches[0]
                        selectQuickElection(target)
                      }
                    } else if (
                      keyEvent.key === 'Escape' &&
                      electionQuickQuery
                    ) {
                      keyEvent.preventDefault()
                      setElectionQuickQuery('')
                      setActiveElectionResultIndex(0)
                    }
                  }}
                />
                {electionQuickQuery.trim() && !isElectionQuickDismissed && (
                  <QuickResultBox
                    role="region"
                    aria-label="선거 빠른 검색 결과"
                  >
                    {quickElectionMatches.length > 0 ? (
                      quickElectionMatches.map((electionMatch, electionIdx) => (
                        <QuickResultButton
                          key={electionMatch.id}
                          type="button"
                          $active={electionIdx === activeElectionResultIndex}
                          onMouseEnter={() =>
                            setActiveElectionResultIndex(electionIdx)
                          }
                          onClick={() => selectQuickElection(electionMatch)}
                        >
                          <QuickResultName>
                            + 🗳️ {electionMatch.name}
                          </QuickResultName>
                          {electionMatch.pollDate && (
                            <QuickResultMeta>
                              {electionMatch.pollDate.slice(0, 10)}
                            </QuickResultMeta>
                          )}
                        </QuickResultButton>
                      ))
                    ) : (
                      <QuickResultEmpty>
                        {electionQuickSearchQuery.isFetching
                          ? '선거 검색 중…'
                          : `‘${electionQuickQuery.trim()}’에 맞는 선거가 없습니다.`}
                      </QuickResultEmpty>
                    )}
                  </QuickResultBox>
                )}
              </QuickSearchAnchor>
              {!drafts.election && (
                <GhostAddButton
                  type="button"
                  onClick={() => setPicker('election')}
                >
                  <FiPlus size={15} />
                  선거 고르기
                </GhostAddButton>
              )}
            </OrgActionRow>
            {suggestedElections.length > 0 && (
              <PersonSuggestionBar role="group" aria-label="동시대 추천 선거">
                <OrgRoleLabel>추천 선거</OrgRoleLabel>
                {suggestedElections.map((candidate) => (
                  <PersonRolePresetChip
                    key={candidate.id}
                    type="button"
                    onClick={() => selectQuickElection(candidate)}
                  >
                    + 🗳️ {candidate.name}
                  </PersonRolePresetChip>
                ))}
              </PersonSuggestionBar>
            )}
          </S.FormField>
        </S.FormRow>
      )}

      {showOrganizations && (
        <S.FormRow data-core-record="organizations">
          <S.FormLabel as="span">
            {orgScopeFilter === 'companies' ? '관련 기업' : '기구·조직'}
            <RecordOptionalTag>(선택)</RecordOptionalTag>
          </S.FormLabel>
          <S.FormField>
            <PersonSuggestionBar
              role="group"
              aria-label="연결 대상 분류 선택"
              style={{ marginBottom: 6 }}
            >
              <OrgRoleChipBtn
                type="button"
                $active={orgScopeFilter === 'orgs'}
                aria-pressed={orgScopeFilter === 'orgs'}
                onClick={() => setOrgScopeFilter('orgs')}
              >
                기구·협의체·조직
              </OrgRoleChipBtn>
              <OrgRoleChipBtn
                type="button"
                $active={orgScopeFilter === 'parties'}
                aria-pressed={orgScopeFilter === 'parties'}
                onClick={() => setOrgScopeFilter('parties')}
              >
                정당
              </OrgRoleChipBtn>
              <OrgRoleChipBtn
                type="button"
                $active={orgScopeFilter === 'companies'}
                aria-pressed={orgScopeFilter === 'companies'}
                onClick={() => setOrgScopeFilter('companies')}
              >
                기업
              </OrgRoleChipBtn>
              <OrgRoleChipBtn
                type="button"
                $active={orgScopeFilter === 'all'}
                aria-pressed={orgScopeFilter === 'all'}
                onClick={() => setOrgScopeFilter('all')}
              >
                전체
              </OrgRoleChipBtn>
            </PersonSuggestionBar>
            {(drafts.politicalParties?.length ?? 0) > 0 && (
              <RowList>
                {(drafts.politicalParties ?? []).map((party) => (
                  <OrgRow key={`party-${party.id}`} $role={party.role}>
                    <PersonRowHeader>
                      <RowName>
                        <FiFlag
                          size={13}
                          aria-hidden
                          style={{ marginRight: 5, verticalAlign: -1 }}
                        />
                        {party.name}
                      </RowName>
                      <PersonRowActions>
                        {hasSides && (
                          <InlineSideGroup
                            role="group"
                            aria-label={`${party.name} 진영 선택`}
                          >
                            {activeSideSlots.map((slot, slotIdx) => {
                              const isAssigned =
                                drafts.sides.politicalPartyAssignment?.[
                                  party.id
                                ] === slot
                              return (
                                <InlineSideBtn
                                  key={slot}
                                  type="button"
                                  $active={isAssigned}
                                  aria-pressed={isAssigned}
                                  aria-label={`${party.name} ${slotIdx + 1}편 토글`}
                                  onClick={() => {
                                    playClickSound()
                                    togglePartySideSlot(party.id, slot)
                                  }}
                                >
                                  {slotIdx + 1}편
                                </InlineSideBtn>
                              )
                            })}
                          </InlineSideGroup>
                        )}
                        <KitRemoveButton
                          type="button"
                          aria-label={`${party.name} 빼기`}
                          onClick={() => {
                            const nextPartyAssign = {
                              ...(drafts.sides.politicalPartyAssignment ?? {}),
                            }
                            delete nextPartyAssign[party.id]
                            update({
                              politicalParties: (
                                drafts.politicalParties ?? []
                              ).filter((item) => item.id !== party.id),
                              sides: {
                                ...drafts.sides,
                                politicalPartyAssignment: nextPartyAssign,
                              },
                            })
                          }}
                        >
                          <FiX size={14} />
                        </KitRemoveButton>
                      </PersonRowActions>
                    </PersonRowHeader>
                    <OrgRoleBar>
                      <RowSelect
                        aria-label={`${party.name} 역할`}
                        value={party.role}
                        onChange={(change) =>
                          update({
                            politicalParties: (
                              drafts.politicalParties ?? []
                            ).map((item) =>
                              item.id === party.id
                                ? {
                                    ...item,
                                    role: change.target
                                      .value as EventOrganizationRole,
                                  }
                                : item,
                            ),
                          })
                        }
                      >
                        {ORGANIZATION_ROLE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </RowSelect>
                    </OrgRoleBar>
                    <RowRoleWrap>
                      <RowRoleTextarea
                        aria-label={`${party.name} 역할 설명`}
                        placeholder="이 사건에서 정당이 수행한 역할·입장 메모 (선택)"
                        rows={1}
                        value={party.roleDescription ?? ''}
                        onChange={(change) =>
                          update({
                            politicalParties: (
                              drafts.politicalParties ?? []
                            ).map((item) =>
                              item.id === party.id
                                ? {
                                    ...item,
                                    roleDescription: change.target.value,
                                  }
                                : item,
                            ),
                          })
                        }
                      />
                    </RowRoleWrap>
                  </OrgRow>
                ))}
              </RowList>
            )}
            {drafts.organizations.length > 0 && (
              <RowList>
                {drafts.organizations.map((organization) => {
                  const isCompanyRow =
                    orgTypeById.get(organization.id) === 'COMPANY'
                  const coreOrgRoles: ReadonlyArray<{
                    value: EventOrganizationRole
                    label: string
                    description: string
                  }> = [
                    {
                      value: 'PRINCIPAL',
                      label: '주체',
                      description: '사건을 일으키거나 이끈 조직',
                    },
                    {
                      value: 'PARTICIPANT',
                      label: '참여',
                      description: '사건에 함께한 조직',
                    },
                    {
                      value: 'FOUNDED',
                      label: '설립',
                      description: '이 사건으로 세워진 조직',
                    },
                    {
                      value: 'DISSOLVED',
                      label: '해산·폐업',
                      description: '이 사건으로 없어진 조직',
                    },
                    {
                      value: 'VICTIM',
                      label: '피해',
                      description: '사건으로 손해를 본 조직',
                    },
                  ]
                  const isCoreOrgRole = coreOrgRoles.some(
                    (roleOption) => roleOption.value === organization.role,
                  )
                  const activeOrgOption = ORGANIZATION_ROLE_OPTIONS.find(
                    (option) => option.value === organization.role,
                  )
                  return (
                    <OrgRow key={organization.id} $role={organization.role}>
                      <PersonRowHeader>
                        <RowName>{organization.name}</RowName>
                        <PersonRowActions>
                          {hasSides && (
                            <InlineSideGroup
                              role="group"
                              aria-label={`${organization.name} 진영 선택`}
                            >
                              {activeSideSlots.map((slot, slotIdx) => {
                                const isAssigned =
                                  drafts.sides.organizationAssignment?.[
                                    organization.id
                                  ] === slot
                                return (
                                  <InlineSideBtn
                                    key={slot}
                                    type="button"
                                    $active={isAssigned}
                                    aria-pressed={isAssigned}
                                    aria-label={`${organization.name} ${slotIdx + 1}편 토글`}
                                    onClick={() => {
                                      playClickSound()
                                      toggleOrgSideSlot(organization.id, slot)
                                    }}
                                  >
                                    {slotIdx + 1}편
                                  </InlineSideBtn>
                                )
                              })}
                            </InlineSideGroup>
                          )}
                          {onImportCountriesFromOrganization && !isCompanyRow && (
                            <SideNewGroupBtn
                              type="button"
                              title={`${organization.name} 회원국·파트너국을 사건 참여국으로 일괄 불러오기`}
                              aria-label={`${organization.name} 회원국 불러오기`}
                              onClick={() => {
                                playClickSound()
                                void importOrganizationCountries(
                                  organization.id,
                                  organization.name,
                                )
                              }}
                            >
                              회원국 불러오기
                            </SideNewGroupBtn>
                          )}
                          <SideNewGroupBtn
                            type="button"
                            title={`${organization.name} 소속 인물(위원·역할)을 참여 인물로 불러오기`}
                            aria-label={`${organization.name} 소속 인물 불러오기`}
                            onClick={() => {
                              playClickSound()
                              void importOrganizationMembers(
                                organization.id,
                                organization.name,
                              )
                            }}
                          >
                            👥 인물 불러오기
                          </SideNewGroupBtn>
                          <KitRemoveButton
                            type="button"
                            aria-label={`${organization.name} 빼기`}
                            onClick={() => {
                              const nextOrgs = drafts.organizations.filter(
                                (item) => item.id !== organization.id,
                              )
                              const currentOrgAssign =
                                drafts.sides.organizationAssignment
                              if (
                                currentOrgAssign &&
                                organization.id in currentOrgAssign
                              ) {
                                const nextOrgAssign = { ...currentOrgAssign }
                                delete nextOrgAssign[organization.id]
                                update({
                                  organizations: nextOrgs,
                                  sides: {
                                    ...drafts.sides,
                                    organizationAssignment: nextOrgAssign,
                                  },
                                })
                              } else {
                                update({ organizations: nextOrgs })
                              }
                            }}
                          >
                            <FiX size={14} />
                          </KitRemoveButton>
                        </PersonRowActions>
                      </PersonRowHeader>
                      <OrgRoleBar>
                        <OrgRoleLabel>역할</OrgRoleLabel>
                        <OrgRoleChipGroup
                          role="group"
                          aria-label={`${organization.name} 빠른 역할 선택`}
                        >
                          {coreOrgRoles.map((roleOption) => {
                            const isRoleActive =
                              organization.role === roleOption.value
                            return (
                              <OrgRoleChipBtn
                                key={roleOption.value}
                                type="button"
                                aria-pressed={isRoleActive}
                                aria-label={`${organization.name} 역할 ${roleOption.label} 선택`}
                                title={`${roleOption.label} — ${roleOption.description}`}
                                $active={isRoleActive}
                                onClick={() => {
                                  playClickSound()
                                  update({
                                    organizations: drafts.organizations.map(
                                      (item) =>
                                        item.id === organization.id
                                          ? { ...item, role: roleOption.value }
                                          : item,
                                    ),
                                  })
                                }}
                              >
                                {roleOption.label}
                              </OrgRoleChipBtn>
                            )
                          })}
                        </OrgRoleChipGroup>
                        <RowSelect
                          aria-label={`${organization.name}의 역할`}
                          value={organization.role}
                          $highlighted={!isCoreOrgRole}
                          onChange={(change) =>
                            update({
                              organizations: drafts.organizations.map((item) =>
                                item.id === organization.id
                                  ? {
                                      ...item,
                                      role: change.target
                                        .value as EventOrganizationRole,
                                    }
                                  : item,
                              ),
                            })
                          }
                        >
                          {ORGANIZATION_ROLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </RowSelect>
                        {activeOrgOption?.description && (
                          <OrgRoleHintText>
                            {activeOrgOption.description}
                          </OrgRoleHintText>
                        )}
                      </OrgRoleBar>
                      <RowRoleWrap>
                        <RowRoleTextarea
                          aria-label={`${organization.name} 역할 설명`}
                          placeholder="이 사건에서 조직·기관이 한 구체적 역할·활동 메모 (선택 · 줄바꿈 가능)"
                          rows={Math.min(
                            4,
                            Math.max(
                              1,
                              (organization.roleDescription ?? '').split('\n')
                                .length,
                              (organization.roleDescription ?? '').length > 52
                                ? 2
                                : 1,
                            ),
                          )}
                          value={organization.roleDescription ?? ''}
                          onChange={(change) =>
                            update({
                              organizations: drafts.organizations.map((item) =>
                                item.id === organization.id
                                  ? {
                                      ...item,
                                      roleDescription: change.target.value,
                                    }
                                  : item,
                              ),
                            })
                          }
                        />
                        {Boolean(
                          (organization.roleDescription ?? '').trim(),
                        ) && (
                          <PersonRolePresetBar>
                            <PersonRoleClearBtn
                              type="button"
                              aria-label={`${organization.name} 역할 설명 비우기`}
                              onClick={() => {
                                playClickSound()
                                update({
                                  organizations: drafts.organizations.map(
                                    (item) =>
                                      item.id === organization.id
                                        ? { ...item, roleDescription: '' }
                                        : item,
                                  ),
                                })
                              }}
                            >
                              비우기
                            </PersonRoleClearBtn>
                          </PersonRolePresetBar>
                        )}
                      </RowRoleWrap>
                    </OrgRow>
                  )
                })}
              </RowList>
            )}
            <OrgActionRow>
              <QuickSearchAnchor
                onBlur={(blurEvent) => {
                  if (
                    !blurEvent.currentTarget.contains(
                      blurEvent.relatedTarget as Node | null,
                    )
                  ) {
                    setIsOrgQuickDismissed(true)
                  }
                }}
              >
                <QuickSearchInput
                  type="search"
                  aria-label="기업·조직 빠른 검색"
                  placeholder={
                    orgScopeFilter === 'companies'
                      ? '기업명 검색 후 Enter로 즉시 추가 (예: 삼성전자, 동인도회사)'
                      : orgScopeFilter === 'parties'
                        ? '정당명·약칭 검색 후 Enter로 즉시 추가 (예: SPD, KPD, 자민당)'
                        : '기구·협의체·조직 검색 후 Enter로 즉시 추가 (예: 아세안, 쿼드, 유엔)'
                  }
                  value={orgQuickQuery}
                  onFocus={() => setIsOrgQuickDismissed(false)}
                  onChange={(changeEvent) => {
                    setOrgQuickQuery(changeEvent.target.value)
                    setActiveOrgResultIndex(0)
                    setIsOrgQuickDismissed(false)
                  }}
                  onKeyDown={(keyEvent) => {
                    if (keyEvent.key === 'ArrowDown') {
                      if (quickOrgMatches.length > 0) {
                        keyEvent.preventDefault()
                        setIsOrgQuickDismissed(false)
                        setActiveOrgResultIndex(
                          (prev) => (prev + 1) % quickOrgMatches.length,
                        )
                      }
                    } else if (keyEvent.key === 'ArrowUp') {
                      if (quickOrgMatches.length > 0) {
                        keyEvent.preventDefault()
                        setIsOrgQuickDismissed(false)
                        setActiveOrgResultIndex(
                          (prev) =>
                            (prev - 1 + quickOrgMatches.length) %
                            quickOrgMatches.length,
                        )
                      }
                    } else if (keyEvent.key === 'Enter') {
                      if (quickOrgMatches.length > 0) {
                        keyEvent.preventDefault()
                        const target =
                          quickOrgMatches[
                            Math.min(
                              activeOrgResultIndex,
                              quickOrgMatches.length - 1,
                            )
                          ] ?? quickOrgMatches[0]
                        addQuickOrganization(target)
                      }
                    } else if (keyEvent.key === 'Escape' && orgQuickQuery) {
                      keyEvent.preventDefault()
                      setOrgQuickQuery('')
                      setActiveOrgResultIndex(0)
                    }
                  }}
                />
                {orgQuickQuery.trim() && !isOrgQuickDismissed && (
                  <QuickResultBox
                    role="region"
                    aria-label="기업·조직 빠른 검색 결과"
                  >
                    {quickOrgMatches.length > 0 ? (
                      quickOrgMatches.map((orgMatch, orgIdx) => (
                        <QuickResultButton
                          key={orgMatch.id}
                          type="button"
                          $active={orgIdx === activeOrgResultIndex}
                          onMouseEnter={() => setActiveOrgResultIndex(orgIdx)}
                          onClick={() => addQuickOrganization(orgMatch)}
                        >
                          <QuickResultName>+ 🏢 {orgMatch.name}</QuickResultName>
                          {orgMatch.shortName && (
                            <QuickResultMeta>{orgMatch.shortName}</QuickResultMeta>
                          )}
                        </QuickResultButton>
                      ))
                    ) : (
                      <QuickResultEmpty>
                        {orgQuickSearchQuery.isFetching
                          ? '조직 검색 중…'
                          : `‘${orgQuickQuery.trim()}’에 맞는 기관·조직이 없습니다.`}
                      </QuickResultEmpty>
                    )}
                    <QuickResultCreateButton
                      type="button"
                      onClick={() => {
                        playClickSound()
                        if (orgScopeFilter === 'companies') {
                          setCreatingOrgInitialName(orgQuickQuery.trim())
                          setCreatingCompanyOpen(true)
                        } else if (orgScopeFilter === 'parties') {
                          setCreatingOrgInitialName(orgQuickQuery.trim())
                          setCreatingPartyOpen(true)
                        } else {
                          setCreatingOrgInitialName(orgQuickQuery.trim())
                          setCreatingOrgOpen(true)
                        }
                        setOrgQuickQuery('')
                      }}
                    >
                      {orgScopeFilter === 'companies'
                        ? `+ ‘${orgQuickQuery.trim()}’ 새 기업으로 등록`
                        : orgScopeFilter === 'parties'
                          ? `+ ‘${orgQuickQuery.trim()}’ 새 정당으로 등록`
                          : `+ ‘${orgQuickQuery.trim()}’ 새 기구·조직으로 빠른 등록`}
                    </QuickResultCreateButton>
                  </QuickResultBox>
                )}
              </QuickSearchAnchor>
              <GhostAddButton type="button" onClick={() => setPicker('organizations')}>
                <FiPlus size={15} />
                {orgScopeFilter === 'parties'
                  ? (drafts.politicalParties?.length ?? 0) > 0
                    ? '정당 더 추가'
                    : '정당 고르기'
                  : drafts.organizations.length > 0
                    ? orgScopeFilter === 'companies'
                      ? '기업 더 추가'
                      : '기구·조직 더 추가'
                    : orgScopeFilter === 'companies'
                      ? '기업 고르기'
                      : '기구·조직 고르기'}
              </GhostAddButton>
              <GhostAddButton
                type="button"
                aria-label={
                  orgScopeFilter === 'companies'
                    ? '새 기업 등록'
                    : orgScopeFilter === 'parties'
                      ? '새 정당 등록'
                      : '새 기관·조직 등록'
                }
                onClick={() => {
                  playClickSound()
                  if (orgScopeFilter === 'companies') {
                    setCreatingOrgInitialName('')
                    setCreatingCompanyOpen(true)
                  } else if (orgScopeFilter === 'parties') {
                    setCreatingOrgInitialName('')
                    setCreatingPartyOpen(true)
                  } else {
                    setCreatingOrgInitialName('')
                    setCreatingOrgOpen(true)
                  }
                }}
              >
                <FiPlus size={15} />
                {orgScopeFilter === 'companies'
                  ? '새 기업 등록'
                  : orgScopeFilter === 'parties'
                    ? '새 정당 등록'
                    : '새 기구·조직 등록'}
              </GhostAddButton>
            </OrgActionRow>
            {suggestedOrganizations.length > 0 && (
              <PersonSuggestionBar role="group" aria-label="참여국 추천 조직">
                <OrgRoleLabel>추천 조직</OrgRoleLabel>
                {(isOrgSuggestionsExpanded
                  ? suggestedOrganizations
                  : suggestedOrganizations.slice(0, 3)
                ).map((candidate) => (
                  <PersonRolePresetChip
                    key={candidate.id}
                    type="button"
                    onClick={() => addQuickOrganization(candidate)}
                  >
                    + 🏢 {candidate.name}
                  </PersonRolePresetChip>
                ))}
                {suggestedOrganizations.length > 3 && (
                  <SuggestionMoreChip
                    type="button"
                    aria-label={
                      isOrgSuggestionsExpanded
                        ? '추천 조직 접기'
                        : `추천 조직 ${suggestedOrganizations.length - 3}건 더 보기`
                    }
                    onClick={() => {
                      playClickSound()
                      setIsOrgSuggestionsExpanded((previous) => !previous)
                    }}
                  >
                    {isOrgSuggestionsExpanded
                      ? '접기'
                      : `+${suggestedOrganizations.length - 3} 더 보기`}
                  </SuggestionMoreChip>
                )}
              </PersonSuggestionBar>
            )}
          </S.FormField>
        </S.FormRow>
      )}

      {showPersons && (
        <PersonListField
          coreRecordKey="persons"
          label="참여 인물"
          people={drafts.persons}
          onChange={changePersons}
          onAdd={() => {
            setPickerInitialQuery('')
            setPickerInitialCreateMode(false)
            setPicker('persons')
          }}
          onQuickCreate={(initialName) => {
            setPickerInitialQuery(initialName)
            setPickerInitialCreateMode(true)
            setPicker('persons')
          }}
          addLabel={drafts.persons.length > 0 ? '인물 더 추가' : '인물 고르기'}
          withRole
          personContext={personContext}
          eventStartDate={startDate}
          playClickSound={playClickSound}
          onImportContemporaryLeaders={
            canImportContemporaryLeaders
              ? () => {
                  playClickSound()
                  void importContemporaryLeaders()
                }
              : undefined
          }
          importingContemporaryLeaders={importingContemporaryLeaders}
          sideAssignment={
            hasSides
              ? {
                  activeSlots: activeSideSlots,
                  assignedByPersonId: drafts.sides.personAssignment ?? {},
                  onToggleSlot: togglePersonSideSlot,
                }
              : undefined
          }
        />
      )}

      {!hasSides && militaryUnitsAside}
      {personsAside}

      {(canExpandOrganizations || canExpandPersons) && (
        <OptionalRecordsStrip aria-label="추가 기록 열기">
          {canExpandOrganizations && (
            <OptionalSoftPillBtn
              type="button"
              onClick={() => {
                playClickSound()
                setExpandedOptional((prev) => [...prev, 'organizations'])
              }}
            >
              <FiPlus size={14} />
              기관·조직·기업 추가
            </OptionalSoftPillBtn>
          )}
          {canExpandPersons && (
            <>
              <OptionalSoftPillBtn
                type="button"
                onClick={() => {
                  playClickSound()
                  setExpandedOptional((prev) => [...prev, 'persons'])
                }}
              >
                <FiPlus size={14} />
                참여 인물 추가
              </OptionalSoftPillBtn>
              {canImportContemporaryLeaders && (
                <OptionalSoftPillBtn
                  type="button"
                  disabled={importingContemporaryLeaders}
                  onClick={() => {
                    playClickSound()
                    void importContemporaryLeaders()
                  }}
                >
                  <FiUsers size={13.5} aria-hidden />
                  {importingContemporaryLeaders
                    ? '정상·수반 불러오는 중…'
                    : '참여국 당시 정상·수반 불러오기'}
                </OptionalSoftPillBtn>
              )}
            </>
          )}
        </OptionalRecordsStrip>
      )}

      {creatingOrgOpen && (
        <OrganizationQuickCreateModal
          defaultName={creatingOrgInitialName || undefined}
          defaultCountryId={defaultCountryId}
          defaultHistoricalCountryId={defaultHistoricalCountryId}
          defaultType={
            type === 'SUMMIT' || domain === 'DIPLOMACY'
              ? 'MULTILATERAL_FORUM'
              : 'NGO'
          }
          candidateCountries={participants.map((p) => ({
            countryId: p.countryId ?? undefined,
            historicalCountryId: p.historicalCountryId ?? undefined,
            name: participantName(p),
          }))}
          candidatePersons={drafts.persons.map((person) => ({
            id: person.personId,
            name: person.name,
            role: person.role,
          }))}
          onClose={() => {
            setCreatingOrgOpen(false)
            setCreatingOrgInitialName('')
          }}
          onCreated={(created, initialMembers) => {
            setCreatingOrgOpen(false)
            setCreatingOrgInitialName('')
            const nextOrgs = drafts.organizations.some(
              (item) => item.id === created.id,
            )
              ? drafts.organizations
              : [
                  ...drafts.organizations,
                  { id: created.id, name: created.name, role: 'PRINCIPAL' as const },
                ]
            const existingPersonIds = new Set(
              drafts.persons.map((person) => person.personId),
            )
            const nextPersons = [...drafts.persons]
            for (const member of initialMembers ?? []) {
              if (!existingPersonIds.has(member.id)) {
                existingPersonIds.add(member.id)
                nextPersons.push({
                  personId: member.id,
                  name: member.name,
                  role: member.roleTitle,
                })
              }
            }
            update({
              organizations: nextOrgs,
              ...(nextPersons.length !== drafts.persons.length
                ? { persons: nextPersons }
                : {}),
            })
          }}
        />
      )}

      {creatingCompanyOpen && (
        <Suspense fallback={null}>
          <LazyCompanyRegisterModal
            isOpen={creatingCompanyOpen}
            defaultName={creatingOrgInitialName || undefined}
            autoRunAi={Boolean(creatingOrgInitialName.trim())}
            onClose={() => {
              setCreatingCompanyOpen(false)
              setCreatingOrgInitialName('')
            }}
            defaultCountryId={defaultCountryId}
            defaultHistoricalCountryId={defaultHistoricalCountryId}
            onSaved={(created) => {
              setCreatingCompanyOpen(false)
              setCreatingOrgInitialName('')
              if (!created.organizationId) return
              if (
                drafts.organizations.some(
                  (item) => item.id === created.organizationId,
                )
              ) {
                return
              }
              update({
                organizations: [
                  ...drafts.organizations,
                  {
                    id: created.organizationId,
                    name: created.name,
                    role: 'PRINCIPAL' as const,
                  },
                ],
              })
            }}
          />
        </Suspense>
      )}

      {creatingPartyOpen && (
        <Suspense fallback={null}>
          <LazyPartyRegisterModal
            defaultName={creatingOrgInitialName || undefined}
            defaultCountryId={defaultCountryId}
            defaultHistoricalCountryId={defaultHistoricalCountryId}
            onClose={() => {
              setCreatingPartyOpen(false)
              setCreatingOrgInitialName('')
            }}
            onSaved={(saved) => {
              setCreatingPartyOpen(false)
              setCreatingOrgInitialName('')
              const currentParties = drafts.politicalParties ?? []
              if (currentParties.some((item) => item.id === saved.id)) return
              update({
                politicalParties: [
                  ...currentParties,
                  {
                    id: saved.id,
                    name: saved.name,
                    role: 'PRINCIPAL' as const,
                  },
                ],
              })
            }}
          />
        </Suspense>
      )}

      <RecordPickers
        kind={picker}
        orgScopeFilter={orgScopeFilter}
        onClose={() => {
          setPicker(null)
          setPickerInitialQuery('')
          setPickerInitialCreateMode(false)
        }}
        drafts={drafts}
        update={update}
        onPersonsChange={changePersons}
        personContext={personContext}
        defaultCountryId={defaultCountryId}
        defaultHistoricalCountryId={defaultHistoricalCountryId}
        initialQuery={pickerInitialQuery}
        initialCreateMode={pickerInitialCreateMode}
      />
    </>
  )
}

// ─── 진영 ───────────────────────────────────────────────────────────────

function SidesField({
  drafts,
  update,
  participants,
  participantName,
  availableCountries,
  availableHistoricalCountries,
  onQuickAddCountryWithRole,
  onUpdateParticipant,
  onOpenCountryModal: _onOpenCountryModal,
  onImportOrgMembers,
  personContext,
  playClickSound,
}: {
  drafts: RegisterFacetDrafts
  update: (patch: Partial<RegisterFacetDrafts>) => void
  participants: EventCountryParticipant[]
  participantName: (row: EventCountryParticipant) => string
  availableCountries?: ReadonlyArray<{ id: string; name: string }>
  availableHistoricalCountries?: ReadonlyArray<{
    id: string
    name: string
    foundedYear?: number | null
    dissolvedYear?: number | null
  }>
  onQuickAddCountryWithRole?: (
    target: { countryId?: string; historicalCountryId?: string },
    role: EventCountryRole,
  ) => void
  onUpdateParticipant?: (
    key: string,
    patch: Partial<EventCountryParticipant>,
  ) => void
  onOpenCountryModal?: () => void
  onImportOrgMembers: (
    organizationId: string,
    organizationName: string,
    overrideSlot?: SideSlot,
  ) => Promise<void>
  personContext?: PersonPickerContext
  playClickSound: () => void
}) {
  const {
    names,
    assignment,
    personGroupIds,
    outcomes,
    personAssignment,
    organizationAssignment,
    unitAssignment,
    ...restSides
  } = drafts.sides
  const [creatingGroupSlot, setCreatingGroupSlot] = useState<SideSlot | null>(null)
  const [focusedSlot, setFocusedSlot] = useState<SideSlot>('A')
  const [slotQuickQueries, setSlotQuickQueries] = useState<
    Partial<Record<SideSlot, string>>
  >({})
  const [openSlotQuick, setOpenSlotQuick] = useState<SideSlot | null>(null)
  /** '+ 추가'를 눌러 빠른 검색 칸을 편 진영 */
  const [addingSlot, setAddingSlot] = useState<SideSlot | null>(null)
  /** ⋯ 메뉴 '계파 불러오기'로 계파 고르기 칸을 편 진영 */
  const [factionPickerSlot, setFactionPickerSlot] = useState<SideSlot | null>(null)
  const [activeSlotResultIndex, setActiveSlotResultIndex] = useState(0)
  const [editingPeriod, setEditingPeriod] = useState<{
    slot: SideSlot
    key: string
    name: string
    joinText: string
    joinReason: string
    withdrawText: string
    withdrawReason: string
    hasExisting: boolean
  } | null>(null)

  const openChipPeriodEditor = (slot: SideSlot, key: string, name: string) => {
    const matched = participants.find((row) => participantKey(row) === key)
    if (!matched) return
    if (editingPeriod?.key === key && editingPeriod.slot === slot) {
      setEditingPeriod(null)
      return
    }
    setEditingPeriod({
      slot,
      key,
      name,
      joinText: formatPointShort(matched.join) ?? '',
      joinReason: matched.joinReason ?? '',
      withdrawText: formatPointShort(matched.withdraw) ?? '',
      withdrawReason: matched.withdrawReason ?? '',
      hasExisting: Boolean(
        matched.join ||
          matched.withdraw ||
          matched.joinReason?.trim() ||
          matched.withdrawReason?.trim(),
      ),
    })
  }

  const applyChipPeriod = () => {
    if (!editingPeriod || !onUpdateParticipant) return
    const parsedJoin = parseCompactPoint(editingPeriod.joinText)
    if (parsedJoin === 'invalid') {
      notify.error('가담 시점 형식을 확인해 주세요 (예: 1917, 1917.4, 1917.4.6)')
      return
    }
    const parsedWithdraw = parseCompactPoint(editingPeriod.withdrawText)
    if (parsedWithdraw === 'invalid') {
      notify.error('이탈 시점 형식을 확인해 주세요 (예: 1918, 1918.3)')
      return
    }
    onUpdateParticipant(editingPeriod.key, {
      join: parsedJoin,
      joinReason: editingPeriod.joinReason.trim() || null,
      withdraw: parsedWithdraw,
      withdrawReason: editingPeriod.withdrawReason.trim() || null,
    })
    setEditingPeriod(null)
  }

  const clearChipPeriod = () => {
    if (!editingPeriod || !onUpdateParticipant) return
    onUpdateParticipant(editingPeriod.key, {
      join: null,
      joinReason: null,
      withdraw: null,
      withdrawReason: null,
    })
    setEditingPeriod(null)
  }

  const allPersonsQuery = useQuery({
    queryKey: ['persons', 'all'],
    queryFn: () => getAllPersons().catch(() => [] as PersonResponseDto[]),
    enabled: openSlotQuick !== null,
    staleTime: 30_000,
  })
  const allOrgsQuery = useQuery({
    queryKey: ['organizations', 'all-for-quick-search'],
    queryFn: () =>
      getOrganizations(nestiaApiService.getConnection()).catch(() => []),
    enabled: openSlotQuick !== null,
    staleTime: 30_000,
  })
  const allUnitsQuery = useQuery({
    queryKey: ['military-units', 'all-for-side-quick-search'],
    queryFn: () =>
      militaryUnitApi
        .getAll({ summary: true })
        .catch(() => [] as MilitaryUnit[]),
    enabled: openSlotQuick !== null,
    staleTime: 30_000,
  })

  const groupsQuery = useQuery({
    queryKey: ['person-groups-all', 'for-event-sides'],
    queryFn: () => listPersonGroups().catch(() => [] as PersonGroup[]),
    staleTime: 30_000,
  })

  const sortedGroups = useMemo(() => {
    const all = groupsQuery.data ?? []
    const countryIds = new Set(
      participants.map((row) => row.countryId).filter((val): val is string => Boolean(val)),
    )
    const histCountryIds = new Set(
      participants
        .map((row) => row.historicalCountryId)
        .filter((val): val is string => Boolean(val)),
    )
    return [...all].sort((left, right) => {
      const score = (group: PersonGroup) => {
        let points = 0
        if (group.historicalCountryId && histCountryIds.has(group.historicalCountryId)) points += 4
        if (group.countryId && countryIds.has(group.countryId)) points += 2
        if (group.type === 'FACTION' || group.type === 'MOVEMENT') points += 1
        return points
      }
      return score(right) - score(left) || left.name.localeCompare(right.name)
    })
  }, [groupsQuery.data, participants])

  const activeSlots = SIDE_SLOTS.slice(
    0,
    Math.min(SIDE_SLOTS.length, Math.max(2, names.length)),
  )

  const placeholderOf = (slot: SideSlot) => {
    const first = participants.find((row) => assignment[participantKey(row)] === slot)
    if (first && participants.length >= 2) return `${participantName(first)} 측`
    if (slot === 'A') return '진영 1 (예: 산악파·연합군)'
    if (slot === 'B') return '진영 2 (예: 지롱드파·추축국)'
    if (slot === 'C') return '진영 3 (예: 평원파·제3세력)'
    return '진영 4'
  }

  const buildNextSides = (
    patch: Partial<RegisterFacetDrafts['sides']>,
  ): RegisterFacetDrafts['sides'] => {
    const merged = {
      ...restSides,
      names,
      assignment,
      ...(personGroupIds ? { personGroupIds } : {}),
      ...(outcomes ? { outcomes } : {}),
      ...(personAssignment ? { personAssignment } : {}),
      ...(organizationAssignment ? { organizationAssignment } : {}),
      ...(unitAssignment ? { unitAssignment } : {}),
      ...patch,
    }
    return merged
  }

  const setSideOutcome = (slot: SideSlot, nextOutcome: SideOutcome | null) => {
    const nextOutcomes: Partial<Record<SideSlot, SideOutcome | null>> = {
      ...(outcomes ?? {}),
    }
    if (!nextOutcome || nextOutcomes[slot] === nextOutcome) {
      delete nextOutcomes[slot]
    } else {
      nextOutcomes[slot] = nextOutcome
      // 2자 대결(A vs B)에서 승리/패배/무승부 선택 시 상대 진영도 자연스럽게 대칭 전환한다
      if (activeSlots.length === 2 && (slot === 'A' || slot === 'B')) {
        const oppositeSlot: SideSlot = slot === 'A' ? 'B' : 'A'
        const oppositeCurrent = nextOutcomes[oppositeSlot]
        if (
          nextOutcome === 'VICTORY' &&
          (!oppositeCurrent || oppositeCurrent === 'VICTORY')
        ) {
          nextOutcomes[oppositeSlot] = 'DEFEAT'
        } else if (
          nextOutcome === 'DEFEAT' &&
          (!oppositeCurrent || oppositeCurrent === 'DEFEAT')
        ) {
          nextOutcomes[oppositeSlot] = 'VICTORY'
        } else if (
          nextOutcome === 'DRAW' &&
          (!oppositeCurrent ||
            oppositeCurrent === 'VICTORY' ||
            oppositeCurrent === 'DEFEAT')
        ) {
          nextOutcomes[oppositeSlot] = 'DRAW'
        }
      }
    }
    update({ sides: buildNextSides({ outcomes: nextOutcomes }) })
  }

  const setSlot = (key: string, slot: SideSlot | null) => {
    const next = { ...assignment }
    if (slot) next[key] = slot
    else delete next[key]
    update({ sides: buildNextSides({ assignment: next }) })
  }

  const setPersonSlot = (personId: string, slot: SideSlot | null) => {
    const next = { ...(personAssignment ?? {}) }
    if (slot) next[personId] = slot
    else delete next[personId]
    update({ sides: buildNextSides({ personAssignment: next }) })
  }

  const setOrgSlot = (orgId: string, slot: SideSlot | null) => {
    const next = { ...(organizationAssignment ?? {}) }
    if (slot) next[orgId] = slot
    else delete next[orgId]
    update({ sides: buildNextSides({ organizationAssignment: next }) })
  }

  const setUnitSlot = (unitId: string, slot: SideSlot | null) => {
    const next = { ...(unitAssignment ?? {}) }
    if (slot) next[unitId] = slot
    else delete next[unitId]
    update({ sides: buildNextSides({ unitAssignment: next }) })
  }

  const addSideSlot = () => {
    if (activeSlots.length >= SIDE_SLOTS.length) return
    const nextNames = [...names]
    while (nextNames.length < activeSlots.length + 1) nextNames.push('')
    update({ sides: buildNextSides({ names: nextNames }) })
  }

  const removeSideSlot = (slotToRemove: SideSlot) => {
    const removeIdx = SIDE_SLOTS.indexOf(slotToRemove)
    if (removeIdx < 2) return
    const nextNames = names.filter((_, idx) => idx !== removeIdx)
    const nextGroupIds = personGroupIds
      ? personGroupIds.filter((_, idx) => idx !== removeIdx)
      : undefined
    const nextOutcomes: Partial<Record<SideSlot, SideOutcome | null>> = {}
    for (const [slotKey, val] of Object.entries(outcomes ?? {})) {
      const slotIdx = SIDE_SLOTS.indexOf(slotKey as SideSlot)
      if (slotIdx < 0 || slotIdx === removeIdx || !val) continue
      const mappedSlot =
        slotIdx > removeIdx ? SIDE_SLOTS[slotIdx - 1] : (slotKey as SideSlot)
      if (mappedSlot) nextOutcomes[mappedSlot] = val
    }
    const remapRecord = (
      record: Record<string, SideSlot> | undefined,
    ): Record<string, SideSlot> => {
      const cleaned: Record<string, SideSlot> = {}
      for (const [itemKey, assignedSlot] of Object.entries(record ?? {})) {
        const assignedIdx = SIDE_SLOTS.indexOf(assignedSlot)
        if (assignedIdx === removeIdx) continue
        const mappedSlot =
          assignedIdx > removeIdx
            ? SIDE_SLOTS[assignedIdx - 1]
            : assignedSlot
        if (mappedSlot) cleaned[itemKey] = mappedSlot
      }
      return cleaned
    }
    update({
      sides: buildNextSides({
        names: nextNames,
        ...(nextGroupIds ? { personGroupIds: nextGroupIds } : {}),
        ...(outcomes ? { outcomes: nextOutcomes } : {}),
        assignment: remapRecord(assignment),
        ...(personAssignment
          ? { personAssignment: remapRecord(personAssignment) }
          : {}),
        ...(organizationAssignment
          ? { organizationAssignment: remapRecord(organizationAssignment) }
          : {}),
        ...(unitAssignment
          ? { unitAssignment: remapRecord(unitAssignment) }
          : {}),
      }),
    })
  }

  const applyPersonGroupToSlot = async (
    slot: SideSlot,
    group: PersonGroup | null,
  ) => {
    const index = SIDE_SLOTS.indexOf(slot)
    const nextGroupIds: Array<string | null> = Array.from(
      { length: activeSlots.length },
      (_, idx) => personGroupIds?.[idx] ?? null,
    )
    nextGroupIds[index] = group?.id ?? null
    const nextNames: string[] = [...names]
    while (nextNames.length <= index) nextNames.push('')
    if (group && (!nextNames[index].trim() || personGroupIds?.[index])) {
      nextNames[index] = group.name
    }

    if (!group) {
      update({
        sides: buildNextSides({
          names: nextNames,
          personGroupIds: nextGroupIds,
        }),
      })
      return
    }

    try {
      const detailed =
        group.members && group.members.length > 0
          ? group
          : await getPersonGroup(group.id)
      const existingPersonIds = new Set(drafts.persons.map((person) => person.personId))
      const addedPersons: PickedPerson[] = [...drafts.persons]
      const nextPersonAssignment: Record<string, SideSlot> = {
        ...(personAssignment ?? {}),
      }
      for (const member of detailed.members ?? []) {
        const pid = member.person.id
        const displayName = getPersonDisplayName(member.person, true)
        if (!existingPersonIds.has(pid)) {
          existingPersonIds.add(pid)
          addedPersons.push({
            personId: pid,
            name: displayName,
            role: member.roleLabel ?? undefined,
          })
        }
        nextPersonAssignment[pid] = slot
      }
      update({
        persons: addedPersons,
        sides: buildNextSides({
          names: nextNames,
          personGroupIds: nextGroupIds,
          ...(Object.keys(nextPersonAssignment).length > 0
            ? { personAssignment: nextPersonAssignment }
            : {}),
        }),
      })
    } catch {
      update({
        sides: buildNextSides({
          names: nextNames,
          personGroupIds: nextGroupIds,
        }),
      })
    }
  }

  const swapFirstTwoSides = () => {
    const nextNames = [...names]
    while (nextNames.length < 2) nextNames.push('')
    const firstName = nextNames[0] ?? ''
    nextNames[0] = nextNames[1] ?? ''
    nextNames[1] = firstName

    const nextGroupIds = personGroupIds ? [...personGroupIds] : undefined
    if (nextGroupIds) {
      while (nextGroupIds.length < 2) nextGroupIds.push(null)
      const firstGroupId = nextGroupIds[0] ?? null
      nextGroupIds[0] = nextGroupIds[1] ?? null
      nextGroupIds[1] = firstGroupId
    }

    const nextOutcomes = outcomes ? { ...outcomes } : undefined
    if (nextOutcomes) {
      const outcomeA = nextOutcomes.A
      const outcomeB = nextOutcomes.B
      if (outcomeB) nextOutcomes.A = outcomeB
      else delete nextOutcomes.A
      if (outcomeA) nextOutcomes.B = outcomeA
      else delete nextOutcomes.B
    }

    const swapRecord = (
      record: Record<string, SideSlot> | undefined,
    ): Record<string, SideSlot> => {
      const nextRecord: Record<string, SideSlot> = {}
      for (const [itemKey, assignedSlot] of Object.entries(record ?? {})) {
        if (assignedSlot === 'A') nextRecord[itemKey] = 'B'
        else if (assignedSlot === 'B') nextRecord[itemKey] = 'A'
        else nextRecord[itemKey] = assignedSlot
      }
      return nextRecord
    }

    update({
      sides: buildNextSides({
        names: nextNames,
        ...(nextGroupIds ? { personGroupIds: nextGroupIds } : {}),
        ...(nextOutcomes ? { outcomes: nextOutcomes } : {}),
        assignment: swapRecord(assignment),
        ...(personAssignment
          ? { personAssignment: swapRecord(personAssignment) }
          : {}),
        ...(organizationAssignment
          ? { organizationAssignment: swapRecord(organizationAssignment) }
          : {}),
        ...(unitAssignment
          ? { unitAssignment: swapRecord(unitAssignment) }
          : {}),
      }),
    })
  }

  type SlotQuickCandidate =
    | {
        kind: 'country'
        id: string
        participantKey: string
        countryId?: string
        historicalCountryId?: string
        name: string
        subtitle?: string
        alreadyInEvent: boolean
      }
    | {
        kind: 'person'
        id: string
        name: string
        subtitle?: string
        alreadyInEvent: boolean
      }
    | {
        kind: 'organization'
        id: string
        name: string
        subtitle?: string
        alreadyInEvent: boolean
      }
    | {
        kind: 'militaryUnit'
        id: string
        name: string
        unitType?: string | null
        branch?: string | null
        countryId?: string | null
        historicalCountryId?: string | null
        countryName?: string | null
        subtitle?: string
        alreadyInEvent: boolean
      }

  const getSlotQuickCandidates = (slot: SideSlot): SlotQuickCandidate[] => {
    const queryText = (slotQuickQueries[slot] ?? '').trim().toLowerCase()
    if (!queryText) return []

    const countryMatches: SlotQuickCandidate[] = []
    const seenParticipantKeys = new Set<string>()
    for (const row of participants) {
      const pKey = participantKey(row)
      seenParticipantKeys.add(pKey)
      if (assignment[pKey] === slot) continue
      const rowName = participantName(row)
      if (!rowName || !rowName.toLowerCase().includes(queryText)) continue
      countryMatches.push({
        kind: 'country',
        id: pKey,
        participantKey: pKey,
        countryId: row.countryId ?? undefined,
        historicalCountryId: row.historicalCountryId ?? undefined,
        name: rowName,
        subtitle: '참여국 · 이 진영에 배정',
        alreadyInEvent: true,
      })
      if (countryMatches.length >= 2) break
    }

    if (countryMatches.length < 2 && onQuickAddCountryWithRole) {
      for (const histCountry of availableHistoricalCountries ?? []) {
        const pKey = `h:${histCountry.id}`
        if (seenParticipantKeys.has(pKey) || assignment[pKey] === slot) continue
        if (!histCountry.name.toLowerCase().includes(queryText)) continue
        seenParticipantKeys.add(pKey)
        countryMatches.push({
          kind: 'country',
          id: pKey,
          participantKey: pKey,
          historicalCountryId: histCountry.id,
          name: histCountry.name,
          subtitle: '역사국가 · 참여국 추가 후 배정',
          alreadyInEvent: false,
        })
        if (countryMatches.length >= 2) break
      }
      for (const modernCountry of availableCountries ?? []) {
        if (countryMatches.length >= 2) break
        const pKey = `m:${modernCountry.id}`
        if (seenParticipantKeys.has(pKey) || assignment[pKey] === slot) continue
        if (!modernCountry.name.toLowerCase().includes(queryText)) continue
        seenParticipantKeys.add(pKey)
        countryMatches.push({
          kind: 'country',
          id: pKey,
          participantKey: pKey,
          countryId: modernCountry.id,
          name: modernCountry.name,
          subtitle: '국가 · 참여국 추가 후 배정',
          alreadyInEvent: false,
        })
      }
    }

    const eventPersonMap = new Map(
      drafts.persons.map((person) => [person.personId, person]),
    )
    const eventOrgMap = new Map(drafts.organizations.map((org) => [org.id, org]))

    const personMatches: SlotQuickCandidate[] = []
    const matchedPersons = (allPersonsQuery.data ?? [])
      .filter(
        (person) =>
          personAssignment?.[person.id] !== slot &&
          matchesQuery(searchHaystack(person), queryText),
      )
      .sort(
        comparePersons(personContext ? 'relevance' : 'name', personContext),
      )
    for (const person of matchedPersons) {
      const displayName = getPersonDisplayName(person, true)
      const subtitleParts = [
        lifeSpanLabel(person),
        headlineOffice(person),
      ].filter(Boolean)
      personMatches.push({
        kind: 'person',
        id: person.id,
        name: displayName,
        subtitle: subtitleParts.join(' · ') || undefined,
        alreadyInEvent: eventPersonMap.has(person.id),
      })
      if (personMatches.length >= 4) break
    }

    const orgMatches: SlotQuickCandidate[] = []
    for (const org of allOrgsQuery.data ?? []) {
      if (organizationAssignment?.[org.id] === slot) continue
      const matches =
        org.name.toLowerCase().includes(queryText) ||
        (org.shortName ?? '').toLowerCase().includes(queryText)
      if (!matches) continue
      orgMatches.push({
        kind: 'organization',
        id: org.id,
        name: org.name,
        subtitle: org.country?.name ?? undefined,
        alreadyInEvent: eventOrgMap.has(org.id),
      })
      if (orgMatches.length >= 3) break
    }

    const eventUnitSet = new Set(
      (drafts.deployedUnits ?? []).map((unitItem) => unitItem.militaryUnitId),
    )
    const participantHistIds = new Set(
      participants
        .map((row) => row.historicalCountryId)
        .filter((val): val is string => Boolean(val)),
    )
    const participantModIds = new Set(
      participants
        .map((row) => row.countryId)
        .filter((val): val is string => Boolean(val)),
    )
    const matchedUnits = (allUnitsQuery.data ?? [])
      .filter((unitRow) => {
        if (unitAssignment?.[unitRow.id] === slot) return false
        return (
          unitRow.name.toLowerCase().includes(queryText) ||
          (unitRow.abbreviation ?? '').toLowerCase().includes(queryText) ||
          (unitRow.nameLocal ?? '').toLowerCase().includes(queryText) ||
          (unitRow.nameEn ?? '').toLowerCase().includes(queryText)
        )
      })
      .sort((left, right) => {
        const scoreUnit = (item: MilitaryUnit) => {
          let score = eventUnitSet.has(item.id) ? 4 : 0
          if (
            item.historicalCountryId &&
            participantHistIds.has(item.historicalCountryId)
          ) {
            score += 3
          } else if (item.countryId && participantModIds.has(item.countryId)) {
            score += 2
          }
          return score
        }
        return (
          scoreUnit(right) - scoreUnit(left) ||
          left.name.localeCompare(right.name, 'ko')
        )
      })
    const unitMatches: SlotQuickCandidate[] = matchedUnits
      .slice(0, 3)
      .map((unitRow) => {
        const unitCountryLabel =
          unitRow.historicalCountry?.name ?? unitRow.country?.name ?? null
        const unitTypeLabel = unitRow.unitType
          ? militaryUnitTypeLabelKo(unitRow.unitType)
          : '군부대'
        return {
          kind: 'militaryUnit' as const,
          id: unitRow.id,
          name: unitRow.name,
          unitType: unitRow.unitType ?? null,
          branch: unitRow.branch ?? null,
          countryId: unitRow.countryId ?? null,
          historicalCountryId: unitRow.historicalCountryId ?? null,
          countryName: unitCountryLabel,
          subtitle: [unitTypeLabel, unitCountryLabel].filter(Boolean).join(' · '),
          alreadyInEvent: eventUnitSet.has(unitRow.id),
        }
      })

    const sortedPersons = [...personMatches].sort((left, right) => {
      if (left.alreadyInEvent !== right.alreadyInEvent) {
        return left.alreadyInEvent ? -1 : 1
      }
      return 0
    })

    return [
      ...countryMatches,
      ...sortedPersons,
      ...unitMatches,
      ...orgMatches,
    ].slice(0, 7)
  }

  const assignQuickCandidateToSlot = (
    slot: SideSlot,
    candidate: SlotQuickCandidate,
  ) => {
    playClickSound()
    if (candidate.kind === 'country') {
      if (!candidate.alreadyInEvent && onQuickAddCountryWithRole) {
        const defaultRole: EventCountryRole =
          slot === 'A' ? 'INITIATOR' : slot === 'B' ? 'ADVERSARY' : 'PARTICIPANT'
        onQuickAddCountryWithRole(
          {
            countryId: candidate.countryId,
            historicalCountryId: candidate.historicalCountryId,
          },
          defaultRole,
        )
      }
      setSlot(candidate.participantKey, slot)
    } else if (candidate.kind === 'person') {
      const exists = drafts.persons.some(
        (person) => person.personId === candidate.id,
      )
      const nextPersons = exists
        ? drafts.persons
        : [...drafts.persons, { personId: candidate.id, name: candidate.name }]
      const nextPersonAssignment = {
        ...(personAssignment ?? {}),
        [candidate.id]: slot,
      }
      update({
        persons: nextPersons,
        sides: buildNextSides({ personAssignment: nextPersonAssignment }),
      })
    } else if (candidate.kind === 'militaryUnit') {
      const currentUnits = drafts.deployedUnits ?? []
      const exists = currentUnits.some(
        (unitItem) => unitItem.militaryUnitId === candidate.id,
      )
      const nextUnits = exists
        ? currentUnits
        : [
            ...currentUnits,
            {
              militaryUnitId: candidate.id,
              name: candidate.name,
              unitType: candidate.unitType ?? null,
              branch: candidate.branch ?? null,
              countryId: candidate.countryId ?? null,
              historicalCountryId: candidate.historicalCountryId ?? null,
              countryName: candidate.countryName ?? null,
            },
          ]
      const nextUnitAssignment = {
        ...(unitAssignment ?? {}),
        [candidate.id]: slot,
      }
      update({
        deployedUnits: nextUnits,
        sides: buildNextSides({ unitAssignment: nextUnitAssignment }),
      })
    } else {
      const exists = drafts.organizations.some((org) => org.id === candidate.id)
      const nextOrgs = exists
        ? drafts.organizations
        : [
            ...drafts.organizations,
            {
              id: candidate.id,
              name: candidate.name,
              role: 'PRINCIPAL' as const,
            },
          ]
      const nextOrgAssignment = {
        ...(organizationAssignment ?? {}),
        [candidate.id]: slot,
      }
      update({
        organizations: nextOrgs,
        sides: buildNextSides({ organizationAssignment: nextOrgAssignment }),
      })
    }
    setSlotQuickQueries((prev) => ({ ...prev, [slot]: '' }))
    setOpenSlotQuick(null)
    setActiveSlotResultIndex(0)
  }

  type DraggedSideMember = {
    kind: 'country' | 'person' | 'organization' | 'militaryUnit'
    key: string
    fromSlot: SideSlot | null
  }
  const [draggedMember, setDraggedMember] = useState<DraggedSideMember | null>(null)
  const [dragOverTarget, setDragOverTarget] = useState<SideSlot | 'UNASSIGNED' | null>(null)

  const encodeDragPayload = (member: DraggedSideMember): string =>
    `${member.kind}:${member.key}`

  const decodeDragPayload = (raw: string): DraggedSideMember | null => {
    const colonIdx = raw.indexOf(':')
    if (colonIdx <= 0) return null
    const kind = raw.slice(0, colonIdx)
    const key = raw.slice(colonIdx + 1)
    if (!key) return null
    if (
      kind === 'country' ||
      kind === 'person' ||
      kind === 'organization' ||
      kind === 'militaryUnit'
    ) {
      return { kind, key, fromSlot: null }
    }
    return null
  }

  const applyMemberDrop = (
    member: DraggedSideMember,
    targetSlot: SideSlot | null,
  ) => {
    playClickSound()
    if (member.kind === 'country') {
      setSlot(member.key, targetSlot)
    } else if (member.kind === 'person') {
      setPersonSlot(member.key, targetSlot)
    } else if (member.kind === 'militaryUnit') {
      setUnitSlot(member.key, targetSlot)
    } else {
      setOrgSlot(member.key, targetSlot)
    }
    setDraggedMember(null)
    setDragOverTarget(null)
  }

  const handleDropToTarget = (
    dragEvent: React.DragEvent<HTMLElement>,
    targetSlot: SideSlot | null,
  ) => {
    dragEvent.preventDefault()
    const payload =
      draggedMember ??
      decodeDragPayload(dragEvent.dataTransfer?.getData('text/plain') ?? '')
    if (!payload) {
      setDragOverTarget(null)
      return
    }
    applyMemberDrop(payload, targetSlot)
  }

  const canSuggest =
    participants.length >= 2 &&
    participants.some((row) =>
      ['INITIATOR', 'ALLY', 'TARGET', 'ADVERSARY', 'VICTIM'].includes(row.role ?? ''),
    )
  const unassigned = participants.filter((row) => !assignment[participantKey(row)])
  const unassignedPersons = drafts.persons.filter(
    (person) => !personAssignment?.[person.personId],
  )
  const unassignedOrgs = drafts.organizations.filter(
    (org) => !organizationAssignment?.[org.id],
  )
  const allDeployedUnits = drafts.deployedUnits ?? []
  const unassignedUnits = allDeployedUnits.filter(
    (unitItem) => !unitAssignment?.[unitItem.militaryUnitId],
  )
  const defaultCountryId = participants.find((row) => row.countryId)?.countryId ?? undefined
  const defaultHistoricalCountryId =
    participants.find((row) => row.historicalCountryId)?.historicalCountryId ?? undefined

  const sideNameOf = (slot: SideSlot, index: number) =>
    (names[index] ?? '').trim() || placeholderOf(slot).replace(/\s*\(.*\)$/, '')
  const unassignedCount =
    unassigned.length +
    unassignedPersons.length +
    unassignedOrgs.length +
    unassignedUnits.length
  const totalAssigned =
    participants.length -
    unassigned.length +
    drafts.persons.length -
    unassignedPersons.length +
    drafts.organizations.length -
    unassignedOrgs.length +
    allDeployedUnits.length -
    unassignedUnits.length

  const memberDragProps = (payload: DraggedSideMember) => ({
    draggable: true,
    onDragStart: (dragEvent: React.DragEvent<HTMLElement>) => {
      setDraggedMember(payload)
      dragEvent.dataTransfer?.setData('text/plain', encodeDragPayload(payload))
    },
    onDragEnd: () => {
      setDraggedMember(null)
      setDragOverTarget(null)
    },
  })
  const dropTargetProps = (target: SideSlot | 'UNASSIGNED') => ({
    onDragOver: (dragEvent: React.DragEvent<HTMLElement>) => {
      dragEvent.preventDefault()
      if (dragOverTarget !== target) setDragOverTarget(target)
    },
    onDragLeave: (dragEvent: React.DragEvent<HTMLElement>) => {
      if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget as Node | null)) {
        setDragOverTarget((current) => (current === target ? null : current))
      }
    },
    onDrop: (dragEvent: React.DragEvent<HTMLElement>) =>
      handleDropToTarget(dragEvent, target === 'UNASSIGNED' ? null : target),
  })

  const trayItems: Array<{ kind: DraggedSideMember['kind']; key: string; name: string }> = [
    ...unassigned.map((row) => ({
      kind: 'country' as const,
      key: participantKey(row),
      name: participantName(row),
    })),
    ...unassignedPersons.map((person) => ({
      kind: 'person' as const,
      key: person.personId,
      name: person.name,
    })),
    ...unassignedOrgs.map((org) => ({
      kind: 'organization' as const,
      key: org.id,
      name: org.name,
    })),
    ...unassignedUnits.map((unitItem) => ({
      kind: 'militaryUnit' as const,
      key: unitItem.militaryUnitId,
      name: unitItem.name,
    })),
  ]

  const suggestFromRoles = () => {
    playClickSound()
    update({
      sides: buildNextSides({
        assignment: suggestSideAssignment(participants, assignment),
      }),
    })
  }

  const boardMenuItems: PopoverMenuEntry[] = [
    {
      id: 'swap',
      label: '1편 ↔ 2편 맞바꾸기',
      onSelect: () => {
        playClickSound()
        swapFirstTwoSides()
      },
    },
    ...(canSuggest
      ? [
          {
            id: 'suggest',
            label: '참여국 역할로 나누기 (주도·동맹 / 대상·적대·피해)',
            onSelect: suggestFromRoles,
          },
        ]
      : []),
  ]

  const effectiveFocusedSlot: SideSlot = activeSlots.includes(focusedSlot)
    ? focusedSlot
    : 'A'
  const focusedSlotIdx = Math.max(0, activeSlots.indexOf(effectiveFocusedSlot))

  return (
    <SF.SidesCanvas data-core-record="sides">
      <SF.SidesHeaderBar>
        <SF.SidesHeaderLeft>
          <SF.SidesHeaderTitle>참여 진영</SF.SidesHeaderTitle>
        </SF.SidesHeaderLeft>
        <SF.TopControls>
          {canSuggest && unassigned.length > 0 && (
            <SF.QuietLinkBtn type="button" onClick={suggestFromRoles}>
              역할로 자동 나누기
            </SF.QuietLinkBtn>
          )}
          {activeSlots.length < SIDE_SLOTS.length && (
            <SF.QuietLinkBtn
              type="button"
              aria-label={`${activeSlots.length + 1}번 진영 추가`}
              title={`${activeSlots.length + 1}번째 진영 추가 — 다자 구도`}
              onClick={() => {
                playClickSound()
                addSideSlot()
              }}
            >
              + {activeSlots.length + 1}진영
            </SF.QuietLinkBtn>
          )}
          <PopoverMenu
            size="sm"
            align="right"
            ariaLabel="진영 설정"
            title="진영 맞바꾸기 · 역할로 나누기"
            items={boardMenuItems}
          />
        </SF.TopControls>
      </SF.SidesHeaderBar>

      {unassignedCount > 0 && (
        <SF.BoardTopRow
          $dragOver={dragOverTarget === 'UNASSIGNED'}
          {...dropTargetProps('UNASSIGNED')}
        >
          <SF.Tray role="group" aria-label="미배정">
            <SF.TrayLabel>미배정 {unassignedCount}</SF.TrayLabel>
            {trayItems.map((item) => {
              const KindIcon = SIDE_MEMBER_ICON[item.kind]
              const payload: DraggedSideMember = {
                kind: item.kind,
                key: item.key,
                fromSlot: null,
              }
              return (
                <SF.TrayChip
                  key={`${item.kind}:${item.key}`}
                  {...memberDragProps(payload)}
                >
                  <SF.TrayChipMain
                    type="button"
                    title={`눌러서 선택된 '${sideNameOf(effectiveFocusedSlot, focusedSlotIdx)}'에 바로 배치`}
                    onClick={() => applyMemberDrop(payload, effectiveFocusedSlot)}
                  >
                    {item.kind !== 'country' && <KindIcon size={12} aria-hidden />}
                    <span>{item.name}</span>
                  </SF.TrayChipMain>
                  {activeSlots.map((slot, slotIdx) => (
                    <SF.SlotDot
                      key={slot}
                      type="button"
                      $color={sideSlotAccentColor(slot)}
                      aria-label={`${item.name} ${slotIdx + 1}번 진영 배정`}
                      title={`${sideNameOf(slot, slotIdx)}에 배정`}
                      onClick={() => {
                        setFocusedSlot(slot)
                        applyMemberDrop(payload, slot)
                      }}
                    >
                      {slotIdx + 1}진영
                    </SF.SlotDot>
                  ))}
                </SF.TrayChip>
              )
            })}
          </SF.Tray>
        </SF.BoardTopRow>
      )}

      <SF.SideColumns>
        {activeSlots.map((slot, index) => {
          const color = sideSlotAccentColor(slot)
          const isSelectedCamp = effectiveFocusedSlot === slot
          const members = participants.filter(
            (row) => assignment[participantKey(row)] === slot,
          )
          const personMembers = drafts.persons.filter(
            (person) => personAssignment?.[person.personId] === slot,
          )
          const orgMembers = drafts.organizations.filter(
            (org) => organizationAssignment?.[org.id] === slot,
          )
          const unitMembers = allDeployedUnits.filter(
            (unitItem) => unitAssignment?.[unitItem.militaryUnitId] === slot,
          )
          const linkedGroupId = personGroupIds?.[index] ?? ''
          const linkedGroup = sortedGroups.find((group) => group.id === linkedGroupId)
          const nextIdx = (index + 1) % activeSlots.length
          const otherSlot: SideSlot = activeSlots[nextIdx] ?? 'A'
          const otherNumber = nextIdx + 1
          const autoName =
            !(names[index] ?? '').trim() && members.length > 0 && participants.length >= 2
          const currentOutcome = outcomes?.[slot] ?? null
          const chips: Array<{
            kind: DraggedSideMember['kind']
            key: string
            name: string
            note?: string
            hasPeriod?: boolean
          }> = [
            ...members.map((row) => {
              const periodLabel = membershipPeriodLabel(row)
              return {
                kind: 'country' as const,
                key: participantKey(row),
                name: participantName(row),
                note: periodLabel ?? undefined,
                hasPeriod: Boolean(
                  periodLabel ||
                    row.joinReason?.trim() ||
                    row.withdrawReason?.trim(),
                ),
              }
            }),
            ...personMembers.map((person) => ({
              kind: 'person' as const,
              key: person.personId,
              name: person.name,
              note: person.role?.trim() || undefined,
            })),
            ...unitMembers.map((unitItem) => ({
              kind: 'militaryUnit' as const,
              key: unitItem.militaryUnitId,
              name: unitItem.name,
              note:
                unitItem.note?.trim() ||
                (unitItem.unitType
                  ? militaryUnitTypeLabelKo(unitItem.unitType)
                  : undefined),
            })),
            ...orgMembers.map((org) => ({
              kind: 'organization' as const,
              key: org.id,
              name: org.name,
            })),
          ]
          const sideMenuItems: PopoverMenuEntry[] = [
            ...(linkedGroupId
              ? [
                  {
                    id: 'unlink-faction',
                    label: '계파 연결 해제',
                    onSelect: () => {
                      playClickSound()
                      void applyPersonGroupToSlot(slot, null)
                    },
                  },
                ]
              : [
                  {
                    id: 'load-faction',
                    label: '영구 집단·계파 불러오기…',
                    onSelect: () => setFactionPickerSlot(slot),
                  },
                  {
                    id: 'new-faction',
                    label: '새 계파 등록',
                    onSelect: () => {
                      playClickSound()
                      setCreatingGroupSlot(slot)
                    },
                  },
                ]),
            ...(index >= 2
              ? [
                  { type: 'divider' as const, id: 'remove-divider' },
                  {
                    id: 'remove-side',
                    label: '이 진영 빼기',
                    danger: true,
                    onSelect: () => {
                      playClickSound()
                      removeSideSlot(slot)
                    },
                  },
                ]
              : []),
          ]
          const adding =
            addingSlot === slot || Boolean((slotQuickQueries[slot] ?? '').trim())

          return (
            <Fragment key={slot}>
              {index > 0 && (
                <SF.VsDivider aria-hidden="true">
                  <span>VS</span>
                </SF.VsDivider>
              )}
              <SF.SideColumn
              $color={color}
              $dragOver={dragOverTarget === slot}
              $selected={unassignedCount > 0 && isSelectedCamp}
              data-side-dropzone={slot}
              role="group"
              aria-label={`${index + 1}번 진영 ${sideNameOf(slot, index)}`}
              onClick={() => setFocusedSlot(slot)}
              {...dropTargetProps(slot)}
            >
              <SF.SideHead $selected={unassignedCount > 0 && isSelectedCamp}>
                <SF.CampBadge
                  type="button"
                  $color={color}
                  $selected={unassignedCount > 0 && isSelectedCamp}
                  aria-pressed={isSelectedCamp}
                  aria-label={`${index + 1}번 진영 캠프 선택`}
                  title={
                    unassignedCount > 0
                      ? `이 진영을 선택해 미배정 항목을 바로 받습니다`
                      : `${index + 1}번 진영`
                  }
                  onClick={(clickEvent) => {
                    clickEvent.stopPropagation()
                    playClickSound()
                    setFocusedSlot(slot)
                  }}
                >
                  {index + 1}진영
                </SF.CampBadge>
                <SF.SideNameField
                  $color={color}
                  $autoName={autoName}
                  aria-label={`${index + 1}번 진영 이름`}
                  placeholder={placeholderOf(slot)}
                  title={
                    autoName
                      ? `비워 두면 '${placeholderOf(slot)}'(으)로 저장됩니다`
                      : undefined
                  }
                  value={names[index] ?? ''}
                  onFocus={() => setFocusedSlot(slot)}
                  onChange={(change) => {
                    const next: string[] = [...names]
                    while (next.length <= index) next.push('')
                    next[index] = change.target.value
                    update({ sides: buildNextSides({ names: next }) })
                  }}
                />
                <SF.SideHeadRight>
                  <SF.OutcomePillRow
                    role="group"
                    aria-label={`${index + 1}번 진영 결과`}
                  >
                    {SIDE_OUTCOME_OPTIONS.map((option) => {
                      const active = currentOutcome === option.value
                      return (
                        <SF.OutcomePill
                          key={option.value}
                          type="button"
                          $outcome={option.value}
                          $active={active}
                          aria-pressed={active}
                          aria-label={`${index + 1}번 진영 ${option.label}`}
                          onClick={(clickEvent) => {
                            clickEvent.stopPropagation()
                            playClickSound()
                            setSideOutcome(slot, option.value)
                          }}
                        >
                          {active && option.value === 'VICTORY'
                            ? `✓ ${option.shortBadge}`
                            : option.shortBadge}
                        </SF.OutcomePill>
                      )
                    })}
                  </SF.OutcomePillRow>
                  {!adding && (
                    <SF.AddLink
                      type="button"
                      aria-label={`${index + 1}번 진영에 국가·인물·조직 추가`}
                      onClick={(clickEvent) => {
                        clickEvent.stopPropagation()
                        setAddingSlot(slot)
                        setOpenSlotQuick(slot)
                      }}
                    >
                      + 추가
                    </SF.AddLink>
                  )}
                  <PopoverMenu
                    size="sm"
                    align="right"
                    ariaLabel={`${index + 1}번 진영 설정`}
                    title="계파 불러오기·등록"
                    items={sideMenuItems}
                  />
                </SF.SideHeadRight>
              </SF.SideHead>

              <SF.SideBody>

                {linkedGroupId ? (
                  <SF.FactionLine>
                    <span>계파 · {linkedGroup?.name ?? names[index]}</span>
                    <SF.QuietLinkBtn
                      type="button"
                      aria-label={`${index + 1}번 진영 계파 연결 해제`}
                      onClick={() => {
                        playClickSound()
                        void applyPersonGroupToSlot(slot, null)
                      }}
                    >
                      해제
                    </SF.QuietLinkBtn>
                  </SF.FactionLine>
                ) : (
                  factionPickerSlot === slot && (
                    <SF.FactionLine>
                      <select
                        aria-label={`${index + 1}번 진영 계파 불러오기`}
                        value=""
                        onChange={(change) => {
                          const picked = sortedGroups.find(
                            (group) => group.id === change.target.value,
                          )
                          if (picked) {
                            playClickSound()
                            setFactionPickerSlot(null)
                            void applyPersonGroupToSlot(slot, picked)
                          }
                        }}
                      >
                        <option value="">영구 집단·계파 고르기…</option>
                        {sortedGroups.map((group) => (
                          <option key={group.id} value={group.id}>
                            {group.name}
                            {group.historicalCountryName
                              ? ` (${group.historicalCountryName})`
                              : group.countryName
                                ? ` (${group.countryName})`
                                : ''}
                          </option>
                        ))}
                      </select>
                      <SF.QuietLinkBtn type="button" onClick={() => setFactionPickerSlot(null)}>
                        닫기
                      </SF.QuietLinkBtn>
                    </SF.FactionLine>
                  )
                )}

                {chips.length > 0 ? (
                  <SF.MemberList aria-label={`${index + 1}번 진영 소속`}>
                    {chips.map((chip) => {
                      const KindIcon = SIDE_MEMBER_ICON[chip.kind]
                      const payload: DraggedSideMember = {
                        kind: chip.kind,
                        key: chip.key,
                        fromSlot: slot,
                      }
                      return (
                        <SF.MemberChip
                          key={`${chip.kind}:${chip.key}`}
                          $color={color}
                          {...memberDragProps(payload)}
                        >
                          <SF.MemberMain
                            type="button"
                            aria-label={`${chip.name} ${otherNumber}번 진영으로 이동`}
                            title={`눌러서 ${sideNameOf(otherSlot, nextIdx)}(으)로 옮기기 · 끌어서 다른 진영으로`}
                            onClick={() => applyMemberDrop(payload, otherSlot)}
                          >
                            {chip.kind !== 'country' && (
                              <KindIcon size={12} aria-hidden />
                            )}
                            <span>
                              {chip.name}
                              {chip.note ? ` · ${chip.note}` : ''}
                            </span>
                          </SF.MemberMain>
                          {chip.kind === 'country' && onUpdateParticipant && (
                            <SF.ChipAction
                              type="button"
                              $active={Boolean(
                                chip.hasPeriod ||
                                  (editingPeriod?.slot === slot &&
                                    editingPeriod.key === chip.key),
                              )}
                              aria-label={`${chip.name} 진영 가담·이탈 시점 기입`}
                              title={`${chip.name} 진영 가담·이탈 시점 기입`}
                              onClick={() => {
                                playClickSound()
                                openChipPeriodEditor(slot, chip.key, chip.name)
                              }}
                            >
                              <FiClock size={12} />
                            </SF.ChipAction>
                          )}
                          {chip.kind === 'organization' && (
                            <SF.ChipAction
                              type="button"
                              aria-label={`${chip.name} 소속 인물 불러오기`}
                              title={`${chip.name} 소속 인물(위원·역할)을 이 진영으로 불러오기`}
                              onClick={() => {
                                playClickSound()
                                void onImportOrgMembers(chip.key, chip.name, slot)
                              }}
                            >
                              <FiUserPlus size={12} />
                            </SF.ChipAction>
                          )}
                          <SF.ChipAction
                            type="button"
                            aria-label={`${chip.name} 진영 배정 해제`}
                            title="진영에서 빼기(미배정으로)"
                            onClick={() => applyMemberDrop(payload, null)}
                          >
                            <FiX size={12} />
                          </SF.ChipAction>
                        </SF.MemberChip>
                      )
                    })}
                  </SF.MemberList>
                ) : (
                  <SF.ColumnHint>
                    {unassignedCount > 0
                      ? isSelectedCamp
                        ? '위 미배정 칩을 누르면 이 캠프로 바로 들어옵니다'
                        : '이 캠프를 눌러 선택하거나 칩을 끌어 놓으세요'
                      : '아래 + 추가로 국가·인물·부대·조직을 넣으세요'}
                  </SF.ColumnHint>
                )}

                {editingPeriod?.slot === slot && onUpdateParticipant && (
                  <SF.PeriodPanel
                    role="region"
                    aria-label={`${editingPeriod.name} 진영 가담·이탈 시점`}
                    onKeyDown={(keyEvent) => {
                      if (keyEvent.key === 'Escape') {
                        keyEvent.preventDefault()
                        keyEvent.stopPropagation()
                        setEditingPeriod(null)
                      } else if (
                        keyEvent.key === 'Enter' &&
                        !keyEvent.nativeEvent.isComposing
                      ) {
                        keyEvent.preventDefault()
                        applyChipPeriod()
                      }
                    }}
                  >
                    <SF.PeriodPanelHead>
                      <span>{editingPeriod.name} · 진영 가담·이탈 시점</span>
                    </SF.PeriodPanelHead>
                    <SF.PeriodPanelGrid>
                      <SF.PeriodField>
                        <span>가담 시점</span>
                        <input
                          type="text"
                          autoFocus
                          value={editingPeriod.joinText}
                          placeholder="예: 1917.4"
                          aria-label={`${editingPeriod.name} 가담 시점`}
                          onChange={(changeEvent) =>
                            setEditingPeriod({
                              ...editingPeriod,
                              joinText: changeEvent.target.value,
                            })
                          }
                        />
                      </SF.PeriodField>
                      <SF.PeriodField>
                        <span>가담 경위 (선택)</span>
                        <input
                          type="text"
                          value={editingPeriod.joinReason}
                          placeholder="예: 무제한 잠수함 작전"
                          aria-label={`${editingPeriod.name} 가담 경위`}
                          onChange={(changeEvent) =>
                            setEditingPeriod({
                              ...editingPeriod,
                              joinReason: changeEvent.target.value,
                            })
                          }
                        />
                      </SF.PeriodField>
                      <SF.PeriodField>
                        <span>이탈 시점</span>
                        <input
                          type="text"
                          value={editingPeriod.withdrawText}
                          placeholder="예: 1918.3"
                          aria-label={`${editingPeriod.name} 이탈 시점`}
                          onChange={(changeEvent) =>
                            setEditingPeriod({
                              ...editingPeriod,
                              withdrawText: changeEvent.target.value,
                            })
                          }
                        />
                      </SF.PeriodField>
                      <SF.PeriodField>
                        <span>이탈 사유 (선택)</span>
                        <input
                          type="text"
                          value={editingPeriod.withdrawReason}
                          placeholder="예: 브레스트-리토프스크 조약"
                          aria-label={`${editingPeriod.name} 이탈 사유`}
                          onChange={(changeEvent) =>
                            setEditingPeriod({
                              ...editingPeriod,
                              withdrawReason: changeEvent.target.value,
                            })
                          }
                        />
                      </SF.PeriodField>
                    </SF.PeriodPanelGrid>
                    <SF.PeriodPanelActions>
                      {editingPeriod.hasExisting && (
                        <button type="button" data-clear onClick={clearChipPeriod}>
                          시점 비우기
                        </button>
                      )}
                      <button type="button" onClick={() => setEditingPeriod(null)}>
                        취소
                      </button>
                      <button type="button" data-primary onClick={applyChipPeriod}>
                        적용
                      </button>
                    </SF.PeriodPanelActions>
                  </SF.PeriodPanel>
                )}

                {adding && (
                  <SF.QuickWrap>
                    <SF.QuickInput
                      type="text"
                      autoFocus
                      aria-label={`${index + 1}번 진영 인물·조직 빠른 추가`}
                      placeholder={`${sideNameOf(slot, index)}에 국가·인물·조직 검색…`}
                      value={slotQuickQueries[slot] ?? ''}
                      onFocus={() => {
                        setOpenSlotQuick(slot)
                        setActiveSlotResultIndex(0)
                      }}
                      onBlur={(blurEvent) => {
                        const emptyNow = !blurEvent.currentTarget.value.trim()
                        window.setTimeout(() => {
                          setOpenSlotQuick((current) => (current === slot ? null : current))
                          if (emptyNow) {
                            setAddingSlot((current) => (current === slot ? null : current))
                          }
                        }, 120)
                      }}
                      onChange={(change) => {
                        setSlotQuickQueries((prev) => ({
                          ...prev,
                          [slot]: change.target.value,
                        }))
                        setOpenSlotQuick(slot)
                        setActiveSlotResultIndex(0)
                      }}
                      onKeyDown={(keyEvent) => {
                        const candidates = getSlotQuickCandidates(slot)
                        if (keyEvent.key === 'ArrowDown') {
                          if (candidates.length === 0) return
                          keyEvent.preventDefault()
                          setActiveSlotResultIndex((prev) => (prev + 1) % candidates.length)
                        } else if (keyEvent.key === 'ArrowUp') {
                          if (candidates.length === 0) return
                          keyEvent.preventDefault()
                          setActiveSlotResultIndex(
                            (prev) => (prev - 1 + candidates.length) % candidates.length,
                          )
                        } else if (keyEvent.key === 'Enter' && !keyEvent.nativeEvent.isComposing) {
                          const target = candidates[activeSlotResultIndex] ?? candidates[0]
                          if (target) {
                            keyEvent.preventDefault()
                            assignQuickCandidateToSlot(slot, target)
                          }
                        } else if (keyEvent.key === 'Escape') {
                          setOpenSlotQuick(null)
                          setAddingSlot(null)
                          setSlotQuickQueries((prev) => ({ ...prev, [slot]: '' }))
                        }
                      }}
                    />
                    {openSlotQuick === slot && Boolean((slotQuickQueries[slot] ?? '').trim()) && (
                      <QuickResultBox role="listbox" aria-label={`${index + 1}번 진영 빠른 추가 후보`}>
                        {getSlotQuickCandidates(slot).length === 0 ? (
                          <QuickResultEmpty>일치하는 국가·인물·조직이 없습니다</QuickResultEmpty>
                        ) : (
                          getSlotQuickCandidates(slot).map((candidate, candIdx) => {
                            const CandidateIcon = SIDE_MEMBER_ICON[candidate.kind]
                            return (
                              <QuickResultButton
                                key={`${candidate.kind}:${candidate.id}`}
                                type="button"
                                role="option"
                                aria-selected={candIdx === activeSlotResultIndex}
                                $active={candIdx === activeSlotResultIndex}
                                onMouseDown={(mouseEvent) => {
                                  mouseEvent.preventDefault()
                                  assignQuickCandidateToSlot(slot, candidate)
                                }}
                              >
                                <QuickResultName>
                                  <CandidateIcon
                                    size={12}
                                    aria-hidden
                                    style={{ marginRight: 5, verticalAlign: -1 }}
                                  />
                                  {candidate.name}
                                </QuickResultName>
                                {candidate.subtitle && (
                                  <QuickResultMeta>{candidate.subtitle}</QuickResultMeta>
                                )}
                              </QuickResultButton>
                            )
                          })
                        )}
                      </QuickResultBox>
                    )}
                  </SF.QuickWrap>
                )}
              </SF.SideBody>
              </SF.SideColumn>
            </Fragment>
          )
        })}
        </SF.SideColumns>

        {draggedMember && draggedMember.fromSlot !== null && unassignedCount === 0 && (
          <SF.UnassignDrop
            role="group"
            aria-label="진영 배정 해제 드롭 영역"
            $dragOver={dragOverTarget === 'UNASSIGNED'}
            {...dropTargetProps('UNASSIGNED')}
          >
            여기에 놓으면 진영 배정이 풀립니다
          </SF.UnassignDrop>
        )}

        {creatingGroupSlot && (
          <PersonGroupCreateModal
            defaultType="FACTION"
            defaultName={names[SIDE_SLOTS.indexOf(creatingGroupSlot)] ?? ''}
            defaultCountryId={defaultCountryId}
            defaultHistoricalCountryId={defaultHistoricalCountryId}
            defaultMembers={drafts.persons
              .filter(
                (person) =>
                  personAssignment?.[person.personId] === creatingGroupSlot,
              )
              .map((person) => ({ id: person.personId, name: person.name }))}
            candidatePersons={drafts.persons.map((person) => ({
              id: person.personId,
              name: person.name,
            }))}
            onClose={() => setCreatingGroupSlot(null)}
            onCreated={(createdGroup) => {
              const targetSlot = creatingGroupSlot
              setCreatingGroupSlot(null)
              void applyPersonGroupToSlot(targetSlot, createdGroup)
            }}
          />
        )}
    </SF.SidesCanvas>
  )
}

// ─── 성립·소멸 ───────────────────────────────────────────────────────────

type CountryPairRole = 'FOUNDED' | 'DISSOLVED' | 'INITIATOR' | 'TARGET'

function StatehoodField({
  mode = 'statehood',
  participants,
  participantName,
  onAdd,
  onAssignRole,
  onQuickAddCountryWithRole,
  availableCountries = [],
  availableHistoricalCountries = [],
  onRemove,
  playClickSound,
}: {
  mode?: 'statehood' | 'warDeclaration'
  participants: EventCountryParticipant[]
  participantName: (row: EventCountryParticipant) => string
  onAdd: (role: CountryPairRole) => void
  onAssignRole?: (key: string, role: CountryPairRole) => void
  onQuickAddCountryWithRole?: (
    target: { countryId?: string; historicalCountryId?: string },
    role: CountryPairRole,
  ) => void
  availableCountries?: Array<{ id: string; name: string }>
  availableHistoricalCountries?: Array<{
    id: string
    name: string
    foundedYear?: number | null
    dissolvedYear?: number | null
  }>
  onRemove: (key: string) => void
  playClickSound: () => void
}) {
  const isWarDeclaration = mode === 'warDeclaration'
  const [slotQueries, setSlotQueries] = useState<Record<CountryPairRole, string>>({
    FOUNDED: '',
    DISSOLVED: '',
    INITIATOR: '',
    TARGET: '',
  })
  const [openRoleSlot, setOpenRoleSlot] = useState<CountryPairRole | null>(null)
  const [activeCandidateIdx, setActiveCandidateIdx] = useState(0)

  const slots: Array<{
    role: CountryPairRole
    label: string
    hint: string
    add: string
    shortAssignLabel: string
  }> = isWarDeclaration
    ? [
        {
          role: 'INITIATOR',
          label: '선포국',
          hint: '개전 주도',
          add: '선포국 고르기',
          shortAssignLabel: '선포국',
        },
        {
          role: 'TARGET',
          label: '대상국',
          hint: '피선포',
          add: '대상국 고르기',
          shortAssignLabel: '대상국',
        },
      ]
    : [
        {
          role: 'FOUNDED',
          label: '세워진 나라',
          hint: '건국 · 독립 · 신설',
          add: '세워진 나라 고르기',
          shortAssignLabel: '세워진 나라',
        },
        {
          role: 'DISSOLVED',
          label: '무너진 나라',
          hint: '멸망 · 해체 · 병합',
          add: '무너진 나라 고르기',
          shortAssignLabel: '무너진 나라',
        },
      ]
  const activeRoleSet = new Set<string>(slots.map((slot) => slot.role))
  const unassigned = participants.filter((row) => !row.role || !activeRoleSet.has(row.role))

  const getRoleQuickCandidates = (role: CountryPairRole) => {
    const needle = (slotQueries[role] ?? '').trim().toLowerCase()
    if (!needle) return []
    const alreadyInRoleKeys = new Set(
      participants
        .filter((row) => row.role === role)
        .map((row) => participantKey(row)),
    )
    const seenKeys = new Set<string>()
    const results: Array<{
      key: string
      label: string
      meta?: string
      countryId?: string
      historicalCountryId?: string
      isExistingParticipant: boolean
    }> = []

    for (const row of participants) {
      const key = participantKey(row)
      if (alreadyInRoleKeys.has(key) || seenKeys.has(key)) continue
      const label = participantName(row)
      if (!label || !label.toLowerCase().includes(needle)) continue
      seenKeys.add(key)
      results.push({
        key,
        label,
        meta: '참여국',
        countryId: row.countryId ?? undefined,
        historicalCountryId: row.historicalCountryId ?? undefined,
        isExistingParticipant: true,
      })
    }

    for (const histCountry of availableHistoricalCountries) {
      const key = `h:${histCountry.id}`
      if (alreadyInRoleKeys.has(key) || seenKeys.has(key)) continue
      if (!histCountry.name.toLowerCase().includes(needle)) continue
      seenKeys.add(key)
      results.push({
        key,
        label: histCountry.name,
        meta: '역사국가',
        historicalCountryId: histCountry.id,
        isExistingParticipant: participants.some(
          (row) => participantKey(row) === key,
        ),
      })
    }

    for (const modernCountry of availableCountries) {
      const key = `m:${modernCountry.id}`
      if (alreadyInRoleKeys.has(key) || seenKeys.has(key)) continue
      if (!modernCountry.name.toLowerCase().includes(needle)) continue
      seenKeys.add(key)
      results.push({
        key,
        label: modernCountry.name,
        meta: '현대국가',
        countryId: modernCountry.id,
        isExistingParticipant: participants.some(
          (row) => participantKey(row) === key,
        ),
      })
    }

    return results.slice(0, 6)
  }

  const pickRoleCandidate = (
    role: CountryPairRole,
    candidate: {
      key: string
      countryId?: string
      historicalCountryId?: string
      isExistingParticipant: boolean
    },
  ) => {
    playClickSound()
    if (candidate.isExistingParticipant && onAssignRole) {
      onAssignRole(candidate.key, role)
    } else if (onQuickAddCountryWithRole) {
      onQuickAddCountryWithRole(
        {
          countryId: candidate.countryId,
          historicalCountryId: candidate.historicalCountryId,
        },
        role,
      )
    } else if (onAssignRole) {
      onAssignRole(candidate.key, role)
    }
    setSlotQueries((prev) => ({ ...prev, [role]: '' }))
    setOpenRoleSlot(null)
    setActiveCandidateIdx(0)
  }

  return (
    <StatehoodCanvas
      data-core-record={isWarDeclaration ? 'warDeclaration' : 'statehood'}
    >
      <StatehoodGrid>
        {slots.map((slot) => {
          const rows = participants.filter((row) => row.role === slot.role)
          const candidates = getRoleQuickCandidates(slot.role)
          return (
            <StatehoodCard key={slot.role}>
              <StatehoodSlotHead>
                <StatehoodSlotTitleGroup>
                  <StatehoodIconCircle $role={slot.role} aria-hidden="true">
                    {slot.role === 'DISSOLVED' || slot.role === 'TARGET' ? (
                      <FiShield size={13.5} />
                    ) : (
                      <FiFlag size={13.5} />
                    )}
                  </StatehoodIconCircle>
                  <SlotLabel>{slot.label}</SlotLabel>
                  <StatehoodSlotHint>{slot.hint}</StatehoodSlotHint>
                </StatehoodSlotTitleGroup>
                <StatehoodPickBtn
                  type="button"
                  aria-label={slot.add}
                  onClick={() => {
                    playClickSound()
                    onAdd(slot.role)
                  }}
                >
                  목록 선택
                </StatehoodPickBtn>
              </StatehoodSlotHead>

              {rows.length > 0 && (
                <StatehoodSelectedList>
                  {rows.map((row) => (
                    <StatehoodSelectedPill
                      key={participantKey(row)}
                      $role={slot.role}
                    >
                      <span>{participantName(row)}</span>
                      <StatehoodRemoveBtn
                        type="button"
                        aria-label={`${participantName(row)} 빼기`}
                        onClick={() => onRemove(participantKey(row))}
                      >
                        <FiX size={13} />
                      </StatehoodRemoveBtn>
                    </StatehoodSelectedPill>
                  ))}
                </StatehoodSelectedList>
              )}

              {onAssignRole && unassigned.length > 0 && (
                <StatehoodInlineUnassigned
                  role="group"
                  aria-label={`${slot.label} 빠른 배정 후보`}
                >
                  <StatehoodUnassignedLead>참여국</StatehoodUnassignedLead>
                  {unassigned.map((row) => {
                    const key = participantKey(row)
                    const name = participantName(row)
                    return (
                      <StatehoodAssignBtn
                        key={`${slot.role}-${key}`}
                        type="button"
                        aria-label={`${name} ${slot.label}로 지정`}
                        onClick={() => {
                          playClickSound()
                          onAssignRole(key, slot.role)
                        }}
                      >
                        + {name}
                      </StatehoodAssignBtn>
                    )
                  })}
                </StatehoodInlineUnassigned>
              )}

              <SideQuickSearchWrap>
                <StatehoodSearchInput
                  type="text"
                  aria-label={`${slot.label} 빠른 검색`}
                  placeholder={`${slot.label} 검색 후 Enter…`}
                  value={slotQueries[slot.role] ?? ''}
                  onFocus={() => {
                    setOpenRoleSlot(slot.role)
                    setActiveCandidateIdx(0)
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setOpenRoleSlot((current) =>
                        current === slot.role ? null : current,
                      )
                    }, 120)
                  }}
                  onChange={(changeEvent) => {
                    setSlotQueries((prev) => ({
                      ...prev,
                      [slot.role]: changeEvent.target.value,
                    }))
                    setOpenRoleSlot(slot.role)
                    setActiveCandidateIdx(0)
                  }}
                  onKeyDown={(keyEvent) => {
                    if (keyEvent.key === 'ArrowDown') {
                      if (candidates.length === 0) return
                      keyEvent.preventDefault()
                      setActiveCandidateIdx(
                        (prev) => (prev + 1) % candidates.length,
                      )
                    } else if (keyEvent.key === 'ArrowUp') {
                      if (candidates.length === 0) return
                      keyEvent.preventDefault()
                      setActiveCandidateIdx(
                        (prev) =>
                          (prev - 1 + candidates.length) % candidates.length,
                      )
                    } else if (
                      keyEvent.key === 'Enter' &&
                      !keyEvent.nativeEvent.isComposing
                    ) {
                      const target =
                        candidates[activeCandidateIdx] ?? candidates[0]
                      if (target) {
                        keyEvent.preventDefault()
                        pickRoleCandidate(slot.role, target)
                      }
                    } else if (keyEvent.key === 'Escape') {
                      setOpenRoleSlot(null)
                    }
                  }}
                />
                {openRoleSlot === slot.role &&
                  Boolean((slotQueries[slot.role] ?? '').trim()) && (
                    <QuickResultBox
                      role="listbox"
                      aria-label={`${slot.label} 빠른 검색 결과`}
                    >
                      {candidates.length === 0 ? (
                        <QuickResultEmpty>
                          일치하는 국가가 없습니다
                        </QuickResultEmpty>
                      ) : (
                        candidates.map((candidate, candIdx) => (
                          <QuickResultButton
                            key={candidate.key}
                            type="button"
                            role="option"
                            aria-selected={candIdx === activeCandidateIdx}
                            $active={candIdx === activeCandidateIdx}
                            onMouseDown={(mouseEvent) => {
                              mouseEvent.preventDefault()
                              pickRoleCandidate(slot.role, candidate)
                            }}
                          >
                            <QuickResultName>
                              + {candidate.label}
                            </QuickResultName>
                            {candidate.meta && (
                              <QuickResultMeta>
                                {candidate.meta}
                              </QuickResultMeta>
                            )}
                          </QuickResultButton>
                        ))
                      )}
                    </QuickResultBox>
                  )}
              </SideQuickSearchWrap>
            </StatehoodCard>
          )
        })}
      </StatehoodGrid>
      {isWarDeclaration && (
        <StatehoodFootnote>
          선전포고의 법적·헌정 정본(개전 유형·수반·의회 표결·종전 조약)은 국가 상세 › 군사 › 선전포고 원장에서 설정합니다.
        </StatehoodFootnote>
      )}
    </StatehoodCanvas>
  )
}

// ─── 조약 ────────────────────────────────────────────────────────────────

function TreatyField({
  drafts,
  update,
  eventTitle,
  participantCount = 0,
  playClickSound,
  onPick,
}: {
  drafts: RegisterFacetDrafts
  update: (patch: Partial<RegisterFacetDrafts>) => void
  eventTitle: string
  participantCount?: number
  playClickSound?: () => void
  onPick: () => void
}) {
  const treaty = drafts.treaty
  const suggested = treatyNameFromEventTitle(eventTitle.trim())
  const [quickQuery, setQuickQuery] = useState('')
  const [activeResultIndex, setActiveResultIndex] = useState(0)
  const [isQuickDismissed, setIsQuickDismissed] = useState(false)

  const treatyQuickSearchQuery = useQuery({
    queryKey: ['treaties', 'quick-search', quickQuery.trim()],
    queryFn: () =>
      treatyApi.getAll({ search: quickQuery.trim() || undefined, take: 20 }),
    enabled: quickQuery.trim().length >= 1,
    staleTime: 60_000,
  })

  const quickTreatyMatches = useMemo(() => {
    const needle = quickQuery.trim().toLowerCase()
    if (!needle) return []
    const currentLinkedId =
      treaty.mode === 'link' ? treaty.treatyId : undefined
    return (treatyQuickSearchQuery.data?.items ?? [])
      .filter(
        (item) =>
          item.id !== currentLinkedId &&
          item.name.toLowerCase().includes(needle),
      )
      .slice(0, 6)
  }, [quickQuery, treatyQuickSearchQuery.data, treaty])

  const selectQuickTreaty = (item: { id: string; name: string }) => {
    playClickSound?.()
    update({
      treaty: { mode: 'link', treatyId: item.id, treatyName: item.name },
    })
    setQuickQuery('')
    setActiveResultIndex(0)
  }

  return (
    /* data-core-record — 세부 안내의 '맺어진 조약'을 누르면 여기로 온다(event-type-field) */
    <S.FormRow data-core-record="treaty">
      <S.FormLabel as="span">
        맺어진 조약<RecordOptionalTag>(선택)</RecordOptionalTag>
      </S.FormLabel>
      <S.FormField>
        <KitChipGroup role="radiogroup" aria-label="조약 기록 방법">
          {(
            [
              ['create', '이 사건으로 새 조약 만들기'],
              ['link', '이미 있는 조약 잇기'],
              ['none', '나중에'],
            ] as const
          ).map(([mode, label]) => (
            <KitChoiceChip
              key={mode}
              type="button"
              role="radio"
              aria-checked={treaty.mode === mode}
              $selected={treaty.mode === mode}
              onClick={() => {
                if (mode === 'create') update({ treaty: { mode: 'create', name: '' } })
                else if (mode === 'link') onPick()
                else update({ treaty: { mode: 'none' } })
              }}
            >
              {label}
            </KitChoiceChip>
          ))}
        </KitChipGroup>
        {treaty.mode === 'create' && (
          <TreatyCard>
            <TreatyCreateHeader>
              <S.Input
                aria-label="새 조약 이름"
                placeholder={
                  suggested
                    ? `${suggested} (비워 두면 사건명으로 자동 생성)`
                    : '조약 이름 (비워 두면 사건명으로 자동 생성)'
                }
                value={treaty.name}
                onChange={(change) =>
                  update({
                    treaty: { mode: 'create', name: change.target.value },
                  })
                }
              />
              {suggested && treaty.name.trim() !== suggested && (
                <TreatySuggestBtn
                  type="button"
                  aria-label="추천 조약명 채우기"
                  onClick={() => {
                    playClickSound?.()
                    update({ treaty: { mode: 'create', name: suggested } })
                  }}
                >
                  + 추천 조약명 채우기 ({suggested})
                </TreatySuggestBtn>
              )}
            </TreatyCreateHeader>
            <TreatyMetaHint>
              {participantCount > 0
                ? `참여국 ${participantCount}곳이 서명국으로 함께 등록됩니다`
                : '참여국을 추가하면 서명국으로 함께 등록됩니다'}
            </TreatyMetaHint>
          </TreatyCard>
        )}
        {treaty.mode === 'link' && (
          <TreatyCard>
            <PersonRowHeader>
              <RowName>📜 {treaty.treatyName}</RowName>
              <PersonRowActions>
                <KitAddButton type="button" onClick={onPick}>
                  바꾸기
                </KitAddButton>
                <KitRemoveButton
                  type="button"
                  aria-label="조약 빼기"
                  onClick={() => update({ treaty: { mode: 'none' } })}
                >
                  <FiX size={14} />
                </KitRemoveButton>
              </PersonRowActions>
            </PersonRowHeader>
          </TreatyCard>
        )}
        {treaty.mode !== 'create' && (
          <OrgActionRow style={{ marginTop: 8 }}>
            <QuickSearchAnchor
              onBlur={(blurEvent) => {
                if (
                  !blurEvent.currentTarget.contains(
                    blurEvent.relatedTarget as Node | null,
                  )
                ) {
                  setIsQuickDismissed(true)
                }
              }}
            >
              <QuickSearchInput
                type="search"
                aria-label="조약 빠른 검색"
                placeholder="기존 조약 이름 검색 후 Enter로 즉시 연결 (예: 베르사유 조약)"
                value={quickQuery}
                onFocus={() => setIsQuickDismissed(false)}
                onChange={(changeEvent) => {
                  setQuickQuery(changeEvent.target.value)
                  setActiveResultIndex(0)
                  setIsQuickDismissed(false)
                }}
                onKeyDown={(keyEvent) => {
                  if (keyEvent.key === 'ArrowDown') {
                    if (quickTreatyMatches.length > 0) {
                      keyEvent.preventDefault()
                      setIsQuickDismissed(false)
                      setActiveResultIndex(
                        (prev) => (prev + 1) % quickTreatyMatches.length,
                      )
                    }
                  } else if (keyEvent.key === 'ArrowUp') {
                    if (quickTreatyMatches.length > 0) {
                      keyEvent.preventDefault()
                      setIsQuickDismissed(false)
                      setActiveResultIndex(
                        (prev) =>
                          (prev - 1 + quickTreatyMatches.length) %
                          quickTreatyMatches.length,
                      )
                    }
                  } else if (keyEvent.key === 'Enter') {
                    if (quickTreatyMatches.length > 0) {
                      keyEvent.preventDefault()
                      const target =
                        quickTreatyMatches[
                          Math.min(
                            activeResultIndex,
                            quickTreatyMatches.length - 1,
                          )
                        ] ?? quickTreatyMatches[0]
                      selectQuickTreaty(target)
                    }
                  } else if (keyEvent.key === 'Escape' && quickQuery) {
                    keyEvent.preventDefault()
                    setQuickQuery('')
                    setActiveResultIndex(0)
                  }
                }}
              />
              {quickQuery.trim() && !isQuickDismissed && (
                <QuickResultBox
                  role="region"
                  aria-label="조약 빠른 검색 결과"
                >
                  {quickTreatyMatches.length > 0 ? (
                    quickTreatyMatches.map((treatyMatch, treatyIdx) => (
                      <QuickResultButton
                        key={treatyMatch.id}
                        type="button"
                        $active={treatyIdx === activeResultIndex}
                        onMouseEnter={() => setActiveResultIndex(treatyIdx)}
                        onClick={() => selectQuickTreaty(treatyMatch)}
                      >
                        <QuickResultName>
                          + 📜 {treatyMatch.name}
                        </QuickResultName>
                        {treatyMatch.signDate && (
                          <QuickResultMeta>
                            {treatyMatch.signDate.slice(0, 10)}
                          </QuickResultMeta>
                        )}
                      </QuickResultButton>
                    ))
                  ) : (
                    <QuickResultEmpty>
                      {treatyQuickSearchQuery.isFetching
                        ? '조약 검색 중…'
                        : `‘${quickQuery.trim()}’에 맞는 조약이 없습니다.`}
                    </QuickResultEmpty>
                  )}
                </QuickResultBox>
              )}
            </QuickSearchAnchor>
          </OrgActionRow>
        )}
      </S.FormField>
    </S.FormRow>
  )
}

// ─── 인물 ────────────────────────────────────────────────────────────────

function PersonListField({
  coreRecordKey,
  label,
  people,
  onChange,
  onAdd,
  onQuickCreate,
  addLabel,
  withRole = false,
  personContext,
  eventStartDate,
  playClickSound,
  onImportContemporaryLeaders,
  importingContemporaryLeaders = false,
  sideAssignment,
}: {
  coreRecordKey?: string
  label: string
  people: PickedPerson[]
  onChange: (next: PickedPerson[]) => void
  onAdd: () => void
  onQuickCreate?: (initialName: string) => void
  addLabel: string
  withRole?: boolean
  personContext?: PersonPickerContext
  /** 사건 시작일 — 인물의 '당시 나이'를 재는 데 쓴다 */
  eventStartDate?: string | null
  playClickSound?: () => void
  onImportContemporaryLeaders?: () => void
  importingContemporaryLeaders?: boolean
  sideAssignment?: {
    activeSlots: SideSlot[]
    assignedByPersonId: Record<string, SideSlot>
    onToggleSlot: (personId: string, slot: SideSlot) => void
  }
}) {
  const [quickQuery, setQuickQuery] = useState('')
  /** 직접 짚은 검색 결과 — 짚지 않았으면(null) 그때 활동할 수 있던 첫 사람 */
  const [pointedResultIndex, setActiveResultIndex] = useState<number | null>(null)
  const [isQuickDismissed, setIsQuickDismissed] = useState(false)
  const [focusedPersonRoleId, setFocusedPersonRoleId] = useState<string | null>(
    null,
  )
  const [draggingPersonId, setDraggingPersonId] = useState<string | null>(null)
  const [dragOverPersonId, setDragOverPersonId] = useState<string | null>(null)

  const handlePersonDrop = (
    dragEvent: React.DragEvent<HTMLDivElement>,
    targetPersonId: string,
  ) => {
    dragEvent.preventDefault()
    const rawData = dragEvent.dataTransfer?.getData('text/plain') ?? ''
    const sourcePersonId =
      draggingPersonId ||
      (rawData.startsWith('person-order:')
        ? rawData.slice('person-order:'.length)
        : '')
    setDraggingPersonId(null)
    setDragOverPersonId(null)
    if (!sourcePersonId || sourcePersonId === targetPersonId) return
    const fromIdx = people.findIndex(
      (item) => item.personId === sourcePersonId,
    )
    const toIdx = people.findIndex((item) => item.personId === targetPersonId)
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return
    playClickSound?.()
    const reordered = [...people]
    const [moved] = reordered.splice(fromIdx, 1)
    if (!moved) return
    reordered.splice(toIdx, 0, moved)
    onChange(reordered)
  }

  const personsQuery = useQuery({
    queryKey: ['persons', 'all'],
    queryFn: getAllPersons,
    enabled:
      Boolean(personContext) ||
      quickQuery.trim().length >= 1 ||
      people.length > 0,
    staleTime: 5 * 60_000,
  })

  /* 고른 인물의 얼굴·생몰·국적 — 행 머리에 신원 한 줄(동명이인을 행 안에서 가른다) */
  const personById = useMemo(() => {
    const map = new Map<string, PersonResponseDto>()
    for (const person of personsQuery.data ?? []) map.set(person.id, person)
    return map
  }, [personsQuery.data])

  const moment = useMemo(
    () => eventMomentOf(eventStartDate, personContext?.fromYear),
    [eventStartDate, personContext?.fromYear],
  )
  const lineup = useMemo(
    () => lineupPeople(personsQuery.data ?? [], personContext, moment),
    [personContext, personsQuery.data, moment],
  )
  const chosenIds = useMemo(
    () => new Set(people.map((item) => item.personId)),
    [people],
  )
  const sideColorOf = (personId: string) => {
    const slot = sideAssignment?.assignedByPersonId[personId]
    return slot ? SIDE_SLOT_DOT[slot] : null
  }

  const quickPersonMatches = useMemo<PersonResponseDto[]>(() => {
    const needle = quickQuery.trim()
    if (!needle) return []
    const existingIds = new Set(people.map((item) => item.personId))
    return (personsQuery.data ?? [])
      .filter(
        (person) =>
          !existingIds.has(person.id) &&
          matchesQuery(searchHaystack(person), needle),
      )
      .sort(comparePersons(personContext ? 'relevance' : 'name', personContext))
      .sort(
        (left, right) =>
          Number(couldTakePart(right, moment)) - Number(couldTakePart(left, moment)),
      )
      .slice(0, 6)
  }, [quickQuery, personsQuery.data, people, personContext, moment])
  /* 그때 어린아이였거나 없던 사람은 Enter로 바로 들어가지 않는다 — 화살표로 짚거나 눌러야 들어간다 */
  const firstLikely = quickPersonMatches[0] && couldTakePart(quickPersonMatches[0], moment) ? 0 : -1
  const activeResultIndex = Math.min(
    pointedResultIndex ?? firstLikely,
    quickPersonMatches.length - 1,
  )

  const addQuickPerson = (person: PersonResponseDto) => {
    if (people.some((item) => item.personId === person.id)) return
    playClickSound?.()
    const displayName = getPersonDisplayName(person)
    onChange([...people, { personId: person.id, name: displayName }])
    setQuickQuery('')
    setActiveResultIndex(null)
  }

  /** 초상을 다시 누르면 빠진다 — 적어 둔 글이 있으면 먼저 묻는다 */
  const toggleLineupPerson = async (person: PersonResponseDto) => {
    const chosen = people.find((item) => item.personId === person.id)
    if (!chosen) {
      addQuickPerson(person)
      return
    }
    if (chosen.role?.trim() || chosen.note?.trim()) {
      const confirmed = await confirm({
        title: `${chosen.name}을(를) 뺄까요?`,
        message: '적어 둔 역할과 행적도 함께 지워집니다.',
        confirmLabel: '빼기',
      })
      if (!confirmed) return
    }
    playClickSound?.()
    onChange(people.filter((item) => item.personId !== person.id))
  }

  return (
    <S.FormRow data-core-record={coreRecordKey}>
      <S.FormLabel as="span">
        {label}
        <RecordOptionalTag>(선택)</RecordOptionalTag>
      </S.FormLabel>
      <S.FormField>
        <OrgActionRow>
          <QuickSearchAnchor
            onBlur={(blurEvent) => {
              if (
                !blurEvent.currentTarget.contains(
                  blurEvent.relatedTarget as Node | null,
                )
              ) {
                setIsQuickDismissed(true)
              }
            }}
          >
            <SearchLeadIcon aria-hidden>
              <FiUser size={14} />
            </SearchLeadIcon>
            <PersonSearchInput
              type="search"
              aria-label={`${label} 빠른 검색`}
              placeholder="인물 이름 검색 후 Enter로 즉시 추가 (예: 로베스피에르, 당통)"
              value={quickQuery}
              onFocus={() => setIsQuickDismissed(false)}
              onChange={(changeEvent) => {
                setQuickQuery(changeEvent.target.value)
                setActiveResultIndex(null)
                setIsQuickDismissed(false)
              }}
              onKeyDown={(keyEvent) => {
                if (keyEvent.key === 'ArrowDown') {
                  if (quickPersonMatches.length > 0) {
                    keyEvent.preventDefault()
                    setIsQuickDismissed(false)
                    setActiveResultIndex(
                      (activeResultIndex + 1) % quickPersonMatches.length,
                    )
                  }
                } else if (keyEvent.key === 'ArrowUp') {
                  if (quickPersonMatches.length > 0) {
                    keyEvent.preventDefault()
                    setIsQuickDismissed(false)
                    setActiveResultIndex(
                      activeResultIndex <= 0
                        ? quickPersonMatches.length - 1
                        : activeResultIndex - 1,
                    )
                  }
                } else if (keyEvent.key === 'Enter') {
                  if (quickPersonMatches.length > 0) {
                    keyEvent.preventDefault()
                    const target = quickPersonMatches[activeResultIndex]
                    if (target) addQuickPerson(target)
                  }
                } else if (keyEvent.key === 'Escape' && quickQuery) {
                  keyEvent.preventDefault()
                  setQuickQuery('')
                  setActiveResultIndex(null)
                }
              }}
            />
            {quickQuery.trim() && !isQuickDismissed && (
              <QuickResultBox
                role="region"
                aria-label={`${label} 빠른 검색 결과`}
              >
                {quickPersonMatches.length > 0 ? (
                  quickPersonMatches.map((personMatch, personIdx) => {
                    const displayName = getPersonDisplayName(personMatch)
                    const spanLabel = lifeSpanLabel(personMatch)
                    const age = ageLabel(personMatch, moment)
                    const likely = couldTakePart(personMatch, moment)
                    const metaText = [
                      age ?? (likely ? null : '당시 활동하지 않음'),
                      spanLabel,
                      officeLabel(personMatch, moment) ?? headlineOffice(personMatch),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <QuickResultButton
                        key={personMatch.id}
                        type="button"
                        $active={personIdx === activeResultIndex}
                        onMouseEnter={() => {
                          if (likely) setActiveResultIndex(personIdx)
                        }}
                        onClick={() => addQuickPerson(personMatch)}
                      >
                        <QuickResultIdentity>
                          <PersonFace
                            size={24}
                            src={personMatch.profileImageUrl ?? null}
                            name={displayName}
                          />
                          <QuickResultName>{displayName}</QuickResultName>
                        </QuickResultIdentity>
                        {metaText && (
                          <QuickResultMeta>{metaText}</QuickResultMeta>
                        )}
                      </QuickResultButton>
                    )
                  })
                ) : (
                  <QuickResultEmpty>
                    {personsQuery.isFetching
                      ? '인물 검색 중…'
                      : `‘${quickQuery.trim()}’에 맞는 인물이 없습니다.`}
                  </QuickResultEmpty>
                )}
                {quickPersonMatches.length > 0 && firstLikely < 0 && (
                  <QuickResultEmpty>
                    모두 그때 활동하기 어려웠던 사람입니다. Enter로는 들어가지 않으니 맞다면 눌러서 고르세요.
                  </QuickResultEmpty>
                )}
                {onQuickCreate && (
                  <QuickResultCreateButton
                    type="button"
                    onClick={() => {
                      const trimmed = quickQuery.trim()
                      playClickSound?.()
                      setQuickQuery('')
                      onQuickCreate(trimmed)
                    }}
                  >
                    + &lsquo;{quickQuery.trim()}&rsquo; 새 인물로 빠른 등록
                  </QuickResultCreateButton>
                )}
                <QuickResultCreateButton
                  type="button"
                  onClick={() => {
                    playClickSound?.()
                    setQuickQuery('')
                    onAdd()
                  }}
                >
                  🔍 전체 인물 검색 · 새 인물 등록 창 열기
                </QuickResultCreateButton>
              </QuickResultBox>
            )}
            <SearchInsideButton type="button" onClick={onAdd}>
              <FiUsers size={13} aria-hidden />
              {addLabel}
            </SearchInsideButton>
          </QuickSearchAnchor>
        </OrgActionRow>
        <LineupHead>
          <strong>
            {personContext?.fromYear != null
              ? `${personContext.fromYear <= 0 ? `기원전 ${1 - personContext.fromYear}` : personContext.fromYear}년의 인물들`
              : personContext?.countryIds?.length
                ? '참여국 인물들'
                : '인물들'}
          </strong>
          {!personContext && (
            <span>기간이나 참여국을 적으면 그때의 인물들이 여기 섭니다</span>
          )}
          {onImportContemporaryLeaders && (
            <LineupAction
              type="button"
              disabled={importingContemporaryLeaders}
              title="참여국들의 시작일 당시 재임·재위 중인 국가원수·정부수반·군주를 한 번에 불러옵니다"
              onClick={onImportContemporaryLeaders}
            >
              <FiUsers size={13} aria-hidden />
              {importingContemporaryLeaders
                ? '정상·수반 불러오는 중…'
                : '참여국 당시 정상·수반 불러오기'}
            </LineupAction>
          )}
        </LineupHead>
        <PersonLineup
          label={label}
          people={lineup.main}
          others={lineup.others}
          moment={moment}
          chosenIds={chosenIds}
          colorOf={sideColorOf}
          onToggle={(person) => void toggleLineupPerson(person)}
          onCreate={
            onQuickCreate
              ? () => {
                  playClickSound?.()
                  onQuickCreate('')
                }
              : undefined
          }
          playClickSound={playClickSound}
        />
        {people.length > 0 && (
          <>
          <LineupHead>
            <strong>
              고른 인물 {people.length}
            </strong>
          </LineupHead>
          <CastGrid>
            {people.map((person) => (
              <CastCard
                key={person.personId}
                $dragOver={dragOverPersonId === person.personId}
                draggable={people.length > 1}
                onDragStart={(dragEvent) => {
                  setDraggingPersonId(person.personId)
                  dragEvent.dataTransfer?.setData(
                    'text/plain',
                    `person-order:${person.personId}`,
                  )
                }}
                onDragOver={(dragEvent) => {
                  if (people.length <= 1) return
                  dragEvent.preventDefault()
                  if (dragOverPersonId !== person.personId) {
                    setDragOverPersonId(person.personId)
                  }
                }}
                onDragLeave={(dragEvent) => {
                  if (
                    !dragEvent.currentTarget.contains(
                      dragEvent.relatedTarget as Node | null,
                    )
                  ) {
                    setDragOverPersonId((current) =>
                      current === person.personId ? null : current,
                    )
                  }
                }}
                onDrop={(dragEvent) =>
                  handlePersonDrop(dragEvent, person.personId)
                }
                onDragEnd={() => {
                  setDraggingPersonId(null)
                  setDragOverPersonId(null)
                }}
              >
                <CastHead>
                  <CastIdentity>
                    {people.length > 1 && (
                      <PersonDragHandle
                        aria-hidden
                        title="드래그하여 인물 순서 변경"
                      >
                        ⠿
                      </PersonDragHandle>
                    )}
                    {(() => {
                      const record = personById.get(person.personId)
                      const lifespan = record ? personLifespanLabel(record) : ''
                      const office = record ? officeLabel(record, moment) : null
                      const countryName = record?.country?.name ?? ''
                      const age = record ? ageLabel(record, moment) : null
                      const flag =
                        (record?.country as { flagEmoji?: string | null } | null | undefined)
                          ?.flagEmoji ?? ''
                      return (
                        <>
                          <CastPortrait
                            style={
                              { '--side': sideColorOf(person.personId) ?? undefined } as React.CSSProperties
                            }
                          >
                            <PersonPortrait
                              src={record?.profileImageUrl ?? null}
                              name={person.name}
                            />
                          </CastPortrait>
                          <IdentityText>
                            <RowName>{person.name}</RowName>
                            {(lifespan || office || countryName || age) && (
                              <IdentityMeta>
                                {lifespan && <span>{lifespan}</span>}
                                {age && <span>{age}</span>}
                                {(office || countryName) && (
                                  <span>
                                    {flag ? `${flag} ` : ''}
                                    {office ?? countryName}
                                  </span>
                                )}
                              </IdentityMeta>
                            )}
                          </IdentityText>
                        </>
                      )
                    })()}
                  </CastIdentity>
                  <CastActions>
                    {sideAssignment && (
                      <InlineSideGroup
                        role="group"
                        aria-label={`${person.name} 진영 선택`}
                      >
                        {sideAssignment.activeSlots.map((slot, slotIdx) => {
                          const isAssigned =
                            sideAssignment.assignedByPersonId[
                              person.personId
                            ] === slot
                          return (
                            <InlineSideBtn
                              key={slot}
                              type="button"
                              $active={isAssigned}
                              aria-pressed={isAssigned}
                              aria-label={`${person.name} ${slotIdx + 1}편 토글`}
                              onClick={() => {
                                playClickSound?.()
                                sideAssignment.onToggleSlot(
                                  person.personId,
                                  slot,
                                )
                              }}
                            >
                              {slotIdx + 1}편
                            </InlineSideBtn>
                          )
                        })}
                      </InlineSideGroup>
                    )}
                    <KitRemoveButton
                      type="button"
                      aria-label={`${person.name} 빼기`}
                      onClick={() =>
                        onChange(
                          people.filter(
                            (item) => item.personId !== person.personId,
                          ),
                        )
                      }
                    >
                      <FiX size={14} />
                    </KitRemoveButton>
                  </CastActions>
                </CastHead>
                {withRole && (
                  <RowRoleWrap
                    onBlur={(blurEvent) => {
                      if (
                        !blurEvent.currentTarget.contains(
                          blurEvent.relatedTarget as Node | null,
                        )
                      ) {
                        setFocusedPersonRoleId((previous) =>
                          previous === person.personId ? null : previous,
                        )
                      }
                    }}
                  >
                    <CastTextarea
                      aria-label={`${person.name}이(가) 한 일`}
                      placeholder="사건에서의 구체적 역할 (예: 프랑크 원정군 총지휘 · 다뉴브 친정)"
                      maxLength={100}
                      rows={Math.min(
                        3,
                        Math.max(
                          1,
                          (person.role ?? '').split('\n').length,
                          (person.role ?? '').length > 52 ? 2 : 1,
                        ),
                      )}
                      value={person.role ?? ''}
                      onFocus={() => setFocusedPersonRoleId(person.personId)}
                      onChange={(change) =>
                        onChange(
                          people.map((item) =>
                            item.personId === person.personId
                              ? { ...item, role: change.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                    {(focusedPersonRoleId === person.personId ||
                      Boolean((person.role ?? '').trim())) && (
                      <PersonRolePresetBar
                        role="group"
                        aria-label={`${person.name} 한 일 빠른 입력`}
                      >
                        {focusedPersonRoleId === person.personId && (
                          <>
                            <OrgRoleLabel>빠른 배역</OrgRoleLabel>
                            {PERSON_ROLE_PRESETS.map((preset) => {
                              const isPresetActive =
                                (person.role ?? '').trim() === preset
                              return (
                                <PersonRolePresetChip
                                  key={preset}
                                  type="button"
                                  $active={isPresetActive}
                                  aria-pressed={isPresetActive}
                                  aria-label={`${person.name} 역할 ${preset} 지정`}
                                  onMouseDown={(mouseEvent) =>
                                    mouseEvent.preventDefault()
                                  }
                                  onClick={() => {
                                    playClickSound?.()
                                    onChange(
                                      people.map((item) =>
                                        item.personId === person.personId
                                          ? {
                                              ...item,
                                              role: isPresetActive
                                                ? ''
                                                : preset,
                                            }
                                          : item,
                                      ),
                                    )
                                    setFocusedPersonRoleId(null)
                                  }}
                                >
                                  {isPresetActive
                                    ? `✓ ${preset}`
                                    : `+ ${preset}`}
                                </PersonRolePresetChip>
                              )
                            })}
                          </>
                        )}
                        {Boolean((person.role ?? '').trim()) && (
                          <PersonRoleClearBtn
                            type="button"
                            aria-label={`${person.name} 역할 비우기`}
                            onClick={() => {
                              playClickSound?.()
                              onChange(
                                people.map((item) =>
                                  item.personId === person.personId
                                    ? { ...item, role: '' }
                                    : item,
                                ),
                              )
                            }}
                          >
                            비우기
                          </PersonRoleClearBtn>
                        )}
                      </PersonRolePresetBar>
                    )}
                    <CastTextarea
                      aria-label={`${person.name} 주요 행적`}
                      placeholder="주요 행적 · 구체적 경위 서술 (선택 · 사건 상세 및 인물 연보에 함께 표시)"
                      rows={Math.min(
                        5,
                        Math.max(
                          1,
                          (person.note ?? '').split('\n').length,
                          (person.note ?? '').length > 52 ? 2 : 1,
                        ),
                      )}
                      value={person.note ?? ''}
                      onChange={(change) =>
                        onChange(
                          people.map((item) =>
                            item.personId === person.personId
                              ? { ...item, note: change.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </RowRoleWrap>
                )}
              </CastCard>
            ))}
          </CastGrid>
          </>
        )}
      </S.FormField>
    </S.FormRow>
  )
}

// ─── 고르기 창 ───────────────────────────────────────────────────────────

const PICKER_TITLE: Record<PickerKind, string> = {
  persons: '참여 인물 고르기',
  power: '취임·즉위한 인물 고르기',
  organizations: '기업·조직 고르기',
  treaty: '조약 고르기',
  election: '선거 고르기',
}

/**
 * 기록마다 후보를 찾는 창 — 하나의 SelectModal을 종류만 바꿔 쓴다. 인물·조약은 서버 검색, 조직·선거는
 * 목록을 받아 이름으로 거른다(서버 검색 파라미터가 없다).
 */
function RecordPickers({
  kind,
  orgScopeFilter = 'all',
  onClose,
  drafts,
  update,
  onPersonsChange,
  personContext,
  defaultCountryId,
  defaultHistoricalCountryId,
  initialQuery,
  initialCreateMode,
}: {
  kind: PickerKind | null
  orgScopeFilter?: 'orgs' | 'parties' | 'companies' | 'all'
  onClose: () => void
  drafts: RegisterFacetDrafts
  update: (patch: Partial<RegisterFacetDrafts>) => void
  onPersonsChange: (persons: PickedPerson[]) => void
  personContext?: PersonPickerContext
  defaultCountryId?: string
  defaultHistoricalCountryId?: string
  initialQuery?: string
  initialCreateMode?: boolean
}) {
  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term, 250, kind ?? '')
  const query = useQuery({
    queryKey: [
      'register-record-candidates',
      kind,
      kind === 'treaty' ? debounced : '',
      kind === 'organizations' ? orgScopeFilter : '',
    ],
    // 인물(참여·권력)은 공용 인물 고르기가 스스로 받는다
    enabled: Boolean(kind) && kind !== 'persons' && kind !== 'power',
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: async (): Promise<SelectOption[]> => {
      if (kind === 'treaty') {
        const list = await treatyApi.getAll({ search: debounced.trim() || undefined, take: 50 })
        return list.items.map((treaty) => ({ value: treaty.id, label: treaty.name, description: treaty.signDate?.slice(0, 10) }))
      }
      if (kind === 'organizations') {
        if (orgScopeFilter === 'parties') {
          const parties = await politicalPartyApi.getAll()
          return parties.map((p) => ({
            value: p.id,
            label: p.name,
            description: [
              p.shortName,
              p.historicalCountry?.name ?? p.country?.name ?? null,
              p.position ? POLITICAL_POSITION_LABEL[p.position] : null,
            ]
              .filter(Boolean)
              .join(' · '),
          }))
        }
        const organizations = await getOrganizations(
          nestiaApiService.getConnection(),
          orgScopeFilter === 'companies'
            ? { type: 'COMPANY' }
            : orgScopeFilter === 'orgs'
              ? { excludeCompanies: true }
              : undefined,
        )
        return organizations
          .filter((org) =>
            orgScopeFilter === 'companies'
              ? org.type === 'COMPANY'
              : orgScopeFilter === 'orgs'
                ? org.type !== 'COMPANY' &&
                  org.type !== 'POLITICAL_PARTY' &&
                  org.type !== 'GOVERNMENT_AGENCY'
                : org.type !== 'POLITICAL_PARTY' &&
                  org.type !== 'GOVERNMENT_AGENCY',
          )
          .map((organization) => ({
            value: organization.id,
            label: organization.name,
            description:
              organization.type && ORGANIZATION_TYPE_LABEL[organization.type]
                ? ORGANIZATION_TYPE_LABEL[organization.type]
                : undefined,
          }))
      }
      if (kind === 'election') {
        const elections = await getElections()
        return elections.map((election) => ({
          value: election.id,
          label: election.name,
          description: election.pollDate?.slice(0, 10),
        }))
      }
      return []
    },
  })
  const options = useMemo(() => {
    const all = query.data ?? []
    // 서버 검색이 아닌 목록은 이름으로 거른다
    if (kind === 'organizations' || kind === 'election') {
      const needle = term.trim().toLowerCase()
      return needle ? all.filter((option) => String(option.label).toLowerCase().includes(needle)) : all
    }
    return all
  }, [query.data, kind, term])

  if (!kind) return null
  const close = () => {
    setTerm('')
    onClose()
  }
  /*
   * 인물은 프로젝트 공용 인물 고르기로 — 예전엔 범용 SelectModal에 이름만 30명씩 떠서 동명이인을
   * 가를 수 없었다(생몰·나라·직위가 없었다). 이미 고른 인물은 빼고, 고를 때마다 끝에 붙인다.
   */
  if (kind === 'persons' || kind === 'power') {
    const list = kind === 'persons' ? drafts.persons : drafts.power
    return (
      <PersonPickerModal
        title={PICKER_TITLE[kind]}
        multiSelect
        allowCreate
        defaultCountryId={defaultCountryId}
        defaultHistoricalCountryId={defaultHistoricalCountryId}
        initialQuery={initialQuery}
        initialCreateMode={initialCreateMode}
        context={personContext}
        excludeIds={list.map((person) => person.personId)}
        excludeReason="이미 고른 인물은 목록에서 뺐습니다."
        onSelect={(personId, name) => {
          const next = [...list, { personId, name }]
          if (kind === 'persons') onPersonsChange(next)
          else update({ power: next })
        }}
        onClose={close}
      />
    )
  }
  const labelOf = (value: string) => String(options.find((option) => option.value === value)?.label ?? '')
  const multiple = kind === 'organizations'
  const selectedValues =
    kind === 'organizations'
      ? orgScopeFilter === 'parties'
        ? (drafts.politicalParties ?? []).map((p) => p.id)
        : drafts.organizations.map((organization) => organization.id)
      : []

  const onSelect = (value: string) => {
    if (kind === 'organizations') {
      if (orgScopeFilter === 'parties') {
        const current = drafts.politicalParties ?? []
        const next = current.some((p) => p.id === value)
          ? current.filter((p) => p.id !== value)
          : [...current, { id: value, name: labelOf(value), role: 'PRINCIPAL' as const }]
        update({ politicalParties: next })
        return
      }
      const next = drafts.organizations.some((organization) => organization.id === value)
        ? drafts.organizations.filter((organization) => organization.id !== value)
        : [...drafts.organizations, { id: value, name: labelOf(value), role: 'PRINCIPAL' as const }]
      update({ organizations: next })
      return
    }
    if (kind === 'treaty') update({ treaty: { mode: 'link', treatyId: value, treatyName: labelOf(value) } })
    if (kind === 'election') update({ election: { id: value, name: labelOf(value) } })
    close()
  }

  return (
    <SelectModal
      isOpen
      onClose={close}
      title={PICKER_TITLE[kind]}
      options={options}
      multiple={multiple}
      selectedValues={multiple ? selectedValues : undefined}
      onSelect={onSelect}
      searchable
      searchPlaceholder="이름으로 검색"
      onQueryChange={setTerm}
      isLoading={query.isLoading}
      isSearching={query.isFetching || term !== debounced}
      hasError={query.isError}
      onRetry={() => void query.refetch()}
    />
  )
}

// ─── 스타일 ──────────────────────────────────────────────────────────────

const ParentImportBanner = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#fafafa'};
`

const ParentImportBannerText = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.45;
`

const ParentImportButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) => `${theme.colors.primary}12`};
  color: ${({ theme }) => S.activeInk(theme)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    background: ${({ theme }) => `${theme.colors.primary}20`};
  }
`

const RowList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
`

const OrgActionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

const OrgRow = styled.div<{ $role?: EventOrganizationRole }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 11px 13px;
  border-radius: 11px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#ffffff'};
  box-shadow: none;
`

const OrgRoleBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  min-width: 0;
`

const OrgRoleLabel = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
`

const OrgRoleHintText = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const OrgRoleChipGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 2.5px;
  border-radius: 9px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f2f2f2'};
`

const OrgRoleChipBtn = styled.button<{ $active: boolean }>`
  height: 25px;
  padding: 0 9px;
  border: none;
  border-radius: 6px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'
      : 'transparent'};
  box-shadow: none;
  color: ${({ $active, theme }) =>
    $active
      ? `var(--active-domain-text, ${S.activeInk(theme)})`
      : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

/** 초상 줄·고른 인물 위의 작은 제목 줄 */
const LineupHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-height: 28px;
  margin-top: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12px;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 13px;
    font-weight: 700;
  }
`

const LineupAction = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  margin-left: auto;
  padding: 0 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
`

const CastGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
  align-items: start;
  gap: 12px;
`

/** 고른 인물 한 사람의 카드 — 초상·이름·당시 나이 아래 그가 한 일 */
const CastCard = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid
    ${({ $dragOver, theme }) =>
      $dragOver ? theme.colors.primary : S.getC(theme).border.light};
  border-radius: 14px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#ffffff'};
`

const CastHead = styled.div`
  position: relative;
  min-width: 0;
`

const CastIdentity = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
  min-height: 84px;
  padding-right: 52px;

  /* 이름·신원이 여러 줄이어도 아래 진영 단추와 겹치지 않게 */
  > :last-child {
    padding-bottom: 38px;
  }

  /* 순서 손잡이는 빼기 단추 왼쪽 — 초상 앞에 서면 이름 줄이 밀린다 */
  > span[title] {
    position: absolute;
    top: 8px;
    right: 34px;
  }
`

const CastPortrait = styled.span`
  position: relative;
  flex: none;
  width: 70px;
  height: 80px;
  margin: 2px;
  border-radius: 12px;
  box-shadow: 0 0 0 2px var(--side, ${({ theme }) => S.getC(theme).border.light});
`

/** 진영 고르기는 이름 아래, 빼기는 카드 오른쪽 위 */
const CastActions = styled.div`
  position: absolute;
  inset: 0 0 0 86px;
  display: flex;
  align-items: flex-end;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
  > button:last-child {
    position: absolute;
    top: 0;
    right: 0;
  }
`

const PersonDragHandle = styled.span`
  font-size: 13px;
  line-height: 1;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: grab;
  user-select: none;
`

const PersonRowHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  min-width: 0;
`

const PersonRowActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  flex-shrink: 0;
`

const RowRoleWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;

  > input,
  > textarea {
    width: 100%;
  }
`

const PersonRolePresetBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
`

const PersonSuggestionBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 6px;
  margin-top: 2px;
  font-size: 11.5px;
`

const SuggestionMoreChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px dashed ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const PersonRoleClearBtn = styled.button`
  height: 24px;
  padding: 0 8px;
  margin-left: auto;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
  }
`

const RowRoleTextarea = styled.textarea`
  min-width: 0;
  min-height: 36px;
  padding: 7px 11px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.16)' : '#fafafa'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 13px;
  line-height: 1.45;
  letter-spacing: -0.01em;
  resize: vertical;
  transition: border-color 0.15s ease, box-shadow 0.15s ease,
    background-color 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:hover {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    background: ${({ theme }) => S.getC(theme).background.content};
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`

/** 카드 안 글 칸 — 안내 글이 잘리지 않게 글 길이만큼 자란다 */
const CastTextarea = styled(RowRoleTextarea)`
  field-sizing: content;
  border-radius: 10px;
`

const PersonRolePresetChip = styled.button<{ $active?: boolean }>`
  height: 25px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.primary : S.getC(theme).border.light};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? `${theme.colors.primary}25`
        : `${theme.colors.primary}12`
      : S.getC(theme).background.content};
  color: ${({ $active, theme }) =>
    $active ? S.activeInk(theme) : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

const TreatyCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
  padding: 11px 13px;
  border-radius: 11px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#ffffff'};
  box-shadow: none;
`

const TreatyCreateHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;

  > input {
    flex: 1 1 220px;
    min-width: 0;
  }
`

const TreatySuggestBtn = styled.button`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => `${theme.colors.primary}45`};
  background: ${({ theme }) => `${theme.colors.primary}12`};
  color: ${({ theme }) => S.activeInk(theme)};
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => `${theme.colors.primary}20`};
  }
`

const TreatyMetaHint = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const InlineSideGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 32px;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f2f2f2'};
  flex-shrink: 0;
`

const InlineSideBtn = styled.button<{ $active: boolean }>`
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: none;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'
      : 'transparent'};
  box-shadow: none;
  color: ${({ $active, theme }) =>
    $active
      ? `var(--active-domain-text, ${S.activeInk(theme)})`
      : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const QuickSearchAnchor = styled.div`
  position: relative;
  flex: 1 1 200px;
  min-width: 0;

  /* 좁은 화면 — 입력 칸은 전폭, 옆 버튼은 모두 다음 줄에 함께. 예전엔 버튼마다 줄바꿈이 제각각이었다
     (국가 추가=아래 줄, 인물 고르기=같은 줄, 새 인물 등록=아래 줄) */
  @media (max-width: 768px) {
    flex-basis: 100%;
  }
`

const QuickSearchInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 40px;
  padding: 0 13px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.045)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 13.5px;
  box-shadow: none;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:hover:not(:focus) {
    border-color: ${({ theme }) => theme.colors.border.default};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`

/* 진영 칸 밖(인물·조직 빠른 검색)에서도 쓰는 부품 */
const SideNewGroupBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

const SideQuickSearchWrap = styled.div`
  position: relative;
  min-width: 0;
  margin-top: 2px;
`

const SideQuickInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 12px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-style: solid;
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`


/* 성립·소멸 칸의 '참여국에서 지정' 줄 */
const UnassignedBar = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 10px;
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px dashed
    ${({ $dragOver, theme }) =>
      $dragOver ? theme.colors.primary : S.getC(theme).border.default};
  background: ${({ $dragOver, theme }) =>
    $dragOver
      ? `${theme.colors.primary}12`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.02)'
        : '#fafafa'};
  transition: border-color 0.14s ease, background 0.14s ease;
`

const UnassignedLabel = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-right: 2px;
`

const UnassignedChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 5px 3px 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
  font-size: 12px;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
`

const UnassignedName = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const UnassignedAssignButton = styled.button`
  padding: 2px 7px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  border-radius: 999px;
  background: ${({ theme }) => S.getC(theme).background.section};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;

  &:hover {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => `${theme.colors.primary}12`};
  }
`

const QuickResultBox = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  max-height: 260px;
  overflow-y: auto;
  padding: 6px;
  border-radius: 12px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1e1e26' : '#ffffff')};
  box-shadow: none;
`

const QuickResultButton = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: 7px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : '#f2f2f2'
      : 'transparent'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  text-align: left;
  cursor: pointer;
`

/** 빠른 검색 결과 머리 — 작은 얼굴 + 이름(예전 '+ 👤' 글자 아이콘 대신) */
const QuickResultIdentity = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

const QuickResultName = styled.span`
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const QuickResultMeta = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 55%;
`

const QuickResultEmpty = styled.div`
  padding: 8px 10px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const QuickResultCreateButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 7px 10px;
  margin-top: 2px;
  border: none;
  border-top: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: transparent;
  color: ${({ theme }) => S.activeInk(theme)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#fafafa'};
  }
`

const RowName = styled.span`
  min-width: 0;
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
  overflow-wrap: anywhere;
`

const rowControl = `
  height: 34px;
  border-radius: 8px;
  font-family: inherit;
  font-size: 13px;
  letter-spacing: -0.01em;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
`

const RowInput = styled.input`
  ${rowControl}
  min-width: 0;
  padding: 0 11px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
  color: ${({ theme }) => theme.colors.text.primary};

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:hover {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`

const RowSelect = styled.select<{ $highlighted?: boolean }>`
  ${rowControl}
  appearance: none;
  height: 30px;
  padding: 0 26px 0 9px;
  border: 1px solid
    ${({ $highlighted, theme }) =>
      $highlighted ? theme.colors.primary : S.getC(theme).border.default};
  background-color: ${({ $highlighted, theme }) =>
    $highlighted
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.14)'
        : 'rgba(128, 128, 128, 0.06)'
      : S.getC(theme).background.content};
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
  color: ${({ $highlighted, theme }) =>
    $highlighted ? S.activeInk(theme) : theme.colors.text.primary};
  font-size: 12px;
  font-weight: ${({ $highlighted }) => ($highlighted ? 700 : 600)};
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`

const sideSlotAccentColor = (slot: SideSlot | undefined): string => {
  switch (slot) {
    case 'A':
      return '#1d4ed8'
    case 'B':
      return '#c2593f'
    case 'C':
      return '#2b7a69'
    default:
      return '#6b5ca5'
  }
}

const StatehoodCanvas = styled.div`
  container: statehood-layout / inline-size;
  width: 100%;
  padding: 6px 0 12px;
`

const StatehoodGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px 36px;
  align-items: start;
  min-width: 0;

  @container statehood-layout (min-width: 620px) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
`

const StatehoodCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 0;
  border: none;
  background: transparent;
  min-width: 0;
`

const StatehoodSlotHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 9px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const StatehoodSlotTitleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
`

const statehoodRoleTone = (role: CountryPairRole): string =>
  role === 'DISSOLVED' || role === 'TARGET'
    ? '#f43f5e'
    : role === 'INITIATOR'
      ? '#2563eb'
      : '#10b981'

const StatehoodIconCircle = styled.span<{ $role: CountryPairRole }>`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: ${({ $role, theme }) =>
    theme.mode === 'dark'
      ? `color-mix(in srgb, ${statehoodRoleTone($role)} 72%, #ffffff)`
      : statehoodRoleTone($role)};
  background: ${({ $role, theme }) =>
    `color-mix(in srgb, ${statehoodRoleTone($role)} ${theme.mode === 'dark' ? 22 : 13}%, transparent)`};
`

const SlotLabel = styled.span`
  font-size: 14px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const StatehoodSlotHint = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const StatehoodPickBtn = styled.button`
  flex-shrink: 0;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 0.13s ease,
    background 0.13s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.08)'};
  }
`

const StatehoodSelectedList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
`

const StatehoodSelectedPill = styled.span<{ $role: CountryPairRole }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 7px 0 13px;
  border-radius: 999px;
  border: none;
  background: ${({ $role, theme }) =>
    `color-mix(in srgb, ${statehoodRoleTone($role)} ${theme.mode === 'dark' ? 20 : 11}%, transparent)`};
  font-size: 13px;
  font-weight: 650;
  color: ${({ $role, theme }) =>
    theme.mode === 'dark'
      ? `color-mix(in srgb, ${statehoodRoleTone($role)} 68%, #ffffff)`
      : `color-mix(in srgb, ${statehoodRoleTone($role)} 80%, #111827)`};
`

const StatehoodRemoveBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 21px;
  height: 21px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  opacity: 0.72;
  cursor: pointer;

  &:hover {
    opacity: 1;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.08)'};
  }
`

const StatehoodInlineUnassigned = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const StatehoodUnassignedLead = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-right: 2px;
`

const StatehoodAssignBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 0.13s ease,
    background 0.13s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.085)'};
  }
`

const StatehoodSearchInput = styled.input`
  width: 100%;
  box-sizing: border-box;
  height: 38px;
  padding: 0 15px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.055)'
      : 'rgba(15, 23, 42, 0.042)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  transition:
    border-color 0.14s ease,
    background 0.14s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:hover:not(:focus) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.085)'
        : 'rgba(15, 23, 42, 0.068)'};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) => theme.colors.background.primary};
  }
`

const OptionalRecordsStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 0 4px;
`

const OptionalSoftPillBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 0.14s ease,
    background 0.14s ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.08)'};
  }

  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }
`

const StatehoodFootnote = styled.p`
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RecordOptionalTag = styled.span`
  margin-left: 4px;
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => S.getC(theme).text.muted};
`

/* 버튼 안 괄호 예시 — 문구는 그대로, 굵기·색만 한 단계 내려 동작 이름(앞부분)이 먼저 읽히게 */
const AddButtonExample = styled.span`
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* 검색 칸 앞 종류 아이콘 — 참여 인물 칸이 다른 검색 칸과 같은 빈 상자로 보이지 않게 */
const SearchLeadIcon = styled.span`
  position: absolute;
  left: 13px;
  top: 20px;
  transform: translateY(-50%);
  display: inline-flex;
  color: ${({ theme }) => S.activeInk(theme)};
  opacity: 0.75;
  pointer-events: none;
  z-index: 1;
`

const IconQuickSearchInput = styled(QuickSearchInput)`
  padding-left: 35px;
`

const PersonSearchInput = styled(IconQuickSearchInput)`
  padding-right: 132px;
`

/** 검색 칸 안의 '인물 고르기' — 참여 국가 단계의 '전체 목록'과 같은 자리 */
const SearchInsideButton = styled.button`
  position: absolute;
  top: 5px;
  right: 5px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border: none;
  border-radius: 7px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const GhostAddButton = styled(KitAddButton)`
  && {
    height: 40px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.227)'
          : 'rgba(128, 128, 128, 0.24)'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : 'rgba(128, 128, 128, 0.07)'};
    box-shadow: none;
    color: ${({ theme }) => S.activeInk(theme)};
    font-weight: 700;
  }
  &&:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : 'rgba(128, 128, 128, 0.13)'};
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

