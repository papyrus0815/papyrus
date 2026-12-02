import { Fragment } from 'react'

import { FiBarChart2, FiExternalLink, FiPlus } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  ledgerAccent,
  ledgerHoverFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { type EventSide, type SideOutcome } from '@/shared/api/event-sides'
import { pathKeys } from '@/shared/router'
import { PopoverMenu, type PopoverMenuEntry } from '@/shared/ui/popover-menu'

import { InlineSelect, InlineText } from '../inline'
import { SIDE_OUTCOME_LABEL, SIDE_OUTCOME_OPTIONS } from '../side-outcome'
import { type SideHeaderStatPart } from './actors-infographic-board'
import {
  GroupCount,
  SideHead,
  SideHeadRight,
  SideHeadTitle,
  SideOutcomeTag,
  SideQuickAddBtn,
  SideSwatch,
} from './actors.styles'

interface SideColumnHeaderProps {
  side: EventSide | null
  label: string
  color?: string
  memberCount: number
  statParts?: ReadonlyArray<SideHeaderStatPart>
  readOnly?: boolean
  busy?: boolean
  quickAddLabel?: string
  onQuickAdd?: () => void
  onAddSideMetric?: () => void
  onShowMetrics?: () => void
  showOutcomeNote?: boolean
  showDescription?: boolean
  showFaction?: boolean
  groupOptions?: Array<{ value: string; label: string }>
  onOpenExtra?: (extraKey: 'outcomeNote' | 'description' | 'faction') => void
  onRename?: (nextName: string) => void
  onSetOutcome?: (patch: { outcome?: SideOutcome | null; outcomeNote?: string | null }) => void
  onDescribe?: (nextDescription: string) => void
  onLinkGroup?: (groupId: string | null) => void
  onImportGroupMembers?: () => void
  onCreateGroup?: () => void
  onRemoveSide?: () => void
}

