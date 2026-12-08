import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
}))

import { ERAS } from '../../model/constants'
import type { AdaptedPerson } from '../../model/types'

import { PersonCardItem, PersonRowItem } from './person-card'

const samplePerson: AdaptedPerson = {
  id: 'napoleon',
  name: '나폴레옹 보나파르트',
  country: '프랑스',
  region: '유럽',
  field: '군사',
  era: ERAS.find((era) => era.key === 'early')!,
  born: 1769,
  died: 1821,
  activityYear: 1804,
  isMonarch: true,
  isHeadOfState: false,
  isAlive: false,
  age: 52,
  influence: 96,
  primaryTitle: '프랑스 황제',
  faction: '보나파르트 가문',
  biography: '',
  profileImageUrl: null,
  searchText: '나폴레옹 프랑스 유럽 군사 보나파르트',
}

describe('PersonCardItem & PersonRowItem — 원클릭 필터 드릴다운', () => {
  it('카드형에서 국가·분야 점 클릭 시 카드 열기 전파 없이 필터 콜백을 호출한다', () => {
    const onOpen = jest.fn()
    const onFilterCountry = jest.fn()
    const onFilterField = jest.fn()

    renderWithTheme(
      <PersonCardItem
        person={samplePerson}
        query=""
        pinned={false}
        onTogglePin={jest.fn()}
        onOpen={onOpen}
        onFilterCountry={onFilterCountry}
        onFilterField={onFilterField}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '프랑스' }))
    expect(onFilterCountry).toHaveBeenCalledWith('프랑스')
    expect(onOpen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '군사 분야로 필터링' }))
    expect(onFilterField).toHaveBeenCalledWith('군사')
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('리스트형(행)에서 분야·국가·가문 클릭 시 행 열기 전파 없이 각 필터 콜백을 호출한다', () => {
    const onOpen = jest.fn()
    const onFilterCountry = jest.fn()
    const onFilterField = jest.fn()
    const onFilterFaction = jest.fn()

    renderWithTheme(
      <PersonRowItem
        person={samplePerson}
        query=""
        pinned={false}
        onTogglePin={jest.fn()}
        onOpen={onOpen}
        onFilterCountry={onFilterCountry}
        onFilterField={onFilterField}
        onFilterFaction={onFilterFaction}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '군사' }))
    expect(onFilterField).toHaveBeenCalledWith('군사')
    expect(onOpen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '프랑스' }))
    expect(onFilterCountry).toHaveBeenCalledWith('프랑스')
    expect(onOpen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '보나파르트 가문' }))
    expect(onFilterFaction).toHaveBeenCalledWith('보나파르트 가문')
    expect(onOpen).not.toHaveBeenCalled()
  })
})
