import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import {
  type TerritoryTransfer,
  getEventTerritoryTransfers,
  toTerritoryInput,
} from '@/shared/api/territory-transfers'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../use-event-detail'
import { DetailTerritory } from './detail-territory'
import { draftToInput, emptyTerritoryDraft } from './territory-transfer-modal'

jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: { getConnection: () => ({}) },
}))
jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({}),
}))
jest.mock('@/shared/hooks/use-click-sound.hook', () => ({
  useClickSound: () => jest.fn(),
}))

jest.mock('@/shared/api/territory-transfers', () => {
  const actual = jest.requireActual('@/shared/api/territory-transfers')
  return {
    ...actual,
    getEventTerritoryTransfers: jest.fn(),
    syncEventTerritoryTransfers: jest.fn(),
  }
})

jest.mock(
  '@/shared/ui/territory-transfers-map/territory-transfers-leaflet-canvas',
  () => ({
    __esModule: true,
    default: ({
      items,
      activeGroupKey,
    }: {
      items: Array<{ id: string; regionName: string }>
      activeGroupKey: string | null
    }) => (
      <div
        data-testid="mock-territory-map-canvas"
        data-count={items.length}
        data-active-group={activeGroupKey ?? 'all'}
      />
    ),
  }),
)

jest.mock(
  '@/shared/ui/jurisdiction-map-field/jurisdiction-leaflet-canvas',
  () => ({
    __esModule: true,
    default: () => <div data-testid="mock-jurisdiction-canvas" />,
  }),
)

const mockedGetTransfers = getEventTerritoryTransfers as jest.MockedFunction<
  typeof getEventTerritoryTransfers
>

function renderWithQuery(node: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })
  return renderWithTheme(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>,
  )
}

