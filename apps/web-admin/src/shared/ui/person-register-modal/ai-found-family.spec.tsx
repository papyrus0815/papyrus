import React, { useEffect, useRef } from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { AiDraftSummaryLine } from './ai-draft-summary-line'
import { AiFoundParents } from './ai-found-family'

const DRAFT = {
  name: '방원',
  surname: '이',
  middleName: null,
  nameDisplayOrder: 'korean',
  originalName: '李芳遠',
  birth: { era: 'AD', year: 1367, month: null, day: null, isUnknown: false, isApproximate: false },
  death: { era: 'AD', year: 1422, month: null, day: null, isUnknown: false, isApproximate: false },
  isAlive: false,
  matchedCountryName: '조선',
  suggestedCountryName: null,
  biography: '조선 제3대 국왕.',
} as never

/** 등록 모달처럼 루트에 버블 단계 Esc 리스너 */
function ModalLikeRoot({ onModalEsc, onCreate }: { onModalEsc: () => void; onCreate: jest.Mock }) {
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = rootRef.current
    const handle = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') onModalEsc()
    }
    root?.addEventListener('keydown', handle)
    return () => root?.removeEventListener('keydown', handle)
  }, [onModalEsc])
  return (
    <div ref={rootRef}>
      <AiFoundParents
        items={[{ slot: 'father', name: '태종 이방원' }]}
        loadDraft={() => Promise.resolve(DRAFT)}
        creatingSlot={null}
        onCreate={onCreate}
        onSkip={jest.fn()}
        onDismiss={jest.fn()}
      />
    </div>
  )
}

describe('AiFoundParents', () => {
  it('누르면 초안(생몰·국적·약력)을 먼저 보여 주고, 생성·연결은 그 초안을 넘긴다', async () => {
    const onCreate = jest.fn()
    renderWithTheme(<ModalLikeRoot onModalEsc={jest.fn()} onCreate={onCreate} />)
    fireEvent.click(screen.getByRole('button', { name: /부친\s*태종 이방원/ }))
    expect(await screen.findByText('이방원')).toBeInTheDocument()
    expect(screen.getByText('1367–1422')).toBeInTheDocument()
    expect(screen.getByText('조선 제3대 국왕.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '생성·연결' }))
    expect(onCreate).toHaveBeenCalledWith({ slot: 'father', name: '태종 이방원' }, DRAFT)
  })

  it('펼친 초안의 Esc는 초안만 접고 등록창으로 넘기지 않는다', async () => {
    const onModalEsc = jest.fn()
    renderWithTheme(<ModalLikeRoot onModalEsc={onModalEsc} onCreate={jest.fn()} />)
    const chip = screen.getByRole('button', { name: /부친\s*태종 이방원/ })
    fireEvent.click(chip)
    await screen.findByText('이방원')
    fireEvent.keyDown(chip, { key: 'Escape' })
    await waitFor(() => expect(chip).toHaveAttribute('aria-expanded', 'false'))
    expect(onModalEsc).not.toHaveBeenCalled()
  })
})

describe('AiDraftSummaryLine', () => {
  it('남은 일은 0건이면 숨기고, 누르면 그 칸으로 / 다시 쓰기는 패널을 연다', () => {
    const onJump = jest.fn()
    const onReopen = jest.fn()
    renderWithTheme(
      <AiDraftSummaryLine
        summaryNote="23개 항목 채움"
        items={[
          { key: 'dynasty', label: '미등록 가문', count: 0, onJump: jest.fn() },
          { key: 'parents', label: '미등록 부모', count: 2, onJump },
        ]}
        laterNote="저장 뒤 확인: 재위·재임 1"
        onReopen={onReopen}
        onDismiss={jest.fn()}
      />,
    )
    expect(screen.queryByText(/미등록 가문/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /미등록 부모/ }))
    expect(onJump).toHaveBeenCalled()
    expect(screen.getByText('저장 뒤 확인: 재위·재임 1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /되돌리기/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /다시 쓰기/ }))
    expect(onReopen).toHaveBeenCalled()
  })
})
