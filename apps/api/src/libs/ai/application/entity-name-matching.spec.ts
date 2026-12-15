import {
  entityNameCore,
  formatPolityPeriod,
  looseEnglishPolityDistance,
  looseEntityNameDistance,
  normalizeEntityName,
  sharedCorePrefixDistance,
} from './entity-name-matching'

describe('entity-name-matching', () => {
  it('꼬리 말(공국·왕국…)을 떼어 핵심 이름을 얻는다', () => {
    expect(entityNameCore(normalizeEntityName('니트라 공국'))).toBe('니트라')
    expect(entityNameCore(normalizeEntityName('브란덴부르크 선제후국'))).toBe(
      '브란덴부르크',
    )
    // 꼬리 말을 떼면 한 글자만 남는 이름은 그대로
    expect(entityNameCore('한국')).toBe('한국')
  })

  it('꼬리 말만 다르거나 표기가 조금 다르면 비슷한 후보로 본다', () => {
    expect(looseEntityNameDistance('니트라 공국', '니트라 후국')).toBe(1)
    expect(looseEntityNameDistance('대모라비아', '대모라비야')).not.toBeNull()
    expect(
      looseEntityNameDistance('바이에른 선제후국', '바이에른 선거후국'),
    ).not.toBeNull()
    expect(looseEntityNameDistance('한자 동맹', '한자동맹')).toBe(0)
  })

  it('짧거나 전혀 다른 이름은 후보로 보지 않는다', () => {
    expect(looseEntityNameDistance('청나라', '명나라')).toBeNull()
    expect(looseEntityNameDistance('오스만 제국', '무굴 제국')).toBeNull()
    expect(looseEntityNameDistance('프랑스 왕국', '스페인 왕국')).toBeNull()
  })

  it('존속 기간을 보인다', () => {
    expect(
      formatPolityPeriod({ era: 'AD', year: 833 }, { era: 'AD', year: 906 }),
    ).toBe('833–906')
    expect(
      formatPolityPeriod({ era: 'BC', year: 27 }, { era: null, year: null }),
    ).toBe('기원전 27–?')
    expect(
      formatPolityPeriod({ era: null, year: null }, { era: null, year: null }),
    ).toBeNull()
  })

  it('영문 국가명은 형태 말·철자 조금 차이까지 같은 나라 후보로 본다', () => {
    expect(looseEnglishPolityDistance('Ottoman Empire', 'ottoman empire')).toBe(0)
    expect(
      looseEnglishPolityDistance('Kingdom of the Franks', 'Frankish Kingdom'),
    ).toBeNull()
    expect(looseEnglishPolityDistance('Ottoman Sultanate', 'Ottoman Empire')).toBe(1)
    expect(looseEnglishPolityDistance('Byzantium', 'Byzantine Empire')).toBe(2)
    expect(looseEnglishPolityDistance('Ottoman Empire', 'Mughal Empire')).toBeNull()
  })

  it('음역만 다른 한글 이름은 앞 음절이 같으면 후보로 본다', () => {
    expect(sharedCorePrefixDistance('비잔틴 제국', '비잔티움 제국(동로마 제국)')).toBe(3)
    expect(sharedCorePrefixDistance('청나라', '명나라')).toBeNull()
    expect(sharedCorePrefixDistance('오스만 제국', '무굴 제국')).toBeNull()
    // 두 음절 이하 핵심 이름은 보지 않는다
    expect(sharedCorePrefixDistance('고려', '고구려')).toBeNull()
  })
})
