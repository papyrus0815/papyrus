jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({ host: 'http://localhost:8000', headers: {} }),
  apiConnection: { host: 'http://localhost:8000', headers: {} },
}))

import type { PersonFormAssistRelationship } from '@/shared/api/ai-copilot'

import {
  aiRelationshipDateToIso,
  aiRelationshipIsMutual,
  formatAiMatchedLifespan,
  aiRelationshipMatchesRow,
  aiRelationshipNote,
  aiRelationshipRoleLabel,
  buildRelationshipCreateFromAiSuggestion,
  formatAiRelationshipPeriod,
  toRelationshipCreatePreset,
  aiRelationshipPersonRequest,
  matchedPersonFromAiDraft,
} from './person-ai-relationship'

const matchedPerson = {
  personId: 'p-ryu',
  name: '류성룡',
  surname: '류',
  gender: 'MALE',
  birthEra: 'AD' as const,
  birthYear: 1542,
  deathEra: 'AD' as const,
  deathYear: 1607,
  dynastyId: null,
  countryId: null,
  historicalCountryId: 'hist-joseon',
}

const suggestion = (
  overrides: Partial<PersonFormAssistRelationship> = {},
): PersonFormAssistRelationship => ({
  personName: '류성룡',
  matchedPerson,
  relationshipType: 'GENERAL',
  subjectIsMentor: null,
  tags: ['PATRON', 'ALLY'],
  affinityLevel: 2,
  start: { era: 'AD', year: 1591, month: null, day: null },
  end: null,
  note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
  ...overrides,
})

describe('aiRelationshipDateToIso', () => {
  it('월·일을 모르면 1일로, 기원전·1000년 이전은 담지 않는다', () => {
    expect(aiRelationshipDateToIso({ era: 'AD', year: 1591, month: null, day: null })).toBe(
      '1591-01-01',
    )
    expect(aiRelationshipDateToIso({ era: 'AD', year: 1592, month: 4, day: null })).toBe(
      '1592-04-01',
    )
    expect(aiRelationshipDateToIso({ era: 'AD', year: 1592, month: 4, day: 13 })).toBe(
      '1592-04-13',
    )
    expect(aiRelationshipDateToIso({ era: 'BC', year: 343, month: null, day: null })).toBeNull()
    expect(aiRelationshipDateToIso({ era: 'AD', year: 918, month: null, day: null })).toBeNull()
    expect(aiRelationshipDateToIso(null)).toBeNull()
  })
})

describe('buildRelationshipCreateFromAiSuggestion', () => {
  it('일반 관계 — 태그·친밀도·시작일·근거를 싣고, 후원자 태그가 있으면 이 인물 시점(isMutual=false)으로', () => {
    expect(buildRelationshipCreateFromAiSuggestion(suggestion())).toEqual({
      relatedPersonId: 'p-ryu',
      relationshipType: 'GENERAL',
      affinityLevel: 2,
      startDate: '1591-01-01',
      note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
      tags: ['PATRON', 'ALLY'],
      isMutual: false,
    })
  })

  it('화면에서 조정한 친밀도(지운 값 null 포함)를 쓴다', () => {
    expect(buildRelationshipCreateFromAiSuggestion(suggestion(), 1)?.affinityLevel).toBe(1)
    expect(buildRelationshipCreateFromAiSuggestion(suggestion(), null)?.affinityLevel).toBeNull()
  })

  it('사제 관계 — 방향을 싣고 isMutual은 보내지 않는다', () => {
    const body = buildRelationshipCreateFromAiSuggestion(
      suggestion({ relationshipType: 'MENTOR', subjectIsMentor: false, tags: [] }),
    )
    expect(body).toMatchObject({ relationshipType: 'MENTOR', subjectIsMentor: false })
    expect(body).not.toHaveProperty('isMutual')
    expect(body).not.toHaveProperty('tags')
  })

  it('상대를 못 찾았으면 바로 추가할 수 없다', () => {
    expect(buildRelationshipCreateFromAiSuggestion(suggestion({ matchedPerson: null }))).toBeNull()
  })

  it('기원전 시기는 날짜 칸을 비우고 메모에 남긴다', () => {
    const body = buildRelationshipCreateFromAiSuggestion(
      suggestion({
        start: { era: 'BC', year: 343, month: null, day: null },
        end: { era: 'BC', year: 340, month: null, day: null },
        note: '알렉산드로스의 스승이었다.',
      }),
    )
    expect(body).not.toHaveProperty('startDate')
    expect(body).not.toHaveProperty('endDate')
    expect(body?.note).toBe('알렉산드로스의 스승이었다. (시기: 기원전 343 – 기원전 340)')
  })
})

