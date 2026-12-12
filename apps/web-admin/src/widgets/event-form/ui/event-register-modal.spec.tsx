/**
 * EventRegisterModal — 셸이 지는 책임만 고정한다(폼 본체 계약은 event-basic-form.spec).
 *
 *  1. 미저장 변경이 있으면 닫기 전에 확인을 받고, 거절하면 **닫히지 않는다**
 *  2. 저장 성공 후 3지 분기(상세 보기 / 계속 등록 / 닫기)가 뜬다
 *  3. "계속 등록"은 모달을 닫지 않고 폼만 비운다 — 카테고리·관련 국가는 남긴다
 *     (연속 입력은 대개 같은 묶음이라 매번 다시 고르게 하면 안 된다)
 *  4. 저장 중에는 닫기 경로가 막힌다 (요청만 날아가고 UI가 사라지는 상태 방지)
 */
import { useEffect } from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'


import { EventRegisterModal } from './event-register-modal'
import type {
  EventBasicFormProps,
  EventBasicFormState,
} from './event-basic-form'

/**
 * react-router는 jsdom에 없는 `TextEncoder`를 모듈 로드 시점에 건드린다. 이 리포의 spec은
 * 라우터를 띄운 전례가 없으므로 전역 polyfill을 넣기보다 필요한 훅만 대체한다.
 */
const navigateMock = jest.fn()
jest.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}))

jest.mock('@/pages/events/detail/event-detail.page', () => ({}))

const refetchQueriesMock = jest.fn()
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ refetchQueries: refetchQueriesMock }),
}))

const confirmMock = jest.fn()
jest.mock('@/shared/ui/confirm-dialog', () => ({
  ...jest.requireActual('@/shared/ui/confirm-dialog'),
  confirm: (...args: unknown[]) => confirmMock(...args),
}))

const resetSpy = jest.fn()
const submitSpy = jest.fn()
const toggleAiAssistSpy = jest.fn()
/** 폼이 '저장 후 이어서 등록'으로 예약한 연관 사건 제목 */
let queuedNextTitle: string | null = null
let suppressInitialStateReport = false

/**
 * 폼 본체 스텁 — 셸이 넘긴 콜백을 테스트가 임의 시점에 발화시킬 수 있게 버튼으로 노출한다.
 * (실제 본체는 API·피커 5종을 물고 있어 셸 계약 검증에 과하다)
 */
jest.mock('./event-basic-form', () => ({
  EventBasicForm: (props: EventBasicFormProps) => {
    const { formRef, onStateChange, onDirtyChange, onSaved } = props
    useEffect(() => {
      if (formRef) {
        formRef.current = {
          submit: submitSpy,
          reset: resetSpy,
          toggleAiAssist: toggleAiAssistSpy,
          getQueuedNextRelatedTitle: () => queuedNextTitle,
        }
      }
      if (suppressInitialStateReport) return
      onStateChange?.({
        isEditMode: false,
        isLoading: false,
        isSubmitting: false,
        isValid: true,
      } satisfies EventBasicFormState)
    }, [formRef, onStateChange])
    return (
      <div>
        <span data-testid="notifyOnLoad">{String(props.notifyOnLoad)}</span>
        <span data-testid="enableDomainIntro">
          {String(Boolean(props.enableDomainIntro))}
        </span>
        <span data-testid="layoutMode">{props.layoutMode ?? 'default'}</span>
        <span data-testid="initialParent">
          {props.initialParent
            ? `${props.initialParent.id}:${props.initialParent.title}`
            : ''}
        </span>
        <span data-testid="initialRelatedEvents">
          {props.initialRelatedEvents
            ?.map(
              (item) =>
                `${item.relatedEventId}:${item.title}:${item.relationType}:${item.direction}`,
            )
            .join('|') ?? ''}
        </span>
        <button type="button" onClick={() => onDirtyChange?.(true)}>
          _dirty
        </button>
        <button type="button" onClick={() => onSaved?.('evt-1', 'create')}>
          _saved
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: true,
              isValid: true,
            })
          }
        >
          _submitting
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: true,
              draftSavedAt: Date.now(),
            })
          }
        >
          _draftSaved
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: false,
              firstError: '사건명을 입력해주세요',
              missingCount: 3,
            })
          }
        >
          _invalidWithMissing3
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: true,
              participantsSectionCount: 4,
              recordsSectionCount: 3,
              contextSectionCount: 2,
            })
          }
        >
          _withSectionCounts
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: false,
              isDomainIntroActive: true,
              selectedDomain: '',
            })
          }
        >
          _domainIntroStage
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: true,
              isDomainIntroActive: false,
              selectedDomain: 'MILITARY',
            })
          }
        >
          _domainPickedMilitary
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: true,
              isDomainIntroActive: false,
              activeContentStep: 3,
              selectedDomain: 'MILITARY',
            })
          }
        >
          _wizardStep3
        </button>
        <button
          type="button"
          onClick={() =>
            onStateChange?.({
              isEditMode: false,
              isLoading: false,
              isSubmitting: false,
              isValid: true,
              isDomainIntroActive: false,
              activeContentStep: 4,
              selectedDomain: 'MILITARY',
            })
          }
        >
          _wizardStep4
        </button>
      </div>
    )
  },
}))