describe('DetailTerritory — 사건 영토 이전·분할 및 다각형 지도', () => {
  beforeEach(() => {
    mockedGetTransfers.mockReset()
  })

  it('건국·멸망 사건에서 openAddSeq로 열면 멸망국(내준 나라)·승전국(받은 나라)·분할 방식을 자동 추론해 모달을 띄운다', async () => {
    mockedGetTransfers.mockResolvedValue([])

    const thuringiaEvent = {
      id: 'ev-thuringia-531',
      title: '튀링겐 멸망',
      type: 'STATEHOOD',
      domain: 'POLITICS',
      relatedHistoricalCountries: [
        { id: 'hc-thu', name: '튀링겐 왕국', role: 'DISSOLVED', sideId: null },
        { id: 'hc-fra', name: '프랑크 왕국', role: 'INITIATOR', sideId: null },
        { id: 'hc-sax', name: '작센 공국', role: 'BENEFICIARY', sideId: null },
      ],
      relatedCountries: [],
      treaties: [],
      sides: [],
    } as unknown as EventDetail

    renderWithQuery(
      <DetailTerritory
        event={thuringiaEvent}
        expectTerritory
        openAddSeq={1}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('영토 이전 더하기')).toBeInTheDocument()
    })

    const partitionRadio = screen.getByRole('radio', { name: '분할' })
    expect(partitionRadio).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('영역 지도 (선택)')).toBeInTheDocument()
    expect(screen.getByText('지도에 영토 영역 그리기')).toBeInTheDocument()
    expect(screen.getByText(/분할 2줄 일괄 초안/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AI 제안' })).toBeInTheDocument()
  })

  it('면적이 미상인 고대·중세 분할 내역에서 지역 수·지역명을 표시하고 다각형 분할 지도와 범례 필터를 렌더링한다', async () => {
    const sampleRows: TerritoryTransfer[] = [
      {
        id: 'tr-south',
        eventId: 'ev-thuringia-531',
        from: {
          countryId: null,
          historicalCountryId: 'hc-thu',
          name: '튀링겐 왕국',
        },
        to: {
          countryId: null,
          historicalCountryId: 'hc-fra',
          name: '프랑크 왕국',
        },
        regionName: '운스트루트강 이남 튀링겐 본토',
        method: 'PARTITION',
        areaKm2: null,
        population: null,
        treaty: null,
        effectiveEra: 'AD',
        effectiveYear: 531,
        effectiveMonth: null,
        effectiveDay: null,
        effectivePrecision: 'year',
        geometry: {
          type: 'POLYGON',
          coordinates: [
            [51.15, 10.41],
            [51.22, 11.49],
            [50.61, 11.1],
          ],
        },
        note: null,
        sortOrder: 0,
      },
      {
        id: 'tr-north',
        eventId: 'ev-thuringia-531',
        from: {
          countryId: null,
          historicalCountryId: 'hc-thu',
          name: '튀링겐 왕국',
        },
        to: {
          countryId: null,
          historicalCountryId: null,
          name: '작센족',
        },
        regionName: '운스트루트강 이북 북튀링겐',
        method: 'PARTITION',
        areaKm2: null,
        population: null,
        treaty: null,
        effectiveEra: 'AD',
        effectiveYear: 531,
        effectiveMonth: null,
        effectiveDay: null,
        effectivePrecision: 'year',
        geometry: {
          type: 'POLYGON',
          coordinates: [
            [51.22, 10.41],
            [51.85, 11.2],
            [51.24, 11.6],
          ],
        },
        note: null,
        sortOrder: 1,
      },
    ]
    mockedGetTransfers.mockResolvedValue(sampleRows)

    const thuringiaEvent = {
      id: 'ev-thuringia-531',
      title: '튀링겐 멸망',
      type: 'STATEHOOD',
      domain: 'POLITICS',
      relatedHistoricalCountries: [],
      relatedCountries: [],
      treaties: [],
      sides: [],
    } as unknown as EventDetail

    renderWithQuery(
      <DetailTerritory event={thuringiaEvent} expectTerritory={false} />,
    )

    await waitFor(() => {
      expect(screen.getByText('영토 분할 · 이전 지도')).toBeInTheDocument()
    })

    expect(screen.queryByText(/면적 미상/)).toBeNull()
    expect(screen.getByText('−2개 지역')).toBeInTheDocument()
    expect(screen.getAllByText('+1개 지역')).toHaveLength(2)
    expect(screen.getAllByText('국가 연결').length).toBeGreaterThanOrEqual(1)

    const mapCanvas = await screen.findByTestId('mock-territory-map-canvas')
    expect(mapCanvas).toHaveAttribute('data-count', '2')
    expect(mapCanvas).toHaveAttribute('data-active-group', 'all')

    const legendGroup = screen.getByRole('group', { name: '영역 범례 필터' })
    const frankLegendBtn = within(legendGroup).getByRole('button', {
      name: /프랑크 왕국/,
    })
    fireEvent.click(frankLegendBtn)
    expect(mapCanvas).toHaveAttribute('data-active-group', 'h:hc-fra')
  })

  it('draftToInput과 toTerritoryInput이 geometry 좌표를 손실 없이 보존한다', () => {
    const draft = emptyTerritoryDraft({
      from: {
        countryId: null,
        historicalCountryId: 'hc-thu',
        name: '튀링겐 왕국',
      },
      to: {
        countryId: null,
        historicalCountryId: 'hc-fra',
        name: '프랑크 왕국',
      },
      regionName: '운스트루트강 이남 튀링겐 본토',
      method: 'PARTITION',
      geometry: {
        type: 'POLYGON',
        coordinates: [
          [51.15, 10.41],
          [51.22, 11.49],
          [50.61, 11.1],
        ],
        color: '#2563eb',
      },
    })
    const input = draftToInput(draft)
    expect(input.geometry).toEqual({
      type: 'POLYGON',
      coordinates: [
        [51.15, 10.41],
        [51.22, 11.49],
        [50.61, 11.1],
      ],
      color: '#2563eb',
    })

    const roundTripped = toTerritoryInput({
      id: 'tr-1',
      eventId: 'ev-1',
      from: draft.from,
      to: draft.to,
      regionName: draft.regionName,
      method: 'PARTITION',
      areaKm2: null,
      population: null,
      treaty: null,
      effectiveEra: null,
      effectiveYear: null,
      effectiveMonth: null,
      effectiveDay: null,
      effectivePrecision: null,
      geometry: input.geometry ?? null,
      note: null,
      sortOrder: 0,
    })
    expect(roundTripped.geometry).toEqual(input.geometry)
  })
})
