import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { HistoricalTransitionAiPanel } from './historical-transition-ai-panel'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/ai-form-assist-bar/ai-model-preference', () => ({
  getSavedPreferredAiModel: () => undefined,
}))

const mockFind = jest.fn()
jest.mock('@/shared/api/historical-transition-assist', () => ({
  findHistoricalTransitionsWithAi: (...args: unknown[]) => mockFind(...args),
}))
const mockCreate = jest.fn()
const mockUpdate = jest.fn()
jest.mock('@/shared/api/historical-countries', () => ({
  createHistoricalCountryTransition: (...args: unknown[]) => mockCreate(...args),
  updateHistoricalCountryTransition: (...args: unknown[]) => mockUpdate(...args),
  getAllHistoricalCountries: () => Promise.resolve([]),
}))
/** 등록 창 대신 — 열리면 '등록 완료' 버튼 하나로 onCreated를 부른다 */
jest.mock('@/shared/ui/country-picker-create/historical-country-create', () => ({
  HistoricalCountryCreateHost: ({
    isOpen,
    initialName,
    onCreated,
  }: {
    isOpen: boolean
    initialName?: string
    onCreated: (country: { id: string; name: string }) => void
  }) =>
    isOpen ? (
      <button type="button" onClick={() => onCreated({ id: 'new-id', name: initialName ?? '' })}>
        등록 완료 {initialName}
      </button>
    ) : null,
}))

const LABELS: Record<string, string> = {
  CONQUEST: '정복',
  TREATY: '조약',
  UNION: '합병/연합',
  SUCCESSION: '계승',
  SPLIT: '분열',
}

const base = {
  originalName: null,
  periodLabel: null,
  transitionScope: null,
  evidence: null,
  matches: [],
  suzerainAnnexation: false,
  existingTransition: null,
}
const match = (historicalCountryId: string, name: string) => ({ historicalCountryId, name, periodLabel: null })

const RESPONSE = {
  modelName: 'test',
  fallbackNotice: null,
  errorDetail: null,
  latencyMs: 3000,
  candidates: [
    {
      ...base,
      direction: 'predecessor',
      name: '바스코니아 공국',
      eventType: 'CONQUEST',
      status: 'LINKED',
      matches: [match('vasconia', '바스코니아 공국')],
      existingTransition: { id: 'transition-vasconia', eventType: 'UNION', transitionScope: null },
    },
    { ...base, direction: 'predecessor', name: '튜턴 기사단국', eventType: 'SUCCESSION', status: 'UNREGISTERED' },
    {
      ...base,
      direction: 'successor',
      name: '프랑스 왕국',
      eventType: 'SUCCESSION',
      status: 'MATCHED',
      suzerainAnnexation: true,
      matches: [match('france', '프랑스 왕국')],
    },
  ],
}

function renderPanel(onApplied = jest.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <HistoricalTransitionAiPanel
        historicalCountryId="aquitaine"
        countryName="아키텐 공국"
        eventTypeLabels={LABELS}
        onClose={jest.fn()}
        onApplied={onApplied}
      />
    </QueryClientProvider>,
  )
  return onApplied
}

beforeEach(() => {
  mockFind.mockReset().mockResolvedValue(RESPONSE)
  mockCreate.mockReset().mockResolvedValue({})
  mockUpdate.mockReset().mockResolvedValue({})
})

describe('HistoricalTransitionAiPanel', () => {
  it('상위국 병합은 정복·합병·조약만 고를 수 있고, AI 유형이 그 밖이면 정복으로 잇는다', async () => {
    const onApplied = renderPanel()
    const select = await screen.findByRole('combobox', { name: '프랑스 왕국 전환 유형' })
    expect(Array.from((select as HTMLSelectElement).options, (option) => option.value)).toEqual(['CONQUEST', 'UNION', 'TREATY'])
    expect(screen.getByText('상위국 병합')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '고른 1곳 잇기' }))
    await waitFor(() => expect(onApplied).toHaveBeenCalled())
    expect(mockCreate).toHaveBeenCalledWith({
      predecessorId: 'aquitaine',
      successorId: 'france',
      eventType: 'CONQUEST',
      transitionScope: null,
    })
  })

  it('이미 이어진 계승의 유형이 AI와 다르면 바꾸기를 제안한다', async () => {
    const onApplied = renderPanel()
    expect(await screen.findByText(/지금 유형은 합병\/연합, AI는 정복\(으\)로 봐요/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '정복(으)로 바꾸기' }))
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('transition-vasconia', { eventType: 'CONQUEST' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '정복(으)로 바꾸기' })).not.toBeInTheDocument())
    expect(onApplied).toHaveBeenCalled()
  })

  it('미등록 나라를 등록하면 그 줄을 이을 수 있다', async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '등록' }))
    fireEvent.click(screen.getByRole('button', { name: '등록 완료 튜턴 기사단국' }))
    expect(await screen.findByText('방금 등록함')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /튜턴 기사단국을\(를\) 전신으로 잇기/ })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: '고른 2곳 잇기' }))
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith({
        predecessorId: 'new-id',
        successorId: 'aquitaine',
        eventType: 'SUCCESSION',
        transitionScope: null,
      }),
    )
  })
})
