import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { assistEventCollectionPlan } from '@/shared/api/event-collection-plan'
import { syncEventSides } from '@/shared/api/event-sides'
import { createEvent, updateEvent } from '@/shared/api/events'
import { renderWithTheme } from '@/shared/test/render-with-theme'
import { confirm } from '@/shared/ui/confirm-dialog'

import { CollectionChildSuggestionsPanel } from './collection-child-suggestions-panel'

jest.mock('@/shared/api/event-collection-plan', () => ({
  assistEventCollectionPlan: jest.fn(),
}))

jest.mock('@/shared/api/event-sides', () => ({
  syncEventSides: jest.fn(),
}))

jest.mock('@/shared/api/events', () => ({
  createEvent: jest.fn(),
  updateEvent: jest.fn(),
}))

jest.mock('@/shared/api/invalidate-events', () => ({
  invalidateEventQueries: jest.fn(),
}))

jest.mock('@/shared/ui/confirm-dialog', () => ({
  confirm: jest.fn(),
}))

describe('CollectionChildSuggestionsPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(confirm).mockResolvedValue(true)
  })

  it('추천된 빠진 하위 사건을 선택해 상위 참여국·국면 배정과 함께 일괄 등록한다', async () => {
    const mockedAssist = assistEventCollectionPlan as jest.MockedFunction<
      typeof assistEventCollectionPlan
    >
    const mockedCreateEvent = createEvent as jest.MockedFunction<
      typeof createEvent
    >
    const mockedUpdateEvent = updateEvent as jest.MockedFunction<
      typeof updateEvent
    >

    mockedAssist.mockResolvedValue({
      suggestedPhases: [],
      suggestedChildEvents: [
        {
          title: '올슈틴 성 방어전',
          eventType: 'BATTLE',
          startEra: 'AD',
          startYear: 1521,
          startMonth: 1,
          startDay: 26,
          endEra: 'AD',
          endYear: null,
          endMonth: null,
          endDay: null,
          summary: '코페르니쿠스가 올슈틴 방비를 지휘해 공격을 격퇴했다.',
          matchedPhaseId: 'phase-3',
          suggestedPhaseIndex: 2,
        },
        {
          title: '토룬 휴전 협정',
          eventType: 'TREATY',
          startEra: 'AD',
          startYear: 1521,
          startMonth: 4,
          startDay: 5,
          endEra: 'AD',
          endYear: null,
          endMonth: null,
          endDay: null,
          summary: '4년 휴전에 합의하며 전쟁이 종결되었다.',
          matchedPhaseId: 'phase-4',
          suggestedPhaseIndex: 3,
        },
      ],
      modelName: 'gemini-2.5-flash',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: 410,
    })

    mockedCreateEvent.mockResolvedValue({ id: 'created-child-1' } as never)
    mockedUpdateEvent.mockResolvedValue({ id: 'created-child-1' } as never)

    const handleClose = jest.fn()
    const queryClient = new QueryClient()

    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <CollectionChildSuggestionsPanel
          eventId="ev-parent"
          eventTitle="폴란드-튜턴 전쟁"
          domain="MILITARY"
          chapters={[
            {
              id: 'phase-3',
              title: '올슈틴 공방전',
              order: 0,
              startEra: 'AD',
              startYear: 1520,
              startMonth: 11,
              startDay: null,
              endEra: 'AD',
              endYear: 1521,
              endMonth: 1,
              endDay: null,
              description: null,
            },
          ]}
          inheritedCountries={[
            { historicalCountryId: 'hc-poland', role: 'PARTICIPANT' },
            { historicalCountryId: 'hc-teutonic', role: 'PARTICIPANT' },
          ]}
          onClose={handleClose}
        />
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('올슈틴 성 방어전')).toBeInTheDocument()
    })
    expect(screen.getByText('토룬 휴전 협정')).toBeInTheDocument()
    expect(
      screen.getByText('상위 참여국 2개국이 함께 연결됩니다'),
    ).toBeInTheDocument()

    // 두 번째 항목 선택 해제 → 1건만 등록
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])

    // 묻는 창에서 취소하면 아무것도 등록하지 않는다
    jest.mocked(confirm).mockResolvedValueOnce(false)
    fireEvent.click(
      screen.getByRole('button', { name: '선택한 1건 일괄 등록' }),
    )
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '하위 사건 1건을 등록할까요?',
          message: '올슈틴 성 방어전',
        }),
      ),
    )
    expect(mockedCreateEvent).not.toHaveBeenCalled()

    fireEvent.click(
      screen.getByRole('button', { name: '선택한 1건 일괄 등록' }),
    )

    await waitFor(() => {
      expect(mockedCreateEvent).toHaveBeenCalledTimes(1)
    })
    expect(mockedCreateEvent).toHaveBeenCalledWith({
      title: '올슈틴 성 방어전',
      description: '코페르니쿠스가 올슈틴 방비를 지휘해 공격을 격퇴했다.',
      parentEventId: 'ev-parent',
      domain: 'MILITARY',
      kind: 'SINGLE',
      type: 'BATTLE',
      startDate: '1521-01-26T00:00:00.000Z',
      startDatePrecision: 'day',
      relatedCountries: [
        { historicalCountryId: 'hc-poland', role: 'PARTICIPANT' },
        { historicalCountryId: 'hc-teutonic', role: 'PARTICIPANT' },
      ],
    })
    expect(mockedUpdateEvent).toHaveBeenCalledWith('created-child-1', {
      phaseId: 'phase-3',
    })
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('추천 하위 전투에 전장 좌표와 승리 진영이 포함되면 위치 좌표와 하위 진영 승패(VICTORY/DEFEAT)를 함께 동기화한다', async () => {
    const mockedAssist = assistEventCollectionPlan as jest.MockedFunction<
      typeof assistEventCollectionPlan
    >
    const mockedCreateEvent = createEvent as jest.MockedFunction<
      typeof createEvent
    >
    const mockedSyncSides = syncEventSides as jest.MockedFunction<
      typeof syncEventSides
    >

    mockedAssist.mockResolvedValue({
      suggestedPhases: [],
      suggestedChildEvents: [
        {
          title: '코로노보 전투',
          eventType: 'BATTLE',
          startEra: 'AD',
          startYear: 1510,
          startMonth: 10,
          startDay: 10,
          endEra: 'AD',
          endYear: null,
          endMonth: null,
          endDay: null,
          summary: '폴란드 기병대가 추격 끝에 기사단 별동대를 격파했다.',
          location: '코로노보',
          locationLatitude: 53.3139,
          locationLongitude: 17.937,
          winnerSideId: 'side-union',
          winnerSideName: '폴란드-리투아니아 동군연합',
          battleOutcomeKind: 'SIDE_VICTORY',
          matchedPhaseId: null,
          suggestedPhaseIndex: null,
        },
      ],
      modelName: 'gemini-2.5-flash',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: 320,
    })

    mockedCreateEvent.mockResolvedValue({ id: 'created-battle-1' } as never)
    mockedSyncSides.mockResolvedValue([] as never)

    const queryClient = new QueryClient()

    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <CollectionChildSuggestionsPanel
          eventId="ev-war"
          eventTitle="폴란드-리투아니아-튜턴 전쟁"
          domain="MILITARY"
          chapters={[]}
          inheritedCountries={[]}
          parentSides={[
            {
              id: 'side-union',
              name: '폴란드-리투아니아 동군연합',
              color: '#dc2626',
            },
            {
              id: 'side-order',
              name: '튜턴 기사단국',
              color: '#1e293b',
            },
          ]}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('코로노보 전투')).toBeInTheDocument()
    })
    expect(screen.getByText(/· 코로노보/)).toBeInTheDocument()
    expect(
      screen.getByText(/폴란드-리투아니아 동군연합 승리/),
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: '선택한 1건 일괄 등록' }),
    )

    await waitFor(() => {
      expect(mockedCreateEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '코로노보 전투',
          location: '코로노보',
          locationLatitude: 53.3139,
          locationLongitude: 17.937,
        }),
      )
    })
    expect(mockedSyncSides).toHaveBeenCalledWith('created-battle-1', [
      {
        name: '폴란드-리투아니아 동군연합',
        level: 'COALITION',
        color: '#dc2626',
        parentSideId: 'side-union',
        outcome: 'VICTORY',
      },
      {
        name: '튜턴 기사단국',
        level: 'COALITION',
        color: '#1e293b',
        parentSideId: 'side-order',
        outcome: 'DEFEAT',
      },
    ])
  })

  it('고친 개요로 등록하고, 더 찾기는 앞의 것을 남긴 채 붙이며, 한 건이 막혀도 나머지는 등록한다', async () => {
    const mockedAssist = assistEventCollectionPlan as jest.MockedFunction<
      typeof assistEventCollectionPlan
    >
    const mockedCreateEvent = createEvent as jest.MockedFunction<
      typeof createEvent
    >
    const makeResponse = (title: string) => ({
      suggestedPhases: [],
      suggestedChildEvents: [
        {
          title,
          eventType: 'BATTLE',
          startEra: 'AD' as const,
          startYear: 1855,
          startMonth: null,
          startDay: null,
          endEra: 'AD' as const,
          endYear: null,
          endMonth: null,
          endDay: null,
          summary: '처음 개요',
          matchedPhaseId: null,
          suggestedPhaseIndex: null,
        },
      ],
      sources: [{ title: 'wikipedia.org', uri: 'https://example.com/a' }],
      modelName: 'gemini-test',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: 1,
    })
    mockedAssist
      .mockResolvedValueOnce(makeResponse('카르스 포위전'))
      .mockResolvedValueOnce(makeResponse('체르나야 전투'))
    mockedCreateEvent
      .mockResolvedValueOnce({ id: 'created-1' } as never)
      .mockRejectedValueOnce(new Error('Event with title x already exists'))
    const handleClose = jest.fn()

    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <CollectionChildSuggestionsPanel
          eventId="ev-war"
          eventTitle="크림 전쟁"
          domain="MILITARY"
          chapters={[]}
          inheritedCountries={[]}
          onClose={handleClose}
        />
      </QueryClientProvider>,
    )

    await screen.findByText('카르스 포위전')
    fireEvent.click(screen.getByRole('button', { name: '고쳐 쓰기' }))
    fireEvent.change(screen.getByRole('textbox', { name: '개요' }), {
      target: { value: '고친 개요' },
    })
    fireEvent.click(screen.getByRole('button', { name: '다 고쳤어요' }))

    fireEvent.click(screen.getByRole('button', { name: '더 찾기' }))
    await screen.findByText('체르나야 전투')
    expect(mockedAssist.mock.calls[1][0].excludeTitles).toEqual([
      '카르스 포위전',
    ])
    expect(screen.getByText('고친 개요')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: '선택한 2건 일괄 등록' }),
    )
    await screen.findByRole('alert')
    expect(mockedCreateEvent.mock.calls[0][0].description).toBe('고친 개요')
    expect(mockedCreateEvent).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('고친 개요')).not.toBeInTheDocument()
    expect(handleClose).not.toHaveBeenCalled()

    // 이름을 고치면 다시 골라진다
    fireEvent.change(screen.getByRole('textbox', { name: '사건 이름' }), {
      target: { value: '체르나야강 전투' },
    })
    expect(screen.getByRole('checkbox')).toBeChecked()
  })
})
