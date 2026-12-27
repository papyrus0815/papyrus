import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'
import { FiBarChart2 } from 'react-icons/fi'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EventTabEmptyState } from './event-tab-empty-state'

describe('EventTabEmptyState — 처음엔 주 단추만, 나머지는 다른 기록으로 접는다', () => {
  it('바로가기·안내는 "다른 기록"을 눌러야 보인다', () => {
    const onQuiet = jest.fn()
    renderWithTheme(
      <EventTabEmptyState
        domain="ECONOMY"
        Icon={FiBarChart2}
        title="아직 지표 기록이 없어요"
        description="금리·주가 같은 지표를 남겨요."
        primaryAction={{ label: '지표 기록', onClick: jest.fn() }}
        quietLinks={[{ label: '비교표 열기', onClick: onQuiet }]}
        features={[{ Icon: FiBarChart2, title: '출처가 붙은 수치', description: '비교 그래프' }]}
      />,
    )
    expect(screen.getByRole('button', { name: /지표 기록/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /비교표 열기/ })).not.toBeInTheDocument()
    expect(screen.queryByText('출처가 붙은 수치')).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: /다른 기록/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: /비교표 열기/ }))
    expect(onQuiet).toHaveBeenCalledTimes(1)
    expect(screen.getByText('출처가 붙은 수치')).toBeInTheDocument()
  })

  it('접을 것이 없으면 "다른 기록"을 세우지 않는다', () => {
    renderWithTheme(
      <EventTabEmptyState Icon={FiBarChart2} title="비어 있어요" description="설명" primaryAction={{ label: '추가', onClick: jest.fn() }} />,
    )
    expect(screen.queryByRole('button', { name: /다른 기록/ })).not.toBeInTheDocument()
  })
})
