/**
 * '관여한 죽음' — 이 인물이 실행·배후·공모로 관여한 다른 인물의 죽음(암살·처형 등).
 * 피살자 쪽에서 적은 가해자 줄을 가해자 시점으로 되읽는다. 개요 탭의 평평한 목록(카드 안 카드 없음).
 */
import { FiCrosshair } from 'react-icons/fi'
import styled from 'styled-components'

import {
  DEATH_AGENT_ROLE_LABELS,
  type PersonCausedDeath,
} from '@/shared/api/person-death-agent'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

import { DEATH_TYPE_LABELS, parseIsoDateParts } from './helpers'
import {
  CountMuted,
  OverviewSectionHeaderRow,
  OverviewSectionHeading,
} from './person-detail-panel.styles'

/**
 * 피살자 사망일 → '1909년 10월 26일' — 정밀도(year/month)만큼만 적고, 기원전은 deathEra로 판단한다
 * (deathDate는 연도 크기만 담는다).
 */
export function formatCausedDeathDate(victim: PersonCausedDeath['victim']): string {
  const parts = parseIsoDateParts(victim.deathDate)
  if (!parts) return ''
  const prefix = victim.deathEra === 'BC' ? '기원전 ' : ''
  if (victim.deathDatePrecision === 'year') return `${prefix}${parts.year}년`
  if (victim.deathDatePrecision === 'month') return `${prefix}${parts.year}년 ${parts.month}월`
  return `${prefix}${parts.year}년 ${parts.month}월 ${parts.day}일`
}

export function PersonCausedDeathsSection({
  deaths,
  onPersonClick,
  onEventClick,
}: {
  deaths: PersonCausedDeath[]
  onPersonClick?: (personId: string) => void
  onEventClick?: (eventId: string) => void
}) {
  if (deaths.length === 0) return null
  return (
    <section aria-label="관여한 죽음">
      <OverviewSectionHeaderRow>
        <OverviewSectionHeading $tone="#dc2626">
          <FiCrosshair size={14} strokeWidth={2.2} />
          <span>관여한 죽음</span>
          <CountMuted>{deaths.length}</CountMuted>
        </OverviewSectionHeading>
      </OverviewSectionHeaderRow>
      <CausedDeathList>
        {deaths.map((death) => {
          const victimName = getPersonDisplayName(death.victim)
          const deathTypeLabel = death.victim.deathType
            ? (DEATH_TYPE_LABELS[death.victim.deathType] ?? null)
            : null
          const dateLabel = formatCausedDeathDate(death.victim)
          return (
            <li key={death.id}>
              <RoleTag>{DEATH_AGENT_ROLE_LABELS[death.role]}</RoleTag>
              <Main>
                <Headline>
                  {onPersonClick ? (
                    <InlineLink type="button" onClick={() => onPersonClick(death.victim.id)}>
                      {victimName}
                    </InlineLink>
                  ) : (
                    <strong>{victimName}</strong>
                  )}
                  {deathTypeLabel ? <span className="type">{deathTypeLabel}</span> : null}
                </Headline>
                {(dateLabel || death.event || death.note) && (
                  <Meta>
                    {dateLabel ? <span>{dateLabel}</span> : null}
                    {death.event ? (
                      onEventClick ? (
                        <InlineLink type="button" $muted onClick={() => onEventClick(death.event!.id)}>
                          {death.event.title}
                        </InlineLink>
                      ) : (
                        <span>{death.event.title}</span>
                      )
                    ) : null}
                    {death.note ? <span>{death.note}</span> : null}
                  </Meta>
                )}
              </Main>
            </li>
          )
        })}
      </CausedDeathList>
    </section>
  )
}

const CausedDeathList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    gap: 10px;
    align-items: baseline;
    padding: 9px 0;
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
  li:last-child {
    border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const RoleTag = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Main = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`

const Headline = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};

  .type {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const Meta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const InlineLink = styled.button<{ $muted?: boolean }>`
  padding: 0;
  font: inherit;
  font-weight: ${({ $muted }) => ($muted ? 400 : 600)};
  border: none;
  cursor: pointer;
  color: ${({ $muted, theme }) => ($muted ? theme.colors.text.secondary : theme.colors.text.primary)};
  background: transparent;
  text-align: left;
  text-decoration: underline;
  text-decoration-color: ${({ theme }) => theme.colors.text.tertiary};
  text-underline-offset: 2px;

  &:hover {
    text-decoration-color: currentColor;
  }
`
