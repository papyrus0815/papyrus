import React from 'react'

import type {
  EventFormAssistParticipant,
  EventFormAssistUnmatchedOrganization,
} from '@/shared/api/ai-copilot'
import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { countrySearchSeed, UnmatchedEntityCandidates } from './unmatched-entity-candidates'

jest.mock('@/shared/api/client', () => ({
  getApiConnection: jest.fn(() => ({ host: 'http://localhost:3000' })),
  apiConnection: { host: 'http://localhost:3000' },
}))
jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: { getConnection: jest.fn(() => ({})) },
  API_BASE_URL: 'http://localhost:3000',
}))
const mockAssistHistoricalCountryForm = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => ({
  ...jest.requireActual('@/shared/api/ai-copilot'),
  assistHistoricalCountryForm: (...args: unknown[]) =>
    mockAssistHistoricalCountryForm(...args),
}))
const mockCreateHistoricalCountry = jest.fn()
const mockLinkSuzerainMembership = jest.fn()
jest.mock('@/shared/api/historical-countries', () => ({
  ...jest.requireActual('@/shared/api/historical-countries'),
  createHistoricalCountry: (...args: unknown[]) => mockCreateHistoricalCountry(...args),
  linkSuzerainMembership: (...args: unknown[]) => mockLinkSuzerainMembership(...args),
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

/** 국가 고르기 스텁 — 첫 검색어를 보여 주고, 등록된 역사 국가 하나를 고를 수 있게 */
jest.mock('@/shared/ui/country-picker', () => ({
  CountryPicker: (props: {
    title?: string
    initialSearchTerm?: string
    onSelect: (pick: { id: string; name: string; isHistorical: boolean }) => void
  }) => (
    <div data-testid="country-picker">
      <span>{props.title}</span>
      <span>검색어:{props.initialSearchTerm}</span>
      <button
        type="button"
        onClick={() =>
          props.onSelect({ id: 'byzantium', name: '비잔티움 제국', isHistorical: true })
        }
      >
        비잔티움 제국 고르기
      </button>
    </div>
  ),
}))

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

  it('후보가 없어도 기존 나라에서 찾아 잇는다 — 표기만 살짝 달라 못 맞춘 나라를 또 등록하지 않게', async () => {
    const byzantine: EventFormAssistParticipant = {
      name: '비잔틴 제국',
      role: 'ADVERSARY',
      roleDescription: null,
      side: null,
      matchedCountryId: null,
      matchedHistoricalCountryId: null,
      possibleMatches: [],
    }
    const props = renderPanel({ participants: [byzantine], organizations: [] })
    fireEvent.click(screen.getByRole('button', { name: /기존 나라에서 찾기/ }))
    // 형태 말을 떼고 앞 두 글자로 찾는다 — 비잔틴 ↔ 비잔티움
    expect(await screen.findByText('검색어:비잔')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '비잔티움 제국 고르기' }))
    expect(props.onLinkParticipant).toHaveBeenCalledWith(byzantine, {
      id: 'byzantium',
      isHistorical: true,
      name: '비잔티움 제국',
    })
    await waitFor(() =>
      expect(screen.queryByTestId('country-picker')).not.toBeInTheDocument(),
    )
  })

  it('찾기 검색어는 괄호·형태 말을 뗀 앞 두 글자', () => {
    expect(countrySearchSeed('프랑크 왕국')).toBe('프랑')
    expect(countrySearchSeed('오스만 제국 (튀르크)')).toBe('오스')
    expect(countrySearchSeed('고려')).toBe('고려')
    // 한 글자 나라는 그 글자로 — 송·남송·북송이 함께 걸린다
    expect(countrySearchSeed('송나라')).toBe('송')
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
        name: /저장 후 이 사건 이어서 등록/,
      }),
    )
    expect(onQueueNextRelatedEvent).toHaveBeenCalledWith(rel)
  })
  it('AI 초안의 상위국은 후임이 아니라 소속(속국)으로 잇는다', async () => {
    mockAssistHistoricalCountryForm.mockResolvedValue({
      name: '튀링겐 공국',
      enName: 'Duchy of Thuringia',
      stateType: 'PRINCIPALITY',
      entityKind: 'STATE',
      start: { era: 'AD', year: 631, month: null, day: null },
      end: { era: 'AD', year: 719, month: null, day: null },
      isOngoing: false,
      nameOrigin: null,
      description: '프랑크 왕국 안의 공작령.',
      history: null,
      matchedModernCountries: [],
      matchedSuccessorHistoricalCountries: [],
      transitionEventType: 'SUCCESSION',
      transitionScope: null,
      matchedSuzerainHistoricalCountry: { id: 'franks', name: '프랑크 왕국' },
      suzerainRole: 'VASSAL_STATE',
      modelName: 'gemini-3.5-flash',
      latencyMs: 10,
    })
    mockCreateHistoricalCountry.mockResolvedValue({ id: 'new-thuringia', name: '튀링겐 공국' })
    mockLinkSuzerainMembership.mockResolvedValue({ id: 'membership-1' })
    const thuringia: EventFormAssistParticipant = {
      ...nitra,
      name: '튀링겐 공국',
      possibleMatches: [],
    }
    const props = renderPanel({ participants: [thuringia], organizations: [] })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    expect(await screen.findByText(/상위국: 프랑크 왕국/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /이 초안으로 등록·잇기/ }))

    await waitFor(() =>
      expect(props.onLinkParticipant).toHaveBeenCalledWith(thuringia, {
        id: 'new-thuringia',
        isHistorical: true,
      }),
    )
    expect(mockCreateHistoricalCountry).toHaveBeenCalledWith(
      expect.objectContaining({ parentHistoricalCountryIds: [] }),
    )
    expect(mockLinkSuzerainMembership).toHaveBeenCalledWith({
      memberCountryId: 'new-thuringia',
      suzerainCountryId: 'franks',
      role: 'VASSAL_STATE',
      start: { era: 'AD', year: 631, month: null, day: null },
      end: { era: 'AD', year: 719, month: null, day: null },
    })
  })
})
