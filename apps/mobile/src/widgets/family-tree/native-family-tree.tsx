import React, { useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Svg, { Line } from 'react-native-svg'
import type {
  FamilyTreeNode,
  FamilyTreeResponse,
  PersonBriefRef,
  PersonDetail,
} from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const NODE_W = 114
const NODE_H = 74
const GAP_X = 12
const ROW_GAP = 36

interface PositionedNode {
  id: string
  label: string
  sublabel: string
  role: string
  imageUrl?: string | null
  isEgo?: boolean
  isOwned?: boolean
  x: number
  y: number
}

interface TreeLine {
  x1: number
  y1: number
  x2: number
  y2: number
  dashed?: boolean
}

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
    const apiNodes = familyTreeData?.nodes ?? familyTreeData?.persons ?? []
    const apiEdges = familyTreeData?.edges ?? []

    // 1) 다세대 가계도 API 데이터가 존재하면 최대 5세대(조부모 ~ 손자녀 + 형제·배우자) 배치
    if (apiNodes.length > 1 && apiEdges.length > 0) {
      const egoId = familyTreeData?.egoId || familyTreeData?.rootId || person.id
      const nodeMap = new Map<string, FamilyTreeNode>()
      for (const item of apiNodes) {
        nodeMap.set(item.id, item)
      }

      if (nodeMap.has(egoId)) {
        const parentsOf = new Map<string, string[]>()
        const childrenOf = new Map<string, string[]>()
        const spousesOf = new Map<string, string[]>()

        for (const edge of apiEdges) {
          const src = edge.source || edge.parentId || edge.fromId
          const tgt = edge.target || edge.childId || edge.toId
          if (!src || !tgt) continue
          if (edge.type === 'spouse') {
            spousesOf.set(src, [...(spousesOf.get(src) ?? []), tgt])
            spousesOf.set(tgt, [...(spousesOf.get(tgt) ?? []), src])
          } else {
            parentsOf.set(tgt, [...(parentsOf.get(tgt) ?? []), src])
            childrenOf.set(src, [...(childrenOf.get(src) ?? []), tgt])
          }
        }

        const placedIds = new Set<string>([egoId])
        const egoParents = (parentsOf.get(egoId) ?? []).filter((pid) => {
          if (!nodeMap.has(pid) || placedIds.has(pid)) return false
          placedIds.add(pid)
          return true
        })

        const grandparents: string[] = []
        for (const parentId of egoParents) {
          for (const gpId of parentsOf.get(parentId) ?? []) {
            if (nodeMap.has(gpId) && !placedIds.has(gpId)) {
              placedIds.add(gpId)
              grandparents.push(gpId)
            }
          }
        }

        const egoSpouses = (spousesOf.get(egoId) ?? [])
          .filter((spId) => {
            if (!nodeMap.has(spId) || placedIds.has(spId)) return false
            placedIds.add(spId)
            return true
          })
          .slice(0, 4)

        const egoSiblings: string[] = []
        for (const parentId of egoParents) {
          for (const sibId of childrenOf.get(parentId) ?? []) {
            if (
              sibId !== egoId &&
              nodeMap.has(sibId) &&
              !placedIds.has(sibId) &&
              egoSiblings.length < 4
            ) {
              placedIds.add(sibId)
              egoSiblings.push(sibId)
            }
          }
        }

        const egoChildren = (childrenOf.get(egoId) ?? [])
          .filter((chId) => {
            if (!nodeMap.has(chId) || placedIds.has(chId)) return false
            placedIds.add(chId)
            return true
          })
          .slice(0, 10)

        const grandchildren: string[] = []
        for (const chId of egoChildren) {
          for (const gcId of childrenOf.get(chId) ?? []) {
            if (
              nodeMap.has(gcId) &&
              !placedIds.has(gcId) &&
              grandchildren.length < 10
            ) {
              placedIds.add(gcId)
              grandchildren.push(gcId)
            }
          }
        }

        const rowsSpec: {
          rowKey: string
          items: { id: string; role: string; isEgo?: boolean }[]
        }[] = []

        if (grandparents.length > 0) {
          rowsSpec.push({
            rowKey: 'gp',
            items: grandparents
              .slice(0, 8)
              .map((gpId) => ({ id: gpId, role: '조부모' })),
          })
        }
        if (egoParents.length > 0) {
          rowsSpec.push({
            rowKey: 'parents',
            items: egoParents.slice(0, 4).map((pid) => {
              const pNode = nodeMap.get(pid)
              const roleLabel =
                pNode?.gender === 'FEMALE'
                  ? '모친'
                  : pNode?.gender === 'MALE'
                    ? '부친'
                    : '부모'
              return { id: pid, role: roleLabel }
            }),
          })
        }

        rowsSpec.push({
          rowKey: 'ego',
          items: [
            ...egoSiblings.map((sibId) => ({ id: sibId, role: '형제·자매' })),
            { id: egoId, role: '본인', isEgo: true },
            ...egoSpouses.map((spId) => ({ id: spId, role: '배우자' })),
          ],
        })

        if (egoChildren.length > 0) {
          rowsSpec.push({
            rowKey: 'children',
            items: egoChildren.map((chId) => ({ id: chId, role: '자녀' })),
          })
        }
        if (grandchildren.length > 0) {
          rowsSpec.push({
            rowKey: 'gc',
            items: grandchildren.map((gcId) => ({ id: gcId, role: '손자녀' })),
          })
        }

        if (rowsSpec.length === 1 && rowsSpec[0].items.length === 1) {
          return null
        }

        const maxCols = Math.max(
          ...rowsSpec.map((row) => row.items.length || 1),
        )
        const canvasWidth = Math.max(
          320,
          maxCols * (NODE_W + GAP_X) + Space.lg * 2,
        )

        const nodes: PositionedNode[] = []
        const coordById = new Map<
          string,
          { x: number; y: number; rowIdx: number }
        >()
        const lines: TreeLine[] = []

        rowsSpec.forEach((row, rowIdx) => {
          const yPos = 8 + rowIdx * (NODE_H + ROW_GAP)
          const totalW =
            row.items.length * NODE_W +
            Math.max(0, row.items.length - 1) * GAP_X
          const startX = (canvasWidth - totalW) / 2

          row.items.forEach((entry, colIdx) => {
            const targetNode = nodeMap.get(entry.id)!
            const xPos = startX + colIdx * (NODE_W + GAP_X)
            coordById.set(entry.id, { x: xPos, y: yPos, rowIdx })
            nodes.push({
              id: entry.id,
              label: formatPersonDisplayName(targetNode),
              sublabel:
                targetNode.regnalName || formatPersonLifespan(targetNode),
              role: entry.role,
              imageUrl: targetNode.profileImageUrl,
              isEgo: entry.isEgo,
              isOwned: targetNode.isOwned ?? true,
              x: xPos,
              y: yPos,
            })
          })
        })

        // 배우자 점선 연결 (본인 <-> 배우자)
        const egoCoord = coordById.get(egoId)
        if (egoCoord) {
          egoSpouses.forEach((spId, spIdx) => {
            const prevId = spIdx === 0 ? egoId : egoSpouses[spIdx - 1]
            const leftCoord = coordById.get(prevId)
            const rightCoord = coordById.get(spId)
            if (leftCoord && rightCoord) {
              lines.push({
                x1: leftCoord.x + NODE_W,
                y1: leftCoord.y + NODE_H / 2,
                x2: rightCoord.x,
                y2: rightCoord.y + NODE_H / 2,
                dashed: true,
              })
            }
          })
        }

        // 부모-자녀 직교 실선 연결 (인접 행 간)
        for (const edge of apiEdges) {
          if (edge.type === 'spouse') continue
          const parentId = edge.source || edge.parentId || edge.fromId
          const childId = edge.target || edge.childId || edge.toId
          if (!parentId || !childId) continue
          const pCoord = coordById.get(parentId)
          const cCoord = coordById.get(childId)
          if (!pCoord || !cCoord) continue
          if (cCoord.rowIdx !== pCoord.rowIdx + 1) continue

          const px = pCoord.x + NODE_W / 2
          const py = pCoord.y + NODE_H
          const cx = cCoord.x + NODE_W / 2
          const cy = cCoord.y
          const midY = (py + cy) / 2

          lines.push({ x1: px, y1: py, x2: px, y2: midY })
          lines.push({ x1: px, y1: midY, x2: cx, y2: midY })
          lines.push({ x1: cx, y1: midY, x2: cx, y2: cy })
        }

        const canvasHeight =
          8 + rowsSpec.length * NODE_H + (rowsSpec.length - 1) * ROW_GAP + 12

        return { nodes, lines, canvasWidth, canvasHeight }
      }
    }

    // 2) 폴백: PersonDetail 1촌 직계 그래프
    const parents: { ref: PersonBriefRef; role: string }[] = []
    if (person.father) parents.push({ ref: person.father, role: '부친' })
    if (person.mother) parents.push({ ref: person.mother, role: '모친' })
    if (person.adoptiveFather)
      parents.push({ ref: person.adoptiveFather, role: '양부' })
    if (person.adoptiveMother)
      parents.push({ ref: person.adoptiveMother, role: '양모' })

    const spouses: PersonBriefRef[] = []
    for (const spRel of person.spouseRelations ?? []) {
      if (
        spRel.spouse &&
        !spouses.some((existing) => existing.id === spRel.spouse!.id)
      ) {
        spouses.push(spRel.spouse)
      }
    }

    const children = (person.children ?? []).slice(0, 8)

    if (parents.length === 0 && spouses.length === 0 && children.length === 0) {
      return null
    }

    const maxCols = Math.max(
      parents.length || 1,
      1 + spouses.length,
      children.length || 1,
    )
    const canvasWidth = Math.max(
      320,
      maxCols * (NODE_W + GAP_X) + Space.lg * 2,
    )

    const rowY = {
      parents: 8,
      ego: parents.length > 0 ? 8 + NODE_H + ROW_GAP : 8,
      children:
        (parents.length > 0 ? 8 + NODE_H + ROW_GAP : 8) +
        (children.length > 0 ? NODE_H + ROW_GAP : 0),
    }

    const placeRow = (count: number, yPos: number) => {
      const totalW = count * NODE_W + Math.max(0, count - 1) * GAP_X
      const startX = (canvasWidth - totalW) / 2
      return Array.from({ length: count }, (_, idx) => ({
        x: startX + idx * (NODE_W + GAP_X),
        y: yPos,
      }))
    }

    const nodes: PositionedNode[] = []
    const lines: TreeLine[] = []

    const parentCoords = placeRow(parents.length, rowY.parents)
    parents.forEach((parentEntry, idx) => {
      nodes.push({
        id: parentEntry.ref.id,
        label: formatPersonDisplayName(parentEntry.ref),
        sublabel: formatPersonLifespan(parentEntry.ref),
        role: parentEntry.role,
        imageUrl: parentEntry.ref.profileImageUrl,
        isOwned: true,
        x: parentCoords[idx].x,
        y: parentCoords[idx].y,
      })
    })

    const egoRowItems = [
      {
        id: person.id,
        label: formatPersonDisplayName(person),
        sublabel: person.regnalName || formatPersonLifespan(person),
        role: '본인',
        imageUrl: person.profileImageUrl,
        isEgo: true,
        isOwned: true,
      },
      ...spouses.slice(0, 3).map((spRef) => ({
        id: spRef.id,
        label: formatPersonDisplayName(spRef),
        sublabel: formatPersonLifespan(spRef),
        role: '배우자',
        imageUrl: spRef.profileImageUrl,
        isEgo: false,
        isOwned: true,
      })),
    ]
    const egoCoords = placeRow(egoRowItems.length, rowY.ego)
    egoRowItems.forEach((item, idx) => {
      nodes.push({
        ...item,
        x: egoCoords[idx].x,
        y: egoCoords[idx].y,
      })
      if (idx > 0) {
        lines.push({
          x1: egoCoords[idx - 1].x + NODE_W,
          y1: egoCoords[idx - 1].y + NODE_H / 2,
          x2: egoCoords[idx].x,
          y2: egoCoords[idx].y + NODE_H / 2,
          dashed: true,
        })
      }
    })

    const egoCenter = {
      x: egoCoords[0].x + NODE_W / 2,
      topY: egoCoords[0].y,
      bottomY: egoCoords[0].y + NODE_H,
    }

    parentCoords.forEach((pCoord) => {
      const px = pCoord.x + NODE_W / 2
      const py = pCoord.y + NODE_H
      const midY = (py + egoCenter.topY) / 2
      lines.push({ x1: px, y1: py, x2: px, y2: midY })
      lines.push({ x1: px, y1: midY, x2: egoCenter.x, y2: midY })
      lines.push({
        x1: egoCenter.x,
        y1: midY,
        x2: egoCenter.x,
        y2: egoCenter.topY,
      })
    })

    if (children.length > 0) {
      const childCoords = placeRow(children.length, rowY.children)
      children.forEach((childRef, idx) => {
        nodes.push({
          id: childRef.id,
          label: formatPersonDisplayName(childRef),
          sublabel: formatPersonLifespan(childRef),
          role: '자녀',
          imageUrl: childRef.profileImageUrl,
          isOwned: true,
          x: childCoords[idx].x,
          y: childCoords[idx].y,
        })
        const cx = childCoords[idx].x + NODE_W / 2
        const cy = childCoords[idx].y
        const midY = (egoCenter.bottomY + cy) / 2
        lines.push({
          x1: egoCenter.x,
          y1: egoCenter.bottomY,
          x2: egoCenter.x,
          y2: midY,
        })
        lines.push({ x1: egoCenter.x, y1: midY, x2: cx, y2: midY })
        lines.push({ x1: cx, y1: midY, x2: cx, y2: cy })
      })
    }

    const canvasHeight =
      (children.length > 0 ? rowY.children : rowY.ego) + NODE_H + 12

    return { nodes, lines, canvasWidth, canvasHeight }
  }, [person, familyTreeData])

  if (!graph) return null

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ minWidth: '100%', alignItems: 'center' }}
    >
      <View style={{ width: graph.canvasWidth, height: graph.canvasHeight }}>
        <Svg
          width={graph.canvasWidth}
          height={graph.canvasHeight}
          style={StyleSheet.absoluteFill}
        >
          {graph.lines.map((lineItem, idx) => (
            <Line
              key={idx}
              x1={lineItem.x1}
              y1={lineItem.y1}
              x2={lineItem.x2}
              y2={lineItem.y2}
              stroke={
                lineItem.dashed ? colors.brand.primary : colors.border.strong
              }
              strokeWidth={1.5}
              strokeDasharray={lineItem.dashed ? '4,3' : undefined}
            />
          ))}
        </Svg>

        {graph.nodes.map((node) => {
          const disabled = Boolean(node.isEgo) || node.isOwned === false
          return (
            <Pressable
              key={`${node.role}-${node.id}`}
              disabled={disabled}
              onPress={() => {
                haptics.light()
                onSelectPerson(node.id)
              }}
              style={[
                styles.nodeCard,
                {
                  left: node.x,
                  top: node.y,
                  width: NODE_W,
                  height: NODE_H,
                  backgroundColor: node.isEgo
                    ? colors.brand.primarySoft
                    : colors.bg.elevated,
                  borderColor: node.isEgo
                    ? colors.brand.primary
                    : colors.border.default,
                  opacity: node.isOwned === false ? 0.65 : 1,
                },
              ]}
            >
              <View style={styles.nodeHeader}>
                <AvatarThumb uri={node.imageUrl} name={node.label} size={24} />
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    {
                      color: node.isEgo
                        ? colors.brand.primary
                        : colors.text.muted,
                      flex: 1,
                    },
                  ]}
                >
                  {node.role}
                </Text>
              </View>
              <Text
                numberOfLines={1}
                style={[
                  Typography.caption,
                  { color: colors.text.primary, fontWeight: '700' },
                ]}
              >
                {node.label}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  Typography.micro,
                  { color: colors.text.muted, fontWeight: '400' },
                ]}
              >
                {node.sublabel}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  nodeCard: {
    position: 'absolute',
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    justifyContent: 'space-between',
  },
  nodeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
})
