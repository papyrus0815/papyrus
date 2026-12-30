import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { PersonCareerStep } from './person-career-step'

const mockGetDetail = jest.fn()
jest.mock('@/shared/api/persons-detail', () => ({
  getPersonDetailById: (...args: unknown[]) => mockGetDetail(...args),
}))
const mockDeleteCareer = jest.fn()
jest.mock('@/shared/api/person-career', () => ({
  personCareerApi: {
    deleteCareerByKind: (...args: unknown[]) => mockDeleteCareer(...args),
    deleteEducation: jest.fn(),
    deleteAward: jest.fn(),
  },
}))
jest.mock('@/entities/person/api', () => ({ invalidatePersonCaches: jest.fn() }))
const mockConfirm = jest.fn()
jest.mock('@/shared/ui/confirm-dialog', () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { success: jest.fn(), error: jest.fn() },
}))
jest.mock('@/shared/ui/tenure-register-panel/tenure-register-panel', () => ({
  TenureRegisterPanel: ({ open }: { open: boolean }) =>
    open ? <div data-testid="tenure-panel" /> : null,
}))
jest.mock('@/widgets/person/award-register-modal/award-register-modal', () => ({
  AwardRegisterModal: ({ open }: { open: boolean }) =>
    open ? <div data-testid="award-modal" /> : null,
}))
jest.mock(
  '@/widgets/person/education-register-modal/education-register-modal',
  () => ({
    EducationRegisterModal: ({
      open,
      initialEducation,
    }: {
      open: boolean
      initialEducation?: { id: string } | null
    }) =>
      open ? (
        <div data-testid="education-modal">{initialEducation?.id ?? 'new'}</div>
      ) : null,
  }),
)
jest.mock('@/widgets/person/career-register-modal/career-register-modal', () => ({
  CareerRegisterModal: ({
    open,
    onSwitchToMilitaryTenure,
  }: {
    open: boolean
    onSwitchToMilitaryTenure?: () => void
  }) =>
    open ? (
      <button type="button" onClick={onSwitchToMilitaryTenure}>
        군사 보직
      </button>
    ) : null,
}))

function renderStep() {
  renderWithTheme(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PersonCareerStep
        person={{ id: 'person-1', displayName: '이순신' }}
        variant="edit"
      />
    </QueryClientProvider>,
  )
}

describe('인물 등록 6단계 — 학력·경력·수상', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetDetail.mockResolvedValue({
      educations: [
        { id: 'edu-1', organization: { id: 'o1', name: '훈련원' }, startDate: '1572-01-01' },
      ],
      careers: [
        { id: 'car-late', kind: 'military', title: '만호', startDate: '1580-07-01' },
        {
          id: 'car-old',
          kind: 'legal',
          title: '재판관',
          startDate: '-000050-01-01',
          endDate: '-000040-01-01',
        },
      ],
      awards: [],
    })
  })

  it('오래된 것부터 늘어놓고, 끝을 모르는 기간을 현재로 단정하지 않는다', async () => {
    renderStep()
    const careers = await screen.findByRole('region', { name: '경력' })
    await within(careers).findByText('만호')
    const items = within(careers).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('재판관')
    expect(items[0]).toHaveTextContent('기원전')
    expect(items[1]).toHaveTextContent('1580년 7월 1일 ~')
    expect(items[1]).not.toHaveTextContent('현재')
    expect(
      within(screen.getByRole('region', { name: '수상·훈장' })).getByRole(
        'button',
        { name: '수상·훈장 추가' },
      ),
    ).toBeInTheDocument()
  })

  it('추가는 빈 창, 수정은 그 기록으로 연다', async () => {
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: '훈련원 수정' }))
    expect(screen.getByTestId('education-modal')).toHaveTextContent('edu-1')
    fireEvent.click(screen.getByRole('button', { name: '학력 추가' }))
    expect(screen.getByTestId('education-modal')).toHaveTextContent('new')
  })

  it('삭제는 확인한 뒤에만, 분야에 맞는 주소로 보낸다', async () => {
    renderStep()
    const deleteButton = await screen.findByRole('button', { name: '만호 삭제' })
    mockConfirm.mockResolvedValueOnce(false)
    fireEvent.click(deleteButton)
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1))
    expect(mockDeleteCareer).not.toHaveBeenCalled()

    mockConfirm.mockResolvedValueOnce(true)
    fireEvent.click(deleteButton)
    await waitFor(() =>
      expect(mockDeleteCareer).toHaveBeenCalledWith('military', 'car-late'),
    )
    await waitFor(() => expect(mockGetDetail).toHaveBeenCalledTimes(2))
  })

  it('경력 창의 군사 보직은 재임 등록 창으로 넘긴다', async () => {
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: '경력 추가' }))
    fireEvent.click(screen.getByRole('button', { name: '군사 보직' }))
    expect(screen.getByTestId('tenure-panel')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '군사 보직' }),
    ).not.toBeInTheDocument()
  })
})
