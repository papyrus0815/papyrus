import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import type { PersonFormAssistRelationship } from '@/shared/api/ai-copilot'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { PersonRelationshipStep } from './person-relationship-step'

jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({ host: 'http://localhost:8000', headers: {} }),
  apiConnection: { host: 'http://localhost:8000', headers: {} },
}))

const mockNotify = { success: jest.fn(), error: jest.fn() }
jest.mock('@/shared/ui/toast', () => ({
  notify: {
    success: (...args: unknown[]) => mockNotify.success(...args),
    error: (...args: unknown[]) => mockNotify.error(...args),
  },
}))

const mockGetHumanRelationships = jest.fn()
const mockCreateHumanRelationship = jest.fn()
jest.mock('@/shared/api/person-human-relationships', () => {
  const actual = jest.requireActual('@/shared/api/person-human-relationships')
  return {
    ...actual,
    getHumanRelationships: (...args: unknown[]) => mockGetHumanRelationships(...args),
    createHumanRelationship: (...args: unknown[]) =>
      mockCreateHumanRelationship(...args),
  }
})

// 관계 섹션(목록·등록 창)은 인물 상세와 같은 것 — 여기선 받은 초기값만 본다
const mockSectionProps = jest.fn()
jest.mock(
  '@/widgets/person/person-human-relationships-section/person-human-relationships-section',
  () => ({
    formatRelationshipApiError: (error: unknown) =>
      error instanceof Error ? error.message : String(error),
    PersonHumanRelationshipsSection: (props: {
      relationships: unknown[]
      createPreset: { relatedPersonId: string | null; affinity: number | null } | null
    }) => {
      mockSectionProps(props)
      return (
        <div data-testid="relationships-section">
          {props.relationships.length}건
          {props.createPreset &&
            ` preset:${props.createPreset.relatedPersonId ?? 'none'}:${props.createPreset.affinity}`}
        </div>
      )
    },
  }),
)

const matched = (personId: string, name: string) => ({
  personId,
  name,
  surname: null,
  gender: 'MALE',
  birthEra: 'AD' as const,
  birthYear: 1542,
  deathEra: 'AD' as const,
  deathYear: 1607,
  dynastyId: null,
  countryId: null,
  historicalCountryId: 'hist-joseon',
})

const suggestions: PersonFormAssistRelationship[] = [
  {
    personName: '류성룡',
    matchedPerson: matched('p-ryu', '류성룡'),
    relationshipType: 'GENERAL',
    subjectIsMentor: null,
    tags: ['PATRON'],
    affinityLevel: 2,
    start: { era: 'AD', year: 1591, month: null, day: null },
    end: null,
    note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
  },
  {
    personName: '원균',
    matchedPerson: null,
    relationshipType: 'GENERAL',
    subjectIsMentor: null,
    tags: ['RIVAL'],
    affinityLevel: -2,
    start: null,
    end: null,
    note: null,
  },
  {
    personName: '권율',
    matchedPerson: matched('p-kwon', '권율'),
    relationshipType: 'GENERAL',
    subjectIsMentor: null,
    tags: ['ALLY'],
    affinityLevel: 1,
    start: null,
    end: null,
    note: null,
  },
]

function renderStep(
  variant: 'created' | 'edit' = 'created',
  aiRelationships: PersonFormAssistRelationship[] = suggestions,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <PersonRelationshipStep
        variant={variant}
        person={{ id: 'p-yi', displayName: '이순신', aiRelationships }}
      />
    </QueryClientProvider>,
  )
}

const rowOf = (name: string) =>
  screen
    .getAllByTestId('relationship-suggestion')
    .find((row) => row.textContent?.includes(name)) as HTMLElement

beforeEach(() => {
  jest.clearAllMocks()
  mockGetHumanRelationships.mockResolvedValue([
    // 권율과는 이미 일반 관계가 있다
    { id: 'r1', relationshipType: 'GENERAL', otherPerson: { id: 'p-kwon' } },
  ])
  mockCreateHumanRelationship.mockResolvedValue({ id: 'r-new' })
})

