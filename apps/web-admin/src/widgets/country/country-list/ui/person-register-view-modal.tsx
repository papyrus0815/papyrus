/**
 * 인물 등록·수정 — 단계 로직은 `PersonRegisterWizard` 한 벌이고, 겉모양만 셋이다.
 *   - 페이지(`surface="page"`, person-edit.page) — 인물 목록·상세의 '등록'·'수정'. 주소가 있어 새로고침해도 이어진다
 *   - 전체 모달(PersonRegisterViewModal) — 사건·가족·인간관계 화면에서 등록한 인물을 바로 이을 때
 *   - 빠른 등록 모달(`mode="quick"`) — 1단계(이름·국적·성별)만. '자세히 쓰기'가 쓰던 내용 그대로 페이지로 넘긴다
 *
 * **단계형 — 한 단계에 한 주제, 한 열**(2026-12-30: 좌우 2단 분할을 걷고 주제별로 나눴다. 같은 날 '이름·약력'은 '기본'에 합쳤다).
 * 모달은 왼쪽 단계 목록과 푸터로, 페이지는 사건 등록 페이지처럼 위쪽 단계 알약과 양옆 이전/다음으로 오간다.
 *   1. 기본 — 사진·이름·국적·성별(필수 3칸이 전부 여기) + 원어·뜻·별칭 + 약력(선택). 빠른 등록엔 필수 칸만 보인다
 *   2. 생몰 — 생몰일·사망 유형·출생지·사망지·묘소
 *   3. 소속 — 가문·종교·국가 소속
 *   4. 가족 — 부모·배우자 → 여기서 '인물 등록'. 필수 칸이 1단계에만 있어 1~3단계에서도 '지금 등록'으로 끝낼 수 있다
 *   5. 재위·재임 — 저장된 인물에 직위 보유 기록(선택). 인물 id가 있어야 해 저장 뒤에 온다
 *   6. 경력·학력 — 학력·경력·수상(선택)
 *   7. 인간관계 — 저장된 인물과 다른 인물의 관계(선택)
 * 신규는 저장 뒤 1~4단계로 돌아가지 않는다(고치려면 상세에서 수정). 수정 모드는 잠긴 단계 없이 오가고,
 * 1~4단계에서 고친 내용은 '수정 완료'로, 5~7단계 기록은 추가·수정할 때마다 그 자리에서 저장된다.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { FiArrowLeft, FiArrowRight, FiRotateCcw } from 'react-icons/fi'
import {
  LuCheck,
  LuCrown,
  LuGraduationCap,
  LuHeartHandshake,
  LuHourglass,
  LuIdCard,
  LuLandmark,
  LuUsers,
} from 'react-icons/lu'
import { useLocation, useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { invalidatePersonCaches } from '@/entities/person/api'
import type {
  PersonFormAssistRelationship,
  PersonFormAssistTenure,
} from '@/shared/api/ai-copilot'
import { personKeys } from '@/entities/person/query-keys'
import { personCareerApi } from '@/shared/api/person-career'
import { getHumanRelationships } from '@/shared/api/person-human-relationships'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { type ReturnToState, pathKeys } from '@/shared/router'
import { AiAssistHeaderButton } from '@/shared/ui/ai-form-assist-bar'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import {
  PERSON_ERROR_STEP,
  PERSON_FORM_LAST_STEP,
  type PersonRegisterCreatedSummary,
  type PersonRegisterFormState,
  type PersonRegisterHandoff,
  PersonRegisterView,
  type PersonRegisterViewHandle,
  type PersonRegisterViewProps,
  type PersonRegisterWizardStep,
} from '@/shared/ui/person-register-modal/person-register-view'
import { PersonTenureStep } from '@/shared/ui/person-register-modal/person-tenure-step'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  FooterStepDot,
  FooterStepDots,
  ProgressCount,
  ProgressPrimaryBtn,
  WizardFooterStepBtn,
  WizardPrimaryNextBtn,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import {
  PersonRegisterModalCancelBtn,
  PersonRegisterModalFormScroll,
  PersonRegisterModalPrimaryBtn,
  PersonRegisterModalStickyFooter,
  WORKSPACE_REGISTER_MODAL_SIZE,
} from '@/shared/ui/register-modal-shell/register-modal-shell'
import { PersonCareerStep } from '@/widgets/person/person-career-step/person-career-step'
import {
  PersonRelationshipStep,
  personRelationshipsQueryKey,
} from '@/widgets/person/person-relationship-step/person-relationship-step'

import {
  PageAutoSave,
  PageBackBtn,
  PageBottomNav,
  PageGhostBtn,
  PagePrimaryBtn,
  PageProgressChip,
  PageScroll,
  PageSecondaryBtn,
  PageShell,
  PageSideNav,
  PageSideStepBtn,
  PageStepBadge,
  PageStepColumn,
  PageStepNav,
  PageStepPill,
  PageTitle,
  PageTopBar,
  PageTopBarInner,
  PageTopBarLeft,
  PageTopBarRight,
} from './person-register-page.styles'

const CREATE_LEAVE_MESSAGE =
  '작성 중인 내용은 임시 저장되어 다음에 이어 쓸 수 있습니다. 창을 닫으시겠습니까?'
const EDIT_LEAVE_MESSAGE = '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?'
const RESET_CONFIRM_MESSAGE =
  '작성 중인 내용을 모두 지우고 처음 상태로 되돌리시겠습니까?'

/** 단계 목록 — 아이콘·색은 본문 섹션 머리(FormGroupIcon)와 같다 */
const WIZARD_STEPS: ReadonlyArray<{
  step: PersonRegisterWizardStep
  label: string
  hint: string
  tone: string
  Icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>
}> = [
  {
    step: 1,
    label: '기본',
    hint: '이름·국적·별칭·약력',
    tone: '#6366f1',
    Icon: LuIdCard,
  },
  {
    step: 2,
    label: '생몰',
    hint: '생몰일·출생지·사망지',
    tone: '#d97706',
    Icon: LuHourglass,
  },
  {
    step: 3,
    label: '소속',
    hint: '가문·종교·국가',
    tone: '#0284c7',
    Icon: LuLandmark,
  },
  {
    step: 4,
    label: '가족',
    hint: '부모·배우자',
    tone: '#e11d48',
    Icon: LuUsers,
  },
  {
    step: 5,
    label: '재위·재임',
    hint: '군주·공직 기간',
    tone: '#ca8a04',
    Icon: LuCrown,
  },
  {
    step: 6,
    label: '경력·학력',
    hint: '학교·직장·수상',
    tone: '#2563eb',
    Icon: LuGraduationCap,
  },
  {
    step: 7,
    label: '인간관계',
    hint: '스승·동료·정적',
    tone: '#0d9488',
    Icon: LuHeartHandshake,
  },
]

/** 저장 뒤 단계(재위·재임·경력·인간관계) — 인물 폼은 숨기고 기록 목록을 보여 준다 */
const isAfterSaveStepNumber = (step: PersonRegisterWizardStep) =>
  step > PERSON_FORM_LAST_STEP

