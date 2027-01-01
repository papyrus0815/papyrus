import type { EventOverviewNode, EventOverviewResponse } from '@/src/shared/api/types'
import { SIDE_OUTCOME_LABELS, type SideMembers } from './participants.lib'

export interface ChildOutcomeRow {
  node: EventOverviewNode
  /** '미국 및 동맹국 승리' */
  result: string
}

export interface ChildOutcomes {
  tallies: { members: SideMembers; counts: { label: string; count: number }[] }[]
  rows: ChildOutcomeRow[]
}

/** 하위 사건에 적힌 승패를 이 사건의 편끼리 모아 센다 */
export function collectChildOutcomes(
  overview: EventOverviewResponse | undefined,
  sideMembers: readonly SideMembers[],
): ChildOutcomes | null {
  if (!overview || sideMembers.length < 2) return null
  const parentOf = new Map(
    overview.descendants.flatMap((node) =>
      node.sides.map((side) => [side.id, side.parentSideId ?? null] as const),
    ),
  )
  const ownIds = new Set(sideMembers.map(({ side }) => side.id))
  /** 손자 사건의 편은 몇 단 위로 올라가야 이 사건의 편이 나온다 */
  const findOwnSide = (sideId: string) => {
    let current: string | null = sideId
    for (let hop = 0; current && hop < 8; hop += 1) {
      if (ownIds.has(current)) return current
      current = parentOf.get(current) ?? null
    }
    return null
  }

  const countsBySide = new Map<string, Map<string, number>>()
  const rows: ChildOutcomeRow[] = []
  for (const node of overview.descendants) {
    const results = new Map<string, string>()
    for (const side of node.sides) {
      const ownId = findOwnSide(side.id)
      if (ownId && side.outcome) results.set(ownId, side.outcome)
    }
    if (results.size === 0) continue
    for (const [ownId, outcome] of results) {
      const label = SIDE_OUTCOME_LABELS[outcome] ?? outcome
      const counts = countsBySide.get(ownId) ?? new Map<string, number>()
      counts.set(label, (counts.get(label) ?? 0) + 1)
      countsBySide.set(ownId, counts)
    }
    const winner = sideMembers.find(({ side }) => results.get(side.id) === 'VICTORY')
    const [firstId, firstOutcome] = [...results][0]
    const firstName = sideMembers.find(({ side }) => side.id === firstId)?.side.name
    const firstLabel = SIDE_OUTCOME_LABELS[firstOutcome] ?? firstOutcome
    rows.push({
      node,
      result: winner
        ? `${winner.side.name} 승리`
        : new Set(results.values()).size === 1 && results.size > 1
          ? firstLabel
          : `${firstName} ${firstLabel}`,
    })
  }
  if (rows.length === 0) return null
  return {
    rows,
    tallies: sideMembers
      .filter(({ side }) => countsBySide.has(side.id))
      .map((members) => ({
        members,
        counts: Object.values(SIDE_OUTCOME_LABELS)
          .filter((label, index, labels) => labels.indexOf(label) === index)
          .flatMap((label) => {
            const count = countsBySide.get(members.side.id)?.get(label)
            return count ? [{ label, count }] : []
          }),
      })),
  }
}

/** 하위 사건이 묶음 밖의 사건과 이어진 것 — 이 사건에 바로 이어진 것은 위에 이미 나온다 */
export function collectChildRelations(overview: EventOverviewResponse | undefined) {
  if (!overview) return []
  const titles = new Map(overview.descendants.map((node) => [node.id, node.title]))
  return overview.relations.flatMap((relation) => {
    const { external } = relation
    if (!external) return []
    const childId = relation.fromId === external.id ? relation.toId : relation.fromId
    const childTitle = titles.get(childId)
    return childTitle ? [{ relation, external, childTitle }] : []
  })
}
