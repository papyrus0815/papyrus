/**
 * 인물 상세 가계도 — 고조부모까지 n세대 + 부모 → 본인(+배우자+형제자매) → 자녀
 *
 * 모듈 구성:
 * - constants.ts        — 레이아웃 상수, scope→한국어 라벨
 * - types.ts            — NodePerson, ChildPerson, AvatarRole, FlagSource 등
 * - context.ts          — FamilyTreeLookupContext (BFS 응답 룩업)
 * - utils.ts            — yearOf/lifeSpan/isLeft 등 순수 유틸
 * - family-tree-derive.ts — BFS 응답 가공 (부모 슬롯, 라벨, NodePerson 변환)
 * - forks.tsx           — Fork* SVG 컴포넌트 모음
 * - card.tsx            — 모든 카드 컴포넌트 + 공용 styled (GeoNode, NodeBadge 등)
 * - ancestor-column.tsx — 조상 재귀 컬럼
 * - descendant-subtree.tsx — 손자녀+ 재귀 서브트리
 * - modals.tsx          — 형제자매 전체 보기 모달 2종
 *
 * 본 파일은 메인 컴포넌트와 ego 행/자녀 행/조상 fallback 등 오케스트레이션만 담당.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import {
  FiChevronLeft,
  FiChevronRight,
  FiCrosshair,
  FiDownload,
  FiHeart,
  FiSearch,
  FiUsers,
  FiX,
} from 'react-icons/fi'
import { toPng } from 'html-to-image'
import styled, { css, useTheme } from 'styled-components'

import type { FamilyTreeData, FamilyTreePerson } from '@/shared/api/persons-family-tree'
import {
  MARRIAGE_END_REASON_LABELS,
  MARRIAGE_RANK_LABELS,
  marriageRankOrder,
  resolvePerspectiveMarriageRankLabel,
} from '@/shared/lib/marriage-rank-labels'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

import { AncestorColumn } from './ancestor-column'
import {
  CardBottomMarksSlot,
  CardHoverInfo,
  CardTopLeftBadges,
  CardTopRightActions,
  ConsortMark,
  GeoNode,
  GeoThumbnail,
  InMarriageBadge,
  NodeBadge,
  NodeNameBlock,
  NodePersonCompactCard,
  SiblingCompactNode,
} from './card'
import {
  ANC_PARENTS_GAP,
  CHILD_GAP,
  CHILD_GROUP_EXTRA_GAP,
  DESCENDANT_MAX_DEPTH,
  FT_MAX_DEPTH,
  GP_PAIR_GAP,
  GP_PAIR_W,
  NODE_H,
  NODE_W,
  SPOUSE_JOIN_MARGIN,
  SPOUSE_JOIN_SPAN,
  SPOUSE_JOIN_W,
  SPOUSE_STACK_GAP,
  TRUNCATION_SCOPE_LABEL,
} from './constants'
import {
  FamilyTreeLookupContext,
  KinshipLookupContext,
  PivotPersonContext,
  SpouseNamesLookupContext,
  TreeVisualStateContext,
  type UnlinkRelationHandler,
} from './context'
import { DescendantSubtree } from './descendant-subtree'
import { computeKinshipMap, formatChildRoleBadge } from './kinship'
import {
  classifySiblingKinship,
  ftPersonToNodePerson,
  ftResolveParentIds,
  isMaternalHalfOfDisplayedMother,
  isPaternalHalfOfDisplayedFather,
  siblingKinshipAriaLabel,
  siblingKinshipBadgeLabel,
  sharesDisplayedParentPair,
  withParentNames,
  withSiblingKinshipMeta,
  type SiblingParentFks,
} from './family-tree-derive'
import {
  CoupleDropLine,
  FatherLineOverlay,
  ForkFromOneParent,
  ForkFromTwoGrandparents,
  ForkFromTwoParents,
  ForkFromTwoParentsMeasured,
  ForkToChildren,
  MotherLineOverlay,
  ParentsLineOverlay,
  SpouseStackJoin,
  type ParentsLineDrop,
} from './forks'
import { AncestorSiblingsModal, ChildSpousesModal, SiblingsListModal } from './modals'
import type { ChildPerson, NodePerson } from './types'
import {
  ancestorColumnWidth,
  birthYearOf,
  childrenCenterShift,
  compareSiblingChronology,
  compareSiblings,
  computeChildLayouts,
  displayInitial,
  isChildOnLeftInPair,
  isLeft,
  isRight,
} from './utils'

export interface PersonGenealogyInfographicProps {
  ego: NodePerson
  paternalGrandfather?: NodePerson | null
  paternalGrandmother?: NodePerson | null
  maternalGrandfather?: NodePerson | null
  maternalGrandmother?: NodePerson | null
  father?: NodePerson | null
  mother?: NodePerson | null
  adoptiveFather?: NodePerson | null
  adoptiveMother?: NodePerson | null
  spouses?: NodePerson[] | null
  /** @deprecated legacy 단수 배우자 — spouses 배열로 대체됨. 死코드지만 호스트 커밋 전까지 유지(G24 후속). */
  spouse?: NodePerson | null
  children?: ChildPerson[] | null
  siblings?: NodePerson[] | null
  /** FamilyTreeData를 주면 조부모 이상을 동적으로 표시 (n세대 재귀) */
  familyTreeData?: FamilyTreeData | null
  onPersonClick?: (personId: string) => void
  /** 클릭한 인물을 새 기준(ego)으로 가계도 중심 전환(피벗) */
  onPivotPerson?: (personId: string) => void
  /** 직계 가족(아버지·어머니·배우자·형제·자녀) 1클릭 연결 해제 핸들러 */
  onUnlinkRelation?: UnlinkRelationHandler
  /** 추정 배우자 카드를 정식 배우자(혼인 관계)로 즉시 승격 */
  onPromoteInferredSpouse?: (spouseId: string) => void
  /** 단독 부모만 있을 때 빈 반대편 부모 빠른 추가 핸들러 */
  onQuickAddParent?: (kind: 'father' | 'mother' | 'adoptiveFather' | 'adoptiveMother') => void
  /**
   * 내부 '가계도' 헤더 표시 여부(기본 true). 호스트가 이미 자체 섹션 라벨을 그리는 경우
   * false로 꺼서 이중 헤더를 피한다(person-detail-panel의 '가족 관계' 라벨).
   */
  showHeader?: boolean
}

/** spouse 엣지에서 뽑은 배우자 노드 + provenance 메타 (inferred·혼인연도·서열·해소사유·비고) */
type SpouseEdgeEntry = {
  node: FamilyTreePerson
  inferred: boolean
  marriageStartYear: number | null
  marriageEndYear: number | null
  marriageRank: string | null
  marriageEndReason: string | null
  rankHolderId: string | null
  note: string | null
}

function compareSpouseEntries(entryA: SpouseEdgeEntry, entryB: SpouseEdgeEntry): number {
  const rankDiff =
    marriageRankOrder(entryA.marriageRank) - marriageRankOrder(entryB.marriageRank)
  if (rankDiff !== 0) return rankDiff
  const yearA = entryA.marriageStartYear ?? Number.POSITIVE_INFINITY
  const yearB = entryB.marriageStartYear ?? Number.POSITIVE_INFINITY
  return yearA - yearB
}

function formatSpouseBadge(
  sp: NodePerson,
  opts?: {
    index?: number
    totalCount?: number
    extraSpouseCount?: number
    ownerId?: string | null
    ownerGender?: string | null
  },
): string {
  const totalCount = opts?.totalCount ?? 1
  const index = opts?.index
  const extraCount = opts?.extraSpouseCount ?? 0
  const base = totalCount > 1 && index != null ? `배우자 ${index + 1}` : '배우자'
  const rankLabel = resolvePerspectiveMarriageRankLabel({
    marriageRank: sp.marriageRank,
    rankHolderId: sp.rankHolderId,
    viewerPersonId: opts?.ownerId ?? null,
    viewerGender: opts?.ownerGender ?? null,
    spouseId: sp.id ?? null,
    spouseGender: sp.gender ?? null,
  })
  const endReasonLabel = sp.marriageEndReason
    ? MARRIAGE_END_REASON_LABELS[sp.marriageEndReason] ?? null
    : null
  const suffixParts = [rankLabel, endReasonLabel].filter(Boolean)
  const withRank = suffixParts.length > 0 ? `${base} · ${suffixParts.join(' · ')}` : base
  const withInferred = sp.inferred ? `${withRank} (추정)` : withRank
  return extraCount > 0 ? `${withInferred} (+${extraCount})` : withInferred
}

/**
 * 임베드 위젯이 렌더하지 않는 BFS scope — truncation 배너에서 제외한다.
 * 'spouse-children'(배우자의 다른 결혼 자녀)은 페치되지만 임베드는 그리지 않으므로,
 * 화면에 없는 그룹의 "일부만 표시" 유령 배너를 막는다.
 * 'sibling-other-parents'는 형제 툴팁의 부모 이름 해소용 보조 페치 — 카드 그룹이 아니다.
 */
const EMBED_UNRENDERED_SCOPES = new Set<string>([
  'spouse-children',
  'sibling-other-parents',
  'grandchildren-inferred-spouses',
  'cousins',
  'nephews',
  'spouse-parents',
  'spouse-parent-spouses',
])

