import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import {
  NarrativeHtmlPreview,
  ParagraphReformatPanel,
  reformatBlockReason,
} from './paragraph-reformat-panel'

const mockReformat = jest.fn()
jest.mock('@/shared/api/event-paragraph-reformat', () => ({
  reformatEventParagraph: (...args: unknown[]) => mockReformat(...args),
}))
jest.mock('@/shared/ui/ai-form-assist-bar/ai-model-preference', () => ({
  getSavedPreferredAiModel: () => 'model-x',
}))

const SOURCE = '<p>1685년 청군이 알바진을 포위했다.</p>'

beforeEach(() => mockReformat.mockReset())

describe('ParagraphReformatPanel', () => {
  it('열리면 바로 바꾸고, 전·후를 보여 준 뒤 반영한다', async () => {
    mockReformat.mockResolvedValue({
      contentHtml: '<p>청이 포위했다.</p><ul><li><strong>1차 포위</strong>: 1685년 알바진.</li></ul>',
      missingNumbers: [],
      modelName: 'model-x',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: 1200,
    })
    const onApply = jest.fn()
    const onClose = jest.fn()
    renderWithTheme(
      <ParagraphReformatPanel
        eventId="ev-1"
        paragraphLabel="전개 2단락"
        paragraphTitle="알바진 전투"
        paragraphContentHtml={SOURCE}
        onApply={onApply}
        onClose={onClose}
      />,
    )
    expect(await screen.findByText('1차 포위')).toBeInTheDocument()
    expect(screen.getByText('1차 포위').tagName).toBe('STRONG')
    expect(screen.getByText('1685년 청군이 알바진을 포위했다.')).toBeInTheDocument()
    expect(mockReformat).toHaveBeenCalledWith({
      eventId: 'ev-1',
      title: '알바진 전투',
      contentHtml: SOURCE,
      preferredModel: 'model-x',
    })
    fireEvent.click(screen.getByRole('button', { name: '이 양식으로 바꾸기' }))
    expect(onApply).toHaveBeenCalledWith(
      '<p>청이 포위했다.</p><ul><li><strong>1차 포위</strong>: 1685년 알바진.</li></ul>',
    )
    expect(onClose).toHaveBeenCalled()
  })

  it('빠진 숫자를 경고하고, 실패하면 반영을 막는다', async () => {
    mockReformat.mockResolvedValueOnce({
      contentHtml: '<p>청이 포위했다.</p>',
      missingNumbers: ['1685'],
      modelName: 'm',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: 1,
    })
    const { unmount } = renderWithTheme(
      <ParagraphReformatPanel
        eventId="ev-1"
        paragraphLabel="배경 1단락"
        paragraphTitle="t"
        paragraphContentHtml={SOURCE}
        onApply={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    expect(await screen.findByText(/원문의 숫자 1685/)).toBeInTheDocument()
    unmount()

    mockReformat.mockRejectedValueOnce(new Error('단락이 너무 깁니다'))
    renderWithTheme(
      <ParagraphReformatPanel
        eventId="ev-1"
        paragraphLabel="배경 1단락"
        paragraphTitle="t"
        paragraphContentHtml={SOURCE}
        onApply={jest.fn()}
        onClose={jest.fn()}
      />,
    )
    expect(await screen.findByText('단락이 너무 깁니다')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '이 양식으로 바꾸기' })).toBeDisabled()
  })

  it('비교 칸은 강조 표기 기호 없이 보인다', () => {
    renderWithTheme(<NarrativeHtmlPreview contentHtml="<p>합의는 *문서로 남지 않은* 약속이었다.</p>" />)
    expect(screen.getByText('합의는 문서로 남지 않은 약속이었다.')).toBeInTheDocument()
  })

  it('링크·사진이 든 단락과 빈 단락은 막는다', () => {
    expect(reformatBlockReason('<p><img src="a.png"/></p>')).toMatch(/사라져요/)
    expect(reformatBlockReason('<p><span data-entity-id="1">강희제</span></p>')).toMatch(/사라져요/)
    expect(reformatBlockReason('<p></p>')).toBe('본문이 비어 있어요')
    expect(reformatBlockReason(SOURCE)).toBeNull()
  })
})
