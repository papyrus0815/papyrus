import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  FiArrowDown,
  FiBarChart2,
  FiBriefcase,
  FiCheck,
  FiFlag,
  FiGitBranch,
  FiGitMerge,
  FiList,
  FiPlus,
  FiRepeat,
  FiShield,
  FiSliders,
  FiUserPlus,
  FiUsers,
  FiZap,
} from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import { eventTypeFeatures, findReplacementForMismatchedCountry } from '@/entities/event/model'
import {
  ledgerAccent,
  ledgerHairline,
  ledgerHoverFill,
  ledgerSubtleFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { getAllCountries } from '@/shared/api/countries'
import { type Observation, type ObservationSubjectType } from '@/shared/api/evidence'
import { type EventSide, listEventSideUnits, type SideUnitView } from '@/shared/api/event-sides'
import { type UpdateEventDto } from '@/shared/api/events'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import { getOfficeHoldingTimeline, officeHoldingTimelineKey } from '@/shared/api/sovereign-reigns'
import { militaryUnitTypeLabelKo } from '@/shared/lib/military-unit-type-label'
import { pathKeys } from '@/shared/router'
import { PopoverMenu, type PopoverMenuEntry } from '@/shared/ui/popover-menu'
import { PersonGroupCreateModal } from '@/widgets/person/person-group-create-modal/person-group-create-modal'

import * as S from '../styles'
import { type EventDetail, eventKeys, eventObservationsQueryOptions } from '../use-event-detail'
import { type PatchOptions } from '../use-undoable-patch'
import {
  ActorsInfographicBoard,
  computeSideConfrontationStats,
  ConfrontationRatioStrip,
} from './actors/actors-infographic-board'
import { ActorsLedgerTable } from './actors/actors-ledger-table'
import {
  countDistinctNations,
  countryRowKey,
  countrySideByParticipationValueOf,
  countrySideMapOf,
  DELEGATION_PREVIEW_COUNT,
  delegationKeyOf,
  effectivePersonSide,
  enrichHistoricalCountryRows,
  groupDelegations,
  type HistoricalBridgeMeta,
  isCrossSidePerson,
  participationOptionsOf,
  PERSON_PREVIEW_COUNT,
  personNameOf,
  shouldCollapse,
  sortCountriesByImportance,
} from './actors/actors.lib'
import {
  ActorsCanvas,
  ActorSectionBody,
  ActorSectionCard,
  ActorSectionHead,
  ActorSectionHeadActions,
  ActorSectionTitleGroup,
  ActorSectionTitleRow,
  ActorsHeader,
  ActorsHeaderLeft,
  ActorsHeaderRight,
  ActorsSummary,
  CountryList,
  CrossSideLabel,
  DelegationList,
  DelegationMore,
  GroupCount,
  GroupLabel,
  HeaderControlBtn,
  ManageBanner,
  PersonList,
  ShowAllToggle,
  SideColumns,
  SideCountryList,
  SideGroup,
} from './actors/actors.styles'
import { CountryLinkModal } from './actors/country-link-modal'
import { ActorCountryRow } from './actors/country-row'
import { PersonLinkModal } from './actors/person-link-modal'
import { SidesAiPanel } from './actors/sides-ai-panel'
import { ActorPersonRow } from './actors/person-row'
import { SideColumnHeader } from './actors/side-column-header'
import { SideTimelineStrip } from './actors/side-timeline-strip'
import { useActorMutations } from './actors/use-actor-mutations'
import { useSideManagement } from './actors/use-side-management'
import {
  type BridgeCountry,
  type CountryHeads,
  describeHeads,
  eventWindow,
  headsForCountry,
  type OfficeHoldingRow,
} from './contemporary-heads.lib'
import { toAxisSpan } from './development-timeline.lib'
import { EventTabEmptyState } from './event-tab-empty-state'
import { groupBySide, makeSideRootOf } from './hero-countries.lib'
import { ObservationFormModal, type ObservationSubjectOption } from './observation-form-modal'
import { withSideColors } from './side-colors'

type ActorsViewMode = 'board' | 'ledger'

interface CountryLinkTarget {
  open: boolean
  defaultSideId?: string | null
  initialRowKey?: string | null
}

interface PersonLinkTarget {
  open: boolean
  defaultParticipationValue?: string
  defaultSideId?: string | null
  countryName?: string | null
  initialPersonId?: string | null
  initialCreateMode?: boolean
}

interface DetailActorsProps {
  event: EventDetail
  departmentCount?: number
  readOnly?: boolean
  /** 참여 탭 전체에 아직 아무 기록이 없을 때 — 하위 빈 섹션 대신 단일 빈 상태를 세운다 */
  fullTabEmpty?: boolean
  onOpenExtendedActors?: () => void
  onPatch: (patch: UpdateEventDto, opts?: PatchOptions) => void
  onPersonClick: (personId: string) => void
  onCountryClick: (countryId: string) => void
  onStartSides?: () => void
  /** 상단 AI 허브에서 '대립 진영 자동 편성'을 눌렀을 때 AI 패널을 여는 순번 신호 */
  openSidesAiSeq?: number
  /** 참여 요약판의 '수치 자세히' — 결과·수치 탭으로 */
  onShowMetrics?: () => void
  /** 진영 칼럼의 '전투서열(ORBAT)' — 전력·결과·수치 탭의 전투서열 섹션으로 */
  onShowOrbat?: () => void
}

export function DetailActors({
  event,
  departmentCount = 0,
  readOnly = false,
  fullTabEmpty = false,
  onOpenExtendedActors,
  onPatch,
  onPersonClick,
  onCountryClick,
  onStartSides,
  openSidesAiSeq = 0,
  onShowMetrics,
  onShowOrbat,
}: DetailActorsProps) {
  const [viewMode, setViewMode] = useState<ActorsViewMode>('board')
  const [showInfographic, setShowInfographic] = useState(true)
  const [countryLinkTarget, setCountryLinkTarget] = useState<CountryLinkTarget>({
    open: false,
  })
  const [personLinkTarget, setPersonLinkTarget] = useState<PersonLinkTarget>({
    open: false,
  })
  const [manageMode, setManageMode] = useState(false)
  /** 'AI로 진영 정리' 패널 — 참여 판 위에 펼친다 */
  const [sidesAiOpen, setSidesAiOpen] = useState(false)
  const handledSidesAiSeqRef = useRef(openSidesAiSeq)
  useEffect(() => {
    if (openSidesAiSeq > handledSidesAiSeqRef.current) {
      handledSidesAiSeqRef.current = openSidesAiSeq
      setSidesAiOpen(true)
    }
  }, [openSidesAiSeq])
  const [showAllPersons, setShowAllPersons] = useState(false)
  const [openDelegations, setOpenDelegations] = useState<Set<string>>(() => new Set())
  const [editingObservation, setEditingObservation] = useState<
    | Observation
    | {
        kind: 'new'
        subjectType: ObservationSubjectType
        subjectId: string
      }
    | null
  >(null)

  const actors = useActorMutations({ event, onPatch })
  const { persons, countryRows: rawCountryRows } = actors
  const sideManager = useSideManagement({ event, actors, enabled: !readOnly })
  const features = useMemo(() => eventTypeFeatures(event.type, event.domain), [event.type, event.domain])

  const { data: observations = [] } = useQuery(eventObservationsQueryOptions(event.id))
  const { data: sideUnits = [] } = useQuery<SideUnitView[]>({
    queryKey: eventKeys.sideUnits(event.id),
    queryFn: () => listEventSideUnits(event.id),
    staleTime: 30_000,
    enabled: (event.sides ?? []).length > 0,
  })
  const figuresByParticipant = useMemo(() => {
    const byParticipant = new Map<string, typeof observations>()
    for (const observation of observations) {
      if (observation.subjectType !== 'EVENT_PARTICIPANT') continue
      byParticipant.set(observation.subjectId, [
        ...(byParticipant.get(observation.subjectId) ?? []),
        observation,
      ])
    }
    return byParticipant
  }, [observations])

  const hasHistoricalCountries = useMemo(
    () => rawCountryRows.some((row) => row.isHistorical),
    [rawCountryRows],
  )
  const hasExistenceMismatch = useMemo(
    () => rawCountryRows.some((row) => Boolean(row.existenceWarning)),
    [rawCountryRows],
  )
  const shouldLoadCountryCatalog = hasHistoricalCountries || (!readOnly && hasExistenceMismatch)

  const { data: allModern = [] } = useQuery({
    queryKey: ['countries', 'all'],
    queryFn: getAllCountries,
    enabled: shouldLoadCountryCatalog,
    staleTime: 5 * 60_000,
  })
  const { data: allHistorical = [] } = useQuery({
    queryKey: ['historical-countries'],
    queryFn: getAllHistoricalCountries,
    enabled: shouldLoadCountryCatalog || rawCountryRows.length > 0,
    staleTime: 5 * 60_000,
  })
  const { data: officeHoldings } = useQuery({
    queryKey: officeHoldingTimelineKey,
    queryFn: getOfficeHoldingTimeline,
    staleTime: 5 * 60_000,
    enabled: rawCountryRows.length > 0,
  })

  const countryRows = useMemo(
    () =>
      enrichHistoricalCountryRows(
        rawCountryRows,
        allHistorical as unknown as HistoricalBridgeMeta[],
        allModern,
      ),
    [rawCountryRows, allHistorical, allModern],
  )
  const distinctNationCount = useMemo(
    () => countDistinctNations(countryRows, allHistorical as unknown as HistoricalBridgeMeta[]),
    [countryRows, allHistorical],
  )

  const existingCountryKeys = useMemo(() => new Set(countryRows.map(countryRowKey)), [countryRows])

  const personContext = useMemo(() => {
    const span = toAxisSpan(event)
    const targetPartValue = personLinkTarget.defaultParticipationValue
    const scopedCountryId =
      targetPartValue && targetPartValue !== 'none'
        ? (targetPartValue.split(':')[1] ?? null)
        : null
    return {
      fromYear: span ? Math.floor(span.from) : null,
      toYear: span ? Math.floor(span.to) : null,
      countryIds: scopedCountryId ? [scopedCountryId] : countryRows.map((row) => row.id),
      label: personLinkTarget.countryName
        ? `이 사건 무렵 · ${personLinkTarget.countryName} 관련 인물`
        : '이 사건 무렵 · 참여국 인물',
    }
  }, [
    event,
    countryRows,
    personLinkTarget.defaultParticipationValue,
    personLinkTarget.countryName,
  ])

  const hintYearRange = useMemo(
    () => ({ startYear: personContext.fromYear, endYear: personContext.toYear }),
    [personContext.fromYear, personContext.toYear],
  )

  const countryPickerInitialKind = useMemo<'modern' | 'historical' | undefined>(() => {
    const refYear = personContext.toYear ?? personContext.fromYear
    if (refYear != null && refYear < 1945) return 'historical'
    if (countryRows.length > 0 && countryRows.every((row) => row.isHistorical)) {
      return 'historical'
    }
    return undefined
  }, [personContext.fromYear, personContext.toYear, countryRows])

  const replacementByRowKey = useMemo(() => {
    const map = new Map<string, { id: string; name: string; isHistorical: boolean }>()
    const refYear = personContext.fromYear ?? personContext.toYear
    if (readOnly || refYear == null || (allModern.length === 0 && allHistorical.length === 0)) {
      return map
    }
    for (const row of countryRows) {
      if (!row.isHistorical || !row.existenceWarning) continue
      const candidate = findReplacementForMismatchedCountry(
        { id: row.id, name: row.name },
        refYear,
        allModern,
        allHistorical,
        existingCountryKeys,
      )
      if (!candidate) continue
      const targetId = candidate.historicalCountryId ?? candidate.countryId
      if (!targetId) continue
      map.set(countryRowKey(row), {
        id: targetId,
        name: candidate.name,
        isHistorical: Boolean(candidate.historicalCountryId),
      })
    }
    return map
  }, [
    readOnly,
    personContext.fromYear,
    personContext.toYear,
    allModern,
    allHistorical,
    countryRows,
    existingCountryKeys,
  ])

  const headsByRowKey = useMemo(() => {
    const result = new Map<string, CountryHeads>()
    const window = eventWindow(event)
    if (!window || !officeHoldings || countryRows.length === 0) return result
    const rows = officeHoldings as OfficeHoldingRow[]
    const bridge = (allHistorical ?? []) as unknown as BridgeCountry[]
    const ownHistorical = new Set(
      (event.relatedHistoricalCountries ?? []).map((country) => country.id),
    )
    for (const row of countryRows) {
      const target = { kind: row.isHistorical ? ('H' as const) : ('C' as const), id: row.id }
      result.set(countryRowKey(row), headsForCountry(target, rows, window, bridge, ownHistorical))
    }
    return result
  }, [event, officeHoldings, allHistorical, countryRows])

  const totalCountries = countryRows.length
  const hasAnything = persons.length > 0 || totalCountries > 0
  /* 제목 줄 수 — 요약판의 '참여 주체 구성'이 하던 일(기관·정당·기구 수)을 여기로 모았다 */
  const institutionalCount =
    departmentCount + (event.politicalParties?.length ?? 0) + (event.organizations?.length ?? 0)
  const canManage = !readOnly && (persons.length > 1 || totalCountries > 1)
  const personsCollapsedBase = !showAllPersons && !manageMode
  const showAllToggleRef = useRef<HTMLButtonElement>(null)

  const participationOptions = useMemo(() => participationOptionsOf(countryRows), [countryRows])

  const countrySideByValue = useMemo(() => countrySideByParticipationValueOf(countryRows), [countryRows])

  const togglePersons = () => {
    const willCollapse = showAllPersons
    setShowAllPersons(!showAllPersons)
    if (willCollapse) {
      requestAnimationFrame(() => showAllToggleRef.current?.scrollIntoView({ block: 'center' }))
    }
  }

  useEffect(() => {
    if (!canManage && manageMode) setManageMode(false)
  }, [canManage, manageMode])

  const allSides = useMemo(() => event.sides ?? [], [event.sides])
  const countrySideByKey = useMemo(
    () => countrySideMapOf(event.relatedCountries, event.relatedHistoricalCountries),
    [event.relatedCountries, event.relatedHistoricalCountries],
  )
  const sideRootOf = useMemo(() => makeSideRootOf(allSides), [allSides])
  const sideUnitsByRootSideId = useMemo(() => {
    const grouped = new Map<string, SideUnitView[]>()
    for (const sideUnit of sideUnits) {
      const rootId = sideRootOf(sideUnit.sideId) ?? sideUnit.sideId
      const existing = grouped.get(rootId)
      if (existing) {
        existing.push(sideUnit)
      } else {
        grouped.set(rootId, [sideUnit])
      }
    }
    return grouped
  }, [sideUnits, sideRootOf])
  const rootSides = useMemo(() => {
    const byId = new Set(allSides.map((side) => side.id))
    return allSides
      .filter((side) => !side.parentSideId || !byId.has(side.parentSideId))
      .slice()
      .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0))
  }, [allSides])
  const rawSideById = useMemo(
    () => new Map<string, EventSide>(allSides.map((side) => [side.id, side])),
    [allSides],
  )

  const hasCountrySideAssignment = useMemo(
    () => countryRows.some((row) => Boolean(sideRootOf(row.sideId))),
    [countryRows, sideRootOf],
  )
  const hasPersonOnlySideAssignment = useMemo(
    () =>
      !hasCountrySideAssignment &&
      persons.some((personEntry) =>
        Boolean(sideRootOf(effectivePersonSide(personEntry, countrySideByKey).sideId)),
      ),
    [hasCountrySideAssignment, persons, sideRootOf, countrySideByKey],
  )
  const countrySideMode =
    !manageMode &&
    rootSides.length > 0 &&
    (hasCountrySideAssignment ||
      (!hasPersonOnlySideAssignment && (countryRows.length >= 2 || persons.length === 0)))

  const countrySideGroups = useMemo(() => {
    if (manageMode || rootSides.length === 0) return null
    if (readOnly) {
      const grouped = groupBySide(countryRows, allSides)
      return grouped
        ? grouped.map((group) => ({
            ...group,
            items: sortCountriesByImportance(group.items),
          }))
        : null
    }
    if (!countrySideMode) return null
    const grouped = rootSides.map((side) => ({
      sideId: side.id as string | null,
      label: side.name,
      items: sortCountriesByImportance(
        countryRows.filter((row) => sideRootOf(row.sideId) === side.id),
      ),
    }))
    const rest = sortCountriesByImportance(
      countryRows.filter((row) => sideRootOf(row.sideId) === null),
    )
    return rest.length > 0
      ? [...grouped, { sideId: null, label: '미배정 · 기타 참여', items: rest }]
      : grouped
  }, [manageMode, rootSides, readOnly, countryRows, allSides, countrySideMode, sideRootOf])

  const displayFlatCountries = useMemo(
    () => (manageMode ? countryRows : sortCountriesByImportance(countryRows)),
    [manageMode, countryRows],
  )

  /* 단일 국가 내전·정변·분당 등 국가가 진영으로 나뉘지 않을 때는 인물 섹션에서 진영 열을 세운다 */
  const personSideGroups = useMemo(() => {
    if (manageMode || countrySideGroups || rootSides.length === 0) return null
    if (readOnly) {
      const grouped = groupBySide(
        persons.map((entry) => ({
          entry,
          sideId: effectivePersonSide(entry, countrySideByKey).sideId,
        })),
        allSides,
      )
      return grouped
        ? grouped.map((group) => ({ ...group, items: group.items.map((item) => item.entry) }))
        : null
    }
    const grouped = rootSides.map((side) => ({
      sideId: side.id as string | null,
      label: side.name,
      items: persons.filter(
        (entry) => sideRootOf(effectivePersonSide(entry, countrySideByKey).sideId) === side.id,
      ),
    }))
    const rest = persons.filter(
      (entry) => sideRootOf(effectivePersonSide(entry, countrySideByKey).sideId) === null,
    )
    return rest.length > 0
      ? [...grouped, { sideId: null, label: '미배정 · 기타 참여', items: rest }]
      : grouped
  }, [manageMode, countrySideGroups, rootSides, readOnly, persons, countrySideByKey, allSides, sideRootOf])

  const coloredSides = useMemo(() => withSideColors(allSides), [allSides])
  const sideColorById = new Map(coloredSides.map((side) => [side.id, side.color] as const))
  const sideById = new Map(
    coloredSides.map(
      (side) =>
        [
          side.id,
          {
            name: side.name,
            color: side.color,
            outcome: side.outcome,
            outcomeNote: side.outcomeNote,
          },
        ] as const,
    ),
  )
  const sideOptions = useMemo(
    () =>
      coloredSides.length === 0
        ? []
        : [
            { value: 'none', label: '없음' },
            ...coloredSides.map((side) => ({
              value: side.id,
              label: side.name,
              color: side.color,
            })),
          ],
    [coloredSides],
  )

  const sideStats = useMemo(
    () =>
      computeSideConfrontationStats({
        sides: allSides,
        countryRows,
        persons,
        observations,
        sideUnits,
      }),
    [allSides, countryRows, persons, observations, sideUnits],
  )
  const sideStatPartsById = useMemo(
    () => new Map((sideStats?.items ?? []).map((item) => [item.id, item.headerStatParts] as const)),
    [sideStats],
  )

  const observationSubjects = useMemo<ObservationSubjectOption[]>(() => {
    const options: ObservationSubjectOption[] = [
      { subjectType: 'EVENT', subjectId: event.id, label: '사건 전체', color: null },
    ]
    for (const side of coloredSides) {
      options.push({
        subjectType: 'EVENT_SIDE',
        subjectId: side.id,
        label: side.name,
        color: side.color,
      })
    }
    for (const row of countryRows) {
      if (!row.participantId) continue
      options.push({
        subjectType: 'EVENT_PARTICIPANT',
        subjectId: row.participantId,
        label: row.name,
        color: row.sideId ? (sideColorById.get(row.sideId) ?? null) : null,
      })
    }
    for (const sideUnit of sideUnits) {
      const parentColor = sideColorById.get(sideUnit.sideId) ?? null
      const parentName = sideById.get(sideUnit.sideId)?.name
      options.push({
        subjectType: 'EVENT_SIDE_UNIT',
        subjectId: sideUnit.id,
        label: parentName ? `${parentName} · ${sideUnit.unit.name}` : `부대 · ${sideUnit.unit.name}`,
        color: parentColor,
      })
    }
    return options
  }, [event.id, coloredSides, countryRows, sideUnits, sideColorById, sideById])

  /*
   * 소속국과 다른 편에 선 인물(내전 등) — 나라가 진영별로 갈려 있을 때 소속국 줄 밑에 두면 반대편 묶음
   * 안에 서 버린다. 대표단에서 빼서 **자기 진영 묶음 끝**에 세운다. 그 진영 묶음이 없으면(나라 없는
   * 진영) 단독 목록으로 내린다 — 어디에도 안 보이는 일은 없게.
   */
  const crossSidePersons = countrySideGroups
    ? persons.filter((entry) => isCrossSidePerson(entry, countrySideByKey, sideRootOf))
    : []
  const shownSideGroupIds = new Set((countrySideGroups ?? []).map((group) => group.sideId).filter(Boolean))
  const crossSideByGroup = new Map<string, typeof persons>()
  const crossSideOrphans: typeof persons = []
  for (const entry of crossSidePersons) {
    const rootId = sideRootOf(entry.sideId)
    if (rootId && shownSideGroupIds.has(rootId)) {
      crossSideByGroup.set(rootId, [...(crossSideByGroup.get(rootId) ?? []), entry])
    } else {
      crossSideOrphans.push(entry)
    }
  }
  const crossSideIds = new Set(crossSidePersons.map((entry) => entry.personId))
  const delegations = groupDelegations(
    countryRows,
    persons.filter((entry) => !crossSideIds.has(entry.personId)),
  )
  const delegationMode = !manageMode && !personSideGroups && delegations.byCountry.size > 0
  const listedPersons = delegationMode
    ? [...delegations.unassigned, ...crossSideOrphans]
    : persons
  const personsCollapsed =
    !personSideGroups &&
    personsCollapsedBase &&
    shouldCollapse(listedPersons.length, PERSON_PREVIEW_COUNT)
  const sideCount = rootSides.length
  const canSortCountriesByRole = useMemo(() => {
    if (readOnly || rawCountryRows.length < 2) return false
    const sorted = sortCountriesByImportance(rawCountryRows)
    return sorted.some((row, index) => countryRowKey(row) !== countryRowKey(rawCountryRows[index]))
  }, [readOnly, rawCountryRows])

  const settingsMenuItems = useMemo<PopoverMenuEntry[]>(() => {
    const entries: PopoverMenuEntry[] = [
      { type: 'section', id: 'sec-display', label: '화면 표시' },
      {
        id: 'toggle-infographic',
        label: '세력 비교 바 · 요약 표시',
        icon: <FiBarChart2 size={13} />,
        checked: showInfographic,
        onSelect: () => setShowInfographic((prev) => !prev),
      },
    ]

    if (!readOnly) {
      const canAskSidesAi = countryRows.length + persons.length + institutionalCount > 0
      const hasStructureActions =
        canAskSidesAi ||
        (sideCount === 0 && Boolean(onStartSides)) ||
        sideCount > 0 ||
        canSortCountriesByRole ||
        (canManage && viewMode === 'board')

      if (hasStructureActions) {
        entries.push({ type: 'divider', id: 'div-structure' })
        entries.push({ type: 'section', id: 'sec-structure', label: '진영 · 순서' })

        if (canAskSidesAi) {
          entries.push({
            id: 'sides-ai',
            label: 'AI로 진영 정리',
            icon: <FiZap size={13} />,
            checked: sidesAiOpen,
            onSelect: () => setSidesAiOpen((open) => !open),
          })
        }

        if (sideCount === 0 && onStartSides) {
          entries.push({
            id: 'start-sides',
            label: '대립 진영 나누기',
            icon: <FiGitMerge size={13} />,
            onSelect: () => onStartSides(),
          })
        } else if (sideCount > 0) {
          entries.push({
            id: 'add-side',
            label: '진영 추가',
            icon: <FiPlus size={13} />,
            onSelect: () => sideManager.addSide(),
          })
          if (sideCount >= 2) {
            entries.push({
              id: 'swap-sides',
              label: '1·2번 진영 순서 바꾸기',
              icon: <FiRepeat size={13} />,
              onSelect: () => sideManager.swapFirstTwoSides(),
            })
          }
        }

        if (canSortCountriesByRole) {
          entries.push({
            id: 'sort-by-role',
            label: '주도국 · 중요 역할순 저장',
            icon: <FiArrowDown size={13} />,
            onSelect: () => actors.sortCountriesByRole(),
          })
        }

        if (canManage && viewMode === 'board') {
          entries.push({
            id: 'toggle-manage',
            label: manageMode ? '표시 순서 정렬 완료' : '표시 순서 정렬 모드',
            icon: <FiSliders size={13} />,
            checked: manageMode,
            onSelect: () => setManageMode((prev) => !prev),
          })
        }
      }
    }

    return entries
  }, [
    showInfographic,
    readOnly,
    countryRows.length,
    persons.length,
    institutionalCount,
    sidesAiOpen,
    sideCount,
    onStartSides,
    sideManager,
    canSortCountriesByRole,
    actors,
    canManage,
    viewMode,
    manageMode,
  ])

  type ActorDragItem = { kind: 'country' | 'person'; key: string }
  const [dragItem, setDragItem] = useState<ActorDragItem | null>(null)
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null)

  const encodeDrag = (item: ActorDragItem) => `${item.kind}|${item.key}`
  const decodeDrag = (raw: string): ActorDragItem | null => {
    const separator = raw.indexOf('|')
    if (separator <= 0) return null
    const kind = raw.slice(0, separator)
    const key = raw.slice(separator + 1)
    if ((kind === 'country' || kind === 'person') && key) return { kind, key }
    return null
  }
  const clearDrag = () => {
    setDragItem(null)
    setDragOverTarget(null)
  }

  const openEditPersonModal = (personId: string) => {
    setPersonLinkTarget({
      open: true,
      initialPersonId: personId,
    })
  }

  const openEditCountryModal = (rowKey: string) => {
    setCountryLinkTarget({
      open: true,
      initialRowKey: rowKey,
    })
  }

  const renderPersonRow = (
    entry: (typeof persons)[number],
    position: { isFirst: boolean; isLast: boolean },
    compact = false,
    groupSideId?: string | null,
  ) => {
    const targetKey = `person:${entry.personId}`
    return (
      <ActorPersonRow
        key={entry.personId}
        compact={compact}
        entry={entry}
        side={entry.sideId && sideById.get(entry.sideId) ? sideById.get(entry.sideId) : null}
        countrySideName={
          sideById.get(effectivePersonSide(entry, countrySideByKey).countrySideId ?? '')?.name ?? null
        }
        groupSideId={groupSideId}
        sideOptions={sideOptions}
        participationOptions={participationOptions}
        readOnly={readOnly}
        onOpenEdit={() => openEditPersonModal(entry.personId)}
        manageMode={manageMode}
        isFirst={position.isFirst}
        isLast={position.isLast}
        onOpen={onPersonClick}
        onUpdate={actors.updatePerson}
        onParticipation={actors.setParticipationCountry}
        onMove={actors.movePerson}
        onRemove={actors.removePerson}
        isDragOver={dragOverTarget === targetKey}
        onDragStart={(dragEvent) => {
          dragEvent.stopPropagation()
          const item: ActorDragItem = { kind: 'person', key: entry.personId }
          setDragItem(item)
          dragEvent.dataTransfer.effectAllowed = 'move'
          dragEvent.dataTransfer.setData('text/plain', encodeDrag(item))
        }}
        onDragOver={(dragEvent) => {
          dragEvent.preventDefault()
          dragEvent.stopPropagation()
          if (dragOverTarget !== targetKey) setDragOverTarget(targetKey)
        }}
        onDragLeave={(dragEvent) => {
          if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget as globalThis.Node | null)) {
            setDragOverTarget((current) => (current === targetKey ? null : current))
          }
        }}
        onDrop={(dragEvent) => {
          dragEvent.preventDefault()
          dragEvent.stopPropagation()
          const payload = dragItem ?? decodeDrag(dragEvent.dataTransfer.getData('text/plain'))
          clearDrag()
          if (!payload || payload.kind !== 'person') return
          actors.reorderPerson(payload.key, entry.personId)
        }}
        onDragEnd={clearDrag}
      />
    )
  }

  const renderCountryRow = (row: (typeof countryRows)[number], groupSideId?: string | null) => {
    const rowKey = countryRowKey(row)
    const rawIndex = rawCountryRows.findIndex((candidate) => countryRowKey(candidate) === rowKey)
    const targetKey = `country:${rowKey}`
    const delegates = delegationMode ? (delegations.byCountry.get(rowKey) ?? []) : []
    const delegationOpen = openDelegations.has(rowKey)
    const delegationCollapsible = shouldCollapse(delegates.length, DELEGATION_PREVIEW_COUNT)
    const shownDelegates =
      delegationOpen || !delegationCollapsible
        ? delegates
        : delegates.slice(0, DELEGATION_PREVIEW_COUNT)
    const toggleDelegation = () =>
      setOpenDelegations((previous) => {
        const next = new Set(previous)
        if (next.has(rowKey)) next.delete(rowKey)
        else next.add(rowKey)
        return next
      })

    const resolvedSide =
      row.sideId && sideById.get(row.sideId) ? sideById.get(row.sideId) : null

    const countryHeads = delegates.length === 0 ? headsByRowKey.get(rowKey) : undefined
    const primaryHead = countryHeads
      ? (countryHeads.atStart ?? countryHeads.changes[0] ?? null)
      : null
    const existingHeadPerson = primaryHead
      ? persons.find((entry) => entry.personId === primaryHead.personId)
      : undefined
    const canQuickLinkHead = Boolean(
      primaryHead && (!existingHeadPerson || !delegationKeyOf(existingHeadPerson)),
    )

    return (
      <ActorCountryRow
        key={rowKey}
        row={row}
        figures={row.participantId ? figuresByParticipant.get(row.participantId) : undefined}
        side={resolvedSide}
        sideOptions={sideOptions}
        groupSideId={groupSideId}
        replacement={replacementByRowKey.get(rowKey) ?? null}
        contemporaryHead={primaryHead}
        contemporaryHeadTooltip={countryHeads ? describeHeads(countryHeads) : undefined}
        canQuickLinkHead={canQuickLinkHead}
        onQuickLinkHead={
          primaryHead && canQuickLinkHead
            ? () => {
                if (!existingHeadPerson) {
                  actors.addPerson(primaryHead.personId, {
                    role: primaryHead.title ?? '국가원수',
                    ...(row.isHistorical
                      ? { historicalCountryId: row.id }
                      : { countryId: row.id }),
                    sideId: row.sideId,
                    savedLabel: `참여 인물 연결 · ${primaryHead.name}`,
                  })
                } else {
                  actors.setParticipationCountry(
                    primaryHead.personId,
                    `${row.isHistorical ? 'h' : 'c'}:${row.id}`,
                  )
                }
              }
            : undefined
        }
        onPersonClick={onPersonClick}
        onEditObservation={(observation) => setEditingObservation(observation)}
        onAddObservation={
          !readOnly && row.participantId
            ? () =>
                setEditingObservation({
                  kind: 'new',
                  subjectType: 'EVENT_PARTICIPANT',
                  subjectId: row.participantId!,
                })
            : undefined
        }
        readOnly={readOnly}
        onOpenEdit={() => openEditCountryModal(rowKey)}
        manageMode={manageMode}
        isFirst={rawIndex <= 0}
        isLast={rawIndex === rawCountryRows.length - 1}
        onCountryClick={onCountryClick}
        onAddDelegate={
          readOnly
            ? undefined
            : () =>
                setPersonLinkTarget({
                  open: true,
                  defaultParticipationValue: `${row.isHistorical ? 'h' : 'c'}:${row.id}`,
                  defaultSideId: row.sideId,
                  countryName: row.name,
                })
        }
        onUpdate={actors.updateCountry}
        onReplace={actors.replaceCountry}
        onMove={actors.moveCountry}
        onRemove={actors.removeCountry}
        isDragOver={dragOverTarget === targetKey}
        onDragStart={(dragEvent) => {
          dragEvent.stopPropagation()
          const item: ActorDragItem = { kind: 'country', key: rowKey }
          setDragItem(item)
          dragEvent.dataTransfer.effectAllowed = 'move'
          dragEvent.dataTransfer.setData('text/plain', encodeDrag(item))
        }}
        onDragOver={(dragEvent) => {
          dragEvent.preventDefault()
          dragEvent.stopPropagation()
          if (dragOverTarget !== targetKey) setDragOverTarget(targetKey)
        }}
        onDragLeave={(dragEvent) => {
          if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget as globalThis.Node | null)) {
            setDragOverTarget((current) => (current === targetKey ? null : current))
          }
        }}
        onDrop={(dragEvent) => {
          dragEvent.preventDefault()
          dragEvent.stopPropagation()
          const payload = dragItem ?? decodeDrag(dragEvent.dataTransfer.getData('text/plain'))
          clearDrag()
          if (!payload) return
          if (payload.kind === 'person') {
            actors.setParticipationCountry(
              payload.key,
              `${row.isHistorical ? 'h' : 'c'}:${row.id}`,
            )
            return
          }
          if (!manageMode) {
            const draggedCountry = countryRows.find(
              (candidate) => countryRowKey(candidate) === payload.key,
            )
            if (draggedCountry && draggedCountry.sideId !== row.sideId) {
              actors.updateCountry(payload.key, { sideId: row.sideId ?? null })
              return
            }
          }
          if (payload.key !== rowKey) {
            actors.reorderCountry(payload.key, rowKey)
          }
        }}
        onDragEnd={clearDrag}
      >
        {delegates.length > 0 && (
          <DelegationList aria-label={`${row.name} 대표·인물`}>
            {shownDelegates.map((entry) => {
              const order = persons.indexOf(entry)
              return renderPersonRow(
                entry,
                { isFirst: order === 0, isLast: order === persons.length - 1 },
                true,
                row.sideId,
              )
            })}
            {delegationCollapsible &&
              (delegationOpen || delegates.length > shownDelegates.length) && (
                <li data-more>
                  <DelegationMore
                    type="button"
                    aria-expanded={delegationOpen}
                    onClick={toggleDelegation}
                  >
                    {delegationOpen ? '접기' : `+${delegates.length - shownDelegates.length}명 더 보기`}
                  </DelegationMore>
                </li>
              )}
          </DelegationList>
        )}
      </ActorCountryRow>
    )
  }

  const targetPartValue = personLinkTarget.defaultParticipationValue
  const defaultCountryForPersonCreate =
    (targetPartValue?.startsWith('c:') ? targetPartValue.slice(2) : null) ??
    countryRows.find((row) => !row.isHistorical)?.id ??
    undefined
  const defaultHistoricalCountryForPersonCreate =
    (targetPartValue?.startsWith('h:') ? targetPartValue.slice(2) : null) ??
    countryRows.find((row) => row.isHistorical)?.id ??
    undefined

  const showCountrySection = countryRows.length > 0 || Boolean(countrySideGroups) || !hasAnything
  const showPersonSection =
    Boolean(personSideGroups) ||
    listedPersons.length > 0 ||
    (!readOnly && countryRows.length === 0 && persons.length === 0)
  const showUnassignPersonDropZone =
    delegationMode && listedPersons.length === 0 && dragItem?.kind === 'person'
  const hasSideColumnsInBoard = viewMode === 'board' && Boolean(countrySideGroups || personSideGroups)

  const showFullEmptyState = fullTabEmpty && !hasAnything && allSides.length === 0

  return (
    <>
      <S.Section id="actors">
        {showFullEmptyState ? (
          <EventTabEmptyState
            domain={event.domain}
            Icon={FiUsers}
            ariaLabel="참여 주체 빈 상태"
            title="아직 등록된 참여 국가 · 인물이 없습니다"
            description={
              readOnly
                ? '이 사건에 연결된 참여 국가·인물이나 기관·정당·기업 기록이 없습니다.'
                : '이 사건에 관여한 국가와 주요 인물, 기관·정당·기업을 연결하면 당사국 역할 구도와 대립 진영이 정리됩니다.'
            }
            primaryAction={
              !readOnly
                ? {
                    label: '참여 국가 추가',
                    Icon: FiPlus,
                    onClick: () => setCountryLinkTarget({ open: true }),
                  }
                : undefined
            }
            secondaryAction={
              !readOnly
                ? {
                    label: '참여 인물 추가',
                    Icon: FiUserPlus,
                    onClick: () => setPersonLinkTarget({ open: true }),
                  }
                : undefined
            }
            quietLinks={
              !readOnly && onOpenExtendedActors
                ? [
                    {
                      label: '국가 기관 · 정당 · 국제기구 · 기업부터 연결하기',
                      onClick: onOpenExtendedActors,
                    },
                  ]
                : undefined
            }
            features={
              readOnly
                ? undefined
                : [
                    {
                      Icon: FiFlag,
                      title: '참여 국가 · 역할 구도',
                      description: '교전국·당사국의 역할(주도·대상·중재 등)과 참전·이탈 시점을 기록합니다.',
                    },
                    {
                      Icon: FiGitMerge,
                      title: '대립 진영 · 승패',
                      description: '2개 이상의 편으로 나뉜 사건에서 진영별 소속 주체와 승패 결과를 한눈에 비교합니다.',
                    },
                    {
                      Icon: FiUsers,
                      title: '주요 인물 · 국가별 대표단',
                      description: '국가원수·지휘관·외교 대표를 연결하면 소속 국가 아래 대표단으로 함께 묶입니다.',
                    },
                    {
                      Icon: FiBriefcase,
                      title: '기관 · 정당 · 기구 · 기업',
                      description: '사령부·정부 부처·정당·국제기구·기업 등 조직 단위의 관여 내역을 함께 연결합니다.',
                    },
                  ]
            }
          />
        ) : (
          <>
            {(hasAnything || allSides.length > 0) && (
              <ActorsHeader>
                <ActorsHeaderLeft>
                  <ActorsSummary
                    title={
                      distinctNationCount !== totalCountries
                        ? `참여 정체 ${totalCountries}건 (연속 정체 통합 ${distinctNationCount}개국)`
                        : undefined
                    }
                  >
                    {[
                      totalCountries > 0 && `국가 ${distinctNationCount}`,
                      persons.length > 0 && `인물 ${persons.length}`,
                      institutionalCount > 0 && `기관·단체 ${institutionalCount}`,
                      sideCount >= 2 && `진영 ${sideCount}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </ActorsSummary>
                </ActorsHeaderLeft>

                <ActorsHeaderRight>
                  {!readOnly && (
                    <>
                      {/* 단추 일곱 개가 한 줄에 서던 툴바 — '진영 나누기'·'AI로 진영 정리'는 ⋯ 메뉴(진영 · 순서)로 들이고
                          추가 두 개와 보기 전환·메뉴만 남긴다 */}
                      <HeaderControlBtn
                        type="button"
                        aria-label="국가 추가"
                        onClick={() => setCountryLinkTarget({ open: true })}
                      >
                        <FiPlus aria-hidden />
                        국가
                      </HeaderControlBtn>
                      <HeaderControlBtn
                        type="button"
                        aria-label="인물 추가"
                        onClick={() => setPersonLinkTarget({ open: true })}
                      >
                        <FiPlus aria-hidden />
                        인물
                      </HeaderControlBtn>
                    </>
                  )}

                  <S.InlineViewSwitch role="group" aria-label="참여 보기 방식 전환">
                    <S.InlineViewSwitchBtn
                      type="button"
                      $active={viewMode === 'board'}
                      aria-pressed={viewMode === 'board'}
                      aria-label="그룹 보기"
                      title="그룹 보기"
                      onClick={() => setViewMode('board')}
                    >
                      <FiGitBranch size={14} aria-hidden />
                    </S.InlineViewSwitchBtn>
                    <S.InlineViewSwitchBtn
                      type="button"
                      $active={viewMode === 'ledger'}
                      aria-pressed={viewMode === 'ledger'}
                      aria-label="표로 보기"
                      title="표로 보기"
                      onClick={() => setViewMode('ledger')}
                    >
                      <FiList size={14} aria-hidden />
                    </S.InlineViewSwitchBtn>
                  </S.InlineViewSwitch>

                  <PopoverMenu
                    size="md"
                    items={settingsMenuItems}
                    active={manageMode || !showInfographic}
                    ariaLabel="화면 표시 및 정렬 설정"
                    title="진영 나누기 · AI로 진영 정리 · 순서 정렬 · 표시 설정"
                    minWidth={220}
                  />
                </ActorsHeaderRight>
              </ActorsHeader>
            )}

            {sidesAiOpen && !readOnly && (
              <SidesAiPanel event={event} onPatch={onPatch} onClose={() => setSidesAiOpen(false)} />
            )}

            <ActorsCanvas>
              {showInfographic && (
                <ActorsInfographicBoard
                  event={event}
                  countryRows={countryRows}
                  persons={persons}
                  observations={observations}
                  sideUnits={sideUnits}
                  departmentCount={departmentCount}
                  readOnly={readOnly}
                  suppressSideMatchup={hasSideColumnsInBoard}
                  onStartSides={onStartSides}
                  onShowMetrics={onShowMetrics}
                  onCountryClick={onCountryClick}
                  onPersonClick={onPersonClick}
                />
              )}

              {viewMode === 'board' && !manageMode && (
                <SideTimelineStrip event={event} countryRows={countryRows} readOnly={readOnly} />
              )}

              {manageMode && viewMode === 'board' && (
                <ManageBanner role="status">
                  <span>
                    <strong>표시 순서 정렬 모드</strong> — 행을 드래그하거나 우측 <strong>↑ · ↓</strong> 버튼으로 순서를 조정하세요.
                  </span>
                  <HeaderControlBtn type="button" $active onClick={() => setManageMode(false)}>
                    <FiCheck />
                    정렬 완료
                  </HeaderControlBtn>
                </ManageBanner>
              )}

              {viewMode === 'ledger' && hasAnything ? (
                <ActorsLedgerTable
                  countryRows={countryRows}
                  persons={persons}
                  figuresByParticipant={figuresByParticipant}
                  sideById={sideById}
                  sideOptions={sideOptions}
                  participationOptions={participationOptions}
                  readOnly={readOnly}
                  onCountryClick={onCountryClick}
                  onPersonClick={onPersonClick}
                  onOpenEditCountry={openEditCountryModal}
                  onOpenEditPerson={openEditPersonModal}
                  onUpdateCountry={actors.updateCountry}
                  onRemoveCountry={actors.removeCountry}
                  onUpdatePerson={actors.updatePerson}
                  onParticipation={actors.setParticipationCountry}
                  onRemovePerson={actors.removePerson}
                />
              ) : (
                <>
                  {showCountrySection && (
                    <ActorSectionCard>
                      {!countrySideGroups && countryRows.length > 0 && showPersonSection && (
                        <ActorSectionHead>
                          <ActorSectionTitleGroup>
                            <ActorSectionTitleRow>
                              <GroupLabel>참여 국가</GroupLabel>
                            </ActorSectionTitleRow>
                          </ActorSectionTitleGroup>
                        </ActorSectionHead>
                      )}

                      <ActorSectionBody>
                        {countryRows.length === 0 && !countrySideGroups && (
                          <S.EmptyGuide>
                            <S.EmptyGuideBody>
                              <S.EmptyGuideTitle>아직 연결된 참여 국가가 없습니다</S.EmptyGuideTitle>
                              <S.EmptyGuideDesc>
                                교전국·당사국·중재국 등 현대 국가와 역사 국가를 역할과 함께 연결합니다.
                              </S.EmptyGuideDesc>
                            </S.EmptyGuideBody>
                            {!readOnly && (
                              <S.EmptyGuideActions>
                                <S.EmptyPrimaryAction
                                  type="button"
                                  onClick={() => setCountryLinkTarget({ open: true })}
                                >
                                  <FiPlus aria-hidden />
                                  참여 국가 연결
                                </S.EmptyPrimaryAction>
                              </S.EmptyGuideActions>
                            )}
                          </S.EmptyGuide>
                        )}

                        {(countryRows.length > 0 || Boolean(countrySideGroups)) &&
                          (countrySideGroups ? (
                            <ConfrontationColumnsWrap>
                              {showInfographic && sideStats && (
                                <ConfrontationRatioStrip
                                  sideStats={sideStats}
                                  onShowMetrics={onShowMetrics}
                                />
                              )}

                              <SideColumns>
                                {countrySideGroups.map((group) => {
                                  const color = group.sideId ? sideColorById.get(group.sideId) : undefined
                                  const rawSide = group.sideId ? (rawSideById.get(group.sideId) ?? null) : null
                                  const groupTargetKey = `side:${group.sideId ?? 'rest'}`
                                  const groupNationCount = group.sideId
                                    ? countDistinctNations(
                                        group.items,
                                        allHistorical as unknown as HistoricalBridgeMeta[],
                                      )
                                    : group.items.length
                                  return (
                                    <SideGroup
                                      key={group.sideId ?? 'rest'}
                                      $rest={!group.sideId}
                                      $color={color}
                                      $dragOver={dragOverTarget === groupTargetKey}
                                      data-side-group={group.sideId ?? 'rest'}
                                      onDragOver={(dragEvent: DragEvent<HTMLDivElement>) => {
                                        dragEvent.preventDefault()
                                        if (dragOverTarget !== groupTargetKey) {
                                          setDragOverTarget(groupTargetKey)
                                        }
                                      }}
                                      onDragLeave={(dragEvent: DragEvent<HTMLDivElement>) => {
                                        if (
                                          !dragEvent.currentTarget.contains(
                                            dragEvent.relatedTarget as globalThis.Node | null,
                                          )
                                        ) {
                                          setDragOverTarget((current) =>
                                            current === groupTargetKey ? null : current,
                                          )
                                        }
                                      }}
                                      onDrop={(dragEvent: DragEvent<HTMLDivElement>) => {
                                        dragEvent.preventDefault()
                                        const payload =
                                          dragItem ??
                                          decodeDrag(dragEvent.dataTransfer.getData('text/plain'))
                                        clearDrag()
                                        if (!payload) return
                                        if (payload.kind === 'country') {
                                          actors.updateCountry(payload.key, {
                                            sideId: group.sideId ?? null,
                                          })
                                        } else {
                                          actors.updatePerson(payload.key, {
                                            sideId: group.sideId ?? null,
                                          })
                                        }
                                      }}
                                    >
                                      <SideColumnHeader
                                        side={rawSide}
                                        label={group.label}
                                        color={color}
                                        memberCount={groupNationCount}
                                        statParts={
                                          group.sideId ? sideStatPartsById.get(group.sideId) : undefined
                                        }
                                        readOnly={readOnly}
                                        busy={sideManager.busy}
                                        quickAddLabel={rawSide ? '국가' : undefined}
                                        onQuickAdd={
                                          rawSide
                                            ? () =>
                                                setCountryLinkTarget({
                                                  open: true,
                                                  defaultSideId: rawSide.id,
                                                })
                                            : undefined
                                        }
                                        onAddSideMetric={
                                          !readOnly && rawSide
                                            ? () =>
                                                setEditingObservation({
                                                  kind: 'new',
                                                  subjectType: 'EVENT_SIDE',
                                                  subjectId: rawSide.id,
                                                })
                                            : undefined
                                        }
                                        onShowMetrics={onShowMetrics}
                                        showOutcomeNote={
                                          rawSide
                                            ? sideManager.isExtraOpened(rawSide.id, 'outcomeNote')
                                            : false
                                        }
                                        showDescription={
                                          rawSide
                                            ? sideManager.isExtraOpened(rawSide.id, 'description')
                                            : false
                                        }
                                        showFaction={
                                          rawSide
                                            ? sideManager.isExtraOpened(rawSide.id, 'faction')
                                            : false
                                        }
                                        groupOptions={sideManager.groupOptions}
                                        onOpenExtra={
                                          rawSide
                                            ? (extraKey) => sideManager.openExtra(rawSide.id, extraKey)
                                            : undefined
                                        }
                                        onRename={
                                          rawSide
                                            ? (nextName) => sideManager.renameSide(rawSide, nextName)
                                            : undefined
                                        }
                                        onSetOutcome={
                                          rawSide
                                            ? (patch) => sideManager.setOutcome(rawSide, patch)
                                            : undefined
                                        }
                                        onDescribe={
                                          rawSide
                                            ? (desc) => sideManager.describeSide(rawSide, desc)
                                            : undefined
                                        }
                                        onLinkGroup={
                                          rawSide
                                            ? (groupId) => void sideManager.linkPersonGroup(rawSide, groupId)
                                            : undefined
                                        }
                                        onImportGroupMembers={
                                          rawSide?.personGroupId
                                            ? () =>
                                                void sideManager.importGroupMembersToSide(
                                                  rawSide.id,
                                                  rawSide.personGroupId!,
                                                )
                                            : undefined
                                        }
                                        onCreateGroup={
                                          rawSide
                                            ? () => sideManager.setCreatingGroupSide(rawSide)
                                            : undefined
                                        }
                                        onRemoveSide={
                                          rawSide
                                            ? () => void sideManager.removeSide(rawSide)
                                            : undefined
                                        }
                                      />
                                      <SideCountryList>
                                        {group.items.length === 0 &&
                                          (!delegationMode ||
                                            !group.sideId ||
                                            (crossSideByGroup.get(group.sideId) ?? []).length === 0) && (
                                            <EmptySideSlot>
                                              여기로 국가를 끌어 놓거나 상단 <strong>+ 국가</strong> 버튼으로 배정하세요.
                                            </EmptySideSlot>
                                          )}
                                        {group.items.map((row) => renderCountryRow(row, group.sideId))}
                                        {delegationMode &&
                                          group.sideId &&
                                          (crossSideByGroup.get(group.sideId) ?? []).length > 0 && (
                                            <>
                                              <CrossSideLabel
                                                title="소속국은 다른 진영이지만 이 인물은 따로 이 진영으로 정해 두었습니다"
                                              >
                                                소속국과 다른 편
                                              </CrossSideLabel>
                                              {(crossSideByGroup.get(group.sideId) ?? []).map((entry) => {
                                                const order = persons.indexOf(entry)
                                                return renderPersonRow(
                                                  entry,
                                                  { isFirst: order === 0, isLast: order === persons.length - 1 },
                                                  false,
                                                  group.sideId,
                                                )
                                              })}
                                            </>
                                          )}
                                      </SideCountryList>
                                      {group.sideId && (() => {
                                        const unitsForSide =
                                          sideUnitsByRootSideId.get(group.sideId) ?? []
                                        const canPromptOrbat =
                                          !readOnly &&
                                          Boolean(onShowOrbat) &&
                                          (event.domain === 'MILITARY' || features.expectMilitary)
                                        if (unitsForSide.length === 0 && !canPromptOrbat) {
                                          return null
                                        }
                                        return (
                                          <SideUnitsSummaryBlock>
                                            <SideUnitsSummaryHead>
                                              <SideUnitsSummaryTitle>
                                                <FiShield size={12} aria-hidden />
                                                <span>참전 군부대·사령부</span>
                                                {unitsForSide.length > 0 && (
                                                  <SideUnitsCount>{unitsForSide.length}</SideUnitsCount>
                                                )}
                                              </SideUnitsSummaryTitle>
                                              {onShowOrbat && (
                                                <SideOrbatJumpBtn
                                                  type="button"
                                                  onClick={onShowOrbat}
                                                >
                                                  {unitsForSide.length > 0
                                                    ? '전투서열 →'
                                                    : '+ 부대 투입'}
                                                </SideOrbatJumpBtn>
                                              )}
                                            </SideUnitsSummaryHead>
                                            {unitsForSide.length > 0 && (
                                              <SideUnitsChipRow>
                                                {unitsForSide.map((sideUnit) => {
                                                  const unitTypeLabel = sideUnit.unit.unitType
                                                    ? militaryUnitTypeLabelKo(sideUnit.unit.unitType)
                                                    : null
                                                  return (
                                                    <SideUnitChipLink
                                                      key={sideUnit.id}
                                                      to={pathKeys.militaryUnitDetail(
                                                        sideUnit.unit.id,
                                                      )}
                                                      title={
                                                        [
                                                          sideUnit.unit.name,
                                                          unitTypeLabel,
                                                          sideUnit.commander?.name
                                                            ? `지휘: ${sideUnit.commander.name}`
                                                            : null,
                                                        ]
                                                          .filter(Boolean)
                                                          .join(' · ')
                                                      }
                                                    >
                                                      <span>{sideUnit.unit.name}</span>
                                                      {unitTypeLabel && (
                                                        <SideUnitChipType>
                                                          {unitTypeLabel}
                                                        </SideUnitChipType>
                                                      )}
                                                    </SideUnitChipLink>
                                                  )
                                                })}
                                              </SideUnitsChipRow>
                                            )}
                                          </SideUnitsSummaryBlock>
                                        )
                                      })()}
                                    </SideGroup>
                                  )
                                })}
                              </SideColumns>
                            </ConfrontationColumnsWrap>
                          ) : (
                            <CountryList data-manage={manageMode || undefined}>
                              {displayFlatCountries.map((row) => renderCountryRow(row))}
                            </CountryList>
                          ))}
                      </ActorSectionBody>
                    </ActorSectionCard>
                  )}

                  {showUnassignPersonDropZone && (
                    <UnassignDropZone
                      $dragOver={dragOverTarget === 'unassigned-persons'}
                      onDragOver={(dragEvent: DragEvent<HTMLDivElement>) => {
                        dragEvent.preventDefault()
                        if (dragOverTarget !== 'unassigned-persons') {
                          setDragOverTarget('unassigned-persons')
                        }
                      }}
                      onDragLeave={(dragEvent: DragEvent<HTMLDivElement>) => {
                        if (
                          !dragEvent.currentTarget.contains(
                            dragEvent.relatedTarget as globalThis.Node | null,
                          )
                        ) {
                          setDragOverTarget((current) =>
                            current === 'unassigned-persons' ? null : current,
                          )
                        }
                      }}
                      onDrop={(dragEvent: DragEvent<HTMLDivElement>) => {
                        dragEvent.preventDefault()
                        const payload =
                          dragItem ?? decodeDrag(dragEvent.dataTransfer.getData('text/plain'))
                        clearDrag()
                        if (payload?.kind === 'person') {
                          actors.setParticipationCountry(payload.key, 'none')
                        }
                      }}
                    >
                      여기로 놓으면 소속 국가 해제 (단독 참여 인물로 분리)
                    </UnassignDropZone>
                  )}

                  {showPersonSection && (
                    <ActorSectionCard
                      $dragOver={dragOverTarget === 'unassigned-persons'}
                      onDragOver={(dragEvent: DragEvent<HTMLDivElement>) => {
                        if (!delegationMode) return
                        dragEvent.preventDefault()
                        if (dragOverTarget !== 'unassigned-persons') {
                          setDragOverTarget('unassigned-persons')
                        }
                      }}
                      onDragLeave={(dragEvent: DragEvent<HTMLDivElement>) => {
                        if (
                          !dragEvent.currentTarget.contains(
                            dragEvent.relatedTarget as globalThis.Node | null,
                          )
                        ) {
                          setDragOverTarget((current) =>
                            current === 'unassigned-persons' ? null : current,
                          )
                        }
                      }}
                      onDrop={(dragEvent: DragEvent<HTMLDivElement>) => {
                        if (!delegationMode) return
                        dragEvent.preventDefault()
                        const payload =
                          dragItem ?? decodeDrag(dragEvent.dataTransfer.getData('text/plain'))
                        clearDrag()
                        if (payload?.kind === 'person') {
                          actors.setParticipationCountry(payload.key, 'none')
                        }
                      }}
                    >
                      {!personSideGroups && (
                        <ActorSectionHead>
                          <ActorSectionTitleGroup>
                            <ActorSectionTitleRow>
                              <GroupLabel>
                                {delegationMode ? '단독 · 기타 참여 인물' : '참여 인물'}
                              </GroupLabel>
                              {listedPersons.length > 0 && (
                                <GroupCount>{listedPersons.length}</GroupCount>
                              )}
                            </ActorSectionTitleRow>
                          </ActorSectionTitleGroup>

                          {!readOnly &&
                            sideCount === 0 &&
                            onStartSides &&
                            countryRows.length < 2 &&
                            persons.length >= 2 && (
                              <ActorSectionHeadActions>
                                <HeaderControlBtn type="button" $active onClick={onStartSides}>
                                  <FiGitMerge size={12} />
                                  진영·계파 나누기
                                </HeaderControlBtn>
                              </ActorSectionHeadActions>
                            )}
                        </ActorSectionHead>
                      )}

                      <ActorSectionBody>
                        {persons.length === 0 && !personSideGroups && (
                          <S.EmptyGuide>
                            <S.EmptyGuideBody>
                              <S.EmptyGuideTitle>아직 연결된 참여 인물이 없습니다</S.EmptyGuideTitle>
                              <S.EmptyGuideDesc>
                                국가원수·지휘관·외교 대표 등 활동한 인물을 연결하면 소속 국가 아래 대표단으로 정리됩니다.
                              </S.EmptyGuideDesc>
                            </S.EmptyGuideBody>
                            {!readOnly && (
                              <S.EmptyGuideActions>
                                <S.EmptyPrimaryAction
                                  type="button"
                                  onClick={() => setPersonLinkTarget({ open: true })}
                                >
                                  <FiPlus aria-hidden />
                                  참여 인물 연결
                                </S.EmptyPrimaryAction>
                              </S.EmptyGuideActions>
                            )}
                          </S.EmptyGuide>
                        )}

                        {(listedPersons.length > 0 || Boolean(personSideGroups)) &&
                          (personSideGroups ? (
                            <ConfrontationColumnsWrap>
                              {showInfographic && sideStats && (
                                <ConfrontationRatioStrip
                                  sideStats={sideStats}
                                  onShowMetrics={onShowMetrics}
                                />
                              )}

                              <SideColumns>
                                {personSideGroups.map((group) => {
                                  const color = group.sideId ? sideColorById.get(group.sideId) : undefined
                                  const rawSide = group.sideId ? (rawSideById.get(group.sideId) ?? null) : null
                                  const groupTargetKey = `person-side:${group.sideId ?? 'rest'}`
                                  return (
                                    <SideGroup
                                      key={group.sideId ?? 'rest'}
                                      $rest={!group.sideId}
                                      $color={color}
                                      $dragOver={dragOverTarget === groupTargetKey}
                                      data-side-group={group.sideId ?? 'rest'}
                                      onDragOver={(dragEvent: DragEvent<HTMLDivElement>) => {
                                        dragEvent.preventDefault()
                                        if (dragOverTarget !== groupTargetKey) {
                                          setDragOverTarget(groupTargetKey)
                                        }
                                      }}
                                      onDragLeave={(dragEvent: DragEvent<HTMLDivElement>) => {
                                        if (
                                          !dragEvent.currentTarget.contains(
                                            dragEvent.relatedTarget as globalThis.Node | null,
                                          )
                                        ) {
                                          setDragOverTarget((current) =>
                                            current === groupTargetKey ? null : current,
                                          )
                                        }
                                      }}
                                      onDrop={(dragEvent: DragEvent<HTMLDivElement>) => {
                                        dragEvent.preventDefault()
                                        const payload =
                                          dragItem ??
                                          decodeDrag(dragEvent.dataTransfer.getData('text/plain'))
                                        clearDrag()
                                        if (!payload || payload.kind !== 'person') return
                                        actors.updatePerson(payload.key, { sideId: group.sideId ?? null })
                                      }}
                                    >
                                      <SideColumnHeader
                                        side={rawSide}
                                        label={group.label}
                                        color={color}
                                        memberCount={group.items.length}
                                        statParts={
                                          group.sideId ? sideStatPartsById.get(group.sideId) : undefined
                                        }
                                        readOnly={readOnly}
                                        busy={sideManager.busy}
                                        quickAddLabel={rawSide ? '인물' : undefined}
                                        onQuickAdd={
                                          rawSide
                                            ? () =>
                                                setPersonLinkTarget({
                                                  open: true,
                                                  defaultSideId: rawSide.id,
                                                })
                                            : undefined
                                        }
                                        onAddSideMetric={
                                          !readOnly && rawSide
                                            ? () =>
                                                setEditingObservation({
                                                  kind: 'new',
                                                  subjectType: 'EVENT_SIDE',
                                                  subjectId: rawSide.id,
                                                })
                                            : undefined
                                        }
                                        onShowMetrics={onShowMetrics}
                                        showOutcomeNote={
                                          rawSide
                                            ? sideManager.isExtraOpened(rawSide.id, 'outcomeNote')
                                            : false
                                        }
                                        showDescription={
                                          rawSide
                                            ? sideManager.isExtraOpened(rawSide.id, 'description')
                                            : false
                                        }
                                        showFaction={
                                          rawSide
                                            ? sideManager.isExtraOpened(rawSide.id, 'faction')
                                            : false
                                        }
                                        groupOptions={sideManager.groupOptions}
                                        onOpenExtra={
                                          rawSide
                                            ? (extraKey) => sideManager.openExtra(rawSide.id, extraKey)
                                            : undefined
                                        }
                                        onRename={
                                          rawSide
                                            ? (nextName) => sideManager.renameSide(rawSide, nextName)
                                            : undefined
                                        }
                                        onSetOutcome={
                                          rawSide
                                            ? (patch) => sideManager.setOutcome(rawSide, patch)
                                            : undefined
                                        }
                                        onDescribe={
                                          rawSide
                                            ? (desc) => sideManager.describeSide(rawSide, desc)
                                            : undefined
                                        }
                                        onLinkGroup={
                                          rawSide
                                            ? (groupId) => void sideManager.linkPersonGroup(rawSide, groupId)
                                            : undefined
                                        }
                                        onImportGroupMembers={
                                          rawSide?.personGroupId
                                            ? () =>
                                                void sideManager.importGroupMembersToSide(
                                                  rawSide.id,
                                                  rawSide.personGroupId!,
                                                )
                                            : undefined
                                        }
                                        onCreateGroup={
                                          rawSide
                                            ? () => sideManager.setCreatingGroupSide(rawSide)
                                            : undefined
                                        }
                                        onRemoveSide={
                                          rawSide
                                            ? () => void sideManager.removeSide(rawSide)
                                            : undefined
                                        }
                                      />
                                      <SideCountryList>
                                        {group.items.length === 0 && (
                                          <EmptySideSlot>
                                            여기로 인물을 끌어 놓거나 상단 <strong>+ 인물</strong> 버튼으로 배정하세요.
                                          </EmptySideSlot>
                                        )}
                                        {group.items.map((entry) => {
                                          const order = persons.indexOf(entry)
                                          return renderPersonRow(
                                            entry,
                                            { isFirst: order === 0, isLast: order === persons.length - 1 },
                                            false,
                                            group.sideId,
                                          )
                                        })}
                                      </SideCountryList>
                                    </SideGroup>
                                  )
                                })}
                              </SideColumns>
                            </ConfrontationColumnsWrap>
                          ) : (
                            <PersonList data-manage={manageMode || undefined}>
                              {(personsCollapsed
                                ? listedPersons.slice(0, PERSON_PREVIEW_COUNT)
                                : listedPersons
                              ).map((entry) => {
                                const order = persons.indexOf(entry)
                                return renderPersonRow(entry, {
                                  isFirst: order === 0,
                                  isLast: order === persons.length - 1,
                                })
                              })}
                            </PersonList>
                          ))}

                        {!personSideGroups &&
                          shouldCollapse(listedPersons.length, PERSON_PREVIEW_COUNT) &&
                          !manageMode && (
                            <ShowAllToggle
                              ref={showAllToggleRef}
                              type="button"
                              aria-expanded={showAllPersons}
                              onClick={togglePersons}
                            >
                              {showAllPersons
                                ? '목록 접기'
                                : `${listedPersons.length}명 전체 보기 (+${listedPersons.length - PERSON_PREVIEW_COUNT}명)`}
                            </ShowAllToggle>
                          )}
                      </ActorSectionBody>
                    </ActorSectionCard>
                  )}
                </>
              )}
            </ActorsCanvas>
          </>
        )}
      </S.Section>

      <PersonLinkModal
        isOpen={personLinkTarget.open}
        onClose={() => setPersonLinkTarget({ open: false })}
        eventTitle={event.title}
        existingPersons={persons}
        context={personContext}
        participationOptions={participationOptions}
        countrySideByValue={countrySideByValue}
        sideOptions={sideOptions}
        defaultCountryId={defaultCountryForPersonCreate}
        defaultHistoricalCountryId={defaultHistoricalCountryForPersonCreate}
        defaultParticipationValue={personLinkTarget.defaultParticipationValue}
        defaultSideId={personLinkTarget.defaultSideId}
        initialPersonId={personLinkTarget.initialPersonId}
        initialCreateMode={personLinkTarget.initialCreateMode}
        onSave={(input) => {
          const result = actors.upsertPerson(input)
          if (result === 'added' && persons.length >= PERSON_PREVIEW_COUNT) {
            setShowAllPersons(true)
          }
          const targetRowKey = input.historicalCountryId
            ? `h:${input.historicalCountryId}`
            : input.countryId
              ? `m:${input.countryId}`
              : null
          if (targetRowKey) {
            setOpenDelegations((previous) => {
              if (previous.has(targetRowKey)) return previous
              const next = new Set(previous)
              next.add(targetRowKey)
              return next
            })
          }
          return result
        }}
        onRemove={actors.removePerson}
      />

      <CountryLinkModal
        isOpen={countryLinkTarget.open}
        onClose={() => setCountryLinkTarget({ open: false })}
        eventTitle={event.title}
        existingRows={countryRows}
        hintYearRange={hintYearRange}
        initialKind={countryPickerInitialKind}
        sideOptions={sideOptions}
        defaultSideId={countryLinkTarget.defaultSideId}
        initialRowKey={countryLinkTarget.initialRowKey}
        onSave={actors.upsertCountry}
        onRemove={actors.removeCountry}
      />

      {editingObservation && (
        <ObservationFormModal
          eventId={event.id}
          subjects={observationSubjects}
          suggestedMetricKeys={features.metricPresets}
          preferredSubjectType={features.metricSubject === 'side' ? 'EVENT_SIDE' : 'EVENT'}
          initial={'kind' in editingObservation ? null : editingObservation}
          presetSubject={
            'kind' in editingObservation
              ? {
                  subjectType: editingObservation.subjectType,
                  subjectId: editingObservation.subjectId,
                }
              : null
          }
          onClose={() => setEditingObservation(null)}
          subjectLabelOf={(observation) =>
            observationSubjects.find(
              (option) =>
                option.subjectType === observation.subjectType &&
                option.subjectId === observation.subjectId,
            )?.label ?? ''
          }
        />
      )}

      {sideManager.creatingGroupSide && (
        <PersonGroupCreateModal
          defaultType="FACTION"
          defaultName={sideManager.creatingGroupSide.name}
          defaultCountryId={event.relatedCountries?.[0]?.id}
          defaultHistoricalCountryId={event.relatedHistoricalCountries?.[0]?.id}
          defaultMembers={persons
            .filter(
              (personEntry) =>
                sideRootOf(effectivePersonSide(personEntry, countrySideByKey).sideId) ===
                sideManager.creatingGroupSide?.id,
            )
            .map((personEntry) => ({
              id: personEntry.personId,
              name: personNameOf(personEntry),
            }))}
          candidatePersons={persons.map((personEntry) => ({
            id: personEntry.personId,
            name: personNameOf(personEntry),
          }))}
          onClose={() => sideManager.setCreatingGroupSide(null)}
          onCreated={(createdGroup) => {
            const targetSide = sideManager.creatingGroupSide
            sideManager.setCreatingGroupSide(null)
            if (targetSide) {
              void sideManager.linkPersonGroup(targetSide, createdGroup.id)
            }
          }}
        />
      )}
    </>
  )
}

const ConfrontationColumnsWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

const UnassignDropZone = styled.div<{ $dragOver?: boolean }>`
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  color: ${metaText};
  background: ${({ theme, $dragOver }) =>
    $dragOver
      ? theme.mode === 'dark'
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(0, 0, 0, 0.05)'
      : 'transparent'};
  transition: background 0.14s ease;
`

const EmptySideSlot = styled.li`
  padding: 8px 6px;
  font-size: 12px;
  line-height: 1.5;
  color: ${metaText};

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SideUnitsSummaryBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
  padding: 10px 6px 2px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const SideUnitsSummaryHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const SideUnitsSummaryTitle = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${metaText};
`

const SideUnitsCount = styled.span`
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const SideOrbatJumpBtn = styled.button`
  padding: 2px 6px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;
  transition: background 0.14s ease;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

const SideUnitsChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const SideUnitChipLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 3px 8px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: none;
  transition:
    border-color 0.14s ease,
    color 0.14s ease,
    background 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

const SideUnitChipType = styled.span`
  font-size: 10.5px;
  font-weight: 600;
  color: ${metaText};
`