export function PersonGenealogyInfographic({
  ego,
  paternalGrandfather, paternalGrandmother,
  maternalGrandfather, maternalGrandmother,
  father, mother,
  adoptiveFather, adoptiveMother,
  spouses: spousesProp,
  spouse: spouseLegacy,
  children,
  siblings,
  familyTreeData,
  onPersonClick,
  onPivotPerson,
  onUnlinkRelation,
  onPromoteInferredSpouse,
  onQuickAddParent,
  showHeader = true,
}: PersonGenealogyInfographicProps) {
  const theme = useTheme()
  const [ancestorLineageMode, setAncestorLineageMode] = useState<'biological' | 'adoptive'>(
    'biological',
  )
  const [depthMode, setDepthMode] = useState<'all' | 'direct'>('all')
  const [zoomMode, setZoomMode] = useState<'100' | '75' | 'fit'>('100')
  const [hoveredCoParentId, setHoveredCoParentId] = useState<string | null>(null)
  const [expandedDuplicatePaths, setExpandedDuplicatePaths] = useState<Set<string>>(
    () => new Set(),
  )
  const [hoveredDuplicatePersonId, setHoveredDuplicatePersonId] = useState<string | null>(null)
  const [extraSpousesModalChild, setExtraSpousesModalChild] = useState<ChildPerson | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocusIdx, setSearchFocusIdx] = useState(0)
  const [monarchFocusMode, setMonarchFocusMode] = useState(false)
  const [isExportingPng, setIsExportingPng] = useState(false)
  useEffect(() => {
    setAncestorLineageMode('biological')
    setHoveredCoParentId(null)
    setExpandedDuplicatePaths(new Set())
    setHoveredDuplicatePersonId(null)
    setExtraSpousesModalChild(null)
    setSearchQuery('')
    setSearchFocusIdx(0)
    setMonarchFocusMode(false)
  }, [ego.id])

  const effectiveAncMaxDepth = depthMode === 'direct' ? 1 : FT_MAX_DEPTH

  // ── FamilyTreeData 기반 동적 조상 렌더링 준비 ──────────────────
  const ftNodeMap = useMemo(() => {
    if (!familyTreeData) return new Map<string, FamilyTreePerson>()
    const m = new Map<string, FamilyTreePerson>()
    for (const n of familyTreeData.nodes) m.set(n.id, n)
    return m
  }, [familyTreeData])

  const kinshipMap = useMemo(
    () => computeKinshipMap(familyTreeData, ego.id),
    [familyTreeData, ego.id],
  )

  const spouseNamesByPersonId = useMemo(() => {
    const m = new Map<string, string[]>()
    if (!familyTreeData) return m
    const addName = (
      pid: string,
      partnerId: string,
      rank?: string | null,
      rankHolderId?: string | null,
    ) => {
      if (pid === ego.id) return
      const partner = ftNodeMap.get(partnerId)
      if (!partner) return
      const ownerNode = ftNodeMap.get(pid)
      const base = getPersonDisplayName(partner, true)
      const rankLabel = resolvePerspectiveMarriageRankLabel({
        marriageRank: rank,
        rankHolderId,
        viewerPersonId: pid,
        viewerGender: ownerNode?.gender ?? null,
        spouseId: partnerId,
        spouseGender: partner.gender,
      })
      const formatted = rankLabel ? `${base} (${rankLabel})` : base
      const list = m.get(pid) ?? []
      if (!list.includes(formatted)) list.push(formatted)
      m.set(pid, list)
    }
    for (const e of familyTreeData.edges) {
      if (e.type !== 'spouse') continue
      addName(e.source, e.target, e.marriageRank, e.rankHolderId)
      addName(e.target, e.source, e.marriageRank, e.rankHolderId)
    }
    return m
  }, [familyTreeData, ftNodeMap, ego.id])

  const ftParentsOf = useMemo(() => {
    if (!familyTreeData) return new Map<string, string[]>()
    const m = new Map<string, string[]>()
    for (const e of familyTreeData.edges) {
      if (e.type === 'parent-child') {
        const arr = m.get(e.target) ?? []
        arr.push(e.source)
        m.set(e.target, arr)
      }
    }
    return m
  }, [familyTreeData])

  const egoFtNode = ego.id ? ftNodeMap.get(ego.id) : undefined
  const egoBioFatherId = egoFtNode?.fatherId ?? ego.fatherId ?? father?.id ?? null
  const egoBioMotherId = egoFtNode?.motherId ?? ego.motherId ?? mother?.id ?? null
  const egoAdoptFatherId =
    egoFtNode?.adoptiveFatherId ?? ego.adoptiveFatherId ?? adoptiveFather?.id ?? null
  const egoAdoptMotherId =
    egoFtNode?.adoptiveMotherId ?? ego.adoptiveMotherId ?? adoptiveMother?.id ?? null
  const hasBioParents = Boolean(egoBioFatherId || egoBioMotherId)
  const hasAdoptParents = Boolean(egoAdoptFatherId || egoAdoptMotherId)
  const hasBothBioAndAdoptLineages = hasBioParents && hasAdoptParents

  const { fatherId: ftFatherId, motherId: ftMotherId } = useMemo(
    () =>
      familyTreeData
        ? ftResolveParentIds(familyTreeData.egoId, ftParentsOf, ftNodeMap, {
            preferAdoptive: ancestorLineageMode === 'adoptive',
          })
        : {},
    [familyTreeData, ftParentsOf, ftNodeMap, ancestorLineageMode],
  )
  const usesFtAncestorTree = Boolean(familyTreeData && (ftFatherId || ftMotherId))
  const fallbackFatherNode =
    ancestorLineageMode === 'adoptive'
      ? (adoptiveFather ?? father ?? null)
      : (father ?? adoptiveFather ?? null)
  const fallbackMotherNode =
    ancestorLineageMode === 'adoptive'
      ? (adoptiveMother ?? mother ?? null)
      : (mother ?? adoptiveMother ?? null)
  const isFallbackFatherAdoptive = Boolean(
    fallbackFatherNode &&
      adoptiveFather &&
      fallbackFatherNode.id === adoptiveFather.id &&
      fallbackFatherNode.id !== father?.id,
  )
  const isFallbackMotherAdoptive = Boolean(
    fallbackMotherNode &&
      adoptiveMother &&
      fallbackMotherNode.id === adoptiveMother.id &&
      fallbackMotherNode.id !== mother?.id,
  )
  const primaryFatherId = usesFtAncestorTree
    ? (ftFatherId ?? null)
    : (fallbackFatherNode?.id ?? null)
  const primaryMotherId = usesFtAncestorTree
    ? (ftMotherId ?? null)
    : (fallbackMotherNode?.id ?? null)
  const isFtFatherAdoptive = Boolean(
    ftFatherId && ftFatherId === egoAdoptFatherId && ftFatherId !== egoBioFatherId,
  )
  const isFtMotherAdoptive = Boolean(
    ftMotherId && ftMotherId === egoAdoptMotherId && ftMotherId !== egoBioMotherId,
  )
  const secondaryParents = useMemo(() => {
    const out: Array<{
      person: NodePerson
      badge: string
      unlinkKind: 'father' | 'mother' | 'adoptiveFather' | 'adoptiveMother'
    }> = []
    const toNode = (id: string | null, fallback?: NodePerson | null): NodePerson | null => {
      if (!id) return null
      const ft = ftNodeMap.get(id)
      if (ft) return ftPersonToNodePerson(ft)
      return fallback ?? null
    }
    if (egoAdoptFatherId && egoAdoptFatherId !== primaryFatherId) {
      const node = toNode(egoAdoptFatherId, adoptiveFather)
      if (node) out.push({ person: node, badge: '양부(입양)', unlinkKind: 'adoptiveFather' })
    }
    if (egoAdoptMotherId && egoAdoptMotherId !== primaryMotherId) {
      const node = toNode(egoAdoptMotherId, adoptiveMother)
      if (node) out.push({ person: node, badge: '양모(입양)', unlinkKind: 'adoptiveMother' })
    }
    if (egoBioFatherId && egoBioFatherId !== primaryFatherId) {
      const node = toNode(egoBioFatherId, father)
      if (node) out.push({ person: node, badge: '생부(본생)', unlinkKind: 'father' })
    }
    if (egoBioMotherId && egoBioMotherId !== primaryMotherId) {
      const node = toNode(egoBioMotherId, mother)
      if (node) out.push({ person: node, badge: '생모(본생)', unlinkKind: 'mother' })
    }
    return out
  }, [
    egoAdoptFatherId,
    egoAdoptMotherId,
    egoBioFatherId,
    egoBioMotherId,
    primaryFatherId,
    primaryMotherId,
    ftNodeMap,
    adoptiveFather,
    adoptiveMother,
    father,
    mother,
  ])

  // ── 중복 조상(계보 수렴, Pedigree Collapse) 사전 탐색 ─────
  // 좌→우(친가→외가) 순으로 현재 활성 조상 트리를 순회하여 두 번 이상 등장하는 조상 ID와
  // 두 번째 이후 보조 경로(기본 접힘 대상)를 식별한다.
  const duplicateAncestorAnalysis = useMemo(() => {
    const duplicatePersonIds = new Set<string>()
    const secondaryDuplicatePaths = new Set<string>()
    if (!usesFtAncestorTree) {
      return { duplicatePersonIds, secondaryDuplicatePaths }
    }
    const seenPersonIds = new Set<string>()
    const preferAdoptive = ancestorLineageMode === 'adoptive'
    const visitBranch = (
      personId: string | undefined,
      branchPath: string,
      branchVisited: Set<string>,
    ) => {
      if (!personId || branchVisited.has(personId) || !ftNodeMap.has(personId)) return
      const depth = branchPath.length
      if (seenPersonIds.has(personId)) {
        duplicatePersonIds.add(personId)
        secondaryDuplicatePaths.add(branchPath)
        if (!expandedDuplicatePaths.has(branchPath)) {
          return
        }
      } else {
        seenPersonIds.add(personId)
      }
      if (depth >= effectiveAncMaxDepth) return
      const nextBranchVisited = new Set(branchVisited)
      nextBranchVisited.add(personId)
      const resolvedParents = ftResolveParentIds(personId, ftParentsOf, ftNodeMap, {
        preferAdoptive,
      })
      if (resolvedParents.fatherId && !branchVisited.has(resolvedParents.fatherId)) {
        visitBranch(resolvedParents.fatherId, `${branchPath}F`, nextBranchVisited)
      }
      if (resolvedParents.motherId && !branchVisited.has(resolvedParents.motherId)) {
        visitBranch(resolvedParents.motherId, `${branchPath}M`, nextBranchVisited)
      }
    }
    visitBranch(ftFatherId, 'F', new Set())
    visitBranch(ftMotherId, 'M', new Set())
    return { duplicatePersonIds, secondaryDuplicatePaths }
  }, [
    usesFtAncestorTree,
    ancestorLineageMode,
    ftFatherId,
    ftMotherId,
    ftParentsOf,
    ftNodeMap,
    effectiveAncMaxDepth,
    expandedDuplicatePaths,
  ])

  const collapsedDuplicatePaths = useMemo(() => {
    const collapsed = new Set<string>()
    for (const dupPath of duplicateAncestorAnalysis.secondaryDuplicatePaths) {
      if (!expandedDuplicatePaths.has(dupPath)) {
        collapsed.add(dupPath)
      }
    }
    return collapsed
  }, [duplicateAncestorAnalysis.secondaryDuplicatePaths, expandedDuplicatePaths])

  const toggleDuplicatePath = useCallback((targetPath: string) => {
    setExpandedDuplicatePaths((prev) => {
      const next = new Set(prev)
      if (next.has(targetPath)) next.delete(targetPath)
      else next.add(targetPath)
      return next
    })
  }, [])

  // ego 부/모 조상 컬럼의 실측 폭 — ParentsRow 레이아웃과 부모→ego fork 끝점 계산에 사용.
  // (부모는 depth 1: path 'F'/'M' 길이 1)
  const { ancFatherW, ancMotherW } = useMemo(
    () => ({
      ancFatherW: ftFatherId
        ? ancestorColumnWidth(
            ftFatherId,
            ftParentsOf,
            ftNodeMap,
            1,
            effectiveAncMaxDepth,
            new Set(),
            {
              preferAdoptive: ancestorLineageMode === 'adoptive',
              path: 'F',
              collapsedPaths: collapsedDuplicatePaths,
            },
          )
        : 0,
      ancMotherW: ftMotherId
        ? ancestorColumnWidth(
            ftMotherId,
            ftParentsOf,
            ftNodeMap,
            1,
            effectiveAncMaxDepth,
            new Set(),
            {
              preferAdoptive: ancestorLineageMode === 'adoptive',
              path: 'M',
              collapsedPaths: collapsedDuplicatePaths,
            },
          )
        : 0,
    }),
    [
      ftFatherId,
      ftMotherId,
      ftParentsOf,
      ftNodeMap,
      ancestorLineageMode,
      effectiveAncMaxDepth,
      collapsedDuplicatePaths,
    ],
  )

  // childrenOf 맵: parentId → grandchild ids (familyTreeData 기반)
  const ftChildrenOf = useMemo(() => {
    const m = new Map<string, string[]>()
    if (!familyTreeData) return m
    for (const e of familyTreeData.edges) {
      if (e.type === 'parent-child') {
        const arr = m.get(e.source) ?? []
        arr.push(e.target)
        m.set(e.source, arr)
      }
    }
    return m
  }, [familyTreeData])

  /**
   * 가계도 안 모든 인물 → 형제자매 노드 배열 (출생연도 오름차순).
   * 부모 한쪽이라도 공유하면 형제로 인정 (이복·이부·입양 형제 포함).
   * 엣지(ftParentsOf/ftChildrenOf)뿐 아니라 노드 스칼라 부모 FK도 함께 사용해,
   * 고조부모 등 최대 깊이 경계에서 부모 노드가 미페치돼 엣지가 없는 경우에도 형제를 묶는다.
   * ego 본인은 결과에서 제외 (ego의 형제는 별도 SiblingsStack로 표시).
   */
  const siblingsByPersonId = useMemo(() => {
    const out = new Map<string, FamilyTreePerson[]>()
    if (!familyTreeData) return out
    const childrenByAnyParentId = new Map<string, Set<string>>()
    const addParentChildLink = (pid: string | null | undefined, cid: string) => {
      if (!pid || pid === cid) return
      const set = childrenByAnyParentId.get(pid) ?? new Set<string>()
      set.add(cid)
      childrenByAnyParentId.set(pid, set)
    }
    for (const [pid, cids] of ftChildrenOf) {
      for (const cid of cids) addParentChildLink(pid, cid)
    }
    for (const node of familyTreeData.nodes) {
      addParentChildLink(node.fatherId, node.id)
      addParentChildLink(node.motherId, node.id)
      addParentChildLink(node.adoptiveFatherId, node.id)
      addParentChildLink(node.adoptiveMotherId, node.id)
    }
    for (const node of familyTreeData.nodes) {
      const parents = new Set<string>([
        ...(ftParentsOf.get(node.id) ?? []),
        ...([
          node.fatherId,
          node.motherId,
          node.adoptiveFatherId,
          node.adoptiveMotherId,
        ].filter((pid): pid is string => Boolean(pid && pid !== node.id))),
      ])
      if (parents.size === 0) continue
      const siblingIds = new Set<string>()
      for (const pid of parents) {
        for (const cid of childrenByAnyParentId.get(pid) ?? []) {
          if (cid !== node.id && cid !== ego.id) siblingIds.add(cid)
        }
      }
      if (siblingIds.size === 0) continue
      const siblingNodes = [...siblingIds]
        .map((sid) => ftNodeMap.get(sid))
        .filter((n): n is FamilyTreePerson => Boolean(n))
        .sort(compareSiblings)
      if (siblingNodes.length > 0) out.set(node.id, siblingNodes)
    }
    return out
  }, [familyTreeData, ftChildrenOf, ftParentsOf, ftNodeMap, ego.id])

  /**
   * BFS 응답이 도착했을 때 ego의 형제/배우자/자녀를 BFS 단일 출처에서 도출.
   * REST props(`siblings`/`spouses`/`children`)는 BFS 로드 전 초기 렌더와 폴백 용도로만 사용 —
   * 데이터 출처 이중화로 인한 drift를 방지한다.
   *
   * 동일 인물의 country·sovereignCountry·illegitimate·연도 등이 두 응답에서 다르게 올 수
   * 있어 BFS를 정본으로 삼는다. BFS는 inferred 배우자(자녀의 다른 친부모로 추론된 사람)도
   * 포함하므로 ego 카드 옆에 더 풍부한 가족이 노출된다.
   */
  const ftDerivedEgoFamily = useMemo(() => {
    if (!familyTreeData || !ego.id) return null
    const egoId = ego.id

    // 형제 — siblingsByPersonId에서 추출
    const sibs = (siblingsByPersonId.get(egoId) ?? []).map(ftPersonToNodePerson)

    // 배우자 — spouse 엣지에서 ego가 끼인 것. 엣지 provenance(inferred)·혼인연도를 함께 보존해
    // '배우자(추정)' 구분에 사용(임베드가 추론 배우자를 확정처럼 그리던 오정보 방지).
    const sps: NodePerson[] = []
    const spouseEdgesByPersonId = new Map<string, SpouseEdgeEntry[]>()
    for (const e of familyTreeData.edges) {
      if (e.type !== 'spouse') continue
      const validRankHolderId =
        e.rankHolderId && (e.rankHolderId === e.source || e.rankHolderId === e.target)
          ? e.rankHolderId
          : null
      const meta = {
        inferred: Boolean(e.inferred),
        marriageStartYear: e.marriageStartYear ?? null,
        marriageEndYear: e.marriageEndYear ?? null,
        marriageRank: e.marriageRank ?? null,
        marriageEndReason: e.marriageEndReason ?? null,
        rankHolderId: validRankHolderId,
        note: e.note ?? null,
      }
      const a = ftNodeMap.get(e.source)
      const b = ftNodeMap.get(e.target)
      if (a) {
        const list = spouseEdgesByPersonId.get(e.target) ?? []
        list.push({ node: a, ...meta })
        spouseEdgesByPersonId.set(e.target, list)
      }
      if (b) {
        const list = spouseEdgesByPersonId.get(e.source) ?? []
        list.push({ node: b, ...meta })
        spouseEdgesByPersonId.set(e.source, list)
      }
    }
    const toSpouseNode = (entry: SpouseEdgeEntry): NodePerson => ({
      ...ftPersonToNodePerson(entry.node),
      inferred: entry.inferred,
      marriageRank: entry.marriageRank,
      marriageEndReason: entry.marriageEndReason,
      rankHolderId: entry.rankHolderId,
      marriageStartYear: entry.marriageStartYear,
      marriageEndYear: entry.marriageEndYear,
      marriageNote: entry.note,
    })
    // '배우자 N' 번호가 엣지 발견 순서(UUID·BFS 순)로 흔들리지 않게
    // 서열(정실 우선) → 혼인 시작 부호연도(미상 뒤) 로 안정 정렬.
    const egoSpouseEntries = [...(spouseEdgesByPersonId.get(egoId) ?? [])].sort(
      compareSpouseEntries,
    )
    const egoSpouseOrderMap = new Map<string, number>()
    egoSpouseEntries.forEach((entry, idx) => {
      egoSpouseOrderMap.set(entry.node.id, idx)
      sps.push(toSpouseNode(entry))
    })

    // 자녀 — ftChildrenOf[ego.id], 각 자녀의 spouse를 spouse 엣지에서 찾아 join.
    // 툴팁에 반대편 부모 이름 주입(ego 본인 라인은 자명하므로 생략) — 다중 혼인에서
    // 어느 배우자 소생인지 hover로 확인 가능(칩은 반대편 부모가 갈릴 때만).
    // 양자(adoptiveFatherId/adoptiveMotherId === egoId 이고 친부모 !== egoId)는 생부/생모가 아닌
    // 함께 입양한 양부모(배우자) 기준으로 서열 순서를 판별해야 생부가 배우자로 오인되지 않는다.
    const otherParentRankOf = (c: FamilyTreePerson): number => {
      const isAdopted =
        (c.adoptiveFatherId === egoId || c.adoptiveMotherId === egoId) &&
        c.fatherId !== egoId &&
        c.motherId !== egoId
      const otherId = isAdopted
        ? c.adoptiveFatherId && c.adoptiveFatherId !== egoId
          ? c.adoptiveFatherId
          : c.adoptiveMotherId && c.adoptiveMotherId !== egoId
            ? c.adoptiveMotherId
            : null
        : c.fatherId && c.fatherId !== egoId
          ? c.fatherId
          : c.motherId && c.motherId !== egoId
            ? c.motherId
            : null
      if (!otherId) return 999
      return egoSpouseOrderMap.get(otherId) ?? 998
    }
    const childIds = ftChildrenOf.get(egoId) ?? []
    const childs: ChildPerson[] = childIds
      .map((cid) => ftNodeMap.get(cid))
      .filter((c): c is FamilyTreePerson => Boolean(c))
      // 같은 부모(본인+같은 배우자)의 자녀끼리 한 묶음으로 — 배우자 서열 1차, 출생순 2차.
      // 출생순을 1차로 두면 다중 혼인에서 A 소생·B 소생이 한 줄에 번갈아 섞인다.
      .sort((childA, childB) => {
        const rankA = otherParentRankOf(childA)
        const rankB = otherParentRankOf(childB)
        if (rankA !== rankB) return rankA - rankB
        const chrono = compareSiblingChronology(childA, childB)
        if (chrono !== 0) return chrono
        return compareSiblings(childA, childB)
      })
      .map((c) => {
        const spouseCandidates = [...(spouseEdgesByPersonId.get(c.id) ?? [])].sort(
          compareSpouseEntries,
        )
        const sp = spouseCandidates[0] ?? null
        const isAdopted =
          (c.adoptiveFatherId === egoId || c.adoptiveMotherId === egoId) &&
          c.fatherId !== egoId &&
          c.motherId !== egoId
        return {
          ...withParentNames(ftPersonToNodePerson(c), ftNodeMap, { omitParentId: egoId }),
          isAdopted,
          spouse: sp ? toSpouseNode(sp) : null,
          extraSpouseCount: Math.max(0, spouseCandidates.length - 1),
          allSpouses: spouseCandidates.map(toSpouseNode),
        }
      })

    return { siblings: sibs, spouses: sps, children: childs }
  }, [familyTreeData, siblingsByPersonId, ftChildrenOf, ftNodeMap, ego.id])

  const spouseList: NodePerson[] = useMemo(
    () =>
      ftDerivedEgoFamily?.spouses ??
      (spousesProp != null
        ? (spousesProp.filter(Boolean) as NodePerson[])
        : spouseLegacy
          ? [spouseLegacy]
          : []),
    [ftDerivedEgoFamily, spousesProp, spouseLegacy],
  )

  // useMemo로 참조 안정화 — 매 렌더 새 배열이면 이를 deps로 갖는 하위 memo
  // (descendantsByParentId·childLayouts·childrenShift)가 전부 무효화된다.
  // REST 폴백 경로에서도 다중 배우자일 때 배우자 서열 순 → 출생순으로 묶어 소생 그룹이 섞이지 않게 정렬한다.
  const childList = useMemo(() => {
    if (ftDerivedEgoFamily?.children) {
      return ftDerivedEgoFamily.children.filter(Boolean)
    }
    const rawChildren = (children ?? []).filter(Boolean)
    if (spouseList.length < 2 || !ego.id || rawChildren.length < 2) {
      return rawChildren
    }
    const egoId = ego.id
    const spouseOrder = new Map<string, number>()
    spouseList.forEach((spouseItem, idx) => {
      if (spouseItem.id) spouseOrder.set(spouseItem.id, idx)
    })
    const rankOfChild = (childItem: ChildPerson): number => {
      const isAdopted =
        Boolean(childItem.isAdopted) ||
        Boolean(
          (childItem.adoptiveFatherId === egoId || childItem.adoptiveMotherId === egoId) &&
            childItem.fatherId !== egoId &&
            childItem.motherId !== egoId,
        )
      const otherId = isAdopted
        ? childItem.adoptiveFatherId && childItem.adoptiveFatherId !== egoId
          ? childItem.adoptiveFatherId
          : childItem.adoptiveMotherId && childItem.adoptiveMotherId !== egoId
            ? childItem.adoptiveMotherId
            : null
        : childItem.fatherId && childItem.fatherId !== egoId
          ? childItem.fatherId
          : childItem.motherId && childItem.motherId !== egoId
            ? childItem.motherId
            : null
      if (!otherId) return 999
      return spouseOrder.get(otherId) ?? 998
    }
    return rawChildren.slice().sort((childA, childB) => {
      const rankDiff = rankOfChild(childA) - rankOfChild(childB)
      if (rankDiff !== 0) return rankDiff
      const chrono = compareSiblingChronology(childA, childB)
      if (chrono !== 0) return chrono
      return compareSiblings(childA, childB)
    })
  }, [ftDerivedEgoFamily, children, spouseList, ego.id])

  /**
   * 각 부모(=ego의 자녀, 손자녀, …) → 다음 세대 노드 배열 (출생연도 오름차순).
   *
   * **사촌결혼 dedupe (H1)**: BFS 순서로 인물별 첫 부모에게만 할당 — 동일 인물이
   * 양쪽 부모 분기에서 두 번 그려지는 문제 방지.
   *
   * **결혼 마커 (M1)**: 각 후손에 대해 dedupe 후 미할당된 다른 부모가
   * 가계도 안 다른 후손이면 "내부 결혼"으로 표시. 한 인물이 가계도 안 여러 친척과
   * 결혼한 경우(왕가 재혼 케이스) 모두 표시되도록 배열로 관리한다.
   */
  const {
    descendantsByParentId,
    inMarriageByPersonId,
    hasDescendantBothBioAndAdoptLineages,
  } = useMemo(() => {
    const out = new Map<string, FamilyTreePerson[]>()
    const inMarriage = new Map<string, FamilyTreePerson[]>()
    if (!familyTreeData) {
      return {
        descendantsByParentId: out,
        inMarriageByPersonId: inMarriage,
        hasDescendantBothBioAndAdoptLineages: false,
      }
    }
    const childIds = new Set(childList.map((c) => c.id).filter(Boolean) as string[])
    const excludeIds = new Set<string>([ego.id, ...childIds].filter(Boolean) as string[])

    const bioChildrenOf = new Map<string, string[]>()
    const adoptChildrenOf = new Map<string, string[]>()
    const bioParentsByTarget = new Map<string, string[]>()
    const adoptParentsByTarget = new Map<string, string[]>()
    for (const e of familyTreeData.edges) {
      if (e.type !== 'parent-child') continue
      const childMap = e.lineage === 'adoptive' ? adoptChildrenOf : bioChildrenOf
      const cArr = childMap.get(e.source) ?? []
      if (!cArr.includes(e.target)) cArr.push(e.target)
      childMap.set(e.source, cArr)

      const targetMap = e.lineage === 'adoptive' ? adoptParentsByTarget : bioParentsByTarget
      const pArr = targetMap.get(e.target) ?? []
      if (!pArr.includes(e.source)) pArr.push(e.source)
      targetMap.set(e.target, pArr)
    }

    // Phase 1: 세대별(level-by-level) 후손 첫 부모 결정.
    // 형제간 양자 출계(형 A와 동생 B 사이에 손자녀 입양)에서 형/동생 나이순에 따라 귀속이 뒤집히지 않도록
    // 현재 계보 모드(ancestorLineageMode)의 우선 계보 간선을 먼저 배정하고, 미배정 후손만 차순위 계보 간선으로 배정한다.
    const primaryParent = new Map<string, string>()
    let currentLevel: string[] = [...childIds]
    const seen = new Set<string>(childIds)
    const preferAdoptiveDesc = ancestorLineageMode === 'adoptive'
    const firstMap = preferAdoptiveDesc ? adoptChildrenOf : bioChildrenOf
    const secondMap = preferAdoptiveDesc ? bioChildrenOf : adoptChildrenOf

    while (currentLevel.length > 0) {
      const nextLevel: string[] = []
      for (const sourceMap of [firstMap, secondMap]) {
        for (const pid of currentLevel) {
          const childIdsOfP = sourceMap.get(pid) ?? []
          const childNodes = childIdsOfP
            .map((cid) => ftNodeMap.get(cid))
            .filter((n): n is FamilyTreePerson => Boolean(n))
            .filter((n) => !excludeIds.has(n.id))
            .sort(compareSiblings)
          for (const cn of childNodes) {
            if (!primaryParent.has(cn.id)) {
              primaryParent.set(cn.id, pid)
              if (!seen.has(cn.id)) {
                seen.add(cn.id)
                nextLevel.push(cn.id)
              }
            }
          }
        }
      }
      currentLevel = nextLevel
    }

    // Phase 2: descendantsByParentId 빌드 — primary parent 한 명에게만 자녀 할당
    for (const [descId, primaryPid] of primaryParent) {
      const node = ftNodeMap.get(descId)
      if (!node) continue
      const list = out.get(primaryPid) ?? []
      list.push(node)
      out.set(primaryPid, list)
    }
    for (const list of out.values()) {
      list.sort(compareSiblings)
    }

    // Phase 3: 내부 결혼 마커 — 다중 in-tree 결혼은 모두 누적.
    // 주의: 친생 간선(fatherId+motherId)과 입양 간선(adoptiveFatherId+adoptiveMotherId)을 혼합하면
    // 형제간 출계 입양(형 A의 친자를 동생 B가 입양)에서 A와 B가 부부(내부 근친혼)로 오판되므로,
    // 반드시 같은 계보 축(친부+친모 쌍, 또는 양부+양모 쌍) 내부에서만 공동 부모 여부를 판정한다.
    const pushInMarriage = (key: string, partner: FamilyTreePerson) => {
      const list = inMarriage.get(key) ?? []
      if (!list.some((p) => p.id === partner.id)) list.push(partner)
      inMarriage.set(key, list)
    }
    const isInTreeDescendant = (pid: string) => primaryParent.has(pid) || childIds.has(pid)
    let hasDescLineageDual = false
    for (const [descId] of primaryParent) {
      const descNode = ftNodeMap.get(descId)
      const hasScalarFks =
        descNode && (descNode.fatherId !== undefined || descNode.motherId !== undefined)
      const bioPair = hasScalarFks
        ? ([descNode.fatherId, descNode.motherId].filter(Boolean) as string[])
        : (bioParentsByTarget.get(descId) ?? [])
      const adoptPair = hasScalarFks
        ? ([descNode.adoptiveFatherId, descNode.adoptiveMotherId].filter(Boolean) as string[])
        : (adoptParentsByTarget.get(descId) ?? [])

      const inTreeBio = [...new Set(bioPair)].filter(isInTreeDescendant)
      const inTreeAdopt = [...new Set(adoptPair)].filter(
        (pid) => isInTreeDescendant(pid) && !inTreeBio.includes(pid),
      )
      if (inTreeBio.length > 0 && inTreeAdopt.length > 0) {
        hasDescLineageDual = true
      }

      for (const coParentGroup of [bioPair, adoptPair]) {
        const inTreeCoParents = [...new Set(coParentGroup)].filter(isInTreeDescendant)
        if (inTreeCoParents.length < 2) continue
        for (let i = 0; i < inTreeCoParents.length; i++) {
          for (let j = i + 1; j < inTreeCoParents.length; j++) {
            const pA = ftNodeMap.get(inTreeCoParents[i])
            const pB = ftNodeMap.get(inTreeCoParents[j])
            if (pA && pB && pA.id !== pB.id) {
              pushInMarriage(pA.id, pB)
              pushInMarriage(pB.id, pA)
            }
          }
        }
      }
    }

    return {
      descendantsByParentId: out,
      inMarriageByPersonId: inMarriage,
      hasDescendantBothBioAndAdoptLineages: hasDescLineageDual,
    }
  }, [familyTreeData, ftChildrenOf, ftNodeMap, ftParentsOf, childList, ego.id, ancestorLineageMode])

  const siblingList = useMemo(
    () =>
      (ftDerivedEgoFamily?.siblings ?? siblings ?? [])
        .filter(Boolean)
        .slice()
        .sort(compareSiblings),
    [ftDerivedEgoFamily, siblings],
  )

  /**
   * 형제 판별 기준(anchor=ego)의 부모 FK — BFS 노드 스칼라(정본) 우선, REST 폴백은
   * ego.fatherId 또는 father/mother prop의 id. 폴백도 동일한 FK 사실이라 판정 규칙이 같아
   * BFS 도착 시 라벨이 강등되지 않는다(동일 입력 → 동일 판정).
   */
  const egoParentFks = useMemo<SiblingParentFks>(() => {
    const bfsEgo = ego.id ? ftNodeMap.get(ego.id) : undefined
    if (bfsEgo && bfsEgo.fatherId !== undefined && bfsEgo.motherId !== undefined) {
      return {
        fatherId: bfsEgo.fatherId ?? null,
        motherId: bfsEgo.motherId ?? null,
        adoptiveFatherId: bfsEgo.adoptiveFatherId ?? null,
        adoptiveMotherId: bfsEgo.adoptiveMotherId ?? null,
      }
    }
    return {
      fatherId: ego.fatherId ?? father?.id ?? null,
      motherId: ego.motherId ?? mother?.id ?? null,
      adoptiveFatherId: ego.adoptiveFatherId ?? adoptiveFather?.id ?? null,
      adoptiveMotherId: ego.adoptiveMotherId ?? adoptiveMother?.id ?? null,
    }
  }, [ftNodeMap, ego, father, mother, adoptiveFather, adoptiveMother])

  const isNodeOpenable = useCallback(
    (id?: string | null) => !id || ftNodeMap.get(id)?.isOwned !== false,
    [ftNodeMap],
  )

  const clickableProps = (id?: string) => {
    // BFS 응답에 isOwned=false로 온 노드는 상세를 열 수 없음(다른 계정 등록) → 클릭 비활성 + dim.
    const openable = isNodeOpenable(id)
    if (!openable)
      return { $dimmed: true, title: '다른 계정이 등록한 인물이라 상세를 열 수 없습니다' }
    return id && onPersonClick
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick: () => onPersonClick(id),
          onKeyDown: (event: ReactKeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onPersonClick(id)
            }
          },
          $clickable: true,
        }
      : {}
  }

  const rawHasPaternalGp =
    !isFallbackFatherAdoptive && Boolean(paternalGrandfather || paternalGrandmother)
  const rawHasMaternalGp =
    !isFallbackMotherAdoptive && Boolean(maternalGrandfather || maternalGrandmother)
  const hasPaternalGp = depthMode !== 'direct' && rawHasPaternalGp
  const hasMaternalGp = depthMode !== 'direct' && rawHasMaternalGp
  const hasParents = Boolean(fallbackFatherNode || fallbackMotherNode)
  const twoParents = Boolean(fallbackFatherNode && fallbackMotherNode)
  const hasSpouses = spouseList.length > 0
  const hasChildren = childList.length > 0
  const hasSiblings = siblingList.length > 0

  const hasFatherSide = Boolean(fallbackFatherNode || hasPaternalGp)
  const hasMotherSide = Boolean(fallbackMotherNode || hasMaternalGp)
  const twoSides = hasFatherSide && hasMotherSide

  const hasFtAncestors = Boolean(ftFatherId || ftMotherId)
  const hasDeepAncestors = useMemo(() => {
    if (usesFtAncestorTree) {
      const checkParentHasParents = (parentId?: string) => {
        if (!parentId) return false
        const upper = ftResolveParentIds(parentId, ftParentsOf, ftNodeMap, {
          preferAdoptive: ancestorLineageMode === 'adoptive',
        })
        return Boolean(upper.fatherId || upper.motherId)
      }
      return checkParentHasParents(ftFatherId) || checkParentHasParents(ftMotherId)
    }
    return rawHasPaternalGp || rawHasMaternalGp
  }, [
    usesFtAncestorTree,
    ftFatherId,
    ftMotherId,
    ftParentsOf,
    ftNodeMap,
    ancestorLineageMode,
    rawHasPaternalGp,
    rawHasMaternalGp,
  ])
  const hasMultiGenTree = hasDeepAncestors || descendantsByParentId.size > 0

  // 여기서 조기 return하면 아래 useState/useMemo(6개)가 조건부로 실행돼 Rules of Hooks 위반.
  // 듀얼 소스(REST props + family-tree BFS) refetch 레이스로 마운트 중 조건이 뒤집히면
  // 렌더 간 훅 수가 달라져 React가 throw한다. 실제 반환은 모든 훅을 지난 렌더 직전에서.
  const isEmptyTree =
    !hasFatherSide &&
    !hasMotherSide &&
    !rawHasPaternalGp &&
    !rawHasMaternalGp &&
    !hasFtAncestors &&
    secondaryParents.length === 0 &&
    !hasSpouses &&
    !hasChildren &&
    !hasSiblings

  const firstSpouse = spouseList[0] ?? null
  // 형제자매가 있으면 왼쪽을 차지하므로, 배우자는 항상 오른쪽
  const spouseSide: 'left' | 'right' | null = hasSpouses
    ? hasSiblings || (!isRight(ego) && !isLeft(firstSpouse)) ? 'right' : 'left'
    : null

  // ── 본인 부부 → 자녀 줄기 시작점 ─────
  // 모든 자녀의 반대편 부모가 화면의 배우자 중 한 명으로 확인될 때만 부부 사이(♥)에서 내린다.
  // 배우자가 여럿이면 ♥(본인–배우자 스택 연결점)에서 줄기를 내려 소생별 묶음 바로 가른다.
  // 반대편 부모 미상/배우자 아닌 상대의 자녀가 섞이면 «누구 소생»을 단정하지 않도록 본인 카드에서 내린다.
  const childCoParentIdList = useMemo(() => {
    const egoId = ego.id
    if (!egoId) return null
    const otherParentOf = (first?: string | null, second?: string | null) =>
      first === egoId ? (second ?? null) : second === egoId ? (first ?? null) : null
    return childList.map((child) =>
      child.isAdopted
        ? otherParentOf(child.adoptiveFatherId, child.adoptiveMotherId)
        : otherParentOf(child.fatherId, child.motherId),
    )
  }, [ego.id, childList])
  const childrenFromCouple = useMemo(() => {
    if (!childCoParentIdList || childList.length === 0 || spouseList.length === 0) return false
    const spouseIds = new Set(spouseList.map((spouseItem) => spouseItem.id).filter(Boolean))
    return childCoParentIdList.every((otherId) => otherId != null && spouseIds.has(otherId))
  }, [childCoParentIdList, childList.length, spouseList])
  /**
   * 다중 혼인 소생 묶음 키:
   * - 모든 자녀가 화면 배우자 소생으로 확인되면(childrenFromCouple) 기존대로 배우자별 묶음.
   * - 일부 자녀의 반대편 부모가 미상(null)이거나 화면 밖 인물이어도, 화면 배우자 소생이 1명 이상
   *   확인되고 구분되는 묶음이 2개 이상이면(예: 배우자 A 소생 · 배우자 B 소생 · 미기록/기타)
   *   본인 카드에서 줄기를 내리되 2단 소생별 묶음 막대와 묶음 간격(48px)은 그대로 유지한다.
   */
  const childGroupKeys = useMemo(() => {
    if (!childCoParentIdList || childList.length < 2 || spouseList.length < 2) return undefined
    const spouseIds = new Set(
      spouseList.map((spouseItem) => spouseItem.id).filter(Boolean) as string[],
    )
    const hasAnyKnownSpouseChild = childCoParentIdList.some(
      (otherId) => otherId != null && spouseIds.has(otherId),
    )
    if (!hasAnyKnownSpouseChild) return undefined
    const bucketKeys = childCoParentIdList.map((otherId) =>
      otherId != null && spouseIds.has(otherId) ? otherId : '__other__',
    )
    return new Set(bucketKeys).size >= 2 ? bucketKeys : undefined
  }, [childCoParentIdList, childList.length, spouseList])

  // ── 부모→본인 혈연선에 함께 매달 형제 판정 ─────
  // 화면에 그려진 부모 쌍과 부모가 같은 형제만 본인과 같은 가로 막대에 매단다.
  // 보조 부모(생가·양가 병존)는 트리 바깥 상단 보조 계보 바에 분리 표시하므로
  // 주 계보의 부모 fork→본인·친형제 혈연선이 끊기지 않고 항상 이어진다.
  const parentsLineLineage: 'biological' | 'adoptive' = (
    usesFtAncestorTree
      ? isFtFatherAdoptive || isFtMotherAdoptive
      : isFallbackFatherAdoptive || isFallbackMotherAdoptive
  )
    ? 'adoptive'
    : 'biological'
  const parentsLineAvailable = usesFtAncestorTree || hasParents
  const isOnParentsLine = useCallback(
    (sib: NodePerson) =>
      parentsLineAvailable && sharesDisplayedParentPair(egoParentFks, sib, parentsLineLineage),
    [parentsLineAvailable, egoParentFks, parentsLineLineage],
  )

  // ── 이복형제(아버지만 같음)·이부형제(어머니만 같음) 분기선 판정 ─────
  // 조상 트리(ft) 모드에서 친아버지/친어머니가 보이고 친계 부모 선일 때 각각 해당 부모 단독 줄기에서 점선을 내린다.
  const fatherLineAvailable =
    parentsLineAvailable &&
    parentsLineLineage === 'biological' &&
    usesFtAncestorTree &&
    Boolean(ftFatherId) &&
    !isFtFatherAdoptive
  const isOnFatherLine = useCallback(
    (sib: NodePerson) =>
      fatherLineAvailable &&
      !isOnParentsLine(sib) &&
      isPaternalHalfOfDisplayedFather(egoParentFks, sib),
    [fatherLineAvailable, isOnParentsLine, egoParentFks],
  )
  const motherLineAvailable =
    parentsLineAvailable &&
    parentsLineLineage === 'biological' &&
    usesFtAncestorTree &&
    Boolean(ftMotherId) &&
    !isFtMotherAdoptive
  const isOnMotherLine = useCallback(
    (sib: NodePerson) =>
      motherLineAvailable &&
      !isOnParentsLine(sib) &&
      !isOnFatherLine(sib) &&
      isMaternalHalfOfDisplayedMother(egoParentFks, sib),
    [motherLineAvailable, isOnParentsLine, isOnFatherLine, egoParentFks],
  )

  // ── 형제자매: 컴팩트 카드 + 인접 출생순 N명만 기본 표시, 나머지는 모달 ─────
  const SIBLINGS_DEFAULT_LIMIT = 3
  const [siblingsModalOpen, setSiblingsModalOpen] = useState(false)
  const [ancestorSiblingsOf, setAncestorSiblingsOf] = useState<{
    person: FamilyTreePerson
    siblings: FamilyTreePerson[]
  } | null>(null)
  const visibleSiblings = useMemo(() => {
    if (siblingList.length <= SIBLINGS_DEFAULT_LIMIT) return siblingList
    const egoY = birthYearOf(ego)
    // 혈연선·부모 분기선 동승 형제(친형제·친부 이복·친모 이부) 우선 → ego와 출생연도 차이 → 원래 순서로 상위 N명을 고른 뒤
    // 출생 서열·연도 순으로 다시 정렬. 연도 미상 ego면 차이는 모두 0(원래 순서 유지).
    return siblingList
      .map((sibling, idx) => ({
        sibling,
        idx,
        lane:
          isOnParentsLine(sibling) || isOnFatherLine(sibling) || isOnMotherLine(sibling) ? 0 : 1,
        yearGap:
          egoY == null
            ? 0
            : Math.abs((birthYearOf(sibling) ?? Number.POSITIVE_INFINITY) - egoY),
      }))
      .sort(
        (left, right) =>
          left.lane - right.lane || left.yearGap - right.yearGap || left.idx - right.idx,
      )
      .slice(0, SIBLINGS_DEFAULT_LIMIT)
      .sort((left, right) => compareSiblings(left.sibling, right.sibling))
      .map((entry) => entry.sibling)
  }, [siblingList, ego, isOnParentsLine, isOnFatherLine, isOnMotherLine])
  const lineSiblings = useMemo(
    () => visibleSiblings.filter(isOnParentsLine),
    [visibleSiblings, isOnParentsLine],
  )
  const fatherLineSiblings = useMemo(
    () => visibleSiblings.filter(isOnFatherLine),
    [visibleSiblings, isOnFatherLine],
  )
  const motherLineSiblings = useMemo(
    () => visibleSiblings.filter(isOnMotherLine),
    [visibleSiblings, isOnMotherLine],
  )
  const offLineSiblings = useMemo(
    () =>
      visibleSiblings.filter(
        (sib) => !isOnParentsLine(sib) && !isOnFatherLine(sib) && !isOnMotherLine(sib),
      ),
    [visibleSiblings, isOnParentsLine, isOnFatherLine, isOnMotherLine],
  )

  /**
   * 배우자가 둘이면 세로로 쌓지 않고 본인 양옆에 둔다 — 배우자 1은 왼쪽, 배우자 2는 오른쪽.
   * 소생 묶음이 배우자 순서(1 → 2)로 정렬돼 있어 왼쪽 ♥ 아래에 1 소생, 오른쪽 ♥ 아래에 2 소생이 온다.
   * 셋 이상은 양옆으로 나눌 수 없어 기존처럼 한쪽에 세로로 쌓고 ♥ 하나에서 갈라 내린다.
   * 형제가 모두 👥 연결뿐이면 👥 선이 본인 대신 배우자 1에 붙으므로 그때도 한쪽에 쌓는다.
   */
  const dualSpouses =
    spouseList.length === 2 &&
    (offLineSiblings.length === 0 || lineSiblings.length > 0 || fatherLineSiblings.length > 0)
  /** 본인 카드 중심 → 본인 옆 ♥ 중심 가로 거리(px). ego·배우자 카드 폭 NODE_W, ♥는 join 중앙. */
  const heartReach = NODE_W / 2 + SPOUSE_JOIN_SPAN / 2
  /** 소생 묶음마다 내려오는 ♥ 쪽(양옆 배우자일 때) — 묶음 순서대로 */
  const childGroupSides = useMemo<Array<'left' | 'right'> | null>(() => {
    if (!dualSpouses || !childrenFromCouple || !childCoParentIdList) return null
    const sides: Array<'left' | 'right'> = []
    childCoParentIdList.forEach((otherId, index) => {
      if (index > 0 && otherId === childCoParentIdList[index - 1]) return
      sides.push(otherId === spouseList[0]?.id ? 'left' : 'right')
    })
    return sides
  }, [dualSpouses, childrenFromCouple, childCoParentIdList, spouseList])
  /**
   * 자녀 줄기를 맞출 x(본인 카드 중심 기준 px, 오른쪽 +).
   * - 양옆 배우자 소생이 둘 다 있으면 0 — 두 묶음 가운데를 본인 아래에 두고 각 ♥에서 자기 묶음으로 꺾어 내린다.
   * - 한쪽 소생만 있으면 그 ♥ 아래, 한쪽에 쌓인 배우자면 그쪽 ♥ 아래.
   */
  const childrenDropOffset = childGroupSides
    ? childGroupSides.length === 1
      ? (childGroupSides[0] === 'left' ? -1 : 1) * heartReach
      : 0
    : childrenFromCouple && spouseSide
      ? (spouseSide === 'right' ? 1 : -1) * heartReach
      : 0
  /** ForkToChildren: 묶음별 줄기 시작 x(줄기 x 기준) — 양옆 배우자 소생이 둘 다 있을 때만 */
  const childGroupEntryOffsets =
    childGroupSides && childGroupSides.length > 1
      ? childGroupSides.map((side) => (side === 'left' ? -1 : 1) * heartReach)
      : undefined
  /** 자녀 줄기를 내리는 ♥(본인 행 아래로 세로선) */
  const dropHeartSides: Array<'left' | 'right'> = childGroupSides
    ? [...new Set(childGroupSides)]
    : childrenDropOffset !== 0 && spouseSide
      ? [spouseSide]
      : []
  const hiddenSiblingCount = siblingList.length - visibleSiblings.length

  /**
   * 근접-3 선별이 '확정 반형제'를 숨길 때만 더보기 버튼에 요약 병기 —
   * 보이는 3명이 전부 동복이면 스트립만 본 사용자가 이복 존재를 모르는 은폐 방지.
   * 판별불가는 세지 않는다(과잉 주장 금지 — 사유는 모달·툴팁 담당).
   */
  const hiddenHalfSummary = useMemo(() => {
    if (hiddenSiblingCount <= 0) return null
    const visibleIds = new Set(visibleSiblings.map((sib) => sib.id))
    let paternalCount = 0
    let maternalCount = 0
    let adoptiveCount = 0
    for (const sib of siblingList) {
      if (sib.id && visibleIds.has(sib.id)) continue
      const { kinship } = classifySiblingKinship(egoParentFks, sib)
      if (kinship === 'PATERNAL_HALF') paternalCount += 1
      else if (kinship === 'MATERNAL_HALF') maternalCount += 1
      else if (kinship === 'ADOPTIVE') adoptiveCount += 1
    }
    const parts: string[] = []
    if (paternalCount > 0) parts.push(`이복 ${paternalCount}`)
    if (maternalCount > 0) parts.push(`이부 ${maternalCount}`)
    if (adoptiveCount > 0) parts.push(`입양 ${adoptiveCount}`)
    return parts.length > 0 ? parts.join(' · ') : null
  }, [hiddenSiblingCount, visibleSiblings, siblingList, egoParentFks])

  /** BFS take 절단 여부 — 모달 레인 카운트의 '표시분 기준' 한정 고지용 (scope별) */
  const siblingsTruncated = Boolean(
    familyTreeData?.truncations?.some((t) => t.scope === 'siblings'),
  )
  // 'siblings'(=ego 형제 scope)는 제외 — 조상 형제 모달 구성원은 방계 scope에서만 오므로
  // ego 형제 절단만으로 조상 모달에 거짓 '일부만 표시' 고지가 뜨지 않게.
  const collateralsTruncated = Boolean(
    familyTreeData?.truncations?.some((t) =>
      ['aunts-uncles', 'grand-aunts-uncles', 'great-grand-aunts-uncles'].includes(t.scope),
    ),
  )

  /**
   * 다중 혼인 자녀의 생모·생부/양모·양부 귀속 칩(«○○○ 소생» / «○○○ 입양») 노출 조건:
   * 1) 자녀들의 반대편 공동 부모(친자녀는 반대편 친부모, 양자녀는 반대편 양부모)가 2명 이상으로 갈리거나,
   * 2) 본인의 배우자가 2명 이상(예: 정실·계비·후궁)이고 자녀에게 반대편 공동 부모가 기록된 경우
   *    (단일 배우자 소생이거나 외동자녀여도 다중 배우자 중 누구의 소생/입양인지 즉시 식별 가능하도록).
   * 주의: 양자녀의 생부/생모(fatherId/motherId)는 ego의 배우자가 아니므로 공동 부모 판별에서 제외한다.
   */
  const resolveChildCoParentWithEgo = useCallback(
    (child: NodePerson): { coParentId: string | null; isAdopted: boolean } => {
      if (!ego.id) return { coParentId: null, isAdopted: false }
      const isAdopted =
        typeof (child as ChildPerson).isAdopted === 'boolean'
          ? Boolean((child as ChildPerson).isAdopted)
          : Boolean(
              (child.adoptiveFatherId === ego.id || child.adoptiveMotherId === ego.id) &&
                child.fatherId !== ego.id &&
                child.motherId !== ego.id,
            )
      if (isAdopted) {
        const coParentId =
          child.adoptiveFatherId && child.adoptiveFatherId !== ego.id
            ? child.adoptiveFatherId
            : child.adoptiveMotherId && child.adoptiveMotherId !== ego.id
              ? child.adoptiveMotherId
              : null
        return { coParentId, isAdopted: true }
      }
      const coParentId =
        child.fatherId && child.fatherId !== ego.id
          ? child.fatherId
          : child.motherId && child.motherId !== ego.id
            ? child.motherId
            : null
      return { coParentId, isAdopted: false }
    },
    [ego.id],
  )
  const childOtherParentIds = useMemo(() => {
    const ids = new Set<string>()
    if (!ego.id) return ids
    for (const child of childList) {
      const { coParentId } = resolveChildCoParentWithEgo(child)
      if (coParentId) ids.add(coParentId)
    }
    return ids
  }, [childList, ego.id, resolveChildCoParentWithEgo])
  const showConsortMarks =
    childOtherParentIds.size >= 2 ||
    (spouseList.length >= 2 && childOtherParentIds.size >= 1)
  const consortMarkFor = (child: NodePerson, stacked = false) => {
    if (!showConsortMarks || !ego.id) return null
    const { coParentId, isAdopted } = resolveChildCoParentWithEgo(child)
    if (!coParentId) return null
    const node = ftNodeMap.get(coParentId)
    if (!node) return null // 그래프 밖 — 이름 없는 칩은 노이즈, 툴팁(카드 hover)이 담당
    const name = getPersonDisplayName(node, true)
    const suffix = isAdopted ? '입양' : '소생'
    // title 없음 — pointer-events:none 칩이라 네이티브 툴팁은 어차피 사문(死文)
    return (
      <ConsortMark $stacked={stacked} aria-label={`${name} ${suffix}`}>
        {name} {suffix}
      </ConsortMark>
    )
  }

  /**
   * 자녀 행의 시각 중심을 ego 수직선 아래로 정렬하기 위한 px 시프트.
   * 자녀 1명 또는 모든 자녀가 배우자 없을 땐 0(자연 대칭).
   * 양수면 자녀 mean이 ChildrenGrid 컨테이너 중심보다 오른쪽에 있어서, 컨테이너를
   * 그만큼 왼쪽으로 transform 시켜야 ego와 정렬됨.
   * ForkToChildren의 xMid도 자녀 mean을 쓰도록 짝지어 있어 시프트와 함께 작동.
   */
  /**
   * 자녀 페어별 렌더 기하(폭·자녀 중심 오프셋) — 손자녀 서브트리로 팽창한 실측값.
   * fork SVG·ChildPair::before·center-shift가 이 단일 출처를 공유해 선 어긋남을 방지.
   */
  const [collapsedDescendantChildIds, setCollapsedDescendantChildIds] = useState<Set<string>>(
    () => new Set(),
  )
  useEffect(() => {
    setCollapsedDescendantChildIds(new Set())
  }, [ego.id])

  const toggleChildDescendants = useCallback(
    (childId: string) => {
      if (depthMode === 'direct') {
        setDepthMode('all')
        setCollapsedDescendantChildIds((prev) => {
          if (!prev.has(childId)) return prev
          const next = new Set(prev)
          next.delete(childId)
          return next
        })
        return
      }
      setCollapsedDescendantChildIds((prev) => {
        const next = new Set(prev)
        if (next.has(childId)) next.delete(childId)
        else next.add(childId)
        return next
      })
    },
    [depthMode],
  )

  /** 각 자녀의 총 후손 수(손자·증손·고손 포함) 계산 — 접기/펼치기 칩 카운트용 */
  const totalDescendantCountByChildId = useMemo(() => {
    const counts = new Map<string, number>()
    for (const child of childList) {
      if (!child.id) continue
      const visited = new Set<string>([ego.id, child.id].filter(Boolean) as string[])
      const queue = [...(descendantsByParentId.get(child.id) ?? [])]
      let count = 0
      while (queue.length > 0) {
        const curr = queue.shift()!
        if (!curr.id || visited.has(curr.id)) continue
        visited.add(curr.id)
        count += 1
        for (const nxt of descendantsByParentId.get(curr.id) ?? []) {
          if (nxt.id && !visited.has(nxt.id)) queue.push(nxt)
        }
      }
      if (count > 0) counts.set(child.id, count)
    }
    return counts
  }, [childList, descendantsByParentId, ego.id])

  /** 접힌 자녀(또는 직계 집중 모드)는 후손 서브트리를 숨겨 computeChildLayouts에서도 단일 카드 폭으로 축소 */
  const visibleDescendantsByParentId = useMemo(() => {
    if (depthMode === 'direct') return new Map<string, FamilyTreePerson[]>()
    if (collapsedDescendantChildIds.size === 0) return descendantsByParentId
    const filtered = new Map(descendantsByParentId)
    for (const cid of collapsedDescendantChildIds) {
      filtered.delete(cid)
    }
    return filtered
  }, [depthMode, descendantsByParentId, collapsedDescendantChildIds])

  const childLayouts = useMemo(
    () => computeChildLayouts(childList, visibleDescendantsByParentId, ego.id, childGroupKeys),
    [childList, visibleDescendantsByParentId, ego.id, childGroupKeys],
  )
  const childrenShift = useMemo(() => childrenCenterShift(childLayouts), [childLayouts])
  // 자녀 1명을 가운데 칸 하나로 그리는 단순 경로 — 부부 드롭이거나, 배우자가 있고 손자녀가 보이면
  // (서브트리가 넓어 배우자가 밀려나지 않게) 다자녀 경로의 페어 배치를 쓴다.
  const singleChildCentered =
    childList.length === 1 &&
    !childLayouts[0]?.coupleDrop &&
    !(
      childList[0].spouse &&
      childList[0].id &&
      (visibleDescendantsByParentId.get(childList[0].id)?.length ?? 0) > 0
    )
  // shift를 transform이 아닌 래퍼 padding으로 반영 — 레이아웃에 참여해야 GenerationsInner
  // max-content 폭에 포함되고, 좌측으로 밀린 자녀·손자녀 카드가 LTR 스크롤로 도달 불가하게
  // 잘리지 않는다(G7). 래퍼 중심 = childMean이 되어 ego 드롭 정렬도 유지된다.
  // 부부 사이에서 내릴 땐 자녀 mean을 ego 드롭이 아니라 ♥ 아래(ego + childrenDropOffset)에 맞춘다.
  const effectiveChildrenShift = childrenShift - childrenDropOffset
  const childrenShiftPadding =
    effectiveChildrenShift > 0
      ? { paddingRight: 2 * effectiveChildrenShift }
      : effectiveChildrenShift < 0
        ? { paddingLeft: -2 * effectiveChildrenShift }
        : undefined
  // 자녀 1명(SingleChildRow)은 원래 시프트 없음 — 부부 드롭일 때만 ♥ 아래로 같은 방식으로 민다.
  const singleChildShiftPadding =
    childrenDropOffset > 0
      ? { paddingLeft: 2 * childrenDropOffset }
      : childrenDropOffset < 0
        ? { paddingRight: -2 * childrenDropOffset }
        : undefined

  /**
   * BFS take 한도로 절단된 그룹 — scope별로 dedupe해 헤더 아래 알림 배너로 노출.
   * "자녀 80명까지만 표시" 같이 사용자가 '왜 안 보이지?' 의문을 갖지 않도록 한다.
   */
  const truncationBanner = useMemo(() => {
    const trs = familyTreeData?.truncations
    if (!trs || trs.length === 0) return null
    const byScope = new Map<string, number>()
    for (const t of trs) {
      // 임베드가 렌더하지 않는 scope(배우자의 다른 결혼 자녀 등)는 배너에서 제외 —
      // 화면에 없는 그룹의 "일부만 표시" 유령 배너를 막는다.
      if (EMBED_UNRENDERED_SCOPES.has(t.scope)) continue
      if (!byScope.has(t.scope) || byScope.get(t.scope)! < t.took) {
        byScope.set(t.scope, t.took)
      }
    }
    if (byScope.size === 0) return null
    const labels: Array<{ scope: string; label: string; took: number }> = []
    for (const [scope, took] of byScope) {
      labels.push({ scope, label: TRUNCATION_SCOPE_LABEL[scope] ?? scope, took })
    }
    return labels
  }, [familyTreeData])

  const treeCanvasRef = useRef<HTMLDivElement | null>(null)
  const generationsInnerRef = useRef<HTMLDivElement | null>(null)
  const egoSlotRef = useRef<HTMLDivElement | null>(null)
  const [isPanning, setIsPanning] = useState(false)
  const [canvasMetrics, setCanvasMetrics] = useState<{
    innerW: number
    innerH: number
    clientW: number
    canScrollLeft: boolean
    canScrollRight: boolean
  }>({
    innerW: 0,
    innerH: 0,
    clientW: 0,
    canScrollLeft: false,
    canScrollRight: false,
  })
  const panMovedRef = useRef(false)
  const panStateRef = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  })

  const updateCanvasScrollState = useCallback(() => {
    const canvas = treeCanvasRef.current
    const inner = generationsInnerRef.current
    if (!canvas) return
    const clientW = canvas.clientWidth
    const scrollW = canvas.scrollWidth
    const scrollLeft = canvas.scrollLeft
    const innerW = inner?.offsetWidth ?? 0
    const innerH = inner?.offsetHeight ?? 0
    const canScrollLeft = scrollW > clientW + 4 && scrollLeft > 4
    const canScrollRight = scrollW > clientW + 4 && scrollLeft + clientW < scrollW - 4
    setCanvasMetrics((prev) =>
      prev.innerW === innerW &&
      prev.innerH === innerH &&
      prev.clientW === clientW &&
      prev.canScrollLeft === canScrollLeft &&
      prev.canScrollRight === canScrollRight
        ? prev
        : { innerW, innerH, clientW, canScrollLeft, canScrollRight },
    )
  }, [])

  useLayoutEffect(() => {
    updateCanvasScrollState()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateCanvasScrollState)
    if (treeCanvasRef.current) observer.observe(treeCanvasRef.current)
    if (generationsInnerRef.current) observer.observe(generationsInnerRef.current)
    return () => observer.disconnect()
  }, [updateCanvasScrollState, depthMode, zoomMode, ancestorLineageMode, Boolean(familyTreeData)])

  const effectiveScale = useMemo(() => {
    if (zoomMode === '100') return 1
    if (zoomMode === '75') return 0.75
    if (canvasMetrics.innerW > 0 && canvasMetrics.clientW > 0) {
      const ratio = (canvasMetrics.clientW - 16) / canvasMetrics.innerW
      return Math.min(1, Math.max(0.45, Number(ratio.toFixed(3))))
    }
    return 1
  }, [zoomMode, canvasMetrics.innerW, canvasMetrics.clientW])

  const scrollCanvasByDirection = useCallback((direction: 'left' | 'right') => {
    const canvas = treeCanvasRef.current
    if (!canvas) return
    const step = Math.max(240, Math.round(canvas.clientWidth * 0.7))
    const delta = direction === 'left' ? -step : step
    if (typeof canvas.scrollBy === 'function') {
      canvas.scrollBy({ left: delta, behavior: 'smooth' })
    } else {
      canvas.scrollLeft = Math.max(0, canvas.scrollLeft + delta)
    }
  }, [])

  const recenterToEgo = useCallback((smooth = false) => {
    const canvas = treeCanvasRef.current
    const egoEl = egoSlotRef.current
    if (!canvas || !egoEl) return
    if (canvas.scrollWidth <= canvas.clientWidth) return
    const canvasRect = canvas.getBoundingClientRect()
    const egoRect = egoEl.getBoundingClientRect()
    const targetLeft =
      canvas.scrollLeft +
      (egoRect.left - canvasRect.left) -
      canvasRect.width / 2 +
      egoRect.width / 2
    if (typeof canvas.scrollTo === 'function') {
      canvas.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: smooth ? 'smooth' : 'auto',
      })
    } else {
      canvas.scrollLeft = Math.max(0, targetLeft)
    }
  }, [])

  // 비대칭·대형 가계도에서 초기 스크롤이 좌측 끝(0)에 고정되어 본인(Ego) 카드가
  // 화면 밖으로 밀리는 문제를 막기 위해 마운트·인물 전환·BFS 도착·배율 변경 시 본인 카드를 가로 중앙 정렬.
  useEffect(() => {
    recenterToEgo(false)
    updateCanvasScrollState()
  }, [ego.id, Boolean(familyTreeData), depthMode, zoomMode, recenterToEgo, updateCanvasScrollState])

  const handleCanvasMouseDown = useCallback((mouseEvent: ReactMouseEvent<HTMLDivElement>) => {
    if (mouseEvent.button !== 0) return
    const target = mouseEvent.target as HTMLElement | null
    if (target?.closest('button, a, input, select, textarea, summary')) return
    const canvas = treeCanvasRef.current
    if (!canvas || canvas.scrollWidth <= canvas.clientWidth) return
    panMovedRef.current = false
    panStateRef.current = {
      active: true,
      startX: mouseEvent.clientX,
      scrollLeft: canvas.scrollLeft,
    }
  }, [])

  const handleCanvasMouseMove = useCallback((mouseEvent: ReactMouseEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active) return
    const canvas = treeCanvasRef.current
    if (!canvas) return
    const deltaX = mouseEvent.clientX - panStateRef.current.startX
    if (!panMovedRef.current) {
      if (Math.abs(deltaX) < 5) return
      panMovedRef.current = true
      setIsPanning(true)
    }
    canvas.scrollLeft = panStateRef.current.scrollLeft - deltaX
  }, [])

  const stopCanvasPan = useCallback(() => {
    if (!panStateRef.current.active) return
    panStateRef.current.active = false
    setIsPanning(false)
  }, [])

  const handleCanvasClickCapture = useCallback((mouseEvent: ReactMouseEvent<HTMLDivElement>) => {
    if (!panMovedRef.current) return
    panMovedRef.current = false
    mouseEvent.stopPropagation()
    mouseEvent.preventDefault()
  }, [])

  // ── 부모→본인 혈연선 실측: ego·동승 형제 카드의 EgoRow 기준 위치 ─────
  // offsetLeft/Top은 CSS transform(캔버스 확대 등)에 영향받지 않는 레이아웃 px.
  // 동승 형제 셀·EgoSlot의 offsetParent가 EgoRow(position: relative)여야 한다.
  // ♥는 SpouseJoin 정중앙(left/top 50% + translate)이라 transform을 무시하는 offset 대신
  // SpouseJoin 박스 중심을 잰다. offsetParent 체인을 EgoRow까지 거슬러 합산.
  const egoRowRef = useRef<HTMLDivElement | null>(null)
  /** 본인 왼쪽·오른쪽 ♥(SpouseJoin) — 한쪽에 쌓인 배우자면 그쪽 하나만 */
  const leftHeartRef = useRef<HTMLDivElement | null>(null)
  const rightHeartRef = useRef<HTMLDivElement | null>(null)
  /** 부모 → 본인 fork 트랙(ft 모드) — 이복형제 선이 매달릴 아버지 x·부부 막대 높이를 잰다 */
  const parentsForkRef = useRef<HTMLDivElement | null>(null)
  const [egoRowGeom, setEgoRowGeom] = useState<{
    ego: ParentsLineDrop
    drops: ParentsLineDrop[]
    hearts: { left: ParentsLineDrop | null; right: ParentsLineDrop | null }
    father: ParentsLineDrop | null
    fatherDrops: ParentsLineDrop[]
    mother: ParentsLineDrop | null
    motherDrops: ParentsLineDrop[]
    rowHeight: number
  } | null>(null)
  const dropHeartKey = dropHeartSides.join(',')
  const needsEgoRowGeom =
    lineSiblings.length > 0 ||
    dropHeartSides.length > 0 ||
    fatherLineSiblings.length > 0 ||
    motherLineSiblings.length > 0
  useLayoutEffect(() => {
    const row = egoRowRef.current
    const egoEl = egoSlotRef.current
    if (!needsEgoRowGeom || !row || !egoEl) {
      setEgoRowGeom(null)
      return
    }
    const offsetWithinRow = (element: HTMLElement) => {
      let left = 0
      let top = 0
      let current: HTMLElement | null = element
      while (current && current !== row) {
        left += current.offsetLeft
        top += current.offsetTop
        current = current.offsetParent as HTMLElement | null
      }
      return current === row ? { left, top } : null
    }
    const heartPoint = (heartEl: HTMLDivElement | null): ParentsLineDrop | null => {
      const offset = heartEl ? offsetWithinRow(heartEl) : null
      return heartEl && offset
        ? { x: offset.left + heartEl.offsetWidth / 2, top: offset.top + heartEl.offsetHeight / 2 }
        : null
    }
    const cellPoints = (selector: string) =>
      Array.from(row.querySelectorAll<HTMLElement>(selector)).flatMap((cell) => {
        const offset = offsetWithinRow(cell)
        return offset ? [{ x: offset.left + cell.offsetWidth / 2, top: offset.top }] : []
      })
    // 부모 fork 트랙은 EgoRow 밖(offsetParent 체인 밖)이라 화면 좌표 차를 레이아웃 px로 환산한다.
    // 아버지 중심 = 트랙 왼쪽 + 아버지 컬럼 반폭(부모 둘) 또는 트랙 가운데(아버지만),
    // 어머니 중심 = 트랙 왼쪽 + 아버지 컬럼 + 간격 + 어머니 반폭(부모 둘) 또는 트랙 가운데(어머니만),
    // 분기 높이는 부부 막대(y 18/52)보다 위인 부모 단독 줄기(y 8/52)로 두어 상대 부모 소생 막대와 분리한다.
    const fatherPoint = (): ParentsLineDrop | null => {
      const track = parentsForkRef.current
      if (!track || track.offsetWidth === 0) return null
      const rowRect = row.getBoundingClientRect()
      const trackRect = track.getBoundingClientRect()
      const scale = row.offsetWidth > 0 ? rowRect.width / row.offsetWidth : 1
      const totalW = ancFatherW + ANC_PARENTS_GAP + ancMotherW
      const fatherRatio = ftMotherId && totalW > 0 ? ancFatherW / 2 / totalW : 0.5
      return {
        x: (trackRect.left - rowRect.left) / scale + track.offsetWidth * fatherRatio,
        top: (trackRect.top - rowRect.top) / scale + (track.offsetHeight * 8) / 52,
      }
    }
    const motherPoint = (): ParentsLineDrop | null => {
      const track = parentsForkRef.current
      if (!track || track.offsetWidth === 0) return null
      const rowRect = row.getBoundingClientRect()
      const trackRect = track.getBoundingClientRect()
      const scale = row.offsetWidth > 0 ? rowRect.width / row.offsetWidth : 1
      const totalW = ancFatherW + ANC_PARENTS_GAP + ancMotherW
      const motherRatio =
        ftFatherId && totalW > 0
          ? (ancFatherW + ANC_PARENTS_GAP + ancMotherW / 2) / totalW
          : 0.5
      return {
        x: (trackRect.left - rowRect.left) / scale + track.offsetWidth * motherRatio,
        top: (trackRect.top - rowRect.top) / scale + (track.offsetHeight * 8) / 52,
      }
    }
    const measure = () => {
      const next = {
        ego: { x: egoEl.offsetLeft + egoEl.offsetWidth / 2, top: egoEl.offsetTop },
        drops: cellPoints('[data-parents-line-drop]'),
        hearts: { left: heartPoint(leftHeartRef.current), right: heartPoint(rightHeartRef.current) },
        father: fatherLineSiblings.length > 0 ? fatherPoint() : null,
        fatherDrops: cellPoints('[data-father-line-drop]'),
        mother: motherLineSiblings.length > 0 ? motherPoint() : null,
        motherDrops: cellPoints('[data-mother-line-drop]'),
        rowHeight: row.offsetHeight,
      }
      setEgoRowGeom((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    if (parentsForkRef.current) observer.observe(parentsForkRef.current)
    return () => observer.disconnect()
  }, [
    needsEgoRowGeom,
    lineSiblings,
    fatherLineSiblings,
    motherLineSiblings,
    dropHeartKey,
    spouseSide,
    dualSpouses,
    ancFatherW,
    ancMotherW,
    ftFatherId,
    ftMotherId,
  ])

  // ── 가계도 내 인물 빠른 검색 & 군주 계승 강조 & PNG 저장 ─────
  type SearchableTreeEntry = {
    id: string
    person: NodePerson | FamilyTreePerson
    placement:
      | 'visible'
      | 'hidden-sibling'
      | 'deep-ancestor'
      | 'collapsed-duplicate'
      | 'collapsed-descendant'
    duplicatePath?: string
    rootChildId?: string
  }

  const searchableEntries = useMemo<SearchableTreeEntry[]>(() => {
    const entriesById = new Map<string, SearchableTreeEntry>()
    const registerEntry = (entry: SearchableTreeEntry) => {
      if (!entry.id) return
      const existing = entriesById.get(entry.id)
      if (!existing || (existing.placement !== 'visible' && entry.placement === 'visible')) {
        entriesById.set(entry.id, entry)
      }
    }

    if (ego.id) registerEntry({ id: ego.id, person: ego, placement: 'visible' })
    for (const secParent of secondaryParents) {
      if (secParent.person.id) {
        registerEntry({ id: secParent.person.id, person: secParent.person, placement: 'visible' })
      }
    }

    if (usesFtAncestorTree) {
      const preferAdoptive = ancestorLineageMode === 'adoptive'
      const collectAncestors = (
        ancId: string | undefined,
        ancPath: string,
        branchVisited: Set<string>,
        collapsedOwnerPath?: string,
      ) => {
        if (!ancId || branchVisited.has(ancId)) return
        const ancNode = ftNodeMap.get(ancId)
        if (!ancNode) return
        const ancDepth = ancPath.length
        const placement: SearchableTreeEntry['placement'] =
          ancDepth > 1 && depthMode === 'direct'
            ? 'deep-ancestor'
            : collapsedOwnerPath
              ? 'collapsed-duplicate'
              : 'visible'
        registerEntry({
          id: ancId,
          person: ancNode,
          placement,
          duplicatePath: collapsedOwnerPath,
        })
        if (ancDepth >= FT_MAX_DEPTH) return
        const nextVisited = new Set(branchVisited)
        nextVisited.add(ancId)
        const nextCollapsedOwner =
          collapsedOwnerPath ?? (collapsedDuplicatePaths.has(ancPath) ? ancPath : undefined)
        const upper = ftResolveParentIds(ancId, ftParentsOf, ftNodeMap, { preferAdoptive })
        if (upper.fatherId && !branchVisited.has(upper.fatherId)) {
          collectAncestors(upper.fatherId, `${ancPath}F`, nextVisited, nextCollapsedOwner)
        }
        if (upper.motherId && !branchVisited.has(upper.motherId)) {
          collectAncestors(upper.motherId, `${ancPath}M`, nextVisited, nextCollapsedOwner)
        }
      }
      collectAncestors(ftFatherId, 'F', new Set())
      collectAncestors(ftMotherId, 'M', new Set())
    } else {
      for (const directParent of [fallbackFatherNode, fallbackMotherNode]) {
        if (directParent?.id) {
          registerEntry({ id: directParent.id, person: directParent, placement: 'visible' })
        }
      }
      const gpPlacement: SearchableTreeEntry['placement'] =
        depthMode === 'direct' ? 'deep-ancestor' : 'visible'
      for (const gpNode of [
        paternalGrandfather,
        paternalGrandmother,
        maternalGrandfather,
        maternalGrandmother,
      ]) {
        if (gpNode?.id) {
          registerEntry({ id: gpNode.id, person: gpNode, placement: gpPlacement })
        }
      }
    }

    for (const spouseItem of spouseList) {
      if (spouseItem.id) {
        registerEntry({ id: spouseItem.id, person: spouseItem, placement: 'visible' })
      }
    }

    const visibleSiblingIds = new Set(visibleSiblings.map((sibItem) => sibItem.id).filter(Boolean))
    for (const sibItem of siblingList) {
      if (!sibItem.id) continue
      registerEntry({
        id: sibItem.id,
        person: sibItem,
        placement: visibleSiblingIds.has(sibItem.id) ? 'visible' : 'hidden-sibling',
      })
    }

    for (const childItem of childList) {
      if (childItem.id) {
        registerEntry({ id: childItem.id, person: childItem, placement: 'visible' })
      }
      if (childItem.spouse?.id) {
        registerEntry({ id: childItem.spouse.id, person: childItem.spouse, placement: 'visible' })
      }
      if (!childItem.id) continue
      const isChildSubtreeCollapsed =
        depthMode === 'direct' || collapsedDescendantChildIds.has(childItem.id)
      const descPlacement: SearchableTreeEntry['placement'] = isChildSubtreeCollapsed
        ? 'collapsed-descendant'
        : 'visible'
      const descVisited = new Set<string>([ego.id, childItem.id].filter(Boolean) as string[])
      const collectDesc = (parentPersonId: string, descDepth: number) => {
        if (descDepth >= DESCENDANT_MAX_DEPTH) return
        for (const descNode of descendantsByParentId.get(parentPersonId) ?? []) {
          if (!descNode.id || descVisited.has(descNode.id)) continue
          descVisited.add(descNode.id)
          registerEntry({
            id: descNode.id,
            person: descNode,
            placement: descPlacement,
            rootChildId: isChildSubtreeCollapsed ? childItem.id : undefined,
          })
          collectDesc(descNode.id, descDepth + 1)
        }
      }
      collectDesc(childItem.id, 0)
    }

    return [...entriesById.values()]
  }, [
    ego,
    secondaryParents,
    usesFtAncestorTree,
    ancestorLineageMode,
    ftFatherId,
    ftMotherId,
    ftNodeMap,
    ftParentsOf,
    depthMode,
    collapsedDuplicatePaths,
    fallbackFatherNode,
    fallbackMotherNode,
    paternalGrandfather,
    paternalGrandmother,
    maternalGrandfather,
    maternalGrandmother,
    spouseList,
    visibleSiblings,
    siblingList,
    childList,
    collapsedDescendantChildIds,
    descendantsByParentId,
  ])

  const monarchCountInTree = useMemo(
    () =>
      searchableEntries.filter(
        (entry) => entry.placement !== 'hidden-sibling' && Boolean(entry.person.regnalName),
      ).length,
    [searchableEntries],
  )

  const normalizedSearchQuery = searchQuery.trim().toLowerCase()
  const matchedSearchEntries = useMemo(() => {
    if (!normalizedSearchQuery) return []
    return searchableEntries.filter((entry) => {
      const candidateFields = [
        getPersonDisplayName(entry.person, true),
        entry.person.name,
        entry.person.surname,
        entry.person.middleName,
        entry.person.originalName,
        entry.person.regnalName,
      ]
      return candidateFields.some(
        (fieldVal) =>
          typeof fieldVal === 'string' && fieldVal.toLowerCase().includes(normalizedSearchQuery),
      )
    })
  }, [normalizedSearchQuery, searchableEntries])

  const cardMatchedEntries = useMemo(
    () => matchedSearchEntries.filter((entry) => entry.placement !== 'hidden-sibling'),
    [matchedSearchEntries],
  )
  const hiddenSiblingMatchCount = matchedSearchEntries.length - cardMatchedEntries.length
  const searchMatchedIds = useMemo(
    () => new Set(cardMatchedEntries.map((entry) => entry.id)),
    [cardMatchedEntries],
  )
  const activeSearchEntry =
    cardMatchedEntries.length > 0
      ? cardMatchedEntries[searchFocusIdx % cardMatchedEntries.length]
      : null
  const activeSearchTargetId = activeSearchEntry?.id ?? null

  useEffect(() => {
    if (!activeSearchEntry) return
    if (
      activeSearchEntry.placement === 'deep-ancestor' ||
      (activeSearchEntry.placement === 'collapsed-descendant' && depthMode === 'direct')
    ) {
      setDepthMode('all')
    }
    if (
      activeSearchEntry.rootChildId &&
      collapsedDescendantChildIds.has(activeSearchEntry.rootChildId)
    ) {
      const childIdToExpand = activeSearchEntry.rootChildId
      setCollapsedDescendantChildIds((prev) => {
        if (!prev.has(childIdToExpand)) return prev
        const next = new Set(prev)
        next.delete(childIdToExpand)
        return next
      })
    }
    if (activeSearchEntry.duplicatePath) {
      const pathToExpand = activeSearchEntry.duplicatePath
      setExpandedDuplicatePaths((prev) => {
        if (prev.has(pathToExpand)) return prev
        const next = new Set(prev)
        next.add(pathToExpand)
        return next
      })
    }

    const canvas = treeCanvasRef.current
    if (!canvas) return
    const targetCard = Array.from(
      canvas.querySelectorAll<HTMLElement>('[data-person-card-id]'),
    ).find((cardEl) => cardEl.dataset.personCardId === activeSearchEntry.id)
    if (!targetCard || canvas.scrollWidth <= canvas.clientWidth) return
    const canvasRect = canvas.getBoundingClientRect()
    const cardRect = targetCard.getBoundingClientRect()
    const targetLeft =
      canvas.scrollLeft +
      (cardRect.left - canvasRect.left) -
      canvasRect.width / 2 +
      cardRect.width / 2
    if (typeof canvas.scrollTo === 'function') {
      canvas.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' })
    } else {
      canvas.scrollLeft = Math.max(0, targetLeft)
    }
  }, [activeSearchEntry, depthMode, collapsedDescendantChildIds])

  const handleExportPng = useCallback(async () => {
    const innerEl = generationsInnerRef.current
    if (!innerEl || isExportingPng) return
    setIsExportingPng(true)
    try {
      const dataUrl = await toPng(innerEl, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: theme?.colors?.background?.primary ?? '#ffffff',
      })
      const egoDisplayName = getPersonDisplayName(ego, true) || '인물'
      const safeFileName = `${egoDisplayName.replace(/[\\/:*?"<>|]/g, '_')}-가계도.png`
      const downloadLink = document.createElement('a')
      downloadLink.download = safeFileName
      downloadLink.href = dataUrl
      downloadLink.click()
    } catch {
      // 이미지 변환 실패 시 조용히 복구
    } finally {
      setIsExportingPng(false)
    }
  }, [ego, isExportingPng, theme])

  const treeVisualContextValue = useMemo(
    () => ({
      searchMatchedIds: normalizedSearchQuery ? searchMatchedIds : null,
      activeSearchTargetId,
      monarchFocusMode,
      duplicatePersonIds: duplicateAncestorAnalysis.duplicatePersonIds,
      hoveredDuplicatePersonId,
      onHoverDuplicatePerson: setHoveredDuplicatePersonId,
    }),
    [
      normalizedSearchQuery,
      searchMatchedIds,
      activeSearchTargetId,
      monarchFocusMode,
      duplicateAncestorAnalysis.duplicatePersonIds,
      hoveredDuplicatePersonId,
    ],
  )

  const pivotContextValue = useMemo(
    () => ({ egoId: ego.id ?? null, onPivotPerson: onPivotPerson ?? null }),
    [ego.id, onPivotPerson],
  )

  // 모든 훅을 지난 뒤 빈 트리 반환 (위 isEmptyTree 주석 참고 — Rules of Hooks).
  if (isEmptyTree) return null

  const spouseIdSet = new Set(
    spouseList.map((spouseItem) => spouseItem.id).filter(Boolean) as string[],
  )
  const enableConsortHoverLink = spouseList.length >= 2

  const inlineGeoVisualProps = (
    personObj: NodePerson | null | undefined,
    opts?: {
      isEgo?: boolean
      extraHighlighted?: boolean
      onExtraMouseEnter?: () => void
      onExtraMouseLeave?: () => void
    },
  ) => {
    const pid = personObj?.id ?? undefined
    const isMonarch = Boolean(personObj?.regnalName)
    const isSearchMatched = Boolean(pid && normalizedSearchQuery && searchMatchedIds.has(pid))
    const isSearchTarget = Boolean(pid && activeSearchTargetId === pid)
    const isMonarchMuted = Boolean(
      monarchFocusMode && !isMonarch && !opts?.isEgo && !isSearchMatched,
    )
    const isDup = Boolean(pid && duplicateAncestorAnalysis.duplicatePersonIds.has(pid))
    const isDupHighlighted = Boolean(pid && isDup && hoveredDuplicatePersonId === pid)
    return {
      'data-person-card-id': pid || undefined,
      $monarch: isMonarch,
      $highlighted: Boolean(opts?.extraHighlighted || isDupHighlighted),
      $searchMatched: isSearchMatched,
      $searchTarget: isSearchTarget,
      $monarchMuted: isMonarchMuted,
      onMouseEnter:
        opts?.onExtraMouseEnter || isDup
          ? () => {
              opts?.onExtraMouseEnter?.()
              if (isDup && pid) setHoveredDuplicatePersonId(pid)
            }
          : undefined,
      onMouseLeave:
        opts?.onExtraMouseLeave || isDup
          ? () => {
              opts?.onExtraMouseLeave?.()
              if (isDup) {
                setHoveredDuplicatePersonId((prev) => (prev === pid ? null : prev))
              }
            }
          : undefined,
    }
  }

  /** 본인 배우자 카드 — 한쪽 세로 스택·양옆 배치가 함께 쓴다(index = 배우자 서열 순번) */
  const renderEgoSpouseCard = (spouseItem: NodePerson, index: number) => {
    const spOpenable = isNodeOpenable(spouseItem.id)
    const spName = getPersonDisplayName(spouseItem, true)
    const isSpHighlighted = Boolean(
      enableConsortHoverLink && hoveredCoParentId && spouseItem.id === hoveredCoParentId,
    )
    return (
      <GeoNode
        key={spouseItem.id ?? `sp-${index}`}
        $role="spouse"
        {...inlineGeoVisualProps(spouseItem, {
          extraHighlighted: isSpHighlighted,
          onExtraMouseEnter:
            enableConsortHoverLink && spouseItem.id
              ? () => setHoveredCoParentId(spouseItem.id!)
              : undefined,
          onExtraMouseLeave:
            enableConsortHoverLink && spouseItem.id
              ? () => setHoveredCoParentId((prev) => (prev === spouseItem.id ? null : prev))
              : undefined,
        })}
        {...clickableProps(spouseItem.id)}
      >
        <CardTopLeftBadges dimmed={!spOpenable} />
        <CardTopRightActions
          personId={spouseItem.id}
          personName={spName}
          openable={spOpenable}
          onPromoteSpouse={
            onPromoteInferredSpouse && spouseItem.id && spouseItem.inferred
              ? () => onPromoteInferredSpouse(spouseItem.id!)
              : undefined
          }
          onUnlink={
            onUnlinkRelation && spouseItem.id && !spouseItem.inferred
              ? () =>
                  onUnlinkRelation({
                    kind: 'spouse',
                    targetId: spouseItem.id!,
                    targetName: spName,
                  })
              : undefined
          }
          unlinkLabel="배우자 연결 해제"
        />
        <GeoThumbnail person={spouseItem} role="spouse" />
        <NodeNameBlock person={spouseItem} />
        <NodeBadge $role="spouse">
          {formatSpouseBadge(spouseItem, {
            index,
            totalCount: spouseList.length,
            ownerId: ego.id,
          })}
        </NodeBadge>
        <CardHoverInfo person={spouseItem} />
      </GeoNode>
    )
  }
  /** 본인 옆 ♥ — side 쪽 배우자(들)와 본인을 잇는다. ref로 자녀 줄기 시작점을 잰다 */
  const renderEgoSpouseJoin = (side: 'left' | 'right', count: number) => (
    <SpouseJoin aria-hidden ref={side === 'left' ? leftHeartRef : rightHeartRef}>
      <SpouseStackJoin count={count} side={side} />
      <SpouseHeart><FiHeart size={13} strokeWidth={2.2} /></SpouseHeart>
    </SpouseJoin>
  )
  /** 본인 왼쪽에 올 배우자 — 양옆 배치면 배우자 1, 한쪽 쌓기면 왼쪽일 때 전부 */
  const leftSpouses = dualSpouses
    ? spouseList.slice(0, 1)
    : hasSpouses && spouseSide === 'left' && !hasSiblings
      ? spouseList
      : []
  const rightSpouses = dualSpouses
    ? spouseList.slice(1, 2)
    : hasSpouses && spouseSide === 'right'
      ? spouseList
      : []
  /** 배우자 카드 서열 순번(배지 '배우자 N')은 spouseList 위치 기준 */
  const spouseIndexOf = (sp: NodePerson) => spouseList.indexOf(sp)
  const leftSpouseGroup =
    leftSpouses.length > 0 ? (
      <>
        <SpouseStack>{leftSpouses.map((sp) => renderEgoSpouseCard(sp, spouseIndexOf(sp)))}</SpouseStack>
        {renderEgoSpouseJoin('left', leftSpouses.length)}
      </>
    ) : null

  const renderSiblingCard = (sib: NodePerson, idx: number) => {
    const kinship = classifySiblingKinship(egoParentFks, sib)
    return (
      <SiblingCompactNode
        key={sib.id ?? `sib-${idx}`}
        person={withSiblingKinshipMeta(sib, kinship, familyTreeData ? ftNodeMap : null)}
        badge={siblingKinshipBadgeLabel(kinship)}
        badgeAriaLabel={siblingKinshipAriaLabel(kinship)}
        onPersonClick={onPersonClick}
        onUnlink={
          onUnlinkRelation && sib.id
            ? () =>
                onUnlinkRelation({
                  kind: 'sibling',
                  targetId: sib.id!,
                  targetName: getPersonDisplayName(sib, true),
                })
            : undefined
        }
      />
    )
  }

  const hasLeftSiblingSlot =
    hiddenSiblingCount > 0 ||
    offLineSiblings.length > 0 ||
    fatherLineSiblings.length > 0 ||
    lineSiblings.length > 0
  const offLineDirectlyAdjacentToEgo =
    lineSiblings.length === 0 && fatherLineSiblings.length === 0 && !leftSpouseGroup
  const isScaled =
    effectiveScale < 1 && canvasMetrics.innerW > 0 && canvasMetrics.innerH > 0

  return (
    <FamilyTreeLookupContext.Provider value={ftNodeMap}>
      <KinshipLookupContext.Provider value={kinshipMap}>
        <SpouseNamesLookupContext.Provider value={spouseNamesByPersonId}>
          <PivotPersonContext.Provider value={pivotContextValue}>
            <TreeVisualStateContext.Provider value={treeVisualContextValue}>
      <Root>
        {showHeader && (
          <InfographicHeader>
            <HeaderIcon aria-hidden>
              <FiUsers size={18} strokeWidth={1.75} />
            </HeaderIcon>
            <HeaderText>
              <HeaderTitle>가계도</HeaderTitle>
              <HeaderDesc>
                위·아래가 세대입니다. 가로로 이어진 선은 부부, 아래로 꺾인 선은 자녀·후손 방향입니다.
              </HeaderDesc>
            </HeaderText>
          </InfographicHeader>
        )}

        {truncationBanner && truncationBanner.length > 0 && (
          <TruncationBanner role="status">
            <TruncationBannerIcon aria-hidden>!</TruncationBannerIcon>
            <TruncationBannerText>
              인원이 많아 일부만 표시 —{' '}
              {truncationBanner.map((truncItem, idx) => (
                <span key={truncItem.scope}>
                  {idx > 0 && ', '}
                  <TruncationBannerScope>{truncItem.label}</TruncationBannerScope> 최대 {truncItem.took}명
                </span>
              ))}
            </TruncationBannerText>
          </TruncationBanner>
        )}

        {/* 접이식 표기 범례 + 세대 깊이·배율·본인 위치 중앙 정렬 컨트롤 */}
        <TopControlRow>
          <LegendDetails>
            <LegendSummary>표기 안내</LegendSummary>
            <LegendBody>
              <LegendTerm>이복형제</LegendTerm> 아버지 같고 어머니 다름 ·{' '}
              <LegendTerm>이부형제</LegendTerm> 어머니 같고 아버지 다름 ·{' '}
              <LegendTerm>형제</LegendTerm>(무표기) 친형제 또는 부모 기록 미상 — 카드에 마우스를
              올리면 사유가 표시됩니다 · <LegendTerm>부모 선</LegendTerm> 아버지·어머니가 같은 형제는
              본인과 함께 부모에게서 내려온 한 선에 매달리고, 이복형제는 아버지 줄기에서 분기한 좌측 점선에,
              이부형제는 어머니 줄기에서 분기한 우측 점선에, 입양·부모 기록 미상 형제는 별도 묶음으로 놓입니다 ·{' '}
              <LegendTerm>배우자 둘</LegendTerm> 본인 양옆에 두고 각 ♥에서 그 배우자 소생을 내립니다(다중 배우자 카드에 마우스를 올리면 해당 소생 자녀가 함께 강조됨) ·{' '}
              <LegendTerm>*</LegendTerm> 서출(이복 여부와 별개) ·{' '}
              <LegendTerm>(추정)</LegendTerm> 자녀 관계로 추정된 배우자 ·{' '}
              <LegendTerm>○○○ 소생</LegendTerm> 다중 혼인에서 자녀·손자녀의 반대편 부모(생모·생부) ·{' '}
              <LegendTerm>⧉ 동일 조상</LegendTerm> 친가·외가 등 복수 경로에 함께 등장하는 조상(보조 가지는 기본 접힘) ·{' '}
              <LegendTerm>양부·양모 / 양자·양녀</LegendTerm> 입양(출계) 계보
            </LegendBody>
          </LegendDetails>
          <ControlActionsGroup>
            <TreeSearchBox>
              <FiSearch size={12} aria-hidden />
              <TreeSearchInput
                type="search"
                aria-label="가계도 내 인물 검색"
                placeholder="가계도 내 검색…"
                value={searchQuery}
                onChange={(changeEv) => {
                  setSearchQuery(changeEv.target.value)
                  setSearchFocusIdx(0)
                }}
                onKeyDown={(keyEv) => {
                  if (keyEv.key === 'Enter' && cardMatchedEntries.length > 1) {
                    keyEv.preventDefault()
                    setSearchFocusIdx((prev) => (prev + 1) % cardMatchedEntries.length)
                  } else if (keyEv.key === 'Escape' && searchQuery) {
                    keyEv.preventDefault()
                    setSearchQuery('')
                    setSearchFocusIdx(0)
                  }
                }}
              />
              {normalizedSearchQuery && (
                <>
                  <TreeSearchCount
                    $hasMatch={matchedSearchEntries.length > 0}
                    title={
                      cardMatchedEntries.length > 1
                        ? 'Enter 키 또는 클릭으로 다음 일치 카드로 이동'
                        : undefined
                    }
                    onClick={
                      cardMatchedEntries.length > 1
                        ? () => setSearchFocusIdx((prev) => (prev + 1) % cardMatchedEntries.length)
                        : undefined
                    }
                    $clickable={cardMatchedEntries.length > 1}
                  >
                    {cardMatchedEntries.length > 0
                      ? `${(searchFocusIdx % cardMatchedEntries.length) + 1}/${cardMatchedEntries.length}`
                      : '0건'}
                  </TreeSearchCount>
                  <TreeSearchClearBtn
                    type="button"
                    aria-label="가계도 검색어 지우기"
                    onClick={() => {
                      setSearchQuery('')
                      setSearchFocusIdx(0)
                    }}
                  >
                    <FiX size={11} />
                  </TreeSearchClearBtn>
                </>
              )}
            </TreeSearchBox>
            {normalizedSearchQuery && hiddenSiblingMatchCount > 0 && (
              <HiddenSiblingSearchPill
                type="button"
                onClick={() => setSiblingsModalOpen(true)}
              >
                숨겨진 형제 {hiddenSiblingMatchCount}명 일치 — 보기
              </HiddenSiblingSearchPill>
            )}
            {monarchCountInTree >= 2 && (
              <MonarchFocusToggleBtn
                type="button"
                $active={monarchFocusMode}
                aria-pressed={monarchFocusMode}
                onClick={() => setMonarchFocusMode((prev) => !prev)}
                title="군주(재위명 보유) 카드를 선명하게 강조하고 비군주 카드를 흐리게 표시합니다"
              >
                <span>♛ 재위 강조</span>
              </MonarchFocusToggleBtn>
            )}
            {(hasBothBioAndAdoptLineages || hasDescendantBothBioAndAdoptLineages) && (
              <RecenterCanvasBtn
                type="button"
                onClick={() =>
                  setAncestorLineageMode((prev) =>
                    prev === 'biological' ? 'adoptive' : 'biological',
                  )
                }
                title="가계도 트리를 본생(생가) 또는 입양(양가) 기준으로 전환합니다"
              >
                <span>
                  {ancestorLineageMode === 'biological'
                    ? '⇄ 양가(입양) 계보로 전환'
                    : '⇄ 생가(본생) 계보로 전환'}
                </span>
              </RecenterCanvasBtn>
            )}
            {hasMultiGenTree && (
              <ControlSegmentGroup role="group" aria-label="표시 세대 범위">
                <ControlSegmentBtn
                  type="button"
                  $active={depthMode === 'all'}
                  aria-pressed={depthMode === 'all'}
                  onClick={() => setDepthMode('all')}
                  title="고조부모부터 증손·고손자녀까지 전체 세대를 표시합니다"
                >
                  전체 세대
                </ControlSegmentBtn>
                <ControlSegmentBtn
                  type="button"
                  $active={depthMode === 'direct'}
                  aria-pressed={depthMode === 'direct'}
                  onClick={() => setDepthMode('direct')}
                  title="부모·본인·형제·배우자·자녀 직계 세대만 간결하게 표시합니다"
                >
                  직계 집중
                </ControlSegmentBtn>
              </ControlSegmentGroup>
            )}
            <ControlSegmentGroup role="group" aria-label="가계도 배율">
              <ControlSegmentBtn
                type="button"
                $active={zoomMode === '100'}
                aria-pressed={zoomMode === '100'}
                onClick={() => setZoomMode('100')}
              >
                100%
              </ControlSegmentBtn>
              <ControlSegmentBtn
                type="button"
                $active={zoomMode === '75'}
                aria-pressed={zoomMode === '75'}
                onClick={() => setZoomMode('75')}
              >
                75%
              </ControlSegmentBtn>
              <ControlSegmentBtn
                type="button"
                $active={zoomMode === 'fit'}
                aria-pressed={zoomMode === 'fit'}
                onClick={() => setZoomMode('fit')}
                title="패널 가로 폭에 맞춰 한눈에 보이도록 축소합니다"
              >
                맞춤
              </ControlSegmentBtn>
            </ControlSegmentGroup>
            <RecenterCanvasBtn
              type="button"
              onClick={() => recenterToEgo(true)}
              title="본인 카드로 화면 중앙 이동"
            >
              <FiCrosshair size={12} />
              <span>본인 위치로</span>
            </RecenterCanvasBtn>
            <RecenterCanvasBtn
              type="button"
              disabled={isExportingPng}
              onClick={handleExportPng}
              title="현재 가계도를 고해상도 PNG 이미지로 저장합니다"
            >
              <FiDownload size={12} />
              <span>{isExportingPng ? '저장 중…' : 'PNG 저장'}</span>
            </RecenterCanvasBtn>
          </ControlActionsGroup>
        </TopControlRow>

        {/* 생가/양가 병존 시 보조 부모 바 — 부모→본인 혈연선 줄기를 가로막지 않도록 트리 상단에 분리 */}
        {secondaryParents.length > 0 && (
          <SecondaryLineageBar aria-label="병존 계보 부모">
            <SecondaryLineageLabel>
              {ancestorLineageMode === 'biological'
                ? '입양(양가) 부모'
                : '본생(생가) 부모'}
            </SecondaryLineageLabel>
            <SecondaryLineageChips>
              {secondaryParents.map(({ person: spParent, badge, unlinkKind }) => {
                const spOpenable = isNodeOpenable(spParent.id)
                const spName = getPersonDisplayName(spParent, true)
                const canClick = Boolean(spOpenable && spParent.id && onPersonClick)
                return (
                  <SecondaryParentChip key={`${unlinkKind}-${spParent.id}`} $dimmed={!spOpenable}>
                    <SecondaryParentAvatar aria-hidden>
                      {displayInitial(spParent)}
                    </SecondaryParentAvatar>
                    <SecondaryParentMain
                      type="button"
                      disabled={!canClick}
                      onClick={() => spParent.id && onPersonClick?.(spParent.id)}
                      title={
                        spOpenable
                          ? `${spName} (${badge}) 상세 보기`
                          : '다른 계정이 등록한 인물이라 상세를 열 수 없습니다'
                      }
                    >
                      <SecondaryParentName>{spName}</SecondaryParentName>
                      <SecondaryParentBadge>{badge}</SecondaryParentBadge>
                    </SecondaryParentMain>
                    {spOpenable && spParent.id && onPivotPerson && (
                      <SecondaryParentIconBtn
                        type="button"
                        title={`${spName} 중심으로 가계도 이동`}
                        aria-label={`${spName} 중심으로 가계도 이동`}
                        onClick={() => onPivotPerson(spParent.id!)}
                      >
                        <FiCrosshair size={11} />
                      </SecondaryParentIconBtn>
                    )}
                    {onUnlinkRelation && spParent.id && (
                      <SecondaryParentIconBtn
                        type="button"
                        $danger
                        title={`${badge} 연결 해제`}
                        aria-label={`${badge} 연결 해제`}
                        onClick={() =>
                          onUnlinkRelation({
                            kind: unlinkKind,
                            targetId: spParent.id!,
                            targetName: spName,
                          })
                        }
                      >
                        <FiX size={12} />
                      </SecondaryParentIconBtn>
                    )}
                  </SecondaryParentChip>
                )
              })}
            </SecondaryLineageChips>
            <SecondaryLineageSwitchBtn
              type="button"
              onClick={() =>
                setAncestorLineageMode((prev) =>
                  prev === 'biological' ? 'adoptive' : 'biological',
                )
              }
            >
              ⇄ 이 계보로 가계도 전환
            </SecondaryLineageSwitchBtn>
          </SecondaryLineageBar>
        )}

        <TreeCanvasViewport>
          {canvasMetrics.canScrollLeft && (
            <CanvasScrollNavBtn
              type="button"
              $side="left"
              onClick={() => scrollCanvasByDirection('left')}
              aria-label="가계도 왼쪽으로 스크롤"
              title="왼쪽으로 이동"
            >
              <FiChevronLeft size={16} />
            </CanvasScrollNavBtn>
          )}
          {canvasMetrics.canScrollRight && (
            <CanvasScrollNavBtn
              type="button"
              $side="right"
              onClick={() => scrollCanvasByDirection('right')}
              aria-label="가계도 오른쪽으로 스크롤"
              title="오른쪽으로 이동"
            >
              <FiChevronRight size={16} />
            </CanvasScrollNavBtn>
          )}
        <TreeCanvas
          ref={treeCanvasRef}
          $panning={isPanning}
          onScroll={updateCanvasScrollState}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={stopCanvasPan}
          onMouseLeave={stopCanvasPan}
          onClickCapture={handleCanvasClickCapture}
          role="region"
          aria-label={`${getPersonDisplayName(ego, true)} 가계도`}
        >
          <GenerationsScaleFrame
            style={
              isScaled
                ? {
                    width: Math.ceil(canvasMetrics.innerW * effectiveScale),
                    height: Math.ceil(canvasMetrics.innerH * effectiveScale),
                  }
                : undefined
            }
          >
          <GenerationsInner
            ref={generationsInnerRef}
            $scaled={isScaled}
            style={
              isScaled
                ? {
                    transform: `scale(${effectiveScale})`,
                    transformOrigin: 'top left',
                  }
                : undefined
            }
          >
            {/* ── 조상 세대 (동적 n세대) ── */}
            {familyTreeData && (ftFatherId || ftMotherId) ? (
              // FamilyTreeData가 있으면 AncestorColumn으로 재귀 렌더링 (고조부모까지)
              <GenerationBlock>
                <ParentsRow $twoSides={!!(ftFatherId && ftMotherId)}>
                  {ftFatherId && (
                    <AncestorColumn
                      personId={ftFatherId}
                      path="F"
                      nodeMap={ftNodeMap}
                      parentsOf={ftParentsOf}
                      maxDepth={effectiveAncMaxDepth}
                      visited={new Set<string>()}
                      siblingsByPersonId={siblingsByPersonId}
                      onPersonClick={onPersonClick}
                      onOpenSiblings={(person, sibs) => setAncestorSiblingsOf({ person, siblings: sibs })}
                      preferAdoptive={ancestorLineageMode === 'adoptive'}
                      isAdoptiveLineage={isFtFatherAdoptive}
                      collapsedDuplicatePaths={collapsedDuplicatePaths}
                      secondaryDuplicatePaths={duplicateAncestorAnalysis.secondaryDuplicatePaths}
                      onToggleDuplicatePath={toggleDuplicatePath}
                      directParentBadgeOverride={
                        isFtFatherAdoptive
                          ? '양부(입양)'
                          : hasBothBioAndAdoptLineages
                            ? '생부(본생)'
                            : undefined
                      }
                      missingCoParentAction={
                        !ftMotherId && onQuickAddParent
                          ? {
                              side: 'right',
                              label: isFtFatherAdoptive ? '양모 추가' : '어머니 추가',
                              onClick: () =>
                                onQuickAddParent(
                                  isFtFatherAdoptive ? 'adoptiveMother' : 'mother',
                                ),
                            }
                          : null
                      }
                      onUnlinkDirectParent={
                        onUnlinkRelation
                          ? () => {
                              const node = ftNodeMap.get(ftFatherId)
                              onUnlinkRelation({
                                kind: isFtFatherAdoptive ? 'adoptiveFather' : 'father',
                                targetId: ftFatherId,
                                targetName: node ? getPersonDisplayName(node, true) : '아버지',
                              })
                            }
                          : undefined
                      }
                    />
                  )}
                  {ftMotherId && (
                    <AncestorColumn
                      personId={ftMotherId}
                      path="M"
                      nodeMap={ftNodeMap}
                      parentsOf={ftParentsOf}
                      maxDepth={effectiveAncMaxDepth}
                      visited={new Set<string>()}
                      siblingsByPersonId={siblingsByPersonId}
                      onPersonClick={onPersonClick}
                      onOpenSiblings={(person, sibs) => setAncestorSiblingsOf({ person, siblings: sibs })}
                      preferAdoptive={ancestorLineageMode === 'adoptive'}
                      isAdoptiveLineage={isFtMotherAdoptive}
                      collapsedDuplicatePaths={collapsedDuplicatePaths}
                      secondaryDuplicatePaths={duplicateAncestorAnalysis.secondaryDuplicatePaths}
                      onToggleDuplicatePath={toggleDuplicatePath}
                      directParentBadgeOverride={
                        isFtMotherAdoptive
                          ? '양모(입양)'
                          : hasBothBioAndAdoptLineages
                            ? '생모(본생)'
                            : undefined
                      }
                      missingCoParentAction={
                        !ftFatherId && onQuickAddParent
                          ? {
                              side: 'left',
                              label: isFtMotherAdoptive ? '양부 추가' : '아버지 추가',
                              onClick: () =>
                                onQuickAddParent(
                                  isFtMotherAdoptive ? 'adoptiveFather' : 'father',
                                ),
                            }
                          : null
                      }
                      onUnlinkDirectParent={
                        onUnlinkRelation
                          ? () => {
                              const node = ftNodeMap.get(ftMotherId)
                              onUnlinkRelation({
                                kind: isFtMotherAdoptive ? 'adoptiveMother' : 'mother',
                                targetId: ftMotherId,
                                targetName: node ? getPersonDisplayName(node, true) : '어머니',
                              })
                            }
                          : undefined
                      }
                    />
                  )}
                </ParentsRow>
                <ForkTrack
                  ref={parentsForkRef}
                  style={
                    ftFatherId && ftMotherId
                      ? { width: ancFatherW + ANC_PARENTS_GAP + ancMotherW }
                      : undefined
                  }
                >
                  {ftFatherId && ftMotherId ? (
                    <ForkFromTwoParentsMeasured
                      leftW={ancFatherW}
                      gap={ANC_PARENTS_GAP}
                      rightW={ancMotherW}
                    />
                  ) : (
                    <ForkFromOneParent />
                  )}
                </ForkTrack>
              </GenerationBlock>
            ) : (hasFatherSide || hasMotherSide) ? (
              // fallback: 조부모까지만 표시하는 기존 렌더링 (생가/양가 모드 및 단독 양부모 폴백 지원)
              <GenerationBlock>
                <ParentsRow $twoSides={twoSides}>
                  {hasFatherSide && (
                    <FamilyColumn $hasParent={Boolean(fallbackFatherNode)}>
                      {hasPaternalGp && (
                        <>
                          <GrandparentPair>
                            {paternalGrandfather && (
                              <GeoNode
                                $role="grandparent"
                                {...inlineGeoVisualProps(paternalGrandfather)}
                                {...clickableProps(paternalGrandfather.id)}
                              >
                                <CardTopLeftBadges dimmed={!isNodeOpenable(paternalGrandfather.id)} />
                                <CardTopRightActions
                                  personId={paternalGrandfather.id}
                                  personName={getPersonDisplayName(paternalGrandfather, true)}
                                  openable={isNodeOpenable(paternalGrandfather.id)}
                                />
                                <GeoThumbnail person={paternalGrandfather} role="grandparent" />
                                <NodeNameBlock person={paternalGrandfather} />
                                <NodeBadge $role="grandparent">친조부</NodeBadge>
                                <CardHoverInfo person={paternalGrandfather} />
                              </GeoNode>
                            )}
                            {paternalGrandmother && (
                              <GeoNode
                                $role="grandparentAlt"
                                {...inlineGeoVisualProps(paternalGrandmother)}
                                {...clickableProps(paternalGrandmother.id)}
                              >
                                <CardTopLeftBadges dimmed={!isNodeOpenable(paternalGrandmother.id)} />
                                <CardTopRightActions
                                  personId={paternalGrandmother.id}
                                  personName={getPersonDisplayName(paternalGrandmother, true)}
                                  openable={isNodeOpenable(paternalGrandmother.id)}
                                />
                                <GeoThumbnail person={paternalGrandmother} role="grandparentAlt" />
                                <NodeNameBlock person={paternalGrandmother} />
                                <NodeBadge $role="grandparentAlt">친조모</NodeBadge>
                                <CardHoverInfo person={paternalGrandmother} />
                              </GeoNode>
                            )}
                          </GrandparentPair>
                          {fallbackFatherNode && (
                            <GrandparentForkTrack $twoGp={Boolean(paternalGrandfather && paternalGrandmother)}>
                              {paternalGrandfather && paternalGrandmother
                                ? <ForkFromTwoGrandparents />
                                : <ForkFromOneParent />
                              }
                            </GrandparentForkTrack>
                          )}
                        </>
                      )}
                      {fallbackFatherNode && (
                        <GeoNode
                          $role="parent"
                          {...inlineGeoVisualProps(fallbackFatherNode)}
                          {...clickableProps(fallbackFatherNode.id)}
                        >
                          <CardTopLeftBadges dimmed={!isNodeOpenable(fallbackFatherNode.id)} />
                          <CardTopRightActions
                            personId={fallbackFatherNode.id}
                            personName={getPersonDisplayName(fallbackFatherNode, true)}
                            openable={isNodeOpenable(fallbackFatherNode.id)}
                            onUnlink={
                              onUnlinkRelation && fallbackFatherNode.id
                                ? () =>
                                    onUnlinkRelation({
                                      kind: isFallbackFatherAdoptive ? 'adoptiveFather' : 'father',
                                      targetId: fallbackFatherNode.id!,
                                      targetName: getPersonDisplayName(fallbackFatherNode, true),
                                    })
                                : undefined
                            }
                            unlinkLabel={`${isFallbackFatherAdoptive ? '양부' : '아버지'} 연결 해제`}
                          />
                          <GeoThumbnail person={fallbackFatherNode} role="parent" />
                          <NodeNameBlock person={fallbackFatherNode} />
                          <NodeBadge $role="parent">
                            {isFallbackFatherAdoptive
                              ? '양부(입양)'
                              : hasBothBioAndAdoptLineages
                                ? '생부(본생)'
                                : '아버지'}
                          </NodeBadge>
                          <CardHoverInfo person={fallbackFatherNode} />
                        </GeoNode>
                      )}
                    </FamilyColumn>
                  )}
                  {hasMotherSide && (
                    <FamilyColumn $hasParent={Boolean(fallbackMotherNode)}>
                      {hasMaternalGp && (
                        <>
                          <GrandparentPair>
                            {maternalGrandfather && (
                              <GeoNode
                                $role="grandparent"
                                {...inlineGeoVisualProps(maternalGrandfather)}
                                {...clickableProps(maternalGrandfather.id)}
                              >
                                <CardTopLeftBadges dimmed={!isNodeOpenable(maternalGrandfather.id)} />
                                <CardTopRightActions
                                  personId={maternalGrandfather.id}
                                  personName={getPersonDisplayName(maternalGrandfather, true)}
                                  openable={isNodeOpenable(maternalGrandfather.id)}
                                />
                                <GeoThumbnail person={maternalGrandfather} role="grandparent" />
                                <NodeNameBlock person={maternalGrandfather} />
                                <NodeBadge $role="grandparent">외조부</NodeBadge>
                                <CardHoverInfo person={maternalGrandfather} />
                              </GeoNode>
                            )}
                            {maternalGrandmother && (
                              <GeoNode
                                $role="grandparentAlt"
                                {...inlineGeoVisualProps(maternalGrandmother)}
                                {...clickableProps(maternalGrandmother.id)}
                              >
                                <CardTopLeftBadges dimmed={!isNodeOpenable(maternalGrandmother.id)} />
                                <CardTopRightActions
                                  personId={maternalGrandmother.id}
                                  personName={getPersonDisplayName(maternalGrandmother, true)}
                                  openable={isNodeOpenable(maternalGrandmother.id)}
                                />
                                <GeoThumbnail person={maternalGrandmother} role="grandparentAlt" />
                                <NodeNameBlock person={maternalGrandmother} />
                                <NodeBadge $role="grandparentAlt">외조모</NodeBadge>
                                <CardHoverInfo person={maternalGrandmother} />
                              </GeoNode>
                            )}
                          </GrandparentPair>
                          {fallbackMotherNode && (
                            <GrandparentForkTrack $twoGp={Boolean(maternalGrandfather && maternalGrandmother)}>
                              {maternalGrandfather && maternalGrandmother
                                ? <ForkFromTwoGrandparents />
                                : <ForkFromOneParent />
                              }
                            </GrandparentForkTrack>
                          )}
                        </>
                      )}
                      {fallbackMotherNode && (
                        <GeoNode
                          $role="parentAlt"
                          {...inlineGeoVisualProps(fallbackMotherNode)}
                          {...clickableProps(fallbackMotherNode.id)}
                        >
                          <CardTopLeftBadges dimmed={!isNodeOpenable(fallbackMotherNode.id)} />
                          <CardTopRightActions
                            personId={fallbackMotherNode.id}
                            personName={getPersonDisplayName(fallbackMotherNode, true)}
                            openable={isNodeOpenable(fallbackMotherNode.id)}
                            onUnlink={
                              onUnlinkRelation && fallbackMotherNode.id
                                ? () =>
                                    onUnlinkRelation({
                                      kind: isFallbackMotherAdoptive ? 'adoptiveMother' : 'mother',
                                      targetId: fallbackMotherNode.id!,
                                      targetName: getPersonDisplayName(fallbackMotherNode, true),
                                    })
                                : undefined
                            }
                            unlinkLabel={`${isFallbackMotherAdoptive ? '양모' : '어머니'} 연결 해제`}
                          />
                          <GeoThumbnail person={fallbackMotherNode} role="parentAlt" />
                          <NodeNameBlock person={fallbackMotherNode} />
                          <NodeBadge $role="parentAlt">
                            {isFallbackMotherAdoptive
                              ? '양모(입양)'
                              : hasBothBioAndAdoptLineages
                                ? '생모(본생)'
                                : '어머니'}
                          </NodeBadge>
                          <CardHoverInfo person={fallbackMotherNode} />
                        </GeoNode>
                      )}
                    </FamilyColumn>
                  )}
                </ParentsRow>
                {hasParents && (
                  <ForkTrack>
                    {twoParents ? <ForkFromTwoParents /> : <ForkFromOneParent />}
                  </ForkTrack>
                )}
              </GenerationBlock>
            ) : null}

            {/* ── 본인 세대 ── */}
            <GenerationBlock>
              <EgoRow ref={egoRowRef}>
                {/* 혈연선 오버레이 — 같은 부모 형제 막대, 아버지 → 이복형제, 어머니 → 이부형제, 부부 ♥ → 자녀 줄기 */}
                {egoRowGeom && (
                  <ParentsLineLayer aria-hidden>
                    {lineSiblings.length > 0 && (
                      <ParentsLineOverlay ego={egoRowGeom.ego} drops={egoRowGeom.drops} />
                    )}
                    {fatherLineSiblings.length > 0 && egoRowGeom.father && (
                      <FatherLineOverlay father={egoRowGeom.father} drops={egoRowGeom.fatherDrops} />
                    )}
                    {motherLineSiblings.length > 0 && egoRowGeom.mother && (
                      <MotherLineOverlay mother={egoRowGeom.mother} drops={egoRowGeom.motherDrops} />
                    )}
                    {dropHeartSides.map((side) => {
                      const heart = egoRowGeom.hearts[side]
                      return heart ? (
                        <CoupleDropLine key={side} heart={heart} rowHeight={egoRowGeom.rowHeight} />
                      ) : null
                    })}
                  </ParentsLineLayer>
                )}
                {/* 좌측: 형제자매 (있으면 우선) — [더보기] [입양·미상 —👥—] [이복(아버지 선)]
                    [같은 부모 형제(혈연선)] 다음, 양옆 배우자면 배우자 1과 ♥, 그리고 본인. */}
                {hasLeftSiblingSlot ? (
                  <SiblingSlot>
                    {hiddenSiblingCount > 0 && (
                      <SiblingMoreToggle
                        type="button"
                        onClick={() => setSiblingsModalOpen(true)}
                        aria-label={`형제자매 ${hiddenSiblingCount}명 더 보기 (전체 ${siblingList.length}명${hiddenHalfSummary ? `, 숨겨진 형제 중 ${hiddenHalfSummary}` : ''})`}
                      >
                        외 {hiddenSiblingCount}명 더 보기
                        {hiddenHalfSummary && ` · ${hiddenHalfSummary}`}
                      </SiblingMoreToggle>
                    )}
                    {offLineSiblings.length > 0 && (
                      <>
                        <SiblingsStack $detached={!offLineDirectlyAdjacentToEgo}>
                          {offLineSiblings.map(renderSiblingCard)}
                        </SiblingsStack>
                        {offLineDirectlyAdjacentToEgo && (
                          <SiblingJoin aria-hidden>
                            <svg width="36" height="20" viewBox="0 0 36 20" xmlns="http://www.w3.org/2000/svg">
                              <path d="M 0 10 L 36 10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                            </svg>
                            <SiblingIcon><FiUsers size={12} strokeWidth={2.2} /></SiblingIcon>
                          </SiblingJoin>
                        )}
                      </>
                    )}
                    {fatherLineSiblings.length > 0 && (
                      <SiblingsStack $onParentsLine>
                        {fatherLineSiblings.map((sib, idx) => (
                          <ParentsLineDropCell key={sib.id ?? `father-sib-${idx}`} data-father-line-drop="">
                            {renderSiblingCard(sib, idx)}
                          </ParentsLineDropCell>
                        ))}
                      </SiblingsStack>
                    )}
                    {lineSiblings.length > 0 && (
                      <SiblingsStack $onParentsLine>
                        {lineSiblings.map((sib, idx) => (
                          <ParentsLineDropCell key={sib.id ?? `line-sib-${idx}`} data-parents-line-drop="">
                            {renderSiblingCard(sib, idx)}
                          </ParentsLineDropCell>
                        ))}
                      </SiblingsStack>
                    )}
                    {leftSpouseGroup}
                  </SiblingSlot>
                ) : leftSpouseGroup ? (
                  <SpouseSlot $side="left">{leftSpouseGroup}</SpouseSlot>
                ) : null}
                <EgoSlot ref={egoSlotRef}>
                  <GeoNode
                    $role="ego"
                    $emphasis
                    {...inlineGeoVisualProps(ego, { isEgo: true })}
                  >
                    <GeoThumbnail person={ego} role="ego" />
                    <NodeNameBlock person={ego} />
                    <NodeBadge $role="ego">본인</NodeBadge>
                    <CardHoverInfo person={ego} />
                  </GeoNode>
                </EgoSlot>
                {/* 우측: 배우자 + 친어머니 분기선 동승 이부형제 */}
                {(rightSpouses.length > 0 || motherLineSiblings.length > 0) && (
                  <SpouseSlot $side="right">
                    {rightSpouses.length > 0 && (
                      <>
                        {renderEgoSpouseJoin('right', rightSpouses.length)}
                        <SpouseStack>
                          {rightSpouses.map((spouseNodeItem) =>
                            renderEgoSpouseCard(spouseNodeItem, spouseIndexOf(spouseNodeItem)),
                          )}
                        </SpouseStack>
                      </>
                    )}
                    {motherLineSiblings.length > 0 && (
                      <MotherSiblingsStack>
                        {motherLineSiblings.map((sibItem, sibIdx) => (
                          <ParentsLineDropCell
                            key={sibItem.id ?? `mother-sib-${sibIdx}`}
                            data-mother-line-drop=""
                          >
                            {renderSiblingCard(sibItem, sibIdx)}
                          </ParentsLineDropCell>
                        ))}
                      </MotherSiblingsStack>
                    )}
                  </SpouseSlot>
                )}
              </EgoRow>
            </GenerationBlock>

            {/* ── 자녀 세대 ── */}
            {hasChildren && (
              <GenerationBlock>
                {singleChildCentered ? (
                  // 자녀 1명: ego-row 패턴과 동일하게 자녀 카드를 정중앙(auto 컬럼)에 고정
                  // → fork 수직선(50%)이 자녀 카드 중심과 정확히 일치. shift 없음.
                  <ChildrenShiftWrap style={{ width: '100%', ...singleChildShiftPadding }}>
                    <ForkTrack $compact>
                      <ForkFromOneParent />
                    </ForkTrack>
                  <SingleChildRow>
                    {/* col 1 (1fr) — 왼쪽 배우자 or 빈 균형 공간 */}
                    {(() => {
                      const child = childList[0]
                      if (!child.spouse) return <div />
                      if (isChildOnLeftInPair(child)) return <div />
                      const spouseNode = (
                        <NodePersonCompactCard
                          person={child.spouse}
                          role="spouse"
                          badge={formatSpouseBadge(child.spouse, {
                            extraSpouseCount: child.extraSpouseCount,
                            ownerId: child.id,
                            ownerGender: child.gender,
                          })}
                          extraSpouseCount={child.extraSpouseCount}
                          onOpenExtraSpouses={
                            (child.extraSpouseCount ?? 0) > 0 && (child.allSpouses?.length ?? 0) > 1
                              ? () => setExtraSpousesModalChild(child)
                              : undefined
                          }
                          onPersonClick={onPersonClick}
                        />
                      )
                      const join = (
                        <SpouseJoin aria-hidden>
                          <svg width="28" height="20" viewBox="0 0 28 20" xmlns="http://www.w3.org/2000/svg">
                            <path d="M 0 10 L 28 10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                          </svg>
                          <SpouseHeart><FiHeart size={12} strokeWidth={2.2} /></SpouseHeart>
                        </SpouseJoin>
                      )
                      return <ChildSpouseSlot $reverse>{spouseNode}{join}</ChildSpouseSlot>
                    })()}
                    {/* col 2 (auto) — 자녀 카드 + 손자녀 서브트리 */}
                    <ChildNodeColumn>
                      {(() => {
                        const firstChild = childList[0]
                        const firstChildOpenable = isNodeOpenable(firstChild.id)
                        const firstChildName = getPersonDisplayName(firstChild, true)
                        const firstChildCoParentId = resolveChildCoParentWithEgo(firstChild).coParentId
                        const firstChildHighlighted = Boolean(
                          enableConsortHoverLink &&
                            hoveredCoParentId &&
                            firstChildCoParentId === hoveredCoParentId,
                        )
                        const firstChildCollapsed =
                          depthMode === 'direct' ||
                          Boolean(firstChild.id && collapsedDescendantChildIds.has(firstChild.id))
                        const firstChildConsortChip = consortMarkFor(firstChild, true)
                        const firstChildInMarriages = firstChild.id
                          ? inMarriageByPersonId.get(firstChild.id)
                          : undefined
                        return (
                          <GeoNode
                            $role="child"
                            {...inlineGeoVisualProps(firstChild, {
                              extraHighlighted: firstChildHighlighted,
                              onExtraMouseEnter:
                                enableConsortHoverLink &&
                                firstChildCoParentId &&
                                spouseIdSet.has(firstChildCoParentId)
                                  ? () => setHoveredCoParentId(firstChildCoParentId)
                                  : undefined,
                              onExtraMouseLeave:
                                enableConsortHoverLink && firstChildCoParentId
                                  ? () =>
                                      setHoveredCoParentId((prev) =>
                                        prev === firstChildCoParentId ? null : prev,
                                      )
                                  : undefined,
                            })}
                            {...clickableProps(firstChild.id)}
                          >
                            <CardTopLeftBadges dimmed={!firstChildOpenable}>
                              {firstChild.id &&
                                (totalDescendantCountByChildId.get(firstChild.id) ?? 0) > 0 && (
                                  <DescendantCollapseChip
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation()
                                      toggleChildDescendants(firstChild.id!)
                                    }}
                                    onKeyDown={(ev) => {
                                      if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation()
                                    }}
                                    title={firstChildCollapsed ? '후손 펼치기' : '후손 접기'}
                                  >
                                    후손 {totalDescendantCountByChildId.get(firstChild.id)}명{' '}
                                    {firstChildCollapsed ? '▸' : '▾'}
                                  </DescendantCollapseChip>
                                )}
                            </CardTopLeftBadges>
                            <CardTopRightActions
                              personId={firstChild.id}
                              personName={firstChildName}
                              openable={firstChildOpenable}
                              onUnlink={
                                onUnlinkRelation && firstChild.id
                                  ? () =>
                                      onUnlinkRelation({
                                        kind: 'child',
                                        targetId: firstChild.id!,
                                        targetName: firstChildName,
                                      })
                                  : undefined
                              }
                              unlinkLabel="자녀 연결 해제"
                            />
                            <GeoThumbnail person={firstChild} role="child" />
                            <NodeNameBlock person={firstChild} />
                            <NodeBadge $role="child">{formatChildRoleBadge(firstChild)}</NodeBadge>
                            <CardHoverInfo person={firstChild} />
                            {(firstChildConsortChip ||
                              (firstChildInMarriages && firstChildInMarriages.length > 0)) && (
                              <CardBottomMarksSlot>
                                {firstChildConsortChip}
                                <InMarriageBadge
                                  stacked
                                  selfId={firstChild.id}
                                  inMarriagesWith={firstChildInMarriages}
                                />
                              </CardBottomMarksSlot>
                            )}
                          </GeoNode>
                        )
                      })()}
                      {childList[0].id &&
                        visibleDescendantsByParentId.has(childList[0].id) && (
                          <DescendantSubtree
                            parentId={childList[0].id}
                            descendants={visibleDescendantsByParentId.get(childList[0].id) ?? []}
                            childrenOf={visibleDescendantsByParentId}
                            depth={0}
                            maxDepth={DESCENDANT_MAX_DEPTH}
                            visited={new Set([ego.id, childList[0].id].filter(Boolean) as string[])}
                            inMarriageByPersonId={inMarriageByPersonId}
                            onPersonClick={onPersonClick}
                          />
                        )}
                    </ChildNodeColumn>
                    {/* col 3 (1fr) — 오른쪽 배우자 or 빈 균형 공간 */}
                    {(() => {
                      const child = childList[0]
                      if (!child.spouse) return <div />
                      if (!isChildOnLeftInPair(child)) return <div />
                      const spouseNode = (
                        <NodePersonCompactCard
                          person={child.spouse}
                          role="spouse"
                          badge={formatSpouseBadge(child.spouse, {
                            extraSpouseCount: child.extraSpouseCount,
                            ownerId: child.id,
                            ownerGender: child.gender,
                          })}
                          extraSpouseCount={child.extraSpouseCount}
                          onOpenExtraSpouses={
                            (child.extraSpouseCount ?? 0) > 0 && (child.allSpouses?.length ?? 0) > 1
                              ? () => setExtraSpousesModalChild(child)
                              : undefined
                          }
                          onPersonClick={onPersonClick}
                        />
                      )
                      const join = (
                        <SpouseJoin aria-hidden>
                          <svg width="28" height="20" viewBox="0 0 28 20" xmlns="http://www.w3.org/2000/svg">
                            <path d="M 0 10 L 28 10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                          </svg>
                          <SpouseHeart><FiHeart size={12} strokeWidth={2.2} /></SpouseHeart>
                        </SpouseJoin>
                      )
                      return <ChildSpouseSlot>{join}{spouseNode}</ChildSpouseSlot>
                    })()}
                  </SingleChildRow>
                  </ChildrenShiftWrap>
                ) : (
                  // 다자녀: shift를 transform 대신 래퍼 padding으로 반영(G7).
                  // ForkTrack(가로 바)·ChildrenGrid(카드)가 같은 래퍼 안에서 함께 밀려
                  // 정렬을 유지하고, 밀린 폭이 레이아웃에 포함돼 스크롤로 전부 도달 가능.
                  <ChildrenShiftWrap style={childrenShiftPadding}>
                    <ForkTrack $compact $multiChild>
                      <ForkToChildren layouts={childLayouts} groupEntryOffsets={childGroupEntryOffsets} />
                    </ForkTrack>
                    <ChildrenGrid>
                    {childList.map((child, idx) => {
                      const pairKey = child.id ?? `child-${idx}`
                      const grands = child.id
                        ? visibleDescendantsByParentId.get(child.id)
                        : undefined
                      const totalDescCount = child.id
                        ? totalDescendantCountByChildId.get(child.id) ?? 0
                        : 0
                      const isCollapsed =
                        depthMode === 'direct' ||
                        Boolean(child.id && collapsedDescendantChildIds.has(child.id))
                      const childOpenable = isNodeOpenable(child.id)
                      const childDisplayName = getPersonDisplayName(child, true)
                      const childCoParentId = resolveChildCoParentWithEgo(child).coParentId
                      const childHighlighted = Boolean(
                        enableConsortHoverLink &&
                          hoveredCoParentId &&
                          childCoParentId === hoveredCoParentId,
                      )
                      const childConsortChip = consortMarkFor(child, true)
                      const childInMarriages = child.id
                        ? inMarriageByPersonId.get(child.id)
                        : undefined
                      const grandSubtree = grands && grands.length > 0 ? (
                        <DescendantSubtree
                          parentId={child.id}
                          descendants={grands}
                          childrenOf={visibleDescendantsByParentId}
                          depth={0}
                          maxDepth={DESCENDANT_MAX_DEPTH}
                          visited={new Set([ego.id, child.id].filter(Boolean) as string[])}
                          inMarriageByPersonId={inMarriageByPersonId}
                          onPersonClick={onPersonClick}
                        />
                      ) : null
                      const childNode = (
                        <GeoNode
                          key={`${pairKey}-self`}
                          $role="child"
                          {...inlineGeoVisualProps(child, {
                            extraHighlighted: childHighlighted,
                            onExtraMouseEnter:
                              enableConsortHoverLink &&
                              childCoParentId &&
                              spouseIdSet.has(childCoParentId)
                                ? () => setHoveredCoParentId(childCoParentId)
                                : undefined,
                            onExtraMouseLeave:
                              enableConsortHoverLink && childCoParentId
                                ? () =>
                                    setHoveredCoParentId((prev) =>
                                      prev === childCoParentId ? null : prev,
                                    )
                                : undefined,
                          })}
                          {...clickableProps(child.id)}
                        >
                          <CardTopLeftBadges dimmed={!childOpenable}>
                            {child.id && totalDescCount > 0 && (
                              <DescendantCollapseChip
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation()
                                  toggleChildDescendants(child.id!)
                                }}
                                onKeyDown={(ev) => {
                                  if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation()
                                }}
                                title={isCollapsed ? '후손 펼치기' : '후손 접기'}
                              >
                                후손 {totalDescCount}명 {isCollapsed ? '▸' : '▾'}
                              </DescendantCollapseChip>
                            )}
                          </CardTopLeftBadges>
                          <CardTopRightActions
                            personId={child.id}
                            personName={childDisplayName}
                            openable={childOpenable}
                            onUnlink={
                              onUnlinkRelation && child.id
                                ? () =>
                                    onUnlinkRelation({
                                      kind: 'child',
                                      targetId: child.id!,
                                      targetName: childDisplayName,
                                    })
                                : undefined
                            }
                            unlinkLabel="자녀 연결 해제"
                          />
                          <GeoThumbnail person={child} role="child" />
                          <NodeNameBlock person={child} />
                          <NodeBadge $role="child">{formatChildRoleBadge(child)}</NodeBadge>
                          <CardHoverInfo person={child} />
                          {(childConsortChip ||
                            (childInMarriages && childInMarriages.length > 0)) && (
                            <CardBottomMarksSlot>
                              {childConsortChip}
                              <InMarriageBadge
                                stacked
                                selfId={child.id}
                                inMarriagesWith={childInMarriages}
                              />
                            </CardBottomMarksSlot>
                          )}
                        </GeoNode>
                      )
                      const layout = childLayouts[idx]
                      if (!child.spouse) {
                        // 배우자 없음: 자녀 카드 중심 = ChildNodeColumn(서브트리 포함) 폭의 중앙
                        return (
                          <ChildPair
                            key={pairKey}
                            $childOffset={layout.childOffset}
                            $groupBreak={layout.groupBreakBefore}
                          >
                            <ChildNodeColumn>
                              {childNode}
                              {grandSubtree}
                            </ChildNodeColumn>
                          </ChildPair>
                        )
                      }
                      const spouseNode = (
                        <NodePersonCompactCard
                          key={`${pairKey}-sp-${child.spouse.id ?? 'u'}`}
                          person={child.spouse}
                          role="spouse"
                          badge={formatSpouseBadge(child.spouse, {
                            extraSpouseCount: child.extraSpouseCount,
                            ownerId: child.id,
                            ownerGender: child.gender,
                          })}
                          extraSpouseCount={child.extraSpouseCount}
                          onOpenExtraSpouses={
                            (child.extraSpouseCount ?? 0) > 0 && (child.allSpouses?.length ?? 0) > 1
                              ? () => setExtraSpousesModalChild(child)
                              : undefined
                          }
                          onPersonClick={onPersonClick}
                        />
                      )
                      const join = (
                        // $card: 자녀 카드 높이(NODE_H)에 맞춰 하트를 카드 세로 중앙에 고정.
                        // 서브트리로 행이 길어져도 하트가 빈 공간에 뜨지 않게 함(align-self:center 회피).
                        <SpouseJoin key={`${pairKey}-join`} $card aria-hidden>
                          <svg width="28" height="20" viewBox="0 0 28 20" xmlns="http://www.w3.org/2000/svg">
                            <path d="M 0 10 L 28 10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                          </svg>
                          <SpouseHeart><FiHeart size={12} strokeWidth={2.2} /></SpouseHeart>
                        </SpouseJoin>
                      )
                      const childIsLeft = isChildOnLeftInPair(child)
                      if (layout.coupleDrop) {
                        // 손자녀 전원이 이 부부 소생: [자녀][♥][배우자] 카드 줄 아래 가운데(부부 사이)에
                        // 손자녀를 매달고, ♥에서 카드 줄 아래 끝까지 선을 내려 손자녀 분기선과 잇는다.
                        const dropJoin = (
                          <SpouseJoin key={`${pairKey}-join`} $card $dropBelow aria-hidden>
                            <svg width="28" height="20" viewBox="0 0 28 20" xmlns="http://www.w3.org/2000/svg">
                              <path d="M 0 10 L 28 10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                            </svg>
                            <SpouseHeart $atCardCenter><FiHeart size={12} strokeWidth={2.2} /></SpouseHeart>
                          </SpouseJoin>
                        )
                        return (
                          <ChildPair
                            key={pairKey}
                            $childOffset={layout.childOffset}
                            $groupBreak={layout.groupBreakBefore}
                          >
                            <ChildPairRow $stretch>
                              {childIsLeft
                                ? <>{childNode}{dropJoin}{spouseNode}</>
                                : <>{spouseNode}{dropJoin}{childNode}</>}
                            </ChildPairRow>
                            {grandSubtree}
                          </ChildPair>
                        )
                      }
                      // [자녀][♥][배우자] 카드 줄은 붙여 두고, 손자녀 서브트리는 자녀 카드 아래 가운데
                      // (geometry: childOffset·columnWidth). 서브트리가 넓어도 배우자가 밀려나 ♥가 뜨지 않는다.
                      const columnWidth = layout.columnWidth ?? NODE_W
                      const cardRowStart =
                        layout.childOffset -
                        (childIsLeft ? NODE_W / 2 : NODE_W + SPOUSE_JOIN_SPAN + NODE_W / 2)
                      return (
                        <ChildPair
                          key={pairKey}
                          $childOffset={layout.childOffset}
                          $groupBreak={layout.groupBreakBefore}
                          style={{ width: layout.pairWidth }}
                        >
                          <ChildPairRow $stretch $start={cardRowStart}>
                            {childIsLeft
                              ? <>{childNode}{join}{spouseNode}</>
                              : <>{spouseNode}{join}{childNode}</>}
                          </ChildPairRow>
                          {grandSubtree && (
                            <GrandSubtreeSlot
                              style={{
                                marginLeft: layout.childOffset - columnWidth / 2,
                                width: columnWidth,
                              }}
                            >
                              {grandSubtree}
                            </GrandSubtreeSlot>
                          )}
                        </ChildPair>
                      )
                    })}
                  </ChildrenGrid>
                  </ChildrenShiftWrap>
                )}
              </GenerationBlock>
            )}
          </GenerationsInner>
          </GenerationsScaleFrame>
        </TreeCanvas>
        </TreeCanvasViewport>

        {siblingsModalOpen && (
          <SiblingsListModal
            siblings={siblingList}
            anchorParents={egoParentFks}
            truncated={siblingsTruncated}
            onClose={() => setSiblingsModalOpen(false)}
            onPersonClick={onPersonClick}
            onUnlinkSibling={
              onUnlinkRelation
                ? (sib) => {
                    if (!sib.id) return
                    onUnlinkRelation({
                      kind: 'sibling',
                      targetId: sib.id,
                      targetName: getPersonDisplayName(sib, true),
                    })
                  }
                : undefined
            }
          />
        )}
        {ancestorSiblingsOf && (
          <AncestorSiblingsModal
            person={ancestorSiblingsOf.person}
            siblings={ancestorSiblingsOf.siblings}
            truncated={collateralsTruncated}
            onClose={() => setAncestorSiblingsOf(null)}
            onPersonClick={onPersonClick}
          />
        )}
        {extraSpousesModalChild && (
          <ChildSpousesModal
            child={extraSpousesModalChild}
            spouses={extraSpousesModalChild.allSpouses ?? []}
            grandchildren={
              extraSpousesModalChild.id
                ? (ftChildrenOf.get(extraSpousesModalChild.id) ?? [])
                    .map((grandId) => ftNodeMap.get(grandId))
                    .filter((grandNode): grandNode is FamilyTreePerson => Boolean(grandNode))
                : []
            }
            onClose={() => setExtraSpousesModalChild(null)}
            onPersonClick={onPersonClick}
          />
        )}
      </Root>
            </TreeVisualStateContext.Provider>
          </PivotPersonContext.Provider>
        </SpouseNamesLookupContext.Provider>
      </KinshipLookupContext.Provider>
    </FamilyTreeLookupContext.Provider>
  )
}

