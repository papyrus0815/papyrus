import React from 'react'

import '@testing-library/jest-dom'
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { type LifespanPoint, LifespanBar, formatLifespanPoint, lifespanAgeText } from './lifespan-bar'

const point = (overrides: Partial<LifespanPoint> = {}): LifespanPoint => ({
  era: 'AD',
  year: '',
  month: '',
  day: '',
  isUnknown: false,
  isApproximate: false,
  ...overrides,
})

describe('LifespanBar', () => {
  it('날짜는 아는 데까지만 적는다', () => {
    expect(formatLifespanPoint(point({ year: '1530', month: '8', day: '10' }), '-')).toBe('1530년 8월 10일')
    expect(formatLifespanPoint(point({ year: '1460', isApproximate: true }), '-')).toBe('약 1460년')
    expect(formatLifespanPoint(point({ year: '44', era: 'BC', month: '3' }), '-')).toBe('기원전 44년 3월')
    expect(formatLifespanPoint(point({ year: '44', isUnknown: true }), '-')).toBe('미상')
  })

  it('생애 길이 — 기원전을 넘고, 추정이면 약을 붙이고, 모르면 비운다', () => {
    const birth = point({ year: '63', era: 'BC', month: '9', day: '23' })
    expect(lifespanAgeText(birth, point({ year: '14', month: '8', day: '19' }), false)).toBe('향년 75세')
    expect(lifespanAgeText(point({ year: '1460', isApproximate: true }), point({ year: '1530' }), false)).toBe('향년 약 70세')
    expect(lifespanAgeText(birth, point(), false)).toBeNull()
    expect(lifespanAgeText(point({ year: '1600' }), point({ year: '1500' }), false)).toBeNull()
  })

  it('비어 있으면 묻고, 살아 있으면 생존 중으로 잇는다', () => {
    const { unmount } = renderWithTheme(<LifespanBar birth={point()} death={point()} isAlive={false} />)
    expect(screen.getByText('언제 태어났나요')).toBeInTheDocument()
    unmount()
    renderWithTheme(<LifespanBar birth={point({ year: '1990' })} death={point()} isAlive />)
    expect(screen.getByText('생존 중')).toBeInTheDocument()
  })
})
