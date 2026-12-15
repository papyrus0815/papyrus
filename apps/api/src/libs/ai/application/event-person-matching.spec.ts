import {
  type EventPersonMatchRow,
  extractCjkName,
  formatLifeLabel,
  matchEventPersonCandidate,
  personSearchTokens,
  splitKoreanOrdinal,
  splitLatinOrdinal,
} from './event-person-matching'

function row(overrides: Partial<EventPersonMatchRow>): EventPersonMatchRow {
  return {
    name: '',
    middleName: null,
    surname: null,
    originalName: null,
    nameDisplayOrder: 'western',
    nicknames: [],
    regnalNames: [],
    birthYear: null,
    deathYear: null,
    ...overrides,
  }
}

describe('event-person-matching — 서수 분리', () => {
  it('한글 이름의 N세를 뗀다', () => {
    expect(splitKoreanOrdinal('스피티흐네프1세')).toEqual({
      core: '스피티흐네프',
      ordinal: 1,
    })
    expect(splitKoreanOrdinal('루이14세')).toEqual({
      core: '루이',
      ordinal: 14,
    })
    expect(splitKoreanOrdinal('비티슬라프')).toEqual({
      core: '비티슬라프',
      ordinal: null,
    })
  })

  it('원어 이름의 로마 숫자·발음 기호를 정리한다', () => {
    expect(splitLatinOrdinal('Spytihněv I.')).toEqual({
      core: 'spytihnev',
      ordinal: 1,
    })
    expect(splitLatinOrdinal('Louis XIV')).toEqual({
      core: 'louis',
      ordinal: 14,
    })
    // 대문자 로마 숫자만 서수 — 'Li'는 이름
    expect(splitLatinOrdinal('Wang Li')).toEqual({
      core: 'wangli',
      ordinal: null,
    })
    expect(splitLatinOrdinal('John Mill')).toEqual({
      core: 'johnmill',
      ordinal: null,
    })
  })
})

describe('matchEventPersonCandidate', () => {
  const spytihnev = row({
    name: '스피티흐네프 1세',
    originalName: 'Spytihněv I.',
    birthYear: 875,
    deathYear: 915,
  })

  it('표기만 다른 같은 군주(같은 서수 + 사건 시기 생존)는 자동으로 잇는다', () => {
    expect(
      matchEventPersonCandidate({ name: '스피티흐네 1세' }, spytihnev, 895),
    ).toMatchObject({
      kind: 'confident',
    })
  })

  it('원어 이름이 같으면 한글 표기가 달라도 잇는다', () => {
    expect(
      matchEventPersonCandidate(
        { name: '스피티흐녜프 1세', originalName: 'Spytihnev I' },
        spytihnev,
        null,
      ),
    ).toMatchObject({ kind: 'confident' })
  })

  it('성이 왕조 이름으로 들어간 인물은 이름만으로 찾되, 사용자에게 확인받는다', () => {
    const premyslid = row({
      surname: '프르셰미슬',
      name: '스피티흐네',
      birthYear: 875,
      deathYear: 915,
    })
    expect(
      matchEventPersonCandidate({ name: '스피티흐네 1세' }, premyslid, 895),
    ).toMatchObject({
      kind: 'possible',
    })
    expect(
      matchEventPersonCandidate({ name: '스피티흐네프 1세' }, premyslid, 895),
    ).toMatchObject({
      kind: 'possible',
    })
  })

  it('이름만 같은 다른 사람(빌헬름 2세 ↔ 빌헬름 카이텔)을 자동으로 잇지 않는다', () => {
    const keitel = row({
      name: '빌헬름',
      surname: '카이텔',
      birthYear: 1882,
      deathYear: 1946,
    })
    const verdict = matchEventPersonCandidate(
      { name: '빌헬름 2세' },
      keitel,
      1914,
    )
    expect(verdict?.kind).not.toBe('confident')
  })

  it('서수가 다르면 어떤 경우에도 잇지 않는다', () => {
    const friedrich1 = row({
      name: '프리드리히 1세',
      birthYear: 1657,
      deathYear: 1713,
    })
    expect(
      matchEventPersonCandidate({ name: '프리드리히 2세' }, friedrich1, 1701),
    ).toBeNull()
    expect(
      matchEventPersonCandidate(
        { name: '스피티흐네프 2세', originalName: 'Spytihněv II' },
        spytihnev,
        null,
      ),
    ).toBeNull()
  })

  it('재위 왕호로도 찾는다', () => {
    const person = row({
      surname: '프르셰미슬',
      name: '스피티흐네프',
      regnalNames: ['스피티흐네프 1세'],
      birthYear: 875,
      deathYear: 915,
    })
    expect(
      matchEventPersonCandidate({ name: '스피티흐네프 1세' }, person, 895),
    ).toMatchObject({
      kind: 'confident',
    })
  })

  it('표기는 비슷해도 서수를 모르고 시기도 확인되지 않으면 묻는다', () => {
    const person = row({ name: '스피티흐녜프' })
    expect(
      matchEventPersonCandidate({ name: '스피티흐네프' }, person, null),
    ).toMatchObject({
      kind: 'possible',
    })
  })

  it('사건 시기와 맞지 않는 인물은 제외한다', () => {
    expect(
      matchEventPersonCandidate({ name: '스피티흐네 1세' }, spytihnev, 1200),
    ).toBeNull()
  })

  it('이름 그대로 같으면 예전처럼 잇는다', () => {
    const person = row({
      surname: '이',
      name: '순신',
      nameDisplayOrder: 'eastern',
    })
    expect(
      matchEventPersonCandidate({ name: '이순신' }, person, null),
    ).toMatchObject({
      kind: 'confident',
    })
  })

  it('외래어 표기 흔들림(킬↔힐, 리히↔리크)만 다르면 같은 인물로 잇는다 — 서수는 그대로 지킨다', () => {
    const childebert = row({ name: '힐데베르트 1세', birthYear: 497, deathYear: 558 })
    expect(
      matchEventPersonCandidate({ name: '킬데베르트 1세' }, childebert, 524),
    ).toMatchObject({ kind: 'confident' })
    expect(
      matchEventPersonCandidate({ name: '킬데베르트 2세' }, childebert, 524),
    ).toBeNull()
    const theuderic = row({ name: '테우데리크 2세', birthYear: 587, deathYear: 613 })
    expect(
      matchEventPersonCandidate({ name: '테우데리히 2세' }, theuderic, 600),
    ).toMatchObject({ kind: 'confident' })
  })
})

