import {
  assistHistoricalCountryForm,
  assistPersonForm,
} from '@/shared/api/ai-copilot'
import { companyApi } from '@/shared/api/company'
import { assistCompanyForm } from '@/shared/api/company-ai-assist'
import { createHistoricalCountry } from '@/shared/api/historical-countries'
import { militaryUnitApi } from '@/shared/api/military-unit'
import { assistOrganizationForm } from '@/shared/api/organization-ai-assist'
import { createOrganization } from '@/shared/api/organizations'
import { createPerson } from '@/shared/api/persons'
import { politicalPartyApi } from '@/shared/api/political-party'
import { assistPoliticalPartyForm } from '@/shared/api/political-party-ai-assist'

import {
  countBatchReadyAiCandidates,
  runBatchCreateAiCandidates,
} from './batch-create-ai-candidates'

jest.mock('@/shared/api/client', () => ({
  getApiConnection: jest.fn(() => ({ host: 'http://localhost:3000' })),
  apiConnection: { host: 'http://localhost:3000' },
}))
jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: { getConnection: jest.fn(() => ({})) },
  API_BASE_URL: 'http://localhost:3000',
}))

jest.mock('@/shared/api/ai-copilot', () => ({
  assistHistoricalCountryForm: jest.fn(),
  assistPersonForm: jest.fn(),
}))

jest.mock('@/shared/api/historical-countries', () => ({
  createHistoricalCountry: jest.fn(),
  linkSuzerainMembership: jest.fn(),
}))

jest.mock('@/shared/api/military-unit', () => ({
  militaryUnitApi: {
    create: jest.fn(),
  },
}))

jest.mock('@/shared/api/persons', () => ({
  createPerson: jest.fn(),
}))
jest.mock('@/shared/api/company', () => ({
  companyApi: { create: jest.fn() },
}))
jest.mock('@/shared/api/company-ai-assist', () => ({
  assistCompanyForm: jest.fn(),
}))
jest.mock('@/shared/api/organization-ai-assist', () => ({
  assistOrganizationForm: jest.fn(),
}))
jest.mock('@/shared/api/organizations', () => ({
  ...jest.requireActual('@/shared/api/organizations'),
  createOrganization: jest.fn(),
}))
jest.mock('@/shared/api/political-party', () => ({
  politicalPartyApi: { create: jest.fn() },
}))
jest.mock('@/shared/api/political-party-ai-assist', () => ({
  assistPoliticalPartyForm: jest.fn(),
}))

