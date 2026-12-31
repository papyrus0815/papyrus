import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { AiAssistSheet } from './ai-assist-sheet'

it('아래 창은 Esc와 바깥 누름으로 닫히고, 안을 누르면 그대로다', () => {
  const onClose = jest.fn()
  renderWithTheme(
    <AiAssistSheet onClose={onClose}>
      <button type="button">채우기</button>
    </AiAssistSheet>,
  )
  const sheet = screen.getByRole('dialog', { name: 'AI 도우미' })
  fireEvent.mouseDown(screen.getByRole('button', { name: '채우기' }))
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.keyDown(sheet, { key: 'Escape' })
  fireEvent.mouseDown(sheet.parentElement as HTMLElement)
  expect(onClose).toHaveBeenCalledTimes(2)
})
