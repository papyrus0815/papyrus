import {
  type RelationshipCandidatePerson,
  normalizeInitialSound,
  normalizePersonRelationshipSuggestions,
  pickRelationshipCandidate,
} from './person-relationship-suggestions'

describe('normalizePersonRelationshipSuggestions', () => {
  it('배열이 아니면 빈 목록', () => {
    expect(normalizePersonRelationshipSuggestions(null)).toEqual([])
    expect(normalizePersonRelationshipSuggestions({ personName: '류성룡' })).toEqual([])
  })

  it('사제 관계는 방향이 있을 때만 — 이 인물이 배운 쪽이면 subjectIsMentor=false', () => {
    const [student, noDirection] = normalizePersonRelationshipSuggestions([
      { personName: '퇴계 이황', relationshipType: 'mentor', subjectRole: 'student', tags: [] },
      { personName: '조식', relationshipType: 'MENTOR', subjectRole: null, tags: [] },
    ])
    expect(student).toMatchObject({ relationshipType: 'MENTOR', subjectIsMentor: false })
    expect(noDirection).toMatchObject({ relationshipType: 'GENERAL', subjectIsMentor: null })
  })

  it('사제 관계에선 후원 태그(PATRON·CLIENT)를 버린다 — 일반 관계에선 둔다', () => {
    const [mentor, general] = normalizePersonRelationshipSuggestions([
      {
        personName: '플라톤',
        relationshipType: 'MENTOR',
        subjectRole: 'MENTOR',
        tags: ['CLOSE_FRIEND', 'CLIENT'],
      },
      { personName: '채제공', relationshipType: 'GENERAL', tags: ['PATRON', 'ALLY'] },
    ])
    expect(mentor.tags).toEqual(['CLOSE_FRIEND'])
    expect(general.tags).toEqual(['PATRON', 'ALLY'])
  })

  it('근거가 혈족이라 하면 버린다 — 형조·형벌 같은 말은 걸리지 않는다', () => {
    const result = normalizePersonRelationshipSuggestions([
      { personName: '정약전', note: '둘째 형으로, 유배 중 서신을 주고받았다.' },
      { personName: '소피아 알렉세예브나', note: '표트르의 이복 누나로 섭정권을 행사했다.' },
      { personName: '정약전', note: '친형이자 학문적 동지로 서신을 나눴다.' },
      { personName: '이항복', note: '형조판서로 함께 일하며 형벌 제도를 논의한 동료.' },
      { personName: '채제공', note: null },
    ])
    expect(result.map((item) => item.personName)).toEqual(['이항복', '채제공'])
  })

  it('사제 관계의 근거가 책·유고(사숙)면 버리고, 직접 배운 관계는 둔다', () => {
    const result = normalizePersonRelationshipSuggestions([
      {
        personName: '이익',
        relationshipType: 'MENTOR',
        subjectRole: 'STUDENT',
        note: '성호 이익의 유고를 읽고 감명받아 실학자로 성장했다.',
      },
      {
        personName: '플라톤',
        relationshipType: 'MENTOR',
        subjectRole: 'MENTOR',
        note: '스승의 대화를 기록한 제자.',
      },
      // 일반 관계에서 저서 언급은 거르지 않는다
      { personName: '박지원', relationshipType: 'GENERAL', note: '서로의 저서를 읽고 논평한 학우.' },
      // 사제로 못 넣자 일반 관계로 바꿔 쓴 사숙 — 만난 적 없으면 유형과 상관없이 버린다
      {
        personName: '이익',
        relationshipType: 'GENERAL',
        note: '직접 대면하지는 못했으나 성호 이익의 유고를 읽으며 실학에 눈을 떴다.',
      },
      { personName: '공자', relationshipType: 'GENERAL', note: '만난 적은 없지만 평생 존경했다.' },
    ])
    expect(result.map((item) => item.personName)).toEqual(['플라톤', '박지원'])
  })

  it('자신·가족 이름, 같은 이름 반복, 빈 이름은 버리고 최대 5명', () => {
    const raw = [
      { personName: '이순신' },
      { personName: '이정' },
      { personName: '  ' },
      ...['가나', '다라', '마바', '사아', '자차', '카타'].map((personName) => ({ personName })),
      { personName: '가 나' },
    ]
    const result = normalizePersonRelationshipSuggestions(raw, {
      selfNames: ['이 순신'],
      excludeNames: ['이정'],
    })
    expect(result.map((item) => item.personName)).toEqual(['가나', '다라', '마바', '사아', '자차'])
  })

  it('태그는 열거값만 대문자로 중복 없이 3개까지, 친밀도는 -2..+2 정수만', () => {
    const [first, second] = normalizePersonRelationshipSuggestions([
      {
        personName: '원균',
        tags: ['rival', 'ENEMY', 'RIVAL', 'FOE', 'ALLY', 'FRIEND'],
        affinityLevel: -2,
      },
      { personName: '권율', tags: 'ALLY', affinityLevel: 1.5 },
    ])
    expect(first.tags).toEqual(['RIVAL', 'ENEMY', 'ALLY'])
    expect(first.affinityLevel).toBe(-2)
    expect(second.tags).toEqual([])
    expect(second.affinityLevel).toBeNull()
  })

  it('시기 — 기원전 접두·연월 문자열을 읽고, 끝이 시작보다 앞서면 끝을 버린다', () => {
    const [bc, reversed] = normalizePersonRelationshipSuggestions([
      { personName: '아리스토텔레스', startDate: '기원전 343', endDate: '340', endEra: 'BC' },
      { personName: '권율', startDate: '1597-03', endDate: '1592' },
    ])
    expect(bc.start).toEqual({ era: 'BC', year: 343, month: null, day: null })
    expect(bc.end).toEqual({ era: 'BC', year: 340, month: null, day: null })
    expect(reversed.start).toEqual({ era: 'AD', year: 1597, month: 3, day: null })
    expect(reversed.end).toBeNull()
  })
})