/** 필수 칸 수 — 이름·국적·성별(뷰의 missingCount와 같은 기준) */
const REQUIRED_TOTAL = 3

/** 인물 등록·수정 페이지(`/persons-timeline/create`·`/:id/edit`)로 갈 때 싣는 라우터 state */
export interface PersonRegisterRouteState extends ReturnToState {
  /** 빠른 등록에서 옮겨 온 내용 — 칸 값은 임시저장에 있고, 여기는 사진·AI 후보 */
  handoff?: PersonRegisterHandoff
  /** 방금 이 페이지에서 등록한 인물 — 저장 뒤 5~7단계를 '등록 완료' 흐름으로 보여 준다 */
  created?: PersonRegisterCreatedSummary
}

export interface PersonRegisterViewModalProps {
  isOpen: boolean
  onClose: () => void
  initialCountryId?: string | null
  onSuccess?: (personId: string) => void
  /**
   * 등록 완료 다이얼로그 "상세 보기"의 **이동 목적지**만 오버라이드.
   * 캐시 무효화·onSuccess·모달 닫기(정산)는 언제나 래퍼가 먼저 수행하므로 여기서는
   * 이동만 하면 된다 — 지면 고유의 상세 경로가 있는 호출부용.
   * 기본은 `/persons-timeline/:id`. `false`를 주면 "상세 보기" 액션 자체를 감춘다(2지 분기 유지).
   */
  onViewDetail?: ((personId: string) => void) | false
  /** 수정할 인물 ID (없으면 신규 등록) */
  editPersonId?: string | null
  /** 모달 제목 (기본: 인물 등록 / 인물 수정) */
  title?: string
  /** 수정 모드 시 헤더 서브타이틀 (편집 중인 인물 이름) */
  editPersonName?: string
  /** 신규 등록을 이미 받은 AI 인물 초안으로 채워 연다 — PersonRegisterView.initialAiDraft */
  initialAiDraft?: PersonRegisterViewProps['initialAiDraft']
  /**
   * 인물이 저장된 순간마다(완료·등록 후 계속·다른 인물 등록 모두) — onSuccess는 모달을 닫을 때
   * 마지막 인물만 알리므로, 저장한 인물을 바로 어딘가에 잇는 호출부(사건 연관 인물)는 이걸 쓴다.
   */
  onPersonCreated?: (personId: string) => void
  /**
   * `quick` — 신규 등록을 1단계(이름·국적·성별)만으로 끝내는 작은 모달. 나머지는 '자세히 쓰기'로 등록
   * 페이지에서 이어 쓴다. 수정(editPersonId)이면 무시된다.
   */
  mode?: 'full' | 'quick'
}

export function PersonRegisterViewModal(props: PersonRegisterViewModalProps) {
  return <PersonRegisterWizard {...props} />
}

export interface PersonRegisterWizardProps
  extends PersonRegisterViewModalProps {
  surface?: 'modal' | 'page'
  initialHistoricalCountryId?: string | null
  /** 단계를 바깥(페이지의 ?step=)이 쥘 때 — onStepChange와 함께 준다 */
  step?: PersonRegisterWizardStep
  onStepChange?: (step: PersonRegisterWizardStep) => void
  /** 미저장 변경 — 페이지가 이탈 경고에 쓴다 */
  onDirtyChange?: (dirty: boolean) => void
  /** 신규 저장 직후 — 있으면 같은 폼에서 5단계로 넘기는 대신 이걸 부른다(페이지는 수정 주소로 옮긴다) */
  onCreatedAdvance?: (summary: PersonRegisterCreatedSummary) => void
  /** 수정 주소로 열렸지만 방금 등록한 인물 — 5~7단계를 '등록 완료' 흐름으로 */
  justCreated?: PersonRegisterCreatedSummary | null
  /** justCreated일 때 '다른 인물 등록' */
  onRegisterAnother?: () => void
  resumeDraft?: PersonRegisterViewProps['resumeDraft']
}

