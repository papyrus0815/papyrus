import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { EventRelationItem } from '@/shared/api/event-relations'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EventImageLightbox } from './event-image-lightbox'
import { KeyboardShortcutsModal } from './keyboard-shortcuts-modal'
import { OverviewCausalRail } from './overview-causal-rail'

jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: { getConnection: () => ({}) },
}))
jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
}))
jest.mock('../use-event-detail', () => ({
  usePrefetchEventDetail: () => jest.fn(),
}))

describe('OverviewCausalRail — 개요 인과 연쇄 징검다리', () => {
  it('무방향(CONCURRENT·RELATED)만 있을 때는 렌더링하지 않는다', () => {
    const nonCausal = [
      {
        id: 'rel-1',
        relationType: 'CONCURRENT',
        direction: 'outgoing',
        description: null,
        event: {
          id: 'ev-other',
          title: '동시기 다른 사건',
          startDate: '1914-07-23T00:00:00.000Z',
          startDatePrecision: 'day',
        },
      },
    ] as unknown as EventRelationItem[]

    renderWithTheme(
      <MemoryRouter>
        <OverviewCausalRail relations={nonCausal} />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('navigation', { name: '인과 연쇄 흐름' })).toBeNull()
  })

  it('원인(incoming)과 파생 결과(outgoing)를 좌우 열로 나누고 전체 보기 콜백을 연결한다', () => {
    const onOpenAll = jest.fn()
    const relations = [
      {
        id: 'rel-cause',
        relationType: 'LED_TO',
        direction: 'incoming',
        description: '황태자 부부 피격으로 대세르비아 강경론이 폭발함',
        event: {
          id: 'sarajevo',
          title: '사라예보 암살 사건',
          startDate: '1914-06-28T00:00:00.000Z',
          startDatePrecision: 'day',
        },
      },
      {
        id: 'rel-effect',
        relationType: 'LED_TO',
        direction: 'outgoing',
        description: '최후통첩 일부 유보 회신을 구실로 전쟁 선포',
        event: {
          id: 'war-decl',
          title: '오스트리아-헝가리의 대세르비아 선전포고',
          startDate: '1914-07-28T00:00:00.000Z',
          startDatePrecision: 'day',
        },
      },
    ] as unknown as EventRelationItem[]

    renderWithTheme(
      <MemoryRouter>
        <OverviewCausalRail
          currentTitle="오스트리아-헝가리의 대세르비아 최후통첩"
          relations={relations}
          onOpenAllRelations={onOpenAll}
        />
      </MemoryRouter>,
    )

    expect(screen.getByRole('navigation', { name: '인과 연쇄 흐름' })).toBeInTheDocument()
    expect(screen.getByText('이 사건을 부른 계기')).toBeInTheDocument()
    expect(screen.getByText('현재 사건')).toBeInTheDocument()
    expect(screen.getByText('이 사건이 낳은 파생 전개')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /사라예보 암살 사건/ })).toHaveAttribute(
      'href',
      '/events/sarajevo/',
    )
    expect(
      screen.getByRole('link', { name: /오스트리아-헝가리의 대세르비아 선전포고/ }),
    ).toHaveAttribute('href', '/events/war-decl/')

    fireEvent.click(screen.getByRole('button', { name: /연관 사건 전체 보기/ }))
    expect(onOpenAll).toHaveBeenCalledTimes(1)
  })
})

describe('EventImageLightbox & KeyboardShortcutsModal 인터랙션', () => {
  it('라이트박스에서 화살표 키로 다음·이전 사료 이미지를 넘기고 Esc로 닫는다', () => {
    const onChangeIndex = jest.fn()
    const slides = [
      { imageUrl: '/uploads/events/ultimatum-1.jpg', caption: '최후통첩 전문 1면', source: '빈 문서고' },
      { imageUrl: '/uploads/events/ultimatum-2.jpg', caption: '세르비아 회신 문서', source: '베오그라드' },
    ]

    renderWithTheme(
      <EventImageLightbox
        slides={slides}
        index={0}
        onChangeIndex={onChangeIndex}
      />,
    )

    expect(screen.getByRole('dialog', { name: '사료 이미지 확대 보기' })).toBeInTheDocument()
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    expect(screen.getByText('최후통첩 전문 1면')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(onChangeIndex).toHaveBeenCalledWith(1)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onChangeIndex).toHaveBeenCalledWith(null)
  })

  it('키보드 단축키 모달이 탭 범위와 형제 사건 넘김 안내를 렌더링하고 닫힌다', () => {
    const onClose = jest.fn()

    renderWithTheme(
      <KeyboardShortcutsModal
        isOpen
        onClose={onClose}
        tabLabels={['개요', '참여', '수치 · 지표', '연관', '자료']}
        hasSiblings
      />,
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('1 ~ 5')).toBeInTheDocument()
    expect(screen.getByText('같은 상위 사건 안의 형제 사건을 시간순으로 이동')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
