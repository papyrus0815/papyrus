/**
 * 사건 등록 전용 5스텝 스튜디오 페이지 (`/events/create`)
 *
 * 한 화면에 하나의 주제만 남겨 스크롤 없이 작성하는 5스텝 자유 전환 구조:
 * - Step 1. 시작 (AI 한 줄 시작 또는 분야·세부 유형 선택)
 * - Step 2. 기본 정보 (필수 — 사건명·기간·한 줄 개요만 채워도 상단 '사건 등록'으로 즉시 저장 완료)
 * - Step 3. 참여 국가 (선택 — 참여국 빠른 선택 & 국가별 역할)
 * - Step 4. 진영 · 인물 (선택 — 해당 분야일 때만 표시! 교전 진영·핵심 인물·군부대·조약)
 * - Step 5. 맥락 · 위치 (선택 — 상위/연관 사건·발생 장소·키워드·대표 이미지)
 *
 * 완성도 보강:
 * - URL `?step=1~5` 동기화: 브라우저 뒤로가기/앞으로가기가 페이지를 이탈하지 않고 스텝 단위로 이동하며, 새로고침 시 스텝과 임시초안을 유지한다(`Alt + ←/→` 단축키 지원).
 * - 미등록 AI 후보 증발 방지 가드: 확인 큐에 미해결 후보가 남은 채 '사건 등록'을 누르면 [확실한 후보 함께 생성 후 저장 / 남은 후보 확인하기 / 건너뛰고 사건만 저장]을 선택할 수 있다.
 *
 * UI 규격: 풀폭 상단 헤더(width: 100%) + 4면 균일 1px solid 플랫 테두리(border-left 강조선 금지).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiArrowLeft, FiRotateCcw, FiZap } from 'react-icons/fi'
import { LuSparkles } from 'react-icons/lu'
import {
  useBlocker,
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams,
} from 'react-router-dom'
import styled from 'styled-components'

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
import { eventKeys } from '@/shared/api/event-query-keys'
import { type ReturnToState, pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import {
  EventBasicForm,
  type EventBasicFormHandle,
  type EventBasicFormProps,
  type EventBasicFormState,
  type EventParentPreset,
} from '@/widgets/event-form/ui/event-basic-form'
import { EventSavedDialog } from '@/widgets/event-form/ui/event-saved-dialog'

export interface EventCreateStudioRouteState extends ReturnToState {
  initialParent?: EventParentPreset
  initialDomain?: EventDomainKey | string | null
  initialEventType?: EventTypeKey | string | null
  initialCountries?: EventCountryParticipant[]
  initialRelatedEvents?: EventRelatedDraft[]
  initialSeriesPrefill?: EventBasicFormProps['initialSeriesPrefill']
}

const CREATE_LEAVE_MESSAGE =
  '작성 중인 내용은 임시 저장되어 다음에 이어 쓸 수 있습니다. 화면을 나가시겠습니까?'
const RESET_CONFIRM_MESSAGE =
  '작성 중인 내용을 모두 지우고 처음 상태로 되돌리시겠습니까?'

function parseUrlStudioStep(rawValue: string | null): 1 | 2 | 3 | 4 | 5 | null {
  if (rawValue === '1') return 1
  if (rawValue === '2') return 2
  if (rawValue === '3') return 3
  if (rawValue === '4') return 4
  if (rawValue === '5') return 5
  return null
}

export default function EventCreateStudioPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const navigationType = useNavigationType()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const formRef = useRef<EventBasicFormHandle | null>(null)
  const initialRouteStateRef = useRef<EventCreateStudioRouteState | null>(
    (location.state ?? null) as EventCreateStudioRouteState | null,
  )
  const routeState =
    ((location.state ?? null) as EventCreateStudioRouteState | null) ??
    initialRouteStateRef.current

  const handoffFromModal = searchParams.get('handoff') === '1'
  const queryPromptSeed = searchParams.get('q')?.trim() || undefined
  const urlStep = parseUrlStudioStep(searchParams.get('step'))

  const resolvedInitialDomain = useMemo<EventDomainKey | string | null>(() => {
    if (routeState?.initialDomain) return routeState.initialDomain
    const paramDomain = searchParams.get('domain')
    return isEventDomainKey(paramDomain) ? paramDomain : null
  }, [routeState?.initialDomain, searchParams])

  const resolvedInitialType = useMemo<EventTypeKey | string | null>(() => {
    if (routeState?.initialEventType) return routeState.initialEventType
    const paramType = searchParams.get('type')
    return isEventTypeKey(paramType) ? paramType : null
  }, [routeState?.initialEventType, searchParams])

  const resolvedInitialParent = useMemo<EventParentPreset | undefined>(() => {
    if (routeState?.initialParent) return routeState.initialParent
    const parentId = searchParams.get('parentId')?.trim()
    const parentTitle = searchParams.get('parentTitle')?.trim()
    if (parentId && parentTitle) {
      return { id: parentId, title: parentTitle }
    }
    return undefined
  }, [routeState?.initialParent, searchParams])

  const resolvedInitialCountries = useMemo<
    EventCountryParticipant[] | undefined
  >(() => {
    if (routeState?.initialCountries && routeState.initialCountries.length > 0) {
      return routeState.initialCountries
    }
    const countryId = searchParams.get('countryId')?.trim()
    if (countryId) {
      return [{ countryId, role: 'PARTICIPANT' }]
    }
    const historicalCountryId = searchParams.get('historicalCountryId')?.trim()
    if (historicalCountryId) {
      return [{ historicalCountryId, role: 'PARTICIPANT' }]
    }
    return undefined
  }, [routeState?.initialCountries, searchParams])

  const startsWithDomainIntro = Boolean(
    urlStep !== 2 &&
      urlStep !== 3 &&
      urlStep !== 4 &&
      urlStep !== 5 &&
      !handoffFromModal &&
      !isEventDomainKey(resolvedInitialDomain) &&
      !isEventTypeKey(resolvedInitialType) &&
      !resolvedInitialParent &&
      !routeState?.initialSeriesPrefill &&
      !(
        routeState?.initialRelatedEvents &&
        routeState.initialRelatedEvents.length > 0
      ) &&
      !(resolvedInitialCountries && resolvedInitialCountries.length > 0),
  )

  const [formState, setFormState] = useState<EventBasicFormState>({
    isEditMode: false,
    isLoading: false,
    isSubmitting: false,
    isValid: false,
    isDomainIntroActive: startsWithDomainIntro,
    activeContentStep: 3,
    activeStudioStep: urlStep !== null && urlStep !== 1 ? urlStep : 2,
    hasActorsStep: true,
    actorsStepLabel: '진영 · 인물',
  })
  const [isDirty, setIsDirty] = useState(false)
  const isDirtyRef = useRef(false)
  isDirtyRef.current = isDirty

  const handleDirtyChange = useCallback((nextDirty: boolean) => {
    isDirtyRef.current = nextDirty
    setIsDirty(nextDirty)
  }, [])

  const [savedEventId, setSavedEventId] = useState<string | null>(null)
  const [queuedNextTitle, setQueuedNextTitle] = useState<string | null>(null)
  const continueAfterSaveRef = useRef(false)

  /** 미등록 AI 후보가 남은 상태에서 저장을 눌렀을 때 열리는 증발 방지 선택 시트 */
  const [pendingSaveGuardOpen, setPendingSaveGuardOpen] = useState(false)
  const [batchSavingBeforeSubmit, setBatchSavingBeforeSubmit] = useState(false)
  const [batchSaveProgress, setBatchSaveProgress] = useState<{
    completed: number
    total: number
  } | null>(null)
  const autoSubmitNextCommitRef = useRef(false)

  useEffect(() => {
    if (savedEventId === null) return
    void import('@/pages/events/detail/event-detail.page').catch(() => undefined)
  }, [savedEventId])

  /** 일괄 후보 생성 직후 다음 커밋에서 최신 facetDrafts가 반영된 상태로 안전하게 submit 실행 */
  useEffect(() => {
    if (!autoSubmitNextCommitRef.current || batchSavingBeforeSubmit) return
    autoSubmitNextCommitRef.current = false
    void formRef.current?.submit()
  })

  /**
   * 같은 `/events/create` 경로 안에서의 `?step=` 뒤로가기/앞으로가기는 차단하지 않고,
   * 페이지를 벗어나는 이동만 이탈 확인을 띄운다.
   */
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirtyRef.current &&
      currentLocation.pathname !== nextLocation.pathname,
  )
  const blockerPromptingRef = useRef(false)

  useEffect(() => {
    if (blocker.state !== 'blocked') {
      blockerPromptingRef.current = false
      return
    }
    if (blockerPromptingRef.current) return
    blockerPromptingRef.current = true
    confirm({
      title: '확인',
      message: CREATE_LEAVE_MESSAGE,
    }).then((confirmed) => {
      if (confirmed) {
        isDirtyRef.current = false
        setIsDirty(false)
        blocker.proceed()
      } else {
        blocker.reset()
      }
    })
  }, [blocker])

  /**
   * 우리가 주소로 보낸 단계 — 주소는 화면보다 한 박자 늦게 바뀐다. 도착할 때까지 옛 주소를 믿으면
   * 화면이 '새 단계 → 이전 단계 → 새 단계'로 되돌아갔다 온다(단계를 누를 때마다 흔들리던 원인).
   */
  const pendingUrlStepRef = useRef<{
    step: 1 | 2 | 3 | 4 | 5
    /** 보낼 때의 주소 — 그 뒤 뒤로/앞으로 가기가 끼어들었는지 가린다 */
    fromKey: string
    source: 'page' | 'form'
  } | null>(null)
  const syncStepToUrl = useCallback(
    (
      targetStep: 1 | 2 | 3 | 4 | 5,
      replaceHistory = false,
      source: 'page' | 'form' = 'page',
    ) => {
      const headingTo =
        pendingUrlStepRef.current === null
          ? searchParams.get('step')
          : String(pendingUrlStepRef.current.step)
      if (headingTo === String(targetStep)) return
      pendingUrlStepRef.current = {
        step: targetStep,
        fromKey: location.key,
        source,
      }
      const nextParams = new URLSearchParams(searchParams)
      nextParams.set('step', String(targetStep))
      const preservedState = location.state ?? initialRouteStateRef.current
      setSearchParams(nextParams, {
        replace: replaceHistory,
        ...(preservedState ? { state: preservedState } : {}),
      })
    },
    [location.key, location.state, searchParams, setSearchParams],
  )

  /** 브라우저 뒤로가기/앞으로가기나 초기 `?step=` 딥링크 진입 시 폼 스텝 동기화 */
  const lastAppliedUrlStepRef = useRef<1 | 2 | 3 | 4 | 5 | null>(null)
  useEffect(() => {
    if (urlStep === null) {
      lastAppliedUrlStepRef.current = null
      return
    }
    const pendingUrlStep = pendingUrlStepRef.current
    if (pendingUrlStep !== null) {
      const wentBackOrForward =
        navigationType === 'POP' && location.key !== pendingUrlStep.fromKey
      if (pendingUrlStep.step !== urlStep && !wentBackOrForward) return
      pendingUrlStepRef.current = null
    }
    const isFirstUrlSync = lastAppliedUrlStepRef.current === null
    if (lastAppliedUrlStepRef.current === urlStep) return
    lastAppliedUrlStepRef.current = urlStep

    if (urlStep === 1) {
      if (isFirstUrlSync || !formState.isDomainIntroActive) {
        formRef.current?.openDomainIntro?.(1)
      }
      return
    }
    if (
      isFirstUrlSync ||
      formState.isDomainIntroActive ||
      (formState.activeStudioStep ?? 2) !== urlStep
    ) {
      formRef.current?.goToStudioStep?.(urlStep)
    }
  }, [
    formState.activeStudioStep,
    formState.isDomainIntroActive,
    location.key,
    navigationType,
    urlStep,
  ])

  /** 폼 내부에서 스텝이 바뀔 때(예: 1단계 분야 카드 선택 → 2단계 진입, 하단 다음 버튼 클릭) URL `?step=` 반영 */
  const effectiveCurrentStep: 1 | 2 | 3 | 4 | 5 = formState.isDomainIntroActive
    ? 1
    : (formState.activeStudioStep ?? 2)
  const prevEffectiveStepRef = useRef<1 | 2 | 3 | 4 | 5>(effectiveCurrentStep)
  useEffect(() => {
    const prevStep = prevEffectiveStepRef.current
    if (prevStep === effectiveCurrentStep) return
    prevEffectiveStepRef.current = effectiveCurrentStep
    // 단계를 잇달아 누르면 앞서 누른 단계의 보고가 늦게 온다 — 주소에 다시 쌓지 않는다
    const pendingUrlStep = pendingUrlStepRef.current
    if (
      pendingUrlStep?.source === 'page' &&
      pendingUrlStep.step !== effectiveCurrentStep
    ) {
      return
    }
    lastAppliedUrlStepRef.current = effectiveCurrentStep
    syncStepToUrl(effectiveCurrentStep, false, 'form')
  }, [effectiveCurrentStep, syncStepToUrl])

  const navigateBack = useCallback(() => {
    isDirtyRef.current = false
    setIsDirty(false)
    const originFrom = initialRouteStateRef.current?.from ?? routeState?.from
    const targetListUrl =
      originFrom && /^\/events\/?(\?|$)/.test(originFrom)
        ? originFrom
        : pathKeys.events.root()
    navigate(targetListUrl)
  }, [navigate, routeState?.from])

  const handleBackClick = useCallback(async () => {
    if (formState.isSubmitting) return
    if (
      isDirtyRef.current &&
      !(await confirm({ title: '확인', message: CREATE_LEAVE_MESSAGE }))
    ) {
      return
    }
    navigateBack()
  }, [formState.isSubmitting, navigateBack])

  const handleDomainIntroChange = useCallback(
    (
      active: boolean,
      nextDomain?: EventDomainKey | '',
      nextEventType?: EventTypeKey | null,
      nextContentStep?: 3 | 4,
    ) => {
      setFormState((prev) => ({
        ...prev,
        isDomainIntroActive: active,
        ...(nextContentStep !== undefined && {
          activeContentStep: nextContentStep,
        }),
        ...(active ? {} : { activeStudioStep: prev.activeStudioStep ?? 2 }),
        ...(nextDomain !== undefined && { selectedDomain: nextDomain }),
        ...(nextEventType !== undefined && {
          selectedEventType: nextEventType,
        }),
      }))
    },
    [],
  )

  const scrollWorkspaceToTop = useCallback(() => {
    const appContent = document.getElementById('app-content')
    if (appContent && typeof appContent.scrollTo === 'function') {
      appContent.scrollTo({ top: 0 })
    }
  }, [])

  const goToStudioStep = useCallback(
    (step: 2 | 3 | 4 | 5) => {
      lastAppliedUrlStepRef.current = step
      syncStepToUrl(step, false)
      formRef.current?.goToStudioStep?.(step)
    },
    [syncStepToUrl],
  )

  const openIntroStep = useCallback(
    (subStep: 1 | 2 = 1) => {
      lastAppliedUrlStepRef.current = 1
      syncStepToUrl(1, false)
      formRef.current?.openDomainIntro?.(subStep)
      scrollWorkspaceToTop()
    },
    [scrollWorkspaceToTop, syncStepToUrl],
  )

  const focusFirstMissingField = useCallback(() => {
    const errText = formState.firstError ?? ''
    if (formState.isDomainIntroActive) {
      return
    }
    if (errText.includes('분야')) {
      openIntroStep(1)
      return
    }
    const needsStepSwitch = (formState.activeStudioStep ?? 2) !== 2
    if (needsStepSwitch) {
      goToStudioStep(2)
    }
    const runFocus = () => {
      if (errText.includes('사건명')) {
        const titleInputEl = document.getElementById('event-form-title')
        titleInputEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
        titleInputEl?.focus()
        return
      }
      const isEndDateError = errText.includes('종료')
      const dateCol = isEndDateError
        ? (document.getElementById('event-form-end-date') ??
            document.getElementById('event-form-start-date'))
        : document.getElementById('event-form-start-date')
      const dateInput = dateCol?.querySelector<HTMLElement>('input')
      if (dateInput) {
        dateInput.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
        dateInput.focus()
        return
      }
      document
        .getElementById('event-form-group-basic')
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
    if (needsStepSwitch) {
      window.setTimeout(runFocus, 60)
    } else {
      runFocus()
    }
  }, [
    formState.activeStudioStep,
    formState.firstError,
    formState.isDomainIntroActive,
    goToStudioStep,
    openIntroStep,
  ])

  /**
   * 저장 요청 진입점 — 필수 항목이 비어 있으면 해당 입력 칸으로 바로 이동시키고,
   * 미해결 AI 후보가 남아 있으면 증발 방지 확인 시트를 먼저 열어 선택하게 한다.
   */
  const requestSave = useCallback(
    (continueAfter: boolean) => {
      if (
        formState.isSubmitting ||
        formState.isLoading ||
        batchSavingBeforeSubmit
      ) {
        return
      }
      if (!formState.isValid) {
        notify.info(formState.firstError ?? '필수 항목을 입력해 주세요.')
        // 알림은 곧 사라진다 — 빠진 칸 아래에도 이유를 남긴다
        formRef.current?.showErrors?.()
        focusFirstMissingField()
        return
      }
      continueAfterSaveRef.current = continueAfter
      if ((formState.aiPendingCount ?? 0) > 0) {
        setPendingSaveGuardOpen(true)
        return
      }
      void formRef.current?.submit()
    },
    [
      batchSavingBeforeSubmit,
      focusFirstMissingField,
      formState.aiPendingCount,
      formState.firstError,
      formState.isLoading,
      formState.isSubmitting,
      formState.isValid,
    ],
  )

  const handleSaveWithBatchCreate = useCallback(async () => {
    if (batchSavingBeforeSubmit) return
    setBatchSavingBeforeSubmit(true)
    setBatchSaveProgress(null)
    try {
      await formRef.current?.batchCreateReadyCandidates?.({
        onProgress: (completed, total) => {
          setBatchSaveProgress({ completed, total })
        },
      })
      setPendingSaveGuardOpen(false)
      autoSubmitNextCommitRef.current = true
    } finally {
      setBatchSavingBeforeSubmit(false)
      setBatchSaveProgress(null)
    }
  }, [batchSavingBeforeSubmit])

  const handleReviewPendingBeforeSave = useCallback(() => {
    setPendingSaveGuardOpen(false)
    formRef.current?.openAiAssist?.()
    const byStep = formState.aiPendingByStep
    if ((byStep?.step3Countries ?? 0) > 0) {
      goToStudioStep(3)
    } else if ((byStep?.step4Actors ?? 0) > 0 && (formState.hasActorsStep ?? true)) {
      goToStudioStep(4)
    } else if ((byStep?.step5Context ?? 0) > 0) {
      goToStudioStep(5)
    }
  }, [formState.aiPendingByStep, formState.hasActorsStep, goToStudioStep])

  const handleSaveIgnoringPending = useCallback(() => {
    setPendingSaveGuardOpen(false)
    void formRef.current?.submit()
  }, [])

  const handleResetForm = useCallback(async () => {
    if (formState.isSubmitting || !isDirtyRef.current) return
    const confirmed = await confirm({
      title: '입력 초기화',
      message: RESET_CONFIRM_MESSAGE,
    })
    if (!confirmed) return
    formRef.current?.reset()
    scrollWorkspaceToTop()
  }, [formState.isSubmitting, scrollWorkspaceToTop])

  const invalidateEventLists = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: eventKeys.lists() })
    void queryClient.invalidateQueries({ queryKey: eventKeys.count() })
    void queryClient.invalidateQueries({ queryKey: ['event-series'] })
    void queryClient.invalidateQueries({ queryKey: ['organizations'] })
  }, [queryClient])

  const handleSaved = useCallback(
    (createdId: string) => {
      isDirtyRef.current = false
      setIsDirty(false)
      setPendingSaveGuardOpen(false)
      invalidateEventLists()
      setQueuedNextTitle(
        formRef.current?.getQueuedNextRelatedTitle?.() ?? null,
      )
      if (continueAfterSaveRef.current) {
        continueAfterSaveRef.current = false
        formRef.current?.reset({
          keepCategory: true,
          keepRelatedCountries: true,
        })
        goToStudioStep(2)
        document.getElementById('event-form-title')?.focus()
        return
      }
      setSavedEventId(createdId)
    },
    [goToStudioStep, invalidateEventLists],
  )

  useEffect(() => {
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.defaultPrevented || savedEventId !== null) return

      if (keyEvent.key === 'Escape' && pendingSaveGuardOpen) {
        keyEvent.preventDefault()
        setPendingSaveGuardOpen(false)
        return
      }

      // Alt + ← / → : 스텝 간 빠른 키보드 전환
      if (
        keyEvent.altKey &&
        !keyEvent.metaKey &&
        !keyEvent.ctrlKey &&
        !formState.isDomainIntroActive &&
        (keyEvent.key === 'ArrowLeft' || keyEvent.key === 'ArrowRight')
      ) {
        const orderedSteps: Array<2 | 3 | 4 | 5> = (formState.hasActorsStep ?? true)
          ? [2, 3, 4, 5]
          : [2, 3, 5]
        const currentIndex = orderedSteps.indexOf(
          formState.activeStudioStep ?? 2,
        )
        if (currentIndex !== -1) {
          const nextIndex =
            keyEvent.key === 'ArrowRight'
              ? currentIndex + 1
              : currentIndex - 1
          const targetStep = orderedSteps[nextIndex]
          if (targetStep) {
            keyEvent.preventDefault()
            goToStudioStep(targetStep)
          }
        }
        return
      }

      if (
        !(keyEvent.metaKey || keyEvent.ctrlKey) ||
        keyEvent.key !== 'Enter' ||
        formState.isDomainIntroActive
      ) {
        return
      }
      const targetEl = keyEvent.target as HTMLElement | null
      if (targetEl?.closest('[role="dialog"]')) return
      if (targetEl?.closest('[role="alertdialog"]')) return
      if (targetEl?.closest('[aria-label="AI 초안 및 미등록 항목 확인 사이드바"]')) {
        return
      }
      keyEvent.preventDefault()
      requestSave(Boolean(keyEvent.shiftKey))
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    formState.activeStudioStep,
    formState.hasActorsStep,
    formState.isDomainIntroActive,
    goToStudioStep,
    pendingSaveGuardOpen,
    requestSave,
    savedEventId,
  ])

  const handleViewDetail = useCallback(() => {
    const targetId = savedEventId
    setSavedEventId(null)
    if (targetId) {
      navigate(pathKeys.events.detail(targetId), { viewTransition: true })
    }
  }, [navigate, savedEventId])

  const handleViewDetailWithAi = useCallback(
    (mode: 'narrative' | 'gap-fill') => {
      const targetId = savedEventId
      setSavedEventId(null)
      if (targetId) {
        navigate(`${pathKeys.events.detail(targetId)}?ai=${mode}`, {
          viewTransition: true,
        })
      }
    },
    [navigate, savedEventId],
  )

  const activeParentContext = useMemo(() => {
    const parentId = formState.parentEventId ?? resolvedInitialParent?.id
    const parentTitle =
      formState.parentEventTitle ?? resolvedInitialParent?.title
    if (!parentId || !parentTitle) return null
    return { id: parentId, title: parentTitle }
  }, [
    formState.parentEventId,
    formState.parentEventTitle,
    resolvedInitialParent?.id,
    resolvedInitialParent?.title,
  ])

  const handleReturnToParent = useCallback(() => {
    setSavedEventId(null)
    if (!activeParentContext) return
    isDirtyRef.current = false
    setIsDirty(false)
    navigate(`${pathKeys.events.detail(activeParentContext.id)}#narrative`, {
      viewTransition: true,
    })
  }, [activeParentContext, navigate])
  const handleRegisterAnother = useCallback(() => {
    setSavedEventId(null)
    setQueuedNextTitle(null)
    formRef.current?.reset({ keepCategory: true, keepRelatedCountries: true })
    goToStudioStep(2)
    document.getElementById('event-form-title')?.focus()
  }, [goToStudioStep])

  const busy =
    formState.isSubmitting || formState.isLoading || batchSavingBeforeSubmit
  const missingCount = formState.missingCount ?? 3
  const isStageIntro = Boolean(formState.isDomainIntroActive)
  const currentIntroStep = formState.activeIntroSubStep ?? 1
  const activeStudioStep = formState.activeStudioStep ?? 2
  const hasActorsStep = formState.hasActorsStep ?? true
  const actorsStepLabel = formState.actorsStepLabel ?? '진영 · 인물'

  const activeDomainDef =
    formState.selectedDomain && isEventDomainKey(formState.selectedDomain)
      ? EVENT_DOMAINS[formState.selectedDomain]
      : null
  const activeSubtypeLabel =
    formState.selectedEventType && isEventTypeKey(formState.selectedEventType)
      ? EVENT_TYPES[formState.selectedEventType].label
      : null
  const ActiveDomainIcon = activeDomainDef?.Icon ?? null

  const aiPendingCount = formState.aiPendingCount ?? 0
  const aiBatchReadyCount = formState.aiBatchReadyCount ?? 0
  const pendingStep3 = formState.aiPendingByStep?.step3Countries ?? 0
  const pendingStep4 = formState.aiPendingByStep?.step4Actors ?? 0
  const pendingStep5 = formState.aiPendingByStep?.step5Context ?? 0
  const contextStepDisplayNum = hasActorsStep ? 5 : 4

  const pendingBreakdownParts = [
    pendingStep3 > 0 ? `참여국 ${pendingStep3}건` : null,
    pendingStep4 > 0 ? `${actorsStepLabel} ${pendingStep4}건` : null,
    pendingStep5 > 0 ? `연관 사건 ${pendingStep5}건` : null,
  ].filter(Boolean)

  return (
    <PageShell>
      <TopBar>
        <TopBarInner>
          <TopBarLeft>
            <BackBtn
              type="button"
              onClick={() => {
                void handleBackClick()
              }}
              aria-label="사건 목록으로 이동"
              title="작성을 닫고 사건 목록으로 이동합니다"
            >
              <FiArrowLeft size={15} aria-hidden="true" />
              <span>사건 목록</span>
            </BackBtn>
            {/* 이름을 적으면 지면 제목이 그 사건이 된다 — 단계마다 되풀이하던 요약 줄을 대신한다 */}
            <PageTitle title={!isStageIntro && formState.titleText ? formState.titleText : undefined}>
              {!isStageIntro && formState.titleText ? `‘${formState.titleText}’ 등록` : '새 사건 등록'}
            </PageTitle>

            {formState.parentEventTitle && (
              <ContextPill
                type="button"
                onClick={() => goToStudioStep(5)}
                title={`상위 사건 '${formState.parentEventTitle}'${formState.parentPhaseTitle ? ` (${formState.parentPhaseTitle})` : ''}의 하위 사건으로 등록합니다`}
              >
                ↳ {formState.parentEventTitle}
                {formState.parentPhaseTitle
                  ? ` › ${formState.parentPhaseTitle}`
                  : ''}{' '}
                하위
              </ContextPill>
            )}
            {(formState.relatedEventsCount ?? 0) > 0 && (
              <ContextPill type="button" onClick={() => goToStudioStep(5)}>
                ⇄ 연관 {formState.relatedEventsCount}건
              </ContextPill>
            )}
          </TopBarLeft>

          <StepSwitchNav aria-label="등록 단계 전환">
            {isStageIntro ? (
              <>
                <StepSwitchPill
                  type="button"
                  $active={currentIntroStep === 1}
                  disabled={currentIntroStep === 1 || busy}
                  onClick={() => openIntroStep(1)}
                >
                  <span>1 분야 선택</span>
                </StepSwitchPill>
                <StepSwitchPill
                  type="button"
                  $active={currentIntroStep === 2}
                  disabled={
                    currentIntroStep === 2 ||
                    (!formState.activeIntroDomain && !activeDomainDef) ||
                    busy
                  }
                  onClick={() => openIntroStep(2)}
                >
                  <span>2 세부 유형</span>
                </StepSwitchPill>
                {(activeDomainDef || isDirty) && (
                  <StepSwitchPill
                    type="button"
                    $active={false}
                    disabled={busy}
                    onClick={() => goToStudioStep(2)}
                  >
                    <span>작성으로 돌아가기 →</span>
                  </StepSwitchPill>
                )}
              </>
            ) : (
              <>
                <StepSwitchPill
                  type="button"
                  $active={false}
                  onClick={() => openIntroStep(1)}
                  title={`${activeSubtypeLabel ? `${activeDomainDef?.label} › ${activeSubtypeLabel} — ` : ''}작성 중인 내용을 유지한 채 분야·세부 유형을 바꿉니다`}
                >
                  {ActiveDomainIcon && (
                    <ActiveDomainIcon size={12} aria-hidden="true" />
                  )}
                  <span>
                    1.{' '}
                    {activeDomainDef
                      ? activeDomainDef.label
                      : '분야'}
                  </span>
                  {activeDomainDef && <PillBadge $done>✓</PillBadge>}
                </StepSwitchPill>

                <StepSwitchPill
                  type="button"
                  $active={activeStudioStep === 2}
                  aria-current={activeStudioStep === 2 ? 'step' : undefined}
                  onClick={() => goToStudioStep(2)}
                  title="필수 항목(사건명·기간·한 줄 개요) 단계입니다 (Alt+←/→)"
                >
                  <span>2. 기본 정보</span>
                  {formState.isValid && <PillBadge $done>✓</PillBadge>}
                </StepSwitchPill>

                <StepSwitchPill
                  type="button"
                  $active={activeStudioStep === 3}
                  aria-current={activeStudioStep === 3 ? 'step' : undefined}
                  onClick={() => goToStudioStep(3)}
                  title="참여 국가 및 국가별 역할을 지정하는 단계입니다 (Alt+←/→)"
                >
                  <span>3. 참여 국가</span>
                  {(formState.participantsSectionCount ?? 0) > 0 && (
                    <PillBadge>{formState.participantsSectionCount}</PillBadge>
                  )}
                  {pendingStep3 > 0 && (
                    <StepPendingDot role="img" aria-label={`확인할 것 ${pendingStep3}건`} />
                  )}
                </StepSwitchPill>

                {hasActorsStep && (
                  <StepSwitchPill
                    type="button"
                    $active={activeStudioStep === 4}
                    aria-current={activeStudioStep === 4 ? 'step' : undefined}
                    onClick={() => goToStudioStep(4)}
                    title={`${actorsStepLabel}을(를) 지정하는 선택 단계입니다 (Alt+←/→)`}
                  >
                    <span>4. {actorsStepLabel}</span>
                    {(formState.recordsSectionCount ?? 0) > 0 && (
                      <PillBadge>{formState.recordsSectionCount}</PillBadge>
                    )}
                    {pendingStep4 > 0 && (
                      <StepPendingDot role="img" aria-label={`확인할 것 ${pendingStep4}건`} />
                    )}
                  </StepSwitchPill>
                )}

                <StepSwitchPill
                  type="button"
                  $active={activeStudioStep === 5}
                  aria-current={activeStudioStep === 5 ? 'step' : undefined}
                  onClick={() => goToStudioStep(5)}
                  title="상위·연관 사건, 발생 장소, 키워드, 대표 표지 이미지를 설정하는 선택 단계입니다 (Alt+←/→)"
                >
                  <span>{contextStepDisplayNum}. 맥락 · 위치</span>
                  {(formState.contextSectionCount ?? 0) > 0 && (
                    <PillBadge>{formState.contextSectionCount}</PillBadge>
                  )}
                  {pendingStep5 > 0 && (
                    <StepPendingDot role="img" aria-label={`확인할 것 ${pendingStep5}건`} />
                  )}
                </StepSwitchPill>
              </>
            )}
          </StepSwitchNav>

          <TopBarRight>
            {Boolean(formState.draftSavedAt) && (
              <AutoSaveBadge role="status" aria-label="임시 자동 저장됨" title="임시 자동 저장됨">
                <AutoSaveDot aria-hidden="true" />
                <span>자동 저장됨</span>
              </AutoSaveBadge>
            )}

            <AiTogglePillBtn
              type="button"
              $active={Boolean(formState.isAiAssistOpen)}
              aria-pressed={Boolean(formState.isAiAssistOpen)}
              onClick={() => formRef.current?.toggleAiAssist?.()}
              title="AI 도우미 열기·닫기"
            >
              <LuSparkles size={13.5} aria-hidden="true" />
              <span>
                {formState.isAiAssistLoading ? '작성 중…' : 'AI 도우미'}
              </span>
              {aiPendingCount > 0 && (
                <AiPendingBadge aria-label={`확인할 것 ${aiPendingCount}건`}>{aiPendingCount}</AiPendingBadge>
              )}
            </AiTogglePillBtn>

            {!isStageIntro && (
              <>
                <GhostActionBtn
                  type="button"
                  disabled={!isDirty || busy}
                  onClick={() => {
                    void handleResetForm()
                  }}
                  title="작성 중인 내용 초기화"
                  aria-label="초기화"
                >
                  <FiRotateCcw size={13} aria-hidden="true" />
                  <span>초기화</span>
                </GhostActionBtn>
                <SecondarySaveBtn
                  type="button"
                  disabled={busy}
                  $incomplete={!formState.isValid}
                  title={
                    !formState.isValid
                      ? `클릭하면 미입력 필수 항목으로 이동합니다 (${formState.firstError ?? '필수 항목 확인'})`
                      : '저장 후 같은 분야·참여국으로 다음 사건을 바로 이어 등록합니다 (⇧⌘↵)'
                  }
                  onClick={() => requestSave(true)}
                >
                  등록 후 계속
                </SecondarySaveBtn>
                <PrimarySaveBtn
                  type="button"
                  disabled={busy}
                  $incomplete={!formState.isValid}
                  title={
                    !formState.isValid
                      ? `클릭하면 미입력 필수 항목으로 이동합니다 (${formState.firstError ?? '필수 항목 확인'})`
                      : '어느 스텝에서든 즉시 사건 저장 (⌘↵)'
                  }
                  onClick={() => requestSave(false)}
                >
                  <span>
                    {batchSavingBeforeSubmit
                      ? batchSaveProgress && batchSaveProgress.total > 0
                        ? `새 자료 등록 중 (${batchSaveProgress.completed}/${batchSaveProgress.total})…`
                        : '새 자료 등록 중…'
                      : formState.isSubmitting
                        ? '등록 중…'
                        : '사건 등록'}
                  </span>
                  {!formState.isValid && (
                    <ProgressChip aria-hidden="true">
                      {Math.max(0, 3 - missingCount)}/3
                    </ProgressChip>
                  )}
                </PrimarySaveBtn>
              </>
            )}
          </TopBarRight>
        </TopBarInner>

        {pendingSaveGuardOpen && aiPendingCount > 0 && (
          <SaveGuardBar
            role="alertdialog"
            aria-label="미등록 AI 후보 저장 확인"
          >
            <SaveGuardCopy>
              <strong>
                AI가 찾은 자료 {aiPendingCount}건이 아직 등록되지 않았습니다
              </strong>
              <span>
                ({pendingBreakdownParts.join(' · ')}) — 그대로 저장하면 이 사건에는 들어가지 않습니다.
              </span>
            </SaveGuardCopy>
            <SaveGuardActions>
              {aiBatchReadyCount > 0 && (
                <GuardPrimaryBtn
                  type="button"
                  disabled={batchSavingBeforeSubmit}
                  onClick={() => {
                    void handleSaveWithBatchCreate()
                  }}
                >
                  <FiZap size={12.5} aria-hidden="true" />
                  <span>
                    {batchSavingBeforeSubmit
                      ? batchSaveProgress && batchSaveProgress.total > 0
                        ? `등록하고 저장 중 (${batchSaveProgress.completed}/${batchSaveProgress.total})…`
                        : '등록하고 저장 중…'
                      : `새 자료 ${aiBatchReadyCount}건도 등록하고 저장`}
                  </span>
                </GuardPrimaryBtn>
              )}
              <GuardSecondaryBtn
                type="button"
                disabled={batchSavingBeforeSubmit}
                onClick={handleReviewPendingBeforeSave}
              >
                먼저 확인하기
              </GuardSecondaryBtn>
              <GuardSecondaryBtn
                type="button"
                disabled={batchSavingBeforeSubmit}
                onClick={handleSaveIgnoringPending}
              >
                건너뛰고 사건만 저장
              </GuardSecondaryBtn>
              <GuardCancelTextBtn
                type="button"
                disabled={batchSavingBeforeSubmit}
                onClick={() => setPendingSaveGuardOpen(false)}
              >
                취소
              </GuardCancelTextBtn>
            </SaveGuardActions>
          </SaveGuardBar>
        )}
      </TopBar>

      <WorkspaceBody>
        <EventBasicForm
          formRef={formRef}
          aiSidebarMode
          enableDomainIntro
          hideInlineStepNav
          onDomainIntroChange={handleDomainIntroChange}
          initialAiPromptSeed={queryPromptSeed}
          initialStudioStep={
            urlStep !== null && urlStep !== 1 ? urlStep : undefined
          }
          autoRestoreDraftOnMount={
            handoffFromModal || Boolean(urlStep !== null && urlStep >= 2)
          }
          initialParent={resolvedInitialParent}
          initialDomain={resolvedInitialDomain}
          initialEventType={resolvedInitialType}
          initialCountries={resolvedInitialCountries}
          initialRelatedEvents={routeState?.initialRelatedEvents}
          initialSeriesPrefill={routeState?.initialSeriesPrefill}
          layoutMode="single"
          onDirtyChange={handleDirtyChange}
          onStateChange={setFormState}
          onSaved={handleSaved}
          notifyOnLoad={false}
        />
      </WorkspaceBody>

      <EventSavedDialog
        eventId={savedEventId}
        isEditMode={false}
        queuedNextTitle={queuedNextTitle}
        onViewDetail={handleViewDetail}
        onViewDetailWithAi={handleViewDetailWithAi}
        onRegisterAnother={handleRegisterAnother}
        parentContext={activeParentContext}
        onReturnToParent={activeParentContext ? handleReturnToParent : undefined}
        onClose={navigateBack}
      />
    </PageShell>
  )
}

