import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import type {
  EventFormAssistParticipant,
  EventFormAssistUnmatchedOrganization,
  EventFormAssistUnmatchedPerson,
} from '@/shared/api/ai-copilot'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { AiFoundContext, AiFoundRow, type AiFoundValue } from './ai-found'

jest.mock('@/shared/api/upload', () => ({ getUploadImageUrl: (path: string) => path }))
jest.mock('@/shared/api/client', () => ({ api: {}, apiFetch: jest.fn(), getApiConnection: jest.fn() }))
jest.mock('@/shared/api/api-env', () => ({ VITE_API_BASE_URL: '' }))

const ney = { name: '미셸 네', role: '좌익 지휘', side: 'B', isPowerHolder: false } as EventFormAssistUnmatchedPerson
const value = (over: Partial<AiFoundValue> = {}): AiFoundValue => ({
  nations: [{ name: '나사우 공국', role: 'ALLY', side: 'A' } as EventFormAssistParticipant],
  persons: [ney],
  organizations: [
    { name: '근위재단', role: 'PARTICIPANT', side: null, kindHint: 'COMPANY', possibleMatches: [{ id: 'o', name: '재단', isPoliticalParty: false }] } as EventFormAssistUnmatchedOrganization,
  ],
  isDoubtful: () => false,
  onOpen: jest.fn(),
  onClear: jest.fn(),
  onStageChange: jest.fn(),
  ...over,
})

describe('AI가 찾은 자료를 고르는 자리에 세우기', () => {
  it.each([
    ['persons', 'AI가 찾은 인물 미셸 네 등록', '미셸 네'],
    ['nations', 'AI가 찾은 나라 나사우 공국 등록', '나사우 공국'],
    ['organizations', 'AI가 찾은 기구·조직 근위재단 등록', '근위재단'],
  ] as const)('%s 카드를 누르면 그 자료의 등록 창을 연다', (kind, label, name) => {
    const found = value()
    renderWithTheme(
      <AiFoundContext.Provider value={found}>
        <AiFoundRow kind={kind} />
      </AiFoundContext.Provider>,
    )
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(found.onOpen).toHaveBeenCalledWith(kind, name)
    fireEvent.click(screen.getByRole('button', { name: '모두 빼기' }))
    expect(found.onClear).toHaveBeenCalledWith(kind)
  })

  it('자리가 있음을 알리고 사라질 때 거둔다 — 도우미가 목록을 되풀이하지 않게', () => {
    const found = value({ persons: [] })
    const { container, unmount } = renderWithTheme(
      <AiFoundContext.Provider value={found}>
        <AiFoundRow kind="persons" />
      </AiFoundContext.Provider>,
    )
    expect(container).toHaveTextContent('')
    expect(found.onStageChange).toHaveBeenLastCalledWith('persons', true)
    unmount()
    expect(found.onStageChange).toHaveBeenLastCalledWith('persons', false)
  })

  it('이미 있을 수도 있는 자료와 확인이 필요한 인물을 알려 준다', () => {
    renderWithTheme(
      <AiFoundContext.Provider value={value({ isDoubtful: () => true })}>
        <AiFoundRow kind="persons" />
        <AiFoundRow kind="organizations" />
      </AiFoundContext.Provider>,
    )
    expect(screen.getByText('2진영 · 확인 필요')).toBeInTheDocument()
    expect(screen.getByText('이미 있는 곳일 수도')).toBeInTheDocument()
  })
})
