/**
 * 인물 등록 / 수정 페이지
 * - /persons-timeline/create[?step=1~5]            → 신규 등록
 * - /persons-timeline/:personId/edit[?step=1~8]    → 기존 인물 수정
 *
 * 폼·단계·푸터는 모달과 같은 `PersonRegisterWizard`(surface="page")가 그리고, 여기는 주소와 이동만 맡는다.
 * - 단계는 `?step=`이 정본 — 새로고침해도 쓰던 단계로 돌아온다. 히스토리는 쌓지 않아(replace) '뒤로'가 곧 나가기다.
 * - 신규 저장 뒤엔 그 인물의 수정 주소 6단계(재위·재임)로 바꿔 끼운다 — 이미 저장된 인물이라 새로고침해도 이어진다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'

import { goBackOr, pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import {
  PERSON_FORM_LAST_STEP,
  type PersonRegisterCreatedSummary,
  type PersonRegisterWizardStep,
} from '@/shared/ui/person-register-modal/person-register-view'
import {
  type PersonRegisterRouteState,
  PersonRegisterWizard,
} from '@/widgets/country/country-list/ui/person-register-view-modal'

const CREATE_LEAVE_MESSAGE =
  '작성 중인 내용은 임시 저장되어 다음에 이어 쓸 수 있습니다. 화면을 나가시겠습니까?'
const EDIT_LEAVE_MESSAGE =
  '저장하지 않은 변경 사항이 있습니다. 화면을 나가시겠습니까?'

/** `?step=` → 단계. 신규는 저장 전이라 5단계까지만 */
export function parsePersonStep(
  rawStep: string | null,
  isEdit: boolean,
): PersonRegisterWizardStep {
  const step = Number(rawStep)
  const lastStep = isEdit ? 8 : PERSON_FORM_LAST_STEP
  return Number.isInteger(step) && step >= 1 && step <= lastStep
    ? (step as PersonRegisterWizardStep)
    : 1
}

export default function PersonEditPage() {
  const { personId } = useParams<{ personId: string }>()
  // 등록 → 수정 주소로 바뀌면 다른 인물의 폼이다 — 상태를 물려받지 않게 통째로 새로 만든다
  return <PersonFormPage key={personId ?? 'new'} personId={personId ?? null} />
}

function PersonFormPage({ personId }: { personId: string | null }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const routeState = (location.state ?? null) as PersonRegisterRouteState | null
  const isEdit = personId !== null
  const step = parsePersonStep(searchParams.get('step'), isEdit)

  /** 처음 열릴 때 한 번만 정한다 — 빠른 등록에서 넘어왔거나, 2단계 이후에서 새로고침했으면 묻지 않고 이어 쓴다 */
  const [resumeDraft] = useState(() =>
    isEdit ? false : (routeState?.handoff ?? step > 1),
  )

  const isDirtyRef = useRef(false)
  const handleDirtyChange = useCallback((dirty: boolean) => {
    isDirtyRef.current = dirty
  }, [])

  const handleStepChange = useCallback(
    (nextStep: PersonRegisterWizardStep) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)
          next.set('step', String(nextStep))
          return next
        },
        { replace: true, state: location.state },
      )
    },
    [location.state, setSearchParams],
  )

  // 지면을 벗어나는 이동(뒤로가기·레일 링크)만 막는다 — 단계 이동은 같은 경로라 지나간다
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
  )
  const blockerPromptingRef = useRef(false)
  useEffect(() => {
    if (blocker.state !== 'blocked') {
      blockerPromptingRef.current = false
      return
    }
    // blocked 진입당 확인 한 번 — 대답을 기다리는 동안의 리렌더로 겹쳐 뜨지 않게
    if (blockerPromptingRef.current) return
    blockerPromptingRef.current = true
    void confirm({
      title: '확인',
      message: isEdit ? EDIT_LEAVE_MESSAGE : CREATE_LEAVE_MESSAGE,
    }).then((confirmed) => {
      if (confirmed) blocker.proceed()
      else blocker.reset()
    })
  }, [blocker, isEdit])

  useEffect(() => {
    const handleBeforeUnload = (unloadEvent: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return
      unloadEvent.preventDefault()
      unloadEvent.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  const openDetail = useCallback(
    (id: string) =>
      navigate(pathKeys.personsTimelineDetail(id), { replace: true }),
    [navigate],
  )

  /** 온 곳을 알면 거기로(단계 이동은 히스토리를 쌓지 않으니 한 칸 뒤가 온 곳이다) */
  const leave = useCallback(() => {
    if (routeState?.from) navigate(-1)
    else
      goBackOr(
        navigate,
        personId
          ? pathKeys.personsTimelineDetail(personId)
          : pathKeys.personsTimeline(),
      )
  }, [navigate, personId, routeState?.from])

  // 저장 성공·취소 모두 위저드가 정산(캐시 무효화·dirty 해제) 뒤 onClose를 부른다. 수정 저장은 결과를
  // 볼 수 있어야 하니, 온 곳을 모르면(주소로 바로 열림) 그 인물 상세로 간다.
  const savedRef = useRef(false)
  const handleClose = useCallback(() => {
    if (savedRef.current && personId && !routeState?.from) openDetail(personId)
    else leave()
  }, [leave, openDetail, personId, routeState?.from])

  const handleCreatedAdvance = useCallback(
    (created: PersonRegisterCreatedSummary) => {
      const state: PersonRegisterRouteState = {
        from: routeState?.from,
        created,
      }
      navigate(`${pathKeys.personsTimelineEdit(created.id)}?step=6`, {
        replace: true,
        state,
      })
    },
    [navigate, routeState?.from],
  )

  const justCreated = isEdit ? (routeState?.created ?? null) : null

  const handleRegisterAnother = useCallback(() => {
    const params = new URLSearchParams()
    if (justCreated?.countryId) params.set('countryId', justCreated.countryId)
    else if (justCreated?.historicalCountryId)
      params.set('historicalCountryId', justCreated.historicalCountryId)
    const search = params.toString()
    navigate(
      `${pathKeys.personsTimelineCreate()}${search ? `?${search}` : ''}`,
      { replace: true, state: { from: routeState?.from } },
    )
  }, [justCreated, navigate, routeState?.from])

  return (
    <PersonRegisterWizard
      surface="page"
      isOpen
      editPersonId={personId}
      initialCountryId={searchParams.get('countryId')}
      initialHistoricalCountryId={searchParams.get('historicalCountryId')}
      step={step}
      onStepChange={handleStepChange}
      onDirtyChange={handleDirtyChange}
      resumeDraft={resumeDraft}
      onCreatedAdvance={handleCreatedAdvance}
      justCreated={justCreated}
      onRegisterAnother={handleRegisterAnother}
      onSuccess={() => {
        savedRef.current = true
      }}
      onViewDetail={openDetail}
      onClose={handleClose}
    />
  )
}
