import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { DevWorklogPage } from './dev-worklog.page'

jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({ host: 'http://localhost:8000', headers: {} }),
}))

function renderBoard() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })
  return renderWithTheme(
    <QueryClientProvider client={client}>
      <DevWorklogPage />
    </QueryClientProvider>,
  )
}

describe('DevWorklogPage — 개발자 작업 게시판', () => {
  it('기록된 작업 목록을 표시하고 도메인 필터·검색·칸반 전환·새 작업 모달을 지원한다', () => {
    renderBoard()

    expect(
      screen.getByRole('heading', { name: '개발자 작업 게시판' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/영토 이전 다각형·경계선 지도/),
    ).toBeInTheDocument()

    // 검색 필터
    const searchInput = screen.getByRole('searchbox', {
      name: '작업 내역 검색',
    })
    fireEvent.change(searchInput, { target: { value: '인물 페이지' } })
    expect(
      screen.getByText(/인물 페이지 우측 오버레이 드로어 전환/),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/독립 Axios 클라이언트 401/),
    ).not.toBeInTheDocument()

    // 검색 초기화 후 칸반 전환
    fireEvent.change(searchInput, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '칸반' }))
    expect(
      screen.getByRole('region', { name: '완료' }),
    ).toBeInTheDocument()

    // 새 작업 등록 모달 열기
    fireEvent.click(screen.getByRole('button', { name: '새 작업 기록' }))
    expect(screen.getByText('새 작업 내역 등록')).toBeInTheDocument()
  })
})
