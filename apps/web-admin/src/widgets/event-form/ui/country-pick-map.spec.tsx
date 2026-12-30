import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { CountryPin } from '../lib/country-pick-model'
import { buildLand, project } from '../lib/world-land'
import { CountryPickMap } from './country-pick-map'

const land = buildLand('250', [[[[0, 44], [6, 44], [6, 50], [0, 50]]]])!
const pin: CountryPin = {
  key: 'h:e1',
  historicalCountryId: 'e1',
  name: '프랑스 제1제국',
  flagEmoji: null,
  landCodes: ['250'],
  point: project(48.9, 2.3),
  rank: 1,
  stack: 0,
}
const show = (selected: string[], onToggle = jest.fn()) => {
  const view = renderWithTheme(
    <CountryPickMap
      pins={[pin]}
      lands={[land]}
      selectedKeys={new Set(selected)}
      colorOf={() => '#1d4ed8'}
      onToggle={onToggle}
      caption="땅은 오늘날 국경으로 어림한 것입니다"
    />,
  )
  return { ...view, onToggle }
}

describe('CountryPickMap', () => {
  it('핀이나 땅을 누르면 그 나라를 고른다', () => {
    const { container, onToggle } = show([])
    fireEvent.click(screen.getByRole('button', { name: '프랑스 제1제국 참여국으로 고르기' }))
    fireEvent.click(container.querySelector('svg path')!)
    expect(onToggle.mock.calls).toEqual([[pin], [pin]])
  })
  it('고른 나라는 땅이 진영색으로 켜지고, 다시 누르면 뺀다', () => {
    const { container, onToggle } = show(['h:e1'])
    expect(container.querySelector('svg path')).toHaveStyle({ fill: '#1d4ed8' })
    fireEvent.click(screen.getByRole('button', { name: '프랑스 제1제국 참여국에서 빼기' }))
    expect(onToggle).toHaveBeenCalledWith(pin)
  })
})
