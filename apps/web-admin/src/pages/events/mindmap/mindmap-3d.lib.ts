/**
 * 3D 인과 성운 · 다층 마인드맵 (3D Causal Constellation & Layered Mindmap) 순수 레이아웃·계보·최단경로 엔진.
 *
 * 2D 마인드맵의 구조적 병목(소속 트리와 교차 인과선의 충돌, 평면 폭 폭발, 인물·국가 단절)을 해결하기 위해
 * 세 개의 입체 공간 층위를 분리 배치한다:
 *  1) 기준 방사 원반(Y ≈ 0): 중심 사건과 360° 부채꼴 소속 가지(하위 묶음 또는 시기 구분 Phase · 하위 사건)
 *  2) 상부 인과 아치(Y > 0): 가지를 건너뛰어 공중으로 이어지는 원인 → 결과 광섬유 아크
 *  3) 상부 위성 궤도(Y ≈ 3.8~5.2): 2개 이상의 사건을 동시에 관통하는 공통 핵심 인물·참여국 연결고리
 */
import { eventDomainDef, isEventDomainKey } from '@/entities/event/model/event-domain'
import type {
  EventOverviewNode,
  EventOverviewPerson,
  EventOverviewRelation,
  EventRelationGraph,
} from '@/shared/api/event-overview'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

import { type EventPhase, phaseReach } from '../detail/components/event-phase.lib'
import { DIRECTED_RELATIONS, RELATION_TYPE_NAME, type RelationType, yearOf } from './survey-mindmap.lib'

export type Mind3DNodeKind =
  | 'center'
  | 'branch'
  | 'event'
  | 'external'
  | 'actor-person'
  | 'actor-country'

export type Mind3DEdgeKind = 'tree' | 'causal' | 'actor-tether'

export interface Mind3DNode {
  id: string
  /** 실제 사건/인물/국가 원본 ID (외부 사건도 접두어 제거된 순수 ID) */
  entityId: string
  kind: Mind3DNodeKind
  /** actor-country일 때 현대국가/역사국가 구분 */
  actorCountryKind?: 'modern' | 'historical'
  label: string
  number: string | null
  yearLabel: string | null
  subtitle: string | null
  color: string
  posX: number
  posY: number
  posZ: number
  radiusSize: number
  openable: boolean
  isExternal: boolean
  hop: number
}

export interface Mind3DEdge {
  id: string
  kind: Mind3DEdgeKind
  fromId: string
  toId: string
  relationType?: RelationType
  relationLabel?: string
  description?: string | null
  directed: boolean
  color: string
  /** 공중 베지어 곡선의 최고점 Y 상승치 (tree는 0에 가깝고, causal은 거리 비례 아치) */
  archLift: number
}

export interface Mind3DOrbitRing {
  radius: number
  label: string
}

export interface Mind3DConstellationModel {
  centerNodeId: string
  nodes: Mind3DNode[]
  edges: Mind3DEdge[]
  orbitRings: Mind3DOrbitRing[]
  stats: {
    eventCount: number
    causalEdgeCount: number
    actorBridgeCount: number
  }
}

export interface CausalLineageHighlight {
  focusId: string
  /** focusId를 낳은 선행 원인 사건 집합 (파란 광선) */
  ancestorNodeIds: Set<string>
  ancestorEdgeIds: Set<string>
  /** focusId가 낳은 파생 결과 사건 집합 (주황 광선) */
  descendantNodeIds: Set<string>
  descendantEdgeIds: Set<string>
  /** 무방향 연관·소속 부모/자식·공통 인물/국가 위성 */
  neighborNodeIds: Set<string>
  neighborEdgeIds: Set<string>
}

export interface ShortestPath3DResult {
  fromId: string
  toId: string
  /** 출발 마디부터 도착 마디까지의 순서 배열 */
  orderedNodeIds: string[]
  edgeIds: Set<string>
}

const EGO_RING_1 = 6.2
const EGO_RING_2 = 11.4

const COLLECTION_BRANCH_RING = 5.4
const COLLECTION_EVENT_INNER_RING = 8.8
const COLLECTION_EVENT_OUTER_RING = 12.8
const COLLECTION_EXTERNAL_RING = 15.4

const PHASE_PALETTE = ['#0d9488', '#d97706', '#db2777', '#0b57d0', '#65a30d', '#7c3aed'] as const

function roundCoord(val: number): number {
  return Number(val.toFixed(3))
}

function formatOverviewPersonLabel(personItem: EventOverviewPerson): string {
  const formatted = getPersonDisplayName(
    {
      name: personItem.name ?? '',
      surname: personItem.surname ?? null,
      middleName: personItem.middleName ?? null,
      nameDisplayOrder:
        personItem.nameDisplayOrder ?? personItem.defaultNameDisplayOrder ?? null,
    },
    true,
  ).trim()
  return formatted || (personItem.name ?? '').trim()
}

