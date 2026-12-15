import { type KeyboardEvent as ReactKeyboardEvent } from 'react'
import styled from 'styled-components'

import type { FamilyTreePerson } from '@/shared/api/persons-family-tree'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

import { ANC_PARENTS_GAP, NODE_W } from './constants'
import {
  CardHoverInfo,
  CardTopLeftBadges,
  CardTopRightActions,
  GeoNode,
  GeoThumbnail,
  NodeBadge,
  NodeNameBlock,
  familyTreePersonFlag,
  useCardVisualState,
} from './card'
import { ftPersonToNodePerson, ftResolveParentIds, getAncestorBadgeLabel } from './family-tree-derive'
import { ForkFromOneParent, ForkFromTwoParentsMeasured } from './forks'
import { ancestorColumnWidth } from './geometry'
import type { AvatarRole } from './types'
import { buildPersonTooltip } from './utils'

interface AncestorColumnProps {
  personId: string
  path: string
  nodeMap: Map<string, FamilyTreePerson>
  parentsOf: Map<string, string[]>
  maxDepth: number
  visited: Set<string>
  /** 조상별 형제 노드 — 카드 옆 "형제 N" 칩 표시용 */
  siblingsByPersonId?: Map<string, FamilyTreePerson[]>
  onPersonClick?: (id: string) => void
  onOpenSiblings?: (person: FamilyTreePerson, siblings: FamilyTreePerson[]) => void
  /** depth=1(아버지/어머니/양부/양모) 직계 부모 연결 해제 핸들러 */
  onUnlinkDirectParent?: () => void
  /** depth=1 배지 라벨 오버라이드 (예: '양부', '양모', '생부', '생모') */
  directParentBadgeOverride?: string
  /** 조상 트리 계보 모드 (양가 우선 여부) */
  preferAdoptive?: boolean
  /** 현재 조상 가지가 입양(양가) 연결을 경유했는지 여부 (2대조 이상 '양조부·양조모' 등 배지 반영) */
  isAdoptiveLineage?: boolean
  /** depth=1 단독 부모일 때 반대편 빈 부모 연결 고스트 버튼(레이아웃 폭에 영향 없음) */
  missingCoParentAction?: {
    side: 'left' | 'right'
    label: string
    onClick: () => void
  } | null
  /** 중복 조상(계보 수렴) 중 윗세대가 현재 접혀 있는 경로 집합 */
  collapsedDuplicatePaths?: ReadonlySet<string>
  /** 중복 조상 중 두 번째 이후로 등장한 보조 경로 집합 (접기/펼치기 토글 대상) */
  secondaryDuplicatePaths?: ReadonlySet<string>
  /** 보조 중복 조상 경로의 윗세대 접기/펼치기 토글 */
  onToggleDuplicatePath?: (targetPath: string) => void
}

/**
 * 한 조상과 그 위 세대를 재귀적으로 렌더링한다.
 * - path: ego 기준 경로 ('F'=아버지, 'FM'=친조모, 'FFF'=증조부 등)
 * - maxDepth: 총 표시 깊이 (FT_MAX_DEPTH = 4)
 * - 레이아웃: AncColumnDiv(flex-col, align-center)
 *     └ AncParentsGrid(flex-row) ← 부/모 각각 AncestorColumn
 *     └ AncForkTrack ← ForkFromTwoParents | ForkFromOneParent
 *     └ GeoNode ← 현재 인물 카드
 *
 * 부/모가 AncParentsGrid 안에서 1fr 씩 차지하므로
 * ForkFromTwoParents(viewBox 400×52, 선 x=100/300=25%/75%)가 항상 정확히 맞음.
 */
