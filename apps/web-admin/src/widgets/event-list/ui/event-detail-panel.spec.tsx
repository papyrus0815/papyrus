/**
 * EventDetailPanel — 상위 사건 링크(W3) 회귀 방지.
 *
 *  1. parentEventRef가 있으면 정보 그리드에 '상위 사건' 행이 뜨고,
 *     클릭 시 onSelectEvent(parent.id)로 드로어가 전환된다
 *  2. 최상위 사건(parentEventRef 없음)은 행 자체를 그리지 않는다
 */
import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import type { ReactElement } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { renderWithTheme } from '@/shared/test/render-with-theme'

/** 패널이 삭제 후 인물·국가 캐시를 무효화하느라 useQueryClient를 쓴다 — 앱처럼 공급자로 감싼다 */
const withQueryClient = (ui: ReactElement) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
)
import type {
  EventHierarchyNode,
  HistoricalEvent,
} from '@/pages/events/create/events.types'

// react-router는 jsdom에 없는 TextEncoder를 모듈 로드 시점에 건드린다 — 훅만 대체.
const navigateMock = jest.fn()
jest.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}))

// 실제 모듈은 api.service(import.meta.env)를 끌어와 ts-jest가 못 읽는다 — 전체 목킹.
jest.mock('@/shared/api/events', () => ({
  deleteEvent: jest.fn(),
}))

// RichTextReadView 유틸 → upload → client.ts(import.meta) 체인을 끊는다.
jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
}))

// 엔티티 클릭 배선(rich-text-prose-with-entity-clicks)이 dynasty/glossary API →
// client.ts(import.meta)를 끌어온다 — 이 spec은 배경/여파를 비워 렌더하지 않으므로 스텁.
jest.mock('@/shared/ui/rich-text-read-view', () => ({
  RichTextReadView: ({ html }: { html: string }) => (
    <div data-testid="rich-text-stub">{html}</div>
  ),
}))

import { EventDetailPanel } from './event-detail-panel'

const node: EventHierarchyNode = {
  id: 'c1',
  title: '서부 전선',
  summary: '',
  period: { start: '1914-08-04' },
  importance: 'notable',
  children: [],
}

const event = {
  id: 'c1',
  title: '서부 전선',
  category: '전쟁',
  categoryId: 'cat-war',
  description: '',
  startDate: '1914-08-04',
  background: '',
  aftermath: '',
  relatedCountries: [],
  relatedHistoricalCountries: [],
  eventSections: [],
  sectionTitles: [],
  hierarchy: node,
  visuals: { heroImageUrl: '', thumbnailUrl: '', gallery: [] },
} as unknown as HistoricalEvent

