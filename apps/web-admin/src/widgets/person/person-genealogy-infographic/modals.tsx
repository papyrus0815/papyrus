import { useContext, useId, type ReactNode } from 'react'
import styled from 'styled-components'

import type { FamilyTreePerson } from '@/shared/api/persons-family-tree'
import {
  MARRIAGE_END_REASON_LABELS,
  resolvePerspectiveMarriageRankLabel,
} from '@/shared/lib/marriage-rank-labels'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { Modal, ModalBody } from '@/shared/ui/modal'

import { NODE_W } from './constants'
import { DescendantNode, NodePersonCompactCard, SiblingCompactNode } from './card'
import { FamilyTreeLookupContext } from './context'
import {
  classifySiblingKinship,
  partitionSiblingsByKinship,
  siblingKinshipAriaLabel,
  siblingKinshipBadgeLabel,
  withSiblingKinshipMeta,
  type SiblingKinshipResult,
  type SiblingParentFks,
} from './family-tree-derive'
import { otherParentIdOf } from './geometry'
import type { ChildPerson, NodePerson } from './types'

/**
 * 형제 모달 공통 본체 — 공용 <Modal> 토대(Esc·스크롤락·포커스 트랩·aria는
 * useModalBehavior 담당, 직접 구현 금지 mandate) + 판별 레인 파티션.
 *
 * 레인은 구분이 실제로 존재할 때(2개 이상)만 헤더를 그린다 — 전원 친형제/전원
 * 미상이면 기존 flat 그리드 그대로(헤더 노이즈 방지). anchorParents가 없으면
 * 판별 없이 flat(무수식 '형제')으로 렌더한다.
 */
function SiblingsLaneModal<T extends SiblingParentFks & { id?: string }>({
  title,
  anchorParents,
  siblings,
  truncated,
  onClose,
  renderCard,
}: {
  title: ReactNode
  anchorParents?: SiblingParentFks | null
  siblings: T[]
  /** BFS take 절단 존재 — 레인 카운트가 표시분 기준임을 헤더에 한정 고지 */
  truncated?: boolean
  onClose: () => void
  renderCard: (sibling: T, kinship: SiblingKinshipResult | null) => ReactNode
}) {
  const nodeMap = useContext(FamilyTreeLookupContext)
  const resolvedNodeMap = nodeMap.size > 0 ? nodeMap : null
  const laneIdBase = useId()
  const lanes = anchorParents
    ? partitionSiblingsByKinship(anchorParents, siblings, resolvedNodeMap)
    : null
  const showLanes = lanes != null && lanes.length > 1
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      subtitle={truncated ? '인원이 많아 일부만 표시 — 구분·인원수는 표시된 형제 기준' : undefined}
      size="wide"
      maxHeight="80vh"
    >
      <SiblingsModalScroll>
        {showLanes ? (
          lanes.map((lane) => (
            // aria-labelledby로 레인 제목 요소를 참조 — aria-label 병기 시 SR 이중 낭독 방지
            <LaneSection key={lane.key} role="group" aria-labelledby={`${laneIdBase}-${lane.key}`}>
              <LaneHeader>
                <LaneTitle id={`${laneIdBase}-${lane.key}`} $kind={lane.kind}>
                  {lane.title}
                </LaneTitle>
                <LaneCount>{lane.siblings.length}명</LaneCount>
              </LaneHeader>
              <SiblingsModalGrid>
                {lane.siblings.map((sib, idx) => (
                  <CardSlot key={sib.id ?? `${lane.key}-${idx}`}>
                    {renderCard(sib, anchorParents ? classifySiblingKinship(anchorParents, sib) : null)}
                  </CardSlot>
                ))}
              </SiblingsModalGrid>
            </LaneSection>
          ))
        ) : (
          <SiblingsModalGrid>
            {siblings.map((sib, idx) => (
              <CardSlot key={sib.id ?? `sib-${idx}`}>
                {renderCard(sib, anchorParents ? classifySiblingKinship(anchorParents, sib) : null)}
              </CardSlot>
            ))}
          </SiblingsModalGrid>
        )}
      </SiblingsModalScroll>
    </Modal>
  )
}

/**
 * "외 N명 더 보기" 칩 클릭 시 전체 형제를 출생연도순으로 표시 (ego 형제).
 * anchorParents: 판별 기준(ego)의 부모 FK — 없으면 판별 없이 무수식 '형제'.
 */