export function AncestorColumn({
  personId,
  path,
  nodeMap,
  parentsOf,
  maxDepth,
  visited,
  siblingsByPersonId,
  onPersonClick,
  onOpenSiblings,
  onUnlinkDirectParent,
  directParentBadgeOverride,
  preferAdoptive,
  isAdoptiveLineage,
  missingCoParentAction,
  collapsedDuplicatePaths,
  secondaryDuplicatePaths,
  onToggleDuplicatePath,
}: AncestorColumnProps) {
  const person = nodeMap.get(personId)
  const visualState = useCardVisualState(personId, {
    isMonarch: Boolean(person?.regnalName),
  })
  if (visited.has(personId) || !person) return null

  // 방문 처리 (사이클 방지)
  const nextVisited = new Set(visited)
  nextVisited.add(personId)

  const depth = path.length
  const { fatherId, motherId } = ftResolveParentIds(personId, parentsOf, nodeMap, { preferAdoptive })
  const isFatherStepAdoptive = Boolean(
    fatherId && fatherId === person.adoptiveFatherId && fatherId !== person.fatherId,
  )
  const isMotherStepAdoptive = Boolean(
    motherId && motherId === person.adoptiveMotherId && motherId !== person.motherId,
  )
  const hasAvailableUpperAncestors =
    depth < maxDepth &&
    Boolean(
      (fatherId && !visited.has(fatherId) && nodeMap.has(fatherId)) ||
        (motherId && !visited.has(motherId) && nodeMap.has(motherId)),
    )
  const isDuplicateCollapsed = Boolean(collapsedDuplicatePaths?.has(path))
  const canGoDeeper = depth < maxDepth && !isDuplicateCollapsed
  const showFather = canGoDeeper && Boolean(fatherId) && fatherId && !visited.has(fatherId)
  const showMother = canGoDeeper && Boolean(motherId) && motherId && !visited.has(motherId)
  const showParents = showFather || showMother
  const hasBothParents = Boolean(showFather && showMother)
  // 부/모 컬럼의 실측 폭 — fork 끝점을 실제 카드 중심에 맞추기 위함(균등분할 드리프트 제거).
  // 컬럼 자체는 flex 0 0 auto로 콘텐츠에 맞춰 shrink되므로 폭을 주입할 필요는 없고, fork만 소비.
  const fatherW =
    showFather && fatherId
      ? ancestorColumnWidth(fatherId, parentsOf, nodeMap, depth + 1, maxDepth, nextVisited, {
          preferAdoptive,
          path: `${path}F`,
          collapsedPaths: collapsedDuplicatePaths,
        })
      : 0
  const motherW =
    showMother && motherId
      ? ancestorColumnWidth(motherId, parentsOf, nodeMap, depth + 1, maxDepth, nextVisited, {
          preferAdoptive,
          path: `${path}M`,
          collapsedPaths: collapsedDuplicatePaths,
        })
      : 0

  const role: AvatarRole =
    depth === 1
      ? path === 'F'
        ? 'parent'
        : 'parentAlt'
      : depth === 2
        ? path.endsWith('F')
          ? 'grandparent'
          : 'grandparentAlt'
        : 'ancestor'
  const badgeRole = depth <= 2 ? role : 'ancestor'
  const label =
    depth === 1 && directParentBadgeOverride
      ? directParentBadgeOverride
      : getAncestorBadgeLabel(path, person.gender, { isAdoptive: Boolean(isAdoptiveLineage) })

  // 비소유 노드(다른 계정 등록)는 상세를 열 수 없음 → 클릭 비활성 + dim
  const openable = person.isOwned !== false
  const clickable = Boolean(onPersonClick && person.id) && openable
  const handleClick = () => person.id && onPersonClick?.(person.id)
  const personAsNode = ftPersonToNodePerson(person)
  const tooltip = buildPersonTooltip(person)
  const siblings = siblingsByPersonId?.get(person.id) ?? []
  const displayName = getPersonDisplayName(person, true)
  const ancFlagOverride = familyTreePersonFlag(person)

  return (
    <AncColumnDiv>
      {showParents && (
        <>
          <AncParentsGrid>
            {showFather && fatherId && (
              <AncestorColumn
                personId={fatherId}
                path={path + 'F'}
                nodeMap={nodeMap}
                parentsOf={parentsOf}
                maxDepth={maxDepth}
                visited={nextVisited}
                siblingsByPersonId={siblingsByPersonId}
                onPersonClick={onPersonClick}
                onOpenSiblings={onOpenSiblings}
                preferAdoptive={preferAdoptive}
                isAdoptiveLineage={Boolean(isAdoptiveLineage || isFatherStepAdoptive)}
                collapsedDuplicatePaths={collapsedDuplicatePaths}
                secondaryDuplicatePaths={secondaryDuplicatePaths}
                onToggleDuplicatePath={onToggleDuplicatePath}
              />
            )}
            {showMother && motherId && (
              <AncestorColumn
                personId={motherId}
                path={path + 'M'}
                nodeMap={nodeMap}
                parentsOf={parentsOf}
                maxDepth={maxDepth}
                visited={nextVisited}
                siblingsByPersonId={siblingsByPersonId}
                onPersonClick={onPersonClick}
                onOpenSiblings={onOpenSiblings}
                preferAdoptive={preferAdoptive}
                isAdoptiveLineage={Boolean(isAdoptiveLineage || isMotherStepAdoptive)}
                collapsedDuplicatePaths={collapsedDuplicatePaths}
                secondaryDuplicatePaths={secondaryDuplicatePaths}
                onToggleDuplicatePath={onToggleDuplicatePath}
              />
            )}
          </AncParentsGrid>
          <AncForkTrack>
            {hasBothParents ? (
              <ForkFromTwoParentsMeasured leftW={fatherW} gap={ANC_PARENTS_GAP} rightW={motherW} />
            ) : (
              <ForkFromOneParent />
            )}
          </AncForkTrack>
        </>
      )}
      <DirectParentCardWrap>
      <GeoNode
        data-person-card-id={person.id || undefined}
        $role={role}
        $monarch={Boolean(person.regnalName)}
        $clickable={clickable}
        $dimmed={!openable}
        $highlighted={visualState.isDuplicateHighlighted}
        $searchMatched={visualState.isSearchMatched}
        $searchTarget={visualState.isSearchActiveTarget}
        $monarchMuted={visualState.isMonarchMuted}
        onMouseEnter={visualState.onDuplicateMouseEnter}
        onMouseLeave={visualState.onDuplicateMouseLeave}
        title={openable ? tooltip : '다른 계정이 등록한 인물이라 상세를 열 수 없습니다'}
        {...(clickable
          ? {
              role: 'button' as const,
              tabIndex: 0,
              onClick: handleClick,
              onKeyDown: (event: ReactKeyboardEvent) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  handleClick()
                }
              },
            }
          : {})}
      >
        <CardTopLeftBadges dimmed={!openable}>
          {visualState.isDuplicatePerson &&
            (secondaryDuplicatePaths?.has(path) &&
            hasAvailableUpperAncestors &&
            onToggleDuplicatePath ? (
              <DuplicateAncestorBtn
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleDuplicatePath(path)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.stopPropagation()
                  }
                }}
                aria-label={`${displayName} 동일 조상 윗세대 ${isDuplicateCollapsed ? '펼치기' : '접기'}`}
                title={
                  isDuplicateCollapsed
                    ? '다른 가지에 이미 표시된 동일 조상입니다. 클릭하면 윗세대를 펼칩니다.'
                    : '동일 조상 윗세대 접기'
                }
              >
                ⧉ 동일 조상 {isDuplicateCollapsed ? '▸' : '▾'}
              </DuplicateAncestorBtn>
            ) : (
              <DuplicateAncestorBadge title="복수 가계 경로에 동시에 등장하는 동일 조상입니다">
                ⧉ 동일 조상
              </DuplicateAncestorBadge>
            ))}
          {siblings.length > 0 && onOpenSiblings && (
            <AncestorSiblingChip
              type="button"
              onClick={(ev) => {
                ev.stopPropagation()
                onOpenSiblings(person, siblings)
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation()
              }}
              aria-label={`${displayName}의 형제 ${siblings.length}명 보기`}
              title={`${displayName}의 형제 ${siblings.length}명`}
            >
              형제 {siblings.length}
            </AncestorSiblingChip>
          )}
        </CardTopLeftBadges>
        <CardTopRightActions
          personId={person.id}
          personName={displayName}
          openable={openable}
          onUnlink={depth === 1 ? onUnlinkDirectParent : undefined}
          unlinkLabel={`${label} 연결 해제`}
        />
        <GeoThumbnail
          person={personAsNode}
          role={role}
          flagOverride={ancFlagOverride}
        />
        <NodeNameBlock person={personAsNode} />
        <NodeBadge $role={badgeRole}>{label}</NodeBadge>
        <CardHoverInfo person={person} />
      </GeoNode>
      {depth === 1 && missingCoParentAction && (
        <MissingCoParentGhostBtn
          type="button"
          $side={missingCoParentAction.side}
          onClick={missingCoParentAction.onClick}
        >
          + {missingCoParentAction.label}
        </MissingCoParentGhostBtn>
      )}
      </DirectParentCardWrap>
    </AncColumnDiv>
  )
}