const baseProps = {
  isLoading: false,
  selectedEvent: event,
  selectedNode: node,
  dbCategories: [],
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('EventDetailPanel — 상위 사건 링크', () => {
  it('parentEventRef가 있으면 행이 뜨고 클릭 시 onSelectEvent(parent.id)로 전환된다', () => {
    const onSelectEvent = jest.fn()
    renderWithTheme(
      withQueryClient(
        <EventDetailPanel
          {...baseProps}
          parentEventRef={{ id: 'r1', title: '제1차 세계 대전' }}
          onSelectEvent={onSelectEvent}
        />,
      ),
    )

    expect(screen.getByText('상위 사건')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: '제1차 세계 대전' }),
    )
    expect(onSelectEvent).toHaveBeenCalledWith('r1')
  })

  it('최상위 사건(parentEventRef 없음)은 행을 그리지 않는다', () => {
    renderWithTheme(withQueryClient(<EventDetailPanel {...baseProps} />))
    expect(screen.queryByText('상위 사건')).not.toBeInTheDocument()
  })

  it('북마크 토글 및 관련 국가 모달 클릭 콜백이 동작한다', () => {
    const onToggleBookmark = jest.fn()
    const onOpenCountryModal = jest.fn()
    const eventWithCountries = {
      ...event,
      relatedCountries: [{ id: 'kr', name: '대한민국', flagEmoji: '🇰🇷' }],
      relatedHistoricalCountries: [{ id: 'joseon', name: '조선' }],
    } as unknown as HistoricalEvent

    renderWithTheme(
      withQueryClient(
        <EventDetailPanel
          {...baseProps}
          selectedEvent={eventWithCountries}
          isBookmarked={false}
          onToggleBookmark={onToggleBookmark}
          onOpenCountryModal={onOpenCountryModal}
        />,
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: '북마크 추가' }))
    expect(onToggleBookmark).toHaveBeenCalledWith('c1')

    fireEvent.click(screen.getByRole('button', { name: /대한민국/ }))
    expect(onOpenCountryModal).toHaveBeenCalledWith({
      kind: 'modern',
      id: 'kr',
    })

    fireEvent.click(screen.getByRole('button', { name: /조선/ }))
    expect(onOpenCountryModal).toHaveBeenCalledWith({
      kind: 'historical',
      id: 'joseon',
    })
  })

  it('출범 헌정 체제 및 연결 선거 칩을 렌더링하고 클릭 시 해당 국가 탭으로 이동한다', () => {
    navigateMock.mockClear()
    const eventWithReverseLinks = {
      ...event,
      politicalSystemsFounded: [
        {
          id: 'ps-6rep',
          name: '제6공화국',
          governmentForm: 'PRESIDENTIAL',
          countryId: 'kr',
          historicalCountryId: null,
        },
      ],
      elections: [
        {
          id: 'el-13pres',
          name: '제13대 대통령 선거',
          countryId: 'kr',
          historicalCountryId: null,
        },
      ],
    } as unknown as HistoricalEvent

    renderWithTheme(
      withQueryClient(
        <EventDetailPanel
          {...baseProps}
          selectedEvent={eventWithReverseLinks}
        />,
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: /제6공화국/ }))
    expect(navigateMock).toHaveBeenCalledWith('/country/kr/government/system')

    fireEvent.click(screen.getByRole('button', { name: /제13대 대통령 선거/ }))
    expect(navigateMock).toHaveBeenCalledWith(
      '/country/kr/elections?electionId=el-13pres',
    )
  })

  it('주요 인물(keyFigures)이 있으면 드로어 정보 표에 표시하고 클릭 시 인물 모달을 연다', () => {
    const onOpenPersonModal = jest.fn()
    const eventWithFigures = {
      ...event,
      keyFigures: [
        {
          id: 'pe-1',
          personId: 'person-yi',
          name: '이순신',
          role: '삼도수군통제사',
          nation: '조선',
          contribution: '',
        },
      ],
    } as unknown as HistoricalEvent

    renderWithTheme(
      withQueryClient(
        <EventDetailPanel
          {...baseProps}
          selectedEvent={eventWithFigures}
          onOpenPersonModal={onOpenPersonModal}
        />,
      ),
    )

    expect(screen.getByText('주요 인물')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: '이순신 · 삼도수군통제사' }),
    )
    expect(onOpenPersonModal).toHaveBeenCalledWith('person-yi')
  })

  it('탐색 위치(N / M), 본문 단락 아코디언 미리보기, 하위 사건 추가, 분류·키워드 원클릭 필터가 동작한다', () => {
    const onCreateChildEvent = jest.fn()
    const onFilterCategory = jest.fn()
    const onFilterKeyword = jest.fn()

    const richEvent = {
      ...event,
      domain: 'MILITARY',
      type: 'BATTLE',
      keywords: ['참호전', '서부전선'],
      eventSections: [
        {
          id: 'sec-1',
          title: '전선 교착화',
          content: '<p>벨기에부터 스위스 국경까지 참호선이 형성되었다.</p>',
          order: 1,
          sectionType: 'TEXT',
        },
      ],
    } as unknown as HistoricalEvent

    renderWithTheme(
      withQueryClient(
        <EventDetailPanel
          {...baseProps}
          selectedEvent={richEvent}
          currentPosition={14}
          totalNavigableCount={180}
          onCreateChildEvent={onCreateChildEvent}
          onFilterCategory={onFilterCategory}
          onFilterKeyword={onFilterKeyword}
        />,
      ),
    )

    // 탐색 위치 표시
    expect(screen.getByText('14 / 180')).toBeInTheDocument()

    // 분류 클릭 시 분야·세부 필터 콜백 호출
    fireEvent.click(screen.getByRole('button', { name: /군사 › 전투/ }))
    expect(onFilterCategory).toHaveBeenCalledWith('MILITARY', 'BATTLE')

    // 키워드 클릭 시 검색어 필터 콜백 호출
    fireEvent.click(screen.getByRole('button', { name: '#참호전' }))
    expect(onFilterKeyword).toHaveBeenCalledWith('참호전')

    // 본문 단락 클릭 시 아코디언 미리보기 토글
    const sectionBtn = screen.getByRole('button', { name: '전선 교착화' })
    expect(sectionBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('rich-text-stub')).toBeNull()

    fireEvent.click(sectionBtn)
    expect(sectionBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('rich-text-stub')).toHaveTextContent(
      '벨기에부터 스위스 국경까지 참호선이 형성되었다.',
    )

    // 자식이 0개인 사건에서도 '+ 하위 사건 추가' 진입 가능
    fireEvent.click(screen.getByRole('button', { name: '하위 사건 추가' }))
    expect(onCreateChildEvent).toHaveBeenCalledWith({
      id: 'c1',
      title: '서부 전선',
      domain: 'MILITARY',
    })
  })
})
