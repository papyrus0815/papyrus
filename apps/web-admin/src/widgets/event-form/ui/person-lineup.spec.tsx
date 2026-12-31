import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import type { PickerPerson } from '@/shared/ui/person-picker/person-picker.lib'

import { PersonLineup } from './person-lineup'

jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (path: string) => path,
}))

const napoleon = {
  id: 'n',
  name: '나폴레옹',
  birthEra: 'AD',
  birthYear: 1769,
  birthMonth: 8,
  birthDay: 15,
  country: { name: '프랑스 제1제국' },
} as unknown as PickerPerson

const show = (chosen: string[]) => {
  const onToggle = jest.fn()
  const onCreate = jest.fn()
  renderWithTheme(
    <PersonLineup
      label="참여 인물"
      people={[napoleon]}
      moment={{ year: 1815, month: 6, day: 18 }}
      chosenIds={new Set(chosen)}
      colorOf={() => '#1d4ed8'}
      onToggle={onToggle}
      onCreate={onCreate}
    />,
  )
  return { onToggle, onCreate }
}

describe('PersonLineup', () => {
  it('초상에 나라와 당시 나이를 적고, 누르면 고른다', () => {
    const { onToggle } = show([])
    expect(screen.getByText('프랑스 제1제국')).toBeInTheDocument()
    expect(screen.getByText('당시 45세')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '추천 인물 나폴레옹 추가' }))
    expect(onToggle).toHaveBeenCalledWith(napoleon)
  })
  it('고른 사람은 제자리에 남아 켜지고, 빈 초상은 새 인물 등록을 연다', () => {
    const { onCreate } = show(['n'])
    expect(screen.getByRole('button', { name: '추천 인물 나폴레옹 빼기' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '참여 인물 새 인물 등록' }))
    expect(onCreate).toHaveBeenCalledTimes(1)
  })
})
