import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useFormEntities } from '@/entities/event-form/model'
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
const mockAssistCompanyForm = jest.fn()
jest.mock('@/shared/api/company-ai-assist', () => ({
  assistCompanyForm: (...args: unknown[]) => mockAssistCompanyForm(...args),
}))
const mockCreateCompany = jest.fn()
jest.mock('@/shared/api/company', () => ({
  companyApi: {
    create: (...args: unknown[]) => mockCreateCompany(...args),
  },
}))
const mockAssistOrganizationForm = jest.fn()
jest.mock('@/shared/api/organization-ai-assist', () => ({
  assistOrganizationForm: (...args: unknown[]) =>
    mockAssistOrganizationForm(...args),
}))
const mockCreateOrganization = jest.fn()
jest.mock('@/shared/api/organizations', () => ({
  ...jest.requireActual('@/shared/api/organizations'),
  createOrganization: (...args: unknown[]) => mockCreateOrganization(...args),
}))
const mockAssistPoliticalPartyForm = jest.fn()
jest.mock('@/shared/api/political-party-ai-assist', () => ({
  assistPoliticalPartyForm: (...args: unknown[]) =>
    mockAssistPoliticalPartyForm(...args),
}))
const mockCreatePoliticalParty = jest.fn()
jest.mock('@/shared/api/political-party', () => ({
  ...jest.requireActual('@/shared/api/political-party'),
  politicalPartyApi: {
    create: (...args: unknown[]) => mockCreatePoliticalParty(...args),
  },
}))
jest.mock('@/widgets/political-party/party-register-modal', () => ({
  PartyRegisterModal: (props: {
    defaultName?: string
    autoRunAi?: boolean
    aiContextHint?: string
    initialAiDraft?: { shortName?: string | null } | null
    onSaved?: (party: { id: string; name: string }) => void
  }) => (
    <div data-testid="party-register-modal-stub">
      <span>정당기본명:{props.defaultName}</span>
      <span>정당자동AI:{String(Boolean(props.autoRunAi))}</span>
      <span>정당사전초안:{props.initialAiDraft?.shortName ?? '없음'}</span>
      <button
        type="button"
        onClick={() =>
          props.onSaved?.({
            id: 'party-spd',
            name: props.defaultName ?? '독일 사회민주당',
          })
        }
      >
        정당 모달 저장(가짜)
      </button>
    </div>
  ),
}))
jest.mock('@/widgets/organization/organization-quick-create-modal', () => ({
  OrganizationQuickCreateModal: (props: {
    defaultName?: string
    autoRunAi?: boolean
    aiContextHint?: string
    initialAiDraft?: { localName?: string | null } | null
    onCreated: (org: { id: string; name: string }) => void
  }) => (
    <div data-testid="org-quick-create-modal-stub">
      <span>조직기본명:{props.defaultName}</span>
      <span>조직자동AI:{String(Boolean(props.autoRunAi))}</span>
      <span>조직문맥:{props.aiContextHint ?? '없음'}</span>
      <span>조직사전초안:{props.initialAiDraft?.localName ?? '없음'}</span>
      <button
        type="button"
        onClick={() =>
          props.onCreated({
            id: 'org-league',
            name: props.defaultName ?? '국제연맹',
          })
        }
      >
        조직 모달 저장(가짜)
      </button>
    </div>
  ),
}))
jest.mock('@/widgets/company-form', () => ({
  CompanyRegisterModal: (props: {
    isOpen: boolean
    defaultName?: string
    autoRunAi?: boolean
    aiContextHint?: string
    initialAiDraft?: { localName?: string | null } | null
    onSaved?: (company: { id: string; organizationId: string; name: string }) => void
  }) =>
    props.isOpen ? (
      <div data-testid="company-register-modal-stub">
        <span>기본명:{props.defaultName}</span>
        <span>자동AI:{String(Boolean(props.autoRunAi))}</span>
        <span>문맥:{props.aiContextHint ?? '없음'}</span>
        <span>사전초안:{props.initialAiDraft?.localName ?? '없음'}</span>
        <button
          type="button"
          onClick={() =>
            props.onSaved?.({
              id: 'comp-eic',
              organizationId: 'org-eic',
              name: props.defaultName ?? '영국 동인도회사',
            })
          }
        >
          기업 모달 저장(가짜)
        </button>
      </div>
    ) : null,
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
      initialName,
      autoRunAi,
      aiContextHint,
      initialAiDraft,
      onCreated,
    }: {
      isOpen: boolean
      initialName?: string
      autoRunAi?: boolean
      aiContextHint?: string
      initialAiDraft?: { enName?: string | null } | null
      onCreated: (country: { id: string; name: string }) => void
    }) =>
      isOpen ? (
        <div data-testid="hist-country-create-host-stub">
          <span>국가기본명:{initialName}</span>
          <span>국가자동AI:{String(Boolean(autoRunAi))}</span>
          <span>국가문맥:{aiContextHint ?? '없음'}</span>
          <span>국가사전초안:{initialAiDraft?.enName ?? '없음'}</span>
          <button
            type="button"
            onClick={() => onCreated({ id: 'new-nitra', name: '니트라' })}
          >
            등록 완료(가짜)
          </button>
        </div>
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
      name: '니트라',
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
        name: '튀링겐 공국',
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

  it('미등록 기업 후보에서 모달을 열면 autoRunAi와 사건 제목 문맥을 함께 넘겨 사건에 연결한다', async () => {
    const eicCandidate: EventFormAssistUnmatchedOrganization = {
      name: '영국 동인도회사',
      role: 'PRINCIPAL',
      side: 'A',
      kindHint: 'COMPANY',
      possibleMatches: [],
    }
    const props = renderPanel({
      eventTitle: '플라시 전투',
      participants: [],
      organizations: [eicCandidate],
    })

    fireEvent.click(screen.getByRole('button', { name: /기업으로 등록하고 잇기/ }))
    expect(await screen.findByTestId('company-register-modal-stub')).toBeInTheDocument()
    expect(screen.getByText('기본명:영국 동인도회사')).toBeInTheDocument()
    expect(screen.getByText('자동AI:true')).toBeInTheDocument()
    expect(screen.getByText('문맥:플라시 전투')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '기업 모달 저장(가짜)' }))
    expect(props.onLinkOrganization).toHaveBeenCalledWith(eicCandidate, {
      id: 'org-eic',
      name: '영국 동인도회사',
      isPoliticalParty: false,
    })
  })

  it('미등록 기업 후보에서 인라인 AI 초안으로 원클릭 등록·잇기하거나 사전 초안을 모달로 넘긴다', async () => {
    mockAssistCompanyForm.mockReset()
    mockCreateCompany.mockReset()
    mockAssistCompanyForm.mockResolvedValue({
      belongsElsewhere: null,
      name: '영국 동인도회사',
      shortName: 'EIC',
      localName: 'East India Company',
      status: 'DISSOLVED',
      foundedAt: '1600-12-31',
      foundedYearRaw: 1600,
      dissolvedAt: '1874-06-01',
      dissolvedYearRaw: 1874,
      websiteUrl: null,
      affiliation: {
        countryId: null,
        historicalCountryId: 'hc-england',
        name: '잉글랜드 왕국',
      },
      founder: { id: 'p-smythe', name: '토머스 스마이스' },
      unmatchedFounderName: null,
      headquartersCity: { id: 'city-london', name: '런던' },
      unmatchedCityName: null,
      description: '1600년 칙허로 설립된 잉글랜드의 특허 무역 회사이다.',
      duplicateOf: null,
      unmatchedNotes: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      errorDetail: null,
      diagnostics: [],
      latencyMs: 900,
    })
    mockCreateCompany.mockResolvedValue({
      id: 'comp-eic',
      organizationId: 'org-eic',
      name: '영국 동인도회사',
    })

    const eicCandidate: EventFormAssistUnmatchedOrganization = {
      name: '영국 동인도회사',
      role: 'PRINCIPAL',
      side: 'A',
      kindHint: 'COMPANY',
      possibleMatches: [],
    }
    const props = renderPanel({
      eventTitle: '플라시 전투',
      participants: [],
      organizations: [eicCandidate],
    })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    expect(await screen.findByText('East India Company')).toBeInTheDocument()
    expect(screen.getByText('소속: 잉글랜드 왕국')).toBeInTheDocument()
    expect(mockAssistCompanyForm).toHaveBeenCalledWith(
      expect.objectContaining({
        promptOrText: '영국 동인도회사 (관련 역사 사건: 플라시 전투)',
        currentName: '영국 동인도회사',
      }),
    )

    // '자세히 편집 후 등록'을 누르면 이미 받아 둔 초안을 모달에 넘기고 autoRunAi 재호출은 끈다
    fireEvent.click(screen.getByRole('button', { name: '자세히 편집 후 등록' }))
    expect(await screen.findByTestId('company-register-modal-stub')).toBeInTheDocument()
    expect(screen.getByText('자동AI:false')).toBeInTheDocument()
    expect(screen.getByText('사전초안:East India Company')).toBeInTheDocument()

    // 원클릭 '이 초안으로 등록·잇기'도 정상 동작한다
    fireEvent.click(screen.getByRole('button', { name: /이 초안으로 등록·잇기/ }))
    await waitFor(() => expect(mockCreateCompany).toHaveBeenCalledTimes(1))
    expect(mockCreateCompany).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '영국 동인도회사',
        shortName: 'EIC',
        localName: 'East India Company',
        status: 'DISSOLVED',
        historicalCountryId: 'hc-england',
        founderId: 'p-smythe',
        headquartersCityId: 'city-london',
      }),
    )
    expect(props.onLinkOrganization).toHaveBeenCalledWith(eicCandidate, {
      id: 'org-eic',
      name: '영국 동인도회사',
      isPoliticalParty: false,
    })
  })

  it('AI 초안으로 역사국가를 등록하면 useFormEntities와 React Query 국가 목록 캐시에 즉시 반영된다', async () => {
    mockAssistHistoricalCountryForm.mockResolvedValue({
      name: '후금',
      enName: 'Later Jin',
      stateType: 'DYNASTY',
      entityKind: 'STATE',
      start: { era: 'AD', year: 1616, month: null, day: null },
      end: { era: 'AD', year: 1636, month: null, day: null },
      isOngoing: false,
      nameOrigin: null,
      description: '누르하치가 세운 여진족 왕조.',
      history: null,
      matchedModernCountries: [{ id: 'cn', name: '중국' }],
      matchedSuccessorHistoricalCountries: [],
      transitionEventType: 'SUCCESSION',
      transitionScope: null,
      matchedSuzerainHistoricalCountry: null,
      suzerainRole: null,
      modelName: 'gemini-3-flash-preview',
      latencyMs: 12,
    })
    mockCreateHistoricalCountry.mockResolvedValue({
      id: 'hc-later-jin',
      name: '후금',
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    queryClient.setQueryData(['historical-countries', 'list'], [{ id: 'hc-existing', name: '조선' }])
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries')

    function Harness() {
      const { availableHistoricalCountries } = useFormEntities({
        only: ['historicalCountries'],
      })
      return (
        <div>
          <div data-testid="form-hist-names">
            {availableHistoricalCountries.map((entry) => entry.name).join(',')}
          </div>
          <UnmatchedEntityCandidates
            participants={[
              {
                name: '후금',
                role: 'INITIATOR',
                roleDescription: null,
                side: 'A',
                matchedCountryId: null,
                matchedHistoricalCountryId: null,
                possibleMatches: [],
              },
            ]}
            organizations={[]}
            modernCountries={[]}
            historicalCountries={availableHistoricalCountries}
            onLinkParticipant={jest.fn()}
            onLinkOrganization={jest.fn()}
            onSkipParticipant={jest.fn()}
            onSkipOrganization={jest.fn()}
            onDismiss={jest.fn()}
          />
        </div>
      )
    }

    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <Harness />
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    expect(await screen.findByText('Later Jin')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /이 초안으로 등록·잇기/ }))

    await waitFor(() =>
      expect(screen.getByTestId('form-hist-names')).toHaveTextContent('후금'),
    )
    expect(queryClient.getQueryData(['historical-countries', 'list'])).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'hc-later-jin', name: '후금' })]),
    )
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['historical-countries'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['countries'] })
    queryClient.clear()
  })

  it('역사국가 인라인 AI 초안에서 자세히 편집 후 등록을 누르면 사전 초안을 모달로 그대로 전달한다', async () => {
    mockAssistHistoricalCountryForm.mockResolvedValue({
      name: '부여',
      enName: 'Buyeo',
      stateType: 'KINGDOM',
      entityKind: 'STATE',
      start: { era: 'BC', year: 200, month: null, day: null },
      end: { era: 'AD', year: 494, month: null, day: null },
      isOngoing: false,
      nameOrigin: null,
      description: '만주 송화강 유역의 고대 왕국',
      history: null,
      matchedModernCountries: [],
      matchedSuccessorHistoricalCountries: [],
      transitionEventType: 'SUCCESSION',
      transitionScope: null,
      matchedSuzerainHistoricalCountry: null,
      suzerainRole: null,
      modelName: 'gemini-3-flash-preview',
      latencyMs: 10,
    })

    renderPanel({
      eventTitle: '부여-고구려 전쟁',
      participants: [
        {
          name: '부여',
          role: 'TARGET',
          roleDescription: null,
          side: 'B',
          matchedCountryId: null,
          matchedHistoricalCountryId: null,
          possibleMatches: [],
        },
      ],
      organizations: [],
    })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    expect(await screen.findByText('Buyeo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '자세히 편집 후 등록' }))
    expect(screen.getByTestId('hist-country-create-host-stub')).toBeInTheDocument()
    expect(screen.getByText('국가자동AI:false')).toBeInTheDocument()
    expect(screen.getByText('국가문맥:부여-고구려 전쟁')).toBeInTheDocument()
    expect(screen.getByText('국가사전초안:Buyeo')).toBeInTheDocument()
  })

  it('미등록 조직·기구 후보에서 인라인 AI 초안으로 원클릭 등록·잇기하거나 사전 초안을 모달로 넘긴다', async () => {
    mockAssistOrganizationForm.mockReset()
    mockCreateOrganization.mockReset()
    mockAssistOrganizationForm.mockResolvedValue({
      type: 'INTERGOVERNMENTAL_ORG',
      belongsElsewhere: null,
      name: '국제연맹',
      shortName: 'LN',
      localName: 'League of Nations',
      scope: 'INTERNATIONAL',
      foundedYear: 1920,
      dissolvedYear: 1946,
      description: '제1차 세계대전 직후 창설된 국제 평화 기구이다.',
      seatHistoricalCountry: null,
      seatCountry: null,
      countryMemberships: [
        {
          countryId: 'fr',
          historicalCountryId: null,
          name: '프랑스',
          role: 'FOUNDER',
        },
      ],
      members: [],
      duplicateOf: null,
      unmatchedNotes: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      errorDetail: null,
      diagnostics: [],
      latencyMs: 50,
    })
    mockCreateOrganization.mockResolvedValue({
      id: 'org-league',
      name: '국제연맹',
    })

    const leagueCandidate: EventFormAssistUnmatchedOrganization = {
      name: '국제연맹',
      role: 'PARTICIPANT',
      side: null,
      kindHint: 'ORGANIZATION',
      possibleMatches: [],
    }
    const props = renderPanel({
      eventTitle: '베르사유 조약',
      participants: [],
      organizations: [leagueCandidate],
    })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    expect(await screen.findByText('League of Nations')).toBeInTheDocument()
    expect(screen.getByText('회원국 1개국')).toBeInTheDocument()

    // '자세히 편집 후 등록' 클릭 시 사전 초안 전달 + autoRunAi=false
    fireEvent.click(screen.getByRole('button', { name: '자세히 편집 후 등록' }))
    expect(await screen.findByTestId('org-quick-create-modal-stub')).toBeInTheDocument()
    expect(screen.getByText('조직자동AI:false')).toBeInTheDocument()
    expect(screen.getByText('조직사전초안:League of Nations')).toBeInTheDocument()

    // 인라인 원클릭 '이 초안으로 등록·잇기'도 정상 생성·연결된다
    fireEvent.click(screen.getByRole('button', { name: /이 초안으로 등록·잇기/ }))
    await waitFor(() => expect(mockCreateOrganization).toHaveBeenCalledTimes(1))
    expect(props.onLinkOrganization).toHaveBeenCalledWith(leagueCandidate, {
      id: 'org-league',
      name: '국제연맹',
      isPoliticalParty: false,
    })
  })

  it('역사국가 AI 초안에서 duplicateOf가 감지되면 원클릭으로 기존 역사국가에 잇는다', async () => {
    mockAssistHistoricalCountryForm.mockResolvedValue({
      name: '후금 왕조',
      enName: 'Later Jin',
      stateType: 'DYNASTY',
      entityKind: 'STATE',
      start: { era: 'AD', year: 1616, month: null, day: null },
      end: { era: 'AD', year: 1636, month: null, day: null },
      isOngoing: false,
      nameOrigin: null,
      description: '여진 왕조',
      history: null,
      matchedModernCountries: [],
      matchedSuccessorHistoricalCountries: [],
      transitionEventType: 'SUCCESSION',
      transitionScope: null,
      matchedSuzerainHistoricalCountry: null,
      suzerainRole: null,
      duplicateOf: { id: 'hc-existing-jin', name: '후금' },
      modelName: 'gemini-3-flash-preview',
      latencyMs: 10,
    })

    const candidate: EventFormAssistParticipant = {
      name: '대금(후금)',
      role: 'INITIATOR',
      roleDescription: null,
      side: 'A',
      matchedCountryId: null,
      matchedHistoricalCountryId: null,
      possibleMatches: [],
    }
    const props = renderPanel({
      participants: [candidate],
      organizations: [],
    })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    const linkExistingBtn = await screen.findByRole('button', {
      name: '기존 ‘후금’(으)로 잇기',
    })
    fireEvent.click(linkExistingBtn)

    expect(props.onLinkParticipant).toHaveBeenCalledWith(candidate, {
      id: 'hc-existing-jin',
      isHistorical: true,
      name: '후금',
    })
  })

  it('미등록 정당 후보에서도 인라인 AI 초안 원클릭 등록·잇기 및 모달 사전 초안 전달이 동작한다', async () => {
    mockAssistPoliticalPartyForm.mockReset()
    mockCreatePoliticalParty.mockReset()
    mockAssistPoliticalPartyForm.mockResolvedValue({
      belongsElsewhere: null,
      name: '독일 사회민주당',
      shortName: 'SPD',
      localName: 'Sozialdemokratische Partei Deutschlands',
      kind: 'PARTY',
      position: 'CENTER_LEFT',
      founded: { era: 'AD', year: 1875, month: 5, day: 27 },
      dissolved: { era: 'AD', year: null, month: null, day: null },
      isOngoing: true,
      brandColor: '#e3000f',
      colorPalette: ['#e3000f'],
      affiliation: {
        countryId: null,
        historicalCountryId: 'hc-empire',
        name: '독일 제국',
      },
      ideologies: [{ id: 'ideo-1', name: '사회민주주의', category: 'IDEOLOGY' }],
      unmatchedIdeologyNames: [],
      description: '독일 사회민주주의 정당',
      duplicateOf: null,
      unmatchedNotes: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      errorDetail: null,
      diagnostics: [],
      latencyMs: 30,
    })
    mockCreatePoliticalParty.mockResolvedValue({
      id: 'party-spd',
      name: '독일 사회민주당',
    })

    const spdCandidate: EventFormAssistUnmatchedOrganization = {
      name: '독일 사회민주당',
      role: 'PARTICIPANT',
      side: 'A',
      kindHint: 'POLITICAL_PARTY',
      possibleMatches: [],
    }
    const props = renderPanel({
      eventTitle: '독일 11월 혁명',
      participants: [],
      organizations: [spdCandidate],
    })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안으로 바로 등록·잇기/ }))
    expect(await screen.findByText('SPD')).toBeInTheDocument()
    expect(screen.getByText('이념: 사회민주주의')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '자세히 편집 후 등록' }))
    expect(await screen.findByTestId('party-register-modal-stub')).toBeInTheDocument()
    expect(screen.getByText('정당자동AI:false')).toBeInTheDocument()
    expect(screen.getByText('정당사전초안:SPD')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /이 초안으로 등록·잇기/ }))
    await waitFor(() => expect(mockCreatePoliticalParty).toHaveBeenCalledTimes(1))
    expect(props.onLinkOrganization).toHaveBeenCalledWith(spdCandidate, {
      id: 'party-spd',
      name: '독일 사회민주당',
      isPoliticalParty: true,
    })
  })
})
