import React from 'react'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { AiModelSelectDropdown } from './ai-form-assist-bar'
import { SHARED_AI_MODEL_CATALOG } from './ai-model-preference'

/** 잘리는 칸(overflow: hidden) 안에 둬도 메뉴가 body로 나와 보이는지 */
function renderInClippedBox(onChange = jest.fn()) {
  renderWithTheme(
    <div data-testid="clipped-box" style={{ overflow: 'hidden', height: 30 }}>
      <AiModelSelectDropdown value={SHARED_AI_MODEL_CATALOG[0].id} onChange={onChange} />
    </div>,
  )
  return onChange
}

describe('AiModelSelectDropdown', () => {
  it('메뉴는 잘리는 칸 밖(body)에 열려 모델을 고를 수 있다', () => {
    const onChange = renderInClippedBox()
    fireEvent.click(screen.getByRole('button', { name: 'AI 모델 선택' }))
    const menu = screen.getByRole('listbox', { name: 'AI 모델 선택' })
    expect(screen.getByTestId('clipped-box')).not.toContainElement(menu)
    expect(menu.parentElement).toBe(document.body)

    const target = SHARED_AI_MODEL_CATALOG[1]
    fireEvent.click(screen.getAllByRole('option')[1])
    expect(onChange).toHaveBeenCalledWith(target.id)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('메뉴 안을 눌러도 닫히지 않고, 바깥을 누르면 닫힌다', () => {
    renderInClippedBox()
    fireEvent.click(screen.getByRole('button', { name: 'AI 모델 선택' }))
    fireEvent.mouseDown(screen.getAllByRole('option')[0])
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
