import React, { useEffect, useRef } from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { UnmatchedPersonCandidates, existingSearchQuery } from './unmatched-person-candidates'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
const mockAssistPersonForm = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => ({
  assistPersonForm: (...args: unknown[]) => mockAssistPersonForm(...args),
}))
jest.mock('@/shared/api/person-career', () => ({ personCareerApi: {} }))
jest.mock('@/shared/api/persons', () => ({}))
const mockGetPersonDetailById = jest.fn()
jest.mock('@/shared/api/persons-detail', () => ({
  getPersonDetailById: (...args: unknown[]) => mockGetPersonDetailById(...args),
}))
jest.mock('@/shared/ui/toast', () => ({ notify: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }))
/** 등록 모달 스텁 — 저장(onPersonCreated)과 닫기(onClose)를 따로 누를 수 있게 */
jest.mock('@/widgets/country/country-list/ui/person-register-view-modal', () => ({
  PersonRegisterViewModal: (props: { onPersonCreated?: (id: string) => void; onClose: () => void }) => (
    <div data-testid="person-register-modal">
      <button type="button" onClick={() => props.onPersonCreated?.('p-new')}>
        가짜 저장
      </button>
      <button type="button" onClick={props.onClose}>
        가짜 닫기
      </button>
    </div>
  ),
}))
jest.mock('@/shared/ui/country-picker', () => ({ CountryPicker: () => null }))
/** 인물 고르기 스텁 — 첫 검색어를 보여 주고, 등록된 인물 하나를 고를 수 있게 */
jest.mock('@/shared/ui/person-picker', () => ({
  PersonPickerModal: (props: {
    title?: string
    initialQuery?: string
    onSelect: (personId: string, personName: string) => void
    onClose: () => void
  }) => (
    <div data-testid="person-picker">
      <span>{props.title}</span>
      <span data-testid="picker-query">{props.initialQuery}</span>
      <button type="button" onClick={() => props.onSelect('p-yuan', '위안스카이')}>
        위안스카이 고르기
      </button>
    </div>
  ),
}))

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
  it('AI 초안은 이름만 원문으로, 사건 제목은 단서(contextHint)로 보낸다 — 약력이 사건 위주가 되지 않게', async () => {
    mockAssistPersonForm.mockRejectedValue(new Error('시간 초과'))
    renderWithTheme(
      <UnmatchedPersonCandidates
        candidates={[{ ...CANDIDATE, originalName: '申櫶', possibleMatches: [] }]}
        eventTitle="강화도 조약"
        fallbackCountryFor={() => null}
        countryNameOf={() => null}
        modernCountries={[]}
        historicalCountries={[]}
        onLinked={jest.fn()}
        onDismiss={jest.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /신헌/ }))
    await waitFor(() => expect(mockAssistPersonForm).toHaveBeenCalled())
    expect(mockAssistPersonForm.mock.calls[0][0]).toMatchObject({
      promptOrText: '신헌 [申櫶]',
      contextHint: '‘강화도 조약’에 관련된 인물',
    })
  })

  it('자세히 등록으로 저장해도 모달을 닫을 때까지 사건에 잇지 않는다 — 마지막 후보면 블록째 내려가 재위·재임 단계가 사라졌다', async () => {
    mockAssistPersonForm.mockRejectedValue(new Error('시간 초과'))
    mockGetPersonDetailById.mockResolvedValue({
      id: 'p-new',
      name: '헌',
      surname: '신',
      countryId: null,
      historicalCountryId: 'h-joseon',
    })
    const onLinked = jest.fn()
    renderWithTheme(
      <UnmatchedPersonCandidates
        candidates={[{ ...CANDIDATE, possibleMatches: [] }]}
        eventTitle="강화도 조약"
        fallbackCountryFor={() => null}
        countryNameOf={() => null}
        modernCountries={[]}
        historicalCountries={[]}
        onLinked={onLinked}
        onDismiss={jest.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /신헌/ }))
    fireEvent.click(await screen.findByRole('button', { name: '직접 등록' }))
    fireEvent.click(screen.getByRole('button', { name: '가짜 저장' }))
    await waitFor(() => expect(mockGetPersonDetailById).toHaveBeenCalledWith('p-new'))
    // 저장 직후 — 모달은 그대로, 아직 잇지 않음
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onLinked).not.toHaveBeenCalled()
    expect(screen.getByTestId('person-register-modal')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '가짜 닫기' }))
    expect(onLinked).toHaveBeenCalledTimes(1)
    expect(onLinked.mock.calls[0][0]).toMatchObject({ id: 'p-new', historicalCountryId: 'h-joseon' })
    expect(screen.queryByTestId('person-register-modal')).not.toBeInTheDocument()
  })

  it('끼워 넣으면 머리줄 없이 칩만, 칩에 근거 여부가 붙는다', () => {
    renderWithTheme(<ModalLikeRoot onModalEsc={jest.fn()} />)
    expect(screen.queryByText('미등록 연관 후보')).not.toBeInTheDocument()
    expect(screen.getByText('확인 필요')).toBeInTheDocument()
  })

  it('AI가 못 찾은 후보도 등록된 인물을 직접 찾아 연결할 수 있다 — 같은 인물을 또 만들지 않게', async () => {
    mockAssistPersonForm.mockRejectedValue(new Error('시간 초과'))
    mockGetPersonDetailById.mockResolvedValue({
      id: 'p-yuan',
      name: '스카이',
      surname: '위안',
      countryId: null,
      historicalCountryId: 'h-qing',
    })
    const onLinked = jest.fn()
    renderWithTheme(
      <UnmatchedPersonCandidates
        candidates={[{ ...CANDIDATE, name: '원세개', originalName: 'Yuan Shikai (袁世凱)', possibleMatches: [] }]}
        eventTitle="갑신정변"
        fallbackCountryFor={() => null}
        countryNameOf={() => null}
        modernCountries={[]}
        historicalCountries={[]}
        onLinked={onLinked}
        onDismiss={jest.fn()}
      />,
    )
    // 펼치기 전엔 없다
    expect(screen.queryByRole('button', { name: /등록된 인물에서 찾아 연결/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /원세개/ }))
    fireEvent.click(await screen.findByRole('button', { name: /등록된 인물에서 찾아 연결/ }))

    // 원어 이름의 한자로 검색을 시작한다 — 한글 표기가 달라도 찾힌다
    expect(screen.getByTestId('picker-query')).toHaveTextContent('袁世凱')
    fireEvent.click(screen.getByRole('button', { name: '위안스카이 고르기' }))

    await waitFor(() => expect(onLinked).toHaveBeenCalledTimes(1))
    expect(onLinked.mock.calls[0][0]).toMatchObject({ id: 'p-yuan', historicalCountryId: 'h-qing' })
    expect(onLinked.mock.calls[0][1]).toMatchObject({ name: '원세개' })
    expect(screen.queryByTestId('person-picker')).not.toBeInTheDocument()
  })

  it('첫 검색어 — 한자·가나 원어 이름, 없으면 이름 첫 낱말', () => {
    const base = { ...CANDIDATE, possibleMatches: [] }
    expect(existingSearchQuery({ ...base, name: '원세개', originalName: 'Yuan Shikai (袁世凱)' })).toBe('袁世凱')
    expect(existingSearchQuery({ ...base, name: '이또 히로부미', originalName: null })).toBe('이또')
    expect(existingSearchQuery({ ...base, name: '민영한', originalName: 'Min Yeong-han' })).toBe('민영한')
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
