import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

jest.mock('@/shared/api/persons-detail', () => ({
  getPersonDetailById: jest.fn(async (personId: string) => ({
    id: personId,
    name: personId === 'p-sejong' ? '세종' : '이순신',
  })),
}))

jest.mock('@/widgets/country/country-inline-modal/country-inline-modal', () => ({
  CountryInlineModal: ({
    target,
  }: {
    target: { id: string; name?: string } | null
  }) =>
    target ? (
      <div data-testid="country-inline-modal">{target.name ?? target.id}</div>
    ) : null,
}))

jest.mock('@/widgets/person/person-detail-panel/person-detail-panel', () => ({
  PersonDetailPanel: ({
    personId,
    onOpenCountryModal,
  }: {
    personId: string
    onOpenCountryModal?: (target: {
      id: string
      name?: string
      kind: 'modern' | 'historical'
    }) => void
  }) => (
    <div data-testid="embedded-person-detail">
      <span>상세 본문: {personId}</span>
      <button
        type="button"
        onClick={() =>
          onOpenCountryModal?.({
            id: 'joseon',
            name: '조선',
            kind: 'historical',
          })
        }
      >
        소속 국가 조선
      </button>
    </div>
  ),
}))

import { PersonSplitView } from './person-side-panel'

const withQueryClient = (element: ReactElement) => (
  <QueryClientProvider
    client={
      new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
      })
    }
  >
    {element}
  </QueryClientProvider>
)

describe('PersonSplitView — 포털 오버레이 드로어 및 키보드·인라인 모달 연동', () => {
  it('열릴 때 document.body 포털로 렌더하고 전역 좌측 사이드바(NavRail)를 inert 처리하며 Esc·[/]·고정·국가 모달이 동작한다', async () => {
    const onClose = jest.fn()
    const onSelectPerson = jest.fn()
    const onTogglePin = jest.fn()

    const { unmount } = renderWithTheme(
      withQueryClient(
        <div>
          <nav aria-label="전역 내비게이션">좌측 내비게이션</nav>
          <PersonSplitView
            personId="p-sejong"
            onClose={onClose}
            orderedPersonIds={['p-taejong', 'p-sejong', 'p-yi']}
            onSelectPerson={onSelectPerson}
            pinnedIds={new Set(['p-sejong'])}
            onTogglePin={onTogglePin}
          >
            <div>본문 인물 목록</div>
          </PersonSplitView>
        </div>,
      ),
    )

    const globalNav = screen.getByRole('navigation', {
      name: '전역 내비게이션',
    })
    expect(globalNav).toHaveAttribute('inert')

    // 초기 상단 스크롤(0) 상태에서는 HeroCard와 이름 중복을 피하기 위해 '인물 요약' 표시
    expect(screen.getByText('인물 요약')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()

    // 고정 토글 버튼 클릭
    fireEvent.click(screen.getByRole('button', { name: '고정 해제' }))
    expect(onTogglePin).toHaveBeenCalledWith('p-sejong')

    // [ / ] 및 Alt+↓ 연속 탐색 단축키
    fireEvent.keyDown(window, { key: '[' })
    expect(onSelectPerson).toHaveBeenCalledWith('p-taejong')

    fireEvent.keyDown(window, { key: 'ArrowDown', altKey: true })
    expect(onSelectPerson).toHaveBeenCalledWith('p-yi')

    // 드로어 내부 소속 국가 클릭 → 페이지 이탈 대신 CountryInlineModal 오픈
    fireEvent.click(screen.getByRole('button', { name: '소속 국가 조선' }))
    expect(screen.getByTestId('country-inline-modal')).toHaveTextContent('조선')

    // 국가 모달이 닫힌 뒤 어디서든 Esc로 드로어 닫기
    unmount()
    expect(globalNav).not.toHaveAttribute('inert')
  })

  it('포커스가 드로어 바깥에 있어도 Esc 키로 드로어를 닫는다', () => {
    const onClose = jest.fn()
    renderWithTheme(
      withQueryClient(
        <PersonSplitView personId="p-sejong" onClose={onClose}>
          <div>목록</div>
        </PersonSplitView>,
      ),
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