function relationColorOf(relType: RelationType): string {
  switch (relType) {
    case 'LED_TO':
      return '#f97316'
    case 'INFLUENCED':
      return '#38bdf8'
    case 'RESPONSE_TO':
      return '#ec4899'
    case 'CONCURRENT':
      return '#a78bfa'
    case 'RELATED':
    default:
      return '#94a3b8'
  }
}

function distributeAngles(count: number, startAngle: number, endAngle: number): number[] {
  if (count <= 0) return []
  if (count === 1) return [(startAngle + endAngle) / 2]
  const span = endAngle - startAngle
  const step = span / count
  return Array.from({ length: count }, (_, index) => startAngle + step * (index + 0.5))
}

/**
 * 1) 단일 사건 상세(연관 탭)용 3D 에고 마인드맵 생성.
 * - 중심 사건(0, 0, 0)을 태양으로 두고,
 * - 왼쪽 반구(-X: π/2 ~ 3π/2)에는 선행 원인·배경 및 상위 사건을,
 * - 오른쪽 반구(+X: -π/2 ~ π/2)에는 파생 결과·대응 및 하위 사건을 배치한다.
 */
export function buildEgoConstellation3D(
  graph: EventRelationGraph,
  maxHop: 1 | 2,
): Mind3DConstellationModel {
  const filteredNodes = graph.nodes.filter((item) => item.hop <= maxHop)
  const nodeById = new Map(filteredNodes.map((item) => [item.id, item]))
  const validRelations = graph.relations.filter(
    (rel) => nodeById.has(rel.fromId) && nodeById.has(rel.toId),
  )

  const centerRaw = nodeById.get(graph.centerId)
  const centerDomain =
    centerRaw && isEventDomainKey(centerRaw.domain) ? centerRaw.domain : 'OTHER'
  const centerColor = eventDomainDef(centerDomain).soft.textDark

  const nodes: Mind3DNode[] = [
    {
      id: graph.centerId,
      entityId: graph.centerId,
      kind: 'center',
      label: centerRaw?.title ?? '중심 사건',
      number: '중심',
      yearLabel: yearOf(centerRaw?.startDate),
      subtitle: eventDomainDef(centerDomain).label,
      color: centerColor,
      posX: 0,
      posY: 0,
      posZ: 0,
      radiusSize: 0.62,
      openable: false,
      isExternal: false,
      hop: 0,
    },
  ]

  const hop1Nodes = filteredNodes.filter((item) => item.hop === 1 && item.id !== graph.centerId)
  const hop2Nodes = filteredNodes.filter((item) => item.hop === 2 && item.id !== graph.centerId)

  const leftHop1: typeof hop1Nodes = []
  const rightHop1: typeof hop1Nodes = []

  for (const item of hop1Nodes) {
    if (item.via === 'parent') {
      leftHop1.push(item)
      continue
    }
    if (item.via === 'child') {
      rightHop1.push(item)
      continue
    }
    const directRel = validRelations.find(
      (rel) =>
        (rel.fromId === item.id && rel.toId === graph.centerId) ||
        (rel.toId === item.id && rel.fromId === graph.centerId),
    )
    if (directRel && DIRECTED_RELATIONS.has(directRel.type) && directRel.toId === graph.centerId) {
      leftHop1.push(item)
    } else {
      rightHop1.push(item)
    }
  }

  const angleByNodeId = new Map<string, number>()
  const leftAngles = distributeAngles(leftHop1.length, Math.PI * 0.58, Math.PI * 1.42)
  leftHop1.forEach((item, index) => {
    angleByNodeId.set(item.id, leftAngles[index])
  })

  const rightAngles = distributeAngles(rightHop1.length, -Math.PI * 0.42, Math.PI * 0.42)
  rightHop1.forEach((item, index) => {
    angleByNodeId.set(item.id, rightAngles[index])
  })

  const edges: Mind3DEdge[] = []

  for (const item of hop1Nodes) {
    const theta = angleByNodeId.get(item.id) ?? 0
    const domainKey = isEventDomainKey(item.domain) ? item.domain : 'OTHER'
    const domainMeta = eventDomainDef(domainKey)
    const elevationY =
      item.via === 'parent' ? 1.15 : item.via === 'child' ? -0.75 : 0.15

    const posX = roundCoord(Math.cos(theta) * EGO_RING_1)
    const posZ = roundCoord(Math.sin(theta) * EGO_RING_1)

    nodes.push({
      id: item.id,
      entityId: item.id,
      kind: 'event',
      label: item.title,
      number: item.via === 'parent' ? '상위' : item.via === 'child' ? '하위' : null,
      yearLabel: yearOf(item.startDate),
      subtitle: domainMeta.label,
      color: domainMeta.soft.textDark,
      posX,
      posY: elevationY,
      posZ,
      radiusSize: item.kind === 'COLLECTION' ? 0.44 : 0.34,
      openable: true,
      isExternal: false,
      hop: 1,
    })

    if (item.via === 'parent' || item.via === 'child') {
      edges.push({
        id: `tree-${graph.centerId}-${item.id}`,
        kind: 'tree',
        fromId: item.via === 'parent' ? item.id : graph.centerId,
        toId: item.via === 'parent' ? graph.centerId : item.id,
        relationLabel: item.via === 'parent' ? '상위 소속' : '하위 전개',
        directed: false,
        color: domainMeta.soft.textDark,
        archLift: 0.15,
      })
    }
  }

  const hop2ByAnchor = new Map<string, typeof hop2Nodes>()
  for (const item of hop2Nodes) {
    const anchorId =
      item.reachedFrom && angleByNodeId.has(item.reachedFrom)
        ? item.reachedFrom
        : graph.centerId
    const bucket = hop2ByAnchor.get(anchorId) ?? []
    bucket.push(item)
    hop2ByAnchor.set(anchorId, bucket)
  }

  for (const [anchorId, group] of hop2ByAnchor.entries()) {
    const baseTheta = angleByNodeId.get(anchorId) ?? 0
    const spread = Math.min(0.75, 0.22 * group.length)
    const subAngles = distributeAngles(group.length, baseTheta - spread / 2, baseTheta + spread / 2)

    group.forEach((item, index) => {
      const theta = subAngles[index]
      const domainKey = isEventDomainKey(item.domain) ? item.domain : 'OTHER'
      const domainMeta = eventDomainDef(domainKey)
      nodes.push({
        id: item.id,
        entityId: item.id,
        kind: 'event',
        label: item.title,
        number: '2촌',
        yearLabel: yearOf(item.startDate),
        subtitle: domainMeta.label,
        color: domainMeta.soft.textDark,
        posX: roundCoord(Math.cos(theta) * EGO_RING_2),
        posY: roundCoord(((index % 3) - 1) * 0.45),
        posZ: roundCoord(Math.sin(theta) * EGO_RING_2),
        radiusSize: item.kind === 'COLLECTION' ? 0.38 : 0.29,
        openable: true,
        isExternal: false,
        hop: 2,
      })
    })
  }

  const placedById = new Map(nodes.map((nodeItem) => [nodeItem.id, nodeItem]))

  for (const rel of validRelations) {
    const fromNode = placedById.get(rel.fromId)
    const toNode = placedById.get(rel.toId)
    if (!fromNode || !toNode) continue
    const chord = Math.hypot(
      toNode.posX - fromNode.posX,
      toNode.posZ - fromNode.posZ,
    )
    const isDirected = DIRECTED_RELATIONS.has(rel.type)
    edges.push({
      id: `causal-${rel.id}`,
      kind: 'causal',
      fromId: rel.fromId,
      toId: rel.toId,
      relationType: rel.type,
      relationLabel: RELATION_TYPE_NAME[rel.type],
      description: rel.description,
      directed: isDirected,
      color: relationColorOf(rel.type),
      archLift: roundCoord(Math.min(4.2, 1.1 + chord * 0.2)),
    })
  }

  const orbitRings: Mind3DOrbitRing[] = [{ radius: EGO_RING_1, label: '1촌 직접 연결' }]
  if (hop2Nodes.length > 0) {
    orbitRings.push({ radius: EGO_RING_2, label: '2촌 확장 연결' })
  }

  return {
    centerNodeId: graph.centerId,
    nodes,
    edges,
    orbitRings,
    stats: {
      eventCount: nodes.length,
      causalEdgeCount: validRelations.length,
      actorBridgeCount: 0,
    },
  }
}