const PageShell = styled.div`
  width: 100%;
  min-height: 100vh;
  background: ${({ theme }) => theme.colors.background.primary};
  display: flex;
  flex-direction: column;
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 20;
  width: 100%;
  box-sizing: border-box;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(18, 20, 24, 0.92)'
      : 'rgba(255, 255, 255, 0.92)'};
  backdrop-filter: blur(10px);
  container: event-topbar / inline-size;
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.08)'};
`

const TopBarLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

const BackBtn = styled.button`
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.12)'};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.04)'};
  }
`

const PageTitle = styled.h1`
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ContextPill = styled.button`
  height: 25px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.1)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(15, 23, 42, 0.03)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
`

const StepSwitchNav = styled.nav`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  padding: 3px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.055)'};
`

const StepSwitchPill = styled.button<{ $active: boolean }>`
  position: relative;
  height: 29px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#262932'
        : '#ffffff'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    cursor: default;
    opacity: ${({ $active }) => ($active ? 1 : 0.45)};
  }
`

const PillBadge = styled.span<{ $done?: boolean }>`
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  background: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(16, 185, 129, 0.14)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.09)'};
  color: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : theme.colors.text.primary};
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
`

/** 확인할 것이 남은 단계 — 글자 배지는 단계 줄을 넓혀 가운데에서 밀어내므로 점만 얹는다 */
const StepPendingDot = styled.span`
  position: absolute;
  top: 3px;
  right: 4px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f59e0b;
