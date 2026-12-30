/**
 * 사건 등록 모달 — 목록·대시보드에서 흐름을 끊지 않고 사건을 추가하는 표면.
 *
 * 사건 등록의 **유일한 표면**이다 — 예전 등록 페이지(`/events/create`)는 없앴고 그 주소는
 * `/events?eventForm=new`로 넘긴다(event-route.ts). 모달인 이유는 "목록을 보면서 입력"이 아니다.
 * 오버레이가 화면 대부분을 가리므로 병행 참조는 못 준다. **사는 것은 복귀 충실도** — 목록의
 * 스크롤·필터·정렬·접힘·선택이 아무것도 언마운트되지 않고 그대로 남는다.
 *
 * 안에서 여는 등록 폼(AI 미등록 인물의 '자세히 등록', 조직·기업·정당 등록 등)은 겹창을 띄우지
 * 않고 이 박스 안을 바꿔 그린다(`nestChildRegisterModals`) — 사건 폼은 가려 둘 뿐이라, 안쪽 폼
 * 머리의 '← 사건 등록'으로 돌아오면 작성하던 그대로다.
 *
 * 크기: 인물 등록과 같은 WORKSPACE_REGISTER_MODAL_SIZE(2단 1480px · 1단 1200px · 높이 92vh), 분야 선택은 980px.
 * 1단 폼 설계폭은 라벨 200 + gap 24 + 필드 680 = 904px라 1200px이면 가로 손실이 없다.
 *
 * 본문은 `React.lazy` — 이 모달이 목록·대시보드에 정적으로 딸려가면 두 진입 화면의
 * 초기 번들에 폼 청크(gzip 약 19KB)가 상시 얹힌다. 이 앱의 다른 등록 모달은 정적 import가
 * 지배적이지만, 여기서는 "폼을 안 여는 다수"가 비용을 내는 구조라 분리한다.
 *
 * 편집도 `eventId`로 지원하지만 **편집 진입점은 만들지 않는다** — 사건 상세가 이미 같은
 * 필드를 인라인 PATCH하므로 세 번째 편집 표면이 된다(흡수는 별도 배치).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import {
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiRotateCcw,
} from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled, { css, keyframes } from 'styled-components'

import { eventKeys } from '@/shared/api/event-query-keys'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import {
  HeaderWizardStepBtn,
  HeaderWizardSwitchGroup,
  WizardFooterStepBtn,
  WizardPrimaryNextBtn,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import {
  PersonRegisterModalCancelBtn,
  PersonRegisterModalFormScroll,
  PersonRegisterModalHeader,
  PersonRegisterModalPrimaryBtn,
  PersonRegisterModalStickyFooter,
  WORKSPACE_REGISTER_MODAL_SIZE,
} from '@/shared/ui/register-modal-shell/register-modal-shell'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  type ModalSplitRatio,
  RegisterModalMoreMenu,
} from '@/shared/ui/register-modal-shell/register-modal-more-menu'
import { AiAssistHeaderButton } from '@/shared/ui/ai-form-assist-bar'

import { EventFormLoading } from './event-form-loading'
import { EventSavedDialog } from './event-saved-dialog'
import type {
  EventCountryParticipant,
  EventDomainKey,
  EventTypeKey,
} from '@/entities/event/model'
import {
  EVENT_DOMAINS,
  isEventDomainKey,
} from '@/entities/event/model/event-domain'
import {
  EVENT_TYPES,
  isEventTypeKey,
} from '@/entities/event/model/event-type-registry'
import type { EventRelatedDraft } from '@/features/event-facets/model/register-facets'
import { activeInk } from '@/pages/events/create/event-create.styles'
import {
  EventBasicForm,
  type EventBasicFormHandle,
  type EventBasicFormProps,
  type EventBasicFormState,
  type EventParentPreset,
} from '@/widgets/event-form/ui/event-basic-form'

export type { EventParentPreset } from '@/widgets/event-form/ui/event-basic-form'
export type { EventRelatedDraft } from '@/features/event-facets/model/register-facets'

function shouldStartWithDomainIntro(params: {
  eventId?: string
  initialDomain?: EventDomainKey | string | null
  initialEventType?: EventTypeKey | string | null
  initialParent?: EventParentPreset
  initialSeriesPrefill?: EventBasicFormProps['initialSeriesPrefill']
  initialRelatedEvents?: EventRelatedDraft[]
  initialCountries?: EventCountryParticipant[]
}): boolean {
  return Boolean(
    !params.eventId &&
      !isEventDomainKey(params.initialDomain) &&
      !isEventTypeKey(params.initialEventType) &&
      !params.initialParent &&
      !params.initialSeriesPrefill &&
      !(params.initialRelatedEvents && params.initialRelatedEvents.length > 0) &&
      !(params.initialCountries && params.initialCountries.length > 0),
  )
}

const CREATE_LEAVE_MESSAGE =
  '작성 중인 내용은 임시 저장되어 다음에 이어 쓸 수 있습니다. 창을 닫으시겠습니까?'
const EDIT_LEAVE_MESSAGE = '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?'
const RESET_CONFIRM_MESSAGE =
  '작성 중인 내용을 모두 지우고 처음 상태로 되돌리시겠습니까?'

const FORM_SECTION_LINKS = [
  { id: 'event-form-group-basic', label: '기본 정보' },
  { id: 'event-form-group-participants', label: '참여 주체' },
  { id: 'event-form-group-context', label: '맥락·부가' },
] as const

const LAYOUT_STORAGE_KEY = 'papyrus:event-register-layout'
const SPLIT_RATIO_STORAGE_KEY = 'papyrus:event-register-split-ratio'

function readInitialSplitRatio(): ModalSplitRatio {
  try {
    const stored = window.localStorage.getItem(SPLIT_RATIO_STORAGE_KEY)
    if (stored === 'left-wide' || stored === 'equal' || stored === 'right-wide') {
      return stored
    }
  } catch {
    // storage disabled
  }
  return 'equal'
}

function readInitialLayoutMode(): 'split' | 'single' {
  if (typeof window === 'undefined') return 'split'
  try {
    const saved = window.localStorage.getItem(LAYOUT_STORAGE_KEY)
    return saved === 'single' ? 'single' : 'split'
  } catch {
    return 'split'
  }
}

export interface EventRegisterModalProps {
  isOpen: boolean
  /** 닫기 — dirty면 이 컴포넌트가 먼저 확인을 받는다 */
  onClose: () => void
  /** 편집 대상. 없으면 신규 등록. */
  eventId?: string
  /**
   * 저장 성공 통지 — 호출부가 자기 목록을 추가로 손봐야 할 때만.
   * 캐시 무효화는 폼 본체가 이미 했으므로 대개 필요 없다.
   */
  onSaved?: (eventId: string) => void
  /**
   * 미저장 변경 통지 — URL 동기화 호스트가 **뒤로가기**를 가로채려면 필요하다.
   * 뒤로가기는 이 컴포넌트를 거치지 않고 언마운트시키므로 자체 확인이 닿지 않는다.
   */
  onDirtyChange?: (isDirty: boolean) => void
  /**
   * 상위 사건 프리셋 — 전달되면 '상위 사건' 필드가 이 값으로 채워진 채 열린다
   * (사용자가 해제·변경 가능). 상세의 '새 하위 사건 만들기'와 트리 뷰(W3)가
   * `{ id: string; title: string }` 시그니처 그대로 소비한다. 신규 등록 전용.
   */
  initialParent?: EventParentPreset
  /** 목록·조망 등 진입 지면의 분야 필터 프리필(신규 등록 전용) */
  initialDomain?: EventDomainKey | string | null
  /** 목록·조망 등 진입 지면의 세부 분야 필터 프리필(신규 등록 전용) */
  initialEventType?: EventTypeKey | string | null
  /** 목록·조망 등 진입 지면의 참여국 필터 프리필(신규 등록 전용) */
  initialCountries?: EventCountryParticipant[]
  /** 상세 '새 관련 사건 등록' 등 진입 지면의 연관 사건 프리필(신규 등록 전용) */
  initialRelatedEvents?: EventRelatedDraft[]
  /** 정기 시리즈 차기 회차·결번 회차 원클릭 모달 프리필(신규 등록 전용) */
  initialSeriesPrefill?: EventBasicFormProps['initialSeriesPrefill']
}