// ─── 메인 컴포넌트 전용 styled (헤더·캔버스·레이아웃) ─────────────────
const TopControlRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
`

const ControlActionsGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const TreeSearchBox = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 8px 0 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.tertiary};
  transition: border-color 0.15s ease;
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const TreeSearchInput = styled.input`
  width: 112px;
  border: none;
  outline: none;
  background: transparent;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const TreeSearchCount = styled.span<{ $hasMatch: boolean; $clickable?: boolean }>`
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  color: ${({ theme, $hasMatch }) =>
    $hasMatch
      ? theme.mode === 'dark'
        ? '#38bdf8'
        : '#0284c7'
      : theme.colors.text.tertiary};
`

const TreeSearchClearBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const HiddenSiblingSearchPill = styled.button`
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 700;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.16)' : 'rgba(245, 158, 11, 0.10)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.36)' : 'rgba(245, 158, 11, 0.28)'};
`

const MonarchFocusToggleBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 700;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#fde68a'
        : '#92400e'
      : theme.colors.text.secondary};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.22)'
        : 'rgba(245, 158, 11, 0.14)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.05)'
        : '#fafafa'};
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.52)'
          : 'rgba(217, 119, 6, 0.42)'
        : theme.colors.border.light};
  transition: all 0.15s ease;
  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

