import { useEffect } from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import type {
  EventBasicFormProps,
  EventBasicFormState,
} from '@/widgets/event-form/ui/event-basic-form'

import EventCreateStudioPage from './event-create.page'

const mockNavigate = jest.fn()
const mockSetSearchParams = jest.fn()
let mockSearchParams = new URLSearchParams()
let mockLocationState: unknown = null
let mockReportedState: Partial<EventBasicFormState> = {}
let capturedBlockerPredicate:
  | ((args: {
      currentLocation: { pathname: string }
      nextLocation: { pathname: string }
    }) => boolean)
  | null = null

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({
    key: 'test',
    pathname: '/events/create/',
    search: mockSearchParams.toString()
      ? `?${mockSearchParams.toString()}`
      : '',
    state: mockLocationState,
  }),
  useNavigationType: () => 'PUSH',
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
  useBlocker: (
    predicate: (args: {
      currentLocation: { pathname: string }
      nextLocation: { pathname: string }
    }) => boolean,
  ) => {
    capturedBlockerPredicate = predicate
    return { state: 'unblocked', proceed: jest.fn(), reset: jest.fn() }
  },
}))

const mockNotifyInfo = jest.fn()
jest.mock('@/shared/ui/toast', () => ({
  notify: {
    info: (...args: unknown[]) => mockNotifyInfo(...args),
    success: jest.fn(),
    error: jest.fn(),
  },
}))

jest.mock('@/pages/events/detail/event-detail.page', () => ({}))

let capturedFormProps: EventBasicFormProps | null = null
const mockSubmit = jest.fn()
const mockReset = jest.fn()
const mockGoToStudioStep = jest.fn()
const mockOpenDomainIntro = jest.fn()
const mockToggleAiAssist = jest.fn()
const mockOpenAiAssist = jest.fn()
const mockBatchCreateReady = jest
  .fn()
  .mockResolvedValue({ createdCount: 2, skippedCount: 0 })

jest.mock('@/widgets/event-form/ui/event-basic-form', () => ({
  EventBasicForm: (props: EventBasicFormProps) => {
    capturedFormProps = props
    const { formRef, onStateChange, onDirtyChange, onSaved } = props
    useEffect(() => {
      if (formRef && 'current' in formRef) {
        ;(
          formRef as { current: unknown }
        ).current = {
          submit: mockSubmit,
          reset: mockReset,
          goToStudioStep: mockGoToStudioStep,
          openDomainIntro: mockOpenDomainIntro,
          toggleAiAssist: mockToggleAiAssist,
          openAiAssist: mockOpenAiAssist,
          batchCreateReadyCandidates: mockBatchCreateReady,
          getQueuedNextRelatedTitle: () => null,
        }
      }
      onDirtyChange?.(true)
      onStateChange?.({
        isEditMode: false,
        isLoading: false,
        isSubmitting: false,
        isValid: true,
        missingCount: 0,
        isDomainIntroActive: false,
        activeContentStep: 3,
        activeStudioStep: 2,
        hasActorsStep: true,
        actorsStepLabel: '진영 · 인물',
        selectedDomain: 'MILITARY',
        participantsSectionCount: 3,
        recordsSectionCount: 4,
        contextSectionCount: 1,
        aiPendingCount: 0,
        aiBatchReadyCount: 0,
        aiPendingByStep: {
          step3Countries: 0,
          step4Actors: 0,
          step5Context: 0,
        },
        ...mockReportedState,
      })
    }, [formRef, onDirtyChange, onStateChange])

    return (
      <div data-testid="studio-event-basic-form">
        <input id="event-form-title" aria-label="사건명" />
        <button
          type="button"
          onClick={() => onSaved?.('ev-created-1', 'create')}
        >
          trigger-save
        </button>
      </div>
    )
  },
}))

function renderStudioPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <EventCreateStudioPage />
    </QueryClientProvider>,
  )
}

