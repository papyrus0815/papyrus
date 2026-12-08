import '@testing-library/jest-dom'

import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
}))

import type { FlattenedHierarchyItem } from '@/features/event-hierarchy/model'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { HistoricalEvent } from '../../create/events.types'

import { EventBoardList } from './event-board-list'

const makeArticleEvent = (
  id: string,
  title: string,
  startDate: string,
  overrides: Partial<HistoricalEvent> = {},
): HistoricalEvent =>
  ({
    id,
    title,
    subtitle: '유럽 전역으로 확전된 총력전',
    domain: 'MILITARY',
    type: 'WAR',
    startDate,
    startDatePrecision: 'day',
    endDate: '1918-11-11',
    endDatePrecision: 'day',
    location: '유럽',
    createdAt: '2026-11-15T10:00:00.000Z',
    description: '사라예보 사건을 도화선으로 동맹국과 협상국이 충돌한 세계 대전이다.',
    background: '',
    aftermath: '',
    keywords: ['총력전', '참호전'],
    relatedCount: 4,
    eventSections: [
      { id: 's1', title: '발발', content: '본문', order: 1, sectionType: 'TEXT' },
    ],
    relatedCountries: [{ id: 'fr', name: '프랑스', flagEmoji: '🇫🇷' }],
    relatedHistoricalCountries: [{ id: 'de-emp', name: '독일 제국' }],
    keyFigures: [
      {
        id: 'pe-1',
        personId: 'p-1',
        name: '페르디난드 포슈',
        role: '연합군 총사령관',
        nation: '프랑스',
        contribution: '',
      },
    ],
    visuals: {
      heroImageUrl: '/uploads/ww1.jpg',
      thumbnailUrl: '/uploads/ww1.jpg',
      gallery: [],
    },
    eventImages: [
      { id: 'img-1', imageUrl: '/uploads/ww1.jpg', order: 0, isPrimary: true },
      { id: 'img-2', imageUrl: '/uploads/ww1-2.jpg', order: 1, isPrimary: false },
    ],
    parentEventId: null,
    hierarchy: {
      id,
      title,
      summary: '사라예보 사건을 도화선으로 동맹국과 협상국이 충돌한 세계 대전이다.',
      importance: 'notable',
      period: {
        start: startDate,
        end: '1918-11-11',
        startPrecision: 'day',
        endPrecision: 'day',
      },
      children: [
        {
          id: 'child-1',
          title: '사라예보 사건',
          summary: '',
          importance: 'notable',
          period: { start: '1914-06-28' },
          children: [],
        },
      ],
    },
    ...overrides,
  }) as unknown as HistoricalEvent

