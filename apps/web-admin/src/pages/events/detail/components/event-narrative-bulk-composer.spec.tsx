import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../use-event-detail'
import { EventNarrativeBulkComposer } from './event-narrative-bulk-composer'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}))

const mockAssist = jest.fn()
const mockSync = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => ({
  syncAiVectorsIncremental: (...args: unknown[]) => mockSync(...args),
}))
jest.mock('@/shared/api/event-narrative-compose', () => ({
  composeEventNarrative: (...args: unknown[]) => mockAssist(...args),
}))

function draft(kind: string) {
  return {
    targetKind: kind,
    leadSummaryHtml: `<p>${kind} 요약</p>`,
    sections: [{ title: `${kind} 단락`, contentHtml: `<p>${kind} 본문</p>` }],
  }
}

/** 서버 응답 — 요청한 갈래마다 초안 하나 */
function response(kinds: string[], overrides: Record<string, unknown> = {}) {
  return {
    drafts: kinds.map((kind) => draft(kind)),
    groundedRefs: [],
    removedRepeats: 0,
    droppedFutureSections: 0,
    modelName: 'm',
    fallbackNotice: null,
    errorDetail: null,
    latencyMs: 1,
    ...overrides,
  }
}

const respondToKinds = ({ kinds }: { kinds: string[] }) => Promise.resolve(response(kinds))

const baseEvent = {
  id: 'ev-1',
  title: '강화도 조약',
  background: null,
  aftermath: null,
  eventSections: [],
} as unknown as EventDetail

beforeEach(() => {
  mockAssist.mockReset()
  mockSync.mockReset().mockResolvedValue(undefined)
  window.localStorage.removeItem('papyrus:ai-form-preferred-model')
})

