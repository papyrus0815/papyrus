import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../../use-event-detail'
import { SidesAiPanel } from './sides-ai-panel'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}))

const mockAssist = jest.fn()
jest.mock('@/shared/api/event-sides-assist', () => ({
  assistEventSides: (...args: unknown[]) => mockAssist(...args),
}))
const mockSync = jest.fn()
jest.mock('@/shared/api/event-sides', () => ({
  ...jest.requireActual('@/shared/api/event-sides'),
  syncEventSides: (...args: unknown[]) => mockSync(...args),
}))
const mockUpdateOrg = jest.fn()
const mockUpdateParty = jest.fn()
jest.mock('@/shared/api/events', () => ({
  updateEventOrganization: (...args: unknown[]) => mockUpdateOrg(...args),
  updateEventPoliticalParty: (...args: unknown[]) => mockUpdateParty(...args),
}))

const event = {
  id: 'ev-1',
  title: '보오 전쟁',
  sides: [{ id: 'side-1', name: '진영 1', level: 'COALITION', color: '#1d4ed8', sortOrder: 0 }],
  relatedCountries: [],
  relatedHistoricalCountries: [
    { id: 'hc-prussia', name: '프로이센', sideId: null },
    { id: 'hc-austria', name: '오스트리아 제국', sideId: null },
  ],
  relatedPersons: [
    // 소속국 프로이센 → 프로이센이 같은 진영으로 가면 따로 적지 않는다
    { personId: 'p-bismarck', historicalCountryId: 'hc-prussia', sideId: null },
    // 소속국 없음 → 따로 적는다
    { personId: 'p-benedek', historicalCountryId: null, sideId: null },
  ],
} as unknown as EventDetail

function response() {
  return {
    eventId: 'ev-1',
    sides: [
      { sideKey: 'S1', existingSideId: 'side-1', currentName: '진영 1', name: '프로이센 측', outcome: 'VICTORY', outcomeNote: null, description: null },
      { sideKey: 'N1', existingSideId: null, currentName: null, name: '오스트리아 측', outcome: 'DEFEAT', outcomeNote: '결정적 패배', description: null },
    ],
    assignments: [
      { kind: 'COUNTRY', targetId: 'h:hc-prussia', name: '프로이센', sideKey: 'S1' },
      { kind: 'COUNTRY', targetId: 'h:hc-austria', name: '오스트리아 제국', sideKey: 'N1' },
      { kind: 'PERSON', targetId: 'p-bismarck', name: '오토 폰 비스마르크', sideKey: 'S1' },
      { kind: 'PERSON', targetId: 'p-benedek', name: '루트비히 폰 베네데크', sideKey: 'N1' },
      { kind: 'ORGANIZATION', targetId: 'rel-org-1', name: '독일 연방', sideKey: 'N1' },
    ],
    isEmpty: false,
    modelName: 'test-model',
    fallbackNotice: null,
    errorDetail: null,
    latencyMs: 1200,
  }
}

function renderPanel(onPatch = jest.fn(), onClose = jest.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <SidesAiPanel event={event} onPatch={onPatch} onClose={onClose} />
    </QueryClientProvider>,
  )
  return { onPatch, onClose }
}