jest.mock('@/shared/ui/toast', () => ({
  notify: {
    success: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}))

describe('runBatchCreateAiCandidates (병렬 일괄 생성 & 진행률)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('제한 동시성으로 군부대·인물 후보를 병렬 생성하고 실시간 onProgress(completed, total)를 호출한다', async () => {
    let activeWorkers = 0
    let maxObservedConcurrency = 0

    ;(militaryUnitApi.create as jest.Mock).mockImplementation(
      async (payload: { name: string }) => {
        activeWorkers += 1
        maxObservedConcurrency = Math.max(maxObservedConcurrency, activeWorkers)
        await new Promise((resolve) => setTimeout(resolve, 25))
        activeWorkers -= 1
        return {
          id: `unit-${payload.name}`,
          name: payload.name,
          unitType: 'FLEET',
          branch: 'NAVY',
          countryId: null,
          historicalCountryId: 'hist-joseon',
        }
      },
    )

    ;(assistPersonForm as jest.Mock).mockImplementation(
      async (input: { promptOrText: string }) => {
        activeWorkers += 1
        maxObservedConcurrency = Math.max(maxObservedConcurrency, activeWorkers)
        await new Promise((resolve) => setTimeout(resolve, 25))
        activeWorkers -= 1
        return {
          name: input.promptOrText,
          surname: null,
          middleName: null,
          originalName: null,
          nameDisplayOrder: 'eastern',
          gender: 'MALE',
          isAlive: false,
          birth: { era: 'AD', year: 1545, month: 4, day: 28, isUnknown: false },
          death: { era: 'AD', year: 1598, month: 12, day: 16, isUnknown: false },
          matchedCountryId: null,
          matchedHistoricalCountryId: 'hist-joseon',
          nicknames: [],
          countryAffiliations: [],
          spouses: [],
          sections: [],
          biography: '조선의 무신',
        }
      },
    )

    ;(createPerson as jest.Mock).mockImplementation(
      async (payload: { name: string }) => ({
        id: `person-${payload.name}`,
        name: payload.name,
        surname: null,
        middleName: null,
        nameDisplayOrder: 'eastern',
      }),
    )

    const progressLog: Array<[number, number]> = []
    const linkedUnits: string[] = []
    const linkedPersons: string[] = []

    const result = await runBatchCreateAiCandidates({
      eventTitle: '명량 해전',
      concurrency: 3,
      primaryParticipantHistId: 'hist-joseon',
      unmatchedMilitaryUnits: [
        {
          name: '삼도수군통제영',
          originalName: null,
          abbreviation: null,
          unitType: 'SUPREME_COMMAND',
          branch: 'NAVY',
          side: 'A',
          role: 'MAIN_EFFORT',
          note: null,
          matchedCountryId: null,
          matchedHistoricalCountryId: 'hist-joseon',
          countryName: '조선',
          possibleMatches: [],
        },
        {
          name: '전라좌수영',
          originalName: null,
          abbreviation: null,
          unitType: 'FLEET',
          branch: 'NAVY',
          side: 'A',
          role: 'SUPPORTING',
          note: null,
          matchedCountryId: null,
          matchedHistoricalCountryId: 'hist-joseon',
          countryName: '조선',
          possibleMatches: [],
        },
      ],
      unmatchedPersons: [
        {
          name: '이순신',
          role: '삼도수군통제사',
          side: 'A',
          isPowerHolder: false,
          possibleMatches: [],
        },
        {
          name: '김억추',
          role: '전라우수사',
          side: 'A',
          isPowerHolder: false,
          possibleMatches: [],
        },
      ],
      fallbackCountryForPerson: () => ({
        countryId: null,
        historicalCountryId: 'hist-joseon',
      }),
      onLinkMilitaryUnit: (_candidate, unitTarget) => {
        linkedUnits.push(unitTarget.name)
      },
      onLinkedPerson: (personSummary) => {
        linkedPersons.push(personSummary.displayName)
      },
      onProgress: (completed, total) => {
        progressLog.push([completed, total])
      },
    })

    expect(result).toEqual({ createdCount: 4, skippedCount: 0 })
    // 순차 실행(1)이 아니라 동시성 제한(2~3)으로 병렬 실행되었음을 검증
    expect(maxObservedConcurrency).toBeGreaterThanOrEqual(2)
    expect(maxObservedConcurrency).toBeLessThanOrEqual(3)
    expect(linkedUnits).toHaveLength(2)
    expect(linkedPersons).toHaveLength(2)
    expect(progressLog[0]).toEqual([0, 4])
    expect(progressLog[progressLog.length - 1]).toEqual([4, 4])
  })

  it('미등록 국가를 1단계로 먼저 생성·연결한 뒤, 생성된 역사국가 ID를 소속 군부대·인물에 자동으로 이어준다', async () => {
    ;(assistHistoricalCountryForm as jest.Mock).mockResolvedValue({
      name: '후금',
      enName: 'Later Jin',
      stateType: 'DYNASTY',
      entityKind: 'STATE',
      start: { era: 'AD', year: 1616, month: null, day: null },
      end: { era: 'AD', year: 1636, month: null, day: null },
      isOngoing: false,
      nameOrigin: null,
      description: '누르하치가 세운 여진 왕조',
      history: null,
      matchedModernCountries: [],
      matchedSuccessorHistoricalCountries: [],
      transitionEventType: 'SUCCESSION',
      transitionScope: null,
      matchedSuzerainHistoricalCountry: null,
      suzerainRole: null,
      modelName: 'gemini-3-flash-preview',
      latencyMs: 15,
    })
    ;(createHistoricalCountry as jest.Mock).mockResolvedValue({
      id: 'hc-later-jin',
      name: '후금',
    })
    ;(militaryUnitApi.create as jest.Mock).mockImplementation(
      async (payload: { name: string; historicalCountryId: string | null }) => ({
        id: 'unit-eight-banners',
        name: payload.name,
        unitType: 'CORPS',
        branch: 'ARMY',
        countryId: null,
        historicalCountryId: payload.historicalCountryId,
      }),
    )
    ;(assistPersonForm as jest.Mock).mockImplementation(
      async (input: { historicalCountryId: string | null }) => ({
        name: '누르하치',
        surname: null,
        middleName: null,
        originalName: null,
        nameDisplayOrder: 'eastern',
        gender: 'MALE',
        isAlive: false,
        birth: { era: 'AD', year: 1559, month: null, day: null, isUnknown: false },
        death: { era: 'AD', year: 1626, month: null, day: null, isUnknown: false },
        matchedCountryId: null,
        matchedHistoricalCountryId: input.historicalCountryId,
        nicknames: [],
        countryAffiliations: [],
        spouses: [],
        sections: [],
        biography: '후금의 태조',
      }),
    )
    ;(createPerson as jest.Mock).mockResolvedValue({
      id: 'person-nurhaci',
      name: '누르하치',
      surname: null,
      middleName: null,
      nameDisplayOrder: 'eastern',
    })

    const unmatchedParticipants = [
      {
        name: '후금',
        role: 'INITIATOR' as const,
        roleDescription: null,
        side: 'A' as const,
        matchedCountryId: null,
        matchedHistoricalCountryId: null,
        possibleMatches: [],
      },
    ]
    const unmatchedMilitaryUnits = [
      {
        name: '팔기군',
        originalName: null,
        abbreviation: null,
        unitType: 'CORPS' as const,
        branch: 'ARMY' as const,
        side: 'A' as const,
        role: 'MAIN_EFFORT' as const,
        note: null,
        matchedCountryId: null,
        matchedHistoricalCountryId: null,
        countryName: '후금',
        possibleMatches: [],
      },
    ]
    const unmatchedPersons = [
      {
        name: '누르하치',
        role: '후금 한',
        side: 'A' as const,
        isPowerHolder: true,
        possibleMatches: [],
      },
    ]

    expect(
      countBatchReadyAiCandidates({
        unmatchedParticipants,
        unmatchedMilitaryUnits,
        unmatchedPersons,
      }),
    ).toBe(3)

    const linkedCountries: Array<{ id: string; name?: string }> = []
    let linkedUnitHistId: string | null = null
    let linkedPersonHistId: string | null = null

    const result = await runBatchCreateAiCandidates({
      eventTitle: '사르후 전투',
      unmatchedParticipants,
      unmatchedMilitaryUnits,
      unmatchedPersons,
      fallbackCountryForPerson: () => null,
      onLinkParticipant: (_participant, country) => {
        linkedCountries.push(country)
      },
      onLinkMilitaryUnit: (_candidate, unitTarget) => {
        linkedUnitHistId = unitTarget.historicalCountryId ?? null
      },
      onLinkedPerson: (personSummary) => {
        linkedPersonHistId = personSummary.historicalCountryId ?? null
      },
    })

    expect(result).toEqual({ createdCount: 3, skippedCount: 0 })
    expect(linkedCountries).toEqual([
      { id: 'hc-later-jin', isHistorical: true, name: '후금' },
    ])
    expect(linkedUnitHistId).toBe('hc-later-jin')
    expect(linkedPersonHistId).toBe('hc-later-jin')
  })

  it('미등록 기업·조직·정당 후보도 1단계 생성 역사국가 문맥을 이어받아 일괄 생성·연결한다', async () => {
    ;(assistCompanyForm as jest.Mock).mockResolvedValue({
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
      founder: null,
      unmatchedFounderName: null,
      headquartersCity: null,
      unmatchedCityName: null,
      description: '특허 무역 회사',
      duplicateOf: null,
      unmatchedNotes: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      errorDetail: null,
      diagnostics: [],
      latencyMs: 20,
    })
    ;(companyApi.create as jest.Mock).mockResolvedValue({
      id: 'comp-eic',
      organizationId: 'org-eic',
      name: '영국 동인도회사',
    })
    ;(assistOrganizationForm as jest.Mock).mockResolvedValue({
      type: 'INTERGOVERNMENTAL_ORG',
      belongsElsewhere: null,
      name: '국제연맹',
      shortName: 'LN',
      localName: 'League of Nations',
      scope: 'INTERNATIONAL',
      foundedYear: 1920,
      dissolvedYear: 1946,
      description: '국제 평화 기구',
      seatHistoricalCountry: null,
      seatCountry: null,
      countryMemberships: [],
      members: [],
      duplicateOf: null,
      unmatchedNotes: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      errorDetail: null,
      diagnostics: [],
      latencyMs: 20,
    })
    ;(createOrganization as jest.Mock).mockResolvedValue({
      id: 'org-ln',
      name: '국제연맹',
    })
    ;(assistPoliticalPartyForm as jest.Mock).mockResolvedValue({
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
      ideologies: [],
      unmatchedIdeologyNames: [],
      description: '사회민주주의 정당',
      duplicateOf: null,
      unmatchedNotes: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      errorDetail: null,
      diagnostics: [],
      latencyMs: 20,
    })
    ;(politicalPartyApi.create as jest.Mock).mockResolvedValue({
      id: 'party-spd',
      name: '독일 사회민주당',
    })

    const linkedOrgs: Array<{ id: string; name: string; isPoliticalParty: boolean }> = []
    const unmatchedOrganizations = [
      {
        name: '영국 동인도회사',
        role: 'PRINCIPAL' as const,
        side: 'A' as const,
        kindHint: 'COMPANY' as const,
        possibleMatches: [],
      },
      {
        name: '국제연맹',
        role: 'PARTICIPANT' as const,
        side: null,
        kindHint: 'ORGANIZATION' as const,
        possibleMatches: [],
      },
      {
        name: '독일 사회민주당',
        role: 'PARTICIPANT' as const,
        side: 'B' as const,
        kindHint: 'POLITICAL_PARTY' as const,
        possibleMatches: [],
      },
    ]

    expect(
      countBatchReadyAiCandidates({
        unmatchedMilitaryUnits: [],
        unmatchedPersons: [],
        unmatchedOrganizations,
      }),
    ).toBe(3)

    const result = await runBatchCreateAiCandidates({
      eventTitle: '근현대사 사건',
      unmatchedMilitaryUnits: [],
      unmatchedPersons: [],
      unmatchedOrganizations,
      fallbackCountryForPerson: () => null,
      onLinkMilitaryUnit: jest.fn(),
      onLinkedPerson: jest.fn(),
      onLinkOrganization: (_org, match) => {
        linkedOrgs.push(match)
      },
    })

    expect(result).toEqual({ createdCount: 3, skippedCount: 0 })
    expect(linkedOrgs).toEqual(
      expect.arrayContaining([
        { id: 'org-eic', name: '영국 동인도회사', isPoliticalParty: false },
        { id: 'org-ln', name: '국제연맹', isPoliticalParty: false },
        { id: 'party-spd', name: '독일 사회민주당', isPoliticalParty: true },
      ]),
    )
  })
})
