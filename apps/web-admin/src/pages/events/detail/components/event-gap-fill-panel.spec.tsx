import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../use-event-detail'
import { EventGapFillPanel } from './event-gap-fill-panel'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}))
jest.mock('@/entities/event-form/model/useFormEntities', () => ({
  useFormEntities: () => ({ availableCountries: [], availableHistoricalCountries: [] }),
}))
jest.mock('@/widgets/event-form/ui/unmatched-person-candidates', () => ({
  UnmatchedPersonCandidates: ({
    candidates,
    onLinked,
  }: {
    candidates: Array<{ name: string; role: string | null }>
    onLinked: (person: { id: string; displayName: string }, candidate: unknown) => void
  }) => (
    <div>
      {candidates.map((candidate) => (
        <button
          key={candidate.name}
          type="button"
          onClick={() => onLinked({ id: `new-${candidate.name}`, displayName: candidate.name }, candidate)}
        >
          미등록 {candidate.name} 등록
        </button>
      ))}
    </div>
  ),
}))

const mockFill = jest.fn()
jest.mock('@/shared/api/event-gap-fill', () => ({
  fillEventGaps: (...args: unknown[]) => mockFill(...args),
}))
const mockAddOrg = jest.fn()
jest.mock('@/shared/api/events', () => ({
  addEventOrganization: (...args: unknown[]) => mockAddOrg(...args),
}))
const mockCreateRelation = jest.fn()
jest.mock('@/shared/api/event-relations', () => ({
  createEventRelation: (...args: unknown[]) => mockCreateRelation(...args),
  EVENT_RELATION_LABELS: {
    LED_TO: { name: '직접 계기', outgoing: '이 사건이 직접 일으킨 사건', incoming: '이 사건을 직접 일으킨 사건', hint: '' },
  },
}))
jest.mock('../use-event-relations', () => ({ eventRelationKeys: { all: ['event-relations'] } }))

const event = {
  id: 'ev-1',
  title: '강화도 조약',
  type: 'TREATY',
  keywords: ['개항'],
  relatedCountries: [],
  relatedHistoricalCountries: [
    { id: 'hc-joseon', name: '조선', role: 'TARGET', roleDescription: null, note: null, sortOrder: 0 },
  ],
  relatedPersons: [{ id: 'pe-1', personId: 'p-sinheon', role: '접견대관' }],
} as unknown as EventDetail

function response(overrides: Record<string, unknown> = {}) {
  return {
    eventId: 'ev-1',
    subtitle: '조일수호조규',
    location: { location: '강화부 연무당', locationNote: null, latitude: 37.7, longitude: 126.5 },
    keywords: ['불평등 조약', '근대 조약'],
    participants: [
      { name: '일본 제국', role: 'INITIATOR', roleDescription: '개항 요구', matchedCountryId: null, matchedHistoricalCountryId: 'hc-japan' },
    ],
    persons: [
      { personId: 'p-kuroda', name: '구로다 기요타카', role: '전권대신', side: null, isPowerHolder: false, countryId: null, historicalCountryId: null },
    ],
    unmatchedPersons: [],
    organizations: [{ id: 'org-1', name: '통리기무아문', role: 'PARTICIPANT', side: null, isPoliticalParty: false }],
    parentEvent: { id: 'ev-open', title: '조선의 개항' },
    relatedEvents: [
      { relatedEventId: 'ev-imo', title: '임오군란', startYear: 1882, relationType: 'LED_TO', direction: 'outgoing', description: '' },
    ],
    isEmpty: false,
    modelName: 'm',
    fallbackNotice: null,
    errorDetail: null,
    latencyMs: 1200,
    ...overrides,
  }
}

function renderPanel(onPatch = jest.fn(), onClose = jest.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <EventGapFillPanel event={event} onPatch={onPatch} onClose={onClose} />
    </QueryClientProvider>,
  )
  return { onPatch, onClose }
}

beforeEach(() => {
  mockFill.mockReset()
  mockAddOrg.mockReset().mockResolvedValue({})
  mockCreateRelation.mockReset().mockResolvedValue({})
})

describe('EventGapFillPanel', () => {
  it('열리자마자 찾고, 고른 것을 patch 한 번 + 조직·연관 사건 API로 넣는다', async () => {
    mockFill.mockResolvedValue(response())
    const { onPatch, onClose } = renderPanel()
    expect(mockFill).toHaveBeenCalledWith({ eventId: 'ev-1', extraText: undefined })

    await screen.findByText('고른 9개 반영')
    // 키워드 하나와 상위 사건은 뺀다
    fireEvent.click(screen.getByRole('button', { name: '근대 조약' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /조선의 개항/ }))
    fireEvent.click(screen.getByRole('button', { name: '고른 7개 반영' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onPatch).toHaveBeenCalledTimes(1)
    const [patch] = onPatch.mock.calls[0]
    expect(patch).toEqual({
      subtitle: '조일수호조규',
      location: '강화부 연무당',
      locationLatitude: 37.7,
      locationLongitude: 126.5,
      keywords: ['개항', '불평등 조약'],
      relatedCountries: [
        { historicalCountryId: 'hc-joseon', role: 'TARGET', roleDescription: null, note: null },
        { historicalCountryId: 'hc-japan', role: 'INITIATOR', roleDescription: '개항 요구' },
      ],
      relatedPersons: [
        { personId: 'p-sinheon', role: '접견대관', note: undefined },
        { personId: 'p-kuroda', role: '전권대신' },
      ],
    })
    expect(mockAddOrg).toHaveBeenCalledWith('ev-1', { organizationId: 'org-1', role: 'PARTICIPANT' })
    expect(mockCreateRelation).toHaveBeenCalledWith('ev-1', {
      relatedEventId: 'ev-imo',
      relationType: 'LED_TO',
      direction: 'outgoing',
      description: null,
    })
  })

  it('채울 것이 없으면 그렇다고 알린다', async () => {
    mockFill.mockResolvedValue(
      response({
        subtitle: null,
        location: null,
        keywords: [],
        participants: [],
        persons: [],
        organizations: [],
        parentEvent: null,
        relatedEvents: [],
        isEmpty: true,
      }),
    )
    renderPanel()
    expect(await screen.findByText(/더 채울 것을 찾지 못했습니다/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /반영/ })).not.toBeInTheDocument()
  })

  it('미등록 인물을 등록하면 행위자로 바로 잇는다', async () => {
    mockFill.mockResolvedValue(
      response({ unmatchedPersons: [{ name: '윤자승', role: '부관', side: null, isPowerHolder: false }] }),
    )
    const { onPatch } = renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '미등록 윤자승 등록' }))
    expect(onPatch).toHaveBeenCalledWith(
      {
        relatedPersons: [
          { personId: 'p-sinheon', role: '접견대관', note: undefined },
          { personId: 'new-윤자승', role: '부관' },
        ],
      },
      { savedLabel: '행위자에 추가 · 윤자승' },
    )
    expect(screen.queryByRole('button', { name: '미등록 윤자승 등록' })).not.toBeInTheDocument()
  })

  it('서버 오류는 패널 안에 보인다', async () => {
    mockFill.mockRejectedValue(new Error('사건을 찾을 수 없습니다.'))
    renderPanel()
    expect(await screen.findByRole('alert')).toHaveTextContent('사건을 찾을 수 없습니다.')
  })
})
