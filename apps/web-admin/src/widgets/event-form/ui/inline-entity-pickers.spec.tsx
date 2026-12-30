import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import {
  InlineCountryQuickPicker,
  InlineMilitaryUnitQuickPicker,
} from './inline-entity-pickers'
import { InlinePersonQuickPicker } from './inline-person-picker'

jest.mock('@/shared/api/persons', () => ({
  getAllPersons: async () => [
    {
      id: 'p-yi',
      name: '이순신',
      originalName: '李舜臣',
      birthEra: 'AD',
      birthYear: 1545,
      deathEra: 'AD',
      deathYear: 1598,
      historicalCountry: { name: '조선' },
    },
    {
      id: 'p-konishi',
      name: '고니시 유키나가',
      originalName: '小西行長',
      birthEra: 'AD',
      birthYear: 1558,
      deathEra: 'AD',
      deathYear: 1600,
    },
  ],
}))

describe('inline-entity-pickers — 팝업 모달 없는 제자리 검색 드롭다운', () => {
  it('InlineCountryQuickPicker: 사건 연도에 존속한 역사 국가를 우선 노출하고 클릭·Esc를 처리한다', () => {
    const onSelect = jest.fn()
    const onClose = jest.fn()

    renderWithTheme(
      <InlineCountryQuickPicker
        initialQuery="조선"
        eventYear={1592}
        modernCountries={[{ id: 'mod-kr', name: '조선(현대별칭)' }]}
        historicalCountries={[
          {
            id: 'hist-joseon',
            name: '조선',
            startEra: 'AD',
            startYear: 1392,
            endEra: 'AD',
            endYear: 1897,
          },
        ]}
        onSelect={onSelect}
        onClose={onClose}
      />,
    )

    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveTextContent('조선')
    expect(options[0]).toHaveTextContent('역사 · 1392–1897')

    fireEvent.click(options[0])
    expect(onSelect).toHaveBeenCalledWith({
      id: 'hist-joseon',
      name: '조선',
      isHistorical: true,
    })

    fireEvent.keyDown(screen.getByLabelText('인라인 국가 검색'), {
      key: 'Escape',
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('InlinePersonQuickPicker: 원어·한글 이름으로 등록 인물을 제자리에서 검색·선택한다', async () => {
    const onSelect = jest.fn()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <InlinePersonQuickPicker
          initialQuery="小西"
          onSelect={onSelect}
          onClose={jest.fn()}
        />
      </QueryClientProvider>,
    )

    const option = await screen.findByRole('option')
    expect(option).toHaveTextContent('고니시 유키나가')
    fireEvent.click(option)
    expect(onSelect).toHaveBeenCalledWith('p-konishi', '고니시 유키나가')
  })

  it('InlineMilitaryUnitQuickPicker: 부대명·소속 설명으로 제자리 필터링 및 Enter 선택을 수행한다', () => {
    const onSelect = jest.fn()
    renderWithTheme(
      <InlineMilitaryUnitQuickPicker
        initialQuery="연합함대"
        options={[
          {
            value: 'u-1',
            label: '연합함대 (GF)',
            description: '일본 제국 · 함대 · 해군',
          },
          {
            value: 'u-2',
            label: '제8군',
            description: '미국 · 야전군 · 육군',
          },
        ]}
        onSelect={onSelect}
        onClose={jest.fn()}
      />,
    )

    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.keyDown(screen.getByLabelText('인라인 군부대 검색'), {
      key: 'Enter',
    })
    expect(onSelect).toHaveBeenCalledWith('u-1')
  })
})
