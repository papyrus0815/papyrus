import { act, fireEvent, render, screen } from '@testing-library/react'
import { ThemeProvider } from 'styled-components'

import { HoverTipLayer } from './hover-tip-layer'

const theme = { mode: 'light' } as never

function setup(ui: React.ReactNode) {
  return render(
    <ThemeProvider theme={theme}>
      <HoverTipLayer />
      {ui}
    </ThemeProvider>,
  )
}

describe('HoverTipLayer', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('title 단추에 올리면 잠시 뒤 말풍선, 떠나면 title을 되돌린다', () => {
    setup(
      <button type="button" title="천천히 돌리기 — 성운이 저절로 돈다">
        <svg aria-hidden />
      </button>,
    )
    const button = screen.getByRole('button')
    fireEvent.pointerOver(button, { pointerType: 'mouse' })
    // 기본 툴팁이 겹치지 않게 title을 떼고, 아이콘 단추는 이름을 aria-label로 지킨다
    expect(button.getAttribute('title')).toBeNull()
    expect(button.getAttribute('aria-label')).toBe('천천히 돌리기 — 성운이 저절로 돈다')
    act(() => {
      jest.advanceTimersByTime(300)
    })
    expect(screen.getByRole('tooltip').textContent).toBe('천천히 돌리기 — 성운이 저절로 돈다')
    fireEvent.pointerOut(button, { pointerType: 'mouse' })
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(button.getAttribute('title')).toBe('천천히 돌리기 — 성운이 저절로 돈다')
    expect(button.getAttribute('aria-label')).toBeNull()
  })

  it('글자 없는 아이콘 단추는 aria-label을 설명으로', () => {
    setup(<button type="button" aria-label="다른 보기" />)
    fireEvent.pointerOver(screen.getByRole('button'), { pointerType: 'mouse' })
    act(() => {
      jest.advanceTimersByTime(300)
    })
    expect(screen.getByRole('tooltip').textContent).toBe('다른 보기')
  })

  it('글자가 있고 title이 없는 단추에는 띄우지 않는다', () => {
    setup(<button type="button">저장</button>)
    fireEvent.pointerOver(screen.getByRole('button'), { pointerType: 'mouse' })
    act(() => {
      jest.advanceTimersByTime(300)
    })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
