import type { Ethnicity } from '@/shared/api/ethnicity'

import { buildEthnicityTree, lineageOf, selfAndDescendantIds } from './ethnicity-tree'

const ethnicity = (id: string, name: string, parentId: string | null, nameLocal: string | null = null): Ethnicity => ({
  id,
  name,
  nameLocal,
  description: null,
  thumbnailUrl: null,
  parentId,
  createdAt: '',
  updatedAt: '',
})

const LIST = [
  ethnicity('huns', '훈족', null, 'Huns'),
  ethnicity('goths', '고트족', 'east', 'Goths'),
  ethnicity('germanic', '게르만족', null, 'Germanic peoples'),
  ethnicity('east', '동게르만족', 'germanic'),
  ethnicity('gepids', '게피드족', 'east'),
  ethnicity('west', '서게르만족', 'germanic'),
]

describe('ethnicity-tree', () => {
  it('상위 민족 아래로 이름순 계보를 편다', () => {
    expect(buildEthnicityTree(LIST).map((row) => `${'  '.repeat(row.depth)}${row.ethnicity.name}`)).toEqual([
      '게르만족',
      '  동게르만족',
      '    게피드족',
      '    고트족',
      '  서게르만족',
      '훈족',
    ])
    const east = buildEthnicityTree(LIST).find((row) => row.ethnicity.id === 'east')
    expect(east).toMatchObject({ childCount: 2, isLastSibling: false })
  })

  it('검색하면 맞은 민족과 그 조상만 남긴다 (원어명도)', () => {
    const rows = buildEthnicityTree(LIST, 'goths')
    expect(rows.map((row) => [row.ethnicity.name, row.matched])).toEqual([
      ['게르만족', false],
      ['동게르만족', false],
      ['고트족', true],
    ])
  })

  it('순환 데이터도 빠뜨리거나 멈추지 않는다', () => {
    const cyclic = [ethnicity('a', '가', 'b'), ethnicity('b', '나', 'a')]
    expect(buildEthnicityTree(cyclic).map((row) => row.ethnicity.id).sort()).toEqual(['a', 'b'])
  })

  it('계보와 자기·하위 목록', () => {
    expect(lineageOf(LIST, 'goths').map((item) => item.name)).toEqual(['게르만족', '동게르만족', '고트족'])
    expect([...selfAndDescendantIds(LIST, 'east')].sort()).toEqual(['east', 'gepids', 'goths'])
  })
})