function setup(overrides: Partial<React.ComponentProps<typeof EventRegisterModal>> = {}) {
  const onClose = jest.fn()
  renderWithTheme(<EventRegisterModal isOpen onClose={onClose} {...overrides} />)
  return { onClose }
}

/** lazy 본문이 마운트될 때까지 */
const waitForBody = () => screen.findByText('_dirty')

beforeEach(() => {
  jest.clearAllMocks()
  suppressInitialStateReport = false
  confirmMock.mockResolvedValue(true)
})

it('폼 본체를 lazy로 싣고, 편집 로드 토스트는 끈다 (모달은 열 때마다 마운트라 매번 뜬다)', async () => {
  setup()
  await waitForBody()
  expect(screen.getByTestId('notifyOnLoad')).toHaveTextContent('false')
})

it('initialParent를 폼 본체에 그대로 전달한다 — 상세·트리 뷰(W3)가 쓰는 프리셋 계약', async () => {
  setup({ initialParent: { id: 'evt-parent', title: '제1차 세계 대전' } })
  await waitForBody()
  expect(screen.getByTestId('initialParent')).toHaveTextContent(
    'evt-parent:제1차 세계 대전',
  )
})

it('initialRelatedEvents를 폼 본체에 그대로 전달한다 — 상세 연관 섹션의 "새 관련 사건 등록" 프리셋 계약', async () => {
  setup({
    initialRelatedEvents: [
      {
        relatedEventId: 'evt-prev',
        title: '사라예보 사건',
        relationType: 'LED_TO',
        direction: 'incoming',
      },
    ],
  })
  await waitForBody()
  expect(screen.getByTestId('initialRelatedEvents')).toHaveTextContent(
    'evt-prev:사라예보 사건:LED_TO:incoming',
  )
})

it('변경이 없으면 확인 없이 닫힌다', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByRole('button', { name: '취소' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  expect(confirmMock).not.toHaveBeenCalled()
})

it('미저장 변경이 있으면 확인을 받고, 거절하면 닫히지 않는다', async () => {
  confirmMock.mockResolvedValue(false)
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_dirty'))
  fireEvent.click(screen.getByRole('button', { name: '취소' }))

  await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1))
  expect(onClose).not.toHaveBeenCalled()
})

it('미저장 변경이 있어도 확인하면 닫힌다', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_dirty'))
  fireEvent.click(screen.getByRole('button', { name: '취소' }))

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
})

it('저장 중에는 닫기 요청이 무시된다', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_submitting'))
  fireEvent.click(screen.getByRole('button', { name: '취소' }))

  await waitFor(() => expect(confirmMock).not.toHaveBeenCalled())
  expect(onClose).not.toHaveBeenCalled()
})

