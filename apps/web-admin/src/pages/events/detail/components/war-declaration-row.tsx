/**
 * 개전 기록 한 줄 — '언제 · 누가 → 누구에게 · 왜'를 날짜 열과 글 열로 읽는다.
 *
 * 예전엔 선전포고 하나가 배지·날짜·알약 두 개·단추 두 개·'개전 명분:'·'결정·선포:'로 흩어져 있었고,
 * 같은 상대국과 같은 종전일이 나라 수만큼 되풀이됐다. 나라 이름만 굵게 두고 나머지는 글로 잇는다.
 * 모든 줄의 끝(종전일·종결 방식)이 같으면 목록 아래에서 한 번만 말한다(sharedEndingOf).
 */
import { type ReactNode } from 'react'

import { FiArrowRight, FiArrowUpRight, FiEdit2 } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import { ledgerAccent, RADIUS } from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import {
  formatWarDeclarationDate,
  formatWarDeclarationEndDate,
  formatWarDeclarationSeveranceDate,
  WAR_DECLARATION_KIND_LABELS,
  type WarDeclarationKind,
  WAR_TERMINATION_KIND_LABELS,
  type WarTerminationKind,
} from '@/shared/api/war-declaration'
import { pathKeys } from '@/shared/router'

import { type EventDetailWarDeclaration } from '../use-event-detail'

/** 사건 상세의 세 목록(이 사건의 · 이 전쟁의 · 최후통첩 뒤의 개전)이 함께 쓰는 모양 — 목록마다 실리는 칸이 다르다 */
export type WarDeclarationRowData = Partial<EventDetailWarDeclaration> &
  Pick<
    EventDetailWarDeclaration,
    | 'id'
    | 'kind'
    | 'casusBelli'
    | 'declaringCountryId'
    | 'declaringHistoricalCountryId'
    | 'declaringCountryName'
    | 'declaringFlagEmoji'
    | 'targetCountryId'
    | 'targetHistoricalCountryId'
    | 'targetCountryName'
    | 'targetFlagEmoji'
  > & {
    narrativeEventId?: string | null
    narrativeEventTitle?: string | null
  }

function terminationLabelOf(declaration: WarDeclarationRowData): string | null {
  if (!declaration.terminationKind) return null
  return (
    WAR_TERMINATION_KIND_LABELS[declaration.terminationKind as WarTerminationKind] ??
    declaration.terminationKind
  )
}

export interface SharedEnding {
  dateLabel: string | null
  kindLabel: string | null
}

/** 두 줄 이상이 모두 같은 날 같은 방식으로 끝났으면 그 끝 — 아니면 null(줄마다 제 끝을 적는다) */
export function sharedEndingOf(
  declarations: ReadonlyArray<WarDeclarationRowData>,
): SharedEnding | null {
  if (declarations.length < 2) return null
  /* 강화조약이 걸린 줄은 그 조약으로 가는 길이 줄마다 있어야 한다 */
  if (declarations.some((declaration) => declaration.peaceTreaty)) return null
  const [first, ...rest] = declarations
  const dateLabel = formatWarDeclarationEndDate(first)
  const kindLabel = terminationLabelOf(first)
  if (!dateLabel && !kindLabel) return null
  const same = rest.every(
    (declaration) =>
      formatWarDeclarationEndDate(declaration) === dateLabel &&
      terminationLabelOf(declaration) === kindLabel,
  )
  return same ? { dateLabel, kindLabel } : null
}

/** '1856.03.30에 끝남 · 강화·평화 조약' — 아직 이어지는 전쟁(날짜 없음)은 종결 방식만 */
function EndingText({ dateLabel, kindLabel }: SharedEnding) {
  return (
    <span>
      {dateLabel ? (
        <>
          <strong>{dateLabel}</strong>에 끝남
        </>
      ) : null}
      {dateLabel && kindLabel ? ' · ' : null}
      {kindLabel}
    </span>
  )
}

