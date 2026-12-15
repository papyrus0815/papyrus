import { NotFoundException } from '@nestjs/common'

import { AiEventGapFillService } from './ai-event-gap-fill.service'

const EVENT_ID = 'event-1'

function baseEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: EVENT_ID,
    title: '강화도 조약',
    subtitle: null,
    domain: 'DIPLOMACY',
    type: 'TREATY',
    sides: [],
    departmentRelations: [],
    description: '<p>조선과 일본이 맺은 조약.</p>',
    background: null,
    aftermath: null,
    location: null,
    keywords: ['개항'],
    parentEventId: null,
    startEra: 'AD',
    startYear: 1876,
    startMonth: 2,
    startDay: 27,
    endEra: null,
    endYear: null,
    endMonth: null,
    endDay: null,
    eventSections: [{ title: '체결 과정', content: '<p>운요호 사건 뒤 협상.</p>' }],
    countryRelations: [
      {
        countryId: null,
        historicalCountryId: 'hc-joseon',
        country: null,
        historicalCountry: { name: '조선' },
      },
    ],
    persons: [{ personId: 'p-sinheon', person: { name: '신헌' } }],
    organizationRelations: [{ organizationId: 'org-old' }],
    relatedEvents: [{ relatedEventId: 'ev-unyo' }],
    relatedByEvents: [],
    ...overrides,
  }
}

function baseDraft(overrides: Record<string, unknown> = {}) {
  return {
    title: '강화도 조약',
    subtitle: '조일수호조규',
    domain: 'DIPLOMACY',
    eventType: 'TREATY',
    kind: 'SINGLE',
    startDate: '1876-02-27',
    startDatePrecision: 'day',
    endDate: null,
    endDatePrecision: 'day',
    location: '강화부 연무당',
    locationLatitude: 37.74,
    locationLongitude: 126.49,
    locationNote: '인천광역시 강화군',
    description: '설명',
    keywords: ['개 항', '불평등 조약', '불평등조약', '조일수호조규', '강화도 조약', '조선'],
    participants: [
      {
        name: '조선',
        role: 'TARGET',
        roleDescription: null,
        matchedCountryId: null,
        matchedHistoricalCountryId: 'hc-joseon',
      },
      {
        name: '일본 제국',
        role: 'INITIATOR',
        roleDescription: '개항 요구',
        matchedCountryId: null,
        matchedHistoricalCountryId: 'hc-japan',
      },
      {
        name: '미등록국',
        role: 'PARTICIPANT',
        roleDescription: null,
        matchedCountryId: null,
        matchedHistoricalCountryId: null,
        possibleMatches: [
          { id: 'hc-other', name: '비슷한 나라', isHistorical: true, periodLabel: null },
        ],
      },
      // 표기만 다른 조선 — 후보가 이미 참여국이라 뺀다
      {
        name: '조선 왕조',
        role: 'TARGET',
        roleDescription: null,
        matchedCountryId: null,
        matchedHistoricalCountryId: null,
        possibleMatches: [
          { id: 'hc-joseon', name: '조선', isHistorical: true, periodLabel: null },
        ],
      },
      // 이미 이어진 나라와 띄어쓰기만 다른 이름도 뺀다
      {
        name: '조 선',
        role: 'TARGET',
        roleDescription: null,
        matchedCountryId: null,
        matchedHistoricalCountryId: null,
      },
    ],
    sides: { sideAName: null, sideBName: null, sideAOutcome: null, sideBOutcome: null },
    persons: [
      { personId: 'p-sinheon', name: '신헌', role: '협상 대표', side: null, isPowerHolder: false, countryId: null, historicalCountryId: null },
      { personId: 'p-kuroda', name: '구로다 기요타카', role: '협상 대표', side: null, isPowerHolder: false, countryId: null, historicalCountryId: null },
    ],
    unmatchedPersons: [
      { name: '신 헌', role: null, side: null, isPowerHolder: false },
      { name: '윤자승', role: '부관', side: null, isPowerHolder: false, possibleMatches: [] },
      {
        name: '신헌(申櫶)',
        role: null,
        side: null,
        isPowerHolder: false,
        possibleMatches: [{ personId: 'p-sinheon', name: '신헌', originalName: null, lifeLabel: null, countryId: null, historicalCountryId: null }],
      },
    ],
    treaty: { mode: 'none' },
    organizations: [
      { id: 'org-old', name: '옛 조직', role: 'PARTICIPANT', side: null, isPoliticalParty: false },
      { id: 'org-new', name: '새 조직', role: 'PARTICIPANT', side: null, isPoliticalParty: false },
    ],
    parentEvent: { id: 'ev-opening', title: '조선의 개항' },
    relatedEvents: [
      { relatedEventId: 'ev-unyo', title: '운요호 사건', startYear: 1875, relationType: 'LED_TO', direction: 'incoming', description: '' },
      { relatedEventId: EVENT_ID, title: '강화도 조약', startYear: 1876, relationType: 'RELATED', direction: 'outgoing', description: '' },
      { relatedEventId: 'ev-opening', title: '조선의 개항', startYear: 1876, relationType: 'RELATED', direction: 'outgoing', description: '' },
      { relatedEventId: 'ev-imo', title: '임오군란', startYear: 1882, relationType: 'LED_TO', direction: 'outgoing', description: '' },
    ],
    modelName: 'gemini-3-flash-preview',
    fallbackNotice: null,
    errorDetail: null,
    latencyMs: 10,
    ...overrides,
  }
}