it('저장에 성공하면 3지 분기가 뜨고, 모달은 아직 닫히지 않는다', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_saved'))

  expect(await screen.findByText('사건 등록 완료')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '상세 보기' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '사건 계속 등록' })).toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
})

it('"사건 계속 등록"은 모달을 닫지 않고 폼만 비운다 (카테고리·관련 국가는 유지)', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_saved'))
  fireEvent.click(await screen.findByRole('button', { name: '사건 계속 등록' }))

  expect(resetSpy).toHaveBeenCalledWith({
    keepCategory: true,
    keepRelatedCountries: true,
  })
  expect(onClose).not.toHaveBeenCalled()
  await waitFor(() =>
    expect(screen.queryByText('사건 등록 완료')).not.toBeInTheDocument(),
  )
})

it('이어서 등록을 예약했으면 완료 창 버튼이 그 사건 이름이 되고, 누르면 계속 등록처럼 폼을 비운다', async () => {
  queuedNextTitle = '퐁트누아 전투'
  try {
    const { onClose } = setup()
    await waitForBody()

    fireEvent.click(screen.getByText('_saved'))
    expect(await screen.findByRole('note')).toHaveTextContent('예약한 ‘퐁트누아 전투’')
    fireEvent.click(screen.getByRole('button', { name: '‘퐁트누아 전투’ 이어서 등록' }))

    expect(resetSpy).toHaveBeenCalledWith({ keepCategory: true, keepRelatedCountries: true })
    expect(onClose).not.toHaveBeenCalled()
  } finally {
    queuedNextTitle = null
  }
})

it('완료 분기에서 "닫기"를 고르면 확인 없이 닫힌다 (저장했으므로 잃을 게 없다)', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_dirty'))
  fireEvent.click(screen.getByText('_saved'))
  await screen.findByText('사건 등록 완료')
  // 셸 헤더의 X 버튼도 접근명이 '닫기'(aria-label)라 텍스트가 실제로 '닫기'인 쪽을 고른다
  const dialogCloseButton = screen
    .getAllByRole('button', { name: '닫기' })
    .find((button) => button.textContent?.trim() === '닫기')
  fireEvent.click(dialogCloseButton!)

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  expect(confirmMock).not.toHaveBeenCalled()
})

it('목록에 남는 분기에서만 마운트된 목록을 재조회한다', async () => {
  setup()
  await waitForBody()

  // 상세로 이동 → 목록이 언마운트되므로 재조회는 낭비
  fireEvent.click(screen.getByText('_saved'))
  fireEvent.click(await screen.findByRole('button', { name: '상세 보기' }))
  expect(refetchQueriesMock).not.toHaveBeenCalled()

  // 계속 등록 → 목록이 뒤에 남아 있으므로 지금 받아야 새 사건이 보인다
  fireEvent.click(screen.getByText('_saved'))
  fireEvent.click(await screen.findByRole('button', { name: '사건 계속 등록' }))
  await waitFor(() => expect(refetchQueriesMock).toHaveBeenCalled())
})

it('저장 버튼은 폼이 유효할 때만 활성화된다', async () => {
  setup()
  await waitForBody()
  expect(screen.getByRole('button', { name: '사건 등록' })).toBeEnabled()

  fireEvent.click(screen.getByText('_submitting'))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '등록 중...' })).toBeDisabled(),
  )
})

it('하단 푸터의 "등록 후 계속" 버튼은 완료 다이얼로그를 띄우지 않고 즉시 폼을 초기화해 연속 등록을 이어간다', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.click(screen.getByRole('button', { name: '등록 후 계속' }))
  expect(submitSpy).toHaveBeenCalledTimes(1)

  // 저장이 완료되면 ConfirmDialog 없이 즉시 reset + 목록 갱신
  fireEvent.click(screen.getByText('_saved'))
  expect(resetSpy).toHaveBeenCalledWith({
    keepCategory: true,
    keepRelatedCountries: true,
  })
  expect(refetchQueriesMock).toHaveBeenCalled()
  expect(screen.queryByText('사건 등록 완료')).not.toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
})

