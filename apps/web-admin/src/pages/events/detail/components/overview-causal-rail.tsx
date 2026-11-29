import { FiArrowRight, FiGitCommit } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import { eventDomainDef } from '@/entities/event/model/event-domain'
import {
  DIGIT_DISPLAY,
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHoverFill,
  ledgerSubtleFill,
  withAlpha,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { formatDateRange } from '@/pages/events/utils/events.utils'
import {
  DIRECTED_RELATION_TYPES,
  EVENT_RELATION_LABELS,
  type EventRelationCounterpart,
  type EventRelationItem,
} from '@/shared/api/event-relations'
import { formatYearLabel } from '@/shared/lib/iso-date'
import { pathKeys } from '@/shared/router'

import { usePrefetchEventDetail } from '../use-event-detail'
import { compareEventStart } from './detail-network.lib'

interface OverviewCausalRailProps {
  currentTitle?: string
  relations: ReadonlyArray<EventRelationItem> | undefined
  onOpenAllRelations?: () => void
}

const PREVIEW_PER_SIDE = 2

function formatCounterpartDate(counterpart: EventRelationCounterpart): string | null {
  if (counterpart.startDate) {
    return formatDateRange(
      counterpart.startDate,
      undefined,
      counterpart.startDatePrecision ?? undefined,
    )
  }
  if (counterpart.startYear != null) {
    return formatYearLabel(
      counterpart.startEra === 'BC' ? -counterpart.startYear : counterpart.startYear,
    )
  }
  return null
}

/**
 * 개요 본문 끝 '인과 도미노 체인' — 가로 구분선 없이 도미노 카드 흐름으로
 * [앞선 도화선 사건] ──▶ [현재 사건] ──▶ [파생 결과 사건] 연쇄를 보여 준다.
 */
export function OverviewCausalRail({
  currentTitle,
  relations,
  onOpenAllRelations,
}: OverviewCausalRailProps) {
  const prefetchEvent = usePrefetchEventDetail()

  if (!relations || relations.length === 0) return null

  const directed = relations.filter((item) => DIRECTED_RELATION_TYPES.has(item.relationType))
  const causes = directed
    .filter((item) => item.direction === 'incoming')
    .sort((left, right) => compareEventStart(left.event.startDate, right.event.startDate))
  const effects = directed
    .filter((item) => item.direction === 'outgoing')
    .sort((left, right) => compareEventStart(left.event.startDate, right.event.startDate))

  if (causes.length === 0 && effects.length === 0) return null

  const shownCauses = causes.slice(0, PREVIEW_PER_SIDE)
  const shownEffects = effects.slice(0, PREVIEW_PER_SIDE)
  const totalCount = relations.length

  const renderDominoCard = (relation: EventRelationItem, side: 'cause' | 'effect') => {
    const dateLabel = formatCounterpartDate(relation.event)
    const typeName = EVENT_RELATION_LABELS[relation.relationType].name
    const cat = eventDomainDef(relation.event.domain)
    return (
      <DominoCard
        key={relation.id}
        to={pathKeys.events.detail(relation.event.id)}
        viewTransition
        $side={side}
        $accent={cat.color}
        $accentDark={cat.dark ?? cat.color}
        onMouseEnter={() => prefetchEvent(relation.event.id)}
        onFocus={() => prefetchEvent(relation.event.id)}
      >
        <CardMeta>
          <RelationPill>{typeName}</RelationPill>
          {dateLabel && <DateText>{dateLabel}</DateText>}
        </CardMeta>
        <CardTitleRow>
          <CardTitle>{relation.event.title}</CardTitle>
          <CardArrow aria-hidden>→</CardArrow>
        </CardTitleRow>
        {relation.description?.trim() && (
          <ReasonSnippet>{relation.description.trim()}</ReasonSnippet>
        )}
      </DominoCard>
    )
  }

  return (
    <ChainPod aria-label="인과 연쇄 흐름">
      <ChainHeader>
        <ChainHeading>
          <FiGitCommit size={13} aria-hidden />
          <span>역사적 인과 도미노</span>
        </ChainHeading>
        {onOpenAllRelations && (
          <AllRelationsBtn type="button" onClick={onOpenAllRelations}>
            연관 사건 전체 보기 ({totalCount})
          </AllRelationsBtn>
        )}
      </ChainHeader>

      <DominoStage $hasBoth={shownCauses.length > 0 && shownEffects.length > 0}>
        {shownCauses.length > 0 && (
          <StageColumn>
            <ColumnLabel>
              <span>이 사건을 부른 계기</span>
              {causes.length > shownCauses.length && (
                <MoreCount>+{causes.length - shownCauses.length}</MoreCount>
              )}
            </ColumnLabel>
            <CardStack>
              {shownCauses.map((rel) => renderDominoCard(rel, 'cause'))}
            </CardStack>
          </StageColumn>
        )}

        {shownCauses.length > 0 && shownEffects.length > 0 && (
          <CenterBridge aria-hidden>
            <BridgeArrow>
              <FiArrowRight size={14} />
            </BridgeArrow>
            {currentTitle && <CurrentAnchor title={currentTitle}>현재 사건</CurrentAnchor>}
            <BridgeArrow>
              <FiArrowRight size={14} />
            </BridgeArrow>
          </CenterBridge>
        )}

        {shownEffects.length > 0 && (
          <StageColumn>
            <ColumnLabel>
              <span>이 사건이 낳은 파생 전개</span>
              {effects.length > shownEffects.length && (
                <MoreCount>+{effects.length - shownEffects.length}</MoreCount>
              )}
            </ColumnLabel>
            <CardStack>
              {shownEffects.map((rel) => renderDominoCard(rel, 'effect'))}
            </CardStack>
          </StageColumn>
        )}
      </DominoStage>
    </ChainPod>
  )
}

const ChainPod = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};

  @container eventdetail (max-width: 639px) {
    padding: 14px;
  }
