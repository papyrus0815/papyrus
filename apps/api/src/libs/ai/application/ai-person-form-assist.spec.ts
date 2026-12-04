import { BadRequestException } from '@nestjs/common'

import { AiFormAssistService } from './ai-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

describe('AiFormAssistService.assistPersonForm', () => {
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
            id: 'mod-fr',
            name: '프랑스',
            fullName: '프랑스 공화국',
            localName: 'France',
          },
          {
            id: 'mod-es',
            name: '스페인',
            fullName: '스페인 왕국',
            localName: 'España',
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
          {
            id: 'hist-fr1',
            name: '프랑스 제1제국',
            enName: 'First French Empire',
            startEra: 'AD',
            startYear: 1804,
            endEra: 'AD',
            endYear: 1815,
          },
          {
            id: 'hist-es-nl',
            name: '스페인령 네덜란드',
            enName: 'Spanish Netherlands',
            startEra: 'AD',
            startYear: 1581,
            endEra: 'AD',
            endYear: 1714,
          },
          {
            id: 'hist-es-1975',
            name: '스페인 왕국',
            enName: 'Kingdom of Spain',
            startEra: 'AD',
            startYear: 1975,
            endEra: null,
            endYear: null,
          },
          {
            id: 'hist-castile',
            name: '카스티야 왕국',
            enName: 'Kingdom of Castile',
            startEra: 'AD',
            startYear: 1230,
            endEra: 'AD',
            endYear: 1715,
          },
        ]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      dynasty: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'dyn-deoksu-yi',
            name: '덕수 이씨',
            originPlace: '덕수',
            startEra: 'AD',
            startYear: 1200,
            endEra: null,
            endYear: null,
          },
          {
            id: 'dyn-arpad',
            name: '아르파트',
            originPlace: '헝가리',
            startEra: null,
            startYear: null,
            endEra: null,
            endYear: null,
          },
          {
            id: 'dyn-habsburg',
            name: '합스부르크 가문',
            originPlace: '아르가우',
            startEra: 'AD',
            startYear: 1020,
            endEra: null,
            endYear: null,
          },
        ]),
      },
      religion: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'rel-confucianism', name: '유교' },
          { id: 'rel-christianity', name: '기독교' },
        ]),
      },
      place: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'place-hanseong',
            name: '서울 인현동',
            localName: '한성부 건천동',
            modernAddress: '서울특별시 중구 인현동',
            latitude: 37.5642,
            longitude: 126.9942,
            legacyCityId: null,
            administrativeDivisionId: null,
            names: [{ name: '한성부 건천동' }],
          },
        ]),
      },
      person: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p-father-valid',
            name: '정',
            middleName: null,
            surname: '이',
            originalName: '李貞',
            nameDisplayOrder: 'korean',
            gender: 'MALE',
            birthEra: 'AD',
            birthDate: new Date(Date.UTC(1511, 6, 5)),
            deathEra: 'AD',
            deathDate: new Date(Date.UTC(1583, 10, 15)),
            floruitEra: null,
            floruitStartYear: null,
            floruitEndYear: null,
            dynastyId: 'dyn-deoksu-yi',
            countryId: null,
            historicalCountryId: 'hist-joseon',
            fatherId: null,
            motherId: null,
            adoptiveFatherId: null,
            adoptiveMotherId: null,
            nicknames: [],
            GovernmentTenures: [],
          },
          {
            id: 'p-mother-invalid-younger',
            name: '초선',
            middleName: null,
            surname: '변',
            originalName: null,
            nameDisplayOrder: 'korean',
            gender: 'FEMALE',
            birthEra: 'AD',
            birthDate: new Date(Date.UTC(1600, 0, 1)),
            deathEra: 'AD',
            deathDate: new Date(Date.UTC(1650, 0, 1)),
            floruitEra: null,
            floruitStartYear: null,
            floruitEndYear: null,
            dynastyId: null,
            countryId: null,
            historicalCountryId: 'hist-joseon',
            fatherId: null,
            motherId: null,
            adoptiveFatherId: null,
            adoptiveMotherId: null,
            nicknames: [],
            GovernmentTenures: [],
          },
          {
            id: 'p-spouse-valid',
            name: '방씨',
            middleName: null,
            surname: '상주',
            originalName: null,
            nameDisplayOrder: 'korean',
            gender: 'FEMALE',
            birthEra: 'AD',
            birthDate: new Date(Date.UTC(1547, 0, 1)),
            deathEra: 'AD',
            deathDate: new Date(Date.UTC(1618, 0, 1)),
            floruitEra: null,
            floruitStartYear: null,
            floruitEndYear: null,
            dynastyId: null,
            countryId: null,
            historicalCountryId: 'hist-joseon',
            fatherId: null,
            motherId: null,
            adoptiveFatherId: null,
            adoptiveMotherId: null,
            nicknames: [{ nickname: '정경부인 상주 방씨' }],
            GovernmentTenures: [],
          },
        ]),
      },
      aiAuditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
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
            id: 'def-pm',
            title: '총리',
            titleEn: 'Prime Minister',
            titleLocal: null,
            positionType: 'HEAD_OF_GOVERNMENT',
            isMonarchical: false,
            isGeneric: false,
            administrationDepartmentId: null,
            militaryUnitId: null,
            scopes: [],
          },
        ]),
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

    const vectorService = {}
    const securityAudit = new AiSecurityAuditService(prisma as never)

    const service = new AiFormAssistService(
      prisma as never,
      geminiClient as never,
      vectorService as never,
      securityAudit,
    )

    return { service, prisma, geminiClient }
  }

  it('입력이 비어 있으면 BadRequestException을 던진다', async () => {
    const { service } = createMocks()
    await expect(
      service.assistPersonForm({ promptOrText: '   ' }, 'acc-1'),
    ).rejects.toThrow(BadRequestException)
  })

  it('성명·역사국가·가문·종교·장소·별칭·가족을 추출·매칭하고 시계열 위반 가족 후보는 배제한다', async () => {
    const geminiPayload = JSON.stringify({
      surname: '이',
      name: '순신',
      middleName: null,
      nameDisplayOrder: 'korean',
      originalName: '李舜臣',
      surnameMeaning: '李 = 오얏 이',
      nameMeaning: '舜 = 순임금 순, 臣 = 신하 신',
      gender: 'MALE',
      primaryCountryName: '조선',
      dynastyName: '덕수 이씨 가문',
      religionName: '성리학',
      birthEra: 'AD',
      birthYear: 1545,
      birthMonth: 4,
      birthDay: 28,
      isBirthDateUnknown: false,
      isBirthDateApproximate: false,
      isAlive: false,
      deathEra: 'AD',
      deathYear: 1598,
      deathMonth: 12,
      deathDay: 16,
      deathType: 'BATTLE',
      deathCause: '노량 해전 중 왜군 유탄 피격',
      birthPlaceModern: '서울특별시 중구 인현동',
      birthPlaceHistorical: '한성부 건천동',
      nicknames: [
        { nickname: '여해', type: 'COURTESY_NAME', reason: '자(字)' },
        { nickname: '충무', type: 'POSTHUMOUS_NAME', reason: '인조 대 추증 시호' },
      ],
      fatherName: '이정',
      motherName: '변초선', // 1600년생 동명이인이므로 시계열 검증에서 배제되어야 함
      spouses: [
        {
          name: '상주 방씨',
          marriageStartEra: 'AD',
          marriageStartYear: 1565,
          marriageRank: 'PRIMARY',
          marriageEndReason: 'DEATH',
        },
      ],
      genderBirthOrder: 3,
      influence: 96,
      biography: '조선 중기의 무신으로 임진왜란 당시 삼도수군통제사로서 해전을 승리로 이끌었다.',
      sections: [
        { title: '초기 생애', content: '1545년 한성부 건천동에서 이정의 셋째 아들로 태어났다.' },
      ],
    })

    const { service, prisma } = createMocks({
      geminiConfigured: true,
      geminiJsonText: geminiPayload,
    })

    const res = await service.assistPersonForm(
      { promptOrText: '충무공 이순신 (1545~1598)' },
      'acc-1',
    )

    expect(res.surname).toBe('이')
    expect(res.name).toBe('순신')
    expect(res.nameDisplayOrder).toBe('korean')
    expect(res.originalName).toBe('李舜臣')
    expect(res.gender).toBe('MALE')

    expect(res.matchedHistoricalCountryId).toBe('hist-joseon')
    expect(res.matchedCountryId).toBeNull()
    expect(res.matchedDynastyId).toBe('dyn-deoksu-yi')
    expect(res.matchedReligionId).toBe('rel-confucianism')

    expect(res.birth).toEqual({
      era: 'AD',
      year: 1545,
      month: 4,
      day: 28,
      isUnknown: false,
      isApproximate: false,
    })
    expect(res.death.year).toBe(1598)
    expect(res.deathType).toBe('BATTLE')

    expect(res.birthPlace?.matchedPlaceId).toBe('place-hanseong')
    expect(res.birthPlace?.historicalLabel).toBe('한성부 건천동')

    expect(res.nicknames).toHaveLength(2)
    expect(res.nicknames[0].type).toBe('COURTESY_NAME')

    // 부친(1511년생)은 통과하고 모친 동명이인(1600년생 > 본인 1545년생)은 배제됨
    expect(res.father?.personId).toBe('p-father-valid')
    expect(res.mother).toBeNull()
    expect(res.spouses).toHaveLength(1)
    expect(res.spouses[0].person.personId).toBe('p-spouse-valid')
    expect(res.spouses[0].marriageStart?.year).toBe(1565)
    expect(res.genderBirthOrder).toBe(3)

    expect(prisma.aiAuditLog.create).toHaveBeenCalledTimes(1)
  })

  it('생존 인물(isAlive=true)이면 사망 정보를 강제로 비우고, 연락처 PII는 가명처리하되 대상 인물명은 보존한다', async () => {
    const { service, geminiClient } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        surname: '김',
        name: '현대',
        nameDisplayOrder: 'korean',
        gender: 'MALE',
        primaryCountryName: '대한민국',
        birthEra: 'AD',
        birthYear: 1980,
        isAlive: true,
        deathYear: 2020,
        deathType: 'ILLNESS',
        deathCause: '오류 데이터',
      }),
    })

    const res = await service.assistPersonForm(
      {
        promptOrText: '김현대 (1980년생, 연락처 010-1234-5678)',
      },
      'acc-1',
    )

    const callArg = geminiClient.generateTextOrJson.mock.calls[0][0] as {
      userPrompt: string
    }
    expect(callArg.userPrompt).toContain('김현대')
    expect(callArg.userPrompt).not.toContain('010-1234-5678')

    expect(res.isAlive).toBe(true)
    expect(res.death.year).toBeNull()
    expect(res.deathType).toBeNull()
    expect(res.deathCause).toBeNull()
    expect(res.matchedCountryId).toBe('mod-kr')
  })

  it('Gemini 미설정 시 정규식 폴백으로 생몰 연도와 기본 이름을 추출한다', async () => {
    const { service } = createMocks({ geminiConfigured: false })

    const res = await service.assistPersonForm(
      {
        promptOrText: '나폴레옹 (1769 ~ 1821) 프랑스 황제',
        currentName: '나폴레옹',
      },
      'acc-1',
    )

    expect(res.name).toBe('나폴레옹')
    expect(res.birth.year).toBe(1769)
    expect(res.death.year).toBe(1821)
    expect(res.modelName).toBe('papyrus-person-assist-fallback')
  })

  it('펠리페 4세(1605~1665, 스페인 제국·가톨릭) 입력 시 1975 스페인 왕국이나 스페인령 네덜란드가 아닌 당대 카스티야 왕국 및 기독교·합스부르크 가문을 정확히 매칭한다', async () => {
    const { service } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        surname: null,
        name: '펠리페 4세',
        originalName: 'Felipe IV',
        gender: 'MALE',
        primaryCountryName: '스페인 제국',
        dynastyName: '합스부르크 가문',
        religionName: '가톨릭',
        birthEra: 'AD',
        birthYear: 1605,
        birthMonth: 4,
        birthDay: 8,
        isAlive: false,
        deathEra: 'AD',
        deathYear: 1665,
        deathMonth: 9,
        deathDay: 17,
        nicknames: [{ nickname: '행성왕', type: 'EPITHET', reason: 'El Rey Planeta' }],
      }),
    })

    const res = await service.assistPersonForm(
      { promptOrText: '펠리페 4세', currentName: '펠리페 4세' },
      'acc-1',
    )

    expect(res.name).toBe('펠리페 4세')
    expect(res.surname).toBeNull()
    expect(res.matchedHistoricalCountryId).toBe('hist-castile')
    expect(res.matchedCountryName).toBe('카스티야 왕국')
    expect(res.matchedDynastyId).toBe('dyn-habsburg')
    expect(res.matchedReligionId).toBe('rel-christianity')
    expect(res.nicknames).toHaveLength(1)
    expect(res.errorDetail).toBeNull()
  })

  it('재위·재임 후보를 직위 정의·당대 국가에 맞추고, 국가명을 못 맞춘 후보는 주 국적으로 메우지 않는다', async () => {
    const { service, geminiClient } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        name: '펠리페 4세',
        gender: 'MALE',
        primaryCountryName: '카스티야 왕국',
        birthEra: 'AD',
        birthYear: 1605,
        isAlive: false,
        deathEra: 'AD',
        deathYear: 1665,
        tenures: [
          {
            positionTitle: '국왕',
            positionType: 'HEAD_OF_STATE',
            isMonarchical: true,
            countryName: '카스티야 왕국',
            regnalName: '펠리페 4세',
            ordinal: 4,
            startEra: 'AD',
            startYear: 1621,
            startMonth: 3,
            startDay: 31,
            endEra: 'AD',
            endYear: 1665,
            endMonth: 9,
            endDay: 17,
            appointmentMethod: 'HEREDITARY',
            endReason: 'DEATH_IN_OFFICE',
          },
          {
            positionTitle: '국왕',
            positionType: 'HEAD_OF_STATE',
            isMonarchical: true,
            countryName: '포르투갈 왕국',
            regnalName: '펠리페 3세',
            startEra: 'AD',
            startYear: 1621,
            endEra: 'AD',
            endYear: 1640,
          },
        ],
      }),
    })

    const res = await service.assistPersonForm(
      { promptOrText: '펠리페 4세', currentName: '펠리페 4세' },
      'acc-1',
    )

    const prompt = geminiClient.generateTextOrJson.mock.calls[0][0]
    expect(prompt.systemInstruction).toContain('국왕, 총리')
    expect(res.tenures).toHaveLength(2)
    expect(res.tenures[0]).toMatchObject({
      positionTitle: '국왕',
      isMonarchical: true,
      matchedPositionDefinition: { id: 'def-king', title: '국왕' },
      matchedHistoricalCountryId: 'hist-castile',
      matchedCountryId: null,
      regnalName: '펠리페 4세',
      ordinal: 4,
      start: { era: 'AD', year: 1621, month: 3, day: 31 },
      end: { era: 'AD', year: 1665, month: 9, day: 17 },
      appointmentMethod: 'HEREDITARY',
      endReason: 'DEATH_IN_OFFICE',
    })
    // DB에 없는 포르투갈 왕국 — 주 국적(카스티야)으로 대신하지 않는다
    expect(res.tenures[1]).toMatchObject({
      countryName: '포르투갈 왕국',
      matchedCountryId: null,
      matchedHistoricalCountryId: null,
    })
  })

  it('인간관계 후보: 상대를 생애가 겹치는 인물로 맞추고, 자신·가족은 빼고, 못 찾은 사람은 미등록으로 남긴다', async () => {
    const personRow = (overrides: Record<string, unknown>) => ({
      middleName: null,
      originalName: null,
      nameDisplayOrder: 'korean',
      gender: 'MALE',
      birthEra: 'AD',
      deathEra: 'AD',
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      dynastyId: null,
      countryId: null,
      historicalCountryId: 'hist-joseon',
      fatherId: null,
      motherId: null,
      adoptiveFatherId: null,
      adoptiveMotherId: null,
      nicknames: [],
      GovernmentTenures: [],
      ...overrides,
    })
    const { service, prisma, geminiClient } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        surname: '이',
        name: '순신',
        gender: 'MALE',
        primaryCountryName: '조선',
        birthEra: 'AD',
        birthYear: 1545,
        isAlive: false,
        deathEra: 'AD',
        deathYear: 1598,
        fatherName: '이정',
        relationships: [
          {
            personName: '류성룡',
            relationshipType: 'GENERAL',
            subjectRole: null,
            tags: ['PATRON', 'ally', 'BOGUS', 'PATRON'],
            affinityLevel: 2,
            startEra: null,
            startDate: '1591',
            endEra: null,
            endDate: null,
            note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
          },
          {
            personName: '원균',
            relationshipType: 'GENERAL',
            subjectRole: null,
            tags: ['RIVAL', 'ENEMY'],
            affinityLevel: -2,
            startDate: '1592',
            endDate: '1597',
            note: null,
          },
          { personName: '이정', relationshipType: 'GENERAL', tags: ['RELATIVE'] },
          // 왕호로만 등록된 군주
          { personName: '선조', relationshipType: 'GENERAL', tags: ['OTHER'], affinityLevel: -1 },
          // 부모가 같은 형제 — 가족이라 연결하지 않는다
          { personName: '이요신', relationshipType: 'GENERAL', tags: ['CLOSE_FRIEND'] },
          { personName: '이 순신', relationshipType: 'GENERAL', tags: ['OTHER'] },
          {
            personName: '정걸',
            relationshipType: 'MENTOR',
            subjectRole: null,
            tags: ['COLLEAGUE'],
            affinityLevel: 7,
          },
        ],
      }),
    })
    prisma.person.findMany.mockResolvedValue([
      personRow({
        id: 'p-ryu',
        name: '성룡',
        surname: '류',
        birthDate: new Date(Date.UTC(1542, 9, 1)),
        deathDate: new Date(Date.UTC(1607, 4, 6)),
        nicknames: [{ nickname: '서애' }],
      }),
      personRow({
        id: 'p-seonjo',
        name: '연',
        surname: '이',
        birthDate: new Date(Date.UTC(1552, 10, 26)),
        deathDate: new Date(Date.UTC(1608, 2, 16)),
        GovernmentTenures: [{ regnalName: '선조' }],
      }),
      personRow({
        id: 'p-father',
        name: '정',
        surname: '이',
        birthDate: new Date(Date.UTC(1511, 6, 5)),
        deathDate: new Date(Date.UTC(1583, 10, 15)),
      }),
      personRow({
        id: 'p-brother',
        name: '요신',
        surname: '이',
        fatherId: 'p-father',
        birthDate: new Date(Date.UTC(1554, 0, 1)),
        deathDate: new Date(Date.UTC(1580, 0, 1)),
      }),
      // 동명이인 — 생애가 겹치지 않는다
      personRow({
        id: 'p-ryu-modern',
        name: '성룡',
        surname: '류',
        birthDate: new Date(Date.UTC(1950, 0, 1)),
        deathDate: null,
      }),
    ])

    const res = await service.assistPersonForm(
      { promptOrText: '이순신', currentName: '이순신' },
      'acc-1',
    )

    const prompt = geminiClient.generateTextOrJson.mock.calls[0][0]
    expect(prompt.systemInstruction).toContain('11. [인간관계]')
    expect(prompt.responseJsonSchema.required).toContain('relationships')

    expect(res.relationships.map((item) => item.personName)).toEqual([
      '류성룡',
      '원균',
      '선조',
      '이요신',
      '정걸',
    ])
    expect(res.relationships[0]).toMatchObject({
      matchedPerson: { personId: 'p-ryu', name: '류성룡', birthYear: 1542 },
      relationshipType: 'GENERAL',
      subjectIsMentor: null,
      tags: ['PATRON', 'ALLY'],
      affinityLevel: 2,
      start: { era: 'AD', year: 1591, month: null, day: null },
      end: null,
      note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
    })
    expect(res.relationships[1]).toMatchObject({
      matchedPerson: null,
      tags: ['RIVAL', 'ENEMY'],
      affinityLevel: -2,
      start: { year: 1592 },
      end: { year: 1597 },
    })
    expect(res.relationships[2].matchedPerson?.personId).toBe('p-seonjo')
    expect(res.relationships[3].matchedPerson).toBeNull()
    // 방향 없는 사제 관계는 일반 관계로, 범위 밖 친밀도는 버린다
    expect(res.relationships[4]).toMatchObject({
      relationshipType: 'GENERAL',
      subjectIsMentor: null,
      affinityLevel: null,
    })
    expect(
      res.diagnostics?.some(
        (line) => line.includes('‘원균’') && line.includes('인간관계'),
      ),
    ).toBe(true)
  })

  it('가족: 왕호로만 등록된 군주 부모(선조)와 두음법칙 표기가 다른 부모(유씨 ↔ 류씨)도 맞춘다', async () => {
    const { service, prisma } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        name: '광해군',
        gender: 'MALE',
        primaryCountryName: '조선',
        birthEra: 'AD',
        birthYear: 1575,
        isAlive: false,
        deathEra: 'AD',
        deathYear: 1641,
        fatherName: '선조',
        motherName: '유씨',
      }),
    })
    const row = (overrides: Record<string, unknown>) => ({
      middleName: null,
      originalName: null,
      nameDisplayOrder: 'korean',
      birthEra: 'AD',
      deathEra: 'AD',
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      dynastyId: null,
      countryId: null,
      historicalCountryId: 'hist-joseon',
      fatherId: null,
      motherId: null,
      adoptiveFatherId: null,
      adoptiveMotherId: null,
      nicknames: [],
      GovernmentTenures: [],
      ...overrides,
    })
    prisma.person.findMany.mockResolvedValue([
      row({
        id: 'p-seonjo',
        name: '연',
        surname: '이',
        gender: 'MALE',
        birthDate: new Date(Date.UTC(1552, 10, 26)),
        deathDate: new Date(Date.UTC(1608, 2, 16)),
        GovernmentTenures: [{ regnalName: '선조' }],
      }),
      row({
        id: 'p-mother',
        name: '씨',
        surname: '류',
        gender: 'FEMALE',
        birthDate: new Date(Date.UTC(1553, 0, 1)),
        deathDate: new Date(Date.UTC(1577, 0, 1)),
      }),
    ])

    const res = await service.assistPersonForm(
      { promptOrText: '광해군', currentName: '광해군' },
      'acc-1',
    )

    expect(res.father?.personId).toBe('p-seonjo')
    expect(res.mother?.personId).toBe('p-mother')
  })

  it('가문 표기가 한 자모 다르면(아르파드 가문 ↔ 아르파트) 기존 가문에 맞추고, 가문 목록을 프롬프트에 준다', async () => {
    const { service, geminiClient } = createMocks({
      geminiConfigured: true,
      geminiJsonText: JSON.stringify({
        name: '바줄',
        gender: 'MALE',
        dynastyName: '아르파드 가문',
        isAlive: false,
      }),
    })

    const res = await service.assistPersonForm(
      { promptOrText: '바줄', currentName: '바줄' },
      'acc-1',
    )

    const prompt = geminiClient.generateTextOrJson.mock.calls[0][0]
    expect(prompt.systemInstruction).toContain('아르파트')
    expect(res.matchedDynastyId).toBe('dyn-arpad')
    expect(res.matchedDynastyName).toBe('아르파트')
  })

  it('모델 응답 JSON이 잘려 파싱에 실패하면 errorDetail·fallbackNotice·감사로그 오류 내역을 남긴다', async () => {
    const { service, prisma } = createMocks({
      geminiConfigured: true,
      geminiJsonText: '{"name": "펠리페 4세", "biography": "중간에 잘린 응답...',
    })

    const res = await service.assistPersonForm(
      { promptOrText: '펠리페 4세' },
      'acc-1',
    )

    expect(res.errorDetail).toContain('JSON 파싱 실패')
    expect(res.fallbackNotice).toContain('중간에 잘리거나')
    expect(res.diagnostics?.some((line) => line.includes('오류 상세:'))).toBe(
      true,
    )
    expect(prisma.aiAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          routeKind: 'DETERMINISTIC_GUARD',
          note: expect.stringContaining('오류 폴백'),
        }),
      }),
    )
  })
})
