import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import type { EventFormAssistUnmatchedMilitaryUnit } from '@/shared/api/ai-copilot'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { UnmatchedMilitaryUnitCandidates } from './unmatched-military-unit-candidates'

const mockCreateMilitaryUnit = jest.fn()
const mockGetAllMilitaryUnits = jest.fn()

jest.mock('@/shared/api/military-unit', () => ({
  militaryUnitApi: {
    create: (...args: unknown[]) => mockCreateMilitaryUnit(...args),
    getAll: (...args: unknown[]) => mockGetAllMilitaryUnits(...args),
  },
}))

jest.mock('@/shared/ui/toast', () => ({
  notify: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  },
}))

function renderCandidates(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  )
}

const luftwaffeCandidate: EventFormAssistUnmatchedMilitaryUnit = {
  name: '루프트바페',
  originalName: 'Luftwaffe',
  abbreviation: 'OKL',
  unitType: 'SERVICE_HQ',
  branch: 'AIR_FORCE',
  side: 'A',
  role: 'SUPPORTING',
  note: '제8항공군단 근접 항공지원',
  matchedCountryId: null,
  matchedHistoricalCountryId: 'hc-nazi',
  countryName: '나치 독일',
  possibleMatches: [],
}

const blackSeaCandidate: EventFormAssistUnmatchedMilitaryUnit = {
  name: '흑해 함대',
  originalName: 'Черноморский флот',
  abbreviation: null,
  unitType: 'FLEET',
  branch: 'NAVY',
  side: 'B',
  role: 'DEFENSE',
  note: null,
  matchedCountryId: null,
  matchedHistoricalCountryId: 'hc-ussr',
  countryName: '소비에트 연방',
  possibleMatches: [
    {
      militaryUnitId: 'unit-bsf',
      name: '적기 흑해 함대',
      unitType: 'FLEET',
      branch: 'NAVY',
      countryId: null,
      historicalCountryId: 'hc-ussr',
      countryName: '소비에트 연방',
    },
  ],
}

describe('UnmatchedMilitaryUnitCandidates', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('소속 국가가 확인된 미등록 군부대는 원클릭으로 정본 MilitaryUnit을 생성하고 사건 진영에 연결한다', async () => {
    mockCreateMilitaryUnit.mockResolvedValue({
      id: 'created-luftwaffe',
      name: '루프트바페',
      unitType: 'SERVICE_HQ',
      branch: 'AIR_FORCE',
      countryId: null,
      historicalCountryId: 'hc-nazi',
    })
    const onLinkUnit = jest.fn()

    renderCandidates(
      <UnmatchedMilitaryUnitCandidates
        embedded
        candidates={[luftwaffeCandidate]}
        onLinkUnit={onLinkUnit}
        onSkipUnit={jest.fn()}
      />,
    )

    expect(screen.getByText('군부대·사령부')).toBeInTheDocument()
    expect(screen.getByText('루프트바페')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', {
        name: /나치 독일 군부대로 바로 등록·연결/,
      }),
    )

    await waitFor(() => {
      expect(mockCreateMilitaryUnit).toHaveBeenCalledWith({
        name: '루프트바페',
        abbreviation: 'OKL',
        nameLocal: 'Luftwaffe',
        unitType: 'SERVICE_HQ',
        branch: 'AIR_FORCE',
        countryId: null,
        historicalCountryId: 'hc-nazi',
        isActive: false,
      })
    })
    expect(onLinkUnit).toHaveBeenCalledWith(luftwaffeCandidate, {
      militaryUnitId: 'created-luftwaffe',
      name: '루프트바페',
      unitType: 'SERVICE_HQ',
      branch: 'AIR_FORCE',
      countryId: null,
      historicalCountryId: 'hc-nazi',
      countryName: '소비에트 연방'.startsWith('나치') ? '소비에트 연방' : '나치 독일',
    })
  })

  it('비슷한 기존 군부대 후보가 있으면 원클릭으로 기존 부대에 잇는다', () => {
    const onLinkUnit = jest.fn()

    renderCandidates(
      <UnmatchedMilitaryUnitCandidates
        embedded
        candidates={[blackSeaCandidate]}
        onLinkUnit={onLinkUnit}
        onSkipUnit={jest.fn()}
      />,
    )

    expect(screen.getByText('이미 등록된 군부대일 수 있음')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /적기 흑해 함대/ }))

    expect(onLinkUnit).toHaveBeenCalledWith(blackSeaCandidate, {
      militaryUnitId: 'unit-bsf',
      name: '적기 흑해 함대',
      unitType: 'FLEET',
      branch: 'NAVY',
      countryId: null,
      historicalCountryId: 'hc-ussr',
      countryName: '소비에트 연방',
    })
  })
})