export const EventRegisterModal: React.FC<EventRegisterModalProps> = ({
  isOpen,
  onClose,
  eventId,
  onSaved,
  onDirtyChange,
  initialParent,
  initialDomain,
  initialEventType,
  initialCountries,
  initialRelatedEvents,
  initialSeriesPrefill,
}) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const formRef = useRef<EventBasicFormHandle | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  /**
   * 모달을 여는 첫 프레임(0ms)부터 내용 등록 모달이 아닌 카테고리 선택 모달 외형으로 열리도록,
   * 그리고 닫았다가 다시 열 때도 직전 세션의 formState가 1프레임 비치지 않도록 열림 사이클별로 분리한다.
   */
  const openCycleRef = useRef(0)
  const wasOpenRef = useRef(false)
  if (isOpen && !wasOpenRef.current) {
    openCycleRef.current += 1
  }
  wasOpenRef.current = isOpen

  const defaultDomainIntro = shouldStartWithDomainIntro({
    eventId,
    initialDomain,
    initialEventType,
    initialParent,
    initialSeriesPrefill,
    initialRelatedEvents,
    initialCountries,
  })

  const [reportedFormState, setReportedFormState] = useState<{
    cycle: number
    state: EventBasicFormState
  } | null>(null)

  const handleFormStateChange = useCallback((nextState: EventBasicFormState) => {
    setReportedFormState({
      cycle: openCycleRef.current,
      state: nextState,
    })
  }, [])

  const handleDomainIntroChange = useCallback(
    (
      active: boolean,
      nextDomain?: EventDomainKey | '',
      nextEventType?: EventTypeKey | null,
      nextContentStep?: 3 | 4,
    ) => {
      const currentCycle = openCycleRef.current
      setReportedFormState((prev) => {
        const baseState: EventBasicFormState =
          prev && prev.cycle === currentCycle
            ? prev.state
            : {
                isEditMode: Boolean(eventId),
                isLoading: false,
                isSubmitting: false,
                isValid: false,
                isDomainIntroActive: defaultDomainIntro,
                activeContentStep: 3,
              }
        return {
          cycle: currentCycle,
          state: {
            ...baseState,
            isDomainIntroActive: active,
            ...(nextContentStep !== undefined && {
              activeContentStep: nextContentStep,
            }),
            ...(nextDomain !== undefined && { selectedDomain: nextDomain }),
            ...(nextEventType !== undefined && {
              selectedEventType: nextEventType,
            }),
          },
        }
      })
    },
    [defaultDomainIntro, eventId],
  )

  const formState: EventBasicFormState =
    reportedFormState && reportedFormState.cycle === openCycleRef.current
      ? reportedFormState.state
      : {
          isEditMode: Boolean(eventId),
          isLoading: false,
          isSubmitting: false,
          isValid: false,
          isDomainIntroActive: defaultDomainIntro,
        }

  const [isDirty, setIsDirty] = useState(false)
  const isDirtyRef = useRef(false)
  isDirtyRef.current = isDirty

  /** 호스트(URL 동기화)에도 dirty를 알린다 — 뒤로가기 가드가 여기에 걸린다 */
  const markDirty = useCallback(
    (next: boolean) => {
      isDirtyRef.current = next
      setIsDirty(next)
      onDirtyChange?.(next)
    },
    [onDirtyChange],
  )
  /** 저장 직후 3지 분기 다이얼로그 대상 */
  const [savedEventId, setSavedEventId] = useState<string | null>(null)
  /** '등록 후 계속' 버튼으로 저장했을 때 확인 다이얼로그 없이 즉시 다음 등록으로 이어간다 */
  const continueAfterSaveRef = useRef(false)

  /**
   * 완료 다이얼로그가 뜨면 상세 페이지 청크를 미리 받는다 — 라우트가 `lazy`라 '상세 보기'
   * 클릭 후에야 받기 시작하면 그동안 목록에 멈춰 있다. 라우트의 import와 같은 모듈이라
   * 두 번 받지 않는다. 그래도 남는 대기는 레이아웃의 RouteProgressBar가 표시한다.
   */
  useEffect(() => {
    if (savedEventId === null) return
    void import('@/pages/events/detail/event-detail.page').catch(() => undefined)
  }, [savedEventId])

  const {
    isEditMode,
    isLoading,
    isSubmitting,
    isValid,
    firstError,
    missingCount,
    draftSavedAt,
    parentEventTitle,
    parentPhaseTitle,
    relatedEventsCount,
    participantsSectionCount,
    contextSectionCount,
    recordsSectionCount,
    isDomainIntroActive,
    activeIntroSubStep,
    activeIntroDomain,
    activeContentStep,
    selectedDomain,
    selectedEventType,
  } = formState
  const isStageIntro = Boolean(!isEditMode && isDomainIntroActive)
  const isStep3 = Boolean(!isStageIntro && !isEditMode && activeContentStep === 3)
  const isStep4 = Boolean(!isStageIntro && !isEditMode && activeContentStep === 4)
  const currentIntroStep: 1 | 2 = activeIntroSubStep ?? 1

  const goToWizardStep = useCallback((step: 3 | 4) => {
    formRef.current?.goToStep?.(step)
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo?.({ top: 0, behavior: 'smooth' })
      scrollContainerRef.current.scrollTop = 0
    }
  }, [])

  const activeDomainDef = isEventDomainKey(selectedDomain)
    ? EVENT_DOMAINS[selectedDomain]
    : null
  const activeSubtypeLabel = isEventTypeKey(selectedEventType)
    ? EVENT_TYPES[selectedEventType].label
    : null
  const ActiveDomainHeaderIcon = activeDomainDef?.Icon ?? null
  const busy = isLoading || isSubmitting
  const [activeSectionId, setActiveSectionId] = useState<string>(
    FORM_SECTION_LINKS[0].id,
  )
  const [layoutMode, setLayoutMode] = useState<'split' | 'single'>(
    readInitialLayoutMode,
  )

  const changeLayoutMode = useCallback((next: 'split' | 'single') => {
    setLayoutMode(next)
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, next)
    } catch {
      // storage disabled
    }
  }, [])

  const [splitRatio, setSplitRatio] = useState<ModalSplitRatio>(
    readInitialSplitRatio,
  )
  const changeSplitRatio = useCallback((next: ModalSplitRatio) => {
    setSplitRatio(next)
    try {
      window.localStorage.setItem(SPLIT_RATIO_STORAGE_KEY, next)
    } catch {
      // storage disabled
    }
  }, [])

  const activeParentTitle =
    !isEditMode
      ? parentEventTitle !== undefined
        ? parentEventTitle
        : (initialParent?.title ?? null)
      : null
  const activeParentPhaseTitle =
    !isEditMode
      ? parentPhaseTitle !== undefined
        ? parentPhaseTitle
        : (initialParent?.phaseTitle ?? null)
      : null
  const activeRelatedCount =
    !isEditMode
      ? relatedEventsCount !== undefined
        ? relatedEventsCount
        : (initialRelatedEvents?.length ?? 0)
      : 0

  const scrollToTopAndFocusTitle = useCallback(() => {
    setActiveSectionId(FORM_SECTION_LINKS[0].id)
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo?.({ top: 0, behavior: 'smooth' })
      scrollContainerRef.current.scrollTop = 0
    }
    const leftPane = document.getElementById('event-form-split-left')
    if (leftPane) {
      leftPane.scrollTo?.({ top: 0, behavior: 'smooth' })
      leftPane.scrollTop = 0
    }
    const rightPane = document.getElementById('event-form-split-right')
    if (rightPane) {
      rightPane.scrollTo?.({ top: 0, behavior: 'smooth' })
      rightPane.scrollTop = 0
    }
    const titleInput = document.getElementById('event-form-title')
    titleInput?.focus()
  }, [])

  const scrollToSection = useCallback(
    (sectionId: string) => {
      setActiveSectionId(sectionId)
      const scrollTarget = () => {
        const section = document.getElementById(sectionId)
        if (!section) return
        const scrollablePane = (paneId: string) => {
          const pane = document.getElementById(paneId)
          if (!pane) return null
          const style = getComputedStyle(pane)
          return style.display !== 'contents' && style.maxHeight !== 'none'
            ? pane
            : null
        }
        const leftPane = scrollablePane('event-form-split-left')
        const rightPane = scrollablePane('event-form-split-right')
        if (sectionId === 'event-form-group-participants' && rightPane) {
          rightPane.scrollTo?.({ top: 0, behavior: 'smooth' })
          rightPane.scrollTop = 0
          return
        }
        if (sectionId === 'event-form-group-basic' && leftPane) {
          leftPane.scrollTo?.({ top: 0, behavior: 'smooth' })
          leftPane.scrollTop = 0
          return
        }
        section.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      }
      if (
        isStep3 &&
        (sectionId === 'event-form-group-context' ||
          sectionId === 'event-form-group-records')
      ) {
        goToWizardStep(4)
        window.requestAnimationFrame(scrollTarget)
        return
      }
      if (
        isStep4 &&
        (sectionId === 'event-form-group-basic' ||
          sectionId === 'event-form-group-participants')
      ) {
        goToWizardStep(3)
        window.requestAnimationFrame(scrollTarget)
        return
      }
      scrollTarget()
    },
    [goToWizardStep, isStep3, isStep4],
  )

  const handleFormScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null
      if (target?.id === 'event-form-split-right') {
        const rightRect = target.getBoundingClientRect()
        const recordsEl = document.getElementById('event-form-group-records')
        const atBottom =
          target.scrollTop + target.clientHeight >= target.scrollHeight - 4
        const nextId =
          recordsEl &&
          (atBottom || recordsEl.getBoundingClientRect().top <= rightRect.top + 96)
            ? 'event-form-group-records'
            : 'event-form-group-participants'
        setActiveSectionId((prev) => (prev === nextId ? prev : nextId))
        return
      }
      if (target?.id === 'event-form-split-left') {
        const leftRect = target.getBoundingClientRect()
        const contextEl = document.getElementById('event-form-group-context')
        // 바닥에 닿으면 마지막 섹션 — 맥락 묶음이 짧아 판 끝까지 내려도 머리글이 판정선(위+96)에
        // 못 닿아 '맥락·부가'가 영영 켜지지 않았다
        const atBottom =
          target.scrollTop + target.clientHeight >= target.scrollHeight - 4
        const nextId =
          contextEl &&
          (atBottom || contextEl.getBoundingClientRect().top <= leftRect.top + 96)
            ? 'event-form-group-context'
            : 'event-form-group-basic'
        setActiveSectionId((prev) => (prev === nextId ? prev : nextId))
        return
      }
      const container = event.currentTarget
      const containerRect = container.getBoundingClientRect()
      const threshold = containerRect.top + 96
      let currentId: string = FORM_SECTION_LINKS[0].id
      let lastPresentId: string | null = null
      for (const item of FORM_SECTION_LINKS) {
        const el = document.getElementById(item.id)
        if (!el) continue
        lastPresentId = item.id
        if (el.getBoundingClientRect().top <= threshold) {
          currentId = item.id
        }
      }
      // 1단도 같은 규칙 — 바닥에 닿으면 마지막으로 놓인 섹션
      if (
        lastPresentId &&
        container.scrollTop > 0 &&
        container.scrollTop + container.clientHeight >= container.scrollHeight - 4
      ) {
        currentId = lastPresentId
      }
      setActiveSectionId((prev) => (prev === currentId ? prev : currentId))
    },
    [],
  )

  const handleResetForm = useCallback(async () => {
    if (busy) return
    if (
      isDirtyRef.current &&
      !(await confirm({ title: '초기화 확인', message: RESET_CONFIRM_MESSAGE }))
    ) {
      return
    }
    formRef.current?.reset()
    markDirty(false)
    scrollToTopAndFocusTitle()
  }, [busy, markDirty, scrollToTopAndFocusTitle])

  const focusFirstMissingField = useCallback(() => {
    if (!firstError) return
    const runFocus = () => {
      if (firstError.includes('사건명')) {
        const titleInputEl = document.getElementById('event-form-title')
        titleInputEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
        titleInputEl?.focus()
        return
      }
      if (firstError.includes('분야')) {
        const grid = document.getElementById('event-form-category-grid')
        const btn = grid?.querySelector<HTMLElement>('[tabindex="0"], button')
        btn?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
        btn?.focus()
        return
      }
      const isEndDateError = firstError.includes('종료')
      const dateCol = isEndDateError
        ? (document.getElementById('event-form-end-date') ??
            document.getElementById('event-form-start-date'))
        : document.getElementById('event-form-start-date')
      const input = dateCol?.querySelector<HTMLElement>('input')
      input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      input?.focus()
    }
    if (isStep4) {
      formRef.current?.goToStep?.(3)
      window.requestAnimationFrame(runFocus)
      return
    }
    runFocus()
  }, [firstError, isStep4])

  /** 모달 안 어디서든 Cmd/Ctrl + Enter: STEP 3에서는 STEP 4로 이동, STEP 4/수정에서는 즉시 저장 (Shift 동반 시 등록 후 계속) */
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        if (event.defaultPrevented) return
        if (isStageIntro || busy || savedEventId !== null) return
        const targetElement =
          event.target instanceof Element ? event.target : null
        const closestDialog = targetElement?.closest('[role="dialog"]')
        if (
          closestDialog &&
          scrollContainerRef.current &&
          !closestDialog.contains(scrollContainerRef.current)
        ) {
          return
        }
        const openModalDialogs = document.querySelectorAll(
          '[role="dialog"][aria-modal="true"]',
        )
        if (openModalDialogs.length > 1) return
        if (isStep3) {
          event.preventDefault()
          goToWizardStep(4)
          return
        }
        if (!isValid) {
          event.preventDefault()
          focusFirstMissingField()
          return
        }
        event.preventDefault()
        continueAfterSaveRef.current = Boolean(event.shiftKey && !isEditMode)
        void formRef.current?.submit()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    isOpen,
    isStageIntro,
    isStep3,
    isValid,
    busy,
    savedEventId,
    isEditMode,
    goToWizardStep,
    focusFirstMissingField,
  ])

  /** Esc·오버레이·취소 공통 — dirty면 확인부터 */
  const requestClose = useCallback(async () => {
    if (isSubmitting) return
    const leaveMessage = isEditMode ? EDIT_LEAVE_MESSAGE : CREATE_LEAVE_MESSAGE
    if (
      isDirtyRef.current &&
      !(await confirm({ title: '확인', message: leaveMessage }))
    ) {
      return
    }
    markDirty(false)
    onClose()
  }, [isEditMode, isSubmitting, markDirty, onClose])

  /**
   * 뒤에 살아 있는 목록을 지금 되살린다.
   *
   * 폼 본체는 저장 시 `refetchType: 'none'`으로 **표시만** 한다 — 그 시점엔 사용자가
   * 상세로 갈지 목록에 남을지 아직 모르는데, 상세로 가면 목록은 언마운트되므로 그
   * 재조회가 통째로 낭비이기 때문이다. 목록에 남기로 한 분기에서만 여기서 받는다.
   * 마운트된 쿼리가 없으면(대시보드에서 연 경우) no-op.
   */
  const refetchMountedLists = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: eventKeys.lists(), type: 'active' })
    void queryClient.refetchQueries({ queryKey: eventKeys.count(), type: 'active' })
    void queryClient.invalidateQueries?.({ queryKey: ['event-series'] })
    void queryClient.invalidateQueries?.({ queryKey: ['organizations'] })
  }, [queryClient])

  /**
   * 저장 전에 '저장 후 이어서 등록'으로 예약한 연관 사건 — 저장 완료 창의 버튼이 그 이름이 된다.
   * 예약은 '이어서 등록'(= 계속 등록)에서만 쓰이고, 상세 보기·닫기를 고르면 사라진다.
   */
  const [queuedNextTitle, setQueuedNextTitle] = useState<string | null>(null)

  const handleSaved = useCallback(
    (id: string) => {
      markDirty(false)
      onSaved?.(id)
      setQueuedNextTitle(formRef.current?.getQueuedNextRelatedTitle?.() ?? null)
      if (continueAfterSaveRef.current) {
        continueAfterSaveRef.current = false
        formRef.current?.reset({ keepCategory: true, keepRelatedCountries: true })
        scrollToTopAndFocusTitle()
        refetchMountedLists()
        return
      }
      setSavedEventId(id)
    },
    [markDirty, onSaved, refetchMountedLists, scrollToTopAndFocusTitle],
  )

  /** 상세 보기 — 폼 본체가 캐시 시딩·프리페치를 끝낸 뒤라 무로딩 진입 */
  const handleViewDetail = useCallback(() => {
    const targetId = savedEventId
    setSavedEventId(null)
    onClose()
    if (targetId) {
      navigate(pathKeys.events.detail(targetId), { viewTransition: true })
    }
  }, [navigate, onClose, savedEventId])

  /** 상세 화면으로 이동하면서 서술 일괄 작성 또는 AI 빈칸 채우기 패널을 즉시 연다 */
  const handleViewDetailWithAi = useCallback(
    (mode: 'narrative' | 'gap-fill') => {
      const targetId = savedEventId
      setSavedEventId(null)
      onClose()
      if (targetId) {
        navigate(`${pathKeys.events.detail(targetId)}?ai=${mode}`, {
          viewTransition: true,
        })
      }
    },
    [navigate, onClose, savedEventId],
  )

  /** 계속 등록 — 연속 입력은 대개 같은 카테고리·같은 국가 묶음이라 그 둘은 남긴다 */
  const handleRegisterAnother = useCallback(() => {
    setSavedEventId(null)
    setQueuedNextTitle(null)
    formRef.current?.reset({ keepCategory: true, keepRelatedCountries: true })
    scrollToTopAndFocusTitle()
    refetchMountedLists()
  }, [refetchMountedLists, scrollToTopAndFocusTitle])

  const handleCloseAfterSave = useCallback(() => {
    setSavedEventId(null)
    onClose()
    refetchMountedLists()
  }, [onClose, refetchMountedLists])

  /**
   * 빠른 등록 모달에서 전용 2단 AI 스튜디오 페이지(`/events/create`)로 전환.
   * 작성 중이던 입력 스냅샷은 localStorage 초안에 즉시 기록하고 `?handoff=1`로 넘겨 자동 복원한다.
   */
  const handleOpenFullStudioPage = useCallback(() => {
    if (isSubmitting || isEditMode) return
    const flushed = Boolean(formRef.current?.flushDraftToStorage?.())
    markDirty(false)
    onClose()

    let returnPath = pathKeys.events.root()
    if (typeof window !== 'undefined') {
      const nextSearch = new URLSearchParams(window.location.search)
      nextSearch.delete('eventForm')
      const searchStr = nextSearch.toString()
      returnPath = `${window.location.pathname}${searchStr ? `?${searchStr}` : ''}`
    }

    const targetUrl = flushed
      ? `${pathKeys.events.create()}?handoff=1`
      : pathKeys.events.create()

    navigate(targetUrl, {
      state: {
        from: returnPath,
        initialParent,
        initialDomain: formState.selectedDomain || initialDomain,
        initialEventType: formState.selectedEventType ?? initialEventType,
        initialCountries,
        initialRelatedEvents,
        initialSeriesPrefill,
      },
    })
  }, [
    formState.selectedDomain,
    formState.selectedEventType,
    initialCountries,
    initialDomain,
    initialEventType,
    initialParent,
    initialRelatedEvents,
    initialSeriesPrefill,
    isEditMode,
    isSubmitting,
    markDirty,
    navigate,
    onClose,
  ])

  return (
    <>
      <StyledRegisterModal
        isOpen={isOpen}
        onClose={() => {
          void requestClose()
        }}
        nestChildRegisterModals
        title={isEditMode ? '사건 수정' : '사건 등록'}
        headerActions={
          <HeaderActionsBar>
            {activeParentTitle && (
              <HeaderContextBadge
                type="button"
                aria-label={`상위 사건: ${activeParentTitle}${activeParentPhaseTitle ? ` (${activeParentPhaseTitle})` : ''} (맥락 섹션으로 이동)`}
                title={`상위 사건 '${activeParentTitle}'${activeParentPhaseTitle ? ` (${activeParentPhaseTitle})` : ''}의 하위 사건으로 등록합니다 (클릭 시 맥락 섹션으로 이동)`}
                onClick={() => scrollToSection('event-form-group-context')}
              >
                <span>↳</span>
                <HeaderContextBadgeText>
                  {activeParentTitle}
                  {activeParentPhaseTitle ? ` › ${activeParentPhaseTitle}` : ''} 하위
                </HeaderContextBadgeText>
              </HeaderContextBadge>
            )}
            {activeRelatedCount > 0 && (
              <HeaderContextBadge
                type="button"
                aria-label={`연관 사건 ${activeRelatedCount}건 (맥락 섹션으로 이동)`}
                title={`연관 사건 ${activeRelatedCount}건이 연결되어 있습니다 (클릭 시 맥락 섹션으로 이동)`}
                onClick={() => scrollToSection('event-form-group-context')}
              >
                <span>⇄</span>
                <span>연관 {activeRelatedCount}건</span>
              </HeaderContextBadge>
            )}
            {isStageIntro && (
              <WizardStepGroup aria-label="등록 단계">
                <WizardStepPill
                  type="button"
                  $active={currentIntroStep === 1}
                  disabled={currentIntroStep === 1 || busy}
                  aria-current={currentIntroStep === 1 ? 'step' : undefined}
                  onClick={() => formRef.current?.openDomainIntro?.(1)}
                >
                  <span>1 분야</span>
                  {(currentIntroStep === 2 || Boolean(activeDomainDef)) && (
                    <SectionJumpBadge $done aria-hidden="true">
                      ✓
                    </SectionJumpBadge>
                  )}
                </WizardStepPill>
                <WizardStepPill
                  type="button"
                  $active={currentIntroStep === 2}
                  disabled={
                    currentIntroStep === 2 ||
                    (!activeIntroDomain && !activeDomainDef) ||
                    busy
                  }
                  aria-current={currentIntroStep === 2 ? 'step' : undefined}
                  onClick={() => formRef.current?.openDomainIntro?.(2)}
                >
                  <span>2 세부 분야</span>
                  {activeSubtypeLabel && (
                    <SectionJumpBadge $done aria-hidden="true">
                      ✓
                    </SectionJumpBadge>
                  )}
                </WizardStepPill>
                <WizardStepPill
                  type="button"
                  $active={false}
                  disabled={(!activeDomainDef && !isDirty) || busy}
                  onClick={() => goToWizardStep(3)}
                >
                  <span>3 기본 · 참여국가</span>
                </WizardStepPill>
                <WizardStepPill
                  type="button"
                  $active={false}
                  disabled={(!activeDomainDef && !isDirty) || busy}
                  onClick={() => goToWizardStep(4)}
                >
                  <span>4 진영 · 맥락</span>
                </WizardStepPill>
              </WizardStepGroup>
            )}
            {!isStageIntro && !isEditMode && (
              activeDomainDef ? (
                <HeaderDomainSwitchBtn
                  type="button"
                  style={{
                    '--dom-rgb': activeDomainDef.soft.rgb,
                    '--dom-text': activeDomainDef.soft.text,
                    '--dom-text-dark': activeDomainDef.soft.textDark,
                  }}
                  aria-label={`현재 선택 분야: ${activeDomainDef.label}${activeSubtypeLabel ? ` › ${activeSubtypeLabel}` : ''} (클릭하여 분야 변경)`}
                  title="작성 중인 내용은 그대로 두고 1·2단계 분야 카드 선택 화면을 다시 엽니다"
                  onClick={() => {
                    formRef.current?.openDomainIntro?.()
                  }}
                >
                  {ActiveDomainHeaderIcon && (
                    <ActiveDomainHeaderIcon size={12} aria-hidden="true" />
                  )}
                  <span>
                    {activeDomainDef.label}
                    {activeSubtypeLabel ? ` › ${activeSubtypeLabel}` : ''} · 변경
                  </span>
                </HeaderDomainSwitchBtn>
              ) : (isStep3 || isStep4) ? (
                <HeaderDomainSwitchBtn
                  type="button"
                  aria-label="분야 카드로 선택"
                  title="작성 중인 내용은 그대로 두고 1·2단계 분야 카드 선택 화면을 엽니다"
                  onClick={() => {
                    formRef.current?.openDomainIntro?.(1)
                  }}
                >
                  <span>1·2 분야 선택</span>
                </HeaderDomainSwitchBtn>
              ) : null
            )}
            {!isStageIntro && !isStep3 && !isStep4 && (
              <SectionJumpNav aria-label="폼 섹션 이동">
                {FORM_SECTION_LINKS.map((item, stepIdx) => {
                  const isActive = activeSectionId === item.id
                  const badgeText =
                    item.id === 'event-form-group-basic'
                      ? isValid && !isLoading
                        ? '✓'
                        : null
                      : item.id === 'event-form-group-participants'
                        ? (participantsSectionCount ?? 0) > 0
                          ? String(participantsSectionCount)
                          : null
                        : (contextSectionCount ?? 0) > 0
                          ? String(contextSectionCount)
                          : null
                  return (
                    <SectionJumpBtn
                      key={item.id}
                      type="button"
                      $active={isActive}
                      aria-label={item.label}
                      aria-current={isActive ? 'location' : undefined}
                      onClick={() => scrollToSection(item.id)}
                    >
                      <SectionJumpStepNum $active={isActive} aria-hidden="true">
                        {stepIdx + 1}
                      </SectionJumpStepNum>
                      <span>{item.label}</span>
                      {badgeText && (
                        <SectionJumpBadge
                          $done={badgeText === '✓'}
                          aria-hidden="true"
                          data-section-badge={item.id}
                        >
                          {badgeText}
                        </SectionJumpBadge>
                      )}
                    </SectionJumpBtn>
                  )
                })}
              </SectionJumpNav>
            )}
            {(isStep3 || isStep4) && (
              <WizardStepGroup aria-label="등록 단계">
                <WizardStepPill
                  type="button"
                  $active={isStep3}
                  disabled={isStep3}
                  aria-current={isStep3 ? 'step' : undefined}
                  onClick={() => goToWizardStep(3)}
                >
                  <span>3 기본 · 참여국가</span>
                  {isValid && !isLoading && (
                    <SectionJumpBadge $done aria-hidden="true">
                      ✓
                    </SectionJumpBadge>
                  )}
                  {(participantsSectionCount ?? 0) > 0 && (
                    <SectionJumpBadge aria-hidden="true">
                      {participantsSectionCount}
                    </SectionJumpBadge>
                  )}
                </WizardStepPill>
                <WizardStepPill
                  type="button"
                  $active={isStep4}
                  disabled={isStep4}
                  aria-current={isStep4 ? 'step' : undefined}
                  onClick={() => goToWizardStep(4)}
                  title="진영(1편·2편)과 시대 맥락·세부 기록 단계로 이동합니다"
                >
                  <span>4 진영 · 맥락</span>
                  {((recordsSectionCount ?? 0) + (contextSectionCount ?? 0)) >
                    0 && (
                    <SectionJumpBadge aria-hidden="true">
                      {(recordsSectionCount ?? 0) + (contextSectionCount ?? 0)}
                    </SectionJumpBadge>
                  )}
                </WizardStepPill>
              </WizardStepGroup>
            )}
            <AiAssistHeaderButton
              active={Boolean(formState.isAiAssistOpen)}
              loading={Boolean(formState.isAiAssistLoading)}
              onClick={() => {
                if (!formState.isAiAssistOpen) {
                  scrollContainerRef.current?.scrollTo?.({
                    top: 0,
                    behavior: 'smooth',
                  })
                }
                formRef.current?.toggleAiAssist?.()
              }}
            />
            {!isEditMode && (
              <HeaderStudioLinkBtn
                type="button"
                disabled={isSubmitting}
                onClick={handleOpenFullStudioPage}
                title="작성 중인 내용을 그대로 들고 우측 고정 AI 사이드바가 있는 전체 화면 등록 페이지(/events/create)로 전환합니다"
              >
                <span>전체 화면</span>
                <FiArrowUpRight size={13} aria-hidden="true" />
              </HeaderStudioLinkBtn>
            )}
            {/* 2단 분할·좌우 비율·초기화 — 머리 막대에 버튼 7개가 늘어서던 것을 더보기 하나로 */}
            {!isStageIntro && (
              <RegisterModalMoreMenu
                ariaLabel="화면 배치·초기화"
                title="화면 배치 · 좌우 비율 · 초기화"
                layoutMode={layoutMode}
                onChangeLayoutMode={changeLayoutMode}
                splitRatio={splitRatio}
                onChangeSplitRatio={changeSplitRatio}
                actions={[
                  {
                    key: 'reset',
                    label: '작성 내용 초기화',
                    icon: <FiRotateCcw size={13} />,
                    danger: true,
                    disabled: isEditMode || !isDirty || busy,
                    onClick: () => {
                      void handleResetForm()
                    },
                  },
                ]}
              />
            )}
          </HeaderActionsBar>
        }
        $stageIntro={isStageIntro}
        $singleStudio={!isStageIntro && layoutMode === 'single'}
        fullBleedOnMobile
        // 저장 중에는 Esc·오버레이로 닫히지 않게 — 요청이 날아간 뒤 UI만 사라지는 상태 방지
        closeOnEsc={!isSubmitting}
        closeOnOverlayClick={!isSubmitting}
      >
        <EventModalFormScroll
          ref={scrollContainerRef}
          $stageIntro={isStageIntro}
          $layoutMode={!isStageIntro && layoutMode === 'split' ? 'split' : 'single'}
          onScroll={handleFormScroll}
          onScrollCapture={handleFormScroll}
        >
          {isSubmitting && (
            <BusyBar role="status" aria-live="polite">
              {isEditMode ? '수정 사항을 저장하는 중...' : '사건을 등록하는 중...'}
            </BusyBar>
          )}
          {/* 수정 모드에서 사건을 불러오는 동안 — 빈 폼 위의 안내 띠 대신 도는 로딩.
              폼은 마운트해 둔 채(불러오기·하이드레이션이 돌아야 한다) 가려 둔다. */}
          {isLoading && <EventFormLoading label="사건 정보를 불러오는 중" />}
          {isOpen && (
            <FormReveal
              hidden={isLoading}
              $stageKey={isStageIntro ? 'intro' : 'studio'}
              $narrow={!isStageIntro && layoutMode === 'single'}
            >
              <EventBasicForm
                eventId={eventId}
                initialParent={initialParent}
                initialDomain={initialDomain}
                initialEventType={initialEventType}
                initialCountries={initialCountries}
                initialRelatedEvents={initialRelatedEvents}
                initialSeriesPrefill={initialSeriesPrefill}
                layoutMode={layoutMode}
                splitRatio={splitRatio}
                enableDomainIntro
                hideInlineStepNav
                onDomainIntroChange={handleDomainIntroChange}
                formRef={formRef}
                onDirtyChange={markDirty}
                onStateChange={handleFormStateChange}
                onSaved={handleSaved}
                // 모달은 열 때마다 마운트라 로드 토스트가 매번 뜬다 — 제목으로 대체
                notifyOnLoad={false}
              />
            </FormReveal>
          )}
        </EventModalFormScroll>

        {!isStageIntro && (
          <PersonRegisterModalStickyFooter>
            <FooterHint $warning={!isValid && Boolean(firstError)}>
              {!isEditMode && Boolean(draftSavedAt) && (
                <DraftSavedBadge
                  role="status"
                  aria-label="임시 자동 저장됨"
                  title="작성 중인 내용은 이 브라우저에 자동으로 임시 저장됩니다"
                >
                  <DraftSavedDot aria-hidden="true" />
                  자동 저장됨
                </DraftSavedBadge>
              )}
              {!isValid && firstError ? (
              <FooterJumpButton
                type="button"
                onClick={focusFirstMissingField}
                title="클릭하면 해당 필수 입력 칸으로 이동합니다"
              >
                {typeof missingCount === 'number' && (
                  <FooterStepDots aria-hidden="true">
                    {[0, 1, 2].map((dotIdx) => (
                      <FooterStepDot
                        key={dotIdx}
                        $filled={dotIdx < Math.max(0, 3 - missingCount)}
                      />
                    ))}
                  </FooterStepDots>
                )}
                <span>필수 입력: {firstError}</span>
                {typeof missingCount === 'number' && missingCount > 1 && (
                  <FooterMissingCount>외 {missingCount - 1}건</FooterMissingCount>
                )}
                <FooterJumpArrow aria-hidden="true">→</FooterJumpArrow>
              </FooterJumpButton>
            ) : isEditMode ? (
              <FooterReadyGroup>
                <span>기본 정보만 수정합니다</span>
                <FooterShortcutItem>
                  <FooterKbd>⌘↵</FooterKbd>
                  <span>바로 저장</span>
                </FooterShortcutItem>
              </FooterReadyGroup>
            ) : isStep3 ? (
              <FooterReadyGroup>
                <FooterReadyBadge>
                  <FooterReadyCheck aria-hidden="true">✓</FooterReadyCheck>
                  기본 정보 입력 완료
                </FooterReadyBadge>
                <FooterShortcutItem>
                  <FooterKbd>⌘↵</FooterKbd>
                  <span>다음 단계</span>
                </FooterShortcutItem>
              </FooterReadyGroup>
            ) : (
              <FooterReadyGroup>
                <FooterReadyBadge>
                  <FooterReadyCheck aria-hidden="true">✓</FooterReadyCheck>
                  등록 준비 완료
                </FooterReadyBadge>
                <FooterShortcutItem>
                  <FooterKbd>⌘↵</FooterKbd>
                  <span>저장</span>
                </FooterShortcutItem>
                <FooterShortcutItem>
                  <FooterKbd>⇧⌘↵</FooterKbd>
                  <span>등록 후 계속</span>
                </FooterShortcutItem>
              </FooterReadyGroup>
            )}
          </FooterHint>
          <FooterActions>
            <PersonRegisterModalCancelBtn
              type="button"
              onClick={() => {
                void requestClose()
              }}
              disabled={isSubmitting}
            >
              취소
            </PersonRegisterModalCancelBtn>
            {isStep3 && (
              <>
                <WizardFooterStepBtn
                  type="button"
                  onClick={() => formRef.current?.openDomainIntro?.()}
                  disabled={busy}
                >
                  <FiArrowLeft size={14} aria-hidden="true" />
                  <span>이전 단계</span>
                </WizardFooterStepBtn>
                <WizardPrimaryNextBtn
                  type="button"
                  disabled={busy}
                  onClick={() => goToWizardStep(4)}
                  title="진영(1편·2편)과 시대 맥락·세부 기록을 입력하고 최종 등록하는 4단계로 이동합니다"
                >
                  <span>다음 단계</span>
                  <FiArrowRight size={15} aria-hidden="true" />
                </WizardPrimaryNextBtn>
              </>
            )}
            {isStep4 && (
              <WizardFooterStepBtn
                type="button"
                onClick={() => goToWizardStep(3)}
                disabled={isSubmitting}
              >
                <FiArrowLeft size={14} aria-hidden="true" />
                <span>이전 단계</span>
              </WizardFooterStepBtn>
            )}
            {!isEditMode && !isStep3 && (
              <PersonRegisterModalCancelBtn
                type="button"
                disabled={!isValid || busy}
                title="저장 후 창을 닫지 않고 같은 분야·참여국으로 다음 사건을 바로 이어 등록합니다 (단축키: ⌘/Ctrl + Shift + Enter)"
                onClick={() => {
                  continueAfterSaveRef.current = true
                  void formRef.current?.submit()
                }}
              >
                등록 후 계속
              </PersonRegisterModalCancelBtn>
            )}
            {!isStep3 && (
              <ProgressPrimaryBtn
                type="button"
                onClick={() => {
                  continueAfterSaveRef.current = false
                  void formRef.current?.submit()
                }}
                disabled={!isValid || busy}
                $progress={
                  isEditMode || typeof missingCount !== 'number'
                    ? 1
                    : Math.max(0, Math.min(1, (3 - missingCount) / 3))
                }
                $ready={isValid && !busy && !isEditMode}
                title={
                  isLoading
                    ? '사건 정보를 불러오는 중'
                    : isSubmitting
                      ? '저장 중...'
                      : !isValid
                        ? (firstError ?? '기본 정보를 입력해야 저장할 수 있습니다')
                        : '단축키: ⌘/Ctrl + Enter'
                }
              >
                {isSubmitting
                  ? isEditMode
                    ? '수정 중...'
                    : '등록 중...'
                  : isEditMode
                    ? '수정 완료'
                    : '사건 등록'}
                {!isEditMode && !isValid && typeof missingCount === 'number' && (
                  <ProgressCount aria-hidden>{3 - missingCount}/3</ProgressCount>
                )}
              </ProgressPrimaryBtn>
            )}
          </FooterActions>
          </PersonRegisterModalStickyFooter>
        )}
      </StyledRegisterModal>

      {/* 저장 완료 — 저장된 사건 요약과 다음 할 일(초기 포커스 '닫기', 규약은 EventSavedDialog 주석) */}
      <EventSavedDialog
        eventId={savedEventId}
        isEditMode={isEditMode}
        queuedNextTitle={queuedNextTitle}
        onViewDetail={handleViewDetail}
        onViewDetailWithAi={handleViewDetailWithAi}
        onRegisterAnother={isEditMode ? undefined : handleRegisterAnother}
        parentContext={
          !isEditMode && initialParent
            ? { id: initialParent.id, title: initialParent.title }
            : null
        }
        onReturnToParent={
          !isEditMode &&
          initialParent &&
          (typeof window === 'undefined' ||
            !window.location.pathname.includes(initialParent.id))
            ? () => {
                setSavedEventId(null)
                markDirty(false)
                onClose()
                navigate(
                  `${pathKeys.events.detail(initialParent.id)}#narrative`,
                  { viewTransition: true },
                )
              }
            : undefined
        }
        onClose={handleCloseAfterSave}
      />
    </>
  )
}