/**
 * 2) 연속·대형 사건(하위 종합 & 연관 탭)용 3D 다층 방사 마인드맵 생성.
 * - 직계 하위 묶음(COLLECTION)이 있으면 하위 묶음별 360° 섹터로 나누고,
 * - 직계 하위 묶음이 없더라도 루트 사건에 시기 구분(root.phases)이 있으면 시기(1기·2기…)별 360° 섹터로 자동 구획한다!
 */
export function buildCollectionConstellation3D(params: {
  root: EventOverviewNode
  ordered: ReadonlyArray<EventOverviewNode>
  relations: ReadonlyArray<EventOverviewRelation>
  numberById: ReadonlyMap<string, string>
  colorOf: (eventId: string) => string | null
  hiddenTypes?: ReadonlySet<RelationType>
  includeActors?: boolean
  visibleIds?: ReadonlySet<string> | null
}): Mind3DConstellationModel {
  const {
    root,
    ordered,
    relations,
    numberById,
    colorOf,
    hiddenTypes = new Set<RelationType>(),
    includeActors = false,
    visibleIds = null,
  } = params

  const activeOrdered = visibleIds
    ? ordered.filter((item) => visibleIds.has(item.id) || item.kind === 'COLLECTION')
    : ordered

  const rootDomain = isEventDomainKey(root.domain) ? root.domain : 'OTHER'
  const rootColor = eventDomainDef(rootDomain).soft.textDark

  const nodes: Mind3DNode[] = [
    {
      id: root.id,
      entityId: root.id,
      kind: 'center',
      label: root.title,
      number: '★',
      yearLabel: yearOf(root.startDate),
      subtitle: `하위 ${ordered.length}건`,
      color: rootColor,
      posX: 0,
      posY: 0,
      posZ: 0,
      radiusSize: 0.68,
      openable: false,
      isExternal: false,
      hop: 0,
    },
  ]

  const edges: Mind3DEdge[] = []

  const branchCollections = activeOrdered.filter(
    (item) => item.depth === 1 && item.kind === 'COLLECTION',
  )
  const branchById = new Map(branchCollections.map((item) => [item.id, item]))
  const rootChapters = [...((root.phases ?? []) as EventPhase[])].sort(
    (left, right) => left.order - right.order,
  )

  interface SectorDescriptor {
    branchId: string | null
    entityId: string | null
    branchLabel: string | null
    branchNumber: string | null
    branchYear: string | null
    branchColor: string | null
    branchOpenable: boolean
    members: EventOverviewNode[]
  }

  const sectors: SectorDescriptor[] = []

  if (branchCollections.length > 0) {
    const parentLookup = new Map(ordered.map((item) => [item.id, item.parentEventId]))
    const resolveTopBranchId = (nodeId: string): string | null => {
      let cursor: string | null | undefined = nodeId
      const visited = new Set<string>()
      while (cursor && !visited.has(cursor)) {
        if (branchById.has(cursor)) return cursor
        visited.add(cursor)
        cursor = parentLookup.get(cursor)
      }
      return null
    }

    const sectorMap = new Map<string, EventOverviewNode[]>()
    const standaloneMembers: EventOverviewNode[] = []

    for (const item of activeOrdered) {
      if (branchById.has(item.id)) {
        if (!sectorMap.has(item.id)) sectorMap.set(item.id, [])
        continue
      }
      if (visibleIds && !visibleIds.has(item.id)) continue
      const topBranch = resolveTopBranchId(item.id)
      if (topBranch) {
        const list = sectorMap.get(topBranch) ?? []
        list.push(item)
        sectorMap.set(topBranch, list)
      } else {
        standaloneMembers.push(item)
      }
    }

    for (const branch of branchCollections) {
      const members = sectorMap.get(branch.id) ?? []
      if (visibleIds && !visibleIds.has(branch.id) && members.length === 0) continue
      const fallbackColor = eventDomainDef(
        isEventDomainKey(branch.domain) ? branch.domain : 'OTHER',
      ).soft.textDark
      sectors.push({
        branchId: branch.id,
        entityId: branch.id,
        branchLabel: branch.title,
        branchNumber: numberById.get(branch.id) ?? null,
        branchYear: yearOf(branch.startDate),
        branchColor: colorOf(branch.id) ?? fallbackColor,
        branchOpenable: true,
        members,
      })
    }
    if (standaloneMembers.length > 0) {
      sectors.push({
        branchId: null,
        entityId: null,
        branchLabel: null,
        branchNumber: null,
        branchYear: null,
        branchColor: null,
        branchOpenable: false,
        members: standaloneMembers,
      })
    }
  } else if (rootChapters.length > 0) {
    // 하위 묶음 대신 시기 구분(root.phases)으로 360° 가지 구획
    const phaseBuckets = new Map<string, EventOverviewNode[]>()
    const unphasedMembers: EventOverviewNode[] = []

    for (const item of activeOrdered) {
      if (visibleIds && !visibleIds.has(item.id)) continue
      const reach = phaseReach(rootChapters, {
        id: item.id,
        phaseId: item.phaseId ?? null,
        startDate: item.startDate,
        startDatePrecision: item.startDatePrecision,
      })
      const chapter = reach.from != null ? rootChapters[reach.from - 1] : null
      if (chapter) {
        const list = phaseBuckets.get(chapter.id) ?? []
        list.push(item)
        phaseBuckets.set(chapter.id, list)
      } else {
        unphasedMembers.push(item)
      }
    }

    rootChapters.forEach((chapter, chapterIdx) => {
      const members = phaseBuckets.get(chapter.id) ?? []
      if (members.length === 0) return
      const phaseColor = PHASE_PALETTE[chapterIdx % PHASE_PALETTE.length]
      const phaseYear =
        chapter.startYear != null
          ? chapter.startEra === 'BC'
            ? `BC ${Math.abs(chapter.startYear)}`
            : `${chapter.startYear}`
          : null
      sectors.push({
        branchId: `phase:${chapter.id}`,
        entityId: root.id,
        branchLabel: chapter.title,
        branchNumber: `${chapterIdx + 1}기`,
        branchYear: phaseYear,
        branchColor: phaseColor,
        branchOpenable: false,
        members,
      })
    })

    if (unphasedMembers.length > 0) {
      sectors.push({
        branchId: null,
        entityId: null,
        branchLabel: null,
        branchNumber: null,
        branchYear: null,
        branchColor: null,
        branchOpenable: false,
        members: unphasedMembers,
      })
    }
  } else {
    const flatMembers = activeOrdered.filter(
      (item) => !visibleIds || visibleIds.has(item.id),
    )
    if (flatMembers.length > 0) {
      sectors.push({
        branchId: null,
        entityId: null,
        branchLabel: null,
        branchNumber: null,
        branchYear: null,
        branchColor: null,
        branchOpenable: false,
        members: flatMembers,
      })
    }
  }

  const hasInnerBranchRing = sectors.some((sec) => sec.branchId !== null)
  const totalWeight = Math.max(
    1,
    sectors.reduce((sum, sec) => sum + Math.max(1, sec.members.length), 0),
  )

  let cursorAngle = -Math.PI / 2
  for (const sector of sectors) {
    const weight = Math.max(1, sector.members.length)
    const angleSpan = (weight / totalWeight) * Math.PI * 2
    const sectorStart = cursorAngle
    const sectorEnd = cursorAngle + angleSpan
    const midAngle = (sectorStart + sectorEnd) / 2
    cursorAngle = sectorEnd

    let anchorParentId = root.id
    if (sector.branchId && sector.branchLabel) {
      const branchColor = sector.branchColor ?? rootColor
      const bx = roundCoord(Math.cos(midAngle) * COLLECTION_BRANCH_RING)
      const bz = roundCoord(Math.sin(midAngle) * COLLECTION_BRANCH_RING)

      nodes.push({
        id: sector.branchId,
        entityId: sector.entityId ?? sector.branchId,
        kind: 'branch',
        label: sector.branchLabel,
        number: sector.branchNumber,
        yearLabel: sector.branchYear,
        subtitle: `소속 ${sector.members.length}건`,
        color: branchColor,
        posX: bx,
        posY: 0.14,
        posZ: bz,
        radiusSize: 0.46,
        openable: sector.branchOpenable,
        isExternal: false,
        hop: 1,
      })

      edges.push({
        id: `tree-${root.id}-${sector.branchId}`,
        kind: 'tree',
        fromId: root.id,
        toId: sector.branchId,
        relationLabel: sector.branchOpenable ? '하위 묶음' : '시기 구분',
        directed: false,
        color: branchColor,
        archLift: 0.08,
      })
      anchorParentId = sector.branchId
    }

    const padRatio = sectors.length > 1 ? 0.06 : 0
    const paddedStart = sectorStart + angleSpan * padRatio
    const paddedEnd = sectorEnd - angleSpan * padRatio
    const memberAngles = distributeAngles(sector.members.length, paddedStart, paddedEnd)

    sector.members.forEach((member, memberIdx) => {
      const theta = memberAngles[memberIdx]
      const progress =
        sector.members.length > 1 ? memberIdx / (sector.members.length - 1) : 0.35
      const radialDist =
        COLLECTION_EVENT_INNER_RING +
        progress * (COLLECTION_EVENT_OUTER_RING - COLLECTION_EVENT_INNER_RING)
      const memberColor =
        colorOf(member.id) ??
        sector.branchColor ??
        eventDomainDef(isEventDomainKey(member.domain) ? member.domain : 'OTHER').soft.textDark

      nodes.push({
        id: member.id,
        entityId: member.id,
        kind: 'event',
        label: member.title,
        number: numberById.get(member.id) ?? null,
        yearLabel: yearOf(member.startDate),
        subtitle: member.location ?? null,
        color: memberColor,
        posX: roundCoord(Math.cos(theta) * radialDist),
        posY: roundCoord(0.05 + (memberIdx % 2) * 0.22),
        posZ: roundCoord(Math.sin(theta) * radialDist),
        radiusSize: member.kind === 'COLLECTION' ? 0.38 : 0.3,
        openable: true,
        isExternal: false,
        hop: sector.branchId ? 2 : 1,
      })

      const directParentId =
        member.parentEventId &&
        (member.parentEventId === anchorParentId ||
          sector.members.some((item) => item.id === member.parentEventId))
          ? member.parentEventId
          : anchorParentId

      edges.push({
        id: `tree-${directParentId}-${member.id}`,
        kind: 'tree',
        fromId: directParentId,
        toId: member.id,
        relationLabel: '소속 전개',
        directed: false,
        color: memberColor,
        archLift: 0.05,
      })
    })
  }

  const activeRelations = relations.filter((rel) => !hiddenTypes.has(rel.type))
  const placedMap = new Map(nodes.map((item) => [item.id, item]))

  const externalMap = new Map<
    string,
    { id: string; title: string; startDate: string | null; anchorNodeId: string }
  >()
  for (const rel of activeRelations) {
    if (!rel.external) continue
    const extNodeId = `ext:${rel.external.id}`
    if (placedMap.has(extNodeId) || externalMap.has(extNodeId)) continue
    const internalId = rel.external.side === 'from' ? rel.toId : rel.fromId
    if (!placedMap.has(internalId)) continue
    externalMap.set(extNodeId, {
      id: rel.external.id,
      title: rel.external.title,
      startDate: rel.external.startDate,
      anchorNodeId: internalId,
    })
  }

  const externalEntries = [...externalMap.entries()]
  externalEntries.forEach(([extNodeId, extInfo], extIdx) => {
    const anchor = placedMap.get(extInfo.anchorNodeId)
    const baseAngle =
      anchor && (anchor.posX !== 0 || anchor.posZ !== 0)
        ? Math.atan2(anchor.posZ, anchor.posX)
        : (extIdx / Math.max(1, externalEntries.length)) * Math.PI * 2
    const jitterAngle = baseAngle + ((extIdx % 3) - 1) * 0.14
    const extNode: Mind3DNode = {
      id: extNodeId,
      entityId: extInfo.id,
      kind: 'external',
      label: extInfo.title,
      number: '외부',
      yearLabel: yearOf(extInfo.startDate),
      subtitle: '이 묶음 밖 연관 사건',
      color: '#f59e0b',
      posX: roundCoord(Math.cos(jitterAngle) * COLLECTION_EXTERNAL_RING),
      posY: 0.65,
      posZ: roundCoord(Math.sin(jitterAngle) * COLLECTION_EXTERNAL_RING),
      radiusSize: 0.32,
      openable: true,
      isExternal: true,
      hop: 3,
    }
    nodes.push(extNode)
    placedMap.set(extNodeId, extNode)
  })

  let causalEdgeCount = 0
  for (const rel of activeRelations) {
    const fromKey = placedMap.has(rel.fromId) ? rel.fromId : `ext:${rel.fromId}`
    const toKey = placedMap.has(rel.toId) ? rel.toId : `ext:${rel.toId}`
    const fromNode = placedMap.get(fromKey)
    const toNode = placedMap.get(toKey)
    if (!fromNode || !toNode || fromNode.id === toNode.id) continue

    const chord = Math.hypot(
      toNode.posX - fromNode.posX,
      toNode.posZ - fromNode.posZ,
    )
    edges.push({
      id: `causal-${rel.id}`,
      kind: 'causal',
      fromId: fromNode.id,
      toId: toNode.id,
      relationType: rel.type,
      relationLabel: RELATION_TYPE_NAME[rel.type],
      description: rel.description,
      directed: DIRECTED_RELATIONS.has(rel.type),
      color: relationColorOf(rel.type),
      archLift: roundCoord(Math.min(5.2, 1.35 + chord * 0.22)),
    })
    causalEdgeCount += 1
  }

  let actorBridgeCount = 0
  if (includeActors) {
    const placedEventSources = [root, ...activeOrdered].filter((item) =>
      placedMap.has(item.id),
    )

    const personEventsMap = new Map<
      string,
      { label: string; eventIds: string[] }
    >()
    const countryEventsMap = new Map<
      string,
      {
        rawId: string
        countryKind: 'modern' | 'historical'
        label: string
        eventIds: string[]
      }
    >()

    for (const evNode of placedEventSources) {
      if (evNode.id === root.id) continue
      const seenPersonInEvent = new Set<string>()
      for (const personItem of evNode.persons ?? []) {
        if (!personItem.personId || seenPersonInEvent.has(personItem.personId)) continue
        seenPersonInEvent.add(personItem.personId)
        const displayName = formatOverviewPersonLabel(personItem)
        if (!displayName) continue
        const existing = personEventsMap.get(personItem.personId) ?? {
          label: displayName,
          eventIds: [],
        }
        existing.eventIds.push(evNode.id)
        personEventsMap.set(personItem.personId, existing)
      }

      const seenCountryInEvent = new Set<string>()
      for (const countryItem of evNode.countries ?? []) {
        if (!countryItem.key || seenCountryInEvent.has(countryItem.key)) continue
        seenCountryInEvent.add(countryItem.key)
        const existing = countryEventsMap.get(countryItem.key) ?? {
          rawId: countryItem.id,
          countryKind: countryItem.kind,
          label: countryItem.flagEmoji
            ? `${countryItem.flagEmoji} ${countryItem.name}`
            : countryItem.name,
          eventIds: [],
        }
        existing.eventIds.push(evNode.id)
        countryEventsMap.set(countryItem.key, existing)
      }
    }

    const topSharedPersons = [...personEventsMap.entries()]
      .filter(([, entry]) => entry.eventIds.length >= 2)
      .sort((left, right) => right[1].eventIds.length - left[1].eventIds.length)
      .slice(0, 7)

    const topSharedCountries = [...countryEventsMap.entries()]
      .filter(([, entry]) => entry.eventIds.length >= 2)
      .sort((left, right) => right[1].eventIds.length - left[1].eventIds.length)
      .slice(0, 6)

    const addActorSatellite = (opts: {
      actorNodeId: string
      rawEntityId: string
      actorKind: 'actor-person' | 'actor-country'
      actorCountryKind?: 'modern' | 'historical'
      label: string
      linkedEventIds: string[]
      elevationBase: number
      slotIdx: number
    }) => {
      const coords = opts.linkedEventIds
        .map((evId) => placedMap.get(evId))
        .filter((item): item is Mind3DNode => Boolean(item))
      if (coords.length < 2) return

      const avgX = coords.reduce((sum, item) => sum + item.posX, 0) / coords.length
      const avgZ = coords.reduce((sum, item) => sum + item.posZ, 0) / coords.length
      const jitterAngle = opts.slotIdx * 2.399963
      const satX = roundCoord(avgX * 0.78 + Math.cos(jitterAngle) * 0.65)
      const satZ = roundCoord(avgZ * 0.78 + Math.sin(jitterAngle) * 0.65)
      const satY = roundCoord(opts.elevationBase + (opts.slotIdx % 3) * 0.45)
      const satColor = opts.actorKind === 'actor-person' ? '#fbbf24' : '#2dd4bf'
      // 현대국가와 인물은 상세 페이지가 존재하므로 클릭 열기 가능
      const canOpenActor =
        opts.actorKind === 'actor-person' || opts.actorCountryKind === 'modern'

      const satNode: Mind3DNode = {
        id: opts.actorNodeId,
        entityId: opts.rawEntityId,
        kind: opts.actorKind,
        actorCountryKind: opts.actorCountryKind,
        label: opts.label,
        number: `${coords.length}건`,
        yearLabel: null,
        subtitle:
          opts.actorKind === 'actor-person'
            ? `공통 참여 인물 (${coords.length}개 사건 연결)`
            : `공통 참여국 (${coords.length}개 사건 연결)`,
        color: satColor,
        posX: satX,
        posY: satY,
        posZ: satZ,
        radiusSize: 0.27,
        openable: canOpenActor,
        isExternal: false,
        hop: 2,
      }
      nodes.push(satNode)
      placedMap.set(satNode.id, satNode)
      actorBridgeCount += 1

      for (const targetCoord of coords) {
        edges.push({
          id: `tether-${opts.actorNodeId}-${targetCoord.id}`,
          kind: 'actor-tether',
          fromId: opts.actorNodeId,
          toId: targetCoord.id,
          relationLabel: opts.actorKind === 'actor-person' ? '공통 인물' : '공통 국가',
          directed: false,
          color: satColor,
          archLift: 0.2,
        })
      }
    }

    topSharedPersons.forEach(([personId, info], idx) => {
      addActorSatellite({
        actorNodeId: `person:${personId}`,
        rawEntityId: personId,
        actorKind: 'actor-person',
        label: info.label,
        linkedEventIds: info.eventIds,
        elevationBase: 3.9,
        slotIdx: idx,
      })
    })

    topSharedCountries.forEach(([countryKey, info], idx) => {
      addActorSatellite({
        actorNodeId: `country:${countryKey}`,
        rawEntityId: info.rawId,
        actorKind: 'actor-country',
        actorCountryKind: info.countryKind,
        label: info.label,
        linkedEventIds: info.eventIds,
        elevationBase: 4.8,
        slotIdx: idx,
      })
    })
  }

  const orbitRings: Mind3DOrbitRing[] = []
  if (hasInnerBranchRing) {
    orbitRings.push({
      radius: COLLECTION_BRANCH_RING,
      label: branchCollections.length > 0 ? '하위 묶음 궤도' : '시기 구분 궤도',
    })
  }
  orbitRings.push({ radius: COLLECTION_EVENT_OUTER_RING, label: '세부 사건 궤도' })
  if (externalEntries.length > 0) {
    orbitRings.push({ radius: COLLECTION_EXTERNAL_RING, label: '외부 연관 사건' })
  }

  return {
    centerNodeId: root.id,
    nodes,
    edges,
    orbitRings,
    stats: {
      eventCount: nodes.filter(
        (item) => item.kind !== 'actor-person' && item.kind !== 'actor-country',
      ).length,
      causalEdgeCount,
      actorBridgeCount,
    },
  }
}

