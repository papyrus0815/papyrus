import { BadRequestException } from '@nestjs/common'

import { AiFormAssistService } from './ai-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

describe('AiFormAssistService.assistTenureForm', () => {
  const createMocks = (options?: {
    geminiConfigured?: boolean
    geminiJsonText?: string
  }) => {
    const prisma = {
      country: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'mod-kr',
            name: '대한민국',
            fullName: '대한민국',
            localName: '대한민국',
          },
          {
            id: 'mod-us',
            name: '미국',
            fullName: '미합중국',
            localName: 'United States',
          },
        ]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'hist-joseon',
            name: '조선',
            enName: 'Joseon',
            startEra: 'AD',
            startYear: 1392,
            endEra: 'AD',
            endYear: 1897,
          },
        ]),
        findUnique: jest.fn().mockResolvedValue({ name: '조선' }),
      },
      person: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p-sejong',
          name: '도',
          surname: '이',
          middleName: null,
          originalName: '李祹',
          nameDisplayOrder: 'korean',
          birthEra: 'AD',
          birthDate: new Date(Date.UTC(1397, 4, 15)),
          deathEra: 'AD',
          deathDate: new Date(Date.UTC(1450, 2, 30)),
          isAlive: false,
          countryId: null,
          historicalCountryId: 'hist-joseon',
          country: null,
          historicalCountry: { name: '조선' },
          dynasty: { name: '전주 이씨' },
          GovernmentTenures: [],
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      governmentPositionDefinition: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'def-king',
            title: '국왕',
            titleEn: 'King',
            titleLocal: null,
            positionType: 'HEAD_OF_STATE',
            isMonarchical: true,
            isGeneric: false,
            administrationDepartmentId: null,
            militaryUnitId: null,
            scopes: [],
          },
          {
            id: 'def-president',
            title: '대통령',
            titleEn: 'President',
            titleLocal: null,
            positionType: 'HEAD_OF_STATE',
            isMonarchical: false,
            isGeneric: false,
            administrationDepartmentId: null,
            militaryUnitId: null,
            scopes: [],
          },
          {
            id: 'def-samdo',
            title: '삼도수군통제사',
            titleEn: 'Commander of the Naval Forces of Three Provinces',
            titleLocal: '三道水軍統制使',
            positionType: 'MILITARY_COMMANDER',
            isMonarchical: false,
            isGeneric: false,
            administrationDepartmentId: null,
            militaryUnitId: 'unit-samdo',
            scopes: [{ countryId: null, historicalCountryId: 'hist-joseon' }],
          },
        ]),
      },
      administrationDepartment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'dept-byeongjo',
            name: '병조',
            nameLocal: '兵曹',
            nameEn: 'Ministry of Military Affairs',
            abbreviation: null,
          },
        ]),
      },
      militaryUnit: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'unit-samdo',
            name: '삼도수군통제영',
            nameLocal: '三道水軍統制營',
            nameEn: null,
            abbreviation: '통제영',
          },
        ]),
      },
      politicalParty: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'party-dem',
            name: '민주당',
            shortName: '민주당',
            localName: 'Democratic Party',
          },
        ]),
      },
      chamber: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      cabinet: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cab-1',
            name: '루스벨트 내각',
            startEra: 'AD',
            startYear: 1933,
            endEra: 'AD',
            endYear: 1945,
          },
        ]),
      },
      event: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ev-abdication-1418',
            title: '태종의 양위와 세종 즉위',
            startEra: 'AD',
            startDate: new Date(Date.UTC(1418, 7, 10)),
          },
        ]),
      },
      aiAuditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    }

    const geminiClient = {
      isConfigured: jest
        .fn()
        .mockReturnValue(options?.geminiConfigured ?? true),
      generateTextOrJson: jest.fn().mockResolvedValue({
        text: options?.geminiJsonText ?? '{}',
        modelName: 'gemini-3-flash-preview',
        fallbackNotice: null,
      }),
    }

    const securityAudit = new AiSecurityAuditService(prisma as never)
    const vectorService = {}

    const service = new AiFormAssistService(
      prisma as never,
      geminiClient as never,
      vectorService as never,
      securityAudit,
    )

    return { service, prisma, geminiClient }
  }

  it('빈 프롬프트이고 인물 정보도 없으면 BadRequestException을 던진다', async () => {
    const { service } = createMocks()
    await expect(
      service.assistTenureForm({ promptOrText: '   ' }, 'acc-1'),
    ).rejects.toThrow(BadRequestException)
  })

  it('군주 재위(세종 제4대 국왕) 요청 시 왕호·왕조 서수·즉위 사건을 추출하고 비군주 전용 필드는 비운다', async () => {
    const { service, prisma } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '조선',
        affiliationTrack: 'HEAD',
        isMonarchical: true,
        positionTitle: '국왕',
        positionTitleEn: 'King',
        specificTitle: null,
        positionType: 'HEAD_OF_STATE',
        rankTitle: '정1품', // 군주 재위이므로 자동 제거되어야 함
        departmentName: '병조', // 군주 재위이므로 자동 제거되어야 함
        militaryUnitName: null,
        partyName: null,
        chamberName: null,
        cabinetName: null,
        accessionEventHint: '태종의 양위와 세종 즉위',
        startEra: 'AD',
        startYear: 1418,
        startMonth: 8,
        startDay: 10,
        isOngoing: false,
        endEra: 'AD',
        endYear: 1450,
        endMonth: 2,
        endDay: 17,
        ordinal: 4,
        subTermNumber: null,
        regnalName: '세종',
        dynastyOrdinal: 4,
        appointmentMethod: 'HEREDITARY',
        appointmentDetail: '태종의 선위를 받아 경복궁 근정전에서 조선 제4대 국왕으로 즉위하였다.',
        endReason: 'DEATH_IN_OFFICE',
        endReasonDetail: '재위 32년 만에 영응대군 저택에서 승하하였다.',
        notes: '훈민정음 창제와 집현전 학문 진흥을 이끈 성군.',
      }),
    })

    const res = await service.assistTenureForm(
      {
        promptOrText: '조선 제4대 국왕 세종 재위 (1418~1450)',
        personId: 'p-sejong',
        monarchicalHint: true,
      },
      'acc-1',
    )

    expect(res.matchedHistoricalCountryId).toBe('hist-joseon')
    expect(res.isMonarchical).toBe(true)
    expect(res.affiliationTrack).toBe('HEAD')
    expect(res.matchedPositionDefinition?.id).toBe('def-king')
    expect(res.customTitle).toBeNull()
    expect(res.regnalName).toBe('세종')
    expect(res.ordinal).toBe(4)
    expect(res.dynastyOrdinal).toBe(4)
    expect(res.rankTitle).toBeNull()
    expect(res.matchedDepartmentId).toBeNull()
    expect(res.matchedCabinetId).toBeNull()
    expect(res.matchedAccessionEvent).toEqual({
      id: 'ev-abdication-1418',
      title: '태종의 양위와 세종 즉위',
    })
    expect(res.start).toEqual({ era: 'AD', year: 1418, month: 8, day: 10 })
    expect(res.end).toEqual({ era: 'AD', year: 1450, month: 2, day: 17 })
    expect(res.appointmentMethod).toBe('HEREDITARY')
    expect(res.endReason).toBe('DEATH_IN_OFFICE')
    expect(prisma.aiAuditLog.create).toHaveBeenCalledTimes(1)
  })

  it('공직·군직 재임 시 직위 정의와 사령부·정당을 매칭하고, 수반(HEAD_OF_STATE)은 내각 연결을 차단하며 종료일 역전을 방어한다', async () => {
    const { service: headService } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '미국',
        affiliationTrack: 'HEAD',
        isMonarchical: false,
        positionTitle: '대통령',
        positionTitleEn: 'President',
        specificTitle: null,
        positionType: 'HEAD_OF_STATE',
        rankTitle: null,
        departmentName: null,
        militaryUnitName: null,
        partyName: '민주당',
        chamberName: null,
        cabinetName: '루스벨트 내각',
        accessionEventHint: null,
        startEra: 'AD',
        startYear: 1933,
        startMonth: 3,
        startDay: 4,
        isOngoing: false,
        endEra: 'AD',
        endYear: 1930, // 시작일보다 이른 역전 날짜 -> 자동 무효화되어야 함
        endMonth: 1,
        endDay: 1,
        ordinal: 32,
        subTermNumber: 1,
        regnalName: '루스벨트왕', // 비군주이므로 null 처리되어야 함
        dynastyOrdinal: 1,
        appointmentMethod: 'INDIRECT_ELECTION',
        appointmentDetail: '1932년 미국 대통령 선거인단 투표 승리로 취임하였다.',
        endReason: 'DEATH_IN_OFFICE',
        endReasonDetail: '재임 중 뇌출혈로 사망하였다.',
        notes: '뉴딜 정책 추진 및 제2차 세계 대전 전시 지도.',
      }),
    })

    const headRes = await headService.assistTenureForm(
      { promptOrText: '프랭클린 루스벨트 미국 제32대 대통령' },
      'acc-1',
    )

    expect(headRes.matchedCountryId).toBe('mod-us')
    expect(headRes.isMonarchical).toBe(false)
    expect(headRes.matchedPositionDefinition?.id).toBe('def-president')
    expect(headRes.matchedPartyId).toBe('party-dem')
    // HEAD_OF_STATE는 백엔드 400 방지를 위해 cabinetId가 반드시 null
    expect(headRes.matchedCabinetId).toBeNull()
    expect(headRes.regnalName).toBeNull()
    expect(headRes.dynastyOrdinal).toBeNull()
    // 역전된 종료일 자동 제거 검증
    expect(headRes.end.year).toBeNull()

    // 군직(삼도수군통제사) 매칭 시 정의에 연결된 삼도수군통제영 부대가 자동 연결되는지 검증
    const { service: milService } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '조선',
        affiliationTrack: 'MILITARY',
        isMonarchical: false,
        positionTitle: '삼도수군통제사',
        positionTitleEn: null,
        specificTitle: null,
        positionType: 'MILITARY_COMMANDER',
        rankTitle: '정2품',
        departmentName: null,
        militaryUnitName: '삼도수군통제영',
        partyName: null,
        chamberName: null,
        cabinetName: null,
        accessionEventHint: null,
        startEra: 'AD',
        startYear: 1593,
        startMonth: 8,
        startDay: null,
        isOngoing: false,
        endEra: 'AD',
        endYear: 1597,
        endMonth: 2,
        endDay: null,
        ordinal: 1,
        subTermNumber: null,
        regnalName: null,
        dynastyOrdinal: null,
        appointmentMethod: 'APPOINTMENT',
        appointmentDetail: '전라좌수사 겸 초대 삼도수군통제사로 제수되었다.',
        endReason: 'REMOVAL',
        endReasonDetail: '모함으로 파직되어 백의종군하였다.',
        notes: '한산도 본영 설치.',
      }),
    })

    const milRes = await milService.assistTenureForm(
      { promptOrText: '이순신 초대 삼도수군통제사 (1593~1597)' },
      'acc-1',
    )

    expect(milRes.affiliationTrack).toBe('MILITARY')
    expect(milRes.matchedPositionDefinition?.id).toBe('def-samdo')
    expect(milRes.matchedMilitaryUnitId).toBe('unit-samdo')
    expect(milRes.rankTitle).toBe('정2품')
  })

  it('시작·종료일을 문자열(YYYY-MM-DD)로 받고, 폭주한 숫자 날짜는 버리며, 스키마·지시문도 문자열 날짜를 요구한다', async () => {
    const { service, geminiClient } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '조선',
        affiliationTrack: 'HEAD',
        isMonarchical: true,
        positionTitle: '국왕',
        positionType: 'HEAD_OF_STATE',
        startEra: 'AD',
        startDate: '1418-08-10',
        isOngoing: false,
        endEra: 'AD',
        endDate: '14500217000000000000',
        regnalName: '세종',
      }),
    })

    const res = await service.assistTenureForm(
      { promptOrText: '세종 조선 국왕', personName: '세종' },
      'acc-1',
    )

    expect(res.start).toEqual({ era: 'AD', year: 1418, month: 8, day: 10 })
    expect(res.end.year).toBeNull()

    const call = geminiClient.generateTextOrJson.mock.calls[0][0]
    const schema = call.responseJsonSchema as {
      properties: Record<string, unknown>
      required: string[]
    }
    expect(schema.properties).toHaveProperty('startDate')
    expect(schema.properties).not.toHaveProperty('startYear')
    expect(schema.required).toEqual(
      expect.arrayContaining(['startDate', 'endDate', 'partyName', 'notes']),
    )
    expect(call.systemInstruction).toContain('"YYYY-MM-DD"')
  })

  it('정당이 이전 국가로 등록돼 있어도(영국 보수당 → 연합왕국) 이름이 정확히 같은 정당이 하나뿐이면 잇는다', async () => {
    const { service, prisma } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '미국',
        affiliationTrack: 'HEAD',
        isMonarchical: false,
        positionTitle: '대통령',
        positionType: 'HEAD_OF_STATE',
        partyName: '휘그당',
        startEra: 'AD',
        startDate: '1841-03-04',
        isOngoing: false,
        endEra: 'AD',
        endDate: '1841-04-04',
      }),
    })
    // 국가 범위 조회(where.countryId)는 비고, 이름 정확 일치 조회(where.OR)만 휘그당을 찾는다
    prisma.politicalParty.findMany.mockImplementation(
      async (args: { where?: { OR?: unknown } }) =>
        args?.where?.OR ? [{ id: 'party-whig', name: '휘그당' }] : [],
    )

    const res = await service.assistTenureForm(
      { promptOrText: '윌리엄 헨리 해리슨 대통령', personName: '윌리엄 헨리 해리슨' },
      'acc-1',
    )

    expect(res.matchedPartyId).toBe('party-whig')
    expect(res.matchedPartyName).toBe('휘그당')
  })

  it('사용자가 고른 국가는 AI가 다른 국가를 골라도 유지하고, 버린 판단을 진단 메시지로 알린다', async () => {
    const { service, prisma } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '미국',
        affiliationTrack: 'HEAD',
        isMonarchical: true,
        positionTitle: '국왕',
        positionType: 'HEAD_OF_STATE',
        startEra: 'AD',
        startDate: '1418-08-10',
        isOngoing: false,
        endEra: 'AD',
        endDate: '1450-03-30',
      }),
    })
    prisma.historicalCountry.findUnique.mockResolvedValue({ name: '조선' })

    const res = await service.assistTenureForm(
      {
        promptOrText: '세종 조선 국왕',
        personName: '세종',
        historicalCountryId: 'hist-joseon',
        monarchicalHint: true,
      },
      'acc-1',
    )

    expect(res.matchedHistoricalCountryId).toBe('hist-joseon')
    expect(res.matchedCountryId).toBeNull()
    expect((res.diagnostics ?? []).join(' ')).toContain("AI는 이 재임을 '미국'")
  })

  it('기관 이름이 길게 붙은 직함(관영 야하타 제철소 장관)은 내각 "장관" 정의에 붙이지 않고, 나라 이름만 붙은 직함은 붙인다', async () => {
    const minister = {
      id: 'def-minister',
      title: '장관',
      titleEn: 'Minister',
      titleLocal: null,
      positionType: 'CABINET_MINISTER',
      isMonarchical: false,
      isGeneric: false,
      administrationDepartmentId: null,
      militaryUnitId: null,
      scopes: [],
    }
    const run = async (positionTitle: string) => {
      const { service, prisma } = createMocks({
        geminiConfigured: true,
        geminiJsonText: JSON.stringify({
          countryName: '대한민국',
          affiliationTrack: 'EXECUTIVE',
          isMonarchical: false,
          positionTitle,
          positionType: 'OTHER',
          startEra: 'AD',
          startDate: '1897',
          isOngoing: false,
          endEra: 'AD',
          endDate: '1902',
        }),
      })
      prisma.governmentPositionDefinition.findMany.mockResolvedValue([minister])
      return service.assistTenureForm({ promptOrText: positionTitle }, 'acc-1')
    }

    expect((await run('관영 야하타 제철소 장관')).matchedPositionDefinition).toBeNull()
    expect((await run('한국 장관')).matchedPositionDefinition?.id).toBe('def-minister')
  })

  it('부처 소속 직위(조선총독부 정무총감)는 범용 "총독"보다 앞세우고, 모델에게도 그 나라 기관별 직위를 보여 준다', async () => {
    const definitions = [
      {
        id: 'def-governor',
        title: '총독',
        titleEn: 'Governor-General',
        titleLocal: null,
        positionType: 'LOCAL_GOVERNMENT',
        isMonarchical: false,
        isGeneric: false,
        administrationDepartmentId: null,
        militaryUnitId: null,
        scopes: [],
      },
      {
        id: 'def-chosen-governor',
        title: '조선총독',
        titleEn: 'Governor-General of Korea',
        titleLocal: '朝鮮總督',
        positionType: 'LOCAL_GOVERNMENT',
        isMonarchical: false,
        isGeneric: false,
        administrationDepartmentId: 'dept-chosen',
        militaryUnitId: null,
        scopes: [{ countryId: null, historicalCountryId: 'hist-japan' }],
      },
      {
        id: 'def-seimu',
        title: '정무총감',
        titleEn: 'Administrative Superintendent',
        titleLocal: '政務總監',
        positionType: 'SPECIAL_POSITION',
        isMonarchical: false,
        isGeneric: false,
        administrationDepartmentId: 'dept-chosen',
        militaryUnitId: null,
        scopes: [{ countryId: null, historicalCountryId: 'hist-japan' }],
      },
    ]
    const { service, prisma, geminiClient } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        countryName: '일본 제국',
        affiliationTrack: 'OTHER',
        isMonarchical: false,
        positionTitle: '총독',
        specificTitle: '조선총독부 정무총감',
        positionType: 'LOCAL_GOVERNMENT',
        departmentName: '조선총독부',
        startEra: 'AD',
        startDate: '1910-10-01',
        isOngoing: false,
        endEra: 'AD',
        endDate: '1919-08-12',
      }),
    })
    prisma.historicalCountry.findMany.mockResolvedValue([
      {
        id: 'hist-japan',
        name: '일본 제국',
        enName: 'Empire of Japan',
        startEra: 'AD',
        startYear: 1868,
        endEra: 'AD',
        endYear: 1947,
      },
    ])
    prisma.historicalCountry.findUnique.mockResolvedValue({ name: '일본 제국' })
    prisma.administrationDepartment.findMany.mockResolvedValue([
      {
        id: 'dept-chosen',
        name: '조선총독부',
        nameLocal: '朝鮮總督府',
        nameEn: 'Government-General of Korea',
        abbreviation: null,
      },
    ])
    // 나라별 직위 목록 조회(기관 이름을 함께 읽는다)와 매칭 후보 조회를 구분해 돌려준다
    prisma.governmentPositionDefinition.findMany.mockImplementation(
      async (args: { select?: { administrationDepartment?: unknown } }) =>
        args?.select?.administrationDepartment
          ? [
              { title: '조선총독', administrationDepartment: { name: '조선총독부' }, militaryUnit: null },
              { title: '정무총감', administrationDepartment: { name: '조선총독부' }, militaryUnit: null },
            ]
          : definitions,
    )

    const res = await service.assistTenureForm(
      {
        promptOrText: '야마가타 이사부로',
        personName: '야마가타 이사부로',
        historicalCountryId: 'hist-japan',
        monarchicalHint: false,
      },
      'acc-1',
    )

    expect(res.matchedPositionDefinition?.id).toBe('def-seimu')
    expect(res.positionType).toBe('SPECIAL_POSITION')
    expect(res.matchedDepartmentId).toBe('dept-chosen')
    expect(res.affiliationTrack).toBe('DEPARTMENT')
    // '조선총독부 정무총감'은 부처 + 직위 이름뿐이라 구체 직함으로 따로 남기지 않는다
    expect(res.customTitle).toBeNull()

    const promptText = JSON.stringify(geminiClient.generateTextOrJson.mock.calls[0])
    expect(promptText).toContain('조선총독부: 조선총독, 정무총감')
  })

  it('Gemini 미설정 시에도 정규식 폴백으로 연도·대수·직위를 안전하게 추출한다', async () => {
    const { service } = createMocks({ geminiConfigured: false })

    const res = await service.assistTenureForm(
      {
        promptOrText: '조선 제1대 삼도수군통제사 (1593 ~ 1597)',
      },
      'acc-1',
    )

    expect(res.modelName).toBe('papyrus-tenure-assist-fallback')
    expect(res.matchedPositionDefinition?.id).toBe('def-samdo')
    expect(res.ordinal).toBe(1)
    expect(res.start.year).toBe(1593)
    expect(res.end.year).toBe(1597)
  })
})
