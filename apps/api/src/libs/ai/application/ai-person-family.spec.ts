import {
  type AiFamilyMention,
  classifyCandidate,
  type EgoFamilyContext,
  type FamilyPersonRow,
  matchingRowsFor,
  parseAiFamily,
  searchClausesFor,
} from '../domain/person-family-match'

const yearDate = (year: number) => new Date(Date.UTC(year, 0, 1))

function row(partial: Partial<FamilyPersonRow> & { id: string; name: string }): FamilyPersonRow {
  return {
    surname: null,
    middleName: null,
    nameDisplayOrder: null,
    originalName: null,
    gender: null,
    birthEra: 'AD',
    birthDate: null,
    deathEra: 'AD',
    deathDate: null,
    fatherId: null,
    motherId: null,
    adoptiveFatherId: null,
    adoptiveMotherId: null,
    nicknames: [],
    GovernmentTenures: [],
    ...partial,
  }
}

function mention(partial: Partial<AiFamilyMention> & Pick<AiFamilyMention, 'role' | 'name'>): AiFamilyMention {
  return {
    originalName: null,
    aliases: [],
    birthYear: null,
    deathYear: null,
    evidence: null,
    marriageRank: null,
    siblingLineage: null,
    isAdoptive: false,
    ...partial,
  }
}

// 세종(1397–1450)
const ego: EgoFamilyContext = {
  id: 'sejong',
  gender: 'MALE',
  birthSigned: 1397,
  deathSigned: 1450,
  fatherId: null,
  motherId: null,
  adoptiveFatherId: null,
  adoptiveMotherId: null,
  spouseIds: new Set(),
  childIds: new Set(['munjong']),
  siblingIds: new Set(),
}

const taejong = row({
  id: 'taejong',
  surname: '이',
  name: '방원',
  gender: 'MALE',
  birthDate: yearDate(1367),
  deathDate: yearDate(1422),
  GovernmentTenures: [{ regnalName: '태종' }],
})
const munjong = row({ id: 'munjong', surname: '이', name: '향', gender: 'MALE', birthDate: yearDate(1414), fatherId: 'sejong', GovernmentTenures: [{ regnalName: '문종' }] })
const sejo = row({ id: 'sejo', surname: '이', name: '유', gender: 'MALE', birthDate: yearDate(1417), fatherId: 'someone-else', GovernmentTenures: [{ regnalName: '세조' }] })

describe('가족 AI 찾기 — 이름 맞추기', () => {
  it('왕호로도 맞추고, 아버지 자리에 여성·나이가 안 맞는 동명이인은 거른다', () => {
    const youngNamesake = row({ id: 'young', name: '태종', gender: 'MALE', birthDate: yearDate(1500) })
    const femaleNamesake = row({ id: 'female', name: '태종', gender: 'FEMALE', birthDate: yearDate(1360) })
    expect(
      matchingRowsFor(mention({ role: 'father', name: '태종' }), [taejong, youngNamesake, femaleNamesake], ego).map((item) => item.id),
    ).toEqual(['taejong'])
  })

  it('띄어쓰기·가운뎃점은 무시하고, AI 생년과 5년 넘게 다르면 다른 사람으로 본다', () => {
    expect(matchingRowsFor(mention({ role: 'father', name: '이 방원' }), [taejong], ego)).toHaveLength(1)
    expect(matchingRowsFor(mention({ role: 'father', name: '이방원', birthYear: 1380 }), [taejong], ego)).toHaveLength(0)
  })

  it('AI가 준 다른 표기로도 맞춘다', () => {
    const charles = row({ id: 'charles', name: '샤를 2세', gender: 'MALE', birthDate: yearDate(1414) })
    expect(matchingRowsFor(mention({ role: 'child', name: '카를 2세' }), [charles], ego)).toHaveLength(0)
    expect(
      matchingRowsFor(mention({ role: 'child', name: '카를 2세', aliases: ['샤를 2세'] }), [charles], ego),
    ).toHaveLength(1)
  })

  it('한글 이름은 성/이름으로 나눠 DB에서 찾는 조건을 만든다', () => {
    expect(searchClausesFor({ name: '이방원', originalName: null })).toEqual(
      expect.arrayContaining([
        { surname: '이', name: '방원' },
        { surname: '이방', name: '원' },
      ]),
    )
  })
})

