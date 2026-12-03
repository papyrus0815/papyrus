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
        ]),
      },
      religion: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'rel-confucianism', name: '유교' },
          { id: 'rel-catholic', name: '가톨릭' },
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
})
