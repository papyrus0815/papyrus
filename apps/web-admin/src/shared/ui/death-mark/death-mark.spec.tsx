import '@testing-library/jest-dom'
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { DeathMark, describeDeathsTip } from './death-mark'

const deaths = [
  { personId: 'p1', name: '호세인 살라미', label: '사망', dateLabel: '2025.6.13' },
  { personId: 'p2', name: '하산 나스랄라', label: '피살', dateLabel: '2024.9' },
  { personId: 'p3', name: '무명 장군', label: '전사', dateLabel: null },
]

describe('DeathMark — 사건 중 숨진 인물 표지', () => {
  it('인원만 보이고 이름·사인·날짜는 툴팁과 읽기 이름에 싣는다', () => {
    renderWithTheme(<DeathMark deaths={deaths} />)
    const mark = screen.getByRole('img', { name: /사건 중 숨진 인물 3명/ })
    expect(mark).toHaveTextContent('3')
    expect(mark.getAttribute('aria-label')).toContain('호세인 살라미 사망')
    expect(mark.getAttribute('data-tip')).toBe(
      ['사건 중 숨진 인물 3명', '호세인 살라미 · 사망 6.13', '하산 나스랄라 · 피살 9월', '무명 장군 · 전사'].join('\n'),
    )
  })

  it('없으면 아무것도 그리지 않는다', () => {
    const { container } = renderWithTheme(<DeathMark deaths={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('여섯 명을 넘으면 외 N명으로 줄인다', () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      personId: `p${index}`,
      name: `인물${index}`,
      label: '전사',
      dateLabel: '1916.7.1',
    }))
    const tip = describeDeathsTip(many).split('\n')
    expect(tip).toHaveLength(8)
    expect(tip[tip.length - 1]).toBe('외 2명')
  })
})