const ControlSegmentGroup = styled.div`
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)'};
`

const ControlSegmentBtn = styled.button<{ $active?: boolean }>`
  padding: 2px 9px;
  font-size: 11px;
  font-weight: ${({ $active }) => ($active ? 700 : 500)};
  border-radius: 999px;
  border: none;
  cursor: pointer;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : '#ffffff'
      : 'transparent'};
  box-shadow: ${({ theme, $active }) =>
    $active && theme.mode !== 'dark' ? '0 1px 2px rgba(0, 0, 0, 0.06)' : 'none'};
  transition: all 0.15s ease;
  white-space: nowrap;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const RecenterCanvasBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 600;
  border-radius: 999px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#fafafa'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  transition: all 0.15s ease;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.04)'};
  }
`

const SecondaryLineageBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : theme.colors.background.secondary};
`

const SecondaryLineageLabel = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`

const SecondaryLineageChips = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
`

const SecondaryParentChip = styled.div<{ $dimmed?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px 4px 5px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  ${({ $dimmed }) => ($dimmed ? 'opacity: 0.55;' : '')}
`

const SecondaryParentAvatar = styled.span`
  width: 22px;
  height: 22px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'};
`

const SecondaryParentMain = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  &:disabled {
    cursor: default;
  }
`

const SecondaryParentName = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SecondaryParentBadge = styled.span`
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'};
`

const SecondaryParentIconBtn = styled.button<{ $danger?: boolean }>`
  width: 20px;
  height: 20px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  color: ${({ theme, $danger }) =>
    $danger
      ? theme.mode === 'dark'
        ? '#fca5a5'
        : '#dc2626'
      : theme.colors.text.tertiary};
  &:hover {
    color: ${({ theme, $danger }) =>
      $danger
        ? theme.mode === 'dark'
          ? '#fecaca'
          : '#b91c1c'
        : theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'};
  }
`

const SecondaryLineageSwitchBtn = styled.button`
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  transition: all 0.15s ease;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

const DescendantCollapseChip = styled.button`
  padding: 2px 6px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  border-radius: 999px;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(14, 165, 233, 0.2)' : 'rgba(14, 165, 233, 0.1)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#38bdf8' : '#0284c7')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(56, 189, 248, 0.4)' : 'rgba(2, 132, 199, 0.28)'};
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  transition: background 0.15s ease;
  white-space: nowrap;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(14, 165, 233, 0.32)' : 'rgba(14, 165, 233, 0.18)'};
  }
`

const LegendDetails = styled.details`
  align-self: flex-start;
  max-width: 100%;
  font-size: 12px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LegendSummary = styled.summary`
  width: fit-content;
  cursor: pointer;
  user-select: none;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const LegendBody = styled.p`
  margin: 4px 0 0;
`

const LegendTerm = styled.strong`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Root = styled.div`
  display: flex;
  flex-direction: column;
  gap: 24px;
  /* 상단 안전 마진 — 부모 컨테이너의 잠재적 클립이나 sticky 헤더에 가려지지 않도록 */
  padding: 4px 0 0;
`

const InfographicHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  border-radius: 8px;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06);`
      : css`background: ${theme.colors.background.secondary}; border: 1px solid ${theme.colors.border.light};`}