describe('PersonRelationshipStep', () => {
  it('AI 후보를 보여 주고, 미등록 상대는 바로 추가 대신 직접 고르기, 이미 있는 관계는 추가됨', async () => {
    renderStep()
    expect(await screen.findByTestId('relationships-section')).toHaveTextContent('1건')

    const ryu = rowOf('류성룡')
    expect(within(ryu).getByText('후원자 · 1591 –')).toBeInTheDocument()
    // 찾은 인물의 생몰 — 동명이인 확인용
    expect(within(ryu).getByText('1542–1607')).toBeInTheDocument()
    expect(within(ryu).getByRole('button', { name: '류성룡 관계 추가' })).toBeEnabled()

    const won = rowOf('원균')
    expect(within(won).getByText('미등록')).toBeInTheDocument()
    expect(within(won).getByRole('button', { name: '직접 고르기' })).toBeInTheDocument()
    expect(within(won).queryByRole('button', { name: /관계 추가/ })).toBeNull()

    expect(within(rowOf('권율')).getByText('추가됨')).toBeInTheDocument()
  })

  it('친밀도 점으로 조정한 값으로 바로 추가한다', async () => {
    renderStep()
    await screen.findByTestId('relationships-section')
    const ryu = rowOf('류성룡')

    expect(within(ryu).getByRole('radio', { name: '매우 우호' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    fireEvent.click(within(ryu).getByRole('radio', { name: '다소 우호' }))
    fireEvent.click(within(ryu).getByRole('button', { name: '류성룡 관계 추가' }))

    await waitFor(() => expect(mockCreateHumanRelationship).toHaveBeenCalledTimes(1))
    expect(mockCreateHumanRelationship).toHaveBeenCalledWith('p-yi', {
      relatedPersonId: 'p-ryu',
      relationshipType: 'GENERAL',
      affinityLevel: 1,
      startDate: '1591-01-01',
      note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
      tags: ['PATRON'],
      isMutual: false,
    })
    await waitFor(() => expect(mockNotify.success).toHaveBeenCalled())
  })

  it('같은 점을 다시 누르면 기록 없음, 태그와 어긋난 친밀도는 경고한다', async () => {
    renderStep()
    await screen.findByTestId('relationships-section')
    const won = rowOf('원균')

    fireEvent.click(within(won).getByRole('radio', { name: '매우 우호' }))
    expect(within(won).getByRole('note')).toHaveTextContent('라이벌 태그가 있는데')

    fireEvent.click(within(won).getByRole('radio', { name: '매우 우호' }))
    expect(
      within(won).getAllByRole('radio').every((dot) => dot.getAttribute('aria-checked') === 'false'),
    ).toBe(true)
    expect(within(won).queryByRole('note')).toBeNull()
  })

  it('직접 고르기·고쳐서는 등록 창을 후보 값(조정한 친밀도 포함)으로 연다', async () => {
    renderStep()
    await screen.findByTestId('relationships-section')

    fireEvent.click(within(rowOf('원균')).getByRole('button', { name: '직접 고르기' }))
    expect(screen.getByTestId('relationships-section')).toHaveTextContent('preset:none:-2')

    const ryu = rowOf('류성룡')
    fireEvent.click(within(ryu).getByRole('radio', { name: '중립' }))
    fireEvent.click(within(ryu).getByRole('button', { name: '고쳐서' }))
    expect(screen.getByTestId('relationships-section')).toHaveTextContent('preset:p-ryu:0')
  })

  it('찾은 후보가 둘 이상이면 모두 추가 — 실패한 것은 따로 알리고 나머지는 저장한다', async () => {
    const extra: PersonFormAssistRelationship = {
      ...suggestions[0],
      personName: '진린',
      matchedPerson: matched('p-chen', '진린'),
      tags: ['ALLY'],
      affinityLevel: 1,
      start: null,
      note: null,
    }
    mockCreateHumanRelationship
      .mockResolvedValueOnce({ id: 'r-a' })
      .mockRejectedValueOnce(new Error('이미 같은 유형의 관계가 있습니다.'))
    renderStep('created', [...suggestions, extra])
    await screen.findByTestId('relationships-section')

    // 원균(미등록)·권율(이미 있음)은 빼고 2건
    fireEvent.click(screen.getByRole('button', { name: /찾은 후보 모두 추가 \(2\)/ }))

    await waitFor(() => expect(mockCreateHumanRelationship).toHaveBeenCalledTimes(2))
    expect(mockCreateHumanRelationship.mock.calls.map((call) => call[1].relatedPersonId)).toEqual([
      'p-ryu',
      'p-chen',
    ])
    // 맹우만 붙은 관계는 양쪽 합의된 관계로
    expect(mockCreateHumanRelationship.mock.calls[1][1].isMutual).toBe(true)
    await waitFor(() => expect(mockNotify.success).toHaveBeenCalledWith('관계 1건을 추가했습니다.'))
    expect(mockNotify.error).toHaveBeenCalledWith('진린: 이미 같은 유형의 관계가 있습니다.')
  })

  it('찾은 후보가 하나뿐이면 모두 추가 단추는 없다', async () => {
    renderStep()
    await screen.findByTestId('relationships-section')
    expect(screen.queryByRole('button', { name: /모두 추가/ })).toBeNull()
  })

  it('수정 모달(edit)에선 AI 후보 없이 목록만', async () => {
    renderStep('edit')
    await screen.findByTestId('relationships-section')
    expect(screen.queryAllByTestId('relationship-suggestion')).toHaveLength(0)
    expect(screen.getByText(/바로 저장/)).toBeInTheDocument()
  })
})
