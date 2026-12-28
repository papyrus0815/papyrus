import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { RagQueryResponse } from '@/shared/api/ai-copilot'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { AiCopilotPage } from './ai-copilot.page'

const mockNavigate = jest.fn()
const mockQueryAiRag = jest.fn<Promise<RagQueryResponse>, [unknown]>()

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}))

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api-env', () => ({ API_BASE_URL: '' }))
jest.mock('@/shared/api/api.service', () => ({}))

jest.mock('@/shared/api/ai-copilot', () => ({
  getAiSystemStatus: async () => ({
    geminiConfigured: true,
    geminiModel: 'gemini-3-flash-preview',
    availableModels: [],
    indexedChunkCount: 128,
    indexedBreakdown: {
      EVENT_SECTION: 60,
      TREATY_TERM: 32,
      LAW_ARTICLE: 16,
      CITATION_QUOTE: 20,
    },
    dbCounts: {
      events: 42,
      treaties: 8,
      laws: 5,
      citations: 19,
    },
  }),
  getLatestAiBenchmark: async () => null,
  listAiAuditLogs: async () => [],
  queryAiRag: (payload: unknown) => mockQueryAiRag(payload),
  extractAiDraft: jest.fn(),
  commitAiDraft: jest.fn(),
  runAiAgentReview: jest.fn(),
  runAiBenchmark: jest.fn(),
  syncAiVectors: jest.fn(),
}))

function renderPage(initialEntry = '/ai-copilot') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AiCopilotPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('AiCopilotPage (사료 리서치)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    window.HTMLElement.prototype.scrollIntoView = jest.fn()
  })

  it('질문 전에는 빈 우측 출처 사이드바 없이 중앙 사료 열람실과 연도 상한 토글을 보여준다', async () => {
    renderPage()

    expect(
      screen.getByRole('heading', {
        name: '어떤 역사 기록과 사료를 찾아볼까요?',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('참조 사료 · 조항')).not.toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText(/조각 128건/)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: '연도 상한' }))
    expect(screen.getByRole('button', { name: '서기' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '서기' }))
    expect(screen.getByRole('button', { name: '기원전' })).toBeInTheDocument()
  })

  it('추천 사료 질문을 실행하면 열람 지면과 참조 사료 인스펙터가 열리고 각주(C1) 및 새 질문 전환이 동작한다', async () => {
    mockQueryAiRag.mockResolvedValueOnce({
      answer:
        '### 개항 조항\n광저우·상하이 등 5개 항구를 개항했습니다 [C1].',
      routeKind: 'GEMINI_CLOUD',
      modelName: 'gemini-3-flash-preview',
      externalCallBlocked: false,
      temporalCutoffApplied: null,
      aclScopeSummary: 'all',
      piiRedactedCount: 0,
      latencyMs: 920,
      citations: [
        {
          refKey: 'C1',
          chunkId: 'chunk-nanjing-2',
          docKind: 'TREATY_TERM',
          subjectId: 'treaty-nanjing',
          title: '난징 조약',
          locator: '제2조',
          snippet: '광저우, 푸저우, 샤먼, 닝보, 상하이 5개 항구를 개항한다.',
          sourceTier: 'PRIMARY',
          isSecret: false,
          yearLabel: '1842년',
          score: 0.94,
          denseScore: 0.91,
          sparseScore: 0.88,
        },
      ],
      disputedMetrics: [],
      graphConnections: [],
    })

    renderPage()

    fireEvent.click(
      screen.getByRole('button', {
        name: /난징 조약의 주요 조항과 제1차 아편전쟁 종결 배경은\?/,
      }),
    )

    await waitFor(() => {
      expect(mockQueryAiRag).toHaveBeenCalledTimes(1)
    })

    expect(await screen.findByText('참조 사료 · 조항')).toBeInTheDocument()
    expect(screen.getByText('1차 사료')).toBeInTheDocument()
    expect(screen.getByText('난징 조약 · 제2조')).toBeInTheDocument()

    const footnoteChip = screen.getByRole('button', { name: 'C1' })
    fireEvent.click(footnoteChip)
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '원문 열기' }))
    expect(mockNavigate).toHaveBeenCalledWith('/treaties/treaty-nanjing')

    fireEvent.click(screen.getByRole('button', { name: '새 질문' }))
    expect(
      screen.getByRole('heading', {
        name: '어떤 역사 기록과 사료를 찾아볼까요?',
      }),
    ).toBeInTheDocument()
  })

  it('상단 알약 탭으로 문서로 등록·기록 점검 화면을 깔끔하게 전환한다', () => {
    renderPage()

    fireEvent.click(screen.getByRole('tab', { name: '문서로 등록' }))
    expect(
      screen.getByText('조약문·법령·사료 원문을 초안으로 발췌해요'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '독소 불가침 조약' }))
    expect(
      screen.getByDisplayValue('독소 불가침 조약 및 부속 비밀의정서'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '기록 점검' }))
    expect(
      screen.getByText('사료 출처 누락과 연도 어긋남을 점검해요'),
    ).toBeInTheDocument()
  })
})
