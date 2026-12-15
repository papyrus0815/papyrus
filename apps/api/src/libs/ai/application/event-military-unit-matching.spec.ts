import {
  inferMilitaryUnitClassification,
  looksLikeRegularMilitaryUnit,
  matchEventMilitaryUnits,
  stripLeadingCountryFromUnitName,
} from './event-military-unit-matching'

describe('event-military-unit-matching', () => {
  describe('looksLikeRegularMilitaryUnit', () => {
    it('루프트바페·소련 흑해 함대·중부집단군·제6군 등 정규 군종·사령부·함대·제대를 군부대로 판별한다', () => {
      expect(looksLikeRegularMilitaryUnit('루프트바페')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('소련 흑해 함대')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('흑해 함대')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('크릭스마리네')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('베어마흐트')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('독일 중부집단군')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('제6군')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('제1우크라이나 전선군')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('최고사령부 스타프카')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('삼도수군통제영')).toBe(true)
      expect(looksLikeRegularMilitaryUnit('제101공수사단')).toBe(true)
    })

    it('군사동맹·국제기구·준군사조직·정당·기업·종교단체는 조직(Organization)에 남긴다', () => {
      expect(looksLikeRegularMilitaryUnit('북대서양조약기구')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('바르샤바 조약기구')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('삼국동맹')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('자유군단')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('국제여단')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('돌격대')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('검은 셔츠단')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('구세군')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('국제적십자위원회')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('성전기사단')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('황포군관학교')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('독일 사회민주당', 'POLITICAL_PARTY')).toBe(false)
      expect(looksLikeRegularMilitaryUnit('영국 동인도 회사', 'COMPANY')).toBe(false)
    })
  })

  describe('stripLeadingCountryFromUnitName & inferMilitaryUnitClassification', () => {
    it('앞머리에 붙은 나라 이름을 떼어 정본 부대명과 소속 국가 힌트로 분리한다', () => {
      expect(
        stripLeadingCountryFromUnitName('소련 흑해 함대', ['소비에트 연방', '나치 독일']),
      ).toEqual({
        cleanName: '흑해 함대',
        extractedCountryHint: '소비에트 연방',
      })

      expect(
        stripLeadingCountryFromUnitName('나치 독일 루프트바페', ['나치 독일']),
      ).toEqual({
        cleanName: '루프트바페',
        extractedCountryHint: '나치 독일',
      })

      expect(stripLeadingCountryFromUnitName('중부집단군', ['나치 독일'])).toEqual({
        cleanName: '중부집단군',
        extractedCountryHint: null,
      })
    })

    it('부대명·원어명에서 제대 유형(unitType)과 군종(branch)을 추론한다', () => {
      expect(inferMilitaryUnitClassification('루프트바페', 'Luftwaffe')).toEqual({
        unitType: 'SERVICE_HQ',
        branch: 'AIR_FORCE',
      })
      expect(inferMilitaryUnitClassification('흑해 함대', 'Черноморский флот')).toEqual({
        unitType: 'FLEET',
        branch: 'NAVY',
      })
      expect(inferMilitaryUnitClassification('중부집단군', 'Heeresgruppe Mitte')).toEqual({
        unitType: 'ARMY_GROUP',
        branch: 'ARMY',
      })
      expect(inferMilitaryUnitClassification('최고사령부 스타프카', null, 'STAVKA')).toEqual({
        unitType: 'SUPREME_COMMAND',
        branch: 'JOINT',
      })
    })
  })

  describe('matchEventMilitaryUnits', () => {
    const allHistorical = [
      {
        id: 'hc-nazi',
        name: '나치 독일',
        enName: 'Nazi Germany',
        startEra: 'AD',
        startYear: 1933,
        endEra: 'AD',
        endYear: 1945,
      },
      {
        id: 'hc-ussr',
        name: '소비에트 연방',
        enName: 'Soviet Union',
        startEra: 'AD',
        startYear: 1922,
        endEra: 'AD',
        endYear: 1991,
      },
    ]
    const allModern = [
      { id: 'c-kr', name: '대한민국', fullName: '대한민국', localName: '대한민국' },
    ]
    const participants = [
      {
        name: '나치 독일',
        role: 'INITIATOR' as const,
        roleDescription: '세바스토폴 포위 공격',
        side: 'A' as const,
        matchedCountryId: null,
        matchedHistoricalCountryId: 'hc-nazi',
      },
      {
        name: '소비에트 연방',
        role: 'TARGET' as const,
        roleDescription: '요새 방어 및 해상 보급',
        side: 'B' as const,
        matchedCountryId: null,
        matchedHistoricalCountryId: 'hc-ussr',
      },
    ]

    it('기존 MilitaryUnit과 소속 국가가 맞으면 자동 연결하고, 미등록 부대는 나라 이름을 뗀 정본 초안으로 돌려준다', () => {
      const dbUnits = [
        {
          id: 'unit-black-sea',
          name: '흑해 함대',
          nameLocal: 'Черноморский флот',
          nameEn: 'Black Sea Fleet',
          abbreviation: null,
          nickname: null,
          unitType: 'FLEET',
          branch: 'NAVY',
          countryId: null,
          historicalCountryId: 'hc-ussr',
          country: null,
          historicalCountry: { name: '소비에트 연방' },
        },
        {
          id: 'unit-rok-1div',
          name: '제1보병사단',
          nameLocal: null,
          nameEn: '1st Infantry Division',
          abbreviation: null,
          nickname: '전진부대',
          unitType: 'DIVISION',
          branch: 'ARMY',
          countryId: 'c-kr',
          historicalCountryId: null,
          country: { name: '대한민국' },
          historicalCountry: null,
        },
      ]

      const result = matchEventMilitaryUnits({
        rawUnits: [
          {
            name: '소련 흑해 함대',
            role: 'DEFENSE',
            note: '세바스토폴 해상 보급과 함포 지원',
          },
          {
            name: '루프트바페',
            originalName: 'Luftwaffe',
            side: 'A',
            role: 'SUPPORTING',
            note: '제8항공군단 급강하 폭격 지원',
          },
          {
            name: '제1보병사단',
            countryName: '나치 독일',
            side: 'A',
          },
        ],
        dbUnits,
        participants,
        allModern,
        allHistorical,
        signedEventYear: 1941,
      })

      // 1) '소련 흑해 함대' → DB '흑해 함대'(소비에트 연방) 매칭 + 참여국 진영 B 자동 상속
      expect(result.militaryUnits).toEqual([
        {
          militaryUnitId: 'unit-black-sea',
          name: '흑해 함대',
          unitType: 'FLEET',
          branch: 'NAVY',
          countryId: null,
          historicalCountryId: 'hc-ussr',
          countryName: '소비에트 연방',
          side: 'B',
          role: 'DEFENSE',
          note: '세바스토폴 해상 보급과 함포 지원',
        },
      ])

      // 2) 미등록 '루프트바페' → 나치 독일(hc-nazi), SERVICE_HQ, AIR_FORCE로 분류
      // 3) 나치 독일 '제1보병사단' → 대한민국 '제1보병사단'과 국가가 충돌하므로 오연결되지 않음
      expect(result.unmatchedMilitaryUnits).toEqual([
        expect.objectContaining({
          name: '루프트바페',
          originalName: 'Luftwaffe',
          unitType: 'SERVICE_HQ',
          branch: 'AIR_FORCE',
          side: 'A',
          matchedHistoricalCountryId: 'hc-nazi',
          countryName: '나치 독일',
        }),
        expect.objectContaining({
          name: '제1보병사단',
          unitType: 'DIVISION',
          branch: 'ARMY',
          side: 'A',
          matchedHistoricalCountryId: 'hc-nazi',
          countryName: '나치 독일',
          possibleMatches: [],
        }),
      ])
    })
  })
})