/**
 * 단계 — 테 두른 알약 넷이 머리 막대에 따로 서 있었다. 3단계의 구획 이동(SectionJumpNav)과 같은
 * 한 덩어리 회색 면 위의 알약으로 — 지금 단계만 흰 알약(다크는 밝은 면)으로 떠오른다.
 */
const WizardStepGroup = styled(HeaderWizardSwitchGroup)`
  && {
    gap: 3px;
    padding: 4px;
    border: none;
    border-radius: 999px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.045)'};
  }
`

/** 단계 알약 — 갈 수 없는 단계는 흐리게 (PersonRegisterViewModal과 동일한 공용 크롬) */
const WizardStepPill = styled(HeaderWizardStepBtn)`
  && {
    height: 28px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: ${({ $active, theme }) =>
      $active ? (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : '#ffffff') : 'transparent'};
    color: ${({ $active, theme }) => ($active ? theme.colors.text.primary : theme.colors.text.secondary)};
    font-weight: ${({ $active }) => ($active ? 700 : 600)};
    box-shadow: ${({ $active }) => ($active ? '0 1px 2px rgba(0, 0, 0, 0.08)' : 'none')};
  }

  &&:hover:not(:disabled) {
    border: none;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : '#ffffff')};
  }

  &:disabled:not([aria-current]) {
    opacity: 0.45;
    cursor: not-allowed;
  }

  @media (max-width: 768px) {
    display: none;
  }
`

