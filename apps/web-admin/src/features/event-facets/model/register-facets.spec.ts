import {
  commitRegisterFacets,
  emptyRegisterFacetDrafts,
} from './register-facets'

const mockSyncEventSides = jest.fn()
const mockAddEventSideUnit = jest.fn()
const mockUpdateEvent = jest.fn()

jest.mock('@/shared/api/event-sides', () => ({
  syncEventSides: (...args: unknown[]) => mockSyncEventSides(...args),
  addEventSideUnit: (...args: unknown[]) => mockAddEventSideUnit(...args),
}))

jest.mock('@/shared/api/events', () => ({
  updateEvent: (...args: unknown[]) => mockUpdateEvent(...args),
  addEventOrganization: jest.fn(),
  addEventPoliticalParty: jest.fn(),
  getEventAccessionCandidates: jest.fn(),
}))

jest.mock('@/shared/api/treaty', () => ({
  treatyApi: { linkEvent: jest.fn(), create: jest.fn() },
}))
jest.mock('@/shared/api/election', () => ({ updateElection: jest.fn() }))
jest.mock('@/shared/api/evidence', () => ({ createObservation: jest.fn() }))
jest.mock('@/shared/api/person-career', () => ({
  personCareerApi: { updateGovernmentPositionTenure: jest.fn() },
}))
jest.mock('@/shared/api/event-relations', () => ({
  DIRECTED_RELATION_TYPES: new Set(['LED_TO', 'INFLUENCED', 'RESPONSE_TO']),
  createEventRelation: jest.fn(),
}))

describe('commitRegisterFacets — 진영별 군부대(SideDeployedUnit) 투입 커밋', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('사건 등록 시 배정된 군부대(루프트바페·흑해 함대)를 생성된 진영의 SideDeployedUnit으로 함께 저장한다', async () => {
    mockSyncEventSides.mockResolvedValue([
      { id: 'side-axis', name: '추축군' },
      { id: 'side-soviet', name: '소련군' },
    ])
    mockAddEventSideUnit.mockResolvedValue([])
    mockUpdateEvent.mockResolvedValue({})

    const drafts = emptyRegisterFacetDrafts()
    drafts.sides = {
      names: ['추축군', '소련군'],
      assignment: {
        'h:hc-nazi': 'A',
        'h:hc-ussr': 'B',
      },
      unitAssignment: {
        'unit-luftwaffe': 'A',
      },
    }
    drafts.deployedUnits = [
      {
        militaryUnitId: 'unit-luftwaffe',
        name: '루프트바페',
        historicalCountryId: 'hc-nazi',
        role: 'SUPPORTING',
        note: '제8항공군단 근접 항공지원',
      },
      {
        // unitAssignment에 직접 지정되지 않아도 소속 국가(hc-ussr → B)를 따라 소련군 진영에 투입된다
        militaryUnitId: 'unit-black-sea',
        name: '흑해 함대',
        historicalCountryId: 'hc-ussr',
        role: 'DEFENSE',
        note: '세바스토폴 해상 보급',
      },
    ]

    const result = await commitRegisterFacets({
      eventId: 'evt-sevastopol',
      eventTitle: '세바스토폴 포위전',
      participants: [
        { historicalCountryId: 'hc-nazi', role: 'INITIATOR' },
        { historicalCountryId: 'hc-ussr', role: 'TARGET' },
      ],
      drafts,
      eventType: 'BATTLE',
      domain: 'MILITARY',
    })

    expect(mockSyncEventSides).toHaveBeenCalledTimes(1)
    expect(mockAddEventSideUnit).toHaveBeenNthCalledWith(
      1,
      'evt-sevastopol',
      'side-axis',
      {
        militaryUnitId: 'unit-luftwaffe',
        role: 'SUPPORTING',
        note: '제8항공군단 근접 항공지원',
      },
    )
    expect(mockAddEventSideUnit).toHaveBeenNthCalledWith(
      2,
      'evt-sevastopol',
      'side-soviet',
      {
        militaryUnitId: 'unit-black-sea',
        role: 'DEFENSE',
        note: '세바스토폴 해상 보급',
      },
    )
    expect(result.warnings).toEqual([])
    expect(result.done).toEqual(
      expect.arrayContaining(['투입 부대 루프트바페', '투입 부대 흑해 함대']),
    )
  })
})
