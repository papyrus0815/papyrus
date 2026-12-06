import { useRef, useState } from 'react'

import '@testing-library/jest-dom'
import { act, fireEvent, render, screen } from '@testing-library/react'

import { useModalBehavior } from './use-modal-behavior.hook'

/** 저장 중엔 Esc로 닫히지 않게 하는 흔한 모달 — 저장 버튼은 저장 중 비활성화된다 */
function SavingModal({ onClose }: { onClose: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)
  useModalBehavior({
    isOpen: true,
    onClose,
    containerRef,
    closeOnEsc: !saving,
  })
  return (
    <div ref={containerRef} role="dialog" tabIndex={-1}>
      <input aria-label="가문" />
      <button type="button" disabled={saving} onClick={() => setSaving(true)}>
        인물 등록
      </button>
      <button type="button" onClick={() => setSaving(false)}>
        저장 끝
      </button>
    </div>
  )
}

function flushAnimationFrames() {
  act(() => {
    jest.runOnlyPendingTimers()
  })
}

describe('useModalBehavior', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    // jsdom은 배치를 하지 않아 크기가 0 — 훅이 '보이는' 칸만 고르므로 보이는 것으로 친다
    jest
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockImplementation(() => [{}] as unknown as DOMRectList)
    jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) =>
        window.setTimeout(() => callback(performance.now()), 0),
      )
    jest
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((handle) => window.clearTimeout(handle))
  })

  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('열릴 때 첫 입력 칸에 포커스를 준다', () => {
    render(<SavingModal onClose={jest.fn()} />)
    flushAnimationFrames()
    expect(screen.getByLabelText('가문')).toHaveFocus()
  })

  it('열려 있는 동안 closeOnEsc가 바뀌어도 포커스를 되돌리거나 첫 칸으로 다시 옮기지 않는다', () => {
    function PageWithTrigger() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            자세히 등록
          </button>
          {open && <SavingModal onClose={() => setOpen(false)} />}
        </>
      )
    }
    render(<PageWithTrigger />)
    const trigger = screen.getByRole('button', { name: '자세히 등록' })
    trigger.focus()
    fireEvent.click(trigger)
    flushAnimationFrames()
    expect(screen.getByLabelText('가문')).toHaveFocus()

    const memo = screen.getByRole('button', { name: '저장 끝' })
    memo.focus()
    // 저장 시작 — closeOnEsc가 꺼진다. 예전엔 여기서 포커스가 여는 단추로 갔다가 첫 칸(가문)으로 튀었다
    fireEvent.click(screen.getByRole('button', { name: '인물 등록' }))
    flushAnimationFrames()
    expect(trigger).not.toHaveFocus()
    expect(screen.getByLabelText('가문')).not.toHaveFocus()
    expect(memo).toHaveFocus()
  })

  it('Esc 닫기는 그때그때의 closeOnEsc를 따른다', () => {
    const onClose = jest.fn()
    render(<SavingModal onClose={onClose} />)
    flushAnimationFrames()

    fireEvent.click(screen.getByRole('button', { name: '인물 등록' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '저장 끝' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