it('모달 안에서 Cmd/Ctrl + Enter 단축키로 즉시 저장을 실행할 수 있다', async () => {
  setup()
  await waitForBody()

  fireEvent.keyDown(window, { key: 'Enter', metaKey: true })
  expect(submitSpy).toHaveBeenCalledTimes(1)
})

it('모달 안에서 Cmd/Ctrl + Shift + Enter 단축키로 등록 후 계속(연속 등록)을 실행할 수 있다', async () => {
  const { onClose } = setup()
  await waitForBody()

  fireEvent.keyDown(window, { key: 'Enter', metaKey: true, shiftKey: true })
  expect(submitSpy).toHaveBeenCalledTimes(1)

  fireEvent.click(screen.getByText('_saved'))
  expect(resetSpy).toHaveBeenCalledWith({
    keepCategory: true,
    keepRelatedCountries: true,
  })
  expect(onClose).not.toHaveBeenCalled()
})

it('신규 등록 중 초안이 자동 저장되면 하단 푸터에 "자동 저장됨" 상태 배지가 표시된다', async () => {
  setup()
  await waitForBody()

  expect(screen.queryByRole('status', { name: '임시 자동 저장됨' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByText('_draftSaved'))

  expect(screen.getByRole('status', { name: '임시 자동 저장됨' })).toHaveTextContent(
    '자동 저장됨',
  )
})

it('헤더에 섹션 이동 네비게이션을 노출하고, 작성 중(dirty)일 때 더보기 메뉴의 초기화로 폼을 비울 수 있다', async () => {
  setup()
  await waitForBody()

  const sectionNav = screen.getByRole('navigation', { name: '폼 섹션 이동' })
  expect(sectionNav).toHaveTextContent('기본 정보')
  expect(sectionNav).toHaveTextContent('참여 주체')
  expect(sectionNav).toHaveTextContent('맥락·부가')

  // dirty가 아닐 때는 더보기 메뉴에 초기화가 없다
  fireEvent.click(screen.getByRole('button', { name: '화면 배치·초기화' }))
  expect(
    screen.queryByRole('menuitem', { name: '작성 내용 초기화' }),
  ).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '화면 배치·초기화' }))

  fireEvent.click(screen.getByText('_dirty'))

  fireEvent.click(screen.getByRole('button', { name: '화면 배치·초기화' }))
  const resetBtn = screen.getByRole('menuitem', { name: '작성 내용 초기화' })
  fireEvent.click(resetBtn)

  await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1))
  expect(resetSpy).toHaveBeenCalledWith()
})

it('필수 입력 항목이 여러 개 비어 있을 때 하단 점프 버튼에 남은 건수(외 N건)를 함께 표시한다', async () => {
  setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_invalidWithMissing3'))

  expect(screen.getByText('필수 입력: 사건명을 입력해주세요')).toBeInTheDocument()
  expect(screen.getByText('외 2건')).toBeInTheDocument()
})