export function SideColumnHeader({
  side,
  label,
  color,
  memberCount,
  statParts = [],
  readOnly = false,
  busy = false,
  quickAddLabel,
  onQuickAdd,
  onAddSideMetric,
  onShowMetrics,
  showOutcomeNote = false,
  showDescription = false,
  showFaction = false,
  groupOptions = [],
  onOpenExtra,
  onRename,
  onSetOutcome,
  onDescribe,
  onLinkGroup,
  onImportGroupMembers,
  onCreateGroup,
  onRemoveSide,
}: SideColumnHeaderProps) {
  if (!side) {
    return (
      <SideHead $color={color}>
        <SideHeadTitle>
          <span>{label}</span>
          <GroupCount>{memberCount}</GroupCount>
        </SideHeadTitle>
      </SideHead>
    )
  }

  const hasOutcomeNote = Boolean(side.outcomeNote?.trim()) || showOutcomeNote
  const hasDescription = Boolean(side.description?.trim()) || showDescription
  const hasFaction = Boolean(side.personGroupId) || showFaction

  const menuItems: PopoverMenuEntry[] = []
  if (!readOnly && onAddSideMetric) {
    menuItems.push({
      id: 'add-side-metric',
      label: '이 진영 수치 기록 · 추가 (병력·피해 등)',
      icon: <FiBarChart2 size={13} />,
      onSelect: () => onAddSideMetric(),
    })
  }
  if (!readOnly && onOpenExtra) {
    if (side.outcome && !hasOutcomeNote) {
      menuItems.push({
        id: 'add-outcome-note',
        label: '결과 단서 입력 (예: 전술적 승리)',
        onSelect: () => onOpenExtra('outcomeNote'),
      })
    }
    if (!hasDescription) {
      menuItems.push({
        id: 'add-description',
        label: '진영 설명 추가',
        onSelect: () => onOpenExtra('description'),
      })
    }
    if (!hasFaction) {
      menuItems.push({
        id: 'link-faction',
        label: '영구 계파·집단 연결',
        onSelect: () => onOpenExtra('faction'),
      })
    }
  }
  if (!readOnly && onRemoveSide) {
    if (menuItems.length > 0) {
      menuItems.push({ type: 'divider', id: 'div-remove-side' })
    }
    menuItems.push({
      id: 'remove-side',
      label: '이 진영 삭제',
      danger: true,
      onSelect: () => onRemoveSide(),
    })
  }

  const statInteractive = Boolean(onShowMetrics || (!readOnly && onAddSideMetric))

  return (
    <HeaderWrap>
      <SideHead $color={color}>
        <SideHeadTitle>
          {color && <SideSwatch $color={color} aria-hidden />}
          {!readOnly && onRename ? (
            <InlineNameWrap>
              <InlineText
                value={side.name}
                onSave={onRename}
                placeholder="진영 이름"
                label={`${side.name} 이름`}
                as="span"
              />
            </InlineNameWrap>
          ) : (
            <span>{side.name}</span>
          )}
          <GroupCount>{memberCount}</GroupCount>
          {readOnly && side.outcome && (
            <SideOutcomeTag $outcome={side.outcome} title={side.outcomeNote ?? undefined}>
              {SIDE_OUTCOME_LABEL[side.outcome]}
            </SideOutcomeTag>
          )}
        </SideHeadTitle>

        {!readOnly && (
          <SideHeadRight>
            {onSetOutcome && (
              <OutcomeField $outcome={side.outcome} aria-label={`${side.name} 결과`}>
                <InlineSelect
                  value={side.outcome ?? ''}
                  options={SIDE_OUTCOME_OPTIONS}
                  onSave={(nextValue) =>
                    onSetOutcome({ outcome: (nextValue || null) as SideOutcome | null })
                  }
                  placeholder="결과 미정"
                  label={`${side.name} 결과`}
                />
              </OutcomeField>
            )}
            {onQuickAdd && quickAddLabel && (
              <SideQuickAddBtn type="button" onClick={onQuickAdd} disabled={busy}>
                <FiPlus size={11} aria-hidden />
                {quickAddLabel}
              </SideQuickAddBtn>
            )}
            {menuItems.length > 0 && (
              <PopoverMenu
                size="sm"
                align="right"
                items={menuItems}
                ariaLabel={`${side.name} 관리 메뉴`}
                title="진영 수치 · 설명 · 계파 연결 · 진영 삭제"
              />
            )}
          </SideHeadRight>
        )}
      </SideHead>

      {statParts.length > 0 && (
        <SideStatLine>
          {statInteractive ? (
            <SideStatBtn
              type="button"
              onClick={() => {
                if (!readOnly && onAddSideMetric) onAddSideMetric()
                else if (onShowMetrics) onShowMetrics()
              }}
              title={
                !readOnly && onAddSideMetric
                  ? `${side.name} 수치 기록 · 추가`
                  : '수치 상세 비교로 이동'
              }
            >
              {statParts.map((part, index) => (
                <Fragment key={part.label}>
                  {index > 0 && <StatDot aria-hidden>·</StatDot>}
                  <span>{part.label}</span>
                  <strong>{part.value}</strong>
                  {part.subNote && <span className="sub-note">({part.subNote})</span>}
                </Fragment>
              ))}
            </SideStatBtn>
          ) : (
            <SideStatStatic>
              {statParts.map((part, index) => (
                <Fragment key={part.label}>
                  {index > 0 && <StatDot aria-hidden>·</StatDot>}
                  <span>{part.label}</span>
                  <strong>{part.value}</strong>
                  {part.subNote && <span className="sub-note">({part.subNote})</span>}
                </Fragment>
              ))}
            </SideStatStatic>
          )}
        </SideStatLine>
      )}

      {side.outcome && (readOnly ? Boolean(side.outcomeNote?.trim()) : hasOutcomeNote) && (
        <MetaSubRow>
          {readOnly || !onSetOutcome ? (
            <span>{side.outcomeNote}</span>
          ) : (
            <InlineText
              value={side.outcomeNote ?? ''}
              onSave={(nextText) => onSetOutcome({ outcomeNote: nextText.trim() || null })}
              placeholder="결과 단서 추가 — 예: 전략적 승리, 전술적 패배"
              label={`${side.name} 결과 단서`}
              as="span"
            />
          )}
        </MetaSubRow>
      )}

      {hasFaction && (
        <FactionRow aria-label={`${side.name} 영구 계파 연결`}>
          {side.personGroupId ? (
            <>
              <FactionLink
                to={pathKeys.personGroupDetail(side.personGroupId)}
                title="영구 등록된 집단·계파 상세 보기"
              >
                계파: {side.personGroup?.name ?? side.name} <FiExternalLink size={11} />
              </FactionLink>
              {!readOnly && onImportGroupMembers && (
                <TinyTextBtn type="button" onClick={onImportGroupMembers}>
                  소속 인물 불러오기
                </TinyTextBtn>
              )}
              {!readOnly && onLinkGroup && (
                <TinyTextBtn type="button" onClick={() => onLinkGroup(null)}>
                  연결 해제
                </TinyTextBtn>
              )}
            </>
          ) : (
            !readOnly && (
              <>
                {groupOptions.length > 0 && onLinkGroup && (
                  <InlineSelect
                    value=""
                    options={groupOptions}
                    onSave={(groupId) => onLinkGroup(groupId || null)}
                    placeholder="기존 계파·집단 선택"
                    label={`${side.name}에 연결할 영구 집단·계파`}
                  />
                )}
                {onCreateGroup && (
                  <TinyTextBtn type="button" onClick={onCreateGroup}>
                    + 새 영구 계파 등록
                  </TinyTextBtn>
                )}
              </>
            )
          )}
        </FactionRow>
      )}

      {(readOnly ? Boolean(side.description?.trim()) : hasDescription) && (
        <MetaSubRow>
          {readOnly || !onDescribe ? (
            <span>{side.description}</span>
          ) : (
            <InlineText
              value={side.description ?? ''}
              onSave={onDescribe}
              placeholder="이 진영의 성격이나 목표를 한두 문장으로 기록"
              label={`${side.name} 설명`}
              multiline
              multilineEnter
            />
          )}
        </MetaSubRow>
      )}
    </HeaderWrap>
  )
}