interface WarDeclarationRowProps {
  declaration: WarDeclarationRowData
  onCountryClick: (countryId: string) => void
  /** 끝을 목록 아래에서 한 번에 말할 때 — 이 줄에선 뺀다 */
  hideEnding?: boolean
  /** 지금 보고 있는 사건이나 바로 위 사건 — 자기 자신으로 가는 링크를 만들지 않는다 */
  hiddenEventIds?: ReadonlyArray<string | null | undefined>
  onEdit?: () => void
  editLoading?: boolean
}

export function WarDeclarationRow({
  declaration,
  onCountryClick,
  hideEnding = false,
  hiddenEventIds = [],
  onEdit,
  editLoading = false,
}: WarDeclarationRowProps) {
  const declaringId = declaration.declaringHistoricalCountryId ?? declaration.declaringCountryId
  const targetId = declaration.targetHistoricalCountryId ?? declaration.targetCountryId
  const kindLabel =
    WAR_DECLARATION_KIND_LABELS[declaration.kind as WarDeclarationKind] ?? declaration.kind
  const endLabel = hideEnding ? null : formatWarDeclarationEndDate(declaration)
  const terminationLabel = hideEnding ? null : terminationLabelOf(declaration)
  const severanceLabel = formatWarDeclarationSeveranceDate(declaration)

  const facts: Array<{ key: string; node: ReactNode }> = []
  if (declaration.decidedByPerson)
    facts.push({
      key: 'person',
      node: (
        <span>
          <strong>{declaration.decidedByPerson.displayName}</strong>
          {declaration.decidedByTenureTitle ? ` ${declaration.decidedByTenureTitle}` : ''} 결정
        </span>
      ),
    })
  if (declaration.cabinet?.name)
    facts.push({ key: 'cabinet', node: <span>{declaration.cabinet.name}</span> })
  if (declaration.approvedChamber)
    facts.push({
      key: 'chamber',
      node: (
        <span>
          <strong>{declaration.approvedChamber.name}</strong> 의결
          {declaration.yeas != null && declaration.nays != null
            ? ` ${declaration.yeas} 대 ${declaration.nays}${
                declaration.abstentions != null ? ` · 기권 ${declaration.abstentions}` : ''
              }`
            : ''}
        </span>
      ),
    })
  if (severanceLabel)
    facts.push({ key: 'severance', node: <span>{severanceLabel} 먼저 국교를 끊음</span> })

  const pushEvent = (key: string, prefix: string, target?: { id: string; title: string } | null) => {
    if (!target || hiddenEventIds.includes(target.id)) return
    facts.push({
      key,
      node: (
        <FactLink to={pathKeys.events.detail(target.id)}>
          <span>{prefix}</span> {target.title}
        </FactLink>
      ),
    })
  }
  pushEvent('ultimatum', '앞선 최후통첩', declaration.ultimatumEvent)
  pushEvent(
    'narrative',
    '자세히',
    declaration.narrativeEventId && declaration.narrativeEventTitle
      ? { id: declaration.narrativeEventId, title: declaration.narrativeEventTitle }
      : null,
  )
  pushEvent('war', '이어진 전쟁', declaration.warEvent)

  if (!hideEnding && declaration.peaceTreaty && declaringId)
    facts.push({
      key: 'treaty',
      node: (
        <FactLink
          to={`${pathKeys.countryTreaty(declaringId)}?treatyId=${encodeURIComponent(declaration.peaceTreaty.id)}`}
        >
          <span>끝맺은 조약</span> {declaration.peaceTreaty.name}
        </FactLink>
      ),
    })
  else if (terminationLabel || endLabel)
    facts.push({
      key: 'ending',
      node: <EndingText dateLabel={endLabel} kindLabel={terminationLabel} />,
    })

  return (
    <Row>
      <DateCell>{formatWarDeclarationDate(declaration)}</DateCell>
      <Body>
        <Parties>
          <PartyButton
            type="button"
            disabled={!declaringId}
            onClick={() => declaringId && onCountryClick(declaringId)}
          >
            {declaration.declaringFlagEmoji ? `${declaration.declaringFlagEmoji} ` : ''}
            {declaration.declaringCountryName}
          </PartyButton>
          <Arrow role="img" aria-label="이(가) 맞선 나라">
            <FiArrowRight size={14} />
          </Arrow>
          <PartyButton
            type="button"
            disabled={!targetId}
            onClick={() => targetId && onCountryClick(targetId)}
          >
            {declaration.targetFlagEmoji ? `${declaration.targetFlagEmoji} ` : ''}
            {declaration.targetCountryName}
          </PartyButton>
          <Kind>{kindLabel}</Kind>
        </Parties>
        {declaration.casusBelli ? <Reason>{declaration.casusBelli}</Reason> : null}
        {declaration.summary ? <Summary>{declaration.summary}</Summary> : null}
        {facts.length > 0 ? (
          <Facts>
            {facts.map((fact) => (
              <li key={fact.key}>{fact.node}</li>
            ))}
          </Facts>
        ) : null}
      </Body>
      <Tools>
        {declaringId ? (
          <ToolLink
            to={`${pathKeys.countryMilitary(declaringId)}?sub=declarations`}
            data-tip={`${declaration.declaringCountryName}의 개전 기록 모두 보기`}
            aria-label={`${declaration.declaringCountryName}의 개전 기록 모두 보기`}
          >
            <FiArrowUpRight size={15} aria-hidden />
          </ToolLink>
        ) : null}
        {onEdit ? (
          <ToolButton
            type="button"
            disabled={editLoading}
            onClick={onEdit}
            data-tip={editLoading ? '불러오는 중' : '고치기'}
            aria-label={`${declaration.declaringCountryName} 개전 기록 고치기`}
          >
            <FiEdit2 size={14} aria-hidden />
          </ToolButton>
        ) : null}
      </Tools>
    </Row>
  )
}

