/**
 * 선거 등록·수정 모달 — 국가 상세 「정당·선거」의 선거를 만든다. 사건 등록 모달과 같은 흐름:
 *
 *   1 / 3 유형 카드 → 2 기본 · 투표(명칭을 크게 쓰는 머리 + 투표 기간·상태·집계) → 3 의회 · 서술
 *
 * - 머리: 고른 유형 알약(눌러 카드로) · 단계 알약 · 2단 분할 · 초기화
 * - 푸터: 자동 저장됨 · 빠진 필수로 가는 알약(진행 점) · 이전/다음 단계 · 등록 후 계속 · 진행이 차오르는 등록 단추
 * - 등록 후 계속: 같은 유형·소속·원으로 다음 회차(+1)·임기만큼 뒤 투표일을 채워 다시 연다
 *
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
import {
  FiArrowLeft,
  FiArrowRight,
  FiCalendar,
  FiClock,
  FiColumns,
  FiFlag,
  FiHome,
  FiLink,
  FiMinus,
  FiRotateCcw,
  FiStar,
} from 'react-icons/fi'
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
  DraftSavedBadge,
  FooterActions,
  FooterHint,
  FooterJumpArrow,
  FooterJumpButton,
  FooterKbd,
  FooterMissingCount,
  FooterReadyBadge,
  FooterReadyGroup,
  FooterShortcutItem,
  FooterStepDot,
  FooterStepDots,
  HeaderActionsBar,
  HeaderKindSwitchBtn,
  HeaderResetBtn,
  HeaderWizardStepBtn,
  HeaderWizardSwitchGroup,
  ProgressCount,
  ProgressPrimaryBtn,
  SectionJumpBadge,
  WizardFooterStepBtn,
  WizardPrimaryNextBtn,
  useModalSubmitShortcut,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { PersonRegisterModalCancelBtn, PersonRegisterModalStickyFooter } from '@/shared/ui/register-modal-shell/register-modal-shell'
import { notify } from '@/shared/ui/toast'
import { EventHero, HeroPill } from '@/widgets/event-form/ui/event-hero'
import { ElectionTypeStage } from './election-type-stage'
import { LinkedEventPickerField } from './linked-event-picker-field'
import * as FormS from './military-unit-form/styles'
import {
  ELECTION_STATUS_TONE,
  ELECTION_TYPE_TONE,
  LEGISLATURE_CLOSURE_TONE,
  PICK_TONE,
  ToneChipGroup,
  type ToneChipOption,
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

/**
 * 선거 등록 모달의 네 묶음 — 2단계(기본 정보 | 투표·결과) · 3단계(의회 | 서술).
 * 예전엔 세 묶음을 한 화면에 늘어놓고 머리 알약으로 스크롤만 옮겼다.
 */
const ELECTION_FORM_SECTION_ID = {
  basic: 'election-form-group-basic',
  stats: 'election-form-group-stats',
  legislature: 'election-form-group-legislature',
  prose: 'election-form-group-prose',
} as const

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

/**
 * '등록 후 계속'이 다음 선거로 넘기는 값 — 같은 유형·소속·원은 그대로, 회차는 +1, 투표일은 임기만큼 뒤로.
 * 국회의원 선거 1~22대처럼 같은 줄기를 연달아 적을 때 매번 같은 칸을 다시 고르지 않게.
 */
export interface ElectionCarryOver {
  electionType: string
  historicalCountryId: string
  chamberId: string
  pollDate: string
  convocationOrdinal: string
  name: string
  shortName: string
}

type ElectionFormStage = 'type' | 'basic' | 'detail'