const StyledRegisterModal = styled(RegisterModal)<{
  $stageIntro?: boolean
  $singleStudio?: boolean
}>`
  && {
    box-shadow: none;

    @media (min-width: 769px) {
      /*
       * 1~4단계 전 구간과 중첩 인물·조직 등록이 모두 WORKSPACE_REGISTER_MODAL_SIZE를 공유해
       * 단계 전환 시 외곽 상자가 줄었다 늘었다 출렁이지 않는다.
       */
      width: ${({ $singleStudio }) =>
        $singleStudio
          ? WORKSPACE_REGISTER_MODAL_SIZE.singleWidth
          : WORKSPACE_REGISTER_MODAL_SIZE.splitWidth};
      max-width: 96vw;
      height: ${WORKSPACE_REGISTER_MODAL_SIZE.height};
      min-height: ${WORKSPACE_REGISTER_MODAL_SIZE.height};
      max-height: ${WORKSPACE_REGISTER_MODAL_SIZE.height};
    }
  }

  /* 자식 결합자 — 안에 바꿔 그린 인물 등록 등(nestChildRegisterModals)의 머리·발에는 번지지 않게 */
  > ${PersonRegisterModalHeader} {
    padding: ${({ $stageIntro }) =>
      $stageIntro ? '18px 28px 16px' : '18px 32px 16px'};
    border-bottom-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.06)'};

    @media (max-width: 768px) {
      padding: 13px 16px 12px;
      gap: 8px;
    }
  }

  > ${PersonRegisterModalStickyFooter} {
    padding: ${({ $stageIntro }) =>
      $stageIntro ? '13px 28px' : '14px 32px'};
    border-top-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.06)'};

    @media (max-width: 768px) {
      padding: 11px 16px calc(11px + env(safe-area-inset-bottom, 0px));
    }
  }
`

