/**
 * AI가 찾은 새 자료를 고르는 자리에 세운다 — 인물은 빈 초상, 나라는 빈 나라 칸, 기구는 빈 현판.
 *
 * 예전엔 오른쪽 도우미 목록에 글자로만 있어, 왼쪽 초상·나라·현판 줄과 따로 놀았다.
 * 아직 등록되지 않았으므로 점선으로 두고, 누르면 그 자료 하나를 등록하는 창이 열린다.
 */
import { createContext, type ReactNode, useContext, useLayoutEffect } from 'react'

import { FiBriefcase, FiFlag, FiHome } from 'react-icons/fi'
import { LuSparkles } from 'react-icons/lu'
import styled from 'styled-components'

import { eventCountryRoleLabel } from '@/entities/event/model'
import type {
  EventFormAssistParticipant,
  EventFormAssistSideSlot,
  EventFormAssistUnmatchedOrganization,
  EventFormAssistUnmatchedPerson,
} from '@/shared/api/ai-copilot'

import { Mark, NationButton, Row } from './nation-row'
import { Plate, Stage as PlateStage } from './organization-lineup'
import { Figure, Portrait, Stage as PortraitStage } from './person-lineup'

export type AiFoundKind = 'nations' | 'persons' | 'organizations'

export interface AiFoundValue {
  nations: readonly EventFormAssistParticipant[]
  persons: readonly EventFormAssistUnmatchedPerson[]
  organizations: readonly EventFormAssistUnmatchedOrganization[]
  /** 기록에서 이름을 찾지 못한 인물인가 */
  isDoubtful: (personName: string) => boolean
  onOpen: (kind: AiFoundKind, name: string) => void
  onClear: (kind: AiFoundKind) => void
  /** 카드를 세울 자리가 화면에 있는지 — 없으면 도우미가 목록을 대신 보여 준다 */
  onStageChange: (kind: AiFoundKind, present: boolean) => void
}

export const AiFoundContext = createContext<AiFoundValue | null>(null)

export const AI_FOUND_LABEL: Record<AiFoundKind, string> = {
  nations: '나라',
  persons: '인물',
  organizations: '기구·조직',
}

export const aiFoundRowId = (kind: AiFoundKind) => `ai-found-row-${kind}`

export const aiFoundSideLabel = (side: EventFormAssistSideSlot | null | undefined) =>
  side ? `${'ABCD'.indexOf(side) + 1}진영` : null

const ORG_KIND = {
  ORGANIZATION: { label: '기구·조직', Icon: FiHome },
  POLITICAL_PARTY: { label: '정당', Icon: FiFlag },
  COMPANY: { label: '기업', Icon: FiBriefcase },
} as const

const joined = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(' · ')

export function AiFoundRow({ kind }: { kind: AiFoundKind }) {
  const found = useContext(AiFoundContext)
  const onStageChange = found?.onStageChange
  useLayoutEffect(() => {
    onStageChange?.(kind, true)
    return () => onStageChange?.(kind, false)
  }, [kind, onStageChange])

  if (!found || found[kind].length === 0) return null
  const label = AI_FOUND_LABEL[kind]
  const open = (name: string) => ({
    type: 'button' as const,
    'aria-haspopup': 'dialog' as const,
    'aria-label': `AI가 찾은 ${label} ${name} 등록`,
    onClick: () => found.onOpen(kind, name),
  })
  const badge = (
    <span className="ai" aria-hidden>
      <LuSparkles size={12} />
    </span>
  )

  let cards: ReactNode
  if (kind === 'persons') {
    cards = (
      <PortraitStage>
        {found.persons.map((person) => (
          <Figure key={person.name} $blank {...open(person.name)}>
            <span className="frame">
              <Portrait aria-hidden $blank>
                <span>{person.name.trim().charAt(0)}</span>
              </Portrait>
              {badge}
            </span>
            <span className="name">{person.name}</span>
            {person.role && <span className="meta office">{person.role}</span>}
            <span className="meta">
              {person.possibleMatches?.length
                ? '이미 있는 사람일 수도'
                : joined(
                    aiFoundSideLabel(person.side),
                    found.isDoubtful(person.name) ? '확인 필요' : null,
                  )}
            </span>
          </Figure>
        ))}
      </PortraitStage>
    )
  } else if (kind === 'organizations') {
    cards = (
      <PlateStage>
        {found.organizations.map((organization) => {
          const { label: kindLabel, Icon } = ORG_KIND[organization.kindHint ?? 'ORGANIZATION']
          return (
            <Plate key={organization.name} $blank {...open(organization.name)}>
              <span className="board">
                <Icon size={24} aria-hidden />
                {badge}
              </span>
              <span className="name">{organization.name}</span>
              <span className="meta">{joined(kindLabel, aiFoundSideLabel(organization.side))}</span>
              {organization.possibleMatches.length > 0 && (
                <span className="meta">이미 있는 곳일 수도</span>
              )}
            </Plate>
          )
        })}
      </PlateStage>
    )
  } else {
    cards = (
      <Row>
        {found.nations.map((nation) => (
          <NationButton key={nation.name} $blank {...open(nation.name)}>
            <Mark aria-hidden>{nation.name.charAt(0)}</Mark>
            <span className="text">
              <span className="name">{nation.name}</span>
              <span className="meta">
                {nation.possibleMatches?.length
                  ? '이미 있는 나라일 수도'
                  : joined(eventCountryRoleLabel(nation.role), aiFoundSideLabel(nation.side))}
              </span>
            </span>
            {badge}
          </NationButton>
        ))}
      </Row>
    )
  }

  return (
    <Found id={aiFoundRowId(kind)} role="group" aria-label={`AI가 찾은 ${label}`} tabIndex={-1}>
      <FoundHead>
        <strong>
          AI가 찾은 {label} {found[kind].length}
        </strong>
        <span>아직 등록 전입니다. 눌러서 등록하세요</span>
        <button type="button" onClick={() => found.onClear(kind)}>
          모두 빼기
        </button>
      </FoundHead>
      {cards}
    </Found>
  )
}

const Found = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 6px;
  scroll-margin: 120px;
  outline: none;

  .ai {
    display: inline-flex;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#7c3aed')};
  }
  .frame,
  .board,
  ${NationButton} {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.24)' : 'rgba(15, 23, 42, 0.24)'};
  }
  .frame .ai,
  .board .ai {
    position: absolute;
    top: 9px;
    right: 9px;
  }
`

const FoundHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-height: 28px;
  margin-top: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12px;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 13px;
    font-weight: 700;
  }
  button {
    margin-left: auto;
    padding: 4px 0;
    border: none;
    background: none;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font: inherit;
    cursor: pointer;
  }
  button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
