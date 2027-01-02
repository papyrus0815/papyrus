import React, { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Line } from 'react-native-svg'
import type {
  FamilyTreeNode,
  FamilyTreeResponse,
  PersonBriefRef,
  PersonDetail,
} from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SideScroll } from '@/src/shared/ui/side-scroll'
import { Typography } from '@/src/shared/theme/tokens'

const NODE_W = 104
const FACE = 54
/** 얼굴 · 관계 · 두 줄까지의 이름 · 생몰년 */
const NODE_H = 132
const GAP_X = 4
const ROW_GAP = 34
/** 형제·자녀·손주는 이만큼만 그린다 — 가족 모두는 아래 목록에 있다 */
const SIDE_LIMIT = 6
const CHILD_LIMIT = 20

type TreePerson = Parameters<typeof formatPersonDisplayName>[0] &
  Parameters<typeof formatPersonLifespan>[0] & {
    id: string
    regnalName?: string | null
    profileImageUrl?: string | null
    isOwned?: boolean
  }

interface TreeEntry {
  person: TreePerson
  role: string
}

interface TreePlan {
  /** 위 세대부터. 본인이 있는 줄은 egoRow */
  rows: TreeEntry[][]
  egoRow: number
  egoId: string
  spouseIds: string[]
  /** [부모, 자녀] */
  links: [string, string][]
}

interface TreeLine {
  x1: number
  y1: number
  x2: number
  y2: number
  dashed?: boolean
}

const parentRole = (gender?: string | null) =>
  gender === 'FEMALE' ? '어머니' : gender === 'MALE' ? '아버지' : '부모'

/** 서버가 준 여러 세대 — 조부모부터 손주까지 */
function planFromTree(tree: FamilyTreeResponse, fallbackId: string): TreePlan | null {
  const nodes = tree.nodes ?? tree.persons ?? []
  const nodeMap = new Map<string, FamilyTreeNode>(nodes.map((node) => [node.id, node]))
  const egoId = tree.egoId || tree.rootId || fallbackId
  const ego = nodeMap.get(egoId)
  if (!ego) return null

  const links: [string, string][] = []
  const spousesOf = new Map<string, string[]>()
  for (const edge of tree.edges ?? []) {
    const from = edge.source || edge.parentId || edge.fromId
    const to = edge.target || edge.childId || edge.toId
    if (!from || !to) continue
    if (edge.type === 'spouse') {
      spousesOf.set(from, [...(spousesOf.get(from) ?? []), to])
      spousesOf.set(to, [...(spousesOf.get(to) ?? []), from])
    } else links.push([from, to])
  }

  // 한 사람은 한 자리에만 — 먼저 놓인 자리가 이긴다
  const placed = new Set([egoId])
  const take = (ids: string[], limit = Number.POSITIVE_INFINITY) => {
    const taken: FamilyTreeNode[] = []
    for (const id of ids) {
      const node = nodeMap.get(id)
      if (!node || placed.has(id) || taken.length >= limit) continue
      placed.add(id)
      taken.push(node)
    }
    return taken
  }
  const parentsOf = (ids: string[]) =>
    ids.flatMap((id) => links.filter(([, child]) => child === id).map(([parent]) => parent))
  const childrenOf = (ids: string[]) =>
    ids.flatMap((id) => links.filter(([parent]) => parent === id).map(([, child]) => child))
  const idsOf = (people: FamilyTreeNode[]) => people.map((node) => node.id)

  const parents = take(parentsOf([egoId]))
  const grandparents = take(parentsOf(idsOf(parents)))
  const spouses = take(spousesOf.get(egoId) ?? [], SIDE_LIMIT)
  const siblings = take(childrenOf(idsOf(parents)), SIDE_LIMIT)
  const children = take(childrenOf([egoId]), CHILD_LIMIT)
  const grandchildren = take(childrenOf(idsOf(children)), CHILD_LIMIT)

  const withRole = (people: FamilyTreeNode[], role: string): TreeEntry[] =>
    people.map((person) => ({ person, role }))
  const above = [
    grandparents.map((person) => ({
      person,
      role:
        person.gender === 'FEMALE' ? '할머니' : person.gender === 'MALE' ? '할아버지' : '조부모',
    })),
    parents.map((person) => ({ person, role: parentRole(person.gender) })),
  ].filter((row) => row.length > 0)
  const below = [withRole(children, '자녀'), withRole(grandchildren, '손주')].filter(
    (row) => row.length > 0,
  )
  return {
    rows: [
      ...above,
      [
        ...withRole(siblings, '형제·자매'),
        { person: ego, role: '본인' },
        ...withRole(spouses, '배우자'),
      ],
      ...below,
    ],
    egoRow: above.length,
    egoId,
    spouseIds: idsOf(spouses),
    links,
  }
}