export function SiblingsListModal({
  siblings,
  anchorParents,
  truncated,
  onClose,
  onPersonClick,
  onUnlinkSibling,
}: {
  siblings: NodePerson[]
  anchorParents?: SiblingParentFks | null
  truncated?: boolean
  onClose: () => void
  onPersonClick?: (id: string) => void
  onUnlinkSibling?: (sibling: NodePerson) => void
}) {
  const nodeMap = useContext(FamilyTreeLookupContext)
  const resolvedNodeMap = nodeMap.size > 0 ? nodeMap : null
  return (
    <SiblingsLaneModal
      title={<>형제자매 — {siblings.length}명</>}
      anchorParents={anchorParents}
      siblings={siblings}
      truncated={truncated}
      onClose={onClose}
      renderCard={(sib, kinship) => (
        <SiblingCompactNode
          person={kinship ? withSiblingKinshipMeta(sib, kinship, resolvedNodeMap) : sib}
          badge={kinship ? siblingKinshipBadgeLabel(kinship) : undefined}
          badgeAriaLabel={kinship ? siblingKinshipAriaLabel(kinship) : undefined}
          onPersonClick={(id) => {
            onClose()
            onPersonClick?.(id)
          }}
          onUnlink={
            onUnlinkSibling && sib.id
              ? () => {
                  onUnlinkSibling(sib)
                }
              : undefined
          }
        />
      )}
    />
  )
}

/**
 * 조상 카드 옆 "형제 N" 칩 클릭 시 — 그 인물의 형제 전원.
 * 판별 기준(anchor)은 모달의 주인공 조상 본인 — per-anchor 구조 그대로.
 */
export function AncestorSiblingsModal({
  person,
  siblings,
  truncated,
  onClose,
  onPersonClick,
}: {
  person: FamilyTreePerson
  siblings: FamilyTreePerson[]
  truncated?: boolean
  onClose: () => void
  onPersonClick?: (id: string) => void
}) {
  const nodeMap = useContext(FamilyTreeLookupContext)
  const resolvedNodeMap = nodeMap.size > 0 ? nodeMap : null
  const subjectName = getPersonDisplayName(person, true)
  return (
    <SiblingsLaneModal
      title={<>{subjectName}의 형제자매 — {siblings.length}명</>}
      anchorParents={person}
      siblings={siblings}
      truncated={truncated}
      onClose={onClose}
      renderCard={(sib, kinship) => (
        <DescendantNode
          person={kinship ? withSiblingKinshipMeta(sib, kinship, resolvedNodeMap) : sib}
          badge={kinship ? siblingKinshipBadgeLabel(kinship) : '형제'}
          badgeAriaLabel={kinship ? siblingKinshipAriaLabel(kinship) : undefined}
          onPersonClick={(id) => {
            onClose()
            onPersonClick?.(id)
          }}
        />
      )}
    />
  )
}

/**
 * 자녀에게 다중 배우자가 있을 때('다른 배우자 +N명 ▸' 클릭) 전체 배우자와
 * 각 배우자 소생 손자녀를 한눈에 확인·이동할 수 있는 모달.
 */