describe('matchEventPersonCandidate — 한자·가나 원어 이름', () => {
  const yuanShikai = row({
    surname: '위안',
    name: '스카이',
    nameDisplayOrder: 'eastern',
    originalName: '袁世凱',
    birthYear: 1859,
    deathYear: 1916,
  })

  it('한자음과 원지음처럼 한글이 달라도 한자가 같으면 같은 인물', () => {
    expect(
      matchEventPersonCandidate({ name: '원세개', originalName: 'Yuan Shikai (袁世凱)' }, yuanShikai, 1895),
    ).toMatchObject({ kind: 'confident' })
  })

  it('한자가 같아도 사건 시기와 생몰이 맞지 않으면 잇지 않는다(동명이인)', () => {
    expect(
      matchEventPersonCandidate({ name: '원세개', originalName: '袁世凱' }, yuanShikai, 1700),
    ).toBeNull()
  })

  it('한자가 다르면 한자로는 잇지 않는다', () => {
    expect(
      matchEventPersonCandidate({ name: '원세개', originalName: '袁世勳' }, yuanShikai, 1895),
    ).toBeNull()
  })

  it('가나도 비교한다', () => {
    const person = row({ surname: '나쓰메', name: '소세키', originalName: '夏目 漱石', birthYear: 1867, deathYear: 1916 })
    expect(
      matchEventPersonCandidate({ name: '나츠메 소오세키', originalName: '夏目漱石' }, person, 1905),
    ).toMatchObject({ kind: 'confident' })
  })

  it('extractCjkName은 한자·가나만 남긴다', () => {
    expect(extractCjkName('Tokugawa Nariaki (徳川斉昭)')).toBe('徳川斉昭')
    expect(extractCjkName('和田 維四郎')).toBe('和田維四郎')
    expect(extractCjkName('Otto von Bismarck')).toBe('')
  })
})

describe('personSearchTokens', () => {
  it('원어 이름 괄호 속 한자도 검색어로 넣는다', () => {
    expect(personSearchTokens([{ name: '원세개', originalName: 'Yuan Shikai (袁世凱)' }])).toContain('袁世凱')
  })


  it('서수를 떼고 표기 흔들림 대비 조각과 원어 이름을 넣는다', () => {
    const tokens = personSearchTokens([
      { name: '스피티흐네프 1세', originalName: 'Spytihněv I.' },
    ])
    expect(tokens).toEqual(
      expect.arrayContaining([
        '스피티흐네프',
        '스피티흐네',
        'spytihnev',
        'Spytihněv',
      ]),
    )
    expect(tokens).not.toContain('1세')
  })
})

describe('formatLifeLabel', () => {
  it('생몰년을 보인다', () => {
    expect(formatLifeLabel(875, 915)).toBe('875–915')
    expect(formatLifeLabel(-63, 14)).toBe('기원전 63–14')
    expect(formatLifeLabel(null, null)).toBeNull()
  })
})