/**
 * AncColumnDiv: 한 조상과 그 위 세대 묶음 컨테이너
 * - flex: 0 0 auto → 균등분할(1 1 0) 대신 콘텐츠(서브트리) 실측 폭으로 shrink.
 *   비대칭 서브트리에서 커넥터가 카드 중심을 벗어나던 드리프트를 제거한다.
 * - min-width: NODE_W → 카드 폭 보장
 */
const AncColumnDiv = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 0 0 auto;
  min-width: ${NODE_W}px;
`

/**
 * AncParentsGrid: 부/모 AncestorColumn을 실측 폭으로 나란히 (gap = ANC_PARENTS_GAP).
 * align-items: flex-end — 한쪽 가지에 윗 세대 데이터가 없으면(컬럼이 짧으면)
 * 짧은 쪽 카드가 위로 떠서 형제 가지의 윗 세대와 같은 행에 그려지는 문제를 방지.
 */
const AncParentsGrid = styled.div`
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  gap: ${ANC_PARENTS_GAP}px;
`

/** AncForkTrack: AncestorColumn 안에서 부모→자식 연결선 영역 */
const AncForkTrack = styled.div`
  width: 100%;
  height: 52px;
  margin: 4px 0 0;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(140, 140, 140, 0.5)' : 'rgba(120,113,108,0.55)'};