describe('EventNarrativeBulkComposer', () => {
  it('배경·전개·여파를 한 요청으로 만들고 고른 갈래를 patch 한 번으로 넣는다', async () => {
    mockAssist.mockImplementation(respondToKinds)
    const onPatch = jest.fn()
    const onClose = jest.fn()
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={baseEvent}
        isCollection={false}
        onPatch={onPatch}
        onClose={onClose}
      />,
    )
    expect(mockAssist).toHaveBeenCalledTimes(1)
    expect(mockAssist.mock.calls[0][0].kinds).toEqual(['background', 'narrative', 'aftermath'])

    await screen.findByText('고른 3갈래 넣기')
    // 전개는 빼고 넣는다
    fireEvent.click(screen.getByRole('checkbox', { name: /전개 넣기/ }))
    fireEvent.click(screen.getByRole('button', { name: /고른 2갈래 넣기/ }))

    expect(onPatch).toHaveBeenCalledTimes(1)
    const [patch] = onPatch.mock.calls[0]
    expect(patch.background).toBe('<p>background 요약</p>')
    expect(patch.aftermath).toBe('<p>aftermath 요약</p>')
    expect(patch.eventSections).toEqual([
      { title: 'background 단락', content: '<p>background 본문</p>', sectionType: 'background', order: 0 },
      { title: 'aftermath 단락', content: '<p>aftermath 본문</p>', sectionType: 'aftermath', order: 1 },
    ])
    expect(onClose).toHaveBeenCalled()
  })

  it('묶음 사건은 배경·여파만 만든다', () => {
    mockAssist.mockImplementation(() => new Promise(() => {}))
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={baseEvent}
        isCollection
        onPatch={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    expect(mockAssist.mock.calls[0][0].kinds).toEqual(['background', 'aftermath'])
    expect(screen.getByText('AI로 배경·여파 쓰기')).toBeInTheDocument()
  })

  it('실패하면 갈래마다 알리고, 한 갈래만 다시 만들 때는 다른 갈래 초안을 겹치지 말 것으로 보낸다', async () => {
    mockAssist.mockResolvedValueOnce(response([], { drafts: [], errorDetail: '시간 초과' }))
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={baseEvent}
        isCollection={false}
        onPatch={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    expect(await screen.findAllByRole('alert')).toHaveLength(3)

    mockAssist.mockImplementation(respondToKinds)
    fireEvent.click(screen.getByRole('button', { name: '배경 다시 만들기' }))
    await screen.findByText('고른 1갈래 넣기')
    expect(mockAssist).toHaveBeenLastCalledWith({ eventId: 'ev-1', kinds: ['background'], format: 'prose' })

    fireEvent.click(screen.getByRole('button', { name: '전개 다시 만들기' }))
    await waitFor(() => expect(screen.getByText('고른 2갈래 넣기')).toBeInTheDocument())
    expect(mockAssist).toHaveBeenLastCalledWith({
      eventId: 'ev-1',
      kinds: ['narrative'],
      format: 'prose',
      avoidTexts: ['background 요약', 'background 본문'],
    })
  })

  it('서버가 걸러 낸 겹친 문장·미래 단락 수를 알린다', async () => {
    mockAssist.mockImplementation(({ kinds }: { kinds: string[] }) =>
      Promise.resolve(response(kinds, { removedRepeats: 4, droppedFutureSections: 1 })),
    )
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={baseEvent}
        isCollection={false}
        onPatch={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    expect(
      await screen.findByText('겹치는 문장 4개를 뺐습니다 · 오늘 이후 시기의 단락 1개를 뺐습니다'),
    ).toBeInTheDocument()
  })

  it('이미 있는 단락은 id째 두고 뒤에 붙이며, 이미 쓴 요약은 덮지 않는다', async () => {
    mockAssist.mockImplementation(respondToKinds)
    const onPatch = jest.fn()
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={
          {
            ...baseEvent,
            background: '<p>기존 배경</p>',
            eventSections: [
              { id: 's-1', title: '기존', content: '<p>x</p>', order: 0, sectionType: 'background' },
            ],
          } as unknown as EventDetail
        }
        isCollection
        onPatch={onPatch}
        onClose={jest.fn()}
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: /고른 2갈래 넣기/ }))
    const [patch] = onPatch.mock.calls[0]
    expect(patch.background).toBeUndefined()
    expect(patch.aftermath).toBe('<p>aftermath 요약</p>')
    expect(patch.eventSections.map((section: { id?: string; title: string }) => section.id ?? section.title)).toEqual([
      's-1',
      'background 단락',
      'aftermath 단락',
    ])
  })

  it('양식을 요약+항목으로 바꾸면 기억하고 세 갈래를 그 양식으로 다시 쓴다', async () => {
    window.localStorage.removeItem('papyrus.eventNarrativeFormat')
    mockAssist.mockImplementation(respondToKinds)
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={baseEvent}
        isCollection={false}
        onPatch={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    await screen.findByText('고른 3갈래 넣기')
    mockAssist.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '요약+항목' }))
    expect(mockAssist.mock.calls.map(([input]) => input.format)).toEqual(['outline'])
    expect(window.localStorage.getItem('papyrus.eventNarrativeFormat')).toBe('outline')
    await screen.findByText('고른 3갈래 넣기')
  })

  it('상단 모델 드롭다운에서 상위 모델을 고르면 해당 모델로 세 갈래를 다시 생성하고 참고 근거를 표시한다', async () => {
    mockAssist.mockImplementation(({ kinds }: { kinds: string[] }) =>
      Promise.resolve(
        response(kinds, {
          groundedRefs: [
            {
              refKey: 'W1',
              title: '강화도 조약 - 한국민족문화대백과사전',
              locator: 'https://encykorea.aks.ac.kr',
              docKind: 'WEB_SEARCH',
            },
          ],
        }),
      ),
    )
    renderWithTheme(
      <EventNarrativeBulkComposer
        event={baseEvent}
        isCollection={false}
        onPatch={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    await screen.findByText('고른 3갈래 넣기')
    expect(screen.getByText(/참고 근거 1건: 강화도 조약 - 한국민족문화대백과사전/)).toBeInTheDocument()

    mockAssist.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'AI 서술 모델 선택' }))
    fireEvent.click(screen.getByRole('option', { name: /Gemini 4 Hydrogen/ }))

    expect(mockAssist).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'ev-1',
        kinds: ['background', 'narrative', 'aftermath'],
        preferredModel: 'gemini-4-hydrogen',
      }),
    )
    await screen.findByText('고른 3갈래 넣기')
  })
})