describe('EventCreateStudioPage (/events/create — 5스텝 스튜디오)', () => {
  beforeEach(() => {
    capturedFormProps = null
    capturedBlockerPredicate = null
    mockNavigate.mockReset()
    mockSetSearchParams.mockReset()
    mockSubmit.mockReset()
    mockReset.mockReset()
    mockGoToStudioStep.mockReset()
    mockOpenDomainIntro.mockReset()
    mockToggleAiAssist.mockReset()
    mockOpenAiAssist.mockReset()
    mockNotifyInfo.mockReset()
    mockBatchCreateReady.mockClear()
    mockSearchParams = new URLSearchParams()
    mockLocationState = null
    mockReportedState = {}
  })

  it('5스텝 전환 시 URL ?step= 쿼리를 동기화하고 Alt+ArrowRight 단축키 및 같은 페이지 내 뒤로가기 허용을 지원한다', () => {
    mockLocationState = {
      from: '/events/?century=16',
      initialDomain: 'MILITARY',
    }
    renderStudioPage()

    expect(
      screen.getByRole('heading', { name: '새 사건 등록' }),
    ).toBeInTheDocument()
    expect(capturedFormProps?.aiSidebarMode).toBe(true)
    expect(capturedFormProps?.enableDomainIntro).toBe(true)

    // 스텝 클릭 → URL ?step=3 push 동기화 (진입 routeState 보존)
    fireEvent.click(screen.getByRole('button', { name: /3\. 참여 국가/ }))
    expect(mockGoToStudioStep).toHaveBeenCalledWith(3)
    expect(mockSetSearchParams).toHaveBeenCalledWith(
      expect.any(URLSearchParams),
      expect.objectContaining({
        replace: false,
        state: mockLocationState,
      }),
    )
    const pushedParams = mockSetSearchParams.mock.calls[0][0] as URLSearchParams
    expect(pushedParams.get('step')).toBe('3')

    // Alt + ArrowRight → 현재 2단계에서 3단계로 키보드 이동
    mockGoToStudioStep.mockClear()
    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true })
    expect(mockGoToStudioStep).toHaveBeenCalledWith(3)

    // 같은 /events/create/ 내부의 ?step= 뒤로가기는 차단하지 않고, 외부 경로 이탈만 차단
    expect(
      capturedBlockerPredicate?.({
        currentLocation: { pathname: '/events/create/' },
        nextLocation: { pathname: '/events/create/' },
      }),
    ).toBe(false)
    expect(
      capturedBlockerPredicate?.({
        currentLocation: { pathname: '/events/create/' },
        nextLocation: { pathname: '/events/' },
      }),
    ).toBe(true)

    // 미해결 AI 후보가 0건일 때는 2단계에서 바로 1클릭 저장
    fireEvent.click(screen.getByRole('button', { name: '사건 등록' }))
    expect(mockSubmit).toHaveBeenCalledTimes(1)
  })

  it('미등록 AI 후보가 남은 채 사건 등록을 누르면 증발 방지 가드를 열어 [함께 생성하고 저장] 및 [남은 후보 먼저 확인하기]를 처리한다', async () => {
    mockReportedState = {
      aiPendingCount: 3,
      aiBatchReadyCount: 2,
      aiPendingByStep: {
        step3Countries: 1,
        step4Actors: 2,
        step5Context: 0,
      },
    }
    renderStudioPage()

    // 1) 저장 클릭 시 즉시 submit하지 않고 증발 방지 확인 바를 연다
    fireEvent.click(screen.getByRole('button', { name: '사건 등록' }))
    expect(mockSubmit).not.toHaveBeenCalled()
    expect(
      screen.getByRole('alertdialog', { name: '미등록 AI 후보 저장 확인' }),
    ).toBeInTheDocument()

    // 2) '남은 후보 먼저 확인하기' 클릭 시 AI 사이드바를 열고 미등록 후보가 있는 첫 스텝(3단계)으로 이동
    fireEvent.click(
      screen.getByRole('button', { name: '남은 후보 먼저 확인하기' }),
    )
    expect(mockOpenAiAssist).toHaveBeenCalledTimes(1)
    expect(mockGoToStudioStep).toHaveBeenCalledWith(3)

    // 3) 다시 저장 → '확실한 후보 2건 함께 생성하고 저장' 클릭 시 일괄 생성 완료 후 다음 커밋에 submit 실행
    fireEvent.click(screen.getByRole('button', { name: '사건 등록' }))
    fireEvent.click(
      screen.getByRole('button', {
        name: /확실한 후보 2건 함께 생성하고 저장/,
      }),
    )
    await waitFor(() => {
      expect(mockBatchCreateReady).toHaveBeenCalledTimes(1)
      expect(mockSubmit).toHaveBeenCalledTimes(1)
    })
  })

  it('단계를 누른 뒤 주소가 아직 옛 단계여도 화면을 되돌리지 않고, 같은 단계를 두 번 쌓지 않는다', () => {
    mockSearchParams = new URLSearchParams('step=2')
    renderStudioPage()
    mockGoToStudioStep.mockClear()
    mockSetSearchParams.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /3\. 참여 국가/ }))
    // 폼은 이미 3단계, 주소(mockSearchParams)는 아직 step=2
    act(() => {
      capturedFormProps?.onStateChange?.({
        isEditMode: false,
        isLoading: false,
        isSubmitting: false,
        isValid: true,
        isDomainIntroActive: false,
        activeStudioStep: 3,
        hasActorsStep: true,
      })
    })

    expect(mockGoToStudioStep.mock.calls).toEqual([[3]])
    expect(mockSetSearchParams).toHaveBeenCalledTimes(1)
  })

  it('?step=4 딥링크·새로고침 진입 시 임시초안 자동 복원(autoRestoreDraftOnMount)과 해당 스텝 이동을 수행한다', () => {
    mockSearchParams = new URLSearchParams('step=4')
    renderStudioPage()

    expect(capturedFormProps?.autoRestoreDraftOnMount).toBe(true)
    expect(mockGoToStudioStep).toHaveBeenCalledWith(4)
  })

  it('주체·진영 패싯이 없는 유형(hasActorsStep: false)에서는 4단계 주체 스텝을 숨기고 4. 맥락 · 위치로 자동 축약한다', () => {
    mockReportedState = {
      hasActorsStep: false,
      selectedDomain: 'SOCIETY',
    }
    renderStudioPage()

    expect(
      screen.queryByRole('button', { name: /진영 · 인물/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /4\. 맥락 · 위치/ }),
    ).toBeInTheDocument()
  })

  it('필수값이 비어 있을 때 헤더에 필수 입력 문구를 띄우지 않고, 사건 등록 클릭 시 해당 스텝·입력칸으로 바로 이동한다', () => {
    jest.useFakeTimers()
    try {
      mockReportedState = {
        isValid: false,
        missingCount: 2,
        firstError: '사건명을 입력해주세요',
        activeStudioStep: 3,
      }
      renderStudioPage()

      expect(screen.queryByText(/필수 입력:/)).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /사건 등록/ }))
      expect(mockSubmit).not.toHaveBeenCalled()
      expect(mockNotifyInfo).toHaveBeenCalledWith('사건명을 입력해주세요')
      expect(mockGoToStudioStep).toHaveBeenCalledWith(2)

      jest.advanceTimersByTime(80)
      expect(document.activeElement).toBe(
        document.getElementById('event-form-title'),
      )
    } finally {
      jest.useRealTimers()
    }
  })

  it('상단 좌측 사건 목록 버튼 클릭 시 스텝 히스토리에 갇히지 않고 사건 목록(필터 URL 보존 또는 /events/)으로 이동한다', () => {
    mockReportedState = { isValid: false }
    // dirty=false 상태로 만들어 확인 창 없이 즉시 이동 검증
    mockLocationState = { from: '/events/?century=16' }
    renderStudioPage()

    // dirty 해제 시뮬레이션 후 '사건 목록' 클릭
    act(() => {
      capturedFormProps?.onDirtyChange?.(false)
    })
    fireEvent.click(screen.getByRole('button', { name: '사건 목록으로 이동' }))
    expect(mockNavigate).toHaveBeenCalledWith('/events/?century=16')
  })
})