/** 여러 세대를 아직 못 받았을 때 — 인물 기록에 적힌 부모·배우자·자녀만 */
function planFromPerson(person: PersonDetail): TreePlan {
  const parents = (
    [
      [person.father, '아버지'],
      [person.mother, '어머니'],
      [person.adoptiveFather, '양아버지'],
      [person.adoptiveMother, '양어머니'],
    ] as [PersonBriefRef | null | undefined, string][]
  ).flatMap(([ref, role]) => (ref ? [{ person: ref, role }] : []))
  const spouses = new Map<string, PersonBriefRef>()
  for (const { spouse } of person.spouseRelations ?? []) {
    if (spouse && spouses.size < SIDE_LIMIT) spouses.set(spouse.id, spouse)
  }
  const children = (person.children ?? []).slice(0, CHILD_LIMIT)
  return {
    rows: [
      parents,
      [
        { person, role: '본인' },
        ...[...spouses.values()].map((spouse) => ({ person: spouse, role: '배우자' })),
      ],
      children.map((child) => ({ person: child, role: '자녀' })),
    ].filter((row) => row.length > 0),
    egoRow: parents.length > 0 ? 1 : 0,
    egoId: person.id,
    spouseIds: [...spouses.keys()],
    links: [
      ...parents.map((parent): [string, string] => [parent.person.id, person.id]),
      ...children.map((child): [string, string] => [person.id, child.id]),
    ],
  }
}

/** 모든 세대를 본인 바로 위아래에 맞춰 놓고 잇는 선을 긋는다 */
function layOut({ rows, egoRow, egoId, spouseIds, links }: TreePlan) {
  const step = NODE_W + GAP_X
  const rowWidth = (count: number) => count * step - GAP_X
  const egoIndex = rows[egoRow].findIndex((entry) => entry.person.id === egoId)
  const egoOffset = egoIndex * step + NODE_W / 2
  const startOf = (row: TreeEntry[], rowIndex: number) =>
    rowIndex === egoRow ? -egoOffset : -rowWidth(row.length) / 2
  const left = Math.min(...rows.map(startOf))
  const right = Math.max(
    ...rows.map((row, rowIndex) => startOf(row, rowIndex) + rowWidth(row.length)),
  )

  const spots = new Map<string, { x: number; y: number; row: number }>()
  const nodes = rows.flatMap((row, rowIndex) =>
    row.map((entry, index) => {
      const spot = {
        x: startOf(row, rowIndex) - left + index * step,
        y: rowIndex * (NODE_H + ROW_GAP),
        row: rowIndex,
      }
      spots.set(entry.person.id, spot)
      return { ...entry, ...spot }
    }),
  )

  const lines: TreeLine[] = []
  let beside = egoId
  for (const spouseId of spouseIds) {
    const from = spots.get(beside)
    const to = spots.get(spouseId)
    beside = spouseId
    if (!from || !to) continue
    const middle = from.y + FACE / 2
    lines.push({
      x1: from.x + (NODE_W + FACE) / 2 + 5,
      y1: middle,
      x2: to.x + (NODE_W - FACE) / 2 - 5,
      y2: middle,
      dashed: true,
    })
  }
  for (const [parentId, childId] of links) {
    const parent = spots.get(parentId)
    const child = spots.get(childId)
    if (!parent || !child || child.row !== parent.row + 1) continue
    const parentX = parent.x + NODE_W / 2
    const childX = child.x + NODE_W / 2
    const top = parent.y + NODE_H + 2
    const bottom = child.y - 5
    const middle = (top + bottom) / 2
    lines.push(
      { x1: parentX, y1: top, x2: parentX, y2: middle },
      { x1: parentX, y1: middle, x2: childX, y2: middle },
      { x1: childX, y1: middle, x2: childX, y2: bottom },
    )
  }
  return {
    nodes,
    lines,
    width: right - left,
    height: rows.length * (NODE_H + ROW_GAP) - ROW_GAP,
    egoX: -left,
  }
}