export function PersonRegisterWizard({
  isOpen,
  onClose,
  initialCountryId,
  initialHistoricalCountryId,
  onSuccess,
  onViewDetail,
  editPersonId,
  title,
  editPersonName,
  initialAiDraft,
  onPersonCreated,
  mode = 'full',
  surface = 'modal',
  step: controlledStep,
  onStepChange,
  onDirtyChange,
  onCreatedAdvance,
  justCreated = null,
  onRegisterAnother,
  resumeDraft,
}: PersonRegisterWizardProps) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const isPage = surface === 'page'
  const formHandleRef = useRef<PersonRegisterViewHandle | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const isEdit = Boolean(editPersonId)
  const isQuick = mode === 'quick' && !isEdit
  const [innerStep, setInnerStep] = useState<PersonRegisterWizardStep>(1)
  const wizardStep = controlledStep ?? innerStep
  const setWizardStep = onStepChange ?? setInnerStep
  /** 신규 등록에서 저장한 인물 — 있으면 5~7단계가 열린다 */
  const [createdPerson, setCreatedPerson] =
    useState<PersonRegisterCreatedSummary | null>(null)
  /** 5~7단계가 다루는 인물 — 수정은 처음부터, 신규는 저장 뒤에 생긴다 */
  const tenurePersonId = editPersonId ?? createdPerson?.id ?? null
  const isTenureStep = wizardStep === 5 && tenurePersonId !== null
  const isCareerStep = wizardStep === 6 && tenurePersonId !== null
  const isRelationshipStep = wizardStep === 7 && tenurePersonId !== null
  /** 저장 뒤 단계(6~8) — 인물 폼은 숨기고 기록 목록을 세로로 보여 준다 */
  const isAfterSaveStep = isTenureStep || isCareerStep || isRelationshipStep
  const afterSaveSubject = isTenureStep
    ? '재위·재임은'
    : isCareerStep
      ? '학력·경력·수상은'
      : '인간관계는'

  // 5단계 배지(기록 수) — 5단계 화면과 같은 캐시 키라 요청은 한 번이다
  const { data: personTenures } = useQuery({
    queryKey: ['person-tenures', tenurePersonId],
    queryFn: () => personCareerApi.getTenuresByPersonId(tenurePersonId ?? ''),
    enabled: isOpen && tenurePersonId !== null,
  })
  const tenureCount = Array.isArray(personTenures) ? personTenures.length : 0

  // 6단계 배지(학력+경력+수상 수) — 6단계 화면과 같은 캐시 키
  const { data: personDetail } = useQuery({
    queryKey: personKeys.detailFull(tenurePersonId ?? ''),
    queryFn: () => getPersonDetailById(tenurePersonId ?? ''),
    enabled: isOpen && tenurePersonId !== null,
  })
  const careerCount =
    (personDetail?.educations?.length ?? 0) +
    (personDetail?.careers?.length ?? 0) +
    (personDetail?.awards?.length ?? 0)

  // 7단계 배지(관계 수) — 7단계 화면과 같은 캐시 키
  const { data: personRelationships } = useQuery({
    queryKey: personRelationshipsQueryKey(tenurePersonId ?? ''),
    queryFn: () => getHumanRelationships(tenurePersonId ?? ''),
    enabled: isOpen && tenurePersonId !== null,
  })
  const relationshipCount = Array.isArray(personRelationships)
    ? personRelationships.length
    : 0

  const [formState, setFormState] = useState<PersonRegisterFormState>({
    isEditMode: isEdit,
    isLoading: false,
    isSubmitting: false,
    isValid: false,
  })
  const [isDirty, setIsDirty] = useState(false)
  const isDirtyRef = useRef(false)
  isDirtyRef.current = isDirty

  const markDirty = useCallback(
    (next: boolean) => {
      isDirtyRef.current = next
      setIsDirty(next)
      onDirtyChange?.(next)
    },
    [onDirtyChange],
  )

  // 예전 '2단 분할 / 1단 보기' 선택값 — 분할을 걷었으니 남은 저장값을 치운다(한 번)
  useEffect(() => {
    try {
      window.localStorage.removeItem('papyrus:person-register-layout')
    } catch {
      // storage disabled
    }
  }, [])

  // 모달 닫힐 때 상태 리셋
  useEffect(() => {
    if (!isOpen) {
      markDirty(false)
      setInnerStep(1)
      setCreatedPerson(null)
      setEditAiSuggestions(null)
    }
  }, [isOpen, markDirty])

  /**
   * 수정 모달에서 AI 초안을 적용했다면 그 재위·재임·인간관계 후보 — 5~7단계로 갈 때 폼에서 읽어 둔다.
   * (신규 등록은 저장 요약 createdPerson에 실려 온다)
   */
  const [editAiSuggestions, setEditAiSuggestions] = useState<{
    tenures: PersonFormAssistTenure[]
    relationships: PersonFormAssistRelationship[]
  } | null>(null)

  /** 좁은 화면에선 단계 목록이 가로로 넘친다 — 지금 단계가 보이게 목록만 옮긴다 */
  const stepRailRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const rail = stepRailRef.current
    const active = rail?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!rail || !active || rail.scrollWidth <= rail.clientWidth) return
    const railBox = rail.getBoundingClientRect()
    const activeBox = active.getBoundingClientRect()
    rail.scrollLeft +=
      activeBox.left - railBox.left - (railBox.width - activeBox.width) / 2
  }, [wizardStep, isOpen])

  /** 단계를 바꾸면 스크롤을 맨 위로 */
  const goToWizardStep = useCallback(
    (step: PersonRegisterWizardStep) => {
      if (isAfterSaveStepNumber(step)) {
        setEditAiSuggestions(
          formHandleRef.current?.getAiSuggestions?.() ?? null,
        )
      }
      setWizardStep(step)
      requestAnimationFrame(() => {
        const element = scrollContainerRef.current
        if (!element) return
        element.scrollTo?.({ top: 0 })
        element.scrollTop = 0
      })
    },
    [setWizardStep],
  )

  /** 빠른 등록 → 등록 페이지. 쓰던 칸은 임시저장으로, 사진·AI 후보는 라우터 state로 옮긴다 */
  const continueOnPage = useCallback(
    (step: PersonRegisterWizardStep) => {
      const handoff = formHandleRef.current?.prepareHandoff?.() ?? undefined
      const params = new URLSearchParams()
      if (step > 1) params.set('step', String(step))
      if (!handoff && initialCountryId) {
        params.set('countryId', initialCountryId)
      }
      const search = params.toString()
      const state: PersonRegisterRouteState = {
        from: `${location.pathname}${location.search}`,
        handoff,
      }
      markDirty(false)
      onClose()
      navigate(
        `${pathKeys.personsTimelineCreate()}${search ? `?${search}` : ''}`,
        { state },
      )
    },
    [initialCountryId, location, markDirty, navigate, onClose],
  )

  /** 폼이 다른 단계를 부를 때 — 빠른 등록엔 1단계뿐이라 나머지는 페이지로 넘긴다 */
  const handleRequestStep = useCallback(
    (step: PersonRegisterWizardStep) => {
      if (isQuick && step !== 1) continueOnPage(step)
      else goToWizardStep(step)
    },
    [continueOnPage, goToWizardStep, isQuick],
  )

  /** 다음 단계 — 인물 폼 안(1→4)에서만. 4단계의 다음은 '인물 등록'(저장)이다 */
  const handleWizardNext = useCallback(() => {
    if (wizardStep >= PERSON_FORM_LAST_STEP) return
    goToWizardStep((wizardStep + 1) as PersonRegisterWizardStep)
  }, [goToWizardStep, wizardStep])

  /** 검증 실패 — 오류 칸이 있는 단계로(필수는 1단계, 생몰 날짜는 2단계). 폼 단위 오류(`_form`)는 지금 단계에 둔다 */
  const handleInvalidSubmit = useCallback(
    (firstErrorKey: string | undefined) => {
      const targetStep = firstErrorKey
        ? PERSON_ERROR_STEP[firstErrorKey]
        : undefined
      if (!targetStep) return
      if (isQuick && targetStep !== 1) {
        // AI 초안이 채운 생몰일이 어긋난 경우 — 이 모달엔 그 칸이 없다
        notify.error('생몰일을 확인해 주세요 — 등록 페이지에서 이어서 고칩니다.')
        continueOnPage(targetStep)
        return
      }
      setWizardStep(targetStep)
    },
    [continueOnPage, isQuick, setWizardStep],
  )

  const handleCreatedAdvance = useCallback(
    (summary: PersonRegisterCreatedSummary) => {
      markDirty(false)
      if (onCreatedAdvance) {
        onCreatedAdvance(summary)
        return
      }
      setCreatedPerson(summary)
      goToWizardStep(5)
    },
    [goToWizardStep, markDirty, onCreatedAdvance],
  )

  const {
    isLoading,
    isSubmitting,
    isValid,
    firstError,
    firstErrorTarget,
    missingCount,
    draftSavedAt,
    affiliationSectionCount,
    familySectionCount,
  } = formState
  const busy = isLoading || isSubmitting

  const scrollToTopAndFocusFirst = useCallback(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo?.({ top: 0, behavior: 'smooth' })
      scrollContainerRef.current.scrollTop = 0
    }
    const nameInput = scrollContainerRef.current?.querySelector<HTMLElement>(
      '[data-jump-target="name"]',
    )
    nameInput?.focus()
  }, [])

  const handleResetForm = useCallback(async () => {
    if (busy) return
    if (
      isDirtyRef.current &&
      !(await confirm({ title: '초기화 확인', message: RESET_CONFIRM_MESSAGE }))
    ) {
      return
    }
    formHandleRef.current?.reset()
    markDirty(false)
    setWizardStep(1)
    scrollToTopAndFocusFirst()
  }, [busy, markDirty, scrollToTopAndFocusFirst, setWizardStep])

  const focusFirstMissingField = useCallback(() => {
    if (!firstErrorTarget) return
    // 필수 칸은 1단계에 있다 — 다른 단계면 먼저 넘긴 뒤(숨은 칸엔 포커스가 안 간다) 다음 프레임에 찾는다
    if (wizardStep !== 1) {
      setWizardStep(1)
      requestAnimationFrame(() => focusFirstMissingFieldRef.current())
      return
    }
    const container = scrollContainerRef.current ?? document
    const el = container.querySelector<HTMLElement>(
      `[data-jump-target="${firstErrorTarget}"]`,
    )
    if (!el) return
    if (firstErrorTarget === 'gender') {
      const btn = el.querySelector<HTMLElement>('button, [tabindex="0"]') ?? el
      btn.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      btn.focus?.()
      return
    }
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    el.focus?.()
  }, [firstErrorTarget, setWizardStep, wizardStep])
  const focusFirstMissingFieldRef = useRef(focusFirstMissingField)
  focusFirstMissingFieldRef.current = focusFirstMissingField

  /** Esc·오버레이·취소 공통 — dirty면 확인부터 */
  const requestClose = useCallback(async () => {
    if (isSubmitting) return
    // 5~7단계 — 인물은 이미 저장됐다. 닫기 = 완료(목록 갱신·onSuccess 통지)
    if (createdPerson) {
      handleSuccessRef.current(createdPerson.id)
      return
    }
    const leaveMessage = isEdit ? EDIT_LEAVE_MESSAGE : CREATE_LEAVE_MESSAGE
    if (
      isDirtyRef.current &&
      !(await confirm({ title: '확인', message: leaveMessage }))
    ) {
      return
    }
    markDirty(false)
    onClose()
  }, [createdPerson, isEdit, isSubmitting, markDirty, onClose])

  /**
   * create 직후 — 캐시만 무효화하고 모달은 유지.
   * 여기서 닫으면 폼 안의 "다른 인물 이어서 등록" 다이얼로그가 그려지기 전에 언마운트됨.
   * 닫기는 다이얼로그 응답 후 handleSuccess(닫기 선택) 또는 onClose(취소)로 실행.
   */
  const handleCreated = (personId: string) => {
    invalidatePersonCaches(queryClient, { personId })
    onPersonCreated?.(personId)
  }

  const handleSuccess = (personId?: string) => {
    invalidatePersonCaches(queryClient, { personId })
    markDirty(false)
    onSuccess?.(personId ?? '')
    onClose()
  }
  const handleSuccessRef = useRef(handleSuccess)
  handleSuccessRef.current = handleSuccess

  /** 5~7단계 '다른 인물 등록' — 직전 주 국적을 남긴 빈 폼으로 1단계부터 */
  const handleRegisterAnother = () => {
    setCreatedPerson(null)
    goToWizardStep(1)
    formHandleRef.current?.registerAnother?.()
  }

  const missingRequired = typeof missingCount === 'number' ? missingCount : 0

  /** 단계 목록 한 줄의 상태 — 갈 수 있나, 채웠나(✓), 몇 건인가 */
  const describeStep = (step: PersonRegisterWizardStep) => {
    // 신규: 저장 전엔 5~7단계로 못 가고, 저장 뒤엔 1~4단계로 못 돌아간다(이미 저장된 인물).
    // 수정: 인물이 이미 있으니 잠금 없음
    const isLocked = isEdit
      ? false
      : isAfterSaveStepNumber(step)
        ? !createdPerson
        : Boolean(createdPerson)
    const lockedTip = !isLocked
      ? undefined
      : isAfterSaveStepNumber(step)
        ? '4단계에서 인물을 등록하면\n이어서 기록할 수 있어요'
        : '이미 등록한 인물이에요\n고치려면 인물 상세에서 수정'
    const count =
      step === 3
        ? (affiliationSectionCount ?? 0)
        : step === 4
          ? (familySectionCount ?? 0)
          : step === 5
            ? tenureCount
            : step === 6
              ? careerCount
              : step === 7
                ? relationshipCount
                : 0
    const isDone =
      step === 1
        ? isValid && !isLoading
        : step === 2
          ? Boolean(formState.lifeFilled)
          : count > 0
    return { isLocked, lockedTip, count, isDone }
  }
  const requiredProgress = (REQUIRED_TOTAL - missingRequired) / REQUIRED_TOTAL

  /**
   * 등록 완료 다이얼로그의 "상세 보기" — 모달을 먼저 닫고(스크롤 락·포커스 복원 정리)
   * 방금 등록한 인물 상세로 이동. 등록 직후 재위·경력 등 나머지 기록을 이어서 채우는 경로.
   */
  const handleViewDetail = (personId: string) => {
    if (isPage) {
      // 페이지의 닫기는 '온 곳으로 이동'이라 상세 이동과 겹친다 — 정산만 하고 이동은 한 번
      invalidatePersonCaches(queryClient, { personId })
      markDirty(false)
    } else {
      handleSuccess(personId)
    }
    if (typeof onViewDetail === 'function') onViewDetail(personId)
    else navigate(pathKeys.personsTimelineDetail(personId))
  }

  // 저장 뒤 5~7단계는 같은 모달이 이어지는 것 — 제목이 계속 '인물 등록'이면 새 등록창이 또 뜬 것처럼 보였다
  const savedPerson = createdPerson ?? justCreated
  const resolvedTitle =
    savedPerson && isAfterSaveStep
      ? `‘${savedPerson.displayName}’ 등록 완료`
      : (title ??
        (isEdit
          ? isPage && formState.displayName
            ? `‘${formState.displayName}’ 수정`
            : '인물 수정'
          : '인물 등록'))
  /** 수정 대상 이름 — 호출부가 안 주면 폼이 불러온 이름 */
  const editTargetName = editPersonName ?? formState.displayName ?? ''
  /** 방금 등록한 인물의 5~7단계(페이지) — 고친 게 없으면 '수정 완료' 대신 마무리 단추를 보여 준다 */
  const isJustCreatedWrapUp =
    isEdit && Boolean(justCreated) && isAfterSaveStep && !isDirty

  const goToNextStep = () =>
    goToWizardStep((wizardStep + 1) as PersonRegisterWizardStep)

  const headerActions = (
        <HeaderActionsBar>
          {isEdit && !isPage && editTargetName && (
            <HeaderContextBadge title={`편집 대상: ${editTargetName}`}>
              <HeaderContextBadgeText>{editTargetName}</HeaderContextBadgeText>
            </HeaderContextBadge>
          )}
          {!isAfterSaveStep && (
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
                formHandleRef.current?.toggleAiAssist?.()
              }}
            />
          )}
          {!isPage && !isEdit && !isAfterSaveStep && isDirty && !busy && (
            <HeaderResetBtn
              type="button"
              aria-label="작성 내용 초기화"
              title="입력한 내용을 모두 비우고 처음 상태로 되돌립니다"
              onClick={() => {
                void handleResetForm()
              }}
            >
              초기화
            </HeaderResetBtn>
          )}
        </HeaderActionsBar>
  )

  /** 단계 본문 — 페이지·모달이 같은 것을 다른 틀에 담는다 */
  const stepBody = (
    <>
      {isSubmitting && (
        <BusyBar role="status" aria-live="polite">
          {isEdit
            ? '수정 사항을 저장하는 중...'
            : '인물을 등록하는 중...'}
        </BusyBar>
      )}
      {isTenureStep && tenurePersonId && (
        <PersonTenureStep
          variant={savedPerson ? 'created' : 'edit'}
          person={
            savedPerson ?? {
              id: tenurePersonId,
              displayName: editTargetName,
              countryId: '',
              historicalCountryId: '',
              aiTenures: editAiSuggestions?.tenures,
            }
          }
        />
      )}
      {isCareerStep && tenurePersonId && (
        <PersonCareerStep
          variant={savedPerson ? 'created' : 'edit'}
          person={
            savedPerson ?? {
              id: tenurePersonId,
              displayName: editTargetName,
            }
          }
        />
      )}
      {isRelationshipStep && tenurePersonId && (
        <PersonRelationshipStep
          variant={savedPerson ? 'created' : 'edit'}
          // 미등록 상대를 등록할 창 — 이 모달 자신(모달 위 모달)
          PersonRegisterModal={PersonRegisterViewModal}
          person={
            savedPerson ?? {
              id: tenurePersonId,
              displayName: editTargetName,
              aiRelationships: editAiSuggestions?.relationships,
            }
          }
        />
      )}
      {isOpen && (
        // 5~7단계에서도 폼은 마운트해 둔다 — '다른 인물 등록'이 직전 주 국적을 이어받는다
        <div hidden={isAfterSaveStep}>
          <PersonRegisterView
            initialCountryId={initialCountryId}
            initialHistoricalCountryId={initialHistoricalCountryId}
            resumeDraft={resumeDraft}
            initialAiDraft={initialAiDraft}
            editPersonId={editPersonId ?? undefined}
            layoutMode="single"
            formHandleRef={formHandleRef}
            onCancel={() => {
              void requestClose()
            }}
            onSuccess={handleSuccess}
            onCreated={handleCreated}
            onViewDetail={
              onViewDetail === false ? undefined : handleViewDetail
            }
            onDirtyChange={markDirty}
            onFormStateChange={setFormState}
            wizardStep={wizardStep}
                  basicOnly={isQuick}
            // 수정 모드·빠른 등록의 ⌘↵은 바로 저장
            onWizardNext={isEdit || isQuick ? undefined : handleWizardNext}
            onInvalidSubmit={handleInvalidSubmit}
            onRequestWizardStep={handleRequestStep}
            // 빠른 등록은 저장 뒤 단계 없이 완료 다이얼로그(상세 보기 / 다른 인물 등록 / 닫기)로 끝난다
            onCreatedAdvance={
              isEdit || isQuick ? undefined : handleCreatedAdvance
            }
          />
        </div>
      )}
    </>
  )

  const content = (
    <>
      <WizardBody>
        {!isQuick && (
        <StepRail ref={stepRailRef} aria-label={isEdit ? '수정 단계' : '등록 단계'}>
          {WIZARD_STEPS.map(({ step, label, hint, tone, Icon }) => {
            const isActive = wizardStep === step
            const { isLocked, lockedTip, count, isDone } = describeStep(step)
            return (
              <React.Fragment key={step}>
                {step === PERSON_FORM_LAST_STEP + 1 && (
                  <StepRailDivider aria-hidden="true">
                    {isEdit ? '바로 저장되는 기록' : '등록한 뒤 · 선택'}
                  </StepRailDivider>
                )}
                <StepRailItem
                  type="button"
                  $active={isActive}
                  $tone={tone}
                  disabled={isLocked || busy}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`${step}단계 ${label}${count > 0 ? ` · ${count}건` : isDone ? ' · 입력함' : ''}`}
                  data-tip={lockedTip}
                  onClick={() => {
                    if (!isActive) goToWizardStep(step)
                  }}
                >
                  <StepRailIcon
                    $tone={tone}
                    $active={isActive}
                    aria-hidden="true"
                  >
                    <Icon size={16} />
                  </StepRailIcon>
                  <StepRailText>
                    <StepRailLabel>{label}</StepRailLabel>
                    <StepRailHint>{hint}</StepRailHint>
                  </StepRailText>
                  {count > 0 ? (
                    <StepRailCount aria-hidden="true">{count}</StepRailCount>
                  ) : isDone ? (
                    <StepRailDone aria-hidden="true">
                      <LuCheck size={12} />
                    </StepRailDone>
                  ) : null}
                </StepRailItem>
              </React.Fragment>
            )
          })}
        </StepRail>
        )}
        <PersonModalFormScroll ref={scrollContainerRef}>
          <StepColumn>
            {stepBody}
          </StepColumn>
        </PersonModalFormScroll>
      </WizardBody>

      <PersonRegisterModalStickyFooter>
        <FooterHint
          $keepOnMobile={isQuick}
          $warning={!isAfterSaveStep && !isValid && Boolean(firstError)}
        >
          {!isEdit && !isQuick && !isAfterSaveStep && Boolean(draftSavedAt) && (
            <DraftSavedBadge
              role="status"
              aria-label="임시 자동 저장됨"
              title="작성 중인 내용은 이 브라우저에 자동으로 임시 저장됩니다"
            >
              <DraftSavedDot aria-hidden="true" />
              자동 저장됨
            </DraftSavedBadge>
          )}
          {isQuick ? (
            <MoreDetailBtn
              type="button"
              disabled={busy}
              data-tip={'생몰·별칭·약력·소속·가족까지 쓰는 페이지로\n지금 쓴 내용은 그대로 옮겨져요'}
              onClick={() => continueOnPage(1)}
            >
              <span>자세히 쓰기</span>
              <FiArrowRight size={14} aria-hidden="true" />
            </MoreDetailBtn>
          ) : isAfterSaveStep && isEdit ? (
            <FooterReadyGroup>
              <FooterReadyBadge>
                {afterSaveSubject} 추가·수정할
                때마다 바로 저장됩니다
              </FooterReadyBadge>
              {isDirty && (
                <span>1~4단계에서 고친 내용은 수정 완료로 저장하세요</span>
              )}
            </FooterReadyGroup>
          ) : isAfterSaveStep ? (
            <FooterReadyGroup>
              <FooterReadyBadge>
                {afterSaveSubject} 선택
                사항입니다
              </FooterReadyBadge>
              <span>나중에 인물 상세에서도 추가할 수 있습니다</span>
            </FooterReadyGroup>
          ) : !isValid && firstError ? (
            <FooterJumpButton
              type="button"
              onClick={focusFirstMissingField}
              title="클릭하면 해당 필수 입력 칸으로 이동합니다"
            >
              <FooterStepDots aria-hidden="true">
                {Array.from({ length: REQUIRED_TOTAL }, (_, dotIndex) => (
                  <FooterStepDot
                    key={dotIndex}
                    $filled={dotIndex < REQUIRED_TOTAL - missingRequired}
                  />
                ))}
              </FooterStepDots>
              <span>필수 입력: {firstError}</span>
              {missingRequired > 1 && (
                <FooterMissingCount>
                  외 {missingRequired - 1}건
                </FooterMissingCount>
              )}
              <FooterJumpArrow aria-hidden="true">→</FooterJumpArrow>
            </FooterJumpButton>
          ) : isEdit ? (
            <FooterReadyGroup>
              <span>인물 정보를 수정합니다</span>
              <FooterShortcutItem>
                <FooterKbd>⌘↵</FooterKbd>
                <span>바로 저장</span>
              </FooterShortcutItem>
            </FooterReadyGroup>
          ) : wizardStep < PERSON_FORM_LAST_STEP ? (
            <FooterReadyGroup>
              <FooterReadyBadge>✓ 필수 정보 입력 완료</FooterReadyBadge>
              <FooterShortcutItem>
                <FooterKbd>⌘↵</FooterKbd>
                <span>다음 단계</span>
              </FooterShortcutItem>
            </FooterReadyGroup>
          ) : (
            <FooterReadyGroup>
              <FooterReadyBadge>✓ 등록 준비 완료</FooterReadyBadge>
              <FooterShortcutItem>
                <FooterKbd>⌘↵</FooterKbd>
                <span>등록</span>
              </FooterShortcutItem>
              <FooterShortcutItem>
                <FooterKbd>⇧⌘↵</FooterKbd>
                <span>등록 후 계속</span>
              </FooterShortcutItem>
            </FooterReadyGroup>
          )}
        </FooterHint>
        <WizardFooterActions>
          {isEdit ? (
            <>
              <PersonRegisterModalCancelBtn
                type="button"
                onClick={() => {
                  void requestClose()
                }}
                disabled={isSubmitting}
              >
                취소
              </PersonRegisterModalCancelBtn>
              <PersonRegisterModalPrimaryBtn
                type="button"
                onClick={() => {
                  formHandleRef.current?.submit({ continueAfterSave: false })
                }}
                disabled={busy}
                title={
                  isLoading
                    ? '인물 정보를 불러오는 중'
                    : isSubmitting
                      ? '저장 중...'
                      : !isValid
                        ? firstError
                          ? `필수 입력: ${firstError}`
                          : '필수 정보를 입력해야 저장할 수 있습니다'
                        : '단축키: ⌘/Ctrl + Enter'
                }
              >
                {isSubmitting ? '수정 중...' : '수정 완료'}
              </PersonRegisterModalPrimaryBtn>
            </>
          ) : isAfterSaveStep && createdPerson ? (
            <>
              {!isTenureStep && (
                <WizardFooterStepBtn
                  type="button"
                  onClick={() =>
                    goToWizardStep((wizardStep - 1) as PersonRegisterWizardStep)
                  }
                >
                  <FiArrowLeft size={14} aria-hidden="true" />
                  <span>이전 단계</span>
                </WizardFooterStepBtn>
              )}
              <WizardFooterStepBtn
                type="button"
                onClick={handleRegisterAnother}
                title="같은 국적으로 다음 인물을 1단계부터 등록합니다"
              >
                다른 인물 등록
              </WizardFooterStepBtn>
              {onViewDetail !== false && (
                <WizardFooterStepBtn
                  type="button"
                  onClick={() => handleViewDetail(createdPerson.id)}
                >
                  상세 보기
                </WizardFooterStepBtn>
              )}
              {!isRelationshipStep && (
                <WizardFooterStepBtn
                  type="button"
                  onClick={() => handleSuccess(createdPerson.id)}
                  title="인물 등록은 끝났습니다 — 남은 단계 없이 창을 닫습니다"
                >
                  완료하고 닫기
                </WizardFooterStepBtn>
              )}
              {!isRelationshipStep ? (
                <WizardPrimaryNextBtn
                  type="button"
                  onClick={goToNextStep}
                  title="다음 기록으로 이동합니다 (없으면 창을 닫아도 등록은 끝났습니다)"
                >
                  <span>다음 단계</span>
                  <FiArrowRight size={15} aria-hidden="true" />
                </WizardPrimaryNextBtn>
              ) : (
                <WizardPrimaryNextBtn
                  type="button"
                  onClick={() => handleSuccess(createdPerson.id)}
                >
                  완료하고 닫기
                </WizardPrimaryNextBtn>
              )}
            </>
          ) : (
            <>
              {wizardStep === 1 && (
                <PersonRegisterModalCancelBtn
                  type="button"
                  onClick={() => {
                    void requestClose()
                  }}
                  disabled={isSubmitting}
                >
                  취소
                </PersonRegisterModalCancelBtn>
              )}
              {wizardStep > 1 && (
                <WizardFooterStepBtn
                  type="button"
                  onClick={() =>
                    goToWizardStep((wizardStep - 1) as PersonRegisterWizardStep)
                  }
                  disabled={isSubmitting}
                >
                  <FiArrowLeft size={14} aria-hidden="true" />
                  <span>이전</span>
                </WizardFooterStepBtn>
              )}
              {!isQuick && wizardStep < PERSON_FORM_LAST_STEP ? (
                <>
                  {/* 필수 칸은 1단계에만 있다 — 2단계부터는 나머지를 건너뛰고 바로 저장할 수 있다 */}
                  {wizardStep > 1 && (
                    <PersonRegisterModalCancelBtn
                      type="button"
                      disabled={!isValid || busy}
                      data-tip={
                        isValid
                          ? '남은 단계는 비워 두고 지금 저장\n저장 뒤 재위·재임으로 이어져요'
                          : undefined
                      }
                      onClick={() => {
                        formHandleRef.current?.submit({
                          continueAfterSave: false,
                        })
                      }}
                    >
                      지금 등록
                    </PersonRegisterModalCancelBtn>
                  )}
                  <WizardPrimaryNextBtn
                    type="button"
                    disabled={busy}
                    onClick={handleWizardNext}
                    data-tip={`${WIZARD_STEPS[wizardStep]?.label ?? ''} 단계로 (⌘↵)`}
                  >
                    <span>다음</span>
                    <FiArrowRight size={15} aria-hidden="true" />
                  </WizardPrimaryNextBtn>
                </>
              ) : (
                <>
                  <PersonRegisterModalCancelBtn
                    type="button"
                    disabled={!isValid || busy}
                    title="저장 후 같은 국적으로 다음 인물을 바로 등록합니다 (단축키: ⌘/Ctrl + Shift + Enter)"
                    onClick={() => {
                      formHandleRef.current?.submit({
                        continueAfterSave: true,
                      })
                    }}
                  >
                    등록 후 계속
                  </PersonRegisterModalCancelBtn>
                  <ProgressPrimaryBtn
                    type="button"
                    $progress={requiredProgress}
                    disabled={!isValid || busy}
                    onClick={() => {
                      formHandleRef.current?.submit({
                        continueAfterSave: false,
                      })
                    }}
                    title={
                      isSubmitting
                        ? '저장 중...'
                        : !isValid
                          ? firstError
                            ? `필수 입력: ${firstError}`
                            : '필수 정보를 입력해야 등록할 수 있습니다'
                          : isQuick
                            ? '단축키: ⌘/Ctrl + Enter'
                            : '저장한 뒤 재위·재임 단계로 넘어갑니다 (단축키: ⌘/Ctrl + Enter)'
                    }
                  >
                    {isSubmitting ? '등록 중...' : '인물 등록'}
                    {!isValid && (
                      <ProgressCount>
                        {REQUIRED_TOTAL - missingRequired}/{REQUIRED_TOTAL}
                      </ProgressCount>
                    )}
                    {isValid && !isSubmitting && !isQuick && (
                      <FiArrowRight size={15} aria-hidden="true" />
                    )}
                  </ProgressPrimaryBtn>
                </>
              )}
            </>
          )}
        </WizardFooterActions>
      </PersonRegisterModalStickyFooter>
    </>
  )

  /** 페이지 저장 단추 — 필수 칸이 비었으면 막지 않고 그 칸으로 데려간다(사건 등록 페이지와 같은 동작) */
  const requestPageSave = (continueAfterSave: boolean) => {
    if (missingRequired > 0 && firstErrorTarget) {
      notify.error(`필수 입력: ${firstError ?? '필수 항목을 확인해 주세요'}`)
      focusFirstMissingField()
      return
    }
    formHandleRef.current?.submit({ continueAfterSave })
  }

  if (isPage) {
    const prevStep = WIZARD_STEPS[wizardStep - 2]
    const nextStep = WIZARD_STEPS[wizardStep]
    const canGoPrev = Boolean(prevStep) && !describeStep(prevStep.step).isLocked
    const canGoNext = Boolean(nextStep) && !describeStep(nextStep.step).isLocked
    return (
      <PageShell>
        <PageTopBar>
          <PageTopBarInner>
            <PageTopBarLeft>
              <PageBackBtn
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  void requestClose()
                }}
              >
                <FiArrowLeft size={15} aria-hidden="true" />
                <span>돌아가기</span>
              </PageBackBtn>
              <PageTitle title={resolvedTitle}>{resolvedTitle}</PageTitle>
            </PageTopBarLeft>

            <PageStepNav
              ref={stepRailRef}
              aria-label={isEdit ? '수정 단계' : '등록 단계'}
            >
              {WIZARD_STEPS.map(({ step, label, hint, tone, Icon }) => {
                const isActive = wizardStep === step
                const { isLocked, lockedTip, count, isDone } =
                  describeStep(step)
                return (
                  <PageStepPill
                    key={step}
                    type="button"
                    $active={isActive}
                    $tone={tone}
                    disabled={isLocked || busy}
                    aria-current={isActive ? 'step' : undefined}
                    aria-label={`${step}단계 ${label}${count > 0 ? ` · ${count}건` : isDone ? ' · 입력함' : ''}`}
                    title={lockedTip ?? hint}
                    onClick={() => {
                      if (!isActive) goToWizardStep(step)
                    }}
                  >
                    {isActive && <Icon size={14} aria-hidden />}
                    <span>
                      {step}. {label}
                    </span>
                    {count > 0 ? (
                      <PageStepBadge>{count}</PageStepBadge>
                    ) : isDone ? (
                      <PageStepBadge $done>✓</PageStepBadge>
                    ) : null}
                  </PageStepPill>
                )
              })}
            </PageStepNav>

            <PageTopBarRight>
              {!isEdit && Boolean(draftSavedAt) && (
                <PageAutoSave
                  role="status"
                  aria-label="임시 자동 저장됨"
                  title="작성 중인 내용은 이 브라우저에 자동으로 임시 저장됩니다"
                >
                  자동 저장됨
                </PageAutoSave>
              )}
              {!isAfterSaveStep && headerActions}
              {isJustCreatedWrapUp && justCreated ? (
                <>
                  {onRegisterAnother && (
                    <PageSecondaryBtn
                      type="button"
                      onClick={onRegisterAnother}
                      title="같은 국적으로 다음 인물을 1단계부터 등록합니다"
                    >
                      다른 인물 등록
                    </PageSecondaryBtn>
                  )}
                  <PagePrimaryBtn
                    type="button"
                    onClick={() => handleViewDetail(justCreated.id)}
                    title="나머지 기록은 선택입니다 — 나중에 인물 상세에서도 추가할 수 있습니다"
                  >
                    인물 상세로
                  </PagePrimaryBtn>
                </>
              ) : isEdit ? (
                <PagePrimaryBtn
                  type="button"
                  disabled={busy}
                  $incomplete={!isValid}
                  title={
                    isAfterSaveStep
                      ? '1~4단계에서 고친 내용을 저장합니다. 이 단계의 기록은 추가·수정할 때 이미 저장됐습니다'
                      : '1~4단계에서 고친 내용을 저장합니다 (⌘↵)'
                  }
                  onClick={() => requestPageSave(false)}
                >
                  {isSubmitting ? '수정 중...' : '수정 완료'}
                </PagePrimaryBtn>
              ) : (
                <>
                  <PageGhostBtn
                    type="button"
                    data-compact
                    aria-label="초기화"
                    disabled={!isDirty || busy}
                    title="입력한 내용을 모두 비우고 처음 상태로 되돌립니다"
                    onClick={() => {
                      void handleResetForm()
                    }}
                  >
                    <FiRotateCcw size={13} aria-hidden="true" />
                    <span>초기화</span>
                  </PageGhostBtn>
                  <PageSecondaryBtn
                    type="button"
                    disabled={busy}
                    $incomplete={!isValid}
                    title="저장 후 같은 국적으로 다음 인물을 바로 등록합니다 (⇧⌘↵)"
                    onClick={() => requestPageSave(true)}
                  >
                    등록 후 계속
                  </PageSecondaryBtn>
                  <PagePrimaryBtn
                    type="button"
                    disabled={busy}
                    $incomplete={!isValid}
                    title={
                      isValid
                        ? '남은 단계는 비워 두고 지금 저장할 수 있습니다. 저장 뒤 재위·재임으로 이어집니다'
                        : `누르면 비어 있는 필수 칸으로 이동합니다 (${firstError ?? '필수 항목 확인'})`
                    }
                    onClick={() => requestPageSave(false)}
                  >
                    <span>{isSubmitting ? '등록 중...' : '인물 등록'}</span>
                    {!isValid && (
                      <PageProgressChip aria-hidden="true">
                        {REQUIRED_TOTAL - missingRequired}/{REQUIRED_TOTAL}
                      </PageProgressChip>
                    )}
                  </PagePrimaryBtn>
                </>
              )}
            </PageTopBarRight>
          </PageTopBarInner>
        </PageTopBar>

        <PageScroll ref={scrollContainerRef}>
          <PageStepColumn $tone={WIZARD_STEPS[wizardStep - 1].tone}>
            {canGoPrev && (
              <PageSideNav $side="left">
                <PageSideStepBtn
                  type="button"
                  disabled={busy}
                  title={`이전 단계 (${prevStep.label})`}
                  onClick={() => goToWizardStep(prevStep.step)}
                >
                  <span aria-hidden="true">
                    <FiArrowLeft size={16} />
                  </span>
                  <span>이전</span>
                </PageSideStepBtn>
              </PageSideNav>
            )}
            {canGoNext && (
              <PageSideNav $side="right">
                <PageSideStepBtn
                  type="button"
                  disabled={busy}
                  title={`다음 단계 (${nextStep.label})`}
                  onClick={() => goToWizardStep(nextStep.step)}
                >
                  <span aria-hidden="true">
                    <FiArrowRight size={16} />
                  </span>
                  <span>다음</span>
                </PageSideStepBtn>
              </PageSideNav>
            )}
            {stepBody}
            <PageBottomNav>
              {canGoPrev && (
                <PageSecondaryBtn
                  type="button"
                  disabled={busy}
                  onClick={() => goToWizardStep(prevStep.step)}
                >
                  <FiArrowLeft size={14} aria-hidden="true" />
                  <span>{prevStep.label}</span>
                </PageSecondaryBtn>
              )}
              {canGoNext && (
                <PageSecondaryBtn
                  type="button"
                  data-next
                  disabled={busy}
                  onClick={() => goToWizardStep(nextStep.step)}
                >
                  <span>{nextStep.label}</span>
                  <FiArrowRight size={14} aria-hidden="true" />
                </PageSecondaryBtn>
              )}
            </PageBottomNav>
          </PageStepColumn>
        </PageScroll>
      </PageShell>
    )
  }

  return (
    <RegisterModal
      isOpen={isOpen}
      onClose={() => {
        void requestClose()
      }}
      title={resolvedTitle}
      headerActions={headerActions}
      // 사건 등록 모달과 같은 크기 — 사건 등록 안에서 열려도 상자가 줄었다 늘었다 하지 않는다.
      // 빠른 등록은 세 칸뿐이라 내용만큼만.
      {...(isQuick
        ? { maxWidth: 'min(720px, 96vw)', minHeight: '0' }
        : {
            maxWidth: WORKSPACE_REGISTER_MODAL_SIZE.singleWidth,
            height: WORKSPACE_REGISTER_MODAL_SIZE.height,
            maxHeight: WORKSPACE_REGISTER_MODAL_SIZE.height,
          })}
      fullBleedOnMobile
      closeOnEsc={!isSubmitting}
      closeOnOverlayClick={!isSubmitting}
    >
      {content}
    </RegisterModal>
  )
}

const MoreDetailBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 14px;
  margin-left: -8px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.045)'};
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const HeaderActionsBar = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  margin-right: 4px;
`

const HeaderContextBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(115, 115, 115, 0.3)'
        : 'rgba(115, 115, 115, 0.22)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(115, 115, 115, 0.14)'
      : 'rgba(115, 115, 115, 0.06)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#f0f0f0' : theme.colors.primary};
  font-size: 11.5px;
  font-weight: 600;

  @media (max-width: 768px) {
    display: none;
  }
`

const HeaderContextBadgeText = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const HeaderResetBtn = styled.button`
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 0.14s ease,
    border-color 0.14s ease,
    background-color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(239, 68, 68, 0.35)'
        : 'rgba(239, 68, 68, 0.28)'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2'};
    outline: none;
  }
`

const PersonModalFormScroll = styled(PersonRegisterModalFormScroll)`
  flex: 1;
  min-width: 0;
  overflow-x: hidden;
`

/** 왼쪽 단계 목록 + 오른쪽 한 열 폼 — 셸의 세로 flex 안에서 가로로 나눈다 */
const WizardBody = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;

  @media (max-width: 860px) {
    flex-direction: column;
  }
`

/** 한 단계 = 한 열 — 넓은 모달에서도 칸이 늘어지지 않게 가운데 한 줄 폭 */
const StepColumn = styled.div`
  max-width: 760px;
  margin: 0 auto;