`

const TopBarRight = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const AutoSaveBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const AutoSaveDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
`

const AiTogglePillBtn = styled.button<{ $active: boolean }>`
  position: relative;
  height: 33px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(167, 139, 250, 0.45)'
          : 'rgba(124, 58, 237, 0.35)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.14)'
          : 'rgba(15, 23, 42, 0.12)'};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(139, 92, 246, 0.16)'
        : 'rgba(124, 58, 237, 0.08)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#ddd6fe'
        : '#5b21b6'
      : theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
`

const AiPendingBadge = styled.span`
  position: absolute;
  top: -6px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  box-sizing: border-box;
  justify-content: center;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#e5e7eb' : '#111827'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#111827' : '#ffffff')};
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
`

const GhostActionBtn = styled.button`
  height: 34px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

const TopBarInner = styled.div`
  width: 100%;
  box-sizing: border-box;
  padding: 10px 24px;
  /* 양옆 칸이 같은 폭이라 단계 내비가 제목 길이와 상관없이 늘 가운데 선다 */
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(max-content, 1fr);
  grid-template-areas: 'left nav right';
  align-items: center;
  gap: 10px 14px;

  ${TopBarLeft} {
    grid-area: left;
    min-width: 0;
    flex-wrap: nowrap;
  }
  ${TopBarLeft} > button {
    flex: none;
    white-space: nowrap;
  }
  ${StepSwitchNav} {
    grid-area: nav;
    justify-self: center;
  }
  ${TopBarRight} {
    grid-area: right;
    justify-self: end;
  }
  ${TopBarRight} > button {
    white-space: nowrap;
  }

  @container event-topbar (max-width: 1320px) {
    padding: 10px 16px;
    column-gap: 10px;

    ${AutoSaveBadge} > span:last-child,
    ${GhostActionBtn} > span {
      display: none;
    }
    ${StepSwitchNav} > button {
      padding: 0 10px;
    }
    ${TopBarRight} {
      gap: 6px;
    }
    ${TopBarRight} > button {
      padding: 0 11px;
    }
  }

  /* 한 줄에 못 서는 폭 — 제목·단추가 윗줄, 단계 내비가 아랫줄 가운데 */
  @container event-topbar (max-width: 1160px) {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'left right'
      'nav nav';
  }

  @media (max-width: 768px) {
    && {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'left'
        'nav'
        'right';
    }
    ${StepSwitchNav} {
      justify-content: center;
      border-radius: 18px;
    }
    ${TopBarRight} {
      width: 100%;
    }
    ${TopBarRight} > button:last-child {
      flex: 1;
      justify-content: center;
    }
  }
