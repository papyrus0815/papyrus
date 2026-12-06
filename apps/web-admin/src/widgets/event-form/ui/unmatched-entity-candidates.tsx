/**
 * AI 사건 채우기에서 DB와 맞지 않은 참여국·조직 안내.
 *
 * 예전에는 못 맞춘 참여국·조직을 말없이 버려, '니트라 공국'처럼 DB에 다른 표기로 있는 나라가
 * 참여국에서 조용히 빠졌다. 이제 이름을 남기고
 * - 표기만 비슷한 기존 항목이 있으면 [잇기]로 바로 붙이고
 * - 참여국은 역사 국가로 등록해 바로 붙일 수 있다(조직은 조직 메뉴에서 등록).
 * 미등록 인물 후보와 같은 평평한 띠 — 카드 안 카드를 만들지 않는다.
 */
import { useState } from 'react'

import { FiPlus, FiX } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { eventCountryRoleLabel } from '@/entities/event/model'
import type {
  EventFormAssistParticipant,
  EventFormAssistPossibleCountryMatch,
  EventFormAssistUnmatchedOrganization,
} from '@/shared/api/ai-copilot'
import {
  HistoricalCountryCreateHost,
  useCanCreateHistoricalCountry,
} from '@/shared/ui/country-picker-create/historical-country-create'

export type UnmatchedOrganizationMatch =
  EventFormAssistUnmatchedOrganization['possibleMatches'][number]

export interface UnmatchedEntityCandidatesProps {
  participants: EventFormAssistParticipant[]
  organizations: EventFormAssistUnmatchedOrganization[]
  modernCountries: Array<{ id: string; name: string }>
  historicalCountries: Array<{ id: string; name: string }>
  /** 참여국을 기존(또는 방금 등록한) 나라에 잇는다 */
  onLinkParticipant: (
    participant: EventFormAssistParticipant,
    country: { id: string; isHistorical: boolean },
  ) => void
  onLinkOrganization: (
    organization: EventFormAssistUnmatchedOrganization,
    match: UnmatchedOrganizationMatch,
  ) => void
  onSkipParticipant: (participant: EventFormAssistParticipant) => void
  onSkipOrganization: (
    organization: EventFormAssistUnmatchedOrganization,
  ) => void
  onDismiss: () => void
  /** 참여국 칸·인물 칸 안에 끼울 때 — 머리줄과 왼쪽 선을 빼고 줄부터 그린다 */
  embedded?: boolean
}

function sideLabel(side: 'A' | 'B'): string {
  return `진영 ${side}`
}

function countryMatchLabel(match: EventFormAssistPossibleCountryMatch): string {
  if (!match.isHistorical) return '현대 국가'
  return match.periodLabel ? `역사 국가 · ${match.periodLabel}` : '역사 국가'
}