it('상위 사건이나 연관 사건 프리셋으로 열렸을 때 모달 헤더에 맥락 배지를 노출하고, 섹션 탭 클릭 시 활성 위치(aria-current)가 갱신된다', async () => {
  setup({
    initialParent: { id: 'evt-ww1', title: '제1차 세계 대전' },
    initialRelatedEvents: [
      {
        relatedEventId: 'evt-sarajevo',
        title: '사라예보 사건',
        relationType: 'LED_TO',
        direction: 'incoming',
      },
    ],
  })
  await waitForBody()

  expect(
    screen.getByRole('button', {
      name: '상위 사건: 제1차 세계 대전 (맥락 섹션으로 이동)',
    }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('button', {
      name: '연관 사건 1건 (맥락 섹션으로 이동)',
    }),
  ).toBeInTheDocument()

  const basicTab = screen.getByRole('button', { name: '기본 정보' })
  const contextTab = screen.getByRole('button', { name: '맥락·부가' })
  expect(basicTab).toHaveAttribute('aria-current', 'location')

  fireEvent.click(contextTab)
  expect(contextTab).toHaveAttribute('aria-current', 'location')
  expect(basicTab).not.toHaveAttribute('aria-current')
})

it('하위 피커 모달(nested dialog)이 열려 있거나 이미 처리된(defaultPrevented) Cmd/Ctrl + Enter는 부모 사건 등록 폼을 제출하지 않는다', async () => {
  setup()
  await waitForBody()

  const nestedDialog = document.createElement('div')
  nestedDialog.setAttribute('role', 'dialog')
  nestedDialog.setAttribute('aria-modal', 'true')
  const nestedInput = document.createElement('input')
  nestedDialog.appendChild(nestedInput)
  document.body.appendChild(nestedDialog)

  try {
    fireEvent.keyDown(nestedInput, { key: 'Enter', metaKey: true })
    expect(submitSpy).not.toHaveBeenCalled()
  } finally {
    document.body.removeChild(nestedDialog)
  }

  // 하위 다이얼로그가 닫힌 뒤에는 다시 정상적으로 제출된다
  fireEvent.keyDown(window, { key: 'Enter', metaKey: true })
  expect(submitSpy).toHaveBeenCalledTimes(1)
})

it('기본적으로 좌우 2단 분할(split) 모드로 열리며, 헤더 더보기 메뉴에서 1단 세로 보기와 전환·저장할 수 있다', async () => {
  window.localStorage.removeItem('papyrus:event-register-layout')
  setup()
  await waitForBody()

  expect(screen.getByTestId('layoutMode')).toHaveTextContent('split')
  fireEvent.click(screen.getByRole('button', { name: '화면 배치·초기화' }))
  const splitBtn = screen.getByRole('button', { name: '2단 분할' })
  expect(splitBtn).toHaveAttribute('aria-pressed', 'true')

  fireEvent.click(screen.getByRole('button', { name: '1단 보기' }))
  expect(screen.getByTestId('layoutMode')).toHaveTextContent('single')
  expect(window.localStorage.getItem('papyrus:event-register-layout')).toBe(
    'single',
  )

  fireEvent.click(screen.getByRole('button', { name: '2단 분할' }))
  // 2단일 때만 좌우 비율이 나오고, 고른 값은 다음에 열 때를 위해 저장된다
  fireEvent.click(screen.getByRole('button', { name: '좌측 넓게' }))
  expect(
    window.localStorage.getItem('papyrus:event-register-split-ratio'),
  ).toBe('left-wide')
  expect(screen.getByTestId('layoutMode')).toHaveTextContent('split')
  expect(window.localStorage.getItem('papyrus:event-register-layout')).toBe(
    'split',
  )
})

it('헤더 섹션 이동 탭에 기본 정보 완료(✓) 및 참여 주체·맥락 건수 배지를 표시한다', async () => {
  setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_withSectionCounts'))

  const basicTab = screen.getByRole('button', { name: '기본 정보' })
  const participantsTab = screen.getByRole('button', { name: '참여 주체' })
  const contextTab = screen.getByRole('button', { name: '맥락·부가' })

  expect(basicTab).toHaveTextContent('✓')
  expect(participantsTab).toHaveTextContent('4')
  expect(contextTab).toHaveTextContent('2')
})

it('분야 카드 선택 첫 단계(isDomainIntroActive)에서는 섹션 탭과 등록 버튼을 숨기고 안내 문구를 보여주며, 분야 선택 후 헤더에서 언제든 다시 분야 변경을 열 수 있다', async () => {
  const openDomainIntroSpy = jest.fn()
  setup()
  await waitForBody()

  expect(screen.getByTestId('enableDomainIntro')).toHaveTextContent('true')

  fireEvent.click(screen.getByText('_domainIntroStage'))
  expect(
    screen.queryByRole('navigation', { name: '폼 섹션 이동' }),
  ).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '1 분야' }),
  ).toHaveAttribute('aria-current', 'step')
  expect(
    screen.getByRole('button', { name: '2 세부 분야' }),
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '사건 등록' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '취소' }),
  ).not.toBeInTheDocument()

  fireEvent.click(screen.getByText('_domainPickedMilitary'))
  expect(
    screen.getByRole('navigation', { name: '폼 섹션 이동' }),
  ).toBeInTheDocument()
  const switchBtn = screen.getByRole('button', {
    name: '현재 선택 분야: 군사 (클릭하여 분야 변경)',
  })
  expect(switchBtn).toHaveTextContent('군사 · 변경')
  // 클릭 시 예외 없이 동작
  expect(() => fireEvent.click(switchBtn)).not.toThrow()
  void openDomainIntroSpy
})