`

const HeaderIcon = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
`

const HeaderText = styled.div`min-width: 0;`

const HeaderTitle = styled.h3`
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HeaderDesc = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/**
 * BFS take 한도로 잘린 그룹을 알려주는 배너.
 * 사용자가 화면에 안 보이는 인원의 존재를 인지할 수 있도록 헤더 바로 아래에 배치.
 */
const TruncationBanner = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 12px;
  line-height: 1.5;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.10)' : 'rgba(245, 158, 11, 0.08)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.28)' : 'rgba(245, 158, 11, 0.22)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#92400e')};
`

const TruncationBannerIcon = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  font-size: 11px;
  font-weight: 700;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.18)'};
`

const TruncationBannerText = styled.div`
  min-width: 0;
  flex: 1;
`

const TruncationBannerScope = styled.span`
  font-weight: 700;
`

const TreeCanvasViewport = styled.div`
  position: relative;
  width: 100%;
`

const CanvasScrollNavBtn = styled.button<{ $side: 'left' | 'right' }>`
  position: absolute;
  top: 50%;
  ${({ $side }) => ($side === 'left' ? 'left: 6px;' : 'right: 6px;')}
  transform: translateY(-50%);
  z-index: 25;
  width: 30px;
  height: 30px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(24, 24, 24, 0.9)' : 'rgba(255, 255, 255, 0.94)'};
  border: 1px solid ${({ theme }) => theme.colors.border.medium};
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  transition: transform 0.15s ease, background 0.15s ease;
  &:hover {
    transform: translateY(-50%) scale(1.06);
  }
