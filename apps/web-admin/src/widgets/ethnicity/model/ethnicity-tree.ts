/**
 * 민족 계보 — 상위 민족(parentId)으로 나무를 만들고 한 줄 목록으로 편다.
 * 검색하면 맞는 민족과 그 조상만 남긴다(어디에 딸렸는지 보이게).
 */
import type { Ethnicity } from '@/shared/api/ethnicity'

export interface EthnicityTreeRow {
  ethnicity: Ethnicity
  depth: number
  /** 같은 부모의 마지막 자식인가 — 계보 선을 그리는 데 쓴다 */
  isLastSibling: boolean
  /** 검색어와 직접 맞았나 (조상이라 남은 줄은 false) */
  matched: boolean
  childCount: number
}

export function normalizeEthnicitySearch(text: string | null | undefined): string {
  return (text ?? '').toLowerCase().replace(/\s+/g, '')
}

function byKoreanName(left: Ethnicity, right: Ethnicity): number {
  return left.name.localeCompare(right.name, 'ko')
}

export function buildEthnicityTree(list: Ethnicity[], query = ''): EthnicityTreeRow[] {
  const byId = new Map(list.map((ethnicity) => [ethnicity.id, ethnicity]))
  const childrenOf = new Map<string | null, Ethnicity[]>()
  for (const ethnicity of list) {
    // 부모가 목록에 없으면(삭제됨 등) 맨 위로
    const parentKey = ethnicity.parentId && byId.has(ethnicity.parentId) ? ethnicity.parentId : null
    childrenOf.set(parentKey, [...(childrenOf.get(parentKey) ?? []), ethnicity])
  }
  childrenOf.forEach((children) => children.sort(byKoreanName))

  const needle = normalizeEthnicitySearch(query)
  const matchedIds = new Set(
    list
      .filter(
        (ethnicity) =>
          !needle ||
          normalizeEthnicitySearch(ethnicity.name).includes(needle) ||
          normalizeEthnicitySearch(ethnicity.nameLocal).includes(needle),
      )
      .map((ethnicity) => ethnicity.id),
  )
  // 맞은 민족의 조상도 보인다
  const visibleIds = new Set<string>()
  for (const id of matchedIds) {
    let current: Ethnicity | undefined = byId.get(id)
    const seen = new Set<string>()
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      visibleIds.add(current.id)
      current = current.parentId ? byId.get(current.parentId) : undefined
    }
  }

  const rows: EthnicityTreeRow[] = []
  const placed = new Set<string>()
  const walk = (parentKey: string | null, depth: number) => {
    const children = (childrenOf.get(parentKey) ?? []).filter((child) => visibleIds.has(child.id))
    children.forEach((child, index) => {
      if (placed.has(child.id)) return // 순환 데이터 방어
      placed.add(child.id)
      rows.push({
        ethnicity: child,
        depth,
        isLastSibling: index === children.length - 1,
        matched: matchedIds.has(child.id),
        childCount: (childrenOf.get(child.id) ?? []).length,
      })
      walk(child.id, depth + 1)
    })
  }
  walk(null, 0)
  // 순환으로 어느 뿌리에도 닿지 않은 민족도 빠뜨리지 않는다
  list
    .filter((ethnicity) => visibleIds.has(ethnicity.id) && !placed.has(ethnicity.id))
    .sort(byKoreanName)
    .forEach((ethnicity) => {
      placed.add(ethnicity.id)
      rows.push({ ethnicity, depth: 0, isLastSibling: true, matched: matchedIds.has(ethnicity.id), childCount: 0 })
    })
  return rows
}

/** 뿌리부터 이 민족까지 — '게르만족 › 동게르만족 › 고트족' */
export function lineageOf(list: Ethnicity[], ethnicityId: string): Ethnicity[] {
  const byId = new Map(list.map((ethnicity) => [ethnicity.id, ethnicity]))
  const chain: Ethnicity[] = []
  const seen = new Set<string>()
  let current = byId.get(ethnicityId)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    chain.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return chain
}

/** 이 민족과 그 아래 — 상위 민족 고르기에서 뺀다(순환 방지) */
export function selfAndDescendantIds(list: Ethnicity[], ethnicityId: string | null | undefined): Set<string> {
  const excluded = new Set<string>()
  if (!ethnicityId) return excluded
  const queue = [ethnicityId]
  while (queue.length > 0) {
    const current = queue.shift() as string
    if (excluded.has(current)) continue
    excluded.add(current)
    list.filter((ethnicity) => ethnicity.parentId === current).forEach((child) => queue.push(child.id))
  }
  return excluded
}