`

const ChainHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

const ChainHeading = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};

  svg {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const AllRelationsBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

const DominoStage = styled.div<{ $hasBoth: boolean }>`
  display: grid;
  grid-template-columns: ${({ $hasBoth }) =>
    $hasBoth ? 'minmax(0, 1fr) auto minmax(0, 1fr)' : 'minmax(0, 1fr)'};
  align-items: center;
  gap: 14px;

  @container eventdetail (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
`

const StageColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`

const ColumnLabel = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${metaText};
`

const MoreCount = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  color: ${metaText};
`

const CardStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const CenterBridge = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0 2px;

  @container eventdetail (max-width: 720px) {
    display: none;
  }
`

const BridgeArrow = styled.span`
  color: ${metaText};
  opacity: 0.65;
  display: inline-flex;
`

const CurrentAnchor = styled.span`
  padding: 3px 8px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 10.5px;
  font-weight: 800;
  white-space: nowrap;
`

const CardArrow = styled.span`
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
  color: ${metaText};
  opacity: 0.55;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.16s ease, color 0.16s ease;
`

const CardTitle = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.primary};
  transition: color 0.16s ease;
`

const DominoCard = styled(Link)<{
  $side: 'cause' | 'effect'
  $accent: string
  $accentDark: string
}>`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 13px 11px 15px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => theme.colors.background.primary};
  text-decoration: none;
  color: inherit;
  box-shadow: 0 1px 3px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.3 : 0.05)});
  transition:
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    background 0.16s ease,
    box-shadow 0.2s ease;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    top: 8px;
    bottom: 8px;
    width: 3px;
    border-radius: 0 2px 2px 0;
    background: ${({ theme, $accent, $accentDark }) =>
      withAlpha(theme.mode === 'dark' ? $accentDark : $accent, 0.75)};
  }

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    transform: translateY(-1.5px);
    box-shadow: 0 6px 16px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.42 : 0.09)});

    ${CardTitle} {
      color: ${({ theme }) => ledgerAccent(theme.mode)};
    }

    ${CardArrow} {
      opacity: 1;
      color: ${({ theme }) => ledgerAccent(theme.mode)};
      transform: translateX(3px);
    }
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
    ${CardArrow} {
      transition: none;
    }
    &:hover {
      transform: none;
    }
  }
`

const CardMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 11px;
`

const RelationPill = styled.span`
  padding: 1px 6px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const DateText = styled.span`
  ${DIGIT_DISPLAY}
  color: ${metaText};
`

const CardTitleRow = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
`

const ReasonSnippet = styled.p`
  margin: 1px 0 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`