export function ElectionFormModal({
  electionScope,
  mode,
  initial,
  initialTab,
  existingElections = [],
  historicalCountryOptions,
  politicalSystems: externalPoliticalSystems,
  carryOver,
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
  /** '등록 후 계속'으로 다시 열릴 때 앞 선거에서 넘어온 값 — 있으면 유형 카드를 건너뛴다 */
  carryOver?: ElectionCarryOver
  saving: boolean
  onClose: () => void
  onSubmit: (p: {
    mode: 'create' | 'edit'
    id?: string
    body:
      | Parameters<typeof createElection>[0]
      | Parameters<typeof updateElection>[1]
    /** 저장 뒤 창을 닫지 않고 이 값으로 다음 선거를 이어 적는다 */
    continueWith?: ElectionCarryOver
  }) => void
}) {
  const todayYmd = new Date().toISOString().slice(0, 10)
  const [name, setName] = useState(initial?.name ?? carryOver?.name ?? '')
  const [shortName, setShortName] = useState(initial?.shortName ?? carryOver?.shortName ?? '')
  const [electionType, setElectionType] = useState(
    initial?.electionType ?? carryOver?.electionType ?? 'PARLIAMENTARY_CONSTITUENCY',
  )
  const electionTypeManuallyTouchedRef = useRef(mode === 'edit' || Boolean(carryOver))
  const [pollDate, setPollDate] = useState(
    initial?.pollDate
      ? toLocalDateYmd(initial.pollDate) || todayYmd
      : carryOver?.pollDate || todayYmd,
  )
  const [status, setStatus] = useState(
    initial?.status ??
      (carryOver?.pollDate && carryOver.pollDate < todayYmd ? 'FINALIZED' : 'SCHEDULED'),
  )
  const [statusManuallyChanged, setStatusManuallyChanged] = useState(false)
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
  const [chamberId, setChamberId] = useState(initial?.chamberId ?? carryOver?.chamberId ?? '')
  const [chamberManuallyTouched, setChamberManuallyTouched] = useState(
    Boolean(initial?.chamberId ?? carryOver?.chamberId),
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
      : (carryOver?.convocationOrdinal ?? ''),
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
    () => initial?.historicalCountryId ?? carryOver?.historicalCountryId ?? '',
  )
  const [linkedEventId, setLinkedEventId] = useState(
    () => initial?.eventId ?? '',
  )
  /*
   * 단계 — 등록은 유형 카드('type')부터, 수정은 바로 폼. 머리의 '유형 · 변경' 알약으로 언제든 카드로 돌아간다
   * (작성 중인 칸은 그대로 둔다 — 사건 모달의 분야 카드와 같은 동작).
   */
  const [stage, setStage] = useState<ElectionFormStage>(() =>
    mode === 'create' && !carryOver ? 'type' : initialTab === 'legislature' ? 'detail' : 'basic',
  )
  const [typeChosenOnCard, setTypeChosenOnCard] = useState(mode === 'edit' || Boolean(carryOver))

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

  /* ─── 사건 등록 모달 문법: 유형 카드 → 2 기본·투표 → 3 의회·서술, 단계마다 2단 분할 ─── */
  const { layoutMode, toggleLayoutMode } = useSplitLayoutMode(
    'papyrus:election-register-layout',
  )
  const formScrollRef = useRef<HTMLDivElement | null>(null)
  const nameInputRef = useRef<HTMLInputElement | null>(null)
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

  /** 단계를 옮기면 맨 위부터 — 2단이면 두 칸 다 */
  const goToStage = useCallback((nextStage: ElectionFormStage) => {
    setStage(nextStage)
    window.requestAnimationFrame(() => {
      formScrollRef.current?.scrollTo?.({ top: 0 })
      document.getElementById(ELECTION_SPLIT_LEFT_ID)?.scrollTo?.({ top: 0 })
      document.getElementById(ELECTION_SPLIT_RIGHT_ID)?.scrollTo?.({ top: 0 })
    })
  }, [])

  /* 카드에서 폼으로 넘어오면 첫 동작은 이름 쓰기 — 이름 칸으로 */
  useEffect(() => {
    if (stage !== 'basic' || mode !== 'create') return
    const frame = window.requestAnimationFrame(() => {
      if (!nameInputRef.current?.value) nameInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [stage, mode])

  /* 집계 칸을 고치려고 연 수정 모달 — 투표·결과 묶음으로 내려 둔다 */
  useEffect(() => {
    if (initialTab !== 'stats') return
    const frame = window.requestAnimationFrame(() => {
      document
        .getElementById(ELECTION_FORM_SECTION_ID.stats)
        ?.scrollIntoView?.({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [initialTab])

  const pickElectionTypeFromCard = (nextType: string) => {
    playClickSound()
    electionTypeManuallyTouchedRef.current = true
    setElectionType(nextType)
    setTypeChosenOnCard(true)
    goToStage('basic')
  }
  const activeTypeTone = ELECTION_TYPE_TONE[electionType] ?? null
  const ActiveTypeIcon = activeTypeTone?.Icon ?? null

  const handlePollDateChange = (ymd: string) => {
    setPollDate(ymd)
    // 지난 날짜는 '마감', 오늘 이후는 '예정' — 상태를 직접 고르기 전까지만
    if (mode === 'create' && !statusManuallyChanged && ymd) {
      if (ymd < todayYmd && status === 'SCHEDULED') setStatus('FINALIZED')
      else if (ymd >= todayYmd && status === 'FINALIZED') setStatus('SCHEDULED')
    }
  }

  /* ─── 작성 중 자동 저장(등록만) — 닫아도 다음에 이어 쓴다 ─── */
  const draftValues: ElectionDraftValues = {
    name,
    shortName,
    electionType,
    status,
    statusManuallyChanged,
    pollDate,
    pollEndYmd,
    description,
    legTermStart,
    legTermEnd,
    voterTurnout,
    totalSeatsStr,
    totalSeatsManuallyTouched,
    chamberId,
    chamberManuallyTouched,
    convOrdinalStr,
    resultingClosureKind,
    resultingClosureYmd,
    resultingDissolutionNotes,
    scopeHistoricalCountryId,
    linkedEventId,
  }
  const formSnapshot = JSON.stringify(draftValues)
  const [initialSnapshot] = useState(formSnapshot)
  /*
   * 등록은 '사람이 쓴 것'만 작성 중으로 본다 — 열자마자 당시 정체로 원·총 의석·유형이 자동으로 채워져
   * 아무것도 안 쓰고 닫아도 '사라집니다' 확인과 자동 저장이 떴다. 수정은 불러온 값과 비교한다.
   */
  const hasUserContent = Boolean(
    name.trim() ||
      shortName.trim() ||
      convOrdinalStr ||
      pollEndYmd ||
      description.trim() ||
      legTermStart ||
      legTermEnd ||
      voterTurnout ||
      resultingClosureKind ||
      resultingClosureYmd ||
      resultingDissolutionNotes.trim() ||
      linkedEventId ||
      scopeHistoricalCountryId ||
      statusManuallyChanged ||
      chamberManuallyTouched ||
      totalSeatsManuallyTouched ||
      pollDate !== todayYmd,
  )
  const isDirty = mode === 'create' ? hasUserContent : formSnapshot !== initialSnapshot

  const draftStorageKey = `${ELECTION_DRAFT_PREFIX}${
    electionScope.historicalCountryId
      ? `h:${electionScope.historicalCountryId}`
      : `c:${electionScope.countryId ?? ''}`
  }`
  const draftEnabled = mode === 'create'
  const [pendingDraft, setPendingDraft] = useState<ElectionDraft | null>(() =>
    draftEnabled && !carryOver ? readElectionDraft(draftStorageKey) : null,
  )
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const submittedRef = useRef(false)

  const writeDraftNow = useCallback(() => {
    if (!draftEnabled) return
    try {
      const savedAt = Date.now()
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({ ...draftValues, savedAt } satisfies ElectionDraft),
      )
      setDraftSavedAt(savedAt)
    } catch {
      // 저장소가 막혔으면(사생활 보호 창 등) 자동 저장만 쉰다
    }
    // draftValues는 매 렌더 새 객체라 deps엔 그 직렬화(formSnapshot)를 둔다
  }, [draftEnabled, draftStorageKey, formSnapshot])

  /* 이어 쓸지 묻는 동안엔 덮어쓰지 않는다 — 고르기 전에 지난 초안이 사라지면 안 된다 */
  useEffect(() => {
    if (!draftEnabled || !isDirty || pendingDraft || saving) return
    const timer = window.setTimeout(writeDraftNow, 600)
    return () => window.clearTimeout(timer)
  }, [draftEnabled, isDirty, pendingDraft, saving, writeDraftNow])

  /* 저장이 끝나 창이 닫히면(또는 '등록 후 계속'으로 새로 열리면) 초안은 끝난 일 */
  useEffect(
    () => () => {
      if (!submittedRef.current) return
      try {
        localStorage.removeItem(draftStorageKey)
      } catch {
        // 무시
      }
    },
    [draftStorageKey],
  )

  const restoreDraft = () => {
    if (!pendingDraft) return
    playClickSound()
    setName(pendingDraft.name)
    setShortName(pendingDraft.shortName)
    electionTypeManuallyTouchedRef.current = true
    setElectionType(pendingDraft.electionType)
    setStatus(pendingDraft.status)
    setStatusManuallyChanged(pendingDraft.statusManuallyChanged)
    setPollDate(pendingDraft.pollDate || todayYmd)
    setPollEndYmd(pendingDraft.pollEndYmd)
    setDescription(pendingDraft.description)
    setLegTermStart(pendingDraft.legTermStart)
    setLegTermEnd(pendingDraft.legTermEnd)
    setVoterTurnout(pendingDraft.voterTurnout)
    setTotalSeatsStr(pendingDraft.totalSeatsStr)
    setTotalSeatsManuallyTouched(pendingDraft.totalSeatsManuallyTouched)
    setChamberId(pendingDraft.chamberId)
    setChamberManuallyTouched(pendingDraft.chamberManuallyTouched)
    setConvOrdinalStr(pendingDraft.convOrdinalStr)
    setResultingClosureKind(pendingDraft.resultingClosureKind)
    setResultingClosureYmd(pendingDraft.resultingClosureYmd)
    setResultingDissolutionNotes(pendingDraft.resultingDissolutionNotes)
    setScopeHistoricalCountryId(pendingDraft.scopeHistoricalCountryId)
    setLinkedEventId(pendingDraft.linkedEventId)
    setTypeChosenOnCard(true)
    setPendingDraft(null)
    goToStage('basic')
  }

  const discardDraft = () => {
    playClickSound()
    try {
      localStorage.removeItem(draftStorageKey)
    } catch {
      // 무시
    }
    setPendingDraft(null)
  }

  const requestClose = useCallback(async () => {
    if (saving) return
    if (
      isDirty &&
      !(await confirm({
        title: '확인',
        message:
          mode === 'create'
            ? '작성 중인 내용은 임시 저장되어 다음에 이어 쓸 수 있습니다. 창을 닫으시겠습니까?'
            : '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?',
      }))
    ) {
      return
    }
    if (isDirty && !pendingDraft) writeDraftNow()
    onClose()
  }, [isDirty, mode, onClose, pendingDraft, saving, writeDraftNow])

  /** 초기화 — 칸을 처음 상태로, 초안도 지우고 유형 카드부터 */
  const resetForm = async () => {
    if (
      !(await confirm({
        title: '초기화',
        message: '입력한 내용을 모두 비우고 처음 상태로 되돌립니다. 계속할까요?',
        confirmLabel: '초기화',
      }))
    ) {
      return
    }
    setName('')
    setShortName('')
    electionTypeManuallyTouchedRef.current = false
    setElectionType('PARLIAMENTARY_CONSTITUENCY')
    setStatus('SCHEDULED')
    setStatusManuallyChanged(false)
    setPollDate(todayYmd)
    setPollEndYmd('')
    setDescription('')
    setLegTermStart('')
    setLegTermEnd('')
    setVoterTurnout('')
    setTotalSeatsStr('')
    setTotalSeatsManuallyTouched(false)
    setChamberId('')
    setChamberManuallyTouched(false)
    setConvOrdinalStr('')
    setResultingClosureKind('')
    setResultingClosureYmd('')
    setResultingDissolutionNotes('')
    setScopeHistoricalCountryId('')
    setLinkedEventId('')
    setTypeChosenOnCard(false)
    setDraftSavedAt(null)
    try {
      localStorage.removeItem(draftStorageKey)
    } catch {
      // 무시
    }
    goToStage('type')
  }

  const missingRequired = [
    !name.trim() ? '명칭' : null,
    !pollDate ? '투표일' : null,
  ].filter((label): label is string => label !== null)
  const requiredDoneCount = REQUIRED_FIELD_COUNT - missingRequired.length
  const orderProblem =
    firstDateError ??
    (pollDateOrderInvalid
      ? '투표 종료일이 투표일보다 앞설 수 없습니다.'
      : termDateOrderInvalid
        ? '의회 임기 종료일이 시작일보다 앞설 수 없습니다.'
        : null)
  const canSubmit = !saving && missingRequired.length === 0 && !orderProblem

  const focusFirstMissing = () => {
    if (stage !== 'basic') goToStage('basic')
    window.requestAnimationFrame(() => {
      if (!name.trim()) {
        nameInputRef.current?.focus()
        return
      }
      const pollField = document.getElementById(POLL_DATE_ANCHOR_ID)
      pollField?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      pollField?.querySelector<HTMLInputElement>('input')?.focus()
    })
  }

  /** 당시 헌정 체제의 법정 임기 — 대선은 국가원수, 상원 선거는 상원, 그 밖은 하원 */
  const constitutionalTermYears =
    electionType === 'PRESIDENTIAL_OR_HEAD'
      ? (activePoliticalSystem?.headOfStateTermYears ?? null)
      : chamberId && chamberId === activePoliticalSystem?.upperChamberId
        ? (activePoliticalSystem?.upperHouseTermYears ?? null)
        : (activePoliticalSystem?.lowerHouseTermYears ?? null)

  /** '등록 후 계속' — 같은 줄기의 다음 선거(회차 +1, 투표일은 임기만큼 뒤, 이름의 '제N대'도 +1) */
  const buildCarryOver = (ordinalNow: number | null): ElectionCarryOver => {
    const nextOrdinal = ordinalNow != null ? ordinalNow + 1 : null
    const startMs = legTermStart ? Date.parse(legTermStart) : Number.NaN
    const endMs = legTermEnd ? Date.parse(legTermEnd) : Number.NaN
    const measuredTermYears =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
        ? Math.round((endMs - startMs) / (365.25 * 24 * 60 * 60 * 1000))
        : null
    const termYears = measuredTermYears || constitutionalTermYears
    const bumpOrdinal = (text: string) =>
      ordinalNow != null && nextOrdinal != null
        ? text.replace(new RegExp(`제\\s*${ordinalNow}\\s*대`), `제${nextOrdinal}대`)
        : text
    const nextName = bumpOrdinal(name.trim())
    const nextShortName = bumpOrdinal(shortName.trim())
    return {
      electionType,
      historicalCountryId: scopeHistoricalCountryId,
      chamberId,
      pollDate: termYears && termYears > 0 ? addYearsToYmd(pollDate, termYears) || pollDate : pollDate,
      convocationOrdinal: nextOrdinal != null ? String(nextOrdinal) : '',
      /* 회차를 못 올린 이름은 그대로 두면 같은 이름이 두 번 저장된다 — 비워서 새로 쓰게 */
      name: nextName !== name.trim() ? nextName : '',
      shortName: nextShortName !== shortName.trim() ? nextShortName : '',
    }
  }

  const handleSubmit = (continueAfterSave = false) => {
    if (!canSubmit) return
    if (pollDateOrderInvalid) {
      notify.error('투표 종료일이 투표일보다 앞설 수 없습니다.')
      return
    }
    if (termDateOrderInvalid) {
      notify.error('의회 임기 종료일이 임기 시작일보다 앞설 수 없습니다.')
      return
    }
    const turnoutParsed = parseOptionalPercent0to100(voterTurnout)
    if (turnoutParsed === 'invalid') {
      notify.error(
        '투표율(참여)은 0~100 사이 숫자(소수 첫째 자리까지)이거나 비워 두세요.',
      )
      return
    }
    const totalSeatsParsed = parseOptionalNonNegativeInt(totalSeatsStr)
    if (totalSeatsParsed === 'invalid') {
      notify.error('총 의석은 0 이상의 정수이거나 비워 두세요.')
      return
    }
    const convOrdinalParsed = parseOptionalNonNegativeInt(convOrdinalStr)
    if (convOrdinalParsed === 'invalid') {
      notify.error('회차(숫자)는 0 이상의 정수이거나 비워 두세요.')
      return
    }
    const toNoonIso = (ymd: string) => (ymd ? `${ymd}T12:00:00.000Z` : null)
    const resultingKindVal =
      resultingClosureKind.trim() === ''
        ? null
        : // 칩 옵션이 LEGISLATURE_CLOSURE_KIND_OPTIONS로 한정되므로 안전
          (resultingClosureKind as LegislatureTermClosureKind)
    const body = {
      name: name.trim(),
      shortName: shortName.trim() || null,
      electionType,
      status,
      pollDate: `${pollDate}T12:00:00.000Z`,
      ...resolveElectionScopeForSubmit(electionScope, scopeHistoricalCountryId),
      legislatureTermStart: toNoonIso(legTermStart),
      legislatureTermEnd: toNoonIso(legTermEnd),
      voterTurnoutPercent: turnoutParsed === null ? null : String(turnoutParsed),
      totalSeats: totalSeatsParsed,
      chamberId: chamberId || null,
      description: editableTextToSavedHtml(description, initial?.description),
      eventId: linkedEventId.trim() || null,
      pollEndDate: toNoonIso(pollEndYmd),
      convocationOrdinal: convOrdinalParsed,
      resultingLegislatureClosureKind: resultingKindVal,
      resultingLegislatureClosureDate: toNoonIso(resultingClosureYmd),
      resultingLegislatureDissolutionNotes: editableTextToSavedHtml(
        resultingDissolutionNotes,
        initial?.resultingLegislatureDissolutionNotes,
      ),
    }
    submittedRef.current = true
    if (mode === 'create') {
      onSubmit({
        mode: 'create',
        body,
        ...(continueAfterSave ? { continueWith: buildCarryOver(convOrdinalParsed) } : {}),
      })
    } else {
      onSubmit({ mode: 'edit', id: initial!.id, body })
    }
  }

  useModalSubmitShortcut({
    enabled: canSubmit && stage !== 'type',
    scrollContainerRef: formScrollRef,
    onSubmit: ({ continueAfterSave }) =>
      handleSubmit(continueAfterSave && mode === 'create'),
  })

  const statusChipOptions = withTones(
    ELECTION_STATUS_OPTIONS,
    ELECTION_STATUS_TONE,
  )
  const closureChipOptions = withTones(
    LEGISLATURE_CLOSURE_KIND_OPTIONS,
    LEGISLATURE_CLOSURE_TONE,
  )

  /* 대선·국민투표는 원이 없다 — 원·의회 종료 칸은 값이 있을 때만(옛 기록) 보인다 */
  const showChamberFields = !isNonChamberElectionType || Boolean(chamberId)
  const showClosureFields =
    !isNonChamberElectionType ||
    Boolean(resultingClosureKind || resultingClosureYmd || resultingDissolutionNotes.trim())
  const isReferendum = electionType === 'REFERENDUM_OR_PLEBISCITE'
  const showTermFields = !isReferendum || Boolean(legTermStart || legTermEnd)
  const termLabel = electionType === 'PRESIDENTIAL_OR_HEAD' ? '임기' : '의회 임기'
  const detailLeftTitle = isNonChamberElectionType
    ? electionType === 'PRESIDENTIAL_OR_HEAD'
      ? '당선자 임기'
      : null
    : '의회'

  const pickedChamber = chambers.find((chamber) => chamber.id === chamberId) ?? null

  /* 원 · 역사 국가 — 기본 브라우저 드롭다운 대신 칩(고르지 않은 칩은 회색, 고른 칩만 강조색) */
  const chamberChipOptions: ToneChipOption[] = chambers.map((chamber) => {
    const isActiveInRegime =
      chamber.id === activePoliticalSystem?.lowerChamberId ||
      chamber.id === activePoliticalSystem?.upperChamberId
    return {
      value: chamber.id,
      label: `${chamberLabel(chamber)} · ${labelChamberRole(chamber.role)}`,
      Icon: isActiveInRegime ? FiStar : FiHome,
      ...PICK_TONE,
      title: isActiveInRegime ? '투표일 당시 헌정 체제의 의회' : undefined,
    }
  })
  const historicalCountryChipOptions: ToneChipOption[] = [
    { value: '', label: '이 현대 국가만', Icon: FiMinus, ...PICK_TONE },
    ...[...historicalCountryOptions]
      .sort((left, right) => left.name.localeCompare(right.name, 'ko', { sensitivity: 'base' }))
      .map((historical) => ({
        value: historical.id,
        label: historical.name,
        Icon: FiFlag,
        ...PICK_TONE,
      })),
  ]
  const pickedHistoricalCountryName =
    historicalCountryOptions.find((historical) => historical.id === scopeHistoricalCountryId)
      ?.name ?? null

  /* ─── 머리 = 사건 모달의 오픈 스테이지(명칭 크게 · 짧은 이름 · 채울수록 붙는 요약 알약) ─── */
  const heroPollLabel = pollDate
    ? `${pollDate.replace(/-/g, '.')}${pollEndYmd && pollEndYmd !== pollDate ? ` – ${pollEndYmd.replace(/-/g, '.')}` : ''}`
    : null
  const heroPills = (
    <>
      {heroPollLabel ? (
        <HeroPill key={`poll-${heroPollLabel}`}>
          <FiCalendar size={12} aria-hidden />
          {heroPollLabel}
        </HeroPill>
      ) : null}
      <HeroPill key={`status-${status}`}>
        <FiClock size={12} aria-hidden />
        {ELECTION_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status}
      </HeroPill>
      {pickedChamber ? (
        <HeroPill key={`chamber-${pickedChamber.id}-${totalSeatsStr}`}>
          <FiHome size={12} aria-hidden />
          {chamberLabel(pickedChamber)}
          {totalSeatsStr ? ` · ${totalSeatsStr}석` : ''}
        </HeroPill>
      ) : null}
      {pickedHistoricalCountryName ? (
        <HeroPill key={`hc-${scopeHistoricalCountryId}`}>
          <FiFlag size={12} aria-hidden />
          {pickedHistoricalCountryName}
        </HeroPill>
      ) : null}
      {linkedEventId ? (
        <HeroPill key={`event-${linkedEventId}`}>
          <FiLink size={12} aria-hidden />
          사건 연결됨
        </HeroPill>
      ) : null}
    </>
  )
  const heroProgress = (
    <HeroProgress
      $done={requiredDoneCount === REQUIRED_FIELD_COUNT}
      role="status"
      aria-label={`필수 항목 ${requiredDoneCount}/${REQUIRED_FIELD_COUNT}`}
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
        <circle cx="10" cy="10" r="8" className="track" />
        <circle
          cx="10"
          cy="10"
          r="8"
          className="bar"
          strokeDasharray={`${(requiredDoneCount / REQUIRED_FIELD_COUNT) * 50.27} 50.27`}
        />
      </svg>
      {requiredDoneCount === REQUIRED_FIELD_COUNT
        ? '필수 입력 완료'
        : `필수 ${requiredDoneCount}/${REQUIRED_FIELD_COUNT}`}
    </HeroProgress>
  )

  const typeHint =
    isParliamentaryElectionType && activePoliticalSystem?.legislatureType === 'NONE' ? (
      <EventFormS.Hint>
        참고: 당시 헌정 체제({activePoliticalSystem.name || '의회 없음'})는 입법부 없음(NONE)으로
        등록되어 있습니다. 제헌의회·자문기구 선거인지 확인하세요.
      </EventFormS.Hint>
    ) : electionType === 'PRESIDENTIAL_OR_HEAD' &&
      activePoliticalSystem?.headSelectionMethod === 'INDIRECT' ? (
      <EventFormS.Hint>
        참고: 당시 헌정 체제({activePoliticalSystem.name || '간선제'})는 국가원수{' '}
        <strong>{HEAD_SELECTION_METHOD_LABEL[activePoliticalSystem.headSelectionMethod]}</strong>
        으로 등록되어 있습니다. 간선 대선(의회·선거인단 표결) 기록임을 서술·후보 결과에 함께
        남기면 명확합니다.
      </EventFormS.Hint>
    ) : electionType === 'PRESIDENTIAL_OR_HEAD' &&
      activePoliticalSystem &&
      (activePoliticalSystem.governmentForm === 'PARLIAMENTARY' ||
        activePoliticalSystem.governmentForm === 'CONSTITUTIONAL_MONARCHY' ||
        activePoliticalSystem.governmentForm === 'ABSOLUTE_MONARCHY') &&
      activePoliticalSystem.headOfStateHasPower === false ? (
      <EventFormS.Hint>
        참고: 당시 헌정 체제({GOVERNMENT_FORM_LABEL[activePoliticalSystem.governmentForm]})는 내각
        책임·입헌군주제 계열입니다. 총리가 선출되는 총선이라면 머리의 유형 알약에서 의회 선거를
        고르세요.
      </EventFormS.Hint>
    ) : isParliamentaryElectionType && activePoliticalSystem?.electoralSystem === 'PARALLEL' ? (
      <EventFormS.Hint>
        참고: 당시 헌정 체제는 <strong>병립형(지역구+비례대표)</strong> 선거제입니다. 지역구와
        비례대표를 각각 등록할 때 동일 회차·동일 원(院)으로 지정하면 대시보드에서 자동
        합산됩니다.
      </EventFormS.Hint>
    ) : null

  /* 2단계 왼쪽 — 어떤 선거인가(명칭 → 회차 → 소속 → 연결 사건) */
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

      <EventHero
        src=""
        uploading={false}
        onPick={() => undefined}
        onFile={() => undefined}
        onRemove={() => undefined}
        coverEnabled={false}
        toneRgb={activeTypeTone?.rgb ?? null}
        topLeft={heroProgress}
        footer={heroPills}
        footerPlaceholder="투표일 · 원 · 상태를 채우면 여기에 요약 알약이 붙어요"
      >
        <HeroTitleBlock>
          <HeroEyebrow htmlFor="election-form-name">
            명칭 <EventFormS.Required>*</EventFormS.Required>
          </HeroEyebrow>
          <HeroTitleStage>
            <HeroTitleInput
              ref={nameInputRef}
              id="election-form-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              aria-required
              placeholder={`예: 제${activeOrdinalForTemplate}대 ${labelElectionType(electionType)}`}
            />
            <HeroInkLine $active={Boolean(name.trim())} aria-hidden />
          </HeroTitleStage>
          <HeroSubLabel htmlFor="election-form-short-name">
            짧은 이름 <span>(선택 · 목록·도표에 쓰는 이름)</span>
          </HeroSubLabel>
          <HeroSubInput
            id="election-form-short-name"
            value={shortName}
            onChange={(event) => setShortName(event.target.value)}
            autoComplete="off"
            placeholder={`예: 제${activeOrdinalForTemplate}대`}
          />
        </HeroTitleBlock>
      </EventHero>
      {typeHint ? <TypeHintRow>{typeHint}</TypeHintRow> : null}

      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="election-form-ordinal">
          회차<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <OrdinalInput
            id="election-form-ordinal"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={convOrdinalStr}
            onChange={(event) =>
              setConvOrdinalStr(sanitizeNonNegativeIntInput(event.target.value))
            }
            placeholder={`예: ${nextSuggestedOrdinal}`}
          />
          <EventFormS.Hint>
            같은 나라·같은 유형 안의 순번 — 비우면 다음 회차({nextSuggestedOrdinal})로 짐작합니다.
          </EventFormS.Hint>
        </EventFormS.FormField>
      </EventFormS.FormRow>
      {showHistoricalCountryPicker ? (
        <EventFormS.FormRow>
          <EventFormS.FormLabel as="div" id="election-form-historical-country-label">
            역사 국가<FormS.OptionalTag>(선택)</FormS.OptionalTag>
          </EventFormS.FormLabel>
          <EventFormS.FormField>
            <ToneChipGroup
              ariaLabelledBy="election-form-historical-country-label"
              value={scopeHistoricalCountryId}
              onChange={(next) => setScopeHistoricalCountryId(next)}
              options={historicalCountryChipOptions}
              quiet
            />
            {suggestedHistoricalCountry ? (
              <EventFormS.Hint>
                투표일({pollDate.slice(0, 4)}년)은 역사 국가 「{suggestedHistoricalCountry.name}」
                시기입니다 —{' '}
                <InlineTextBtn
                  type="button"
                  onClick={() => setScopeHistoricalCountryId(suggestedHistoricalCountry.id)}
                >
                  이 역사 국가로 설정
                </InlineTextBtn>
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

  /* 2단계 오른쪽 — 언제·어떻게 끝났나(투표 기간 → 상태 → 집계) */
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
            <EventFormS.Hint>여러 날에 걸친 투표·개표면 종료일을 함께 적습니다.</EventFormS.Hint>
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
            quiet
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
                onChange={(event) => setVoterTurnout(sanitizePercentInput(event.target.value))}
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
                  const sanitized = sanitizeNonNegativeIntInput(event.target.value)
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

  /* 3단계 왼쪽 — 이 선거로 꾸려진 의회(원 → 임기 → 실제 종료) */
  const legislatureSectionNode = detailLeftTitle || showChamberFields || showTermFields ? (
    <FormS.FormGroupSection
      id={ELECTION_FORM_SECTION_ID.legislature}
      aria-labelledby={`${ELECTION_FORM_SECTION_ID.legislature}-title`}
    >
      <FormS.FormGroupTitle id={`${ELECTION_FORM_SECTION_ID.legislature}-title`}>
        {detailLeftTitle ?? '임기'}
        {legFilledCount > 0 ? (
          <FormS.FormGroupSummaryBadge>{legFilledCount}칸</FormS.FormGroupSummaryBadge>
        ) : null}
      </FormS.FormGroupTitle>
      {showChamberFields ? (
        <EventFormS.FormRow>
          <EventFormS.FormLabel as="div" id="election-chamber-label">
            원(院)<FormS.OptionalTag>(선택)</FormS.OptionalTag>
          </EventFormS.FormLabel>
          <EventFormS.FormField>
            {chamberChipOptions.length > 0 ? (
              <ToneChipGroup
                ariaLabelledBy="election-chamber-label"
                value={chamberId}
                onChange={(nextId) => {
                  setChamberManuallyTouched(true)
                  setChamberId(nextId)
                  if (nextId && !totalSeatsManuallyTouched) {
                    const seats = deriveSeatsForChamberAtPoll(nextId, pollDate)
                    if (seats != null) setTotalSeatsStr(String(seats))
                  }
                }}
                options={chamberChipOptions}
                allowDeselect
                quiet
              />
            ) : null}
            {chamberChipOptions.length === 0 ? (
              <EventFormS.Hint>
                등록된 원이 없습니다 — 정체·헌정 탭의 「의회 — 원」에서 추가하면 여기서 고를 수 있습니다.
              </EventFormS.Hint>
            ) : pickedChamber?.composition &&
            (pickedChamber.composition === 'APPOINTED' ||
              pickedChamber.composition === 'HEREDITARY' ||
              pickedChamber.composition === 'CORPORATIST') ? (
              <EventFormS.Hint>
                참고: 선택한 「{chamberLabel(pickedChamber)}」은(는){' '}
                <strong>{labelChamberComposition(pickedChamber.composition)}</strong> 구성입니다.
                직선 선거 대상 원이 맞는지 확인하세요.
              </EventFormS.Hint>
            ) : isParliamentaryElectionType &&
              activePoliticalSystem?.legislatureType === 'BICAMERAL' &&
              !chamberId ? (
              <EventFormS.Hint>
                당시 헌정 체제는 <strong>양원제</strong>입니다. 하원·상원 회차와 전회차 비교가 섞이지
                않도록 어느 원의 선거인지 고르세요.
              </EventFormS.Hint>
            ) : (
              <EventFormS.Hint>
                ★는 투표일 당시 헌정 체제의 의회입니다. 고르면 투표 연도의 정원(없으면 정체 기본 의석)을
                총 의석으로 채우고, 고른 칩을 다시 누르면 해제됩니다.
              </EventFormS.Hint>
            )}
          </EventFormS.FormField>
        </EventFormS.FormRow>
      ) : null}
      {showTermFields ? (
        <EventFormS.FormRow>
          <EventFormS.FormLabel as="div">
            {termLabel}
            <FormS.OptionalTag>(선택)</FormS.OptionalTag>
          </EventFormS.FormLabel>
          <EventFormS.FormField>
            <FormS.DateRangeGrid>
              <FormS.DateColumn>
                <FormS.SubTitleLabel>시작</FormS.SubTitleLabel>
                <YmdDateField
                  ariaLabel={`${termLabel} 시작일`}
                  pickerTitle={`${termLabel} 시작일`}
                  value={legTermStart}
                  onChange={setLegTermStart}
                  onErrorChange={setDateError('termStart')}
                />
              </FormS.DateColumn>
              <FormS.DateColumn>
                <FormS.SubTitleLabel>종료</FormS.SubTitleLabel>
                <YmdDateField
                  ariaLabel={`${termLabel} 종료일`}
                  pickerTitle={`${termLabel} 종료일`}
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
                {constitutionalTermYears ? (
                  <FormS.TitleSuggestionButton
                    type="button"
                    onClick={() => handleApplyTermDurationYears(constitutionalTermYears)}
                    title={`당시 헌정 체제의 법정 임기(${constitutionalTermYears}년)를 적용합니다`}
                  >
                    ★ 헌법 임기 +{constitutionalTermYears}년
                  </FormS.TitleSuggestionButton>
                ) : null}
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
                임기 종료일({legTermEnd})이 임기 시작일({legTermStart})보다 앞설 수 없습니다.
              </EventFormS.ErrorMessage>
            ) : null}
          </EventFormS.FormField>
        </EventFormS.FormRow>
      ) : null}
      {showClosureFields ? (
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
              quiet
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
              이 선거로 꾸려진 의회가 어떻게 끝났는지 — 고른 유형을 다시 누르면 해제됩니다.
              {activePoliticalSystem?.governmentForm === 'PARLIAMENTARY' ||
              activePoliticalSystem?.governmentForm === 'CONSTITUTIONAL_MONARCHY'
                ? ' (의원내각제·입헌군주제에서는 내각 불신임·조기 해산이 자주 쓰입니다)'
                : activePoliticalSystem?.governmentForm === 'SEMI_PRESIDENTIAL'
                  ? ' (이원집정부제에서는 대통령 해산령·조기 해산을 구분해 기록할 수 있습니다)'
                  : ''}
            </EventFormS.Hint>
          </EventFormS.FormField>
        </EventFormS.FormRow>
      ) : null}
    </FormS.FormGroupSection>
  ) : null

  /* 3단계 오른쪽 — 긴 글(종료 서술 · 설명) */
  const proseSectionNode = (
    <FormS.FormGroupSection
      id={ELECTION_FORM_SECTION_ID.prose}
      aria-labelledby={`${ELECTION_FORM_SECTION_ID.prose}-title`}
    >
      <FormS.FormGroupTitle id={`${ELECTION_FORM_SECTION_ID.prose}-title`}>서술</FormS.FormGroupTitle>
      {showClosureFields ? (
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
      ) : null}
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

  const renderColumns = (left: React.ReactNode, right: React.ReactNode) =>
    layoutMode === 'split' && left && right ? (
      <ElectionHalfSplitGrid>
        <FormS.SplitColumnLeft id={ELECTION_SPLIT_LEFT_ID}>{left}</FormS.SplitColumnLeft>
        <FormS.SplitColumnRight id={ELECTION_SPLIT_RIGHT_ID}>{right}</FormS.SplitColumnRight>
      </ElectionHalfSplitGrid>
    ) : (
      <>
        {left}
        {right}
      </>
    )

  const basicBadge = missingRequired.length === 0 ? '✓' : null
  const detailBadge = legFilledCount > 0 ? String(legFilledCount) : null
  const isCreateFinalStep = mode === 'create' && stage === 'detail'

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
                goToStage('type')
              }}
            >
              {ActiveTypeIcon ? <ActiveTypeIcon size={12} aria-hidden /> : null}
              <span>{labelElectionType(electionType)} · 변경</span>
            </HeaderKindSwitchBtn>
            <HeaderWizardSwitchGroup aria-label="단계 전환">
              <HeaderWizardStepBtn
                type="button"
                $active={stage === 'basic'}
                aria-current={stage === 'basic' ? 'step' : undefined}
                onClick={() => goToStage('basic')}
              >
                <span>2 기본 · 투표</span>
                {basicBadge ? (
                  <SectionJumpBadge $done aria-hidden>
                    {basicBadge}
                  </SectionJumpBadge>
                ) : null}
              </HeaderWizardStepBtn>
              <HeaderWizardStepBtn
                type="button"
                $active={stage === 'detail'}
                aria-current={stage === 'detail' ? 'step' : undefined}
                onClick={() => goToStage('detail')}
              >
                <span>3 의회 · 서술</span>
                {detailBadge ? <SectionJumpBadge aria-hidden>{detailBadge}</SectionJumpBadge> : null}
              </HeaderWizardStepBtn>
            </HeaderWizardSwitchGroup>
            <FormS.LayoutModeToggleBtn
              type="button"
              $active={layoutMode === 'split'}
              aria-pressed={layoutMode === 'split'}
              aria-label={
                layoutMode === 'split' ? '1단 세로 보기로 전환' : '2단 좌우 분할 보기로 전환'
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
            {mode === 'create' && isDirty && !saving ? (
              <HeaderResetBtn
                type="button"
                aria-label="작성 내용 초기화"
                title="입력한 내용을 모두 비우고 처음 상태로 되돌립니다"
                onClick={() => {
                  void resetForm()
                }}
              >
                초기화
              </HeaderResetBtn>
            ) : null}
          </HeaderActionsBar>
        )
      }
      maxWidth={
        stage === 'type'
          ? 'min(1240px, 96vw)'
          : layoutMode === 'split'
            ? 'min(1440px, 96vw)'
            : 'min(1040px, 96vw)'
      }
      minHeight={stage === 'type' ? 'auto' : '90vh'}
      height={stage !== 'type' && layoutMode === 'split' ? '90vh' : undefined}
      fullBleedOnMobile
    >
      {stage === 'type' ? (
        <TypeStageScroll>
          {pendingDraft ? (
            <DraftResumeBanner
              draft={pendingDraft}
              onRestore={restoreDraft}
              onDiscard={discardDraft}
            />
          ) : null}
          <ElectionTypeStage
            stepLabel={mode === 'create' ? '1 / 3' : '유형 변경'}
            selectedType={typeChosenOnCard ? electionType : null}
            recommendedType={recommendedElectionType}
            recommendedReason={activePoliticalSystem?.name ?? null}
            onSelect={pickElectionTypeFromCard}
            onSkip={() => {
              playClickSound()
              goToStage('basic')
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
          <FormS.MilitaryModalFormScroll ref={formScrollRef} $layoutMode={layoutMode}>
            {saving ? (
              <FormS.BusyBar role="status" aria-live="polite">
                {mode === 'create' ? '선거를 등록하는 중...' : '수정 사항을 저장하는 중...'}
              </FormS.BusyBar>
            ) : null}
            <EventFormS.FormSection>
              {stage === 'basic'
                ? renderColumns(basicSectionNode, statsSectionNode)
                : renderColumns(legislatureSectionNode, proseSectionNode)}
            </EventFormS.FormSection>
          </FormS.MilitaryModalFormScroll>

          <PersonRegisterModalStickyFooter>
            <FooterHint $warning={missingRequired.length > 0 || Boolean(orderProblem)}>
              {mode === 'create' && draftSavedAt ? (
                <DraftSavedBadge
                  role="status"
                  aria-label="임시 자동 저장됨"
                  title="작성 중인 내용은 이 브라우저에 자동으로 임시 저장됩니다"
                >
                  자동 저장됨
                </DraftSavedBadge>
              ) : null}
              {missingRequired.length > 0 ? (
                <FooterJumpButton
                  type="button"
                  onClick={focusFirstMissing}
                  title="클릭하면 해당 필수 입력 칸으로 이동합니다"
                >
                  <FooterStepDots aria-hidden>
                    {Array.from({ length: REQUIRED_FIELD_COUNT }, (_, dotIndex) => (
                      <FooterStepDot key={dotIndex} $filled={dotIndex < requiredDoneCount} />
                    ))}
                  </FooterStepDots>
                  <span>필수 입력: {missingRequired[0]}</span>
                  {missingRequired.length > 1 ? (
                    <FooterMissingCount>외 {missingRequired.length - 1}건</FooterMissingCount>
                  ) : null}
                  <FooterJumpArrow aria-hidden="true">→</FooterJumpArrow>
                </FooterJumpButton>
              ) : orderProblem ? (
                <FooterProblemText role="alert">{orderProblem}</FooterProblemText>
              ) : mode === 'create' && stage === 'basic' ? (
                <FooterReadyGroup>
                  <FooterReadyBadge>✓ 기본 정보 입력 완료</FooterReadyBadge>
                  <span>‘다음 단계’에서 의회·서술을 적거나 바로 등록하세요</span>
                  <FooterShortcutItem>
                    <FooterKbd>⌘↵</FooterKbd>
                    <span>등록</span>
                  </FooterShortcutItem>
                </FooterReadyGroup>
              ) : (
                <FooterReadyGroup>
                  <FooterReadyBadge>
                    ✓ {mode === 'create' ? '등록 준비 완료' : '수정 준비 완료'}
                  </FooterReadyBadge>
                  <FooterShortcutItem>
                    <FooterKbd>⌘↵</FooterKbd>
                    <span>저장</span>
                  </FooterShortcutItem>
                  {mode === 'create' ? (
                    <FooterShortcutItem>
                      <FooterKbd>⇧⌘↵</FooterKbd>
                      <span>등록 후 계속</span>
                    </FooterShortcutItem>
                  ) : null}
                </FooterReadyGroup>
              )}
            </FooterHint>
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
              {stage === 'basic' && mode === 'create' ? (
                <>
                  <WizardFooterStepBtn type="button" onClick={() => goToStage('type')} disabled={saving}>
                    <FiArrowLeft size={14} aria-hidden />
                    <span>이전 단계</span>
                  </WizardFooterStepBtn>
                  <WizardPrimaryNextBtn
                    type="button"
                    disabled={saving}
                    onClick={() => goToStage('detail')}
                    title="원·임기·의회 종료와 설명을 적고 등록하는 3단계로 이동합니다"
                  >
                    <span>다음 단계</span>
                    <FiArrowRight size={15} aria-hidden />
                  </WizardPrimaryNextBtn>
                </>
              ) : null}
              {stage === 'detail' ? (
                <WizardFooterStepBtn type="button" onClick={() => goToStage('basic')} disabled={saving}>
                  <FiArrowLeft size={14} aria-hidden />
                  <span>이전 단계</span>
                </WizardFooterStepBtn>
              ) : null}
              {stage === 'basic' && mode === 'edit' ? (
                <WizardFooterStepBtn type="button" onClick={() => goToStage('detail')} disabled={saving}>
                  <span>의회 · 서술</span>
                  <FiArrowRight size={14} aria-hidden />
                </WizardFooterStepBtn>
              ) : null}
              {isCreateFinalStep ? (
                <PersonRegisterModalCancelBtn
                  type="button"
                  disabled={!canSubmit}
                  title="저장 후 창을 닫지 않고 같은 유형·원으로 다음 회차를 이어 등록합니다 (단축키: ⌘/Ctrl + Shift + Enter)"
                  onClick={() => handleSubmit(true)}
                >
                  등록 후 계속
                </PersonRegisterModalCancelBtn>
              ) : null}
              {stage === 'detail' || mode === 'edit' ? (
                <ProgressPrimaryBtn
                  type="button"
                  disabled={!canSubmit}
                  $progress={requiredDoneCount / REQUIRED_FIELD_COUNT}
                  title={
                    missingRequired.length > 0
                      ? `필수 입력: ${missingRequired.join(', ')}`
                      : (orderProblem ?? '단축키: ⌘/Ctrl + Enter')
                  }
                  onClick={() => handleSubmit(false)}
                >
                  {saving
                    ? mode === 'create'
                      ? '등록 중...'
                      : '수정 중...'
                    : mode === 'create'
                      ? '선거 등록'
                      : '수정 완료'}
                  {mode === 'create' && missingRequired.length > 0 ? (
                    <ProgressCount aria-hidden>
                      {requiredDoneCount}/{REQUIRED_FIELD_COUNT}
                    </ProgressCount>
                  ) : null}
                </ProgressPrimaryBtn>
              ) : null}
            </FooterActions>
          </PersonRegisterModalStickyFooter>
        </>
      )}
    </RegisterModal>
  )
}

/* ─── 자동 저장 초안 ─── */

const ELECTION_DRAFT_PREFIX = 'papyrus.draft.election:'
const REQUIRED_FIELD_COUNT = 2

interface ElectionDraftValues {
  name: string
  shortName: string
  electionType: string
  status: string
  statusManuallyChanged: boolean
  pollDate: string
  pollEndYmd: string
  description: string
  legTermStart: string
  legTermEnd: string
  voterTurnout: string
  totalSeatsStr: string
  totalSeatsManuallyTouched: boolean
  chamberId: string
  chamberManuallyTouched: boolean
  convOrdinalStr: string
  resultingClosureKind: string
  resultingClosureYmd: string
  resultingDissolutionNotes: string
  scopeHistoricalCountryId: string
  linkedEventId: string
}

interface ElectionDraft extends ElectionDraftValues {
  savedAt: number
}

function readElectionDraft(storageKey: string): ElectionDraft | null {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ElectionDraft>
    if (typeof parsed.savedAt !== 'number' || typeof parsed.name !== 'string') return null
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    return {
      name: parsed.name,
      shortName: text(parsed.shortName),
      electionType: text(parsed.electionType) || 'PARLIAMENTARY_CONSTITUENCY',
      status: text(parsed.status) || 'SCHEDULED',
      statusManuallyChanged: Boolean(parsed.statusManuallyChanged),
      pollDate: text(parsed.pollDate),
      pollEndYmd: text(parsed.pollEndYmd),
      description: text(parsed.description),
      legTermStart: text(parsed.legTermStart),
      legTermEnd: text(parsed.legTermEnd),
      voterTurnout: text(parsed.voterTurnout),
      totalSeatsStr: text(parsed.totalSeatsStr),
      totalSeatsManuallyTouched: Boolean(parsed.totalSeatsManuallyTouched),
      chamberId: text(parsed.chamberId),
      chamberManuallyTouched: Boolean(parsed.chamberManuallyTouched),
      convOrdinalStr: text(parsed.convOrdinalStr),
      resultingClosureKind: text(parsed.resultingClosureKind),
      resultingClosureYmd: text(parsed.resultingClosureYmd),
      resultingDissolutionNotes: text(parsed.resultingDissolutionNotes),
      scopeHistoricalCountryId: text(parsed.scopeHistoricalCountryId),
      linkedEventId: text(parsed.linkedEventId),
      savedAt: parsed.savedAt,
    }
  } catch {
    return null
  }
}

function formatDraftAge(savedAt: number): string {
  const minutes = Math.round((Date.now() - savedAt) / 60000)
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}시간 전`
  return `${Math.round(hours / 24)}일 전`
}

/** 지난번 쓰다 닫은 선거 — 이어 쓸지 지울지 고른다(사건 등록 모달의 초안 띠와 같은 꼴) */
function DraftResumeBanner({
  draft,
  onRestore,
  onDiscard,
}: {
  draft: ElectionDraft
  onRestore: () => void
  onDiscard: () => void
}) {
  const headline = draft.name.trim() || `${labelElectionType(draft.electionType)} 초안`
  const meta = [
    draft.name.trim() ? labelElectionType(draft.electionType) : null,
    draft.pollDate ? draft.pollDate.replace(/-/g, '.') : null,
    formatDraftAge(draft.savedAt),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <DraftBanner role="status" aria-label="임시 저장된 선거 초안 안내">
      <DraftBannerLeft>
        <FiRotateCcw size={14} aria-hidden />
        <span className="label">임시 저장됨</span>
        <span className="headline">{headline}</span>
        <span className="meta">{meta}</span>
      </DraftBannerLeft>
      <DraftBannerActions>
        <DraftDiscardBtn type="button" aria-label="임시 저장본 버리기" onClick={onDiscard}>
          삭제
        </DraftDiscardBtn>
        <DraftRestoreBtn type="button" aria-label="임시 저장본 이어쓰기" onClick={onRestore}>
          <span>이어쓰기</span>
          <FiArrowRight size={13} aria-hidden />
        </DraftRestoreBtn>
      </DraftBannerActions>
    </DraftBanner>
  )
}

/* ─── 조판 ─── */

const TypeStageScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 32px 28px;

  @media (max-width: 640px) {
    padding: 18px 16px 22px;
  }
`

const TypeHintRow = styled.div`
  margin: -6px 0 14px;
`

const OrdinalInput = styled(EventFormS.Input)`
  max-width: 160px;
`

const InlineTextBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.primary};
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
`

const FooterProblemText = styled.span`
  color: ${({ theme }) => theme.colors.error};
`

/* 머리 명칭 — 사건 등록 모달의 오픈 스테이지 제목(26px · 테두리 없음 · 아래 잉크 선) */
const HeroTitleBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`

const HeroEyebrow = styled.label`
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const HeroTitleStage = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
`

const HeroTitleInput = styled.input`
  height: 48px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  caret-color: rgb(var(--hero-rgb, 99, 102, 241));
  font: inherit;
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.028em;
  outline: none;

  /* 포커스는 아래 잉크 선이 말한다 — 전역 입력 포커스 테두리를 끈다 */
  &:focus,
  &:focus-visible {
    border: none;
    outline: none;
    box-shadow: none;
  }

  &::placeholder {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.26)' : 'rgba(15, 23, 42, 0.25)'};
    font-weight: 700;
  }

  @media (max-width: 560px) {
    height: 44px;
    font-size: 22px;
  }
`

const HeroInkLine = styled.span<{ $active: boolean }>`
  position: relative;
  display: block;
  width: 100%;
  height: 2.5px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)'};
  overflow: hidden;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: rgb(var(--hero-rgb, 99, 102, 241));
    transform: scaleX(${({ $active }) => ($active ? 1 : 0.14)});
    opacity: ${({ $active }) => ($active ? 1 : 0.45)};
    transform-origin: left center;
    transition:
      transform 0.42s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.25s ease;
  }

  ${HeroTitleStage}:focus-within &::after {
    transform: scaleX(1);
    opacity: 1;
  }
`

const HeroSubLabel = styled.label`
  margin-top: 8px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};

  span {
    font-size: 11.5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const HeroSubInput = styled.input`
  height: 34px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  caret-color: rgb(var(--hero-rgb, 99, 102, 241));
  font: inherit;
  font-size: 15px;
  outline: none;

  &:focus,
  &:focus-visible {
    border: none;
    outline: none;
    box-shadow: none;
  }

  &::placeholder {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.3)' : 'rgba(15, 23, 42, 0.32)'};
  }
`

/** 필수 진행 고리(사건 모달과 같은 소프트 알약) — 다 채우면 초록 */
const HeroProgress = styled.span<{ $done: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 11px 0 7px;
  border-radius: 999px;
  background: ${({ $done, theme }) =>
    $done ? '#10b981' : theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.055)'};
  color: ${({ $done, theme }) => ($done ? '#ffffff' : theme.colors.text.secondary)};
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  transition:
    background 0.3s ease,
    color 0.3s ease;

  svg {
    transform: rotate(-90deg);
  }
  .track {
    fill: none;
    stroke: ${({ $done, theme }) =>
      $done
        ? 'rgba(255, 255, 255, 0.3)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.18)'
          : 'rgba(15, 23, 42, 0.14)'};
    stroke-width: 3;
  }
  .bar {
    fill: none;
    stroke: ${({ $done, theme }) => ($done ? '#ffffff' : theme.colors.primary)};
    stroke-width: 3;
    stroke-linecap: round;
    transition: stroke-dasharray 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
`

const DraftBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  max-width: 910px;
  min-height: 46px;
  margin: 0 auto 12px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.secondary};
`

const DraftBannerLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 240px;
  min-width: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};

  > svg {
    flex-shrink: 0;
  }
  .label {
    flex-shrink: 0;
    font-size: 12.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  .label::after {
    content: '·';
    margin-left: 8px;
    color: ${({ theme }) => theme.colors.border.default};
  }
  .headline {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  .meta {
    flex-shrink: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
`

const DraftBannerActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
`

const DraftDiscardBtn = styled.button`
  height: 30px;
  padding: 0 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: rgba(239, 68, 68, 0.08);
  }
`

const DraftRestoreBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 7px;
  background: ${({ theme }) => theme.colors.background.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`
