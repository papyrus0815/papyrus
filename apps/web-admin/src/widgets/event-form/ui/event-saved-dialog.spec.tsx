import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { eventKeys } from '@/shared/api/event-query-keys'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EventSavedDialog } from './event-saved-dialog'

const EVENT_ID = 'ev-1'

function setup(options: { cached?: Record<string, unknown> | null; isEditMode?: boolean; queued?: string | null } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (options.cached !== null) {
    queryClient.setQueryData(eventKeys.detail(EVENT_ID), {
      id: EVENT_ID,
      title: '퐁트누아 전투',
      startDate: '1745-05-11',
      startDatePrecision: 'day',
      endDate: '1745-05-11',
      endDatePrecision: 'day',
      location: '퐁트누아',
      domain: 'MILITARY',
      background: '<p>오스트리아 왕위 계승 전쟁 중</p>',
      aftermath: '',
      eventSections: [],
      relatedCountries: [{ id: 'c1' }],
      relatedHistoricalCountries: [{ id: 'h1' }],
      relatedPersons: [],
      ...(options.cached ?? {}),
    })
  }
  const handlers = {
    onViewDetail: jest.fn(),
    onViewDetailWithAi: jest.fn(),
    onRegisterAnother: jest.fn(),
    onClose: jest.fn(),
  }
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <EventSavedDialog
        eventId={EVENT_ID}
        isEditMode={options.isEditMode ?? false}
        queuedNextTitle={options.queued ?? null}
        {...handlers}
        onRegisterAnother={options.isEditMode ? undefined : handlers.onRegisterAnother}
      />
    </QueryClientProvider>,
  )
  return handlers
}

describe('EventSavedDialog', () => {
  it('저장된 사건의 제목·기간·장소와 서술·참여 현황을 보여 준다', () => {
    setup()
    expect(screen.getByText('사건 등록 완료')).toBeInTheDocument()
    expect(screen.getByText('퐁트누아 전투')).toBeInTheDocument()
    // 하루짜리 사건은 날짜를 한 번만 쓴다
    expect(screen.getByText('1745년 5월 11일 · 퐁트누아')).toBeInTheDocument()
    expect(screen.getByText('참여 국가 2')).toBeInTheDocument()
    expect(screen.getByText('인물 0')).toBeInTheDocument()
    // 배경만 채워졌다 — 비어 있는 전개·여파를 AI 행이 안내한다
    expect(screen.getByText('비어 있는 칸(전개·여파)을 한 번에 씁니다')).toBeInTheDocument()
  })

  it('초기 포커스는 닫기 — 반사적 Enter가 화면을 떠나지 않게', async () => {
    setup()
    await waitFor(() => expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus())
    expect(screen.getByRole('button', { name: '상세 보기' })).not.toHaveFocus()
  })

  it('각 버튼이 자기 핸들러만 호출한다', () => {
    const handlers = setup()
    fireEvent.click(screen.getByRole('button', { name: '사건 계속 등록' }))
    expect(handlers.onRegisterAnother).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /배경·전개·여파 AI로 쓰기/ }))
    expect(handlers.onViewDetailWithAi).toHaveBeenLastCalledWith('narrative')
    fireEvent.click(screen.getByRole('button', { name: /AI로 빈 칸 채우기/ }))
    expect(handlers.onViewDetailWithAi).toHaveBeenLastCalledWith('gap-fill')
    fireEvent.click(screen.getByRole('button', { name: '상세 보기' }))
    expect(handlers.onViewDetail).toHaveBeenCalledTimes(1)
    expect(handlers.onClose).not.toHaveBeenCalled()
  })

  it('이어서 등록을 예약했으면 계속 등록 버튼이 그 사건 이름이 된다', () => {
    setup({ queued: '데팅겐 전투' })
    expect(screen.getByRole('button', { name: '‘데팅겐 전투’ 이어서 등록' })).toBeInTheDocument()
  })

  it('수정 모드는 계속 등록·AI 행 없이 닫기·상세 보기만', () => {
    setup({ isEditMode: true })
    expect(screen.getByText('사건 수정 완료')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '사건 계속 등록' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /AI로 빈 칸 채우기/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('캐시에 사건이 없어도 요약만 빠지고 창은 동작한다', () => {
    const handlers = setup({ cached: null })
    expect(screen.getByText('사건 등록 완료')).toBeInTheDocument()
    expect(screen.queryByLabelText('저장된 사건')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(handlers.onClose).toHaveBeenCalledTimes(1)
  })
})
