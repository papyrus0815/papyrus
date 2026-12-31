import type { PickerPerson } from '@/shared/ui/person-picker/person-picker.lib'

import {
  ageLabel,
  couldTakePart,
  eventMomentOf,
  LINEUP_MAX,
  lineupPeople,
  officeLabel,
  sideFromNation,
} from './person-lineup-model'

const person = (over: Partial<PickerPerson>) =>
  ({ id: 'p', name: '아무개', birthEra: 'AD', deathEra: 'AD', ...over }) as PickerPerson
const waterloo = eventMomentOf('1815-06-18', 1815)

describe('ageLabel', () => {
  it('생일이 지났는지까지 따져 만 나이를 적는다', () => {
    // 나폴레옹 1769-08-15 / 웰링턴 1769-05-01
    expect(ageLabel(person({ birthYear: 1769, birthMonth: 8, birthDay: 15 }), waterloo)).toBe('당시 45세')
    expect(ageLabel(person({ birthYear: 1769, birthMonth: 5, birthDay: 1 }), waterloo)).toBe('당시 46세')
  })
  it('월·일을 모르면 어림임을 밝힌다', () => {
    expect(ageLabel(person({ birthYear: 1769 }), waterloo)).toBe('당시 46세 무렵')
    expect(
      ageLabel(person({ birthYear: 1769, birthMonth: 8, birthDay: 15 }), eventMomentOf('1815-01-01', 1815)),
    ).toBe('당시 46세 무렵')
  })
  it('태어나기 전이거나 세상을 떠난 뒤면 나이를 적지 않는다', () => {
    expect(ageLabel(person({ birthYear: 1820 }), waterloo)).toBeNull()
    expect(ageLabel(person({ birthYear: 1750, deathYear: 1805 }), waterloo)).toBeNull()
  })
  it('기원전에서 기원후로 넘어가도 0년을 세지 않는다', () => {
    expect(ageLabel(person({ birthEra: 'BC', birthYear: 1 }), { year: 1, month: null, day: null })).toBe('당시 1세 무렵')
  })
})

const king = (startYear: number, endYear: number, over = {}) =>
  ({
    sovereignReigns: [
      {
        positionDefinition: { title: '국왕', positionType: 'HEAD_OF_STATE' },
        historicalCountry: { id: 'pr', name: '프로이센 왕국' },
        startEra: 'AD',
        startYear,
        endEra: 'AD',
        endYear,
        ...over,
      },
    ],
  }) as unknown as Partial<PickerPerson>

describe('officeLabel', () => {
  it('이름이 같은 두 사람을 당시 직위로 가른다', () => {
    expect(officeLabel(person({ birthYear: 1770, ...king(1797, 1840) }), waterloo)).toBe('프로이센 왕국 국왕')
    expect(officeLabel(person({ birthYear: 1795, ...king(1840, 1861) }), waterloo)).toBe('훗날 프로이센 왕국 국왕')
    expect(officeLabel(person({ birthYear: 1750, ...king(1780, 1797) }), waterloo)).toBe('전 프로이센 왕국 국왕')
    expect(officeLabel(person({ birthYear: 1770 }), waterloo)).toBeNull()
  })
  it('같은 해에 끝났거나 시작한 직위는 월·일까지 따진다', () => {
    expect(officeLabel(person(king(1800, 1815, { endMonth: 6, endDay: 1 })), waterloo)).toBe('전 프로이센 왕국 국왕')
    expect(officeLabel(person(king(1815, 1820, { startMonth: 7, startDay: 1 })), waterloo)).toBe('훗날 프로이센 왕국 국왕')
    expect(officeLabel(person(king(1815, 1820)), waterloo)).toBe('프로이센 왕국 국왕')
  })
})

describe('couldTakePart', () => {
  it('어린아이·태어나기 전·떠난 뒤는 아니고, 모르면 막지 않는다', () => {
    expect(couldTakePart(person({ birthYear: 1808, deathYear: 1873 }), waterloo)).toBe(false)
    expect(couldTakePart(person({ birthYear: 1880 }), waterloo)).toBe(false)
    expect(couldTakePart(person({ deathYear: 1805 }), waterloo)).toBe(false)
    expect(couldTakePart(person({}), waterloo)).toBe(true)
    expect(couldTakePart(person({ birthYear: 1769, deathYear: 1821 }), waterloo)).toBe(true)
  })
  it('어려도 그때 왕이었으면 나설 수 있다', () => {
    expect(couldTakePart(person({ birthYear: 1805, ...king(1810, 1840) }), waterloo)).toBe(true)
  })
})

describe('sideFromNation', () => {
  it('당시 직위의 나라, 국적 순으로 참여국의 진영을 따른다', () => {
    const ruler = person({ countryId: 'de', ...king(1797, 1840) })
    expect(sideFromNation(ruler, waterloo, { 'h:pr': 'B', 'm:de': 'A' })).toBe('B')
    expect(sideFromNation(person({ countryId: 'de' }), waterloo, { 'm:de': 'A' })).toBe('A')
    expect(sideFromNation(person({ countryId: 'jp' }), waterloo, { 'm:de': 'A' })).toBeNull()
  })
})

describe('lineupPeople', () => {
  const context = { fromYear: 1815, toYear: 1815, countryIds: ['fr'] }
  it('참여국의 당시 군주, 사진 있는 인물 순으로 세우고, 아이와 그때 없던 사람은 뺀다. 다른 나라는 따로 묶는다', () => {
    const people = [
      person({ id: 'far', name: '가', birthYear: 1770, deathYear: 1840 }),
      person({ id: 'child', name: '나', birthYear: 1808, deathYear: 1873, countryId: 'fr' }),
      person({ id: 'plain', name: '다', birthYear: 1770, deathYear: 1840, countryId: 'fr' }),
      person({ id: 'photo', name: '라', birthYear: 1770, deathYear: 1840, countryId: 'fr', profileImageUrl: '/a.jpg' }),
      person({ id: 'king', name: '하', birthYear: 1770, deathYear: 1840, countryId: 'fr', ...king(1797, 1840) }),
      person({ id: 'later', name: '마', birthYear: 1880, deathYear: 1950, countryId: 'fr' }),
    ]
    const { main, others } = lineupPeople(people, context)
    expect(main.map((found) => found.id)).toEqual(['king', 'photo', 'plain'])
    expect(others.map((found) => found.id)).toEqual(['far'])
  })
  it('많아도 한도까지만 세우고, 맥락이 없으면 아무도 세우지 않는다', () => {
    const crowd = Array.from({ length: 30 }, (_, order) => person({ id: `p${order}`, birthYear: 1770, countryId: 'fr' }))
    expect(lineupPeople(crowd, context).main).toHaveLength(LINEUP_MAX)
    expect(lineupPeople(crowd, undefined)).toEqual({ main: [], others: [] })
  })
})
