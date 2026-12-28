import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { RECENT_EVENTS_STORAGE_KEY } from '@/shared/hooks/use-recent-events.hook'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import DashboardPage, { parseHistoricalYearInput } from './dashboard.page'

const mockNavigate = jest.fn()
const mockOpenCreateEvent = jest.fn()

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}))

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api-env', () => ({ API_BASE_URL: '' }))
jest.mock('@/shared/api/api.service', () => ({}))

jest.mock('@/entities/session', () => ({
  sessionQueryOptions: {
    queryKey: ['session'],
    queryFn: async () => ({ account: '태영' }),
  },
}))

jest.mock('@/shared/api/events', () => ({
  EVENTS_LIMIT_ALL: 500,
  getAllEvents: async () => [
    {
      id: 'ev-1',
      title: '베스트팔렌 조약 체결',
      domain: 'DIPLOMACY',
      type: 'TREATY',
      startEra: 'AD',
      startYear: 1648,
      startMonth: 10,
      description: '<p>30년 전쟁을 종결한 유럽 외교 질서의 전환점</p>',
      relatedCountries: [{ id: 'c-fr', name: '프랑스', flagEmoji: '🇫🇷' }],
      relatedHistoricalCountries: [],
    },
    {
      id: 'ev-gap',
      title: '미완성 전투 기록',
      domain: 'MILITARY',
      type: 'BATTLE',
      startEra: 'AD',
      startYear: 1805,
      startMonth: 12,
      description: '',
      relatedCountries: [],
      relatedHistoricalCountries: [],
    },
  ],
  getEventsOnThisDay: async () => [
    {
      id: 'ev-today',
      title: '시네마토그라프 첫 유료 상영',
      domain: 'CULTURE',
      type: null,
      startEra: 'AD',
      startYear: 1895,
      description: '뤼미에르 형제의 첫 유료 영화 상영',
    },
  ],
}))

jest.mock('@/widgets/command-palette', () => ({
  useCommandPaletteStore: (
    selector: (store: { openPalette: () => void }) => unknown,
  ) => selector({ openPalette: jest.fn() }),
}))

jest.mock('@/widgets/event-form/model/use-event-register-modal-url', () => ({
  useEventRegisterModalUrl: () => ({
    isOpen: false,
    open: mockOpenCreateEvent,
    close: jest.fn(),
    onDirtyChange: jest.fn(),
  }),
}))

jest.mock('@/widgets/event-form/ui/event-register-modal', () => ({
  EventRegisterModal: () => null,
}))

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DashboardPage — 역사 시계 & 타임머신 데스크', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockNavigate.mockReset()
    mockOpenCreateEvent.mockReset()
  })

  it('parseHistoricalYearInput — 서기·기원전 연도 입력을 부호 있는 연도로 해석하고 일반 질의는 null을 돌려준다', () => {
    expect(parseHistoricalYearInput('1592')).toBe(1592)
    expect(parseHistoricalYearInput('1592년')).toBe(1592)
    expect(parseHistoricalYearInput('기원전 221')).toBe(-221)
    expect(parseHistoricalYearInput('BC 44년')).toBe(-44)
    expect(parseHistoricalYearInput('베스트팔렌 조약')).toBeNull()
  })

  it('초대형 시계와 N년 전 오늘 브리지, 연도 타임머신 이동, 시대 점프, 역사 산책, 연대기 카드를 동작시킨다', async () => {
    window.localStorage.setItem(
      RECENT_EVENTS_STORAGE_KEY,
      JSON.stringify(['ev-1']),
    )

    renderDashboard()

    // 1) 초대형 역사 시계(서기 YYYY년) + N년 전 오늘 타임캡슐 브리지
    expect(screen.getByText(/서기 \d{4}년/)).toBeInTheDocument()
    expect(screen.getByLabelText(/현재 시각 \d{2}시 \d{2}분/)).toBeInTheDocument()
    expect(
      await screen.findByRole('button', {
        name: /년 전 오늘\s+시네마토그라프 첫 유료 상영/,
      }),
    ).toBeInTheDocument()

    // 2) 연도('1592') 입력 시 세계 수장 지도 타임머신으로 이동
    const searchInput = screen.getByLabelText('연도 시간여행 또는 사료 질문 입력')
    fireEvent.change(searchInput, { target: { value: '1592' } })
    expect(screen.getByText('1592년 세계 지도')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: '1592년 세계 지도로 시간여행' }),
    )
    expect(mockNavigate).toHaveBeenCalledWith('/heads-of-state/atlas/?year=1592')

    // 3) 일반 사료 질문 입력 시 AI 코파일럿으로 이동
    fireEvent.change(searchInput, { target: { value: '임진왜란 참전 시점' } })
    fireEvent.click(screen.getByRole('button', { name: '리서치 질문 보내기' }))
    expect(mockNavigate).toHaveBeenCalledWith(
      `/ai-copilot?q=${encodeURIComponent('임진왜란 참전 시점')}`,
    )

    // 4) 시대 점프 알약 및 역사 산책
    fireEvent.click(screen.getByRole('button', { name: '19세기' }))
    expect(mockNavigate).toHaveBeenCalledWith('/events/?century=19')

    fireEvent.click(screen.getByRole('button', { name: '역사 산책' }))
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringMatching(/^\/events\/ev-/),
    )

    // 5) 연대기 카드(1648년 · N년 전 + 국기 🇫🇷) 및 다듬을 사료 탭
    expect(await screen.findByText('베스트팔렌 조약 체결')).toBeInTheDocument()
    expect(screen.getByText('🇫🇷')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('tab', { name: /다듬을 사료/ }))
    await waitFor(() => {
      expect(screen.getByText('미완성 전투 기록')).toBeInTheDocument()
      expect(screen.getByText('개요·참여국 비어 있음')).toBeInTheDocument()
    })
  })
})