/**
 * 3) 특정 마디를 선택/호버했을 때 선행 원인 사슬(상류)과 파생 결과 사슬(하류)을 재귀 추적한다.
 */
export function traceCausalLineage3D(
  model: Mind3DConstellationModel,
  focusId: string,
): CausalLineageHighlight {
  const ancestorNodeIds = new Set<string>()
  const ancestorEdgeIds = new Set<string>()
  const descendantNodeIds = new Set<string>()
  const descendantEdgeIds = new Set<string>()
  const neighborNodeIds = new Set<string>()
  const neighborEdgeIds = new Set<string>()

  const incomingDirected = new Map<string, Mind3DEdge[]>()
  const outgoingDirected = new Map<string, Mind3DEdge[]>()

  for (const edge of model.edges) {
    if (edge.kind === 'causal' && edge.directed) {
      const outList = outgoingDirected.get(edge.fromId) ?? []
      outList.push(edge)
      outgoingDirected.set(edge.fromId, outList)

      const inList = incomingDirected.get(edge.toId) ?? []
      inList.push(edge)
      incomingDirected.set(edge.toId, inList)
    } else if (edge.fromId === focusId || edge.toId === focusId) {
      neighborEdgeIds.add(edge.id)
      neighborNodeIds.add(edge.fromId === focusId ? edge.toId : edge.fromId)
    }
  }

  const upQueue: string[] = [focusId]
  const visitedUp = new Set<string>([focusId])
  while (upQueue.length > 0) {
    const currentId = upQueue.shift()!
    for (const inEdge of incomingDirected.get(currentId) ?? []) {
      ancestorEdgeIds.add(inEdge.id)
      if (!visitedUp.has(inEdge.fromId)) {
        visitedUp.add(inEdge.fromId)
        ancestorNodeIds.add(inEdge.fromId)
        upQueue.push(inEdge.fromId)
      }
    }
  }

  const downQueue: string[] = [focusId]
  const visitedDown = new Set<string>([focusId])
  while (downQueue.length > 0) {
    const currentId = downQueue.shift()!
    for (const outEdge of outgoingDirected.get(currentId) ?? []) {
      descendantEdgeIds.add(outEdge.id)
      if (!visitedDown.has(outEdge.toId)) {
        visitedDown.add(outEdge.toId)
        descendantNodeIds.add(outEdge.toId)
        downQueue.push(outEdge.toId)
      }
    }
  }

  return {
    focusId,
    ancestorNodeIds,
    ancestorEdgeIds,
    descendantNodeIds,
    descendantEdgeIds,
    neighborNodeIds,
    neighborEdgeIds,
  }
}