const HeaderActionsBar = styled.div`
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  gap: 8px;
  margin-left: auto;
  margin-right: 4px;
  min-width: 0;

  @media (max-width: 768px) {
    gap: 6px;
    margin-right: 2px;
  }
`

const HeaderContextBadge = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.14)' : 'rgba(128, 128, 128, 0.08)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e5e5e5' : activeInk(theme)};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;

  @media (max-width: 768px) {
    display: none;
  }

  &:hover,
  &:focus-visible {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.22)' : 'rgba(128, 128, 128, 0.12)'};
    border-color: ${({ theme }) => theme.colors.primary};
    outline: none;
  }
`

const HeaderContextBadgeText = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const HeaderDomainSwitchBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  /* 면·글자는 중립 — 군사 빨강 면이 머리 막대에서 오류 배지처럼 보였다. 분야 색은 아이콘에만 */
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)'};
  color: ${({ theme }) => theme.colors.text.primary};

  > svg {
    flex: none;
    color: ${({ theme }) =>
      theme.mode === 'dark'
        ? `var(--dom-text-dark, ${theme.colors.text.primary})`
        : `var(--dom-text, ${theme.colors.primary})`};
  }
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  min-width: 0;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease;

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: 768px) {
    height: 30px;
    padding: 0 9px;
    font-size: 11.5px;
    max-width: 126px;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.dark};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const SectionJumpNav = styled.nav`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.045)'};
  border: none;

  @media (max-width: 768px) {
    display: none;
  }
