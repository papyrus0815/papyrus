import React, { useEffect, useRef } from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { UnmatchedPersonCandidates } from './unmatched-person-candidates'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/api/ai-copilot', () => ({}))
jest.mock('@/shared/api/person-career', () => ({ personCareerApi: {} }))
jest.mock('@/shared/api/persons', () => ({}))
jest.mock('@/shared/api/persons-detail', () => ({}))
jest.mock('@/shared/ui/toast', () => ({ notify: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }))
jest.mock('@/widgets/country/country-list/ui/person-register-view-modal', () => ({
  PersonRegisterViewModal: () => null,
}))
jest.mock('@/shared/ui/country-picker', () => ({ CountryPicker: () => null }))

const CANDIDATE = {
  name: '신헌',
  originalName: null,
  role: '협상 대표',
  side: null,
  isPowerHolder: false,
  possibleMatches: [
    { personId: 'p1', name: '신헌', originalName: null, lifeLabel: '1811–1884', countryId: null, historicalCountryId: null },
  ],
}

/** 등록 모달처럼 루트에 버블 단계 Esc 리스너를 건다 */
function ModalLikeRoot({ onModalEsc }: { onModalEsc: () => void }) {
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
      <UnmatchedPersonCandidates
        embedded
        candidates={[CANDIDATE]}
        eventTitle="강화도 조약"
        fallbackCountryFor={() => null}
        countryNameOf={() => null}
        modernCountries={[]}
        historicalCountries={[]}
        onLinked={jest.fn()}
        onDismiss={jest.fn()}
        groundingFor={(name) => (name === '신헌' ? [] : undefined)}
      />
    </div>
  )
}

describe('UnmatchedPersonCandidates', () => {
  it('끼워 넣으면 머리줄 없이 칩만, 칩에 근거 여부가 붙는다', () => {
    renderWithTheme(<ModalLikeRoot onModalEsc={jest.fn()} />)
    expect(screen.queryByText('미등록 연관 후보')).not.toBeInTheDocument()
    expect(screen.getByText('확인 필요')).toBeInTheDocument()
  })

  it('펼친 카드의 Esc는 카드만 접고 등록창으로 넘기지 않는다', () => {
    const onModalEsc = jest.fn()
    renderWithTheme(<ModalLikeRoot onModalEsc={onModalEsc} />)
    const chip = screen.getByRole('button', { name: /신헌/ })
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-expanded', 'true')

    fireEvent.keyDown(chip, { key: 'Escape' })
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(onModalEsc).not.toHaveBeenCalled()

    // 접힌 뒤의 Esc는 원래대로 등록창이 받는다
    fireEvent.keyDown(chip, { key: 'Escape' })
    expect(onModalEsc).toHaveBeenCalledTimes(1)
  })
})
