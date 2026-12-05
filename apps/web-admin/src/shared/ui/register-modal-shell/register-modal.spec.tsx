import { useState } from 'react'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { RegisterModal } from './register-modal'

function setup(overrides: Partial<Parameters<typeof RegisterModal>[0]> = {}) {
  const onClose = jest.fn()
  const props = {
    isOpen: true,
    onClose,
    title: '등록 모달 제목',
    children: <div>본문</div>,
    ...overrides,
  }
  const view = renderWithTheme(<RegisterModal {...props} />)
  return { ...view, onClose }
}

describe('RegisterModal', () => {
  it('isOpen=false면 렌더하지 않는다', () => {
    setup({ isOpen: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('dialog 역할 + aria-modal + aria-labelledby가 제목을 가리킨다', () => {
    setup()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    const labelledBy = dialog.getAttribute('aria-labelledby')
    expect(labelledBy).toBeTruthy()
    expect(document.getElementById(labelledBy as string)).toHaveTextContent(
      '등록 모달 제목',
    )
  })

  it('Esc로 onClose 호출', () => {
    const { onClose } = setup()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('열린 콤보박스 안의 Esc는 모달을 닫지 않는다(목록만 닫히게)', () => {
    const { onClose } = setup({
      children: (
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls="list"
          aria-label="수반 인물"
        />
      ),
    })
    fireEvent.keyDown(screen.getByRole('combobox', { name: '수반 인물' }), {
      key: 'Escape',
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('닫힌 콤보박스의 Esc는 그대로 모달을 닫는다', () => {
    const { onClose } = setup({
      children: (
        <input
          role="combobox"
          aria-expanded="false"
          aria-controls="list"
          aria-label="수반 인물"
        />
      ),
    })
    fireEvent.keyDown(screen.getByRole('combobox', { name: '수반 인물' }), {
      key: 'Escape',
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('닫기 버튼 클릭 시 onClose', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByLabelText('닫기'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('열리면 body 스크롤을 잠그고 언마운트 시 복원', () => {
    const { unmount } = setup()
    expect(document.body.style.overflow).toBe('hidden')
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  describe('안쪽 등록 폼 (nestChildRegisterModals)', () => {
    function NestedHarness({
      onOuterClose,
      nest = true,
    }: {
      onOuterClose: () => void
      nest?: boolean
    }) {
      const [innerOpen, setInnerOpen] = useState(false)
      return (
        <RegisterModal
          isOpen
          onClose={onOuterClose}
          title="사건 등록"
          nestChildRegisterModals={nest}
        >
          <input aria-label="사건 제목" defaultValue="작성 중" />
          <button type="button" onClick={() => setInnerOpen(true)}>
            인물 자세히 등록
          </button>
          <RegisterModal
            isOpen={innerOpen}
            onClose={() => setInnerOpen(false)}
            title="인물 등록"
          >
            <input aria-label="인물 이름" />
          </RegisterModal>
        </RegisterModal>
      )
    }

    function outerDialog() {
      return screen
        .getAllByRole('dialog')
        .find(
          (dialog) =>
            dialog.getAttribute('aria-labelledby') &&
            document.getElementById(
              dialog.getAttribute('aria-labelledby') as string,
            )?.textContent === '사건 등록',
        ) as HTMLElement
    }

    it('겹창(오버레이) 없이 바깥 박스 안에 그리고, 바깥 내용은 가려 둔다', () => {
      renderWithTheme(<NestedHarness onOuterClose={jest.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: '인물 자세히 등록' }))

      const inner = screen
        .getByLabelText('인물 이름')
        .closest('[role="dialog"]')
      const outer = outerDialog()
      expect(inner).not.toBe(outer)
      expect(outer.contains(inner)).toBe(true)
      expect(outer).toHaveAttribute('data-nested-open', 'true')
      // 바깥 폼은 언마운트하지 않는다 — 입력값이 그대로 남는다
      expect(screen.getByLabelText('사건 제목')).toHaveValue('작성 중')
    })

    it("안쪽 폼은 닫기(X) 대신 '← 바깥 제목'으로 돌아가고, 돌아오면 가림이 풀린다", async () => {
      const onOuterClose = jest.fn()
      renderWithTheme(<NestedHarness onOuterClose={onOuterClose} />)
      fireEvent.click(screen.getByRole('button', { name: '인물 자세히 등록' }))

      expect(screen.getAllByLabelText('닫기')).toHaveLength(1) // 바깥 것만
      fireEvent.click(
        screen.getByRole('button', { name: '사건 등록 화면으로 돌아가기' }),
      )

      // 가림은 닫는 즉시(포커스 복원 전에) 풀린다 — 안쪽 박스는 퇴장 애니메이션 뒤에 빠진다
      expect(outerDialog()).not.toHaveAttribute('data-nested-open')
      await waitFor(() =>
        expect(screen.queryByLabelText('인물 이름')).not.toBeInTheDocument(),
      )
      expect(onOuterClose).not.toHaveBeenCalled()
    })

    it('안쪽 폼의 Esc는 안쪽만 닫는다', async () => {
      const onOuterClose = jest.fn()
      renderWithTheme(<NestedHarness onOuterClose={onOuterClose} />)
      fireEvent.click(screen.getByRole('button', { name: '인물 자세히 등록' }))

      fireEvent.keyDown(screen.getByLabelText('인물 이름'), { key: 'Escape' })
      await waitFor(() =>
        expect(screen.queryByLabelText('인물 이름')).not.toBeInTheDocument(),
      )
      expect(onOuterClose).not.toHaveBeenCalled()
    })

    it('바깥 상자를 안쪽 폼이 혼자 떴을 때의 크기로 바꾸고, 돌아오면 원래대로 둔다', async () => {
      function SizedHarness() {
        const [innerOpen, setInnerOpen] = useState(false)
        const [deepOpen, setDeepOpen] = useState(false)
        const [wide, setWide] = useState(true)
        return (
          <RegisterModal
            isOpen
            onClose={jest.fn()}
            title="사건 등록"
            nestChildRegisterModals
          >
            <button type="button" onClick={() => setInnerOpen(true)}>
              인물 자세히 등록
            </button>
            <RegisterModal
              isOpen={innerOpen}
              onClose={() => setInnerOpen(false)}
              title="인물 등록"
              maxWidth={wide ? 'min(1440px, 96vw)' : 'min(1040px, 96vw)'}
              height={wide ? '90vh' : undefined}
            >
              <button type="button" onClick={() => setWide((prev) => !prev)}>
                보기 전환
              </button>
              <button type="button" onClick={() => setDeepOpen(true)}>
                국가 등록
              </button>
              <RegisterModal
                isOpen={deepOpen}
                onClose={() => setDeepOpen(false)}
                title="국가 등록"
                maxWidth="min(720px, 96vw)"
              >
                <input aria-label="국가 이름" />
              </RegisterModal>
            </RegisterModal>
          </RegisterModal>
        )
      }

      renderWithTheme(<SizedHarness />)
      const outer = outerDialog()
      fireEvent.click(screen.getByRole('button', { name: '인물 자세히 등록' }))
      expect(outer.style.width).toBe('min(1440px, 96vw)')
      // 브라우저마다 min(90vh, 90vh)를 calc(90vh) 등으로 바꿔 적는다 — 값이 걸렸는지만 본다
      expect(outer.style.height).toContain('90vh')

      // 안쪽 폼이 보기를 바꾸면 바깥 상자도 따라간다(고정 높이가 없으면 바깥 높이 그대로)
      fireEvent.click(screen.getByRole('button', { name: '보기 전환' }))
      expect(outer.style.width).toBe('min(1040px, 96vw)')
      expect(outer.style.height).toBe('')

      // 몇 겹이든 맨 바깥 상자가 맨 안쪽 폼 크기를 따르고, 닫으면 한 겹 전 크기로
      fireEvent.click(screen.getByRole('button', { name: '국가 등록' }))
      expect(outer.style.width).toBe('min(720px, 96vw)')
      fireEvent.click(
        screen.getByRole('button', { name: '인물 등록 화면으로 돌아가기' }),
      )
      expect(outer.style.width).toBe('min(1040px, 96vw)')

      fireEvent.click(
        screen.getByRole('button', { name: '사건 등록 화면으로 돌아가기' }),
      )
      expect(outer.style.width).toBe('')
      expect(outer.style.minHeight).toBe('')
    })

    it('끄면 예전처럼 따로 뜬다', () => {
      renderWithTheme(<NestedHarness onOuterClose={jest.fn()} nest={false} />)
      fireEvent.click(screen.getByRole('button', { name: '인물 자세히 등록' }))

      const inner = screen
        .getByLabelText('인물 이름')
        .closest('[role="dialog"]')
      expect(outerDialog().contains(inner)).toBe(false)
      expect(
        screen.queryByRole('button', { name: '사건 등록 화면으로 돌아가기' }),
      ).not.toBeInTheDocument()
    })
  })
})