`

const SectionJumpBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 12px 0 9px;
  border: none;
  border-radius: 999px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : '#ffffff'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  box-shadow: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  cursor: pointer;
  transition: color 0.14s ease, background-color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : '#ffffff'};
    outline: none;
  }
`

const SectionJumpStepNum = styled.span<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  font-size: 10px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  background: ${({ $active, theme }) =>
    $active
      ? theme.colors.button.primary
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(0, 0, 0, 0.06)'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.button.text : theme.colors.text.tertiary};
  transition: background-color 0.15s ease, color 0.15s ease;
`

const SectionJumpBadge = styled.span<{ $done?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  background: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.2)'
        : 'rgba(16, 185, 129, 0.14)'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : 'rgba(128, 128, 128, 0.12)'};
  color: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? '#6ee7b7'
        : '#047857'
      : activeInk(theme)};
`

const studioStageReveal = keyframes`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`

const EventModalFormScroll = styled(PersonRegisterModalFormScroll)<{
  $layoutMode: 'split' | 'single'
  $stageIntro?: boolean
}>`
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
  background: transparent;
  padding: ${({ $stageIntro }) =>
    $stageIntro ? '22px 28px 24px' : '24px 32px 32px'};
  ${({ $stageIntro }) =>
    $stageIntro
      ? `
    display: flex;
    flex-direction: column;
  `
      : ''}

  @media (max-width: 768px) {
    padding: 16px 16px 24px;
  }
`

const BusyBar = styled.div`
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
`

/** 모달이 분야 선택(1140×760)에서 내용 등록(1440×90vh)으로 자연스럽게 커지는 동안 비대칭 클리핑 없이 정중앙에서 부드럽게 페이드인한다 */
const FormReveal = styled.div<{ $narrow?: boolean; $stageKey?: 'intro' | 'studio' }>`
  width: 100%;
  min-width: 0;
  ${({ $stageKey }) =>
    $stageKey === 'intro'
      ? `
    flex: 1;
    display: flex;
    flex-direction: column;
  `
      : ''}
  ${({ $narrow }) =>
    $narrow
      ? `
    max-width: 1000px;
    margin: 0 auto;
  `
      : ''}
  @media (prefers-reduced-motion: no-preference) {
    animation: ${({ $stageKey }) =>
      $stageKey === 'studio'
        ? css`${studioStageReveal} 0.24s ease-out both`
        : 'eventFormReveal 0.16s ease-out'};
  }
  @keyframes eventFormReveal {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
`

const FooterHint = styled.div<{ $warning?: boolean }>`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  font-size: 12px;
  font-weight: ${({ $warning }) => ($warning ? 600 : 400)};
  line-height: 1.4;
  color: ${({ $warning, theme }) =>
    $warning ? theme.colors.text.secondary : theme.colors.text.tertiary};

  @media (max-width: 768px) {
    display: none;
  }
`

const DraftSavedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#6ee7b7' : '#047857'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.1)'};
`

const DraftSavedDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
`

const FooterJumpButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  /* 테두리 대신 옅은 면 — 하단 막대의 다른 알약과 같은 결 */
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e5e5e5' : activeInk(theme)};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.075)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const FooterStepDots = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-right: 2px;
`

const FooterStepDot = styled.span<{ $filled: boolean }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ $filled, theme }) =>
    $filled
      ? theme.colors.primary
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(128, 128, 128, 0.25)'};
  transition: background-color 0.2s ease, transform 0.2s ease;
  transform: ${({ $filled }) => ($filled ? 'scale(1.1)' : 'scale(1)')};
`

const FooterJumpArrow = styled.span`
  font-size: 11.5px;
  opacity: 0.85;
  transition: transform 0.15s ease;

  ${FooterJumpButton}:hover & {
    transform: translateX(2px);
  }
`

const FooterMissingCount = styled.span`
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)'};
`

const FooterReadyGroup = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`

const FooterReadyBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.16)'
      : 'rgba(16, 185, 129, 0.11)'};
`

const FooterReadyCheck = styled.span`
  font-size: 11.5px;
  font-weight: 800;
`

const FooterShortcutItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FooterKbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 19px;
  padding: 0 5px;
  border-radius: 6px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
`

const FooterActions = styled.div`
  display: flex;
  align-items: center;
  min-height: 40px;
  gap: 8px;
  flex-shrink: 0;
  margin-left: auto;

  ${PersonRegisterModalCancelBtn} {
    height: 40px;
    padding: 0 16px;
    border-radius: 999px;
    font-size: 13.5px;
    font-weight: 650;
  }

  /* 좁은 폭: 4단계는 버튼이 넷(취소·이전·등록 후 계속·사건 등록)이라 390px에서 '사건 등록'이
     화면 밖으로 잘렸다 — 줄을 나누고 주 버튼(마지막)은 한 줄을 통째로 쓴다 */
  @media (max-width: 560px) {
    flex-wrap: wrap;
    flex-shrink: 1;
    width: 100%;
    margin-left: 0;

    > button {
      flex: 1 1 auto;
      justify-content: center;
    }

    > button:last-child {
      flex-basis: 100%;
    }
  }
`

export default EventRegisterModal

const ProgressPrimaryBtn = styled(PersonRegisterModalPrimaryBtn)<{
  $progress: number
  $ready: boolean
}>`
  position: relative;
  isolation: isolate;
  overflow: hidden;
  height: 40px;
  padding: 0 20px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 750;
  gap: 7px;
  min-width: 120px;
  box-shadow: none;

  &:disabled {
    opacity: 1;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)')};
  }

  &:disabled::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    z-index: -1;
    width: ${({ $progress }) => `${Math.round($progress * 100)}%`};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.227)' : 'rgba(128, 128, 128, 0.24)')};
    transition: width 0.35s ease;
  }
`

const ProgressCount = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
`

const HeaderStudioLinkBtn = styled.button`
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.12)'};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.04)'};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