`

const SecondarySaveBtn = styled.button<{ $incomplete?: boolean }>`
  height: 34px;
  padding: 0 13px;
  border-radius: 9px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.14)'};
  background: transparent;
  color: ${({ theme, $incomplete }) =>
    $incomplete ? theme.colors.text.secondary : theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.04)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

const PrimarySaveBtn = styled.button<{ $incomplete?: boolean }>`
  height: 34px;
  padding: 0 15px;
  border-radius: 9px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#f3f4f6' : '#111827'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#111827' : '#ffffff')};
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  opacity: ${({ $incomplete }) => ($incomplete ? 0.72 : 1)};
  cursor: pointer;
  transition: opacity 0.14s ease;

  &:hover:not(:disabled) {
    opacity: 1;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const ProgressChip = styled.span`
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(17, 24, 39, 0.16)'
      : 'rgba(255, 255, 255, 0.2)'};
`

const SaveGuardBar = styled.div`
  margin: 0 24px 12px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.14)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1c1f26' : '#f8fafc'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 16px;
  flex-wrap: wrap;

  @media (max-width: 768px) {
    margin: 0 16px 12px;
  }
`

const SaveGuardCopy = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  font-size: 12.5px;

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    color: ${({ theme }) => theme.colors.text.secondary};
    font-size: 12px;
  }
`

const SaveGuardActions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`

const GuardPrimaryBtn = styled.button`
  height: 31px;
  padding: 0 13px;
  border-radius: 8px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#f3f4f6' : '#111827'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#111827' : '#ffffff')};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const GuardSecondaryBtn = styled.button`
  height: 31px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.14)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'transparent' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.04)'};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const GuardCancelTextBtn = styled.button`
  height: 31px;
  padding: 0 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const WorkspaceBody = styled.main`
  width: 100%;
  max-width: 1556px;
  margin: 0 auto;
  padding: 24px 28px 80px;
  box-sizing: border-box;
  flex: 1;

  @media (max-width: 768px) {
    padding: 16px 16px 64px;
  }
`
