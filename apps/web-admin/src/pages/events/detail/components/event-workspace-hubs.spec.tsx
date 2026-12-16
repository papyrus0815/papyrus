import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EventAddRecordHub, EventAiHub } from './event-workspace-hubs'

describe('EventAddRecordHub', () => {
  it('기록 추가 메뉴를 열고 비어 있는 항목과 설명을 노출하며 선택 시 콜백을 호출한 뒤 닫는다', () => {
    const onAddSubtitle = jest.fn()
    const onOpenTerritory = jest.fn()
    const onOpenContextLinks = jest.fn()

    renderWithTheme(
      <EventAddRecordHub
        isCollection={false}
        isMilitaryContext
        onAddSubtitle={onAddSubtitle}
        onWriteBackground={jest.fn()}
        onOpenActors={jest.fn()}
        onOpenMetrics={jest.fn()}
        onOpenForces={jest.fn()}
        onOpenTerritory={onOpenTerritory}
        onOpenStatehood={jest.fn()}
        onOpenContextLinks={onOpenContextLinks}
        onOpenLinks={jest.fn()}
      />,
    )

    const trigger = screen.getByRole('button', { name: '사건 기록 항목 추가' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menu', { name: '기록 추가 카탈로그' })).toBeInTheDocument()
    expect(screen.getByText(/부제 · 이칭 · 작전명/)).toBeInTheDocument()
    expect(screen.getByText(/참전 부대 편성 · 병기 · 교리/)).toBeInTheDocument()
    expect(screen.getByText(/작용 요인 \(지형 · 기후 · 법령 · 시설\)/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: /영토 이전 기록/ }))
    expect(onOpenTerritory).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu', { name: '기록 추가 카탈로그' })).not.toBeInTheDocument()
  })
})

describe('EventAiHub', () => {
  it('AI 도우미 메뉴에서 누락 정보 채우기·진영 편성·본문 초안 작업을 구분해 실행한다', () => {
    const onToggleGapFill = jest.fn()
    const onOpenSidesAi = jest.fn()
    const onOpenSectionAi = jest.fn()

    renderWithTheme(
      <EventAiHub
        isCollection={false}
        gapFillActive={false}
        bulkNarrativeActive={false}
        canOrganizeSides
        onToggleGapFill={onToggleGapFill}
        onOpenBulkNarrative={jest.fn()}
        onOpenSectionAi={onOpenSectionAi}
        onOpenSidesAi={onOpenSidesAi}
        onOpenRelatedSection={jest.fn()}
      />,
    )

    const trigger = screen.getByRole('button', { name: 'AI 사건 작성 도우미' })
    fireEvent.click(trigger)

    expect(screen.getByRole('menu', { name: 'AI 도우미 작업 선택' })).toBeInTheDocument()
    expect(screen.getByText('누락 정보 자동 채우기')).toBeInTheDocument()
    expect(screen.getByText('대립 진영 자동 편성')).toBeInTheDocument()
    expect(screen.getByText('배경 · 전개 · 여파 한 번에 쓰기')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: /대립 진영 자동 편성/ }))
    expect(onOpenSidesAi).toHaveBeenCalledTimes(1)

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: '배경 초안' }))
    expect(onOpenSectionAi).toHaveBeenCalledWith('background')
  })
})
