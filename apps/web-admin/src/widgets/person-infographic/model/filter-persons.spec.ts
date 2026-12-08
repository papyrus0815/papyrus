import { ERAS } from './constants'
import { computePersonFacetCounts, filterPersons } from './filter-persons'
import type { AdaptedPerson } from './types'

const samplePersons: AdaptedPerson[] = [
  {
    id: 'sejong',
    name: '세종',
    country: '조선',
    region: '아시아',
    field: '정치·군주',
    era: ERAS.find((era) => era.key === 'medieval')!,
    born: 1397,
    died: 1450,
    activityYear: 1434,
    isMonarch: true,
    isHeadOfState: false,
    isAlive: false,
    age: 53,
    influence: 95,
    primaryTitle: '제4대 국왕',
    faction: '전주 이씨',
    biography: '훈민정음 창제',
    profileImageUrl: null,
    searchText: '세종 조선 아시아 정치·군주 전주 이씨',
  },
  {
    id: 'newton',
    name: '아이작 뉴턴',
    country: '영국',
    region: '유럽',
    field: '과학',
    era: ERAS.find((era) => era.key === 'early')!,
    born: 1643,
    died: 1727,
    activityYear: 1685,
    isMonarch: false,
    isHeadOfState: false,
    isAlive: false,
    age: 84,
    influence: 98,
    primaryTitle: '물리학자',
    faction: '',
    biography: '만유인력',
    profileImageUrl: null,
    searchText: '아이작 뉴턴 영국 유럽 과학 물리학자',
  },
]

const emptyScopes = {
  era: [],
  region: [],
  field: [],
  country: [],
}

describe('filterPersons & computePersonFacetCounts — pinnedOnly 고정 인물 필터', () => {
  it('pinnedOnly=true이면 고정된 인물만 필터링하고 패싯 카운트에도 동일하게 반영한다', () => {
    const pinnedIds = new Set(['sejong'])

    const filtered = filterPersons(samplePersons, {
      scopes: emptyScopes,
      minInfluence: 0,
      aliveFilter: 'all',
      query: '',
      pinnedOnly: true,
      pinnedIds,
    })

    expect(filtered.map((person) => person.id)).toEqual(['sejong'])

    const facets = computePersonFacetCounts(samplePersons, {
      scopes: emptyScopes,
      minInfluence: 0,
      aliveFilter: 'all',
      query: '',
      pinnedOnly: true,
      pinnedIds,
    })

    expect(facets.country['조선']).toBe(1)
    expect(facets.country['영국']).toBeUndefined()
    expect(facets.field['정치·군주']).toBe(1)
    expect(facets.field['과학']).toBeUndefined()
  })
})
