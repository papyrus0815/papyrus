import type { ComponentType } from 'react'

import {
  LuBriefcase,
  LuBuilding2,
  LuCalendarRange,
  LuChartLine,
  LuCirclePlus,
  LuCrown,
  LuFileText,
  LuFlag,
  LuGitBranch,
  LuGlobe,
  LuHandshake,
  LuLandmark,
  LuMap,
  LuScale,
  LuScrollText,
  LuShield,
  LuShip,
  LuUser,
  LuUsers,
  LuUsersRound,
  LuVote,
} from 'react-icons/lu'
import styled from 'styled-components'

import type { MissingAxisChip } from './bento-primitives'
import { useDashboardEditable } from './dashboard-editable'

/** 기록 종류별 아이콘 — 모르는 키는 + 아이콘 */
const MISSING_ICON: Record<string, ComponentType<{ size?: number }>> = {
  politicalSystem: LuLandmark,
  cabinet: LuBriefcase,
  ministers: LuUsers,
  departments: LuBuilding2,
  military: LuShield,
  persons: LuUser,
  events: LuScrollText,
  elections: LuVote,
  laws: LuScale,
  ethnicity: LuUsersRound,
  historical: LuGitBranch,
  lineage: LuGitBranch,
  regions: LuMap,
  treaties: LuHandshake,
  treaty: LuHandshake,
  relations: LuGlobe,
  indicators: LuChartLine,
  demographics: LuUsersRound,
  trade: LuShip,
  companies: LuBuilding2,
  description: LuFileText,
  span: LuCalendarRange,
  foundingNote: LuFlag,
  firstRuler: LuCrown,
  rulers: LuCrown,
}

const VISIBLE_LIMIT = 10

/**
 * '아직 없는 기록' — 숫자 줄 바로 아래 한 줄. 데이터가 없는 구획은 통째로 숨기고, 무엇이 빠졌는지는
 * 여기 한곳에서 보인다(맨 아래 작은 칩이라 스크롤 끝까지 가야 보이던 것을 위로). 주인에게만.
 */
export function MissingRecordsRow({ chips }: { chips: MissingAxisChip[] }) {
  const editable = useDashboardEditable()
  if (!editable || chips.length === 0) return null

  const visible = chips.slice(0, VISIBLE_LIMIT)
  const hidden = chips.slice(VISIBLE_LIMIT)

  return (
    <Row aria-label="아직 없는 기록">
      <Lead data-tip="눌러서 바로 채울 수 있어요 — 기록이 생기면 대시보드에 구획이 나타나요">
        <LuCirclePlus size={14} aria-hidden="true" />
        아직 없는 기록
        <Count>{chips.length}</Count>
      </Lead>
      {visible.map((chip) => {
        const Icon = MISSING_ICON[chip.key] ?? LuCirclePlus
        return (
          <Chip key={chip.key} type="button" onClick={chip.onClick}>
            <Icon size={12} aria-hidden="true" />
            {chip.label}
          </Chip>
        )
      })}
      {hidden.length > 0 ? (
        <More data-tip={hidden.map((chip) => chip.label).join(' · ')}>
          +{hidden.length}
        </More>
      ) : null}
    </Row>
  )
}

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  /* 숫자 줄과 붙어 한 덩어리로 — 아래 구획들과의 큰 간격(52px)을 줄인다 */
  margin-top: -32px;

  /* 숫자 줄이 없는 대시보드(과거 국가)에선 맨 위 첫 줄 */
  &:first-child {
    margin-top: 0;
  }
`

const Lead = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: 6px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;

  svg {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const Count = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const Chip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px 0 9px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(15, 23, 42, 0.04)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;

  svg {
    color: ${({ theme }) => theme.colors.text.tertiary};
    transition: color 0.15s ease;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.09)'
        : 'rgba(15, 23, 42, 0.07)'};

    svg {
      color: ${({ theme }) => theme.colors.text.primary};
    }
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.active};
    outline-offset: 2px;
  }
`

const More = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  padding: 0 4px;
  cursor: default;
`