`

/** 단계 목록 — 테·면 없는 세로 목록. 지금 단계만 옅은 면 알약 */
const StepRail = styled.nav`
  flex: 0 0 212px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 22px 10px 22px 18px;
  overflow-y: auto;

  @media (max-width: 860px) {
    flex: 0 0 auto;
    flex-direction: row;
    gap: 4px;
    padding: 10px 16px 4px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
  }
`

const StepRailDivider = styled.div`
  margin: 12px 10px 4px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};

  @media (max-width: 860px) {
    display: none;
  }
`

const StepRailItem = styled.button<{ $active: boolean; $tone: string }>`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 12px 8px 8px;
  border: none;
  border-radius: 16px;
  background: ${({ $active, $tone, theme }) =>
    $active
      ? `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 16 : 8}%, transparent)`
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover:not(:disabled):not([aria-current]) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.03)'};
  }
  &:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }
  &:focus-visible {
    outline: 2px solid ${({ $tone }) => $tone};
    outline-offset: 1px;
  }

  @media (max-width: 860px) {
    width: auto;
    flex: 0 0 auto;
    padding: 5px 10px 5px 5px;
    border-radius: 999px;
  }
`

const StepRailIcon = styled.span<{ $tone: string; $active: boolean }>`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  color: ${({ $tone, theme }) =>
    theme.mode === 'dark' ? `color-mix(in srgb, ${$tone} 65%, #ffffff)` : $tone};
  background: ${({ $tone, $active }) =>
    `color-mix(in srgb, ${$tone} ${$active ? 22 : 11}%, transparent)`};
  transition: background 0.15s ease;
