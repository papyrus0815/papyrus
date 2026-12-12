import { type EventOverviewNode, type EventOverviewRelation } from '@/shared/api/event-overview'

import { buildChainMindmap } from './chain-mindmap.lib'

const node = (id: string, parentEventId: string | null, startDate: string): EventOverviewNode =>
  ({
    id,
    title: id.toUpperCase(),
    parentEventId,
    startDate,
    kind: 'SINGLE',
    phases: [],
  }) as unknown as EventOverviewNode

const relation = (id: string, fromId: string, toId: string, type: EventOverviewRelation['type'] = 'LED_TO'): EventOverviewRelation => ({
  id,
  fromId,
  toId,
  type,
  description: null,
  external: null,
})

const root = node('root', null, '1789-01-01')
const ordered = ['a', 'b', 'c', 'd', 'x', 'lonely'].map((id, index) => node(id, 'root', `179${index}-01-01`))
const base = { root, ordered, numberById: new Map<string, string>(), colorOf: () => null, hiddenTypes: new Set<EventOverviewRelation['type']>() }

describe('buildChainMindmap', () => {
  it('관련 사건만 — 사슬 머리가 가운데에서 뻗고 원인 → 결과로 이어진다', () => {
    const data = buildChainMindmap({
      ...base,
      relations: [relation('r1', 'a', 'b'), relation('r2', 'b', 'c'), relation('r3', 'x', 'd', 'CONCURRENT')],
    })
    expect(data.chainCount).toBe(2)
    expect(data.tree.children.map((child) => child.id)).toEqual(['a', 'd'])
    const a = data.tree.children[0]
    expect(a.children.map((child) => child.id)).toEqual(['b'])
    expect(a.children[0].children.map((child) => child.id)).toEqual(['c'])
    /* 관계 없는 사건은 그리지 않는다 */
    expect(data.specs.has('lonely')).toBe(false)
    expect(data.specs.get('b')?.hideTreeEdge).toBe(true)
    expect(data.relations).toHaveLength(3)
  })

  it('합류 원인은 결과 바로 위에 붙고, 바깥 사건은 ext: 마디', () => {
    const data = buildChainMindmap({
      ...base,
      relations: [
        relation('r1', 'a', 'b'),
        relation('r2', 'c', 'b'),
        { ...relation('r3', 'b', 'out'), external: { id: 'out', title: 'OUT', startDate: '1800-01-01', side: 'to' } },
      ],
    })
    /* 합류 원인 c는 새 사슬 머리가 아니라 결과 b 바로 위(같은 열)에 */
    expect(data.tree.children.map((child) => child.id)).toEqual(['a'])
    expect(data.tree.children[0].children.map((child) => child.id)).toEqual(['c', 'b'])
    expect(data.specs.get('ext:out')?.kind).toBe('external')
  })

  it('가운데 사건에 걸린 관계는 가운데를 다시 자식으로 붙이지 않는다(고리 → 무한 재귀 방지)', () => {
    const data = buildChainMindmap({
      ...base,
      relations: [
        { ...relation('r1', 'dijon', 'root', 'INFLUENCED'), external: { id: 'dijon', title: 'DIJON', startDate: '0500-01-01', side: 'from' } },
        relation('r2', 'root', 'a'),
      ],
    })
    expect(data.tree.children.map((child) => child.id).sort()).toEqual(['a', 'ext:dijon'])
    /* 어느 마디도 가운데를 자식으로 갖지 않는다 */
    const visit = (tree: typeof data.tree, depth: number): void => {
      expect(depth).toBeLessThan(10)
      for (const child of tree.children) {
        expect(child.id).not.toBe('root')
        visit(child, depth + 1)
      }
    }
    visit(data.tree, 0)
    /* 가운데와 바로 이은 관계 선이 곧 나무 선 — 보조 선이 아니고, 나무 선은 숨긴다 */
    expect(data.relations.map((edge) => edge.cross)).toEqual([false, false])
    expect(data.specs.get('ext:dijon')?.hideTreeEdge).toBe(true)
  })
})
