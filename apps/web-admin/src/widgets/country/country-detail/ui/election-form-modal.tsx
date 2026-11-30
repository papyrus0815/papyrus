/**
 * 선거 등록·수정 모달 — 국가 상세 「정당·선거」의 선거를 만든다(사건 등록 모달 문법).
 * country-elections-section.widget.tsx(1만 2천 줄)에서 떼어 냈다.
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import { FiColumns } from 'react-icons/fi'
import styled from 'styled-components'
import * as EventFormS from '@/pages/events/create/event-create.styles'
import { usePoliticalSystems, type PoliticalSystem } from '@/entities/political-system/api'
import {
  findPoliticalSystemAtDate,
  formatPoliticalSystemContextSummary,
  GOVERNMENT_FORM_LABEL,
  HEAD_SELECTION_METHOD_LABEL,
} from '@/entities/political-system/model/political-system'
import {
  ELECTION_STATUS_OPTIONS,
  type ElectionDetailDto,
  type ElectionListRow,
  LEGISLATURE_CLOSURE_KIND_OPTIONS,
  type LegislatureTermClosureKind,
  createElection,
  labelElectionType,
  updateElection,
} from '@/shared/api/election'
import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { confirm } from '@/shared/ui/confirm-dialog'
import { FormSelectNative } from '@/shared/ui/form-select-native'
import {
  chamberApi,
  chamberKeys,
  chamberLabel,
  chamberSeatsAt,
  labelChamberComposition,
  labelChamberRole,
} from '@/shared/api/chamber'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  FooterActions,
  HeaderActionsBar,
  RegisterFooterStatus,
  RegisterSectionJumpNav,
  activeSectionAt,
  HeaderKindSwitchBtn,
  useModalSubmitShortcut,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { PersonRegisterModalCancelBtn, PersonRegisterModalStickyFooter } from '@/shared/ui/register-modal-shell/register-modal-shell'
import { notify } from '@/shared/ui/toast'
import { ElectionTypeStage } from './election-type-stage'
import { LinkedEventPickerField } from './linked-event-picker-field'
import * as FormS from './military-unit-form/styles'
import {
  ELECTION_STATUS_TONE,
  ELECTION_TYPE_TONE,
  LEGISLATURE_CLOSURE_TONE,
  ToneChipGroup,
  YmdDateField,
  useSplitLayoutMode,
  withTones,
} from './politics-form/politics-form-parts'

import {
  richHtmlToEditableText,
  editableTextToSavedHtml,
  resolveElectionScopeForSubmit,
  toLocalDateYmd,
  formatPercentOneDecimalForInput,
  sanitizePercentInput,
  sanitizeNonNegativeIntInput,
  parseOptionalNonNegativeInt,
  parseOptionalPercent0to100,
} from './election-form.helpers'

function addYearsToYmd(baseYmd: string, years: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseYmd.trim())
  if (!match) return ''
  const year = Number(match[1]) + years
  const month = Number(match[2])
  const day = Number(match[3])
  const shifted = new Date(Date.UTC(year, month - 1, day))
  // 윤년 2월 29일 등 월 넘어감 보정
  if (shifted.getUTCMonth() !== month - 1) {
    shifted.setUTCDate(0)
  }
  return shifted.toISOString().slice(0, 10)
}

/** 선거 등록 모달의 세 묶음 — 예전 탭(기본·의회·임기·집계·설명)을 한 화면 묶음으로 */
const ELECTION_FORM_SECTION_ID = {
  basic: 'election-form-group-basic',
  legislature: 'election-form-group-legislature',
  stats: 'election-form-group-stats',
} as const
const ELECTION_FORM_SECTION_IDS = Object.values(ELECTION_FORM_SECTION_ID)

/** 선거 폼 2단은 반반 — 공용(사건·부대) 1.1 : 0.9는 오른쪽이 짧은 폼 기준이라, 의회·서술(긴 글 두 칸)이 좁았다 */
const ElectionHalfSplitGrid = styled(FormS.SplitColumnsGrid)`
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);

  @media (max-width: ${FormS.SPLIT_MIN_WIDTH - 1}px) {
    grid-template-columns: minmax(0, 1fr);
  }
`
const ELECTION_SPLIT_LEFT_ID = 'election-form-split-left'
const ELECTION_SPLIT_RIGHT_ID = 'election-form-split-right'
const POLL_DATE_ANCHOR_ID = 'election-form-poll-date'