describe('EventBoardList — 헤더 없는 아티클 피드형 게시판', () => {
  it('테이블 열 머리글 없이 요약문·부제·하위 사건 미리보기·참여 국가/인물을 렌더한다', () => {
    const rootEvent = makeArticleEvent('ev-1', '제1차 세계대전', '1914-07-28')
    const rows: FlattenedHierarchyItem[] = [
      {
        node: rootEvent.hierarchy,
        depth: 0,
        parentEvent: rootEvent,
        parentNodeId: null,
        isMatch: true,
        hiddenChildCount: 0,
        canExpand: true,
        visibleChildCount: 1,
        isCollapsedAway: false,
      },
    ]

    const onSelectEvent = jest.fn()
    const onToggleExpansion = jest.fn()
    const onOpenPerson = jest.fn()
    const onOpenCountryModal = jest.fn()

    renderWithTheme(
      <MemoryRouter>
        <EventBoardList
          isLoading={false}
          flattenedHierarchy={rows}
          events={[rootEvent]}
          expandedEventIds={new Set()}
          selectedEventId={null}
          hasActiveFilters={false}
          displayedCount={1}
          displayedRootCount={1}
          onToggleExpansion={onToggleExpansion}
          onSelectEvent={onSelectEvent}
          onOpenPerson={onOpenPerson}
          onOpenCountryModal={onOpenCountryModal}
          onResetFilters={jest.fn()}
          rovingTargetId="ev-1"
        />
      </MemoryRouter>,
    )

    // 테이블 열 머리글('번호', '등록일') 및 세기 구분선이 없어야 함
    expect(screen.queryByRole('row')).toBeNull()
    expect(screen.queryByText(/20세기/)).toBeNull()

    // 아티클 핵심 콘텐츠(제목, 부제, 본문 요약문, 완결 기간, 장소, 본문 절수, 연관 건수)
    expect(screen.getByText('제1차 세계대전')).toBeInTheDocument()
    expect(screen.getByText('유럽 전역으로 확전된 총력전')).toBeInTheDocument()
    expect(
      screen.getByText(/사라예보 사건을 도화선으로 동맹국과 협상국이 충돌한 세계 대전이다/),
    ).toBeInTheDocument()
    expect(screen.getByText('1914.07.28')).toBeInTheDocument()
    expect(screen.getByText('본문 1절')).toBeInTheDocument()
    expect(screen.getByText('연관 4')).toBeInTheDocument()

    // 접혀 있을 때 대표 하위 사건 미리보기 링크 클릭 → 해당 하위 사건 선택
    fireEvent.click(screen.getByRole('button', { name: '사라예보 사건' }))
    expect(onSelectEvent).toHaveBeenCalledWith('child-1')

    // 인물 인라인 링크 클릭 → 인물 인라인 모달 호출 (포스트 클릭 전파 차단)
    onSelectEvent.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '페르디난드 포슈' }))
    expect(onOpenPerson).toHaveBeenCalledWith('p-1')
    expect(onSelectEvent).not.toHaveBeenCalled()

    // 국가 인라인 링크 클릭 → 국가 인라인 모달 호출 (포스트 클릭 전파 차단)
    fireEvent.click(screen.getByRole('button', { name: /독일 제국/ }))
    expect(onOpenCountryModal).toHaveBeenCalledWith({
      id: 'de-emp',
      name: '독일 제국',
      kind: 'historical',
    })
    expect(onSelectEvent).not.toHaveBeenCalled()
  })

  it('요약이 비어 있을 때 반복 미작성 문구를 도배하지 않고 목차가 있으면 목차를, 없으면 생략한다 + 인라인 정렬이 동작한다', () => {
    const noSummaryEvent = makeArticleEvent('ev-empty', '단독 조약', '1920-01-10', {
      description: '',
      eventSections: [
        { id: 'sec-1', title: '체결 배경', content: '', order: 1, sectionType: 'TEXT' },
        { id: 'sec-2', title: '주요 조항', content: '', order: 2, sectionType: 'TEXT' },
      ],
      hierarchy: {
        id: 'ev-empty',
        title: '단독 조약',
        summary: '',
        importance: 'notable',
        period: { start: '1920-01-10', startPrecision: 'day' },
        children: [],
      },
    })
    const onSortChange = jest.fn()

    renderWithTheme(
      <MemoryRouter>
        <EventBoardList
          isLoading={false}
          flattenedHierarchy={[
            {
              node: noSummaryEvent.hierarchy,
              depth: 0,
              parentEvent: noSummaryEvent,
              parentNodeId: null,
              isMatch: true,
              hiddenChildCount: 0,
              canExpand: false,
              visibleChildCount: 0,
              isCollapsedAway: false,
            },
          ]}
          events={[noSummaryEvent]}
          expandedEventIds={new Set()}
          selectedEventId={null}
          hasActiveFilters={false}
          sortBy="recent"
          sortDirection="desc"
          onSortChange={onSortChange}
          onToggleExpansion={jest.fn()}
          onSelectEvent={jest.fn()}
          onResetFilters={jest.fn()}
        />
      </MemoryRouter>,
    )

    expect(
      screen.queryByText(/요약 서술이 아직 작성되지 않았습니다/),
    ).toBeNull()
    expect(
      screen.getByText('목차: 체결 배경 · 주요 조항'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '등록순' }))
    expect(onSortChange).toHaveBeenCalledWith('created')
  })

  it('상단 캡션의 하위 일괄 펼치기/접기 및 카드의 분야·키워드 원클릭 필터가 포스트 선택 전파 없이 동작한다', () => {
    const rootEvent = makeArticleEvent('ev-1', '제1차 세계대전', '1914-07-28')
    const rows: FlattenedHierarchyItem[] = [
      {
        node: rootEvent.hierarchy,
        depth: 0,
        parentEvent: rootEvent,
        parentNodeId: null,
        isMatch: true,
        hiddenChildCount: 0,
        canExpand: true,
        visibleChildCount: 1,
        isCollapsedAway: false,
      },
    ]

    const onSelectEvent = jest.fn()
    const onExpandAllChildren = jest.fn()
    const onCollapseAllChildren = jest.fn()
    const onFilterCategory = jest.fn()
    const onFilterKeyword = jest.fn()

    renderWithTheme(
      <MemoryRouter>
        <EventBoardList
          isLoading={false}
          flattenedHierarchy={rows}
          events={[rootEvent]}
          expandedEventIds={new Set()}
          selectedEventId={null}
          hasActiveFilters={false}
          childrenCollapsed={true}
          hasCollapsibleChildren={true}
          onExpandAllChildren={onExpandAllChildren}
          onCollapseAllChildren={onCollapseAllChildren}
          onFilterCategory={onFilterCategory}
          onFilterKeyword={onFilterKeyword}
          onToggleExpansion={jest.fn()}
          onSelectEvent={onSelectEvent}
          onResetFilters={jest.fn()}
        />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: '하위 펼치기' }))
    expect(onExpandAllChildren).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /군사 · 전쟁/ }))
    expect(onFilterCategory).toHaveBeenCalledWith('MILITARY', 'WAR')
    expect(onSelectEvent).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '#총력전' }))
    expect(onFilterKeyword).toHaveBeenCalledWith('총력전')
    expect(onSelectEvent).not.toHaveBeenCalled()
  })
})