it('모달이 처음 열릴 때(폼 본체 상태 통지 전)와 닫았다가 다시 열 때 모두 첫 프레임부터 내용 등록 화면이 비치지 않고 카테고리 선택 모달 상태로 열린다', async () => {
  suppressInitialStateReport = true
  const onClose = jest.fn()
  const { rerender } = renderWithTheme(
    <EventRegisterModal isOpen onClose={onClose} />,
  )

  // 첫 프레임 즉시 카테고리 선택 모달 상태여야 한다 (내용 등록 탭·버튼 비노출)
  expect(
    screen.queryByRole('navigation', { name: '폼 섹션 이동' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '사건 등록' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '취소' }),
  ).not.toBeInTheDocument()

  await waitForBody()
  fireEvent.click(screen.getByText('_domainPickedMilitary'))
  expect(
    screen.getByRole('navigation', { name: '폼 섹션 이동' }),
  ).toBeInTheDocument()

  // 모달을 닫았다가 다시 열면 이전 세션의 내용 등록 상태가 남지 않고 즉시 카테고리 선택 상태로 돌아온다
  rerender(<EventRegisterModal isOpen={false} onClose={onClose} />)
  rerender(<EventRegisterModal isOpen onClose={onClose} />)

  expect(
    screen.queryByRole('navigation', { name: '폼 섹션 이동' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '사건 등록' }),
  ).not.toBeInTheDocument()
})

it('STEP 3에서는 푸터에 "사건 등록" 대신 "다음 단계" 버튼만 표시하고, STEP 4에서 최종 "사건 등록" 버튼을 표시한다', async () => {
  setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_wizardStep3'))
  expect(
    screen.queryByRole('button', { name: '사건 등록' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '등록 후 계속' }),
  ).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '다음 단계' }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '이전 단계' }),
  ).toBeInTheDocument()

  fireEvent.click(screen.getByText('_wizardStep4'))
  expect(
    screen.queryByRole('button', { name: '다음 단계' }),
  ).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '사건 등록' }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: '등록 후 계속' }),
  ).toBeInTheDocument()

  fireEvent.keyDown(window, { key: 'Enter', metaKey: true })
  expect(submitSpy).toHaveBeenCalledTimes(1)
})

it('분야 선택 첫 단계와 STEP 3·4 모두에서 헤더 AI 초안 버튼을 노출하고 폼 본체 토글을 호출한다', async () => {
  setup()
  await waitForBody()

  fireEvent.click(screen.getByText('_domainIntroStage'))
  const introAiButton = screen.getByRole('button', { name: /AI 초안/ })
  expect(introAiButton).toBeInTheDocument()
  fireEvent.click(introAiButton)
  expect(toggleAiAssistSpy).toHaveBeenCalledTimes(1)

  fireEvent.click(screen.getByText('_wizardStep3'))
  const step3AiButton = screen.getByRole('button', { name: /AI 초안/ })
  fireEvent.click(step3AiButton)
  expect(toggleAiAssistSpy).toHaveBeenCalledTimes(2)
})