`

const StepRailText = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
`

const StepRailLabel = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  white-space: nowrap;
`

const StepRailHint = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (max-width: 860px) {
    display: none;
  }
`

const StepRailCount = styled.span`
  flex: 0 0 auto;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(15, 23, 42, 0.06)'};
`

const StepRailDone = styled.span`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.2)'
      : 'rgba(16, 185, 129, 0.14)'};
`

const BusyBar = styled.div`
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
`

const FooterHint = styled.div<{ $warning?: boolean; $keepOnMobile?: boolean }>`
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
    display: ${({ $keepOnMobile }) => ($keepOnMobile ? 'flex' : 'none')};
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
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.14)'
      : 'rgba(16, 185, 129, 0.1)'};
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
  padding: 5px 12px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#f0f0f0' : theme.colors.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;

  &:hover,
  &:focus-visible {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.075)'};
    outline: none;
  }
`

const FooterJumpArrow = styled.span`
  font-size: 11.5px;
  opacity: 0.85;
`

const FooterMissingCount = styled.span`
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(115, 115, 115, 0.22)'
      : 'rgba(115, 115, 115, 0.12)'};
`

const FooterReadyGroup = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`

const FooterReadyBadge = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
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
  border-radius: 5px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
`

const FooterActions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
  margin-left: auto;
`

/** 단계형 푸터 — 보조 단추도 이전/다음 단추와 같은 40px(사건 등록 모달 FooterActions와 같은 값) */
const WizardFooterActions = styled(FooterActions)`
  align-items: center;
  min-height: 40px;

  ${PersonRegisterModalCancelBtn} {
    height: 40px;
    padding: 0 16px;
    border-radius: 999px;
    font-size: 13.5px;
    font-weight: 650;
  }
`