describe('aiRelationshipIsMutual', () => {
  it('대칭 태그만 붙은 일반 관계만 양쪽 합의된 관계', () => {
    expect(aiRelationshipIsMutual(suggestion({ tags: ['RIVAL', 'ENEMY'] }))).toBe(true)
    expect(aiRelationshipIsMutual(suggestion({ tags: ['ALLY', 'PATRON'] }))).toBe(false)
    expect(aiRelationshipIsMutual(suggestion({ tags: [] }))).toBe(false)
    expect(
      aiRelationshipIsMutual(
        suggestion({ relationshipType: 'MENTOR', subjectIsMentor: true, tags: ['FRIEND'] }),
      ),
    ).toBe(false)
    expect(
      buildRelationshipCreateFromAiSuggestion(suggestion({ tags: ['CLOSE_FRIEND'] }))?.isMutual,
    ).toBe(true)
  })
})

describe('표시·비교 헬퍼', () => {
  it('연결된 인물의 생몰', () => {
    expect(formatAiMatchedLifespan(matchedPerson)).toBe('1542–1607')
    expect(
      formatAiMatchedLifespan({
        ...matchedPerson,
        birthEra: 'BC',
        birthYear: 470,
        deathEra: 'BC',
        deathYear: 399,
      }),
    ).toBe('기원전 470–기원전 399')
    expect(
      formatAiMatchedLifespan({ ...matchedPerson, birthYear: null, deathYear: null }),
    ).toBeNull()
    expect(formatAiMatchedLifespan(null)).toBeNull()
  })

  it('기간 문구', () => {
    expect(formatAiRelationshipPeriod(suggestion())).toBe('1591 –')
    expect(
      formatAiRelationshipPeriod(
        suggestion({ start: null, end: { era: 'AD', year: 1597, month: 7, day: null } }),
      ),
    ).toBe('– 1597.7')
    expect(formatAiRelationshipPeriod(suggestion({ start: null }))).toBeNull()
  })

  it('근거가 없고 시기도 저장 가능하면 빈 메모', () => {
    expect(aiRelationshipNote(suggestion({ note: null }))).toBe('')
  })

  it('사제 방향 — 상대가 스승이면 스승, 이 인물이 스승이면 상대는 제자', () => {
    expect(
      aiRelationshipRoleLabel(suggestion({ relationshipType: 'MENTOR', subjectIsMentor: false })),
    ).toBe('스승')
    expect(
      aiRelationshipRoleLabel(suggestion({ relationshipType: 'MENTOR', subjectIsMentor: true })),
    ).toBe('제자')
    expect(aiRelationshipRoleLabel(suggestion())).toBeNull()
  })

  it('같은 상대·같은 유형이면 이미 등록됨', () => {
    const row = { relationshipType: 'GENERAL' as const, otherPerson: { id: 'p-ryu' } }
    expect(aiRelationshipMatchesRow(suggestion(), row as never)).toBe(true)
    expect(
      aiRelationshipMatchesRow(suggestion({ relationshipType: 'MENTOR', subjectIsMentor: true }), row as never),
    ).toBe(false)
    expect(aiRelationshipMatchesRow(suggestion({ matchedPerson: null }), row as never)).toBe(false)
  })

  it('등록 창 초기값 — 못 찾은 상대는 비워 두고 고르게 한다', () => {
    expect(toRelationshipCreatePreset(suggestion({ matchedPerson: null }), -1)).toEqual({
      relatedPersonId: null,
      relationshipType: 'GENERAL',
      affinity: -1,
      subjectIsMentor: true,
      isMutual: false,
      tags: ['PATRON', 'ALLY'],
      startDate: '1591-01-01',
      endDate: '',
      note: '1591년 류성룡의 천거로 전라좌수사가 되었다.',
    })
  })

  it('미등록 상대 등록 — 관계 맥락을 붙인 초안 입력, 초안으로 만든 연결 인물', () => {
    expect(aiRelationshipPersonRequest({ personName: '원균' }, '이순신')).toEqual({
      promptOrText: '원균',
      contextHint: '이순신와(과) 관계가 있는 인물',
    })
    expect(aiRelationshipPersonRequest({ personName: '원균' }, ' ')).toEqual({
      promptOrText: '원균',
      contextHint: null,
    })
    const draft = {
      name: '균',
      surname: '원',
      middleName: null,
      nameDisplayOrder: 'korean',
      gender: 'MALE',
      birth: { era: 'AD', year: 1540, month: null, day: null, isUnknown: false, isApproximate: false },
      isAlive: false,
      death: { era: 'AD', year: 1597, month: null, day: null, isUnknown: false, isApproximate: false },
      matchedDynastyId: null,
      matchedCountryId: null,
      matchedHistoricalCountryId: 'hist-joseon',
    }
    expect(matchedPersonFromAiDraft('p-won', draft as never)).toEqual({
      personId: 'p-won',
      name: '원균',
      surname: '원',
      gender: 'MALE',
      birthEra: 'AD',
      birthYear: 1540,
      deathEra: 'AD',
      deathYear: 1597,
      dynastyId: null,
      countryId: null,
      historicalCountryId: 'hist-joseon',
    })
    expect(
      matchedPersonFromAiDraft('p-n', {
        ...draft,
        name: 'Napoléon',
        surname: 'Bonaparte',
        nameDisplayOrder: 'western',
        isAlive: true,
      } as never),
    ).toMatchObject({ name: 'Napoléon Bonaparte', deathEra: null, deathYear: null })
  })
})