/**
 * 4) 두 마디(출발 A → 도착 B) 사이의 최단 연결 경로를 탐색한다.
 * - 1순위: 순방향 인과 사슬(A → ... → B) 우선 탐색
 * - 2순위: 순방향 인과만으로 닿지 않으면 인과·공통 주역 위성·소속 가지를 포함한 최단 브리지 경로 탐색
 *   (단, 루트 중심 마디를 거치는 단순 소속 우회보다 인과선과 공통 인물·국가 위성을 우선한다)
 */
export function findShortestPath3D(
  model: Mind3DConstellationModel,
  fromId: string,
  toId: string,
): ShortestPath3DResult | null {
  if (fromId === toId) return null

  const bfsSearch = (
    adjacency: ReadonlyMap<string, ReadonlyArray<{ nextId: string; edgeId: string }>>,
  ): ShortestPath3DResult | null => {
    const queue: string[] = [fromId]
    const prevByNode = new Map<string, { parentId: string; edgeId: string }>()
    const visited = new Set<string>([fromId])

    while (queue.length > 0) {
      const current = queue.shift()!
      if (current === toId) {
        const orderedNodeIds: string[] = [toId]
        const edgeIds = new Set<string>()
        let stepCursor = toId
        while (stepCursor !== fromId) {
          const prev = prevByNode.get(stepCursor)
          if (!prev) break
          edgeIds.add(prev.edgeId)
          orderedNodeIds.push(prev.parentId)
          stepCursor = prev.parentId
        }
        orderedNodeIds.reverse()
        return { fromId, toId, orderedNodeIds, edgeIds }
      }
      for (const hop of adjacency.get(current) ?? []) {
        if (visited.has(hop.nextId)) continue
        visited.add(hop.nextId)
        prevByNode.set(hop.nextId, { parentId: current, edgeId: hop.edgeId })
        queue.push(hop.nextId)
      }
    }
    return null
  }

  // 1차: 방향성 있는 순수 인과 사슬
  const directedCausalAdj = new Map<string, Array<{ nextId: string; edgeId: string }>>()
  for (const edge of model.edges) {
    if (edge.kind !== 'causal') continue
    const fwd = directedCausalAdj.get(edge.fromId) ?? []
    fwd.push({ nextId: edge.toId, edgeId: edge.id })
    directedCausalAdj.set(edge.fromId, fwd)
    if (!edge.directed) {
      const rev = directedCausalAdj.get(edge.toId) ?? []
      rev.push({ nextId: edge.fromId, edgeId: edge.id })
      directedCausalAdj.set(edge.toId, rev)
    }
  }
  const directHit = bfsSearch(directedCausalAdj)
  if (directHit) return directHit

  // 2차: 인과 + 공통 인물/국가 위성 + 소속 가지 통합 브리지(인과·위성 간선을 앞쪽에 배치해 우선 선택)
  const orderedEdges = [...model.edges].sort((left, right) => {
    const rank = (kind: Mind3DEdgeKind) =>
      kind === 'causal' ? 0 : kind === 'actor-tether' ? 1 : 2
    return rank(left.kind) - rank(right.kind)
  })

  const bridgeAdj = new Map<string, Array<{ nextId: string; edgeId: string }>>()
  for (const edge of orderedEdges) {
    const listA = bridgeAdj.get(edge.fromId) ?? []
    listA.push({ nextId: edge.toId, edgeId: edge.id })
    bridgeAdj.set(edge.fromId, listA)

    const listB = bridgeAdj.get(edge.toId) ?? []
    listB.push({ nextId: edge.fromId, edgeId: edge.id })
    bridgeAdj.set(edge.toId, listB)
  }

  return bfsSearch(bridgeAdj)
}