export function UnmatchedEntityCandidates({
  participants,
  organizations,
  modernCountries,
  historicalCountries,
  onLinkParticipant,
  onLinkOrganization,
  onSkipParticipant,
  onSkipOrganization,
  onDismiss,
  embedded = false,
}: UnmatchedEntityCandidatesProps) {
  const canCreateHistorical = useCanCreateHistoricalCountry()
  const [creatingFor, setCreatingFor] =
    useState<EventFormAssistParticipant | null>(null)

  if (participants.length === 0 && organizations.length === 0) return null

  return (
    <Region role="region" aria-label="DB에서 못 찾은 참여국·조직" $embedded={embedded}>
      {!embedded && (
      <Head>
        <LeadLabel>DB에서 못 찾은 참여국·조직</LeadLabel>
        <HeadHint>비슷한 항목이 있으면 잇고, 없으면 등록하거나 빼세요</HeadHint>
        <DismissBtn
          type="button"
          aria-label="못 찾은 참여국·조직 안내 닫기"
          title="닫기"
          onClick={onDismiss}
        >
          <FiX size={13.5} aria-hidden="true" />
        </DismissBtn>
      </Head>
      )}

      <Rows>
        {participants.map((participant) => {
          const matches = participant.possibleMatches ?? []
          const roleLabel = eventCountryRoleLabel(participant.role)
          return (
            <Row key={`country:${participant.name}`}>
              <RowHead>
                <Category>참여국</Category>
                <strong>{participant.name}</strong>
                {roleLabel && <Sub>{roleLabel}</Sub>}
                {participant.side && <Sub>{sideLabel(participant.side)}</Sub>}
                <SkipBtn
                  type="button"
                  onClick={() => onSkipParticipant(participant)}
                >
                  빼기
                </SkipBtn>
              </RowHead>
              {matches.length > 0 && (
                <Matches>
                  <MatchLead>이미 등록된 나라일 수 있음</MatchLead>
                  {matches.map((match) => (
                    <MatchBtn
                      key={match.id}
                      type="button"
                      title={`‘${participant.name}’을(를) ‘${match.name}’에 잇습니다`}
                      onClick={() =>
                        onLinkParticipant(participant, {
                          id: match.id,
                          isHistorical: match.isHistorical,
                        })
                      }
                    >
                      <strong>{match.name}</strong>
                      <span>{countryMatchLabel(match)}</span>
                    </MatchBtn>
                  ))}
                </Matches>
              )}
              {canCreateHistorical && (
                <CreateLine>
                  <TextBtn
                    type="button"
                    onClick={() => setCreatingFor(participant)}
                  >
                    <FiPlus size={12} aria-hidden="true" />
                    {matches.length > 0
                      ? '다른 나라면 역사 국가로 등록'
                      : '역사 국가로 등록하고 잇기'}
                  </TextBtn>
                </CreateLine>
              )}
            </Row>
          )
        })}

        {organizations.map((organization) => (
          <Row key={`org:${organization.name}`}>
            <RowHead>
              <Category>조직</Category>
              <strong>{organization.name}</strong>
              {organization.side && <Sub>{sideLabel(organization.side)}</Sub>}
              <SkipBtn
                type="button"
                onClick={() => onSkipOrganization(organization)}
              >
                빼기
              </SkipBtn>
            </RowHead>
            {organization.possibleMatches.length > 0 ? (
              <Matches>
                <MatchLead>이미 등록된 조직일 수 있음</MatchLead>
                {organization.possibleMatches.map((match) => (
                  <MatchBtn
                    key={`${match.isPoliticalParty ? 'party' : 'org'}:${match.id}`}
                    type="button"
                    title={`‘${organization.name}’을(를) ‘${match.name}’에 잇습니다`}
                    onClick={() => onLinkOrganization(organization, match)}
                  >
                    <strong>{match.name}</strong>
                    <span>{match.isPoliticalParty ? '정당' : '조직'}</span>
                  </MatchBtn>
                ))}
              </Matches>
            ) : (
              <Note>
                비슷한 조직이 없습니다. 조직 메뉴에서 먼저 등록하면 다음부터
                바로 연결됩니다.
              </Note>
            )}
          </Row>
        ))}
      </Rows>

      <HistoricalCountryCreateHost
        isOpen={creatingFor !== null}
        onClose={() => setCreatingFor(null)}
        modernCountries={modernCountries}
        historicalCountries={historicalCountries}
        onCreated={(country) => {
          if (creatingFor) {
            onLinkParticipant(creatingFor, {
              id: country.id,
              isHistorical: true,
            })
          }
          setCreatingFor(null)
        }}
      />
    </Region>
  )
}

const accent = css`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#92400e')};
`

const Region = styled.div<{ $embedded?: boolean }>`
  margin-bottom: ${({ $embedded }) => ($embedded ? '0' : '14px')};
  padding: ${({ $embedded }) => ($embedded ? '0' : '4px 0 4px 10px')};
  border-left: ${({ $embedded, theme }) =>
    $embedded ? 'none' : `2px solid ${theme.mode === 'dark' ? '#f59e0b' : '#d97706'}`};
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
`

const Head = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const LeadLabel = styled.strong`
  font-weight: 650;
  ${accent}
`

const HeadHint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const DismissBtn = styled.button`
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Rows = styled.div`
  display: flex;
  flex-direction: column;
`

const Row = styled.div`
  padding: 8px 0;
  display: flex;
  flex-direction: column;
  gap: 6px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const RowHead = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;

  strong {
    font-size: 13px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Category = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11px;
`

const Sub = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.5px;
`

const textButton = css`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const SkipBtn = styled.button`
  ${textButton}
  margin-left: auto;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TextBtn = styled.button`
  ${textButton}
  color: ${({ theme }) => theme.colors.primary};
`

const Matches = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const MatchLead = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const MatchBtn = styled.button`
  height: 26px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;

  strong {
    font-weight: 600;
  }

  span {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11px;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const CreateLine = styled.div`
  display: flex;
`

const Note = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`
