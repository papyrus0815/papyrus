import React, { useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Svg, { Line } from 'react-native-svg'
import type { PersonBriefRef, PersonDetail } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const NODE_W = 112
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
  x: number
  y: number
}

export function NativeFamilyTree({
  person,
  onSelectPerson,
}: {
  person: PersonDetail
  onSelectPerson: (id: string) => void
}) {
  const { colors } = useTheme()

  const graph = useMemo(() => {
    const parents: { ref: PersonBriefRef; role: string }[] = []
    if (person.father) parents.push({ ref: person.father, role: '부친' })
    if (person.mother) parents.push({ ref: person.mother, role: '모친' })
    if (person.adoptiveFather) parents.push({ ref: person.adoptiveFather, role: '양부' })
    if (person.adoptiveMother) parents.push({ ref: person.adoptiveMother, role: '양모' })

    const spouses: PersonBriefRef[] = []
    for (const sr of person.spouseRelations ?? []) {
      if (sr.spouse && !spouses.some((s) => s.id === sr.spouse!.id)) {
        spouses.push(sr.spouse)
      }
    }

    const children = (person.children ?? []).slice(0, 8)

    if (parents.length === 0 && spouses.length === 0 && children.length === 0) {
      return null
    }

    const maxCols = Math.max(parents.length || 1, 1 + spouses.length, children.length || 1)
    const canvasWidth = Math.max(320, maxCols * (NODE_W + GAP_X) + Space.lg * 2)

    const rowY = {
      parents: 8,
      ego: parents.length > 0 ? 8 + NODE_H + ROW_GAP : 8,
      children:
        (parents.length > 0 ? 8 + NODE_H + ROW_GAP : 8) +
        (children.length > 0 ? NODE_H + ROW_GAP : 0),
    }

    const placeRow = (count: number, y: number) => {
      const totalW = count * NODE_W + Math.max(0, count - 1) * GAP_X
      const startX = (canvasWidth - totalW) / 2
      return Array.from({ length: count }, (_, idx) => ({
        x: startX + idx * (NODE_W + GAP_X),
        y,
      }))
    }

    const nodes: PositionedNode[] = []
    const lines: { x1: number; y1: number; x2: number; y2: number; dashed?: boolean }[] = []

    const parentCoords = placeRow(parents.length, rowY.parents)
    parents.forEach((p, i) => {
      nodes.push({
        id: p.ref.id,
        label: formatPersonDisplayName(p.ref),
        sublabel: formatPersonLifespan(p.ref),
        role: p.role,
        imageUrl: p.ref.profileImageUrl,
        x: parentCoords[i].x,
        y: parentCoords[i].y,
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
      },
      ...spouses.slice(0, 3).map((sp) => ({
        id: sp.id,
        label: formatPersonDisplayName(sp),
        sublabel: formatPersonLifespan(sp),
        role: '배우자',
        imageUrl: sp.profileImageUrl,
        isEgo: false,
      })),
    ]
    const egoCoords = placeRow(egoRowItems.length, rowY.ego)
    egoRowItems.forEach((item, i) => {
      nodes.push({
        ...item,
        x: egoCoords[i].x,
        y: egoCoords[i].y,
      })
      if (i > 0) {
        lines.push({
          x1: egoCoords[i - 1].x + NODE_W,
          y1: egoCoords[i - 1].y + NODE_H / 2,
          x2: egoCoords[i].x,
          y2: egoCoords[i].y + NODE_H / 2,
          dashed: true,
        })
      }
    })

    const egoCenter = {
      x: egoCoords[0].x + NODE_W / 2,
      topY: egoCoords[0].y,
      bottomY: egoCoords[0].y + NODE_H,
    }

    parentCoords.forEach((pc) => {
      const px = pc.x + NODE_W / 2
      const py = pc.y + NODE_H
      const midY = (py + egoCenter.topY) / 2
      lines.push({ x1: px, y1: py, x2: px, y2: midY })
      lines.push({ x1: px, y1: midY, x2: egoCenter.x, y2: midY })
      lines.push({ x1: egoCenter.x, y1: midY, x2: egoCenter.x, y2: egoCenter.topY })
    })

    if (children.length > 0) {
      const childCoords = placeRow(children.length, rowY.children)
      children.forEach((ch, i) => {
        nodes.push({
          id: ch.id,
          label: formatPersonDisplayName(ch),
          sublabel: formatPersonLifespan(ch),
          role: '자녀',
          imageUrl: ch.profileImageUrl,
          x: childCoords[i].x,
          y: childCoords[i].y,
        })
        const cx = childCoords[i].x + NODE_W / 2
        const cy = childCoords[i].y
        const midY = (egoCenter.bottomY + cy) / 2
        lines.push({ x1: egoCenter.x, y1: egoCenter.bottomY, x2: egoCenter.x, y2: midY })
        lines.push({ x1: egoCenter.x, y1: midY, x2: cx, y2: midY })
        lines.push({ x1: cx, y1: midY, x2: cx, y2: cy })
      })
    }

    const canvasHeight =
      (children.length > 0 ? rowY.children : rowY.ego) + NODE_H + 12

    return { nodes, lines, canvasWidth, canvasHeight }
  }, [person])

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
          {graph.lines.map((l, idx) => (
            <Line
              key={idx}
              x1={l.x1}
              y1={l.y1}
              x2={l.x2}
              y2={l.y2}
              stroke={l.dashed ? colors.brand.primary : colors.border.strong}
              strokeWidth={1.5}
              strokeDasharray={l.dashed ? '4,3' : undefined}
            />
          ))}
        </Svg>

        {graph.nodes.map((node) => (
          <Pressable
            key={`${node.role}-${node.id}`}
            disabled={node.isEgo}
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
                    color: node.isEgo ? colors.brand.primary : colors.text.muted,
                    flex: 1,
                  },
                ]}
              >
                {node.role}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: colors.text.primary, fontWeight: '700' }]}
            >
              {node.label}
            </Text>
            <Text
              numberOfLines={1}
              style={[Typography.micro, { color: colors.text.muted, fontWeight: '400' }]}
            >
              {node.sublabel}
            </Text>
          </Pressable>
        ))}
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