`

const TreeCanvas = styled.div<{ $panning?: boolean }>`
  /*
   * 외곽 스크롤 컨테이너. 내부 GenerationsInner 가 자연 너비(max-content)를 가지므로
   * 패널 폭이 좁아져도 카드끼리 겹치지 않고 가로 스크롤로만 처리됨.
   * 상단 padding은 InMarriageMark·AncestorSiblingChip 등 카드 모서리 마커가
   * 잘리지 않도록 하기 위함.
   *
   * overflow-y: clip + overflow-clip-margin — 카드 hover 버블이 캔버스 세로 경계를
   * 넘어가도 일정 범위까지 보이도록. clip은 hidden과 달리 스크롤 컨테이너를 만들지
   * 않아 overflow-clip-margin이 그리기 영역을 확장한다. clip 미지원 브라우저는
   * 첫 번째 hidden 선언으로 폴백.
   */
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  overflow-y: clip;
  overflow-clip-margin: 220px;
  padding: 8px 4px 12px;
  cursor: ${({ $panning }) => ($panning ? 'grabbing' : 'grab')};
  ${({ $panning }) => ($panning ? 'user-select: none;' : '')}
`

const GenerationsScaleFrame = styled.div`
  margin: 0 auto;
`

/**
 * 실제 가계도 콘텐츠. width: max-content 로 자연 너비를 가져
 * 외부 패널 폭이 좁을 때 TreeCanvas의 가로 스크롤이 작동.
 * 부모 너비에 맞춰 가운데 정렬은 margin: auto.
 */
const GenerationsInner = styled.div<{ $scaled?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  width: max-content;
  min-width: ${({ $scaled }) => ($scaled ? '0' : '100%')};
  margin: ${({ $scaled }) => ($scaled ? '0' : '0 auto')};
`

