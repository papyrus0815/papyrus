import type { PersonFormAssistTenure } from '@/shared/api/ai-copilot'

import {
  aiTenureBlockerText,
  aiTenureBlockers,
  aiTenureMatchesRow,
  aiTenureTitle,
  buildTenureCreateFromAiSuggestion,
  formatAiTenurePeriod,
  toTenureAssistResponse,
} from './person-ai-tenure'

function makeSuggestion(
  overrides: Partial<PersonFormAssistTenure> = {},
): PersonFormAssistTenure {
  return {
    positionTitle: '대공',
    positionType: 'HEAD_OF_STATE',
    isMonarchical: true,
    matchedPositionDefinition: {
      id: 'def-grand-prince',
      title: '대공',
      titleEn: 'Grand Prince',
      positionType: 'HEAD_OF_STATE',
      isMonarchical: true,
      isGeneric: false,
    },
    countryName: '헝가리 대공국',
    matchedCountryId: null,
    matchedHistoricalCountryId: 'hist-hungary',
    matchedCountryName: '헝가리 대공국',
    regnalName: '아르파드',
    ordinal: null,
    dynastyOrdinal: 1,
    start: { era: 'AD', year: 895, month: null, day: null },
    end: { era: 'AD', year: 907, month: 7, day: 4 },
    isOngoing: false,
    appointmentMethod: 'ELECTIVE_MONARCHY',
    endReason: 'DEATH_IN_OFFICE',
    note: null,
    ...overrides,
  }
}

describe('aiTenureBlockers', () => {
  it('직위 정의·국가·시작 연도가 다 있으면 막는 것이 없다', () => {
    expect(aiTenureBlockers(makeSuggestion())).toEqual([])
  })

  it('모자란 것을 모두 알려 준다', () => {
    const blockers = aiTenureBlockers(
      makeSuggestion({
        matchedPositionDefinition: null,
        matchedHistoricalCountryId: null,
        start: { era: 'AD', year: null, month: null, day: null },
      }),
    )
    expect(blockers).toEqual(['position', 'country', 'start'])
    expect(aiTenureBlockerText(blockers)).toBe(
      '직위가 DB에 없음 · 국가 확인 필요 · 시작 연도 미상',
    )
  })
})

describe('buildTenureCreateFromAiSuggestion', () => {
  it('재위 기록 — 역사 국가 하나, 왕호·왕조 내 대수·경위까지 싣는다', () => {
    expect(
      buildTenureCreateFromAiSuggestion('person-1', makeSuggestion()),
    ).toEqual({
      personId: 'person-1',
      positionType: 'HEAD_OF_STATE',
      positionDefinitionId: 'def-grand-prince',
      historicalCountryId: 'hist-hungary',
      startDateInfo: { era: 'AD', year: 895 },
      endDateInfo: { era: 'AD', year: 907, month: 7, day: 4 },
      regnalName: '아르파드',
      dynastyOrdinal: 1,
      appointmentMethod: 'ELECTIVE_MONARCHY',
      endReason: 'DEATH_IN_OFFICE',
    })
  })

  it('비군주직은 왕호를 싣지 않고, 재임 중이면 종료·종료 사유가 없다', () => {
    const payload = buildTenureCreateFromAiSuggestion(
      'person-1',
      makeSuggestion({
        isMonarchical: false,
        matchedPositionDefinition: {
          id: 'def-pm',
          title: '총리',
          titleEn: null,
          positionType: 'HEAD_OF_GOVERNMENT',
          isMonarchical: false,
          isGeneric: false,
        },
        matchedCountryId: 'mod-hu',
        matchedHistoricalCountryId: null,
        ordinal: 56,
        end: { era: 'AD', year: null, month: null, day: null },
        isOngoing: true,
      }),
    )
    expect(payload).toMatchObject({
      positionType: 'HEAD_OF_GOVERNMENT',
      countryId: 'mod-hu',
      ordinal: 56,
    })
    expect(payload).not.toHaveProperty('regnalName')
    expect(payload).not.toHaveProperty('historicalCountryId')
    expect(payload).not.toHaveProperty('endDateInfo')
    expect(payload).not.toHaveProperty('endReason')
  })

  it('막는 이유가 있으면 null', () => {
    expect(
      buildTenureCreateFromAiSuggestion(
        'person-1',
        makeSuggestion({ matchedPositionDefinition: null }),
      ),
    ).toBeNull()
  })
})

describe('표시', () => {
  it('재위는 왕호, 재임은 대수와 직위', () => {
    expect(aiTenureTitle(makeSuggestion())).toBe('아르파드')
    expect(
      aiTenureTitle(makeSuggestion({ regnalName: null, ordinal: 3 })),
    ).toBe('제3대 대공')
  })

  it('기간 — 재임 중·미상', () => {
    expect(formatAiTenurePeriod(makeSuggestion())).toBe('895 – 907.7.4')
    expect(
      formatAiTenurePeriod(
        makeSuggestion({
          end: { era: 'AD', year: null, month: null, day: null },
          isOngoing: true,
        }),
      ),
    ).toBe('895 – 재임 중')
    expect(
      formatAiTenurePeriod(
        makeSuggestion({
          start: { era: 'BC', year: 27, month: null, day: null },
          end: { era: 'AD', year: 14, month: null, day: null },
        }),
      ),
    ).toBe('기원전 27 – 14')
  })
})

describe('toTenureAssistResponse', () => {
  it('정의를 못 맞췄으면 AI 직함을 직접 입력으로 넘긴다', () => {
    const response = toTenureAssistResponse(
      makeSuggestion({
        matchedPositionDefinition: null,
        positionTitle: '기울라',
      }),
    )
    expect(response.matchedPositionDefinition).toBeNull()
    expect(response.customTitle).toBe('기울라')
    expect(response.affiliationTrack).toBe('HEAD')
    expect(response.isMonarchical).toBe(true)
  })

  it('맞춘 정의·국가·기간·왕호를 그대로 넘긴다', () => {
    const response = toTenureAssistResponse(makeSuggestion())
    expect(response).toMatchObject({
      matchedHistoricalCountryId: 'hist-hungary',
      matchedPositionDefinition: { id: 'def-grand-prince' },
      customTitle: null,
      regnalName: '아르파드',
      start: { year: 895 },
      end: { year: 907 },
    })
  })
})

describe('aiTenureMatchesRow', () => {
  it('같은 직위 이름·시작 연도면 같은 기록', () => {
    const suggestion = makeSuggestion()
    expect(
      aiTenureMatchesRow(suggestion, {
        positionDefinition: { title: '대공' },
        startEra: 'AD',
        startYear: 895,
      }),
    ).toBe(true)
    expect(
      aiTenureMatchesRow(suggestion, {
        positionDefinition: { title: '대공' },
        startYear: 896,
      }),
    ).toBe(false)
    expect(
      aiTenureMatchesRow(suggestion, {
        positionDefinition: { title: '국왕' },
        startYear: 895,
      }),
    ).toBe(false)
  })
})
