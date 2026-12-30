import React, { useState } from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import type { PersonResponseDto } from '@/shared/api/persons'
import { confirm } from '@/shared/ui/confirm-dialog'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { FamilySection, type FamilySectionProps, type SpouseFormRow, normalizeSpouseRow } from './family-section'

jest.mock('@/shared/api/upload', () => ({ getUploadImageUrl: (path: string) => path }))
jest.mock('@/shared/ui/confirm-dialog', () => ({ confirm: jest.fn() }))
jest.mock('@/shared/ui/person-select-modal/person-select-modal', () => ({
  PersonSelectModal: ({ title }: { title: string }) => <div data-testid="person-modal">{title}</div>,
}))
jest.mock('@/shared/ui/date-picker/date-picker-modal', () => ({ DatePickerModal: () => null }))

const person = (id: string, name: string, gender: string, extra: object = {}) =>
  ({ id, name, gender, ...extra }) as unknown as PersonResponseDto

const PEOPLE = [
  person('dad', '알렉세이', 'MALE'),
  person('sis', '소피아', 'FEMALE', { fatherId: 'dad' }),
  person('wife', '예카테리나', 'FEMALE'),
  person('kid', '안나', 'FEMALE', { fatherId: 'me' }),
]

const noop = () => {}
let spouses: SpouseFormRow[] = []

function Harness({ initialSpouses = [], ...props }: Partial<FamilySectionProps> & { initialSpouses?: SpouseFormRow[] }) {
  const [fatherId, setFatherId] = useState('')
  const [showFather, setShowFather] = useState(false)
  const [spouseRows, setSpouseRows] = useState(initialSpouses)
  spouses = spouseRows
  return (
    <FamilySection
      fid={(key) => key}
      self={{ name: '표트르', photoUrl: null, years: '1672–1725' }}
      fatherId={fatherId}
      motherId=""
      illegitimate={false}
      birthOrder=""
      spouseRows={spouseRows}
      setFatherId={setFatherId}
      setMotherId={noop}
      setAdoptiveFatherId={noop}
      setAdoptiveMotherId={noop}
      setShowAdoptiveFatherModal={noop}
      setShowAdoptiveMotherModal={noop}
      setIllegitimate={noop}
      setBirthOrder={noop}
      setSpouseRows={setSpouseRows}
      showFatherModal={showFather}
      showMotherModal={false}
      showSpouseModal={false}
      setShowFatherModal={setShowFather}
      setShowMotherModal={noop}
      setShowSpouseModal={noop}
      knownPersons={PEOPLE}
      persons={PEOPLE}
      setPersons={noop}
      recentCandidates={[]}
      countryId=""
      markDirty={noop}
      {...props}
    />
  )
}

const pick = (seat: string, option: RegExp) => {
  fireEvent.focus(screen.getByRole('combobox', { name: seat }))
  fireEvent.click(screen.getByRole('option', { name: option }))
}

describe('FamilySection 가계도', () => {
  it('아버지를 고르면 자리에 앉고, 같은 아버지의 형제자매가 이어진다', () => {
    renderWithTheme(<Harness />)
    expect(screen.queryByRole('list', { name: '형제자매' })).not.toBeInTheDocument()
    pick('아버지', /알렉세이/)
    expect(screen.getByRole('combobox', { name: '아버지' })).toHaveValue('알렉세이')
    expect(within(screen.getByRole('list', { name: '형제자매' })).getByText('소피아')).toBeInTheDocument()
  })

  it('배우자 — 빈 자리가 늘 있고, 고르면 다음 자리가 이어진다', () => {
    renderWithTheme(<Harness />)
    pick('배우자 1', /예카테리나/)
    expect(spouses.map((row) => row.spouseId)).toEqual(['wife'])
    expect(screen.getByRole('combobox', { name: '배우자 2' })).toBeInTheDocument()
    // 혼인 정보는 눌러야 열린다
    expect(screen.queryByLabelText('배우자 1 설명')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '혼인일·서열·메모 적기' }))
    expect(screen.getByLabelText('배우자 1 설명')).toBeInTheDocument()
  })

  it('혼인 정보가 있는 배우자를 비울 땐 먼저 묻는다', async () => {
    const initialSpouses = [normalizeSpouseRow({ spouseId: 'wife', note: '1대 왕비' })]
    renderWithTheme(<Harness initialSpouses={initialSpouses} />)
    ;(confirm as jest.Mock).mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: '선택 해제' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(spouses).toHaveLength(1)
    ;(confirm as jest.Mock).mockResolvedValueOnce(true)
    fireEvent.click(screen.getByRole('button', { name: '선택 해제' }))
    await waitFor(() => expect(spouses).toHaveLength(0))
  })

  it('양부모는 접혀 있다가 펼쳐지고, 값이 있으면 처음부터 보인다', () => {
    const { unmount } = renderWithTheme(<Harness />)
    expect(screen.queryByRole('combobox', { name: '양부' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '양부모' }))
    expect(screen.getByRole('combobox', { name: '양부' })).toBeInTheDocument()
    unmount()
    renderWithTheme(<Harness adoptiveFatherId="dad" />)
    expect(screen.getByRole('combobox', { name: '양부' })).toHaveValue('알렉세이')
  })

  it('수정할 땐 자녀가 아래 세대로 보이고, 없는 사람은 새 인물 창으로', () => {
    renderWithTheme(<Harness editPersonId="me" />)
    expect(within(screen.getByRole('list', { name: '자녀' })).getByText('안나')).toBeInTheDocument()
    fireEvent.focus(screen.getByRole('combobox', { name: '아버지' }))
    fireEvent.click(screen.getByRole('button', { name: '새 인물 등록' }))
    expect(screen.getByTestId('person-modal')).toHaveTextContent('아버지 선택')
  })
})
