import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EventNarrativeAiComposer } from './event-background-ai-composer'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}))
jest.mock('@/shared/ui/ai-form-assist-bar', () => ({ AiModelSelectDropdown: () => null }))

const mockAssist = jest.fn()
jest.mock('@/shared/api/event-narrative-compose', () => ({
  composeEventNarrative: (...args: unknown[]) => mockAssist(...args),
}))

beforeEach(() => {
  mockAssist.mockReset()
  window.localStorage.removeItem('papyrus.eventNarrativeFormat')
})

describe('EventNarrativeAiComposer 작성 양식', () => {
  it('요약+항목을 고르면 그 양식으로 요청하고, 고친 목록 줄을 굵은 항목 목록으로 반영한다', async () => {
    mockAssist.mockResolvedValue({
      drafts: [
        {
          targetKind: 'narrative',
          leadSummaryHtml: '',
          sections: [
            {
              title: '원폭과 소련 참전 (1945년 8월)',
              contentHtml:
                '<p>일본은 항복을 미뤘다.</p><ul><li><strong>원폭 투하</strong>: 8월 6일 히로시마.</li></ul>',
            },
          ],
        },
      ],
      groundedRefs: [],
      removedRepeats: 0,
      droppedFutureSections: 0,
      modelName: 'm',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: 1,
    })
    const onApply = jest.fn()
    renderWithTheme(
      <EventNarrativeAiComposer
        eventId="ev-1"
        eventTitle="일본의 항복"
        targetKind="narrative"
        hasExistingLead={false}
        hasExistingSections={false}
        onApply={onApply}
        onClose={jest.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '요약+항목' }))
    expect(window.localStorage.getItem('papyrus.eventNarrativeFormat')).toBe('outline')
    fireEvent.click(screen.getByRole('button', { name: /초안 생성/ }))
    // 패널은 AI API를 동적 import로 불러 호출이 한 박자 늦다
    await waitFor(() =>
      expect(mockAssist).toHaveBeenCalledWith(
        expect.objectContaining({ format: 'outline', kinds: ['narrative'] }),
      ),
    )

    // 편집칸에는 '* 항목: 내용' 줄로 보인다
    expect(await screen.findByDisplayValue(/\* 원폭 투하: 8월 6일 히로시마\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /단락 1개 반영/ }))
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        sections: [
          {
            title: '원폭과 소련 참전 (1945년 8월)',
            contentHtml:
              '<p>일본은 항복을 미뤘다.</p><ul><li><strong>원폭 투하</strong>: 8월 6일 히로시마.</li></ul>',
          },
        ],
      }),
    )
  })
})