function createService(
  event: Record<string, unknown> | null,
  draft: Record<string, unknown> = baseDraft(),
) {
  const prisma = { event: { findFirst: jest.fn().mockResolvedValue(event) } }
  const formAssist = { assistEventForm: jest.fn().mockResolvedValue(draft) }
  const service = new AiEventGapFillService(prisma as never, formAssist as never)
  return { service, prisma, formAssist }
}

describe('AiEventGapFillService.fillEventGaps', () => {
  it('없는 사건이면 404', async () => {
    const { service } = createService(null)
    await expect(
      service.fillEventGaps({ eventId: 'nope' }, 'acc-1'),
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('지금 기록(시기·이미 이어진 나라·인물·단락)을 등록 AI 원문으로 넘긴다', async () => {
    const { service, formAssist } = createService(baseEvent())
    await service.fillEventGaps(
      { eventId: EVENT_ID, extraText: '조일수호조규 12관', preferredModel: 'm' },
      'acc-1',
    )
    const [request, actor] = formAssist.assistEventForm.mock.calls[0]
    expect(actor).toBe('acc-1')
    expect(request.currentTitle).toBe('강화도 조약')
    expect(request.currentDomain).toBe('DIPLOMACY')
    expect(request.preferredModel).toBe('m')
    expect(request.promptOrText).toContain('시기: 1876년 2월 27일')
    expect(request.promptOrText).toContain('이미 이어진 참여국: 조선')
    expect(request.promptOrText).toContain('이미 이어진 인물: 신헌')
    expect(request.promptOrText).toContain('## 체결 과정\n운요호 사건 뒤 협상.')
    expect(request.promptOrText).toContain('조일수호조규 12관')
    expect(request.promptOrText).not.toContain('<p>')
  })

  it('이미 있는 것은 빼고 빈 칸·새 연결만 돌려준다', async () => {
    const { service } = createService(baseEvent())
    const result = await service.fillEventGaps({ eventId: EVENT_ID }, 'acc-1')

    expect(result.subtitle).toBe('조일수호조규')
    expect(result.location).toEqual({
      location: '강화부 연무당',
      locationNote: '인천광역시 강화군',
      latitude: 37.74,
      longitude: 126.49,
    })
    // 띄어쓰기만 다른 기존 키워드·AI 안의 중복·제목·이어진 참여국 이름은 뺀다
    expect(result.keywords).toEqual(['불평등 조약', '조일수호조규'])
    // 이미 참여국인 조선은 빼고, DB와 못 맞춘 나라는 따로 넘긴다
    expect(result.participants.map((item) => item.name)).toEqual(['일본 제국'])
    expect(result.unmatchedParticipants.map((item) => item.name)).toEqual(['미등록국'])
    expect(result.unmatchedParticipants[0].possibleMatches?.[0].id).toBe('hc-other')
    expect(result.persons.map((item) => item.personId)).toEqual(['p-kuroda'])
    // 이미 이어진 인물의 다른 표기(띄어쓰기·후보 일치)는 뺀다
    expect(result.unmatchedPersons.map((item) => item.name)).toEqual(['윤자승'])
    expect(result.organizations.map((item) => item.id)).toEqual(['org-new'])
    expect(result.parentEvent).toEqual({ id: 'ev-opening', title: '조선의 개항' })
    // 이미 관계가 있는 사건·자기 자신·상위로 제안한 사건은 뺀다
    expect(result.relatedEvents.map((item) => item.relatedEventId)).toEqual(['ev-imo'])
    expect(result.isEmpty).toBe(false)
  })

  it('이미 채워진 부제·장소·상위 사건은 제안하지 않는다', async () => {
    const { service } = createService(
      baseEvent({
        subtitle: '조일수호조규',
        location: '강화도',
        parentEventId: 'ev-parent',
      }),
    )
    const result = await service.fillEventGaps({ eventId: EVENT_ID }, 'acc-1')
    expect(result.subtitle).toBeNull()
    expect(result.location).toBeNull()
    expect(result.parentEvent).toBeNull()
  })

  it('채울 것이 없으면 isEmpty', async () => {
    const { service } = createService(
      baseEvent({ subtitle: '부제', location: '강화도', parentEventId: 'ev-parent' }),
      baseDraft({
        keywords: ['개항'],
        participants: [],
        persons: [],
        unmatchedPersons: [],
        organizations: [],
        relatedEvents: [],
      }),
    )
    const result = await service.fillEventGaps({ eventId: EVENT_ID }, 'acc-1')
    expect(result.isEmpty).toBe(true)
  })

  it('AI 오류는 그대로 알린다', async () => {
    const { service } = createService(
      baseEvent(),
      baseDraft({ errorDetail: 'AI 모델이 설정되지 않았습니다.', keywords: [] }),
    )
    const result = await service.fillEventGaps({ eventId: EVENT_ID }, 'acc-1')
    expect(result.errorDetail).toBe('AI 모델이 설정되지 않았습니다.')
  })

  it('진영이 없고 ATTACK으로 잘못 등록된 군사 공습 사건에 BATTLE 세부 분류·대립 진영·미등록 군부대를 제안한다', async () => {
    const { service } = createService(
      baseEvent({
        title: '세바스토폴 항구 기뢰 투하 및 공습',
        domain: 'MILITARY',
        type: 'ATTACK',
        subtitle: '바르바로사 개전 첫날 흑해 공습',
        location: '세바스토폴',
        parentEventId: 'ev-barbarossa',
        sides: [],
      }),
      baseDraft({
        title: '세바스토폴 항구 기뢰 투하 및 공습',
        domain: 'MILITARY',
        eventType: 'BATTLE',
        keywords: [],
        participants: [],
        sides: {
          sideAName: '나치 독일 공군',
          sideBName: '소련 흑해 함대 및 방공군',
          sideAOutcome: 'INCONCLUSIVE',
          sideBOutcome: 'INCONCLUSIVE',
        },
        persons: [],
        unmatchedPersons: [],
        organizations: [],
        unmatchedOrganizations: [],
        militaryUnits: [],
        unmatchedMilitaryUnits: [
          {
            name: '제4항공함대',
            originalName: 'Luftflotte 4',
            unitType: 'FLEET',
            branch: 'AIR_FORCE',
            role: 'MAIN_EFFORT',
            side: 'A',
            countryName: '나치 독일',
            matchedCountryId: null,
            matchedHistoricalCountryId: 'hc-nazi',
            commanderName: '알렉산더 뢰어',
            matchedCommanderId: null,
            parentUnitName: '루프트바페',
            matchedParentUnitId: null,
          },
        ],
        parentEvent: null,
        relatedEvents: [],
      }),
    )

    const result = await service.fillEventGaps({ eventId: EVENT_ID }, 'acc-1')
    expect(result.suggestedEventType).toBe('BATTLE')
    expect(result.sides).toEqual({
      sideAName: '나치 독일 공군',
      sideBName: '소련 흑해 함대 및 방공군',
      sideAOutcome: 'INCONCLUSIVE',
      sideBOutcome: 'INCONCLUSIVE',
    })
    expect(result.unmatchedMilitaryUnits).toHaveLength(1)
    expect(result.unmatchedMilitaryUnits?.[0]?.name).toBe('제4항공함대')
    expect(result.isEmpty).toBe(false)
  })
})