const SiblingMoreToggle = styled.button`
  align-self: center;
  margin-right: 12px;
  padding: 6px 12px;
  font-size: 11.5px;
  font-weight: 700;
  border-radius: 999px;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(128, 128, 128, 0.07)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(128, 128, 128, 0.18)'};
  transition: background 0.15s ease, color 0.15s ease;
  white-space: nowrap;
  &:hover, &:focus-within, &:active {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(128, 128, 128, 0.12)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.secondary};
    outline-offset: 2px;
  }
`

const GenerationBlock = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
`

/**
 * ParentsRow: ego의 부/모 AncestorColumn을 실측 폭으로 나란히 배치.
 * 균등분할(1fr 1fr) 대신 콘텐츠 shrink-wrap + gap — 부/모 서브트리가 비대칭이어도
 * 각 컬럼이 실제 폭을 가져 부모→ego fork(ForkFromTwoParentsMeasured)가 카드 중심에 정확히 닿는다.
 *
 * align-items: flex-end — 두 컬럼을 아래로 정렬해 부/모 카드가 같은 y에 놓이게.
 * (한쪽 컬럼에만 조부모가 있을 때 반대쪽 부모가 조부모 행에 붙어버리는 문제 방지)
 */
const ParentsRow = styled.div<{ $twoSides: boolean }>`
  display: flex;
  flex-direction: row;
  justify-content: center;
  align-items: flex-end;
  ${({ $twoSides }) => ($twoSides ? css`gap: ${ANC_PARENTS_GAP}px;` : '')}
