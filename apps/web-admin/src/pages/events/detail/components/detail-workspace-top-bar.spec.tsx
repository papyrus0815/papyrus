import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../use-event-detail'
import { DetailWorkspaceTopBar } from './detail-hero'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('./series-flow-strip', () => ({ SeriesFlowStrip: () => null }))
jest.mock('./parent-flow-strip', () => ({ ParentFlowStrip: () => null }))
jest.mock('./hero-thumbnail', () => ({ HeroThumbnail: () => null }))
jest.mock('./inline', () => ({
  InlineSelect: ({
    label,
    value,
    placeholder,
  }: {
    label: string
    value: string
    placeholder?: string
  }) => (
    <button type="button" aria-label={`${label} 편집`}>
      {value || placeholder}
    </button>
  ),
  InlineText: ({ value }: { value: string }) => <span>{value}</span>,
  InlineDateRange: () => null,
}))
jest.mock('../use-event-detail', () => ({
  usePrefetchEventDetail: () => jest.fn(),
}))

const sampleEvent = {
  id: 'ev-ww1',
  title: '제1차 세계 대전',
  domain: 'WAR_MILITARY',
  type: 'WAR',
  kind: 'COLLECTION',
  startDate: '1914-07-28T00:00:00.000Z',
  endDate: '1918-11-11T00:00:00.000Z',
  startDatePrecision: 'day',
  endDatePrecision: 'day',
  parentEvent: null,
  extraParents: [],
} as unknown as EventDetail

describe('DetailWorkspaceTopBar', () => {
  it('인스펙터 토글 버튼 상태(aria-pressed)를 반영하고 클릭 시 onToggle을 호출한다', () => {
    const onToggle = jest.fn()

    renderWithTheme(
      <MemoryRouter>
        <DetailWorkspaceTopBar
          event={sampleEvent}
          onPatch={jest.fn()}
          inspectorToggle={{ open: true, onToggle }}
        />
      </MemoryRouter>,
    )

    const toggleBtn = screen.getByRole('button', { name: '우측 개요·목차 패널 접기' })
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toggleBtn)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('스크롤 중 compactTitle이 주어지면 사건 제목과 섹션 크럼을 노출하고 클릭 시 맨 위로 복귀시킨다', () => {
    const onScrollTop = jest.fn()

    renderWithTheme(
      <MemoryRouter>
        <DetailWorkspaceTopBar
          event={sampleEvent}
          onPatch={jest.fn()}
          compactTitle={{
            title: '제1차 세계 대전',
            sectionLabel: '전개 · 국면',
            onScrollTop,
          }}
        />
      </MemoryRouter>,
    )

    const titleBtn = screen.getByRole('button', { name: /제1차 세계 대전/ })
    expect(titleBtn).toHaveTextContent('전개 · 국면')
    fireEvent.click(titleBtn)
    expect(onScrollTop).toHaveBeenCalledTimes(1)
  })

  it('readOnly(휴지통) 상태에서는 분류 인라인 편집 대신 정적 텍스트만 노출하고 목록 링크는 유지한다', () => {
    renderWithTheme(
      <MemoryRouter>
        <DetailWorkspaceTopBar
          event={sampleEvent}
          onPatch={jest.fn()}
          readOnly
        />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: '사건 목록' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /분야 편집/ })).not.toBeInTheDocument()
  })
})
