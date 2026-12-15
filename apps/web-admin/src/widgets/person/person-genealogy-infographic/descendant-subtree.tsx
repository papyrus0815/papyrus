import { useContext } from 'react'
import styled from 'styled-components'

import type { FamilyTreePerson } from '@/shared/api/persons-family-tree'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

import { DescendantNode } from './card'
import { DESCENDANT_GAP } from './constants'
import {
  FamilyTreeLookupContext,
  KinshipLookupContext,
  SpouseNamesLookupContext,
} from './context'
import { withParentNames } from './family-tree-derive'
import { ForkFromOneParent, ForkToCompactChildren } from './forks'
import { descendantSlotWidths, nextGenOf, otherParentIdOf } from './geometry'
import { formatDescendantRoleBadge } from './kinship'

const DESCENDANT_BADGES = ['손자녀', '증손자녀', '고손자녀', '후손']

/**
 * 자녀 카드 바로 아래에 후손 세대를 그린다. 윗 세대(조부모/증조부모) 카드와
 * 같은 컴팩트 GeoNode 스타일을 사용한다.
 *  - 1명: 단순 수직선(ForkFromOneParent)
 *  - N명: T-fork (ForkToCompactChildren) + 각 카드 위 수직선(::before)
 *
 * 손자녀(depth=1) → 증손자녀(depth=2)까지 재귀 렌더링.
 * 더 깊이 있을 수 있지만 BFS limit + UI 가독성 위해 maxDepth 제한.
 */
export function DescendantSubtree({
  parentId,
  descendants,
  childrenOf,
  depth,
  maxDepth,
  visited,
  inMarriageByPersonId,
  onPersonClick,
}: {
  parentId?: string
  descendants: FamilyTreePerson[]
  childrenOf: Map<string, FamilyTreePerson[]>
  depth: number
  maxDepth: number
  visited: Set<string>
  inMarriageByPersonId?: Map<string, FamilyTreePerson[]>
  onPersonClick?: (id: string) => void
}) {
  const kinshipMap = useContext(KinshipLookupContext)
  const nodeMap = useContext(FamilyTreeLookupContext)
  const spouseNamesLookup = useContext(SpouseNamesLookupContext)
  if (descendants.length === 0) return null
  const badge = DESCENDANT_BADGES[depth] ?? '후손'
  // 각 후손 페어의 실제 렌더 폭 = max(NODE_W, 그 아래 서브트리 폭). geometry 단일 출처를
  // 재사용해 fork 가로 바 끝점이 실제 카드 위치(행 폭)와 어긋나지 않게 한다.
  const pairWidths = descendantSlotWidths(descendants, childrenOf, depth, maxDepth, visited)
  const distinctCoParents = new Set<string>()
  if (parentId) {
    for (const descItem of descendants) {
      const coParentId = otherParentIdOf(descItem, parentId)
      if (coParentId) distinctCoParents.add(coParentId)
    }
  }
  const showDescendantConsortMarks = Boolean(
    parentId &&
      (distinctCoParents.size >= 2 ||
        (distinctCoParents.size >= 1 && (spouseNamesLookup.get(parentId)?.length ?? 0) >= 2)),
  )
  return (
    <GrandchildrenBlock>
      <GrandchildrenForkTrack>
        {descendants.length > 1 ? (
          <ForkToCompactChildren widths={pairWidths} />
        ) : (
          <ForkFromOneParent />
        )}
      </GrandchildrenForkTrack>
      <GrandchildrenRow>
        {descendants.map((descItem) => {
          const next = nextGenOf(descItem, childrenOf, depth, maxDepth, visited)
          const nextVisited = new Set(visited)
          if (descItem.id) nextVisited.add(descItem.id)
          const inMarriagesWith = descItem.id ? inMarriageByPersonId?.get(descItem.id) ?? [] : []
          const descKin = descItem.id ? kinshipMap.get(descItem.id) : undefined
          const isAdoptedUnderParent = Boolean(
            parentId &&
              (descItem.adoptiveFatherId === parentId || descItem.adoptiveMotherId === parentId) &&
              descItem.fatherId !== parentId &&
              descItem.motherId !== parentId,
          )
          const resolvedBadge = formatDescendantRoleBadge(descItem, badge, descKin, {
            isAdoptedUnderParent,
          })
          const enrichedPerson =
            nodeMap.size > 0
              ? withParentNames(descItem, nodeMap, parentId ? { omitParentId: parentId } : undefined)
              : descItem
          const coParentId = parentId ? otherParentIdOf(descItem, parentId) : null
          const coParentNode =
            showDescendantConsortMarks && coParentId ? nodeMap.get(coParentId) : undefined
          const consortLabel = coParentNode
            ? `${getPersonDisplayName(coParentNode, true)} ${isAdoptedUnderParent ? '입양' : '소생'}`
            : null
          return (
            <GrandchildPair key={descItem.id}>
              <DescendantNode
                person={enrichedPerson}
                badge={resolvedBadge}
                inMarriagesWith={inMarriagesWith}
                consortLabel={consortLabel}
                onPersonClick={onPersonClick}
              />
              {next.length > 0 && (
                <DescendantSubtree
                  parentId={descItem.id}
                  descendants={next}
                  childrenOf={childrenOf}
                  depth={depth + 1}
                  maxDepth={maxDepth}
                  visited={nextVisited}
                  inMarriageByPersonId={inMarriageByPersonId}
                  onPersonClick={onPersonClick}
                />
              )}
            </GrandchildPair>
          )
        })}
      </GrandchildrenRow>
    </GrandchildrenBlock>
  )
}

const GrandchildrenBlock = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
`

const GrandchildrenForkTrack = styled.div`
  display: flex;
  align-items: stretch;
  justify-content: center;
  width: 100%;
  height: 28px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

const GrandchildrenRow = styled.div`
  display: flex;
  flex-wrap: nowrap;
  width: fit-content;
  gap: ${DESCENDANT_GAP}px;
  justify-content: center;
  align-items: flex-start;
`

const GrandchildPair = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  flex-grow: 0;
  &::before {
    content: '';
    position: absolute;
    left: 50%;
    top: -16px;
    width: 1.75px;
    height: 16px;
    transform: translateX(-50%);
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
  }
`