describe('가족 AI 찾기 — 상태', () => {
  it('이미 이어진 자녀는 LINKED, 다른 아버지가 있는 자녀는 CONFLICT, 없으면 UNREGISTERED', () => {
    expect(classifyCandidate(mention({ role: 'child', name: '문종' }), [munjong], ego).status).toBe('LINKED')
    const conflict = classifyCandidate(mention({ role: 'child', name: '세조' }), [sejo], ego)
    expect(conflict).toMatchObject({ status: 'CONFLICT', currentId: 'someone-else' })
    expect(classifyCandidate(mention({ role: 'child', name: '안평대군' }), [], ego).status).toBe('UNREGISTERED')
  })

  it('아버지 자리가 차 있으면 CONFLICT, 같은 이름이 여럿이면 AMBIGUOUS', () => {
    const withFather = { ...ego, fatherId: 'other-father' }
    expect(classifyCandidate(mention({ role: 'father', name: '태종' }), [taejong], withFather)).toMatchObject({
      status: 'CONFLICT',
      currentId: 'other-father',
    })
    const twin = row({ ...taejong, id: 'taejong-2' })
    expect(classifyCandidate(mention({ role: 'father', name: '태종' }), [taejong, twin], ego).status).toBe('AMBIGUOUS')
    expect(classifyCandidate(mention({ role: 'father', name: '태종' }), [taejong], ego).status).toBe('MATCHED')
  })
})

describe('가족 AI 찾기 — 이미 이어진 가족과 느슨하게 맞추기', () => {
  // 앨버트(1819–1861)의 이어진 자녀 — 성이 붙고 이름이 길다
  const albert: EgoFamilyContext = {
    ...ego,
    id: 'albert',
    birthSigned: 1819,
    deathSigned: 1861,
    childIds: new Set(['victoria', 'alice', 'henry-1']),
  }
  const house = '작센코부르크고타'
  const victoria = row({ id: 'victoria', surname: house, name: '빅토리아', gender: 'FEMALE', birthDate: yearDate(1840) })
  const alice = row({ id: 'alice', surname: house, name: '앨리스 모드 메리', gender: 'FEMALE', birthDate: yearDate(1843) })
  const henryFirst = row({ id: 'henry-1', name: '하인리히', middleName: null, birthDate: yearDate(1850) })
  const stranger = row({ id: 'stranger', surname: '하노버', name: '빅토리아', gender: 'FEMALE', birthDate: yearDate(1840) })
  const rows = [victoria, alice, henryFirst, stranger]

  it('칭호를 떼거나 첫 이름이 같으면 이미 이어진 자녀로 맞춰 LINKED', () => {
    const victoriaMatches = matchingRowsFor(mention({ role: 'child', name: '빅토리아 왕녀' }), rows, albert)
    expect(victoriaMatches.map((item) => item.id)).toEqual(['victoria'])
    expect(classifyCandidate(mention({ role: 'child', name: '빅토리아 왕녀' }), victoriaMatches, albert).status).toBe('LINKED')
    expect(matchingRowsFor(mention({ role: 'child', name: '앨리스 왕녀' }), rows, albert).map((item) => item.id)).toEqual(['alice'])
    expect(matchingRowsFor(mention({ role: 'child', name: '빅토리아왕녀' }), rows, albert).map((item) => item.id)).toEqual(['victoria'])
  })

  it('이어지지 않은 동명이인·서수가 다른 사람·다른 역할은 맞추지 않는다', () => {
    // 이어진 자녀가 아닌 하노버 빅토리아는 느슨한 맞추기 대상이 아니다
    expect(matchingRowsFor(mention({ role: 'spouse', name: '빅토리아 여왕' }), rows, albert)).toEqual([])
    expect(matchingRowsFor(mention({ role: 'child', name: '하인리히 2세' }), rows, albert)).toEqual([])
    expect(matchingRowsFor(mention({ role: 'child', name: '헬레나 왕녀' }), rows, albert)).toEqual([])
    // 생년이 5년 넘게 다르면 같은 이름이어도 다른 사람
    expect(matchingRowsFor(mention({ role: 'child', name: '빅토리아 왕녀', birthYear: 1860 }), rows, albert)).toEqual([])
  })
})

describe('가족 AI 찾기 — 응답 읽기', () => {
  it('이름 없는 사람·중복은 버리고, 알 수 없는 서열·계통 값은 비운다', () => {
    const parsed = parseAiFamily(
      JSON.stringify({
        members: [
          { role: 'father', name: '태종', birthYear: 1367, evidence: '태종의 셋째 아들이다.' },
          { role: 'father', name: '태종', evidence: '중복' },
          { role: 'child', name: '이름 미상의 딸', evidence: 'x' },
          { role: 'spouse', name: '소헌왕후', marriageRank: 'queen', evidence: '1408년 혼인' },
          { role: 'sibling', name: '양녕대군', siblingLineage: 'full', evidence: '형' },
          { role: 'uncle', name: '이방과', evidence: 'x' },
        ],
      }),
    )
    expect(parsed?.map((item) => [item.role, item.name, item.marriageRank, item.siblingLineage])).toEqual([
      ['father', '태종', null, null],
      ['spouse', '소헌왕후', null, null],
      ['sibling', '양녕대군', null, 'FULL'],
    ])
    expect(parseAiFamily('not json')).toBeNull()
  })
})
