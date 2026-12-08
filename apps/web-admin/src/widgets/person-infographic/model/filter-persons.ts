/**
 * 인물 목록 필터 술어(predicate) 정본.
 *
 * 우측 인포그래픽(infographic-content)과 좌측 인물 목록 사이드바(person-list)가 **같은 집합**을
 * 보여야 하므로 필터 규칙을 한 곳에 둔다. 검색어는 호출부가 넘긴다 — 인포그래픽은 입력 디바운스된
 * 값을, 사이드바는 store 값을 쓰기 때문(둘 다 결국 store.query로 수렴).
 */
import {
  matchesScopes,
  type AliveFilter,
  type MultiScopes,
  type ScopeKind,
} from './filter.store'
import type { AdaptedPerson } from './types'

export interface PersonFilterCriteria {
  scopes: MultiScopes
  minInfluence: number
  aliveFilter: AliveFilter
  /** 검색어 (trim 전 원문 허용) */
  query: string
  /** 고정(핀)한 인물만 보기 여부 */
  pinnedOnly?: boolean
  /** 고정된 인물 ID 집합 */
  pinnedIds?: ReadonlySet<string>
}

export interface PersonFacetCounts {
  era: Record<string, number>
  region: Record<string, number>
  field: Record<string, number>
  country: Record<string, number>
  globalRegion: Record<string, number>
  globalField: Record<string, number>
  total: number
}

export function filterPersons(
  all: AdaptedPerson[],
  {
    scopes,
    minInfluence,
    aliveFilter,
    query,
    pinnedOnly = false,
    pinnedIds,
  }: PersonFilterCriteria,
): AdaptedPerson[] {
  // scope 매칭 정본은 filter.store의 matchesScopes (era.key 주입) — 인라인 재구현 금지.
  let arr = all.filter((person) =>
    matchesScopes(person, scopes, (candidate) => candidate.era.key),
  )
  if (pinnedOnly) {
    arr = arr.filter((person) => Boolean(pinnedIds?.has(person.id)))
  }
  if (minInfluence > 0) {
    arr = arr.filter((person) => person.influence >= minInfluence)
  }
  if (aliveFilter === 'alive') {
    arr = arr.filter((person) => person.isAlive)
  } else if (aliveFilter === 'dead') {
    arr = arr.filter((person) => !person.isAlive)
  }
  const trimmed = query.trim().toLowerCase()
  if (trimmed) {
    arr = arr.filter((person) => person.searchText.includes(trimmed))
  }
  return arr
}

/**
 * 상단 드롭다운과 상세 필터 시트가 공유하는 패싯 카운트 정본.
 * 각 카테고리 옵션 수는 자기 카테고리를 제외한 나머지 활성 필터(검색어·영향력·생존·타 스코프)를 반영한다.
 */
export function computePersonFacetCounts(
  all: AdaptedPerson[],
  {
    scopes,
    minInfluence,
    aliveFilter,
    query,
    pinnedOnly = false,
    pinnedIds,
  }: PersonFilterCriteria,
): PersonFacetCounts {
  const trimmed = query.trim().toLowerCase()
  const passNonScope = (person: AdaptedPerson) =>
    (!pinnedOnly || Boolean(pinnedIds?.has(person.id))) &&
    (!trimmed || person.searchText.includes(trimmed)) &&
    (minInfluence <= 0 || (person.influence ?? 0) >= minInfluence) &&
    (aliveFilter === 'all' ||
      (aliveFilter === 'alive' ? person.isAlive : !person.isAlive))

  const tallyExcluding = (
    exclude: ScopeKind,
    keyFn: (person: AdaptedPerson) => string,
  ): Record<string, number> => {
    const nextScopes = { ...scopes, [exclude]: [] }
    const countMap: Record<string, number> = {}
    for (const person of all) {
      if (!passNonScope(person)) continue
      if (
        !matchesScopes(person, nextScopes, (candidate) => candidate.era.key)
      ) {
        continue
      }
      const bucketKey = keyFn(person)
      countMap[bucketKey] = (countMap[bucketKey] || 0) + 1
    }
    return countMap
  }

  const globalRegion: Record<string, number> = {}
  const globalField: Record<string, number> = {}
  for (const person of all) {
    globalRegion[person.region] = (globalRegion[person.region] || 0) + 1
    globalField[person.field] = (globalField[person.field] || 0) + 1
  }

  return {
    era: tallyExcluding('era', (person) => person.era.key),
    region: tallyExcluding('region', (person) => person.region),
    field: tallyExcluding('field', (person) => person.field),
    country: tallyExcluding('country', (person) => person.country),
    globalRegion,
    globalField,
    total: all.length,
  }
}
