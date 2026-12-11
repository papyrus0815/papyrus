import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EthnicityDashboardSection } from './ethnicity-dashboard-section.widget'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/api/upload', () => ({ getUploadImageUrl: (url: string) => url }))
jest.mock('@/shared/ui/toast', () => ({ notify: { success: jest.fn(), error: jest.fn() } }))
jest.mock('@/shared/ui/confirm-dialog', () => ({ confirm: jest.fn() }))
/** 모달·AI 패널은 따로 — 여기서는 열렸는지만 본다 */
jest.mock('@/widgets/ethnicity/ui/ethnicity-form-modal', () => ({
  EthnicityFormModal: ({ isOpen, editing, presetParentId }: { isOpen: boolean; editing: { name: string } | null; presetParentId: string | null }) =>
    isOpen ? <div role="dialog">{editing ? `수정:${editing.name}` : `등록:${presetParentId ?? '-'}`}</div> : null,
}))
jest.mock('@/widgets/ethnicity/ui/ethnicity-detail-view', () => ({
  EthnicityDetailView: ({ ethnicity, onBack, onAddChild }: { ethnicity: { name: string }; onBack: () => void; onAddChild: () => void }) => (
    <section aria-label={`${ethnicity.name} 상세`}>
      <button type="button" onClick={onBack}>민족 목록</button>
      <button type="button" onClick={onAddChild}>하위 민족</button>
    </section>
  ),
}))

const ethnicity = (id: string, name: string, parentId: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  nameLocal: null,
  description: null,
  thumbnailUrl: null,
  parentId,
  createdAt: '',
  updatedAt: '',
  ...extra,
})

const LIST = [
  ethnicity('germanic', '게르만족', null, { nameLocal: 'Germanic peoples', childCount: 1 }),
  ethnicity('east', '동게르만족', 'germanic', { childCount: 1 }),
  ethnicity('goths', '고트족', 'east', { nameLocal: 'Goths', description: '동게르만 민족.', historicalCountryCount: 1, presenceCount: 3, spanStartYear: -100, spanEndYear: 720 }),
  ethnicity('huns', '훈족', null),
]

jest.mock('@/features/ethnicity/use-ethnicities.hook', () => ({
  useEthnicities: () => ({ data: LIST, isLoading: false, isError: false, refetch: jest.fn() }),
  useCreateEthnicity: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateEthnicity: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteEthnicity: () => ({ mutateAsync: jest.fn(), isPending: false }),
}))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.search}</output>
}

function renderPage(initialEntry = '/ethnicity/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/ethnicity/"
            element={
              <>
                <EthnicityDashboardSection />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
  if (!('escape' in CSS)) (CSS as unknown as { escape: (value: string) => string }).escape = (value) => value
})

describe('EthnicityDashboardSection', () => {
  const rowButtons = () =>
    screen.getAllByRole('button').filter((button) => button.closest('[data-ethnicity-id]') != null)

  it('상위 민족 아래로 계보를 펴고, 하위·나라 수를 보인다', () => {
    renderPage()
    const rows = rowButtons().map((button) => button.textContent ?? '')
    expect(rows[0]).toContain('게르만족')
    expect(rows[1]).toContain('동게르만족')
    expect(rows[2]).toContain('고트족')
    expect(rows[3]).toContain('훈족')
    expect(rows[2]).toContain('나라 1')
    expect(rows[2]).toContain('기록 3')
    expect(rows[3]).toContain('나라 0')
    expect(rows[3]).toContain('활동 시기 모름')
  })

  it('활동 시기 — 자기 시기가 없는 갈래는 하위 민족 시기를 모아 보인다', () => {
    renderPage()
    const rows = rowButtons().map((button) => button.textContent ?? '')
    expect(rows[2]).toContain('활동 시기 기원전 100–720')
    expect(rows[0]).toContain('활동 시기 기원전 100–720 (하위 민족 합)')
  })

  it('민족을 누르면 상세 화면으로, 목록으로 돌아올 수 있다', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /고트족/ }))
    expect(screen.getByTestId('location')).toHaveTextContent('?ethnicityId=goths')
    expect(screen.getByRole('region', { name: '고트족 상세' })).toBeInTheDocument()
    expect(screen.queryByRole('searchbox', { name: '민족 검색' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '민족 목록' }))
    expect(screen.getByTestId('location')).toHaveTextContent('')
    expect(screen.getByRole('searchbox', { name: '민족 검색' })).toBeInTheDocument()
  })

  it('상세의 하위 민족 추가는 그 민족을 상위로 채운 등록 창을 연다', () => {
    renderPage('/ethnicity/?ethnicityId=east')
    const detail = screen.getByRole('region', { name: '동게르만족 상세' })
    fireEvent.click(within(detail).getByRole('button', { name: '하위 민족' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('등록:east')
  })

  it('없는 민족이면 알리고 목록으로 돌아갈 수 있다', () => {
    renderPage('/ethnicity/?ethnicityId=nothing')
    expect(screen.getByRole('alert')).toHaveTextContent('민족을 찾을 수 없어요')
  })

  it('검색하면 맞는 민족과 그 조상만 남는다', () => {
    renderPage()
    fireEvent.change(screen.getByRole('searchbox', { name: '민족 검색' }), { target: { value: 'goths' } })
    const names = rowButtons().map((button) => button.textContent ?? '')
    expect(names).toHaveLength(3)
    expect(names.some((name) => name.includes('훈족'))).toBe(false)
  })
})