const HeaderWrap = styled.div`
  display: flex;
  flex-direction: column;
`

const InlineNameWrap = styled.span`
  display: inline-flex;
  align-items: center;
  min-width: 0;
  font-size: 16.5px;
  font-weight: 800;
  letter-spacing: -0.018em;
`

const OutcomeField = styled.span<{ $outcome?: SideOutcome | null }>`
  display: inline-flex;
  align-items: center;
  padding: ${({ $outcome }) => ($outcome ? '1px 8px' : '0')};
  border-radius: ${RADIUS.PILL};
  font-size: 11.5px;
  font-weight: ${({ $outcome }) => ($outcome ? 750 : 500)};
  background: ${({ $outcome, theme }) =>
    $outcome === 'VICTORY'
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.2)'
        : 'rgba(16, 185, 129, 0.12)'
      : $outcome === 'DEFEAT'
        ? theme.mode === 'dark'
          ? 'rgba(244, 63, 94, 0.2)'
          : 'rgba(244, 63, 94, 0.11)'
        : $outcome
          ? theme.mode === 'dark'
            ? 'rgba(245, 158, 11, 0.18)'
            : 'rgba(245, 158, 11, 0.12)'
          : 'transparent'};
  color: ${({ $outcome, theme }) =>
    $outcome === 'VICTORY'
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : $outcome === 'DEFEAT'
        ? theme.mode === 'dark'
          ? '#fb7185'
          : '#be123c'
        : $outcome
          ? theme.mode === 'dark'
            ? '#fcd34d'
            : '#b45309'
          : metaText({ theme })};
`

const MetaSubRow = styled.div`
  padding: 2px 2px 4px;
  font-size: 12px;
  line-height: 1.5;
  color: ${metaText};
`

const FactionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 2px 2px 4px;
  font-size: 12px;
`

const FactionLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 650;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`

const TinyTextBtn = styled.button`
  padding: 2px 7px;
  border-radius: ${RADIUS.XS};
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const SideStatLine = styled.div`
  padding: 0 0 6px 17px;
  min-width: 0;
`

const sideStatTextStyles = `
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 5px;
  font-size: 12px;
  line-height: 1.45;
`

const SideStatStatic = styled.div`
  ${sideStatTextStyles}
  color: ${metaText};

  strong {
    font-size: 12.5px;
    font-weight: 780;
    color: ${({ theme }) => theme.colors.text.primary};
    ${DIGIT_DISPLAY}
  }

  .sub-note {
    font-size: 11px;
    color: ${metaText};
  }
`

const SideStatBtn = styled.button`
  appearance: none;
  margin: 0 0 0 -4px;
  padding: 2px 6px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  ${sideStatTextStyles}
  color: ${metaText};

  strong {
    font-size: 12.5px;
    font-weight: 780;
    color: ${({ theme }) => theme.colors.text.primary};
    ${DIGIT_DISPLAY}
  }

  .sub-note {
    font-size: 11px;
    color: ${metaText};
  }

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const StatDot = styled.span`
  opacity: 0.45;
  padding: 0 2px;
`
