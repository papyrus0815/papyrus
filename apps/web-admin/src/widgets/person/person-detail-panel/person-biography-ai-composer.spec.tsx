import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { draftParagraphs } from './person-biography-ai-composer'
import { PersonBiographySections } from './person-biography-sections'

jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({ host: 'http://localhost:8000', headers: {} }),
  apiConnection: { host: 'http://localhost:8000', headers: {} },
}))

const mockAssistPersonBiography = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => ({
  assistPersonBiography: (...args: unknown[]) => mockAssistPersonBiography(...args),
}))

const mockUpdatePerson = jest.fn()
jest.mock('@/shared/api/persons', () => ({
  updatePerson: (...args: unknown[]) => mockUpdatePerson(...args),
}))
jest.mock('@/shared/api/upload', () => ({ createRichTextImageUploader: () => jest.fn() }))

const mockConfirm = jest.fn()
jest.mock('@/shared/ui/confirm-dialog', () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}))
jest.mock('@/shared/ui/toast', () => ({ notify: { success: jest.fn(), error: jest.fn() } }))
// 본문 읽기·편집기는 무겁다 — 여기선 제목·단락 흐름만 본다
jest.mock('@/shared/ui/rich-text-read-view', () => ({
  ...jest.requireActual('@/shared/ui/rich-text-read-view'),
  RichTextProseWithEntityClicks: ({ html }: { html: string }) => <div>{html}</div>,
}))
jest.mock('@/shared/ui/rich-text-editor/rich-text-editor', () => ({
  RichTextEditor: () => null,
}))

const draftSections = [
  {
    title: '백의종군과 재기 (1597)',
    contentHtml: '<p>정유재란 직전 파직되었다.</p><p>칠천량 패전 뒤 &lt;통제사&gt;로 복귀했다.</p>',
    sectionType: 'life',
  },
  {
    title: '난중일기',
    contentHtml: '<p>전쟁 중의 일기를 남겼다.</p>',
    sectionType: 'achievement',
  },
]

function renderSections(
  sections = [{ id: 's1', title: '임진왜란', content: '<p>한산도에서 이겼다.</p>', order: 0, sectionType: 'life' }],
  aiGrounding?: { lifespan: string | null; family: number; tenures: number; events: number; relationships: number },
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <PersonBiographySections
        personId="p-yi"
        personName="이순신"
        sections={sections}
        aiGrounding={aiGrounding}
        onPersonClick={jest.fn()}
      />
    </QueryClientProvider>,
  )
}

const openAi = () => fireEvent.click(screen.getByRole('button', { name: 'AI' }))

beforeEach(() => {
  jest.clearAllMocks()
  mockUpdatePerson.mockResolvedValue({})
  mockConfirm.mockResolvedValue(true)
  mockAssistPersonBiography.mockResolvedValue({
    mode: 'enrich',
    sections: draftSections,
    modelName: 'gemini-3-flash-preview',
    fallbackNotice: null,
    errorDetail: null,
    latencyMs: 5000,
  })
})

