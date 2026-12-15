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

jest.mock('@/widgets/event-form/ui/unmatched-entity-candidates', () => ({
  UnmatchedEntityCandidates: ({
    participants,
    onLinkParticipant,
  }: {
    participants: Array<{ name: string }>
    onLinkParticipant: (
      participant: unknown,
      country: { id: string; isHistorical: boolean; name?: string },
    ) => void
  }) => (
    <div>
      {participants.map((participant) => (
        <span key={participant.name}>
          <button
            type="button"
            onClick={() =>
              onLinkParticipant(participant, { id: 'hc-qing', isHistorical: true, name: '청나라' })
            }
          >
            {participant.name} 기존 나라에 잇기
          </button>
          <button
            type="button"
            onClick={() =>
              onLinkParticipant(participant, { id: 'hc-joseon', isHistorical: true, name: '조선' })
            }
          >
            {participant.name} 조선에 잇기
          </button>
        </span>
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
const mockSyncEventSides = jest.fn()
const mockAddEventSideUnit = jest.fn()
jest.mock('@/shared/api/event-sides', () => ({
  syncEventSides: (...args: unknown[]) => mockSyncEventSides(...args),
  addEventSideUnit: (...args: unknown[]) => mockAddEventSideUnit(...args),
}))
jest.mock('@/widgets/event-form/ui/unmatched-military-unit-candidates', () => ({
  UnmatchedMilitaryUnitCandidates: ({
    candidates,
    onLinkUnit,
  }: {
    candidates: Array<{ name: string; role: string | null; side: 'A' | 'B' | null }>
    onLinkUnit: (
      candidate: unknown,
      unit: {
        militaryUnitId: string
        name: string
        unitType: string | null
        branch: string | null
        countryId: string | null
        historicalCountryId: string | null
      },
    ) => void
  }) => (
    <div>
      {candidates.map((candidate) => (
        <button
          key={candidate.name}
          type="button"
          onClick={() =>
            onLinkUnit(candidate, {
              militaryUnitId: `new-unit-${candidate.name}`,
              name: candidate.name,
              unitType: 'FLEET',
              branch: 'AIR_FORCE',
              countryId: null,
              historicalCountryId: 'hc-nazi',
            })
          }
        >
          미등록 부대 {candidate.name} 등록
        </button>
      ))}
    </div>
  ),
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

function renderPanel(
  onPatch = jest.fn(),
  onClose = jest.fn(),
  customEvent: EventDetail = event,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <EventGapFillPanel event={customEvent} onPatch={onPatch} onClose={onClose} />
    </QueryClientProvider>,
  )
  return { onPatch, onClose }
}

beforeEach(() => {
  mockFill.mockReset()
  mockAddOrg.mockReset().mockResolvedValue({})
  mockCreateRelation.mockReset().mockResolvedValue({})
  mockSyncEventSides.mockReset().mockResolvedValue([
    { id: 'side-a', name: '나치 독일 공군', sortOrder: 0 },
    { id: 'side-b', name: '소련 흑해 함대', sortOrder: 1 },
  ])
  mockAddEventSideUnit.mockReset().mockResolvedValue({})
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

  it('못 맞춘 참여국은 버리지 않고, 기존 나라에 이으면 참여국으로 붙인다', async () => {
    const unmatchedQing = {
      name: '대청 제국',
      role: 'PARTICIPANT',
      roleDescription: '조선 종주권 주장',
      side: null,
      matchedCountryId: null,
      matchedHistoricalCountryId: null,
      possibleMatches: [],
    }
    mockFill.mockResolvedValue(response({ unmatchedParticipants: [unmatchedQing] }))
    const { onPatch } = renderPanel()
    expect(await screen.findByText('못 맞춘 참여국')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '대청 제국 기존 나라에 잇기' }))
    expect(onPatch).toHaveBeenCalledWith(
      {
        relatedCountries: [
          expect.objectContaining({ historicalCountryId: 'hc-joseon', role: 'TARGET' }),
          {
            historicalCountryId: 'hc-qing',
            role: 'PARTICIPANT',
            roleDescription: '조선 종주권 주장',
          },
        ],
      },
      { savedLabel: '참여국에 추가 · 청나라' },
    )
    expect(
      screen.queryByRole('button', { name: '대청 제국 기존 나라에 잇기' }),
    ).not.toBeInTheDocument()
  })

  it('이미 참여국인 나라에 이으면 다시 붙이지 않는다', async () => {
    mockFill.mockResolvedValue(
      response({
        unmatchedParticipants: [
          { name: '조선국', role: 'TARGET', roleDescription: null, matchedCountryId: null, matchedHistoricalCountryId: null },
        ],
      }),
    )
    const { onPatch } = renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '조선국 조선에 잇기' }))
    expect(onPatch).not.toHaveBeenCalled()
  })

  it('서버 오류는 패널 안에 보인다', async () => {
    mockFill.mockRejectedValue(new Error('사건을 찾을 수 없습니다.'))
    renderPanel()
    expect(await screen.findByRole('alert')).toHaveTextContent('사건을 찾을 수 없습니다.')
  })

  it('진영이 없는 군사 공습 사건에서도 세부 분류 교정·대립 진영 생성·투입 군부대 배치를 한 번에 처리한다', async () => {
    const sidelessMilitaryEvent = {
      id: 'ev-sevastopol',
      title: '세바스토폴 항구 기뢰 투하 및 공습',
      domain: 'MILITARY',
      type: 'ATTACK',
      keywords: [],
      sides: [],
      relatedCountries: [],
      relatedHistoricalCountries: [
        { id: 'hc-nazi', name: '나치 독일', role: 'INITIATOR', roleDescription: null, note: null, sortOrder: 0 },
        { id: 'hc-ussr', name: '소비에트 연방', role: 'TARGET', roleDescription: null, note: null, sortOrder: 1 },
      ],
      relatedPersons: [],
    } as unknown as EventDetail

    mockFill.mockResolvedValue(
      response({
        eventId: 'ev-sevastopol',
        suggestedEventType: 'BATTLE',
        subtitle: null,
        location: null,
        keywords: [],
        participants: [],
        sides: {
          sideAName: '나치 독일 공군',
          sideBName: '소련 흑해 함대',
          sideAOutcome: 'INCONCLUSIVE',
          sideBOutcome: 'INCONCLUSIVE',
        },
        persons: [],
        unmatchedPersons: [],
        organizations: [],
        unmatchedOrganizations: [],
        militaryUnits: [
          {
            militaryUnitId: 'unit-black-sea-fleet',
            name: '흑해 함대',
            unitType: 'FLEET',
            branch: 'NAVY',
            role: 'DEFENSE',
            side: 'B',
            countryId: null,
            historicalCountryId: 'hc-ussr',
            commanderId: null,
          },
        ],
        unmatchedMilitaryUnits: [
          {
            name: '제4항공함대',
            originalName: 'Luftflotte 4',
            unitType: 'FLEET',
            branch: 'AIR_FORCE',
            role: 'MAIN_EFFORT',
            side: 'A',
            countryName: '나치 독일',
            matchedCountryId: null,
            matchedHistoricalCountryId: 'hc-nazi',
            commanderName: null,
            matchedCommanderId: null,
            parentUnitName: null,
            matchedParentUnitId: null,
          },
        ],
        parentEvent: null,
        relatedEvents: [],
      }),
    )

    const { onPatch, onClose } = renderPanel(jest.fn(), jest.fn(), sidelessMilitaryEvent)

    // 미등록 제4항공함대 원클릭 등록 시에도 진영을 먼저 자동 생성한 뒤 A진영 전투서열에 즉시 투입한다
    fireEvent.click(await screen.findByRole('button', { name: '미등록 부대 제4항공함대 등록' }))
    await waitFor(() =>
      expect(mockAddEventSideUnit).toHaveBeenCalledWith('ev-sevastopol', 'side-a', {
        militaryUnitId: 'new-unit-제4항공함대',
        role: 'MAIN_EFFORT',
        note: null,
      }),
    )
    expect(mockSyncEventSides).toHaveBeenCalledTimes(1)

    // 이어서 세부 분류(전투·작전)와 매칭된 흑해 함대 투입까지 한 번에 반영한다
    fireEvent.click(screen.getByRole('button', { name: /반영/ }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'BATTLE' }),
      expect.objectContaining({ savedLabel: expect.stringContaining('빈 칸 채우기') }),
    )
    expect(mockAddEventSideUnit).toHaveBeenCalledWith(
      'ev-sevastopol',
      'side-b',
      expect.objectContaining({
        militaryUnitId: 'unit-black-sea-fleet',
        role: 'DEFENSE',
      }),
    )
  })
})