`

const DirectParentCardWrap = styled.div`
  position: relative;
  display: inline-flex;
`

const MissingCoParentGhostBtn = styled.button<{ $side: 'left' | 'right' }>`
  position: absolute;
  top: 50%;
  ${({ $side }) => ($side === 'left' ? 'right: calc(100% + 14px);' : 'left: calc(100% + 14px);')}
  transform: translateY(-50%);
  padding: 6px 11px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 8px;
  white-space: nowrap;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: 1px dashed ${({ theme }) => theme.colors.border.medium};
  transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.text.secondary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.03)'};
  }
`

const AncestorSiblingChip = styled.button`
  padding: 2px 6px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  border-radius: 999px;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(128, 128, 128, 0.10)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(128, 128, 128, 0.26)'};
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  transition: background 0.15s ease, color 0.15s ease;
  white-space: nowrap;
  &:hover,
  &:focus-within,
  &:active {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.18)' : 'rgba(128, 128, 128, 0.18)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.secondary};
    outline-offset: 2px;
  }
`

const DuplicateAncestorBtn = styled.button`
  padding: 2px 6px;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.01em;
  border-radius: 999px;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(244, 63, 94, 0.22)' : 'rgba(225, 29, 72, 0.10)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fda4af' : '#be123c')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(251, 113, 133, 0.42)' : 'rgba(225, 29, 72, 0.28)'};
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  white-space: nowrap;
  transition: background 0.15s ease;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(244, 63, 94, 0.34)' : 'rgba(225, 29, 72, 0.16)'};
  }
`

const DuplicateAncestorBadge = styled.span`
  padding: 2px 6px;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.01em;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(244, 63, 94, 0.16)' : 'rgba(225, 29, 72, 0.08)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fda4af' : '#be123c')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(251, 113, 133, 0.34)' : 'rgba(225, 29, 72, 0.24)'};
  white-space: nowrap;
  cursor: help;
`