export function ChildSpousesModal({
  child,
  spouses,
  grandchildren,
  onClose,
  onPersonClick,
}: {
  child: ChildPerson
  spouses: NodePerson[]
  grandchildren: FamilyTreePerson[]
  onClose: () => void
  onPersonClick?: (personId: string) => void
}) {
  const childName = getPersonDisplayName(child, true)
  const formatModalSpouseBadge = (spouseItem: NodePerson, index: number) => {
    const base = spouses.length > 1 ? `배우자 ${index + 1}` : '배우자'
    const rankLabel = resolvePerspectiveMarriageRankLabel({
      marriageRank: spouseItem.marriageRank,
      rankHolderId: spouseItem.rankHolderId,
      viewerPersonId: child.id ?? null,
      viewerGender: child.gender ?? null,
      spouseId: spouseItem.id ?? null,
      spouseGender: spouseItem.gender ?? null,
    })
    const endReasonLabel = spouseItem.marriageEndReason
      ? MARRIAGE_END_REASON_LABELS[spouseItem.marriageEndReason] ?? null
      : null
    const periodLabel =
      spouseItem.marriageStartYear != null || spouseItem.marriageEndYear != null
        ? `${spouseItem.marriageStartYear ?? '?'}~${spouseItem.marriageEndYear ?? ''}`
        : null
    const parts = [rankLabel, endReasonLabel, periodLabel].filter(Boolean)
    const withMeta = parts.length > 0 ? `${base} · ${parts.join(' · ')}` : base
    return spouseItem.inferred ? `${withMeta} (추정)` : withMeta
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={<>{childName}의 배우자 — {spouses.length}명</>}
      subtitle="배우자 카드를 클릭하면 해당 인물 상세로 이동합니다."
      size="wide"
      maxHeight="80vh"
    >
      <SiblingsModalScroll>
        <ChildSpousesGrid>
          {spouses.map((spouseItem, spouseIndex) => {
            const sharedGrandchildren =
              child.id && spouseItem.id
                ? grandchildren.filter(
                    (grandItem) => otherParentIdOf(grandItem, child.id!) === spouseItem.id,
                  )
                : []
            return (
              <ChildSpouseModalCell key={spouseItem.id ?? `child-sp-${spouseIndex}`}>
                <NodePersonCompactCard
                  person={spouseItem}
                  role="spouse"
                  badge={formatModalSpouseBadge(spouseItem, spouseIndex)}
                  onPersonClick={
                    onPersonClick
                      ? (targetId) => {
                          onClose()
                          onPersonClick(targetId)
                        }
                      : undefined
                  }
                />
                {sharedGrandchildren.length > 0 ? (
                  <SharedGrandchildrenBox>
                    <SharedGrandchildrenLabel>
                      소생 손자녀 {sharedGrandchildren.length}명
                    </SharedGrandchildrenLabel>
                    <SharedGrandchildrenChips>
                      {sharedGrandchildren.map((grandItem) => {
                        const grandName = getPersonDisplayName(grandItem, true)
                        const canOpenGrand =
                          Boolean(onPersonClick && grandItem.id) && grandItem.isOwned !== false
                        return (
                          <SharedGrandchildChip
                            key={grandItem.id}
                            type="button"
                            disabled={!canOpenGrand}
                            onClick={() => {
                              if (!grandItem.id || !onPersonClick) return
                              onClose()
                              onPersonClick(grandItem.id)
                            }}
                          >
                            {grandName}
                          </SharedGrandchildChip>
                        )
                      })}
                    </SharedGrandchildrenChips>
                  </SharedGrandchildrenBox>
                ) : (
                  <SharedGrandchildrenEmpty>기록된 소생 손자녀 없음</SharedGrandchildrenEmpty>
                )}
              </ChildSpouseModalCell>
            )
          })}
        </ChildSpousesGrid>
      </SiblingsModalScroll>
    </Modal>
  )
}

/** 공용 ModalBody(flex:1·min-height:0·overflow·scrollbarMixin) 재사용 — 간격만 오버라이드 */
const SiblingsModalScroll = styled(ModalBody)`
  gap: 20px;
  padding: 18px;
`

const LaneSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const LaneHeader = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

/* h3 — 다이얼로그 제목(h2) 바로 아래 레벨(헤딩 건너뜀 방지). 크기는 스타일이 지정. */
const LaneTitle = styled.h3<{ $kind: string }>`
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme, $kind }) =>
    $kind === 'undetermined' ? theme.colors.text.secondary : theme.colors.text.primary};
`

const LaneCount = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const SiblingsModalGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(${NODE_W}px, 1fr));
  gap: 16px;
  justify-items: center;
`

/** 카드 하단 모서리 칩(InMarriageMark 등)이 그리드 행 경계에 잘리지 않게 여유 */
const CardSlot = styled.div`
  padding-bottom: 8px;
`

const ChildSpousesGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(${NODE_W + 24}px, 1fr));
  gap: 18px;
  justify-items: center;
`

const ChildSpouseModalCell = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
`

const SharedGrandchildrenBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  max-width: 220px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : theme.colors.background.secondary};
`

const SharedGrandchildrenLabel = styled.span`
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const SharedGrandchildrenChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
`

const SharedGrandchildChip = styled.button`
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 999px;
  cursor: pointer;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  transition: border-color 0.15s ease;
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
`

const SharedGrandchildrenEmpty = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
