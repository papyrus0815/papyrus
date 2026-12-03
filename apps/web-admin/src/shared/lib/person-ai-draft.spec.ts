import type { PersonFormAssistResponse } from '@/shared/api/ai-copilot'

import {
  buildPersonCreateFromAiDraft,
  pickPersonAiDraftExtras,
  resolvePersonAiDraftCountry,
  toParagraphHtml,
} from './person-ai-draft'

const unknownDate = {
  era: 'AD' as const,
  year: null,
  month: null,
  day: null,
  isUnknown: true,
  isApproximate: false,
}

function makeDraft(
  overrides: Partial<PersonFormAssistResponse> = {},
): PersonFormAssistResponse {
  return {
    name: '아르파드',
    surname: null,
    middleName: null,
    nameDisplayOrder: null,
    originalName: 'Árpád',
    surnameMeaning: null,
    nameMeaning: null,
    middleNameMeaning: null,
    gender: 'MALE',
    matchedCountryId: null,
    matchedHistoricalCountryId: 'hist-hungary',
    matchedCountryName: '헝가리 대공국',
    suggestedCountryName: null,
    matchedDynastyId: 'dyn-arpad',
    matchedDynastyName: '아르파드 왕조',
    suggestedDynastyName: null,
    matchedReligionId: null,
    matchedReligionName: null,
    suggestedReligionName: null,
    birth: {
      era: 'AD',
      year: 845,
      month: null,
      day: null,
      isUnknown: false,
      isApproximate: true,
    },
    birthNote: null,
    isAlive: false,
    death: {
      era: 'AD',
      year: 907,
      month: 7,
      day: 4,
      isUnknown: false,
      isApproximate: false,
    },
    deathType: 'NATURAL',
    deathCause: null,
    deathNote: null,
    floruitEra: null,
    floruitStartYear: null,
    floruitEndYear: null,
    birthPlace: null,
    deathPlace: {
      modernName: '부다페스트',
      historicalLabel: '부다',
      latitude: 47.5,
      longitude: 19.04,
      modernAddress: null,
      matchedPlaceId: null,
      matchedCityId: 'city-budapest',
      matchedAdminDivisionId: null,
    },
    burialPlace: null,
    burialNote: null,
    nicknames: [{ nickname: '정복자', type: 'EPITHET', reason: null }],
    countryAffiliations: [
      {
        affiliationType: 'SERVED',
        countryName: '하자르 칸국',
        matchedCountryId: null,
        matchedHistoricalCountryId: 'hist-khazar',
        startDate: null,
        endDate: null,
        note: null,
      },
      {
        affiliationType: 'OTHER',
        countryName: '없는 나라',
        matchedCountryId: null,
        matchedHistoricalCountryId: null,
        startDate: null,
        endDate: null,
        note: null,
      },
    ],
    father: {
      personId: 'person-almos',
      name: '알모시',
      surname: null,
      gender: 'MALE',
      birthEra: null,
      birthYear: null,
      deathEra: null,
      deathYear: null,
      dynastyId: null,
      countryId: null,
      historicalCountryId: null,
    },
    mother: null,
    adoptiveFather: null,
    adoptiveMother: null,
    spouses: [],
    illegitimate: false,
    birthOrder: null,
    genderBirthOrder: null,
    influence: 72,
    biography: '마자르 7부족 연맹의 대수장.',
    sections: [
      {
        title: '정복',
        content: '895년 카르파티아 분지로 들어왔다.\n\n둘째 단락 <b>',
      },
    ],
    modelName: 'test',
    latencyMs: 1,
    ...overrides,
  }
}

describe('resolvePersonAiDraftCountry', () => {
  it('AI 매칭이 우선이고, 역사 국가가 있으면 주 국적은 그것 하나만', () => {
    expect(
      resolvePersonAiDraftCountry(
        { matchedCountryId: 'mod-hu', matchedHistoricalCountryId: 'hist-hu' },
        { countryId: 'mod-x' },
      ),
    ).toEqual({
      countryId: null,
      historicalCountryId: 'hist-hu',
      fromFallback: false,
    })
  })

  it('AI가 못 맞추면 사건 참여국으로 대체하고 표시한다', () => {
    expect(
      resolvePersonAiDraftCountry(
        { matchedCountryId: null, matchedHistoricalCountryId: null },
        { countryId: 'mod-x', historicalCountryId: null },
      ),
    ).toEqual({
      countryId: 'mod-x',
      historicalCountryId: null,
      fromFallback: true,
    })
  })

  it('둘 다 없으면 null', () => {
    expect(resolvePersonAiDraftCountry(null, null)).toBeNull()
  })
})