describe('pickRelationshipCandidate', () => {
  const candidate = (
    overrides: Partial<RelationshipCandidatePerson>,
  ): RelationshipCandidatePerson => ({
    id: 'x',
    names: [],
    parentIds: [],
    signedBirth: null,
    signedDeath: null,
    dynastyId: null,
    countryId: null,
    historicalCountryId: null,
    ...overrides,
  })
  const context = {
    selfStartSigned: 1545,
    selfEndSigned: 1598,
    dynastyId: null,
    countryId: null,
    historicalCountryId: 'hist-joseon',
    usedIds: new Set<string>(),
  }

  it('생애가 겹치지 않는 동명이인은 고르지 않는다', () => {
    const candidates = [
      candidate({ id: 'later', names: ['류성룡'], signedBirth: 1950 }),
      candidate({ id: 'earlier', names: ['류성룡'], signedBirth: 1400, signedDeath: 1470 }),
    ]
    expect(pickRelationshipCandidate('류성룡', candidates, context)).toBeNull()
  })

  it('이름이 같으면 같은 국적 쪽을, 이미 쓴 인물은 건너뛴다', () => {
    const candidates = [
      candidate({ id: 'ming', names: ['진린'], signedBirth: 1543, signedDeath: 1607 }),
      candidate({
        id: 'joseon',
        names: ['진린'],
        signedBirth: 1550,
        historicalCountryId: 'hist-joseon',
      }),
    ]
    expect(pickRelationshipCandidate('진린', candidates, context)?.id).toBe('joseon')
    expect(
      pickRelationshipCandidate('진린', candidates, {
        ...context,
        usedIds: new Set(['joseon']),
      })?.id,
    ).toBe('ming')
  })

  it('세 글자 이상이면 부분 일치(별칭 포함)도 받고, 두 글자 부분 일치는 받지 않는다', () => {
    const candidates = [
      candidate({ id: 'ryu', names: ['류성룡', '서애'], signedBirth: 1542, signedDeath: 1607 }),
    ]
    expect(pickRelationshipCandidate('서애 류성룡', candidates, context)?.id).toBe('ryu')
    expect(pickRelationshipCandidate('서애', candidates, context)?.id).toBe('ryu')
    expect(pickRelationshipCandidate('류성', candidates, context)).toBeNull()
  })

  it('두음법칙 표기만 다르면 같은 사람(류성룡 ↔ 유성룡)', () => {
    const candidates = [
      candidate({ id: 'ryu', names: ['류성룡'], signedBirth: 1542, signedDeath: 1607 }),
    ]
    expect(pickRelationshipCandidate('유성룡', candidates, context)?.id).toBe('ryu')
  })

  it('재위 왕호도 이름으로 본다', () => {
    const candidates = [
      candidate({ id: 'alexander-2', names: ['로마노프알렉산드르'], signedBirth: 1818, signedDeath: 1881 }),
      candidate({
        id: 'alexander-1',
        names: ['로마노프알렉산드르', '알렉산드르 1세'],
        signedBirth: 1777,
        signedDeath: 1825,
      }),
    ]
    expect(
      pickRelationshipCandidate('알렉산드르 1세', candidates, {
        ...context,
        selfStartSigned: 1769,
        selfEndSigned: 1821,
      })?.id,
    ).toBe('alexander-1')
  })

  it('부모가 같은 형제자매·이 인물의 자녀는 가족이라 고르지 않는다', () => {
    const candidates = [
      candidate({ id: 'brother', names: ['이요신'], parentIds: ['p-father'], signedBirth: 1554 }),
      candidate({ id: 'son', names: ['이회'], parentIds: ['p-self'], signedBirth: 1567 }),
    ]
    const familyContext = {
      ...context,
      selfId: 'p-self',
      selfParentIds: new Set(['p-father']),
    }
    expect(pickRelationshipCandidate('이요신', candidates, familyContext)).toBeNull()
    expect(pickRelationshipCandidate('이회', candidates, familyContext)).toBeNull()
  })
})

describe('normalizeInitialSound', () => {
  it('첫 음절 초성 ㄹ·ㄴ을 남한식으로', () => {
    expect(normalizeInitialSound('류성룡')).toBe('유성룡')
    expect(normalizeInitialSound('리순신')).toBe('이순신')
    expect(normalizeInitialSound('로무현')).toBe('노무현')
    expect(normalizeInitialSound('녀진')).toBe('여진')
    expect(normalizeInitialSound('나폴레옹')).toBe('나폴레옹')
    expect(normalizeInitialSound('Napoleon')).toBe('Napoleon')
  })
})