`

/**
 * FamilyColumn: 조부모 쌍 + fork 선 + 부모 카드를 수직으로 묶음
 */
const FamilyColumn = styled.div<{ $hasParent: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: ${({ $hasParent }) => ($hasParent ? 'flex-end' : 'center')};
`

const GrandparentPair = styled.div`
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  justify-content: center;
  align-items: flex-start;
  gap: ${GP_PAIR_GAP}px;
`

/**
 * GrandparentForkTrack: 고정 px 너비를 통해 SVG 내 선 위치를 정확히 유지
 */
const GrandparentForkTrack = styled.div<{ $twoGp: boolean }>`
  width: ${({ $twoGp }) => ($twoGp ? GP_PAIR_W : NODE_W)}px;
  height: 52px;
  margin: 4px 0 0;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

const ForkTrack = styled.div<{ $compact?: boolean; $multiChild?: boolean }>`
  /* 다자녀일 때는 ForkToChildren SVG의 명시적 width를 따름 (fit-content) */
  width: ${({ $multiChild }) => ($multiChild ? 'fit-content' : '100%')};
  max-width: 100%;
  height: ${({ $compact }) => ($compact ? '48px' : '52px')};
  /* 다자녀: ChildPair::before(20px)가 ForkTrack 하단부터 위로 올라오므로 margin-bottom 0 */
  margin: 4px 0 ${({ $multiChild }) => ($multiChild ? '0' : '8px')};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

/**
 * EgoRow: 1fr auto 1fr grid — 본인 카드를 항상 중앙에 고정.
 */
const EgoRow = styled.div`
  /* relative: 혈연선 오버레이(ParentsLineLayer)와 실측 offsetParent 기준 */
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  width: 100%;
`

const EgoSlot = styled.div`
  grid-column: 2;
  display: flex;
  justify-content: center;
`

const SpouseSlot = styled.div<{ $side: 'left' | 'right' }>`
  grid-column: ${({ $side }) => ($side === 'left' ? 1 : 3)};
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-self: ${({ $side }) => ($side === 'left' ? 'end' : 'start')};
`

const SpouseStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${SPOUSE_STACK_GAP}px;
  align-items: center;
  flex-shrink: 0;
`

const SpouseJoin = styled.div<{ $card?: boolean; $dropBelow?: boolean }>`
  position: relative;
  flex: 0 0 ${SPOUSE_JOIN_W}px;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 기본: flex 라인 세로 중앙. $card: 자녀 페어처럼 서브트리로 행이 길어지는 경우
     카드 높이(NODE_H)에 맞춰 상단 정렬 → 하트가 카드 세로 중앙에 고정(빈 공간 부유 방지). */
  ${({ $card }) =>
    $card
      ? css`
          align-self: flex-start;
          height: ${NODE_H}px;
        `
      : css`
          /* ego 배우자 스택 join은 스택 전체 높이로 늘려(SpouseStackJoin 브래킷이
             각 카드 세로 중앙에 닿도록), ♥는 relative 컨테이너 중앙(=버스 중점)에 고정. */
          align-self: stretch;
        `}
  /* $dropBelow: 부부 → 자녀 선. 카드 줄 높이로 늘리되 ♥·가로선은 카드 세로 중앙(NODE_H/2)에 두고,
     ♥에서 줄 아래 끝까지 세로선을 긋는다(::before — ♥보다 먼저 그려져 ♥ 배경이 덮는다). */
  ${({ $dropBelow }) =>
    $dropBelow
      ? css`
          align-self: stretch;
          height: auto;
          align-items: flex-start;
          padding-top: ${NODE_H / 2 - 10}px;
          &::before {
            content: '';
            position: absolute;
            left: 50%;
            top: ${NODE_H / 2}px;
            bottom: 0;
            width: 1.75px;
            transform: translateX(-50%);
            background: currentColor;
          }
        `
      : ''}
  margin: 0 ${SPOUSE_JOIN_MARGIN}px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

const SpouseHeart = styled.span<{ $atCardCenter?: boolean }>`
  position: absolute;
  left: 50%;
  top: ${({ $atCardCenter }) => ($atCardCenter ? `${NODE_H / 2}px` : '50%')};
  transform: translate(-50%, -50%);
  display: flex;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.mode === 'dark' ? 'rgba(251,113,133,0.95)' : '#e11d48'};
`

const SiblingSlot = styled.div`
  grid-column: 1;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-self: end;
`

const SiblingsStack = styled.div<{ $onParentsLine?: boolean; $detached?: boolean }>`
  /* 형제자매 가로 스택. wrap 허용 시 SiblingJoin 선이 어색해지므로 nowrap. */
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  gap: ${({ $onParentsLine }) => ($onParentsLine ? 24 : 12)}px;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
  /* 혈연선 동승 형제: 본인 카드와의 간격(가로 막대가 이 사이를 건넌다) */
  ${({ $onParentsLine }) => ($onParentsLine ? css`margin-right: 32px;` : '')}
  /* 본인 사이에 다른 형제나 양옆 배우자 1이 끼어 👥 선을 그리지 않을 때의 구분 간격 */
  ${({ $detached }) => ($detached ? css`margin-right: 24px;` : '')}
`

const MotherSiblingsStack = styled.div`
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  gap: 24px;
  align-items: center;
  justify-content: flex-start;
  flex-shrink: 0;
  margin-left: 32px;
`

/** 혈연선 실측 대상 셀 — position 없음(offsetParent가 EgoRow가 되도록) */
const ParentsLineDropCell = styled.div`
  display: flex;
`

/** 부모→본인 혈연선 오버레이 층 — 카드 클릭을 가로채지 않도록 pointer-events 없음 */
const ParentsLineLayer = styled.div`
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: visible;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

const SiblingJoin = styled.div`
  position: relative;
  flex: 0 0 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  margin: 0 2px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

const SiblingIcon = styled.span`
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.85)' : '#666666'};
`

/**
 * SingleChildRow: 자녀 1명일 때 ego-row와 동일한 1fr auto 1fr 그리드
 * auto 컬럼(자녀 카드)이 정중앙에 오도록 강제 → fork 수직선과 자녀 중심 일치
 */
const SingleChildRow = styled.div`
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  /* 손자녀 서브트리가 있으면 중앙 컬럼이 길어지므로 배우자는 카드 윗부분 정렬 */
  align-items: start;
  width: 100%;
`

const ChildSpouseSlot = styled.div<{ $reverse?: boolean }>`
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: ${({ $reverse }) => ($reverse ? 'flex-end' : 'flex-start')};
`

/**
 * ChildrenShiftWrap: 다자녀 세대의 fork 바 + 자녀 그리드를 함께 감싸 center-shift를
 * padding으로 반영(G7). width 미지정 → 콘텐츠+padding에 맞춰 shrink되므로 padding이
 * 레이아웃(및 GenerationsInner max-content 폭)에 참여한다. 이 덕에 좌측으로 밀린
 * 카드가 LTR 스크롤 컨테이너에서 도달 불가하게 잘리지 않는다.
 */
const ChildrenShiftWrap = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`

const ChildrenGrid = styled.div`
  /* 자녀 카드를 한 줄에 나란히 배치. ForkToChildren 정렬 위해 nowrap.
     gap은 CHILD_GAP 상수와 동기화 — fork 가로 바 길이 계산에 같은 값을 사용. */
  display: flex;
  flex-wrap: nowrap;
  width: max-content;
  max-width: none;
  gap: ${CHILD_GAP}px;
  justify-content: center;
  align-items: flex-start;
`

/**
 * ChildPair: 다자녀 행에서 각 자녀+배우자 묶음
 * $childOffset = 자녀 카드 중심의 x 좌표 (ChildPair 좌측 기준 px)
 * ::before → ForkToChildren 가로 바에서 자녀 카드 중심으로 내려오는 수직 세그먼트
 */
const ChildPair = styled.div<{ $childOffset: number; $groupBreak?: boolean }>`
  position: relative;
  /* 다중 혼인 소생 묶음 경계 — flex gap(CHILD_GAP)에 더하는 간격(geometry.childPairGapBefore와 동기화) */
  ${({ $groupBreak }) => ($groupBreak ? css`margin-left: ${CHILD_GROUP_EXTRA_GAP}px;` : '')}
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  flex-shrink: 0;
  flex-grow: 0;
  &::before {
    content: '';
    position: absolute;
    left: ${({ $childOffset }) => $childOffset}px;
    top: -20px;
    width: 1.75px;
    height: 20px;
    transform: translateX(-50%);
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
  }
`

const ChildPairRow = styled.div<{ $stretch?: boolean; $start?: number }>`
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  /* $stretch: 두 카드 높이를 맞춘다 — 부부 드롭 ♥ 세로선이 줄 아래 끝까지, 손자녀 분기선이 자녀 카드 아래에 바로 닿게 */
  align-items: ${({ $stretch }) => ($stretch ? 'stretch' : 'flex-start')};
  justify-content: center;
  /* $start: 페어 안에서 카드 줄 왼쪽 x(px) — 자녀 카드 중심이 childOffset에 오도록(geometry와 동기화) */
  ${({ $start }) =>
    $start != null
      ? css`
          align-self: flex-start;
          margin-left: ${$start}px;
        `
      : ''}
`

/** 배우자 있는 자녀의 손자녀 서브트리 칸 — geometry.columnWidth 폭, 자녀 카드 중심 아래 가운데 */
const GrandSubtreeSlot = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  align-self: flex-start;
`

const ChildNodeColumn = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0;
`
