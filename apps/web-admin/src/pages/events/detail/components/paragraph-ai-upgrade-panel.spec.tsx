import React from 'react'

import '@testing-library/jest-dom'
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { ParagraphAiUpgradePanel, type ParagraphAiUpgradePanelProps } from './paragraph-ai-upgrade-panel'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { info: jest.fn(), success: jest.fn(), error: jest.fn() },
}))
jest.mock('@/shared/ui/ai-form-assist-bar', () => ({ AiModelSelectDropdown: () => null }))

const baseProps: ParagraphAiUpgradePanelProps = {
  eventId: 'ev-1',
  targetKind: 'background',
  paragraphLabel: '배경 1단락',
  paragraphIndex: 0,
  paragraphTitle: '단락',
  paragraphContentHtml: '<p>본문</p>',
  allowTitleEdit: true,
  allSections: [],
  onUpgradeParagraph: jest.fn(),
  onAppendToParagraph: jest.fn(),
}

describe('ParagraphAiUpgradePanel', () => {
  it('닫혀 있을 때는 본문 흐름에 아무 줄도 세우지 않는다', () => {
    const { container } = renderWithTheme(<ParagraphAiUpgradePanel {...baseProps} />)
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByText(/업그레이드/)).not.toBeInTheDocument()
  })

  it('단락 도구의 질문(externalOpenSignal)으로 열린다', () => {
    renderWithTheme(
      <ParagraphAiUpgradePanel {...baseProps} externalOpenSignal={{ seq: 1, excerpt: null }} />,
    )
    expect(screen.getByRole('region', { name: '배경 1단락 AI 질문 및 업그레이드' })).toBeInTheDocument()
  })
})