describe('buildPersonCreateFromAiDraft', () => {
  const country = {
    countryId: null,
    historicalCountryId: 'hist-hungary',
    fromFallback: false,
  }

  it('초안의 약력·단락·장소·별칭·가족·소속까지 한 번에 싣는다', () => {
    const payload = buildPersonCreateFromAiDraft(makeDraft(), {
      candidateName: '아르파드',
      country,
    }) as unknown as Record<string, unknown>

    expect(payload).toMatchObject({
      name: '아르파드',
      originalName: 'Árpád',
      gender: 'MALE',
      historicalCountryId: 'hist-hungary',
      dynastyId: 'dyn-arpad',
      birth: { era: 'AD', year: 845 },
      isBirthDateApproximate: true,
      death: { era: 'AD', year: 907, month: 7, day: 4 },
      isAlive: false,
      deathType: 'NATURAL',
      deathCityId: 'city-budapest',
      deathPlaceHistoricalLabel: '부다',
      deathPlaceText: '부다',
      fatherId: 'person-almos',
      influence: 72,
      biography: '마자르 7부족 연맹의 대수장.',
    })
    expect(payload.countryId).toBeUndefined()
    expect(payload.nicknames).toEqual([
      { nickname: '정복자', type: 'EPITHET', priority: 0, reason: undefined },
    ])
    expect(payload.countryAffiliations).toEqual([
      expect.objectContaining({
        affiliationType: 'SERVED',
        historicalCountryId: 'hist-khazar',
      }),
    ])
    expect(payload.personPlaces).toEqual([
      expect.objectContaining({
        role: 'DEATH',
        placeId: null,
        historicalLabel: '부다',
      }),
    ])
    expect(payload.sections).toEqual([
      {
        title: '정복',
        content:
          '<p>895년 카르파티아 분지로 들어왔다.</p><p>둘째 단락 &lt;b&gt;</p>',
        order: 0,
      },
    ])
  })

  it('성별을 모르면 보내지 않는다 — 카드에서 고른 값이 우선', () => {
    const noGender = makeDraft({ gender: null })
    expect(
      'gender' in
        (buildPersonCreateFromAiDraft(noGender, {
          candidateName: '쿠르산',
          country,
        }) as unknown as Record<string, unknown>),
    ).toBe(false)
    expect(
      buildPersonCreateFromAiDraft(noGender, {
        candidateName: '쿠르산',
        country,
        gender: 'FEMALE',
      }).gender,
    ).toBe('FEMALE')
  })

  it('미상 날짜는 미상 플래그로, 생존 인물은 사망 정보를 싣지 않는다', () => {
    const payload = buildPersonCreateFromAiDraft(
      makeDraft({ birth: unknownDate, isAlive: true, deathType: 'BATTLE' }),
      { candidateName: 'x', country },
    ) as unknown as Record<string, unknown>
    expect(payload.isBirthDateUnknown).toBe(true)
    expect(payload.birth).toBeUndefined()
    expect(payload.isAlive).toBe(true)
    expect(payload.death).toBeUndefined()
    expect(payload.deathType).toBeUndefined()
    expect(payload.deathPlaceText).toBeUndefined()
  })

  it('AI 이름이 비면 후보 이름을 쓴다', () => {
    expect(
      buildPersonCreateFromAiDraft(makeDraft({ name: '  ' }), {
        candidateName: '쿠르산',
        country,
      }).name,
    ).toBe('쿠르산')
  })
})

describe('pickPersonAiDraftExtras', () => {
  it('인물 폼에 칸이 없는 약력·단락·영향력만 고른다', () => {
    const extras = pickPersonAiDraftExtras(makeDraft())
    expect(Object.keys(extras ?? {}).sort()).toEqual([
      'biography',
      'influence',
      'sections',
    ])
  })

  it('없으면 null', () => {
    expect(
      pickPersonAiDraftExtras(
        makeDraft({ biography: null, sections: [], influence: null }),
      ),
    ).toBeNull()
  })
})

describe('toParagraphHtml', () => {
  it('빈 줄로 단락을 나누고 한 줄 개행은 <br>', () => {
    expect(toParagraphHtml('가\n나\n\n다')).toBe('<p>가<br>나</p><p>다</p>')
  })
})
