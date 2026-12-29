import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../use-event-detail'
import { DetailStatehood } from './detail-statehood'

jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: { getConnection: () => ({}) },
}))
jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({}),
}))
jest.mock('@/shared/api/historical-countries', () => ({
  getHistoricalCountryFoundingSummary: jest.fn(() => new Promise(() => {})),
}))
jest.mock('@/widgets/country/country-detail/ui/historical-founding-cards', () => ({
  foundingSummaryKey: (id: string) => ['founding-summary', id],
}))

function makeEvent(): EventDetail {
  return {
    id: 'event-1',
    title: '중화인민공화국 수립',
    startDate: '1949-10-01',
    relatedHistoricalCountries: [],
    relatedCountries: [
      { id: 'cn', name: '중국', role: 'FOUNDED' },
      { id: 'tw', name: '중화민국', role: 'PARTICIPANT' },
      { id: 'us', name: '미국', role: 'PARTICIPANT' },
    ],
  } as unknown as EventDetail
}

function renderStatehood(onPatch?: jest.Mock) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <DetailStatehood
        event={makeEvent()}
        expectStatehood
        onCountryClick={jest.fn()}
        onPersonClick={jest.fn()}
        onPatch={onPatch}
      />
    </QueryClientProvider>,
  )
}

describe('DetailStatehood', () => {
  it('판 아래 참여국 빠른 배정 줄 없이, 칸의 [+ 나라]에서 참여국을 골라 소멸로 지정한다', () => {
    const onPatch = jest.fn()
    renderStatehood(onPatch)

    expect(screen.queryByText('참여국 빠른 배정')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '성립에 참여국 넣기' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '소멸에 참여국 넣기' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '중화민국' }))

    expect(onPatch).toHaveBeenCalledWith({
      relatedCountriesPatch: [{ countryId: 'tw', role: 'DISSOLVED' }],
    })
  })

  it('이름 말고 더할 정보가 없는 나라는 아래 줄로 다시 보이지 않는다', () => {
    renderStatehood(jest.fn())
    /* '중국'은 판의 알약에서 한 번만 */
    expect(screen.getAllByText('중국')).toHaveLength(1)
  })

  it('읽기 모드에서는 [+ 나라] 없이 빈 칸 문구만 보인다', () => {
    renderStatehood(undefined)
    expect(screen.queryByRole('button', { name: /참여국 넣기/ })).not.toBeInTheDocument()
    expect(screen.getByText('소멸 국가 없음')).toBeInTheDocument()
  })
})
