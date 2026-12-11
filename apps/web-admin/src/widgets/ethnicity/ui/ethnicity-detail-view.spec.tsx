import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EthnicityDetailView } from './ethnicity-detail-view'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/ui/toast', () => ({ notify: { success: jest.fn(), error: jest.fn() } }))
jest.mock('@/shared/ui/confirm-dialog', () => ({ confirm: jest.fn() }))
/** 지도는 그려진 도형 목록만 본다 (Google·Leaflet은 jsdom에서 그리지 않는다) */
jest.mock('./ethnicity-map', () => ({
  EthnicityMap: ({ features, year }: { features: Array<{ id: string; label: string }>; year: number | null }) => (
    <ul aria-label="지도 도형" data-year={year ?? 'all'}>
      {features.map((feature) => (
        <li key={feature.id}>{feature.label}</li>
      ))}
    </ul>
  ),
}))
jest.mock('./ethnicity-presences-ai-panel', () => ({ EthnicityPresencesAiPanel: () => <div>AI 기원 패널</div> }))
jest.mock('./ethnicity-countries-ai-panel', () => ({ EthnicityCountriesAiPanel: () => <div>AI 나라 패널</div> }))
jest.mock('./ethnicity-presence-form-modal', () => ({
  EthnicityPresenceFormModal: ({ isOpen, editing }: { isOpen: boolean; editing: { regionLabel: string } | null }) =>
    isOpen ? <div role="dialog">{editing ? `고치기:${editing.regionLabel}` : '추가'}</div> : null,
}))

const mockGetLinks = jest.fn()
const mockGetPresences = jest.fn()
jest.mock('@/shared/api/ethnicity', () => ({
  ethnicityApi: {
    getLinks: (...args: unknown[]) => mockGetLinks(...args),
    getPresences: (...args: unknown[]) => mockGetPresences(...args),
    disconnectLinks: jest.fn(),
    deletePresence: jest.fn(),
    createPresences: jest.fn(),
    updatePresence: jest.fn(),
  },
}))

const GOTHS = {
  id: 'goths',
  name: '고트족',
  nameLocal: 'Goths',
  description: '동게르만 민족.',
  thumbnailUrl: null,
  parentId: 'east',
  languageFamily: '인도유럽어족 › 게르만어파 › 동게르만어군',
  legacyNote: null,
  createdAt: '',
  updatedAt: '',
}
const LIST = [GOTHS, { ...GOTHS, id: 'east', name: '동게르만족', nameLocal: null, parentId: null, languageFamily: null }]

function renderView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <EthnicityDetailView
          ethnicity={GOTHS}
          list={LIST}
          onBack={jest.fn()}
          onSelect={jest.fn()}
          onEdit={jest.fn()}
          onAddChild={jest.fn()}
          onDelete={jest.fn()}
          deleting={false}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  mockGetLinks.mockReset().mockResolvedValue({
    historicalCountries: [
      { id: 'visigoths', name: '서고트 왕국', periodLabel: '418–720', latitude: 39.8, longitude: -4, startYear: 418, endYear: 720 },
    ],
    countries: [],
  })
  mockGetPresences.mockReset().mockResolvedValue([
    { id: 'origin', ethnicityId: 'goths', kind: 'ORIGIN', startYear: -100, endYear: 100, regionLabel: '비스와강 하류', latitude: 54, longitude: 19, radiusKm: 150, path: null, note: '빌바르크 문화.' },
    { id: 'move', ethnicityId: 'goths', kind: 'MIGRATION', startYear: 375, endYear: 376, regionLabel: '도나우강 도하', latitude: null, longitude: null, radiusKm: null, path: [[48, 33], [44, 26]], note: null },
  ])
})

describe('EthnicityDetailView', () => {
  it('기록과 세운 나라를 지도와 연대표에 그린다', async () => {
    renderView()
    const map = screen.getByRole('list', { name: '지도 도형' })
    expect(await within(map).findByText('서고트 왕국')).toBeInTheDocument()
    expect(within(map).getByText('비스와강 하류')).toBeInTheDocument()
    expect(within(map).getByText('도나우강 도하')).toBeInTheDocument()

    const timeline = screen.getByRole('list', { name: '기원·이동 연대표' })
    expect(within(timeline).getAllByRole('listitem')[0]).toHaveTextContent('기원지기원전 100–100')
    expect(within(timeline).getAllByRole('listitem')[0]).toHaveTextContent('비스와강 하류')
    expect(screen.getByText('동게르만어군')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '계보' })).toHaveTextContent('동게르만족›고트족')
  })

  it('층을 끄면 지도에서 빠지고, 연대 막대로 시기를 고른다', async () => {
    renderView()
    const map = screen.getByRole('list', { name: '지도 도형' })
    await within(map).findByText('서고트 왕국')
    fireEvent.click(screen.getByRole('button', { name: /세운·관련 나라/ }))
    expect(within(map).queryByText('서고트 왕국')).not.toBeInTheDocument()

    expect(map).toHaveAttribute('data-year', 'all')
    fireEvent.change(screen.getByRole('slider', { name: '연도' }), { target: { value: '376' } })
    expect(map).toHaveAttribute('data-year', '376')
    fireEvent.click(screen.getByRole('button', { name: '전 시기' }))
    expect(map).toHaveAttribute('data-year', 'all')
  })

  it('AI 패널과 기록 추가·고치기 창을 연다', async () => {
    renderView()
    await screen.findByRole('list', { name: '기원·이동 연대표' })
    fireEvent.click(screen.getByRole('button', { name: /AI로 채우기/ }))
    expect(screen.getByText('AI 기원 패널')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^기록$/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('추가')
  })

  it('기록이 없으면 AI로 시작하는 안내를 크게 보인다', async () => {
    mockGetPresences.mockResolvedValue([])
    renderView()
    fireEvent.click(await screen.findByRole('button', { name: /AI로 기원·이동 채우기/ }))
    expect(screen.getByText('AI 기원 패널')).toBeInTheDocument()
  })
})
