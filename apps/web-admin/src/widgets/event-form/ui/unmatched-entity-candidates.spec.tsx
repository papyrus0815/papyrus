import React from 'react'

import type {
  EventFormAssistParticipant,
  EventFormAssistUnmatchedOrganization,
} from '@/shared/api/ai-copilot'
import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { UnmatchedEntityCandidates } from './unmatched-entity-candidates'

jest.mock('@/shared/api/client', () => ({
  getApiConnection: jest.fn(() => ({ host: 'http://localhost:3000' })),
  apiConnection: { host: 'http://localhost:3000' },
}))
jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: { getConnection: jest.fn(() => ({})) },
  API_BASE_URL: 'http://localhost:3000',
}))
jest.mock(
  '@/shared/ui/country-picker-create/historical-country-create',
  () => ({
    useCanCreateHistoricalCountry: () => true,
    HistoricalCountryCreateHost: ({
      isOpen,
      onCreated,
    }: {
      isOpen: boolean
      onCreated: (country: { id: string; name: string }) => void
    }) =>
      isOpen ? (
        <button
          type="button"
          onClick={() => onCreated({ id: 'new-nitra', name: '니트라' })}
        >
          등록 완료(가짜)
        </button>
      ) : null,
  }),
)

const nitra: EventFormAssistParticipant = {
  name: '니트라 공국',
  role: 'TARGET',
  roleDescription: '모라비아에 병합됨',
  side: 'B',
  matchedCountryId: null,
  matchedHistoricalCountryId: null,
  possibleMatches: [
    {
      id: 'nitra',
      name: '니트라 후국',
      isHistorical: true,
      periodLabel: '800–833',
    },
  ],
}

const hansa: EventFormAssistUnmatchedOrganization = {
  name: '한사 동맹',
  role: 'PRINCIPAL',
  side: 'A',
  possibleMatches: [
    { id: 'hansa', name: '한자 동맹', isPoliticalParty: false },
  ],
}

const kalmar: EventFormAssistUnmatchedOrganization = {
  name: '칼마르 연합',
  role: 'PARTICIPANT',
  side: null,
  possibleMatches: [],
}

function renderPanel(
  overrides: Partial<
    React.ComponentProps<typeof UnmatchedEntityCandidates>
  > = {},
) {
  const props: React.ComponentProps<typeof UnmatchedEntityCandidates> = {
    participants: [nitra],
    organizations: [hansa, kalmar],
    modernCountries: [],
    historicalCountries: [],
    onLinkParticipant: jest.fn(),
    onLinkOrganization: jest.fn(),
    onSkipParticipant: jest.fn(),
    onSkipOrganization: jest.fn(),
    onDismiss: jest.fn(),
    ...overrides,
  }
  renderWithTheme(<UnmatchedEntityCandidates {...props} />)
  return props
}

describe('UnmatchedEntityCandidates', () => {
  it('못 찾은 것이 없으면 아무것도 그리지 않는다', () => {
    renderPanel({ participants: [], organizations: [] })
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('비슷한 기존 나라를 눌러 참여국에 잇는다', () => {
    const props = renderPanel()
    expect(screen.getByText('800–833', { exact: false })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /니트라 후국/ }))
    expect(props.onLinkParticipant).toHaveBeenCalledWith(nitra, {
      id: 'nitra',
      isHistorical: true,
    })
  })

  it('역사 국가로 등록하면 방금 만든 나라로 잇는다', () => {
    const props = renderPanel()
    fireEvent.click(
      screen.getByRole('button', { name: /다른 나라면 역사 국가로 등록/ }),
    )
    fireEvent.click(screen.getByRole('button', { name: '등록 완료(가짜)' }))
    expect(props.onLinkParticipant).toHaveBeenCalledWith(nitra, {
      id: 'new-nitra',
      isHistorical: true,
    })
  })

  it('비슷한 조직은 잇고, 없으면 조직 메뉴에서 등록하라고 안내한다', () => {
    const props = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: /한자 동맹/ }))
    expect(props.onLinkOrganization).toHaveBeenCalledWith(
      hansa,
      hansa.possibleMatches[0],
    )
    expect(screen.getByText(/조직 메뉴에서 먼저 등록/)).toBeInTheDocument()
  })

  it('항목을 빼거나 안내를 닫을 수 있다', () => {
    const props = renderPanel()
    const skipButtons = screen.getAllByRole('button', { name: '빼기' })
    fireEvent.click(skipButtons[0])
    expect(props.onSkipParticipant).toHaveBeenCalledWith(nitra)
    fireEvent.click(skipButtons[2])
    expect(props.onSkipOrganization).toHaveBeenCalledWith(kalmar)
    fireEvent.click(
      screen.getByRole('button', { name: '못 찾은 참여국·조직 안내 닫기' }),
    )
    expect(props.onDismiss).toHaveBeenCalled()
  })

  it('미등록 연관 사건이 있으면 기존 사건 연결과 다음 사건 이어쓰기 예약을 지원한다', () => {
    const onLinkRelatedEvent = jest.fn()
    const onQueueNextRelatedEvent = jest.fn()
    const rel = {
      title: '레히펠트 전투',
      relationType: 'LED_TO' as const,
      direction: 'outgoing' as const,
      description: '마자르 원정이 종식됨',
      possibleMatches: [
        { id: 'evt-lechfeld', title: '레히펠트 회전', dateLabel: '955' },
      ],
    }
    renderPanel({
      participants: [],
      organizations: [],
      relatedEvents: [rel],
      onLinkRelatedEvent,
      onQueueNextRelatedEvent,
    })

    fireEvent.click(screen.getByRole('button', { name: /레히펠트 회전/ }))
    expect(onLinkRelatedEvent).toHaveBeenCalledWith(
      rel,
      rel.possibleMatches[0],
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: /이 사건 등록 직후 다음 사건으로 이어 작성/,
      }),
    )
    expect(onQueueNextRelatedEvent).toHaveBeenCalledWith(rel)
  })
})