describe('SidesAiPanel', () => {
  beforeEach(() => {
    mockAssist.mockReset()
    mockSync.mockReset()
    mockUpdateOrg.mockReset()
    mockUpdateParty.mockReset()
  })

  it('열리면 바로 정리를 요청하고, 진영별로 참여자를 묶어 체크된 채로 보여 준다', async () => {
    mockAssist.mockResolvedValue(response())
    renderPanel()
    expect(mockAssist).toHaveBeenCalledWith({ eventId: 'ev-1' })
    const prussiaSide = await screen.findByRole('group', { name: '진영 프로이센 측' })
    expect(within(prussiaSide).getByText('‘진영 1’에서 이름 바꿈')).toBeInTheDocument()
    expect(within(prussiaSide).getByText('승리')).toBeInTheDocument()
    expect(within(prussiaSide).getByRole('button', { name: /프로이센/ })).toHaveAttribute('aria-pressed', 'true')
    // 소속국 프로이센을 따라 서는 인물 — 표시만 하고 개수에선 뺀다
    expect(within(prussiaSide).getByRole('button', { name: /비스마르크/ })).toHaveTextContent('소속국 따라감')

    const austriaSide = screen.getByRole('group', { name: '진영 오스트리아 측' })
    expect(within(austriaSide).getByText('새 진영')).toBeInTheDocument()
    expect(within(austriaSide).getByText('결정적 패배')).toBeInTheDocument()
    expect(within(austriaSide).getByRole('button', { name: /독일 연방/ })).toBeInTheDocument()
    // 진영 2 + 배정 4(비스마르크 제외)
    expect(screen.getByRole('button', { name: /고른 6개 반영/ })).toBeEnabled()
  })

  it('반영하면 진영을 먼저 저장하고, 새 진영 id로 국가·인물·조직을 배정한다', async () => {
    mockAssist.mockResolvedValue(response())
    mockSync.mockResolvedValue([
      { id: 'side-1', name: '프로이센 측' },
      { id: 'side-new', name: '오스트리아 측' },
    ])
    mockUpdateOrg.mockResolvedValue({})
    const { onPatch, onClose } = renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: /고른 6개 반영/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(mockSync).toHaveBeenCalledWith('ev-1', [
      expect.objectContaining({ id: 'side-1', name: '프로이센 측', outcome: 'VICTORY' }),
      // 미리 본 색 그대로 — 기존 진영(#1d4ed8)이 안 쓴 팔레트 첫 색
      expect.objectContaining({ name: '오스트리아 측', outcome: 'DEFEAT', outcomeNote: '결정적 패배', color: '#4d7c0f' }),
    ])
    expect(onPatch).toHaveBeenCalledTimes(1)
    expect(onPatch).toHaveBeenCalledWith(
      {
        relatedCountriesPatch: [
          { historicalCountryId: 'hc-prussia', sideId: 'side-1' },
          { historicalCountryId: 'hc-austria', sideId: 'side-new' },
        ],
        // 비스마르크는 소속국 프로이센을 따르므로 빠진다
        relatedPersonsPatch: [{ personId: 'p-benedek', sideId: 'side-new' }],
      },
      { savedLabel: 'AI 진영 배정' },
    )
    expect(mockUpdateOrg).toHaveBeenCalledWith('ev-1', 'rel-org-1', { sideId: 'side-new' })
  })

  it('새 진영을 빼면 그 진영으로 가는 배정도 반영하지 않는다', async () => {
    mockAssist.mockResolvedValue(response())
    mockSync.mockResolvedValue([{ id: 'side-1', name: '프로이센 측' }])
    const { onPatch, onClose } = renderPanel()
    fireEvent.click(await screen.findByRole('checkbox', { name: '오스트리아 측 진영 반영' }))
    // 그 진영의 참여자 칩은 잠긴다
    expect(screen.getByRole('button', { name: /독일 연방/ })).toBeDisabled()
    // 진영 1 + 프로이센(비스마르크는 소속국 따라감)
    fireEvent.click(screen.getByRole('button', { name: /고른 2개 반영/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(mockSync).toHaveBeenCalledWith('ev-1', [
      expect.objectContaining({ id: 'side-1', name: '프로이센 측' }),
    ])
    expect(onPatch).toHaveBeenCalledWith(
      { relatedCountriesPatch: [{ historicalCountryId: 'hc-prussia', sideId: 'side-1' }] },
      { savedLabel: 'AI 진영 배정' },
    )
    expect(mockUpdateOrg).not.toHaveBeenCalled()
  })

  it('소속국 배정을 빼면 그 인물은 따로 배정한다', async () => {
    mockAssist.mockResolvedValue(response())
    mockSync.mockResolvedValue([
      { id: 'side-1', name: '프로이센 측' },
      { id: 'side-new', name: '오스트리아 측' },
    ])
    mockUpdateOrg.mockResolvedValue({})
    const { onPatch, onClose } = renderPanel()
    const prussiaSide = await screen.findByRole('group', { name: '진영 프로이센 측' })
    fireEvent.click(within(prussiaSide).getByRole('button', { name: '국가 프로이센' }))
    expect(within(prussiaSide).getByRole('button', { name: /비스마르크/ })).not.toHaveTextContent('소속국 따라감')
    // 진영 2 + 오스트리아·비스마르크·베네데크·독일 연방
    fireEvent.click(screen.getByRole('button', { name: /고른 6개 반영/ }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({
        relatedPersonsPatch: [
          { personId: 'p-bismarck', sideId: 'side-1' },
          { personId: 'p-benedek', sideId: 'side-new' },
        ],
      }),
      { savedLabel: 'AI 진영 배정' },
    )
  })

  it('AI가 후발 가담·중도 이탈 시점을 함께 제안하면 칩에 표시하고 패치에 반영한다', async () => {
    mockAssist.mockResolvedValue({
      ...response(),
      assignments: [
        {
          kind: 'COUNTRY',
          targetId: 'h:hc-prussia',
          name: '프로이센',
          sideKey: 'S1',
          join: { era: 'AD', year: 1866, month: 6, day: 15, precision: 'day' },
          joinReason: '선전포고 및 진격',
        },
        {
          kind: 'COUNTRY',
          targetId: 'h:hc-austria',
          name: '오스트리아 제국',
          sideKey: 'S1',
          sideAlreadyAssigned: true,
          withdraw: { era: 'AD', year: 1866, month: 7, day: 26, precision: 'day' },
          withdrawReason: '니콜스부르크 가조약',
        },
      ],
    })
    mockSync.mockResolvedValue([
      { id: 'side-1', name: '프로이센 측' },
      { id: 'side-new', name: '오스트리아 측' },
    ])
    const { onPatch, onClose } = renderPanel()

    const prussiaSide = await screen.findByRole('group', { name: '진영 프로이센 측' })
    expect(within(prussiaSide).getByText('1866.6.15 가담')).toBeInTheDocument()
    expect(within(prussiaSide).getByText('1866.7.26 이탈')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /고른 4개 반영/ }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onPatch).toHaveBeenCalledWith(
      {
        relatedCountriesPatch: [
          {
            historicalCountryId: 'hc-prussia',
            sideId: 'side-1',
            join: { era: 'AD', year: 1866, month: 6, day: 15, precision: 'day' },
            joinReason: '선전포고 및 진격',
          },
          {
            historicalCountryId: 'hc-austria',
            withdraw: { era: 'AD', year: 1866, month: 7, day: 26, precision: 'day' },
            withdrawReason: '니콜스부르크 가조약',
          },
        ],
      },
      { savedLabel: 'AI 진영 배정' },
    )
  })
})