/** 얼굴로 보는 가계도 — 본인이 늘 화면 가운데에서 시작한다 */
export function NativeFamilyTree({
  person,
  familyTreeData,
  onSelectPerson,
}: {
  person: PersonDetail
  familyTreeData?: FamilyTreeResponse | null
  onSelectPerson: (id: string) => void
}) {
  const { colors } = useTheme()
  const graph = useMemo(() => {
    const fromTree = familyTreeData?.edges?.length
      ? planFromTree(familyTreeData, person.id)
      : null
    const plan = fromTree ?? planFromPerson(person)
    return plan.rows.flat().length > 1 ? layOut(plan) : null
  }, [person, familyTreeData])

  if (!graph) return null

  return (
    <SideScroll contentContainerStyle={styles.canvas} centerOn={graph.egoX}>
      <View style={{ width: graph.width, height: graph.height }}>
        <Svg width={graph.width} height={graph.height} style={StyleSheet.absoluteFill}>
          {graph.lines.map((line, index) => (
            <Line
              key={index}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke={colors.border.strong}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeDasharray={line.dashed ? '1,5' : undefined}
            />
          ))}
        </Svg>
        {graph.nodes.map(({ person: relative, role, x, y }) => {
          const isEgo = role === '본인'
          const name = relative.regnalName || formatPersonDisplayName(relative)
          const hasYears = Boolean(relative.birthYear || relative.deathYear)
          return (
            <Pressable
              key={relative.id}
              accessibilityRole={isEgo ? undefined : 'button'}
              accessibilityLabel={`${role} ${name}`}
              disabled={isEgo || relative.isOwned === false}
              onPress={() => {
                haptics.light()
                onSelectPerson(relative.id)
              }}
              style={({ pressed }) => [
                styles.node,
                {
                  left: x,
                  top: y,
                  opacity: pressed || relative.isOwned === false ? 0.55 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.face,
                  isEgo && { borderWidth: 2, borderColor: colors.brand.primary },
                ]}
              >
                <AvatarThumb
                  uri={relative.profileImageUrl}
                  name={name}
                  size={isEgo ? FACE - 8 : FACE}
                />
              </View>
              <Text
                style={[
                  Typography.micro,
                  styles.role,
                  { color: isEgo ? colors.text.primary : colors.text.muted },
                ]}
              >
                {role}
              </Text>
              <Text
                numberOfLines={2}
                style={[Typography.caption, styles.name, { color: colors.text.primary }]}
              >
                {keepWords(name)}
              </Text>
              {hasYears ? (
                <Text
                  numberOfLines={1}
                  style={[Typography.micro, { color: colors.text.muted }]}
                >
                  {formatPersonLifespan(relative)}
                </Text>
              ) : null}
            </Pressable>
          )
        })}
      </View>
    </SideScroll>
  )
}

const styles = StyleSheet.create({
  canvas: { flexGrow: 1, justifyContent: 'center' },
  node: { position: 'absolute', width: NODE_W, height: NODE_H, alignItems: 'center' },
  face: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  role: { marginTop: 5 },
  name: { fontWeight: '700', textAlign: 'center' },
})