export function ElectionFormModal({
  electionScope,
  mode,
  initial,
  initialTab,
  existingElections = [],
  historicalCountryOptions,
  politicalSystems: externalPoliticalSystems,
  saving,
  onClose,
  onSubmit,
}: {
  /** 리치텍스트 엔티티 연결 — 서버 검색 시 정당 등 범위 한정 */
  /** 예전 서식 편집기의 인물·정당 링크 범위 — 모달 서술 칸이 textarea가 되며 쓰지 않음(호출부 호환용) */
  entityLinkCountryId?: string
  electionScope: { countryId?: string; historicalCountryId?: string }
  mode: 'create' | 'edit'
  initial?: ElectionDetailDto
  /** 수정 모달을 열 때 보여줄 탭 (서술·설명 등) */
  initialTab?: 'basic' | 'legislature' | 'stats'
  /** 동일 국가·역사국가 범위의 기존 선거 목록 (다음 회차 추천용) */
  existingElections?: ElectionListRow[]
  /** 현대 국가와 연결된 역사 국가 — 현대 국가 상세에서만 전달 */
  historicalCountryOptions: Array<{ id: string; name: string }>
  /** 국가·역사국가 정체 목록 — 미전달 시 내부에서 조회 */
  politicalSystems?: PoliticalSystem[]
  saving: boolean
  onClose: () => void
  onSubmit: (p: {
    mode: 'create' | 'edit'
    id?: string
    body:
      | Parameters<typeof createElection>[0]
      | Parameters<typeof updateElection>[1]
  }) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [shortName, setShortName] = useState(initial?.shortName ?? '')
  const [electionType, setElectionType] = useState(
    initial?.electionType ?? 'PARLIAMENTARY_CONSTITUENCY',
  )
  const electionTypeManuallyTouchedRef = useRef(mode === 'edit')
  const [status, setStatus] = useState(initial?.status ?? 'SCHEDULED')
  const [statusManuallyChanged, setStatusManuallyChanged] = useState(false)
  const [pollDate, setPollDate] = useState(
    initial?.pollDate
      ? toLocalDateYmd(initial.pollDate) ||
          new Date().toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  )
  const [description, setDescription] = useState(() =>
    richHtmlToEditableText(initial?.description),
  )
  const [legTermStart, setLegTermStart] = useState(() =>
    toLocalDateYmd(initial?.legislatureTermStart),
  )
  const [legTermEnd, setLegTermEnd] = useState(() =>
    toLocalDateYmd(initial?.legislatureTermEnd),
  )
  const playClickSound = useClickSound()
  const [voterTurnout, setVoterTurnout] = useState(
    initial?.voterTurnoutPercent != null &&
      String(initial.voterTurnoutPercent).trim() !== ''
      ? formatPercentOneDecimalForInput(initial.voterTurnoutPercent)
      : '',
  )
  /* 어느 원의 선거인가(B7) — 원을 고르고 총 의석이 비어 있으면 투표 연도의 정원으로 채운다 */
  const [chamberId, setChamberId] = useState(initial?.chamberId ?? '')
  const [chamberManuallyTouched, setChamberManuallyTouched] = useState(
    Boolean(initial?.chamberId),
  )
  const [totalSeatsStr, setTotalSeatsStr] = useState(
    initial?.totalSeats != null ? String(initial.totalSeats) : '',
  )
  const [totalSeatsManuallyTouched, setTotalSeatsManuallyTouched] = useState(
    initial?.totalSeats != null,
  )
  const [pollEndYmd, setPollEndYmd] = useState(() =>
    toLocalDateYmd(initial?.pollEndDate),
  )
  const [convOrdinalStr, setConvOrdinalStr] = useState(
    initial?.convocationOrdinal != null
      ? String(initial.convocationOrdinal)
      : '',
  )
  const [resultingClosureKind, setResultingClosureKind] = useState(
    initial?.resultingLegislatureClosureKind ?? '',
  )
  const [resultingClosureYmd, setResultingClosureYmd] = useState(() =>
    toLocalDateYmd(initial?.resultingLegislatureClosureDate),
  )
  const [resultingDissolutionNotes, setResultingDissolutionNotes] = useState(
    () => richHtmlToEditableText(initial?.resultingLegislatureDissolutionNotes),
  )
  const [scopeHistoricalCountryId, setScopeHistoricalCountryId] = useState(
    () => initial?.historicalCountryId ?? '',
  )
  const [linkedEventId, setLinkedEventId] = useState(
    () => initial?.eventId ?? '',
  )
  /*
   * 단계 — 등록은 유형 카드('type')부터, 수정은 바로 폼. 머리의 '유형 · 변경' 알약으로 언제든 카드로 돌아간다
   * (작성 중인 칸은 그대로 둔다 — 사건 모달의 분야 카드와 같은 동작).
   */
  const [stage, setStage] = useState<'type' | 'form'>(mode === 'create' ? 'type' : 'form')
  const [typeChosenOnCard, setTypeChosenOnCard] = useState(mode === 'edit')

  const showHistoricalCountryPicker = Boolean(
    electionScope.countryId && !electionScope.historicalCountryId,
  )

  const { data: fetchedPoliticalSystems = [] } = usePoliticalSystems(
    externalPoliticalSystems === undefined ? electionScope : {},
  )
  const politicalSystems =
    externalPoliticalSystems ?? fetchedPoliticalSystems

  const effectiveHistoricalIdForLookup =
    electionScope.historicalCountryId ?? (scopeHistoricalCountryId || null)

  const chamberScope = useMemo(
    () => ({
      countryId: electionScope.historicalCountryId
        ? null
        : (electionScope.countryId ?? null),
      historicalCountryId: electionScope.historicalCountryId ?? null,
    }),
    [electionScope.countryId, electionScope.historicalCountryId],
  )
  const { data: chambersRaw = [] } = useQuery({
    queryKey: chamberKeys.list(chamberScope),
    queryFn: () => chamberApi.list(chamberScope),
    enabled: Boolean(chamberScope.countryId || chamberScope.historicalCountryId),
    staleTime: 60_000,
  })

  /** 투표일과 선택된 정치체에 부합하는 활성 정체(PoliticalSystem) */
  const activePoliticalSystem = useMemo(
    () =>
      findPoliticalSystemAtDate(politicalSystems, {
        countryId: electionScope.countryId ?? null,
        historicalCountryId: effectiveHistoricalIdForLookup,
        isoDate: pollDate,
        fallbackToCurrent: false,
      }),
    [
      politicalSystems,
      electionScope.countryId,
      effectiveHistoricalIdForLookup,
      pollDate,
    ],
  )

  /** 현대국가 페이지에서 과거 투표일을 입력했을 때 연결된 역사국가 자동 추천 */
  const suggestedHistoricalCountry = useMemo(() => {
    if (
      !showHistoricalCountryPicker ||
      scopeHistoricalCountryId ||
      !activePoliticalSystem?.historicalCountryId
    ) {
      return null
    }
    const found = historicalCountryOptions.find(
      (hc) => hc.id === activePoliticalSystem.historicalCountryId,
    )
    if (!found) {
      if (activePoliticalSystem.historicalCountry?.id) {
        return {
          id: activePoliticalSystem.historicalCountry.id,
          name: activePoliticalSystem.historicalCountry.name,
        }
      }
      return null
    }
    return found
  }, [
    showHistoricalCountryPicker,
    scopeHistoricalCountryId,
    activePoliticalSystem,
    historicalCountryOptions,
  ])

  /** 활성 정체에 지정된 원(하원·상원)을 맨 위로 올린 원 목록 */
  const chambers = useMemo(() => {
    const activeSet = new Set(
      [
        activePoliticalSystem?.lowerChamberId,
        activePoliticalSystem?.upperChamberId,
      ].filter((id): id is string => Boolean(id)),
    )
    return [...chambersRaw].sort((left, right) => {
      const leftActive = activeSet.has(left.id) ? 0 : 1
      const rightActive = activeSet.has(right.id) ? 0 : 1
      if (leftActive !== rightActive) return leftActive - rightActive
      return left.name.localeCompare(right.name, 'ko')
    })
  }, [chambersRaw, activePoliticalSystem])

  const isNonChamberElectionType =
    electionType === 'PRESIDENTIAL_OR_HEAD' ||
    electionType === 'REFERENDUM_OR_PLEBISCITE'
  const isParliamentaryElectionType =
    electionType === 'PARLIAMENTARY_CONSTITUENCY' ||
    electionType === 'PARLIAMENTARY_PROPORTIONAL' ||
    electionType === 'BY_ELECTION'

  /** 원 정원 이력(ChamberSize) → 정체(lowerHouseSeats/upperHouseSeats) 폴백으로 당시 정원 산출 */
  const deriveSeatsForChamberAtPoll = useCallback(
    (targetChamberId: string, ymd: string): number | null => {
      if (!targetChamberId) return null
      const chamber = chambersRaw.find((item) => item.id === targetChamberId)
      const pollYear = Number(String(ymd).slice(0, 4))
      const validYear =
        Number.isFinite(pollYear) && pollYear > 0 ? pollYear : null
      if (chamber) {
        const fromHistory = chamberSeatsAt(chamber.sizes, validYear)
        if (fromHistory != null) return fromHistory
      }
      if (activePoliticalSystem) {
        if (
          targetChamberId === activePoliticalSystem.lowerChamberId &&
          activePoliticalSystem.lowerHouseSeats != null
        ) {
          return activePoliticalSystem.lowerHouseSeats
        }
        if (
          targetChamberId === activePoliticalSystem.upperChamberId &&
          activePoliticalSystem.upperHouseSeats != null
        ) {
          return activePoliticalSystem.upperHouseSeats
        }
        if (
          chamber?.role === 'UPPER' &&
          activePoliticalSystem.upperHouseSeats != null
        ) {
          return activePoliticalSystem.upperHouseSeats
        }
        if (
          chamber?.role !== 'UPPER' &&
          activePoliticalSystem.lowerHouseSeats != null
        ) {
          return activePoliticalSystem.lowerHouseSeats
        }
      }
      return null
    },
    [chambersRaw, activePoliticalSystem],
  )

  // 활성 정체(PoliticalSystem)에 따라 초기 선거 유형(입법부 없음→대선, 비례대표제→비례 총선) 및 기본 의회 원 자동 설정
  useEffect(() => {
    if (
      mode !== 'create' ||
      electionTypeManuallyTouchedRef.current ||
      !activePoliticalSystem
    ) {
      return
    }
    if (activePoliticalSystem.legislatureType === 'NONE') {
      if (electionType !== 'PRESIDENTIAL_OR_HEAD') {
        setElectionType('PRESIDENTIAL_OR_HEAD')
      }
      return
    }
    if (
      activePoliticalSystem.electoralSystem === 'PARTY_LIST_PR' &&
      electionType === 'PARLIAMENTARY_CONSTITUENCY'
    ) {
      setElectionType('PARLIAMENTARY_PROPORTIONAL')
    }
  }, [mode, activePoliticalSystem, electionType])

  /** 당시 헌정 체제에서 짐작되는 유형 — 카드에 '추천'만 붙이고 고르는 건 사람 몫 */
  const recommendedElectionType = useMemo(() => {
    if (!activePoliticalSystem) return null
    if (activePoliticalSystem.legislatureType === 'NONE') return 'PRESIDENTIAL_OR_HEAD'
    if (activePoliticalSystem.electoralSystem === 'PARTY_LIST_PR') return 'PARLIAMENTARY_PROPORTIONAL'
    return 'PARLIAMENTARY_CONSTITUENCY'
  }, [activePoliticalSystem])

  // 대통령·국민투표 전환 시 원(chamberId) 자동 정리, 단원제·양원제 의회 선거 시 활성 제1원(하원) 자동 선택
  useEffect(() => {
    if (isNonChamberElectionType) {
      if (chamberId) setChamberId('')
      return
    }
    const defaultSystemChamberId =
      activePoliticalSystem?.legislatureType &&
      activePoliticalSystem.legislatureType !== 'NONE'
        ? (activePoliticalSystem.lowerChamberId ??
          activePoliticalSystem.upperChamberId ??
          null)
        : null
    if (
      mode === 'create' &&
      isParliamentaryElectionType &&
      !chamberManuallyTouched &&
      !chamberId &&
      defaultSystemChamberId
    ) {
      setChamberId(defaultSystemChamberId)
    }
  }, [
    isNonChamberElectionType,
    isParliamentaryElectionType,
    mode,
    chamberManuallyTouched,
    chamberId,
    activePoliticalSystem,
  ])

  // 원 또는 투표일이 바뀔 때 사용자가 수동 편집하지 않은 총 의석을 당시 정원으로 자동 반영
  useEffect(() => {
    if (totalSeatsManuallyTouched || isNonChamberElectionType) return
    if (chamberId) {
      const seats = deriveSeatsForChamberAtPoll(chamberId, pollDate)
      if (seats != null) {
        setTotalSeatsStr(String(seats))
      }
      return
    }
    if (
      mode === 'create' &&
      isParliamentaryElectionType &&
      activePoliticalSystem?.legislatureType !== 'NONE' &&
      activePoliticalSystem?.lowerHouseSeats != null &&
      !totalSeatsStr.trim()
    ) {
      setTotalSeatsStr(String(activePoliticalSystem.lowerHouseSeats))
    }
  }, [
    chamberId,
    pollDate,
    totalSeatsManuallyTouched,
    isNonChamberElectionType,
    isParliamentaryElectionType,
    mode,
    activePoliticalSystem,
    deriveSeatsForChamberAtPoll,
    totalSeatsStr,
  ])

  useEffect(() => {
    if (mode !== 'edit' || !initial) return
    setName(initial.name ?? '')
    setShortName(initial.shortName ?? '')
    setElectionType(initial.electionType ?? 'PARLIAMENTARY_CONSTITUENCY')
    electionTypeManuallyTouchedRef.current = true
    setStatus(initial.status ?? 'SCHEDULED')
    setStatusManuallyChanged(false)
    setPollDate(
      toLocalDateYmd(initial.pollDate) || new Date().toISOString().slice(0, 10),
    )
    setPollEndYmd(toLocalDateYmd(initial.pollEndDate))
    setDescription(richHtmlToEditableText(initial.description))
    setLegTermStart(toLocalDateYmd(initial.legislatureTermStart))
    setLegTermEnd(toLocalDateYmd(initial.legislatureTermEnd))
    setVoterTurnout(
      initial.voterTurnoutPercent != null &&
        String(initial.voterTurnoutPercent).trim() !== ''
        ? formatPercentOneDecimalForInput(initial.voterTurnoutPercent)
        : '',
    )
    setTotalSeatsStr(
      initial.totalSeats != null ? String(initial.totalSeats) : '',
    )
    setTotalSeatsManuallyTouched(initial.totalSeats != null)
    setChamberId(initial.chamberId ?? '')
    setChamberManuallyTouched(Boolean(initial.chamberId))
    setConvOrdinalStr(
      initial.convocationOrdinal != null
        ? String(initial.convocationOrdinal)
        : '',
    )
    setResultingClosureKind(initial.resultingLegislatureClosureKind ?? '')
    setResultingClosureYmd(
      toLocalDateYmd(initial.resultingLegislatureClosureDate),
    )
    setResultingDissolutionNotes(
      richHtmlToEditableText(initial.resultingLegislatureDissolutionNotes),
    )
    setScopeHistoricalCountryId(initial.historicalCountryId ?? '')
    setLinkedEventId(initial.eventId ?? '')
  }, [mode, initial, initialTab])

  const nextSuggestedOrdinal = useMemo(() => {
    const targetHistId =
      electionScope.historicalCountryId ?? (scopeHistoricalCountryId || null)
    const sameType = existingElections.filter((e) => {
      if (e.electionType !== electionType) return false
      if (mode === 'edit' && e.id === initial?.id) return false
      if ((e.historicalCountryId ?? null) !== targetHistId) return false
      if (chamberId && (e.chamberId ?? '') !== chamberId) return false
      return true
    })
    const maxOrd = sameType.reduce(
      (acc, e) =>
        e.convocationOrdinal != null && e.convocationOrdinal > acc
          ? e.convocationOrdinal
          : acc,
      0,
    )
    return maxOrd > 0 ? maxOrd + 1 : sameType.length + 1
  }, [
    existingElections,
    electionType,
    mode,
    initial?.id,
    electionScope.historicalCountryId,
    scopeHistoricalCountryId,
    chamberId,
  ])

  const activeOrdinalForTemplate = useMemo(() => {
    const parsed = parseOptionalNonNegativeInt(convOrdinalStr)
    if (typeof parsed === 'number' && parsed > 0) return parsed
    return nextSuggestedOrdinal
  }, [convOrdinalStr, nextSuggestedOrdinal])

  const handleApplyTermDurationYears = useCallback(
    (years: number) => {
      const baseStart = legTermStart || pollDate
      if (!baseStart) {
        notify.error('먼저 임기 시작일 또는 투표일을 선택하세요.')
        return
      }
      if (!legTermStart) {
        setLegTermStart(baseStart)
      }
      const nextEnd = addYearsToYmd(baseStart, years)
      if (nextEnd) {
        setLegTermEnd(nextEnd)
      }
    },
    [legTermStart, pollDate],
  )

  const pollDateOrderInvalid = Boolean(
    pollDate && pollEndYmd && pollEndYmd < pollDate,
  )
  const termDateOrderInvalid = Boolean(
    legTermStart && legTermEnd && legTermEnd < legTermStart,
  )

  const legFilledCount = useMemo(
    () =>
      [
        legTermStart,
        legTermEnd,
        resultingClosureKind.trim(),
        resultingClosureYmd,
        resultingDissolutionNotes.trim(),
        description.trim(),
      ].filter(Boolean).length,
    [
      legTermStart,
      legTermEnd,
      resultingClosureKind,
      resultingClosureYmd,
      resultingDissolutionNotes,
      description,
    ],
  )

  const statsFilledCount = useMemo(
    () =>
      [
        voterTurnout.trim(),
        totalSeatsStr.trim(),
      ].filter(Boolean).length,
    [voterTurnout, totalSeatsStr],
  )


  const title = mode === 'create' ? '선거 등록' : '선거 수정'

  /* ─── 사건·군부대 등록 모달 문법: 2단 분할(좌 기본 / 우 의회·집계) + 머리 섹션 이동 ─── */
  const { layoutMode, toggleLayoutMode } = useSplitLayoutMode(
    'papyrus:election-register-layout',
  )
  const formScrollRef = useRef<HTMLDivElement | null>(null)
  const nameInputRef = useRef<HTMLInputElement | null>(null)

  /* 카드에서 폼으로 넘어오면 첫 동작은 이름 쓰기 — 이름 칸으로 */
  useEffect(() => {
    if (stage !== 'form' || mode !== 'create') return
    const frame = window.requestAnimationFrame(() => {
      if (!nameInputRef.current?.value) nameInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [stage, mode])

  const pickElectionTypeFromCard = (nextType: string) => {
    playClickSound()
    electionTypeManuallyTouchedRef.current = true
    setElectionType(nextType)
    setTypeChosenOnCard(true)
    setStage('form')
  }
  const activeTypeTone = ELECTION_TYPE_TONE[electionType] ?? null
  const ActiveTypeIcon = activeTypeTone?.Icon ?? null
  const [activeSectionId, setActiveSectionId] = useState<string>(
    ELECTION_FORM_SECTION_ID[initialTab ?? 'basic'],
  )
  const [dateErrors, setDateErrors] = useState<Record<string, string | null>>(
    {},
  )
  const setDateError = useCallback(
    (key: string) => (message: string | null) =>
      setDateErrors((prev) =>
        prev[key] === message ? prev : { ...prev, [key]: message },
      ),
    [],
  )
  const firstDateError =
    Object.values(dateErrors).find((message) => Boolean(message)) ?? null

  const splitActive = () =>
    layoutMode === 'split' &&
    typeof window !== 'undefined' &&
    window.matchMedia?.(`(min-width: ${FormS.SPLIT_MIN_WIDTH}px)`).matches ===
      true

  const jumpToSection = (sectionId: string) => {
    setActiveSectionId(sectionId)
    if (splitActive()) {
      if (sectionId === ELECTION_FORM_SECTION_ID.basic) {
        document
          .getElementById(ELECTION_SPLIT_LEFT_ID)
          ?.scrollTo?.({ top: 0, behavior: 'smooth' })
        return
      }
      if (sectionId === ELECTION_FORM_SECTION_ID.legislature) {
        document
          .getElementById(ELECTION_SPLIT_RIGHT_ID)
          ?.scrollTo?.({ top: 0, behavior: 'smooth' })
        return
      }
    }
    document
      .getElementById(sectionId)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  /* 서술·설명 편집으로 연 수정 모달 — 그 묶음에서 시작한다(예전 initialTab) */
  useEffect(() => {
    if (!initialTab || initialTab === 'basic') return
    const frame = window.requestAnimationFrame(() => {
      document
        .getElementById(ELECTION_FORM_SECTION_ID[initialTab])
        ?.scrollIntoView?.({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [initialTab])

  /** 스크롤 위치로 머리 알약을 따라간다 — 2단이면 칸마다 따로 */
  const handleFormScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    let nextId: string
    if (target?.id === ELECTION_SPLIT_LEFT_ID) {
      nextId = ELECTION_FORM_SECTION_ID.basic
    } else if (target?.id === ELECTION_SPLIT_RIGHT_ID) {
      nextId = activeSectionAt(target, [
        ELECTION_FORM_SECTION_ID.legislature,
        ELECTION_FORM_SECTION_ID.stats,
      ])
    } else {
      nextId = activeSectionAt(event.currentTarget, ELECTION_FORM_SECTION_IDS)
    }
    setActiveSectionId((prev) => (prev === nextId ? prev : nextId))
  }

  const handlePollDateChange = (ymd: string) => {
    setPollDate(ymd)
    // 지난 날짜는 '마감', 오늘 이후는 '예정' — 상태를 직접 고르기 전까지만
    if (mode === 'create' && !statusManuallyChanged && ymd) {
      const todayYmd = new Date().toISOString().slice(0, 10)
      if (ymd < todayYmd && status === 'SCHEDULED') setStatus('FINALIZED')
      else if (ymd >= todayYmd && status === 'FINALIZED') setStatus('SCHEDULED')
    }
  }

  const formSnapshot = JSON.stringify([
    name,
    shortName,
    electionType,
    status,
    pollDate,
    pollEndYmd,
    description,
    legTermStart,
    legTermEnd,
    voterTurnout,
    totalSeatsStr,
    convOrdinalStr,
    resultingClosureKind,
    resultingClosureYmd,
    resultingDissolutionNotes,
    scopeHistoricalCountryId,
    linkedEventId,
  ])
  const [initialSnapshot] = useState(formSnapshot)
  const isDirty = formSnapshot !== initialSnapshot

  const requestClose = useCallback(async () => {
    if (saving) return
    if (
      isDirty &&
      !(await confirm({
        title: '확인',
        message:
          mode === 'create'
            ? '작성 중인 선거 정보가 사라집니다. 창을 닫으시겠습니까?'
            : '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?',
      }))
    ) {
      return
    }
    onClose()
  }, [isDirty, mode, onClose, saving])

  const missingRequired = [
    !name.trim() ? '명칭' : null,
    !pollDate ? '투표일' : null,
  ].filter((label): label is string => label !== null)
  const orderProblem =
    firstDateError ??
    (pollDateOrderInvalid
      ? '투표 종료일이 투표일보다 앞설 수 없습니다.'
      : termDateOrderInvalid
        ? '의회 임기 종료일이 시작일보다 앞설 수 없습니다.'
        : null)
  const canSubmit = !saving && missingRequired.length === 0 && !orderProblem

  const focusFirstMissing = () => {
    if (!name.trim()) {
      jumpToSection(ELECTION_FORM_SECTION_ID.basic)
      nameInputRef.current?.focus()
      return
    }
    const pollField = document.getElementById(POLL_DATE_ANCHOR_ID)
    pollField?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    pollField?.querySelector<HTMLInputElement>('input')?.focus()
  }

  const handleSubmit = () => {
    if (!canSubmit) return
    if (pollDateOrderInvalid) {
      notify.error('투표 종료일이 투표일보다 앞설 수 없습니다.')
      return
    }
    if (termDateOrderInvalid) {
      notify.error(
        '의회 임기 종료일이 임기 시작일보다 앞설 수 없습니다.',
      )
      return
    }
    const turnoutParsed = parseOptionalPercent0to100(voterTurnout)
    if (turnoutParsed === 'invalid') {
      notify.error(
        '투표율(참여)은 0~100 사이 숫자(소수 첫째 자리까지)이거나 비워 두세요.',
      )
      return
    }
    const totalSeatsParsed =
      parseOptionalNonNegativeInt(totalSeatsStr)
    if (totalSeatsParsed === 'invalid') {
      notify.error('총 의석은 0 이상의 정수이거나 비워 두세요.')
      return
    }
    const convOrdinalParsed =
      parseOptionalNonNegativeInt(convOrdinalStr)
    if (convOrdinalParsed === 'invalid') {
      notify.error(
        '회차(숫자)는 0 이상의 정수이거나 비워 두세요.',
      )
      return
    }
    const iso = `${pollDate}T12:00:00.000Z`
    const pollEndIso = pollEndYmd
      ? `${pollEndYmd}T12:00:00.000Z`
      : null
    const termStartIso = legTermStart
      ? `${legTermStart}T12:00:00.000Z`
      : null
    const termEndIso = legTermEnd
      ? `${legTermEnd}T12:00:00.000Z`
      : null
    const resultingClosureIso = resultingClosureYmd
      ? `${resultingClosureYmd}T12:00:00.000Z`
      : null
    const turnoutBody =
      turnoutParsed === null ? null : String(turnoutParsed)
    const scopeFields = resolveElectionScopeForSubmit(
      electionScope,
      scopeHistoricalCountryId,
    )
    const resultingKindVal =
      resultingClosureKind.trim() === ''
        ? null
        : // select 옵션이 LEGISLATURE_CLOSURE_KIND_OPTIONS로 한정되므로 안전
          (resultingClosureKind as LegislatureTermClosureKind)
    const chronologyExtra = {
      pollEndDate: pollEndIso,
      convocationOrdinal: convOrdinalParsed,
      resultingLegislatureClosureKind: resultingKindVal,
      resultingLegislatureClosureDate: resultingClosureIso,
      resultingLegislatureDissolutionNotes: editableTextToSavedHtml(
        resultingDissolutionNotes,
        initial?.resultingLegislatureDissolutionNotes,
      ),
    }
    const eventIdBody = linkedEventId.trim() || null
    if (mode === 'create') {
      onSubmit({
        mode: 'create',
        body: {
          name: name.trim(),
          shortName: shortName.trim() || null,
          electionType,
          status,
          pollDate: iso,
          ...scopeFields,
          legislatureTermStart: termStartIso,
          legislatureTermEnd: termEndIso,
          voterTurnoutPercent: turnoutBody,
          totalSeats: totalSeatsParsed,
          chamberId: chamberId || null,
          description: editableTextToSavedHtml(description, initial?.description),
          eventId: eventIdBody,
          ...chronologyExtra,
        },
      })
    } else {
      onSubmit({
        mode: 'edit',
        id: initial!.id,
        body: {
          name: name.trim(),
          shortName: shortName.trim() || null,
          electionType,
          status,
          pollDate: iso,
          ...scopeFields,
          legislatureTermStart: termStartIso,
          legislatureTermEnd: termEndIso,
          voterTurnoutPercent: turnoutBody,
          totalSeats: totalSeatsParsed,
          chamberId: chamberId || null,
          description: editableTextToSavedHtml(description, initial?.description),
          eventId: eventIdBody,
          ...chronologyExtra,
        },
      })
    }
  }

  useModalSubmitShortcut({
    enabled: canSubmit,
    scrollContainerRef: formScrollRef,
    onSubmit: handleSubmit,
  })

  const electionSections = [
    {
      id: ELECTION_FORM_SECTION_ID.basic,
      label: '기본 정보',
      badge: missingRequired.length === 0 ? '✓' : null,
    },
    {
      id: ELECTION_FORM_SECTION_ID.stats,
      label: '투표·결과',
      badge: statsFilledCount > 0 ? String(statsFilledCount) : null,
    },
    {
      id: ELECTION_FORM_SECTION_ID.legislature,
      label: '의회·서술',
      badge: legFilledCount > 0 ? String(legFilledCount) : null,
    },
  ]

  const statusChipOptions = withTones(
    ELECTION_STATUS_OPTIONS,
    ELECTION_STATUS_TONE,
  )
  const closureChipOptions = withTones(
    LEGISLATURE_CLOSURE_KIND_OPTIONS,
    LEGISLATURE_CLOSURE_TONE,
  )

  /*
   * 칸 배치 = 성격 순서. 왼쪽은 '어떤 선거인가'(유형 → 명칭 → 회차 → 소속 → 연결 사건)와 '언제·어떻게 끝났나'
   * (투표 기간 → 상태 → 집계), 오른쪽은 이 선거로 꾸려진 의회(임기 → 실제 종료 → 종료 서술)와 긴 글(설명).
   * 명칭이 맨 앞(사건 등록 모달과 같은 문법). 명칭 추천 버튼('제13대 표준 명칭 채우기'·'다음 회차')은 걷었다 —
   * 회차 칸 자리표시가 같은 안내를 한다. 서술 두 칸은 textarea(서식·인물 링크는 선거 상세 서술 칸에서).
   */
  const basicSectionNode = (
    <FormS.FormGroupSection
      id={ELECTION_FORM_SECTION_ID.basic}
      aria-labelledby={`${ELECTION_FORM_SECTION_ID.basic}-title`}
    >
      <FormS.FormGroupTitle id={`${ELECTION_FORM_SECTION_ID.basic}-title`}>
        기본 정보
        {activePoliticalSystem ? (
          <FormS.FormGroupSummaryBadge title="투표일 기준 매칭된 헌정 체제">
            {formatPoliticalSystemContextSummary(activePoliticalSystem)}
          </FormS.FormGroupSummaryBadge>
        ) : null}
      </FormS.FormGroupTitle>
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="election-form-name">
          명칭 <EventFormS.Required>*</EventFormS.Required>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.TitleInput
            ref={nameInputRef}
            id="election-form-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            aria-required
            placeholder={`예: 제${activeOrdinalForTemplate}대 ${labelElectionType(electionType)}`}
          />
        </EventFormS.FormField>
      </EventFormS.FormRow>
      {/* 유형은 1단계 카드에서 고르고 머리 알약으로 바꾼다 — 여기엔 당시 헌정 체제와 어긋날 때의 안내만 */}
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">유형</EventFormS.FormLabel>
        <EventFormS.FormField>
          <TypeSummaryLine>
            <strong>{labelElectionType(electionType)}</strong>
            <TypeChangeLink type="button" onClick={() => setStage('type')}>
              유형 카드에서 바꾸기
            </TypeChangeLink>
          </TypeSummaryLine>
          {isParliamentaryElectionType &&
          activePoliticalSystem?.legislatureType === 'NONE' ? (
            <EventFormS.Hint>
              참고: 당시 헌정 체제(
              {activePoliticalSystem.name || '의회 없음'})는 입법부 없음(NONE)으로
              등록되어 있습니다. 제헌의회·자문기구 선거인지 확인하세요.
            </EventFormS.Hint>
          ) : electionType === 'PRESIDENTIAL_OR_HEAD' &&
            activePoliticalSystem?.headSelectionMethod === 'INDIRECT' ? (
            <EventFormS.Hint>
              참고: 당시 헌정 체제(
              {activePoliticalSystem.name || '간선제'})는 국가원수{' '}
              <strong>
                {
                  HEAD_SELECTION_METHOD_LABEL[
                    activePoliticalSystem.headSelectionMethod
                  ]
                }
              </strong>
              으로 등록되어 있습니다. 간선 대선(의회·선거인단 표결) 기록임을
              서술·후보 결과에 함께 남기면 명확합니다.
            </EventFormS.Hint>
          ) : electionType === 'PRESIDENTIAL_OR_HEAD' &&
            activePoliticalSystem &&
            (activePoliticalSystem.governmentForm === 'PARLIAMENTARY' ||
              activePoliticalSystem.governmentForm ===
                'CONSTITUTIONAL_MONARCHY' ||
              activePoliticalSystem.governmentForm === 'ABSOLUTE_MONARCHY') &&
            activePoliticalSystem.headOfStateHasPower === false ? (
            <EventFormS.Hint>
              참고: 당시 헌정 체제(
              {GOVERNMENT_FORM_LABEL[activePoliticalSystem.governmentForm]})는
              내각 책임·입헌군주제 계열입니다. 총리가 선출되는 총선이라면 의회 선거
              유형을 고르세요.
            </EventFormS.Hint>
          ) : isParliamentaryElectionType &&
            activePoliticalSystem?.electoralSystem === 'PARALLEL' ? (
            <EventFormS.Hint>
              참고: 당시 헌정 체제는{' '}
              <strong>병립형(지역구+비례대표)</strong> 선거제입니다. 지역구와
              비례대표를 각각 등록할 때 동일 회차·동일 원(院)으로 지정하면 대시보드에서
              자동 합산됩니다.
            </EventFormS.Hint>
          ) : null}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          회차·짧은 이름<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.SubTitleGrid>
            <FormS.SubTitleField>
              <FormS.SubTitleLabel>회차(숫자)</FormS.SubTitleLabel>
              <EventFormS.Input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={convOrdinalStr}
                onChange={(event) =>
                  setConvOrdinalStr(
                    sanitizeNonNegativeIntInput(event.target.value),
                  )
                }
                placeholder="예: 21 · 동일 국가·유형 내 순번"
              />
            </FormS.SubTitleField>
            <FormS.SubTitleField>
              <FormS.SubTitleLabel>짧은 이름</FormS.SubTitleLabel>
              <EventFormS.Input
                value={shortName}
                onChange={(event) => setShortName(event.target.value)}
                placeholder={`예: 제${activeOrdinalForTemplate}대`}
              />
            </FormS.SubTitleField>
          </FormS.SubTitleGrid>
        </EventFormS.FormField>
      </EventFormS.FormRow>
      {showHistoricalCountryPicker ? (
        <EventFormS.FormRow>
          <EventFormS.FormLabel htmlFor="election-form-historical-country">
            역사 국가<FormS.OptionalTag>(선택)</FormS.OptionalTag>
          </EventFormS.FormLabel>
          <EventFormS.FormField>
            <FormSelectNative
              id="election-form-historical-country"
              value={scopeHistoricalCountryId}
              onChange={(event) =>
                setScopeHistoricalCountryId(event.target.value)
              }
            >
              <option value="">(미지정 · 이 현대 국가에만 연결)</option>
              {[...historicalCountryOptions]
                .sort((left, right) =>
                  left.name.localeCompare(right.name, 'ko', {
                    sensitivity: 'base',
                  }),
                )
                .map((historical) => (
                  <option key={historical.id} value={historical.id}>
                    {historical.name}
                  </option>
                ))}
            </FormSelectNative>
            {suggestedHistoricalCountry ? (
              <EventFormS.Hint>
                투표일({pollDate.slice(0, 4)}년)은 역사 국가 「
                {suggestedHistoricalCountry.name}」 시기입니다 —{' '}
                <button
                  type="button"
                  onClick={() =>
                    setScopeHistoricalCountryId(suggestedHistoricalCountry.id)
                  }
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: '#6366f1',
                    fontWeight: 700,
                    textDecoration: 'underline',
                    cursor: 'pointer',
                  }}
                >
                  이 역사 국가로 설정
                </button>
              </EventFormS.Hint>
            ) : null}
          </EventFormS.FormField>
        </EventFormS.FormRow>
      ) : null}
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="election-form-linked-event">
          연결 사건<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          {/* 예전엔 사건 UUID를 손으로 붙이는 칸이라 연결이 0건이었다 — 사건 검색으로 고른다 */}
          <LinkedEventPickerField
            inputId="election-form-linked-event"
            value={linkedEventId}
            initialTitle={initial?.event?.title ?? null}
            nearYear={Number.parseInt(pollDate.slice(0, 4), 10) || null}
            onChange={setLinkedEventId}
          />
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  const statsSectionNode = (
    <FormS.FormGroupSection
      id={ELECTION_FORM_SECTION_ID.stats}
      aria-labelledby={`${ELECTION_FORM_SECTION_ID.stats}-title`}
    >
      <FormS.FormGroupTitle id={`${ELECTION_FORM_SECTION_ID.stats}-title`}>
        투표·결과
        {statsFilledCount > 0 ? (
          <FormS.FormGroupSummaryBadge>{statsFilledCount}칸</FormS.FormGroupSummaryBadge>
        ) : null}
      </FormS.FormGroupTitle>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          투표 기간 <EventFormS.Required>*</EventFormS.Required>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.DateRangeGrid>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>투표일</FormS.SubTitleLabel>
              <YmdDateField
                anchorId={POLL_DATE_ANCHOR_ID}
                ariaLabel="투표일"
                pickerTitle="투표일 선택"
                value={pollDate}
                onChange={handlePollDateChange}
                onErrorChange={setDateError('poll')}
              />
            </FormS.DateColumn>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>투표 종료일 (선택)</FormS.SubTitleLabel>
              <YmdDateField
                ariaLabel="투표 종료일"
                pickerTitle="투표 종료일"
                value={pollEndYmd}
                onChange={setPollEndYmd}
                onErrorChange={setDateError('pollEnd')}
                error={pollDateOrderInvalid}
                minDate={pollDate || undefined}
              />
            </FormS.DateColumn>
          </FormS.DateRangeGrid>
          {pollDateOrderInvalid ? (
            <EventFormS.ErrorMessage role="alert">
              투표 종료일({pollEndYmd})이 투표일({pollDate})보다 앞설 수 없습니다.
            </EventFormS.ErrorMessage>
          ) : (
            <EventFormS.Hint>
              여러 날에 걸친 투표·개표면 종료일을 함께 적습니다.
            </EventFormS.Hint>
          )}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div" id="election-form-status-label">
          상태
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <ToneChipGroup
            ariaLabelledBy="election-form-status-label"
            value={status}
            onChange={(next) => {
              if (!next) return
              setStatusManuallyChanged(true)
              setStatus(next)
            }}
            options={statusChipOptions}
          />
          {mode === 'create' && !statusManuallyChanged ? (
            <EventFormS.Hint>
              투표일을 고르면 지난 날짜는 ‘마감’, 오늘 이후는 ‘예정’으로 맞춥니다.
            </EventFormS.Hint>
          ) : null}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          집계<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.SubTitleGrid>
            <FormS.SubTitleField>
              <FormS.SubTitleLabel>투표율(참여) %</FormS.SubTitleLabel>
              <EventFormS.Input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={voterTurnout}
                onChange={(event) =>
                  setVoterTurnout(sanitizePercentInput(event.target.value))
                }
                placeholder="0–100 · 소수 첫째 자리까지"
              />
            </FormS.SubTitleField>
            <FormS.SubTitleField>
              <FormS.SubTitleLabel>총 의석</FormS.SubTitleLabel>
              <EventFormS.Input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={totalSeatsStr}
                onChange={(event) => {
                  const sanitized = sanitizeNonNegativeIntInput(
                    event.target.value,
                  )
                  setTotalSeatsStr(sanitized)
                  setTotalSeatsManuallyTouched(sanitized.trim() !== '')
                }}
                placeholder="0 이상 정수"
              />
            </FormS.SubTitleField>
          </FormS.SubTitleGrid>
          <EventFormS.Hint>
            정당별 득표·의석과 후보자 개표 결과는 저장 후 선거 상세에서 입력합니다.
          </EventFormS.Hint>
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  const legislatureSectionNode = (
    <FormS.FormGroupSection
      id={ELECTION_FORM_SECTION_ID.legislature}
      aria-labelledby={`${ELECTION_FORM_SECTION_ID.legislature}-title`}
    >
      <FormS.FormGroupTitle id={`${ELECTION_FORM_SECTION_ID.legislature}-title`}>
        의회·서술
        {legFilledCount > 0 ? (
          <FormS.FormGroupSummaryBadge>{legFilledCount}칸</FormS.FormGroupSummaryBadge>
        ) : null}
      </FormS.FormGroupTitle>
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="election-chamber">
          원(院)<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormSelectNative
            id="election-chamber"
            value={chamberId}
            disabled={isNonChamberElectionType}
            onChange={(event) => {
              const nextId = event.target.value
              setChamberManuallyTouched(true)
              setChamberId(nextId)
              if (nextId && !totalSeatsManuallyTouched) {
                const seats = deriveSeatsForChamberAtPoll(nextId, pollDate)
                if (seats != null) setTotalSeatsStr(String(seats))
              }
            }}
          >
            <option value="">고르지 않음 — 대통령·국민투표 등</option>
            {chambers.map((chamber) => {
              const isActiveInRegime =
                chamber.id === activePoliticalSystem?.lowerChamberId ||
                chamber.id === activePoliticalSystem?.upperChamberId
              return (
                <option key={chamber.id} value={chamber.id}>
                  {isActiveInRegime ? '★ ' : ''}
                  {chamberLabel(chamber)} · {labelChamberRole(chamber.role)}
                  {isActiveInRegime ? ' (당시 정체 의회)' : ''}
                </option>
              )
            })}
          </FormSelectNative>
          {(() => {
            const pickedChamber = chambers.find((ch) => ch.id === chamberId)
            if (
              pickedChamber?.composition &&
              (pickedChamber.composition === 'APPOINTED' ||
                pickedChamber.composition === 'HEREDITARY' ||
                pickedChamber.composition === 'CORPORATIST')
            ) {
              return (
                <EventFormS.Hint>
                  참고: 선택한 「{chamberLabel(pickedChamber)}」은(는){' '}
                  <strong>
                    {labelChamberComposition(pickedChamber.composition)}
                  </strong>{' '}
                  구성입니다. 직선 선거 대상 원이 맞는지 확인하세요.
                </EventFormS.Hint>
              )
            }
            if (
              isParliamentaryElectionType &&
              activePoliticalSystem?.legislatureType === 'BICAMERAL' &&
              !chamberId
            ) {
              return (
                <EventFormS.Hint>
                  당시 헌정 체제는 <strong>양원제</strong>입니다. 하원·상원 회차와
                  전회차 비교가 섞이지 않도록 위에서 어느 원의 선거인지 선택하세요.
                </EventFormS.Hint>
              )
            }
            return (
              <EventFormS.Hint>
                원은 정체·헌정 탭의 「의회 — 원」에서 관리합니다. 고르면 투표 연도의
                정원(없으면 정체 기본 의석)을 총 의석으로 채웁니다.
              </EventFormS.Hint>
            )
          })()}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          의회 임기<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.DateRangeGrid>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>시작</FormS.SubTitleLabel>
              <YmdDateField
                ariaLabel="의회 임기 시작일"
                pickerTitle="의회 임기 시작일"
                value={legTermStart}
                onChange={setLegTermStart}
                onErrorChange={setDateError('termStart')}
              />
            </FormS.DateColumn>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>종료</FormS.SubTitleLabel>
              <YmdDateField
                ariaLabel="의회 임기 종료일"
                pickerTitle="의회 임기 종료일"
                value={legTermEnd}
                onChange={setLegTermEnd}
                onErrorChange={setDateError('termEnd')}
                error={termDateOrderInvalid}
                minDate={legTermStart || undefined}
              />
            </FormS.DateColumn>
          </FormS.DateRangeGrid>
          {legTermStart || pollDate ? (
            <FormS.TitleSuggestionRow aria-label="임기 빠른 입력">
              <FormS.TitleSuggestionLabel>빠른 입력</FormS.TitleSuggestionLabel>
              {pollDate && legTermStart !== pollDate ? (
                <FormS.TitleSuggestionButton
                  type="button"
                  onClick={() => setLegTermStart(pollDate)}
                  title="투표일을 임기 시작일로 동일하게 지정합니다"
                >
                  시작 = 투표일
                </FormS.TitleSuggestionButton>
              ) : null}
              {(() => {
                const constitutionalYears =
                  electionType === 'PRESIDENTIAL_OR_HEAD'
                    ? (activePoliticalSystem?.headOfStateTermYears ?? null)
                    : chamberId &&
                        chamberId === activePoliticalSystem?.upperChamberId
                      ? (activePoliticalSystem?.upperHouseTermYears ?? null)
                      : (activePoliticalSystem?.lowerHouseTermYears ?? null)
                if (!constitutionalYears) return null
                return (
                  <FormS.TitleSuggestionButton
                    type="button"
                    onClick={() =>
                      handleApplyTermDurationYears(constitutionalYears)
                    }
                    title={`당시 헌정 체제의 법정 임기(${constitutionalYears}년)를 적용합니다`}
                  >
                    ★ 헌법 임기 +{constitutionalYears}년
                  </FormS.TitleSuggestionButton>
                )
              })()}
              {[3, 4, 5].map((years) => (
                <FormS.TitleSuggestionButton
                  key={years}
                  type="button"
                  onClick={() => handleApplyTermDurationYears(years)}
                  title={`임기 시작일(또는 투표일)로부터 +${years}년 후로 설정`}
                >
                  종료 +{years}년
                </FormS.TitleSuggestionButton>
              ))}
            </FormS.TitleSuggestionRow>
          ) : null}
          {termDateOrderInvalid ? (
            <EventFormS.ErrorMessage role="alert">
              임기 종료일({legTermEnd})이 임기 시작일({legTermStart})보다 앞설 수
              없습니다.
            </EventFormS.ErrorMessage>
          ) : null}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div" id="election-form-closure-label">
          실제 종료<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <ToneChipGroup
            ariaLabelledBy="election-form-closure-label"
            value={resultingClosureKind}
            onChange={setResultingClosureKind}
            options={closureChipOptions}
            allowDeselect
          />
          <FormS.DateRangeGrid>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>실제 종료·해산일</FormS.SubTitleLabel>
              <YmdDateField
                ariaLabel="실제 종료·해산일"
                pickerTitle="이번 의회 실제 종료·해산일"
                value={resultingClosureYmd}
                onChange={setResultingClosureYmd}
                onErrorChange={setDateError('closure')}
              />
            </FormS.DateColumn>
          </FormS.DateRangeGrid>
          <EventFormS.Hint>
            이 선거로 꾸려진 의회가 어떻게 끝났는지 — 고른 유형을 다시 누르면
            해제됩니다.
            {activePoliticalSystem?.governmentForm === 'PARLIAMENTARY' ||
            activePoliticalSystem?.governmentForm === 'CONSTITUTIONAL_MONARCHY'
              ? ' (의원내각제·입헌군주제에서는 내각 불신임·조기 해산이 자주 쓰입니다)'
              : activePoliticalSystem?.governmentForm === 'SEMI_PRESIDENTIAL'
                ? ' (이원집정부제에서는 대통령 해산령·조기 해산을 구분해 기록할 수 있습니다)'
                : ''}
          </EventFormS.Hint>
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="election-form-closure-notes">
          종료 서술<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <EventFormS.Textarea
            id="election-form-closure-notes"
            value={resultingDissolutionNotes}
            onChange={(event) => setResultingDissolutionNotes(event.target.value)}
            placeholder="정시 만료·조기 해산 경위 등 (선택)"
            rows={4}
          />
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="election-form-description">
          설명<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <EventFormS.Textarea
            id="election-form-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="선거의 배경·쟁점·결과 의의 (선택) — 인물 링크·서식은 선거 상세의 서술 칸에서"
            rows={6}
          />
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  return (
    <RegisterModal
      isOpen
      onClose={() => {
        void requestClose()
      }}
      closeOnEsc={!saving}
      closeOnOverlayClick={!saving}
      trapFocus={false}
      title={title}
      headerActions={
        stage === 'type' ? undefined : (
        <HeaderActionsBar>
          <HeaderKindSwitchBtn
            type="button"
            style={
              activeTypeTone
                ? ({
                    '--dom-rgb': activeTypeTone.rgb,
                    '--dom-text': activeTypeTone.text,
                    '--dom-text-dark': activeTypeTone.textDark,
                  } as React.CSSProperties)
                : undefined
            }
            aria-label={`선거 유형: ${labelElectionType(electionType)} (클릭하여 유형 카드 다시 고르기)`}
            title="작성 중인 내용은 그대로 두고 유형 카드를 다시 엽니다"
            onClick={() => {
              playClickSound()
              setStage('type')
            }}
          >
            {ActiveTypeIcon ? <ActiveTypeIcon size={12} aria-hidden /> : null}
            <span>{labelElectionType(electionType)} · 변경</span>
          </HeaderKindSwitchBtn>
          <RegisterSectionJumpNav
            sections={electionSections}
            activeId={activeSectionId}
            onJump={jumpToSection}
          />
          <FormS.LayoutModeToggleBtn
            type="button"
            $active={layoutMode === 'split'}
            aria-pressed={layoutMode === 'split'}
            aria-label={
              layoutMode === 'split'
                ? '1단 세로 보기로 전환'
                : '2단 좌우 분할 보기로 전환'
            }
            title={
              layoutMode === 'split'
                ? '좌우 2단 분할 보기 중 (클릭 시 1단 세로 보기로 전환)'
                : '1단 세로 보기 중 (클릭 시 좌우 2단 분할 보기로 전환)'
            }
            onClick={toggleLayoutMode}
          >
            <FiColumns size={13} aria-hidden="true" />
            <span>{layoutMode === 'split' ? '2단 분할' : '1단 보기'}</span>
          </FormS.LayoutModeToggleBtn>
        </HeaderActionsBar>
        )
      }
      maxWidth={
        stage === 'form' && layoutMode === 'split' ? 'min(1440px, 96vw)' : 'min(1040px, 96vw)'
      }
      minHeight={stage === 'type' ? 'auto' : '90vh'}
      height={stage === 'form' && layoutMode === 'split' ? '90vh' : undefined}
      fullBleedOnMobile
    >
      {stage === 'type' ? (
        <TypeStageScroll>
          <ElectionTypeStage
            stepLabel={mode === 'create' ? '1 / 3' : '유형 변경'}
            selectedType={typeChosenOnCard ? electionType : null}
            recommendedType={recommendedElectionType}
            recommendedReason={activePoliticalSystem?.name ?? null}
            onSelect={pickElectionTypeFromCard}
            onSkip={() => {
              playClickSound()
              setStage('form')
            }}
            skipLabel={
              typeChosenOnCard
                ? `'${labelElectionType(electionType)}' 그대로 계속`
                : `'${labelElectionType(electionType)}'로 바로 작성`
            }
          />
        </TypeStageScroll>
      ) : (
      <>
      <FormS.MilitaryModalFormScroll
        ref={formScrollRef}
        $layoutMode={layoutMode}
        onScroll={handleFormScroll}
        onScrollCapture={handleFormScroll}
      >
        {saving ? (
          <FormS.BusyBar role="status" aria-live="polite">
            {mode === 'create'
              ? '선거를 등록하는 중...'
              : '수정 사항을 저장하는 중...'}
          </FormS.BusyBar>
        ) : null}
        <EventFormS.FormSection>
          {layoutMode === 'split' ? (
            <ElectionHalfSplitGrid>
              <FormS.SplitColumnLeft id={ELECTION_SPLIT_LEFT_ID}>
                {basicSectionNode}
                {statsSectionNode}
              </FormS.SplitColumnLeft>
              <FormS.SplitColumnRight id={ELECTION_SPLIT_RIGHT_ID}>
                {legislatureSectionNode}
              </FormS.SplitColumnRight>
            </ElectionHalfSplitGrid>
          ) : (
            <>
              {basicSectionNode}
              {statsSectionNode}
              {legislatureSectionNode}
            </>
          )}
        </EventFormS.FormSection>
      </FormS.MilitaryModalFormScroll>

      <PersonRegisterModalStickyFooter>
        <RegisterFooterStatus
          missing={missingRequired}
          onJumpToMissing={focusFirstMissing}
          problem={orderProblem}
          readyLabel={mode === 'create' ? '등록 준비 완료' : '수정 준비 완료'}
          shortcuts={[{ keys: '⌘↵', label: '저장' }]}
        />
        <FooterActions>
          <PersonRegisterModalCancelBtn
            type="button"
            onClick={() => {
              void requestClose()
            }}
            disabled={saving}
          >
            취소
          </PersonRegisterModalCancelBtn>
          <FormS.ModalPrimarySubmitBtn
            type="button"
            disabled={!canSubmit}
            title={
              missingRequired.length > 0
                ? `필수 입력: ${missingRequired.join(', ')}`
                : (orderProblem ?? '단축키: ⌘/Ctrl + Enter')
            }
            onClick={handleSubmit}
          >
            {saving
              ? mode === 'create'
                ? '등록 중...'
                : '수정 중...'
              : mode === 'create'
                ? '선거 등록'
                : '수정 완료'}
          </FormS.ModalPrimarySubmitBtn>
        </FooterActions>
      </PersonRegisterModalStickyFooter>
      </>
      )}
    </RegisterModal>
  )
}

/* ─── 유형 단계 · 유형 줄 ─── */

const TypeStageScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 32px 28px;

  @media (max-width: 640px) {
    padding: 18px 16px 22px;
  }
`

const TypeSummaryLine = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 12px;
  min-height: 24px;
  font-size: 14px;

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const TypeChangeLink = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.primary};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
    border-radius: 4px;
  }
`