describe('전기 AI', () => {
  it('문단 HTML을 평문 문단으로 미리 보여 준다(마크업을 그리지 않는다)', () => {
    expect(draftParagraphs(draftSections[0].contentHtml)).toEqual([
      '정유재란 직전 파직되었다.',
      '칠천량 패전 뒤 <통제사>로 복귀했다.',
    ])
  })

  it('보강: 요청을 실어 초안을 받고, 고른 단락만 기존 뒤에 덧붙여 저장한다', async () => {
    renderSections()
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    expect(within(panel).getByRole('radio', { name: '부족한 부분 보강' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    fireEvent.change(within(panel).getByLabelText('더 다룰 내용'), {
      target: { value: '백의종군 시기' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: '초안 받기' }))

    await within(panel).findByText('백의종군과 재기 (1597)')
    expect(mockAssistPersonBiography).toHaveBeenCalledWith({
      personId: 'p-yi',
      mode: 'enrich',
      focusPrompt: '백의종군 시기',
    })
    expect(within(panel).getByText('칠천량 패전 뒤 <통제사>로 복귀했다.')).toBeInTheDocument()

    // 난중일기는 빼고 하나만
    fireEvent.click(within(panel).getByRole('checkbox', { name: '난중일기 넣기' }))
    fireEvent.click(within(panel).getByRole('button', { name: /1개 단락 덧붙이기/ }))

    await waitFor(() => expect(mockUpdatePerson).toHaveBeenCalledTimes(1))
    expect(mockUpdatePerson).toHaveBeenCalledWith('p-yi', {
      sections: [
        { title: '임진왜란', content: '<p>한산도에서 이겼다.</p>', order: 0, sectionType: 'life' },
        {
          title: '백의종군과 재기 (1597)',
          content: draftSections[0].contentHtml,
          order: 1,
          sectionType: 'life',
        },
      ],
    })
    expect(mockConfirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: '전기 AI 작성' })).not.toBeInTheDocument()
  })

  it('새로 쓰기로 받아 바꾸면 확인을 거쳐 기존 단락을 대신한다', async () => {
    mockAssistPersonBiography.mockResolvedValue({
      mode: 'write',
      sections: draftSections,
      modelName: 'gemini-3-flash-preview',
      latencyMs: 7000,
    })
    renderSections()
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    fireEvent.click(within(panel).getByRole('radio', { name: '전체 새로 쓰기' }))
    fireEvent.click(within(panel).getByRole('button', { name: '초안 받기' }))
    fireEvent.click(await within(panel).findByRole('button', { name: /2개로 전기 바꾸기/ }))

    await waitFor(() => expect(mockUpdatePerson).toHaveBeenCalledTimes(1))
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('지금 전기 단락 1개를 지우고') }),
    )
    const saved = mockUpdatePerson.mock.calls[0][1].sections as Array<{ title: string }>
    expect(saved.map((section) => section.title)).toEqual(['백의종군과 재기 (1597)', '난중일기'])
  })

  it('바꾸기를 확인에서 취소하면 저장하지 않는다', async () => {
    mockConfirm.mockResolvedValue(false)
    mockAssistPersonBiography.mockResolvedValue({
      mode: 'write',
      sections: draftSections,
      modelName: 'm',
      latencyMs: 1,
    })
    renderSections()
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    fireEvent.click(within(panel).getByRole('radio', { name: '전체 새로 쓰기' }))
    fireEvent.click(within(panel).getByRole('button', { name: '초안 받기' }))
    fireEvent.click(await within(panel).findByRole('button', { name: /전기 바꾸기/ }))
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled())
    expect(mockUpdatePerson).not.toHaveBeenCalled()
  })

  it('빈 전기는 쓰기만 있고, 받은 단락을 그대로 저장한다', async () => {
    mockAssistPersonBiography.mockResolvedValue({
      mode: 'write',
      sections: draftSections,
      modelName: 'm',
      latencyMs: 1,
    })
    renderSections([])
    fireEvent.click(screen.getByRole('button', { name: 'AI로 쓰기' }))
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    expect(within(panel).queryByRole('radio', { name: '부족한 부분 보강' })).not.toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: '초안 받기' }))
    fireEvent.click(await within(panel).findByRole('button', { name: /2개 단락 저장/ }))
    await waitFor(() => expect(mockUpdatePerson).toHaveBeenCalledTimes(1))
    expect(mockAssistPersonBiography).toHaveBeenCalledWith(expect.objectContaining({ mode: 'write' }))
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it('단락을 못 받으면 서버가 준 까닭을 보여 준다', async () => {
    mockAssistPersonBiography.mockResolvedValue({
      mode: 'enrich',
      sections: [],
      modelName: 'm',
      errorDetail: '덧붙일 만한 새 단락을 찾지 못했습니다.',
      latencyMs: 1,
    })
    renderSections()
    openAi()
    fireEvent.click(screen.getByRole('button', { name: '초안 받기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('덧붙일 만한 새 단락을 찾지 못했습니다.')
    expect(mockUpdatePerson).not.toHaveBeenCalled()
  })

  it('모두 빼기·넣기로 받은 단락을 한꺼번에 고른다', async () => {
    renderSections()
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    fireEvent.click(within(panel).getByRole('button', { name: '초안 받기' }))
    expect(await within(panel).findByText('2개 중 2개 넣기')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: '모두 빼기' }))
    expect(within(panel).getByText('2개 중 0개 넣기')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /0개 단락 덧붙이기/ })).toBeDisabled()
    fireEvent.click(within(panel).getByRole('button', { name: '모두 넣기' }))
    expect(within(panel).getByRole('button', { name: /2개 단락 덧붙이기/ })).toBeEnabled()
  })

  it('초안을 받은 뒤 방식을 바꾸면 받은 방식을 알리고, 저장 버튼은 받은 방식을 따른다', async () => {
    renderSections()
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    fireEvent.click(within(panel).getByRole('button', { name: '초안 받기' }))
    await within(panel).findByText('난중일기')
    fireEvent.click(within(panel).getByRole('radio', { name: '전체 새로 쓰기' }))
    expect(within(panel).getByText(/‘보강’로 받은 초안이에요/)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /2개 단락 덧붙이기/ })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /다시 받기/ })).toBeInTheDocument()
  })

  it('근거로 쓸 기록을 아이콘과 개수로 보여 주고(0은 숨김), 기록이 적으면 미리 알린다', () => {
    renderSections(undefined, { lifespan: '1545–1598', family: 0, tenures: 1, events: 0, relationships: 0 })
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    const facts = within(panel).getByRole('list', { name: '근거로 쓸 기록' })
    expect(within(facts).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '생몰 1545–1598',
      '재위·재임 1',
    ])
    expect(within(panel).getByText('기록이 적어 짧게 나올 수 있어요')).toBeInTheDocument()
  })

  it('더 다룰 내용을 실어 요청하고, ⌘↵로도 받는다', async () => {
    renderSections(undefined, { lifespan: null, family: 2, tenures: 1, events: 3, relationships: 1 })
    openAi()
    const panel = screen.getByRole('region', { name: '전기 AI 작성' })
    expect(within(panel).queryByText(/기록이 적어/)).not.toBeInTheDocument()
    const input = within(panel).getByLabelText('더 다룰 내용')
    fireEvent.change(input, { target: { value: '노량 해전' } })
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
    await within(panel).findByText('난중일기')
    expect(mockAssistPersonBiography).toHaveBeenCalledWith(
      expect.objectContaining({ focusPrompt: '노량 해전' }),
    )
  })
})