export function WarDeclarationEnding({ ending }: { ending: SharedEnding }) {
  return (
    <Ending>
      {ending.dateLabel ? '모두 ' : '모두 같은 끝 · '}
      <EndingText dateLabel={ending.dateLabel} kindLabel={ending.kindLabel} />
    </Ending>
  )
}

export const WarDeclarationList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 26px;
`

const DATE_COLUMN = '92px'

const Row = styled.article`
  display: grid;
  grid-template-columns: ${DATE_COLUMN} minmax(0, 1fr) auto;
  gap: 4px 16px;
  align-items: start;

  @container eventdetail (max-width: 639px) {
    grid-template-columns: minmax(0, 1fr) auto;
  }
`

const DateCell = styled.span`
  font-size: 13px;
  line-height: 24px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${metaText};

  @container eventdetail (max-width: 639px) {
    grid-column: 1;
  }
`

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;

  @container eventdetail (max-width: 639px) {
    grid-column: 1 / -1;
    grid-row: 2;
  }
`

const Parties = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-height: 24px;
`

const PartyButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 15.5px;
  line-height: 24px;
  font-weight: 700;
  letter-spacing: -0.01em;
  text-align: left;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  &:hover:not(:disabled) {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

const Arrow = styled.span`
  display: inline-flex;
  color: ${metaText};
`

const Kind = styled.span`
  margin-left: 2px;
  padding: 2px 9px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.05)'};
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Reason = styled.p`
  margin: 0;
  font-size: 14.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Summary = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Facts = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 2px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.6;
  color: ${metaText};

  strong {
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const FactLink = styled(Link)`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: none;

  > span {
    font-weight: 400;
    color: ${metaText};
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const Tools = styled.div`
  display: inline-flex;
  gap: 2px;

  @container eventdetail (max-width: 639px) {
    grid-column: 2;
    grid-row: 1;
  }
`

const toolSurface = `
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-top: -2px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
`

const ToolLink = styled(Link)`
  ${toolSurface}
  color: ${metaText};

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ToolButton = styled.button`
  ${toolSurface}
  color: ${metaText};

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Ending = styled.p`
  margin: 0;
  padding-left: calc(${DATE_COLUMN} + 16px);
  font-size: 13px;
  color: ${metaText};

  strong {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  @container eventdetail (max-width: 639px) {
    padding-left: 0;
  }
`
