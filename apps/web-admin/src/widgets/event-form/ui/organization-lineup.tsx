/**
 * 기구·조직 고르기 — 그때 있던 기구들이 휘장을 단 현판으로 서 있고, 누르면 사건에 들어온다.
 *
 * 인물에게 초상이 있듯 기구에게는 휘장이 있다. 로고가 있으면 로고를, 정당이면 당의 색에 약칭을,
 * 그 밖에는 종류를 알아보게 하는 그림(신문·수도원·동맹…)을 새긴다.
 */
import { useState } from 'react'

import {
  FiAnchor,
  FiBookOpen,
  FiBriefcase,
  FiCheck,
  FiFileText,
  FiFlag,
  FiGlobe,
  FiHeart,
  FiHome,
  FiLink,
  FiPlus,
  FiShield,
  FiSun,
  FiTool,
  FiUsers,
} from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { getUploadImageUrl } from '@/shared/api/upload'

import {
  inkOn,
  type OrgPlate,
  PLATE_FIRST,
  plateMonogram,
  plateYears,
} from '../lib/organization-lineup-model'
import { useHoldInPlace } from './person-lineup'

const TYPE_ICON: Partial<Record<string, typeof FiFlag>> = {
  INTERGOVERNMENTAL_ORG: FiGlobe,
  MULTILATERAL_FORUM: FiGlobe,
  MILITARY_ALLIANCE: FiShield,
  POLITICAL_PARTY: FiFlag,
  NGO: FiHeart,
  TRADE_UNION: FiTool,
  RELIGIOUS_ORG: FiSun,
  BUSINESS_ASSOCIATION: FiAnchor,
  EDUCATION: FiBookOpen,
  MILITARY_ACADEMY: FiBookOpen,
  COMPANY: FiBriefcase,
  PARTY_ORGAN: FiFlag,
  MASS_ORGANIZATION: FiUsers,
  PARAMILITARY: FiShield,
  MEDIA: FiFileText,
  POLITICAL_ALLIANCE: FiLink,
}

/** 휘장 — 로고 → 정당색+약칭 → 약칭 → 종류 그림 */
export function OrgEmblem({ plate, size = 62 }: { plate: OrgPlate | null; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null)
  const url = plate?.logoUrl ? getUploadImageUrl(plate.logoUrl) || plate.logoUrl : null
  const Icon = TYPE_ICON[plate?.type ?? ''] ?? FiHome
  const monogram = plate && plateMonogram(plate)
  const color = plate?.brandColor ?? null
  return (
    <Emblem
      aria-hidden
      $tinted={Boolean(color)}
      style={{
        width: size,
        height: size,
        fontSize: size * (monogram && monogram.length > 3 ? 0.21 : 0.27),
        ...(color ? { background: color, color: inkOn(color) } : {}),
      }}
    >
      {url && broken !== url ? (
        <img src={url} alt="" loading="lazy" draggable={false} onError={() => setBroken(url)} />
      ) : (
        (monogram ?? <Icon size={size * 0.38} strokeWidth={1.7} />)
      )}
    </Emblem>
  )
}

export function OrganizationLineup({
  main,
  others,
  chosenIds,
  colorOf,
  onToggle,
  onCreate,
  createLabel,
  createAriaLabel,
  playClickSound,
}: {
  main: readonly OrgPlate[]
  /** 참여국 밖의 같은 시기 기구 — 따로 펴야 보인다 */
  others: readonly OrgPlate[]
  chosenIds: ReadonlySet<string>
  colorOf: (plate: OrgPlate) => string | null
  onToggle: (plate: OrgPlate) => void
  onCreate: () => void
  createLabel: string
  createAriaLabel: string
  playClickSound?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [othersOpen, setOthersOpen] = useState(false)
  const { stageRef, hold } = useHoldInPlace(chosenIds)
  const shown = expanded ? main : main.slice(0, PLATE_FIRST)
  const hiddenCount = main.length - PLATE_FIRST

  const drawPlate = (plate: OrgPlate) => {
    const chosen = chosenIds.has(plate.id)
    return (
      <Plate
        key={plate.id}
        type="button"
        aria-pressed={chosen}
        aria-label={`추천 조직 ${plate.name} ${chosen ? '빼기' : '추가'}`}
        style={
          {
            '--side': colorOf(plate) ?? undefined,
            '--brand': plate.brandColor ?? undefined,
          } as React.CSSProperties
        }
        onClick={() => {
          hold()
          onToggle(plate)
        }}
      >
        <span className="board">
          <OrgEmblem plate={plate} />
          {chosen && (
            <span className="check" aria-hidden>
              <FiCheck size={12} strokeWidth={3} />
            </span>
          )}
        </span>
        <span className="name">{plate.name}</span>
        <span className="meta">{plate.typeLabel}</span>
        {plate.nation && <span className="meta">{plate.nation}</span>}
        {plateYears(plate) && <span className="meta">{plateYears(plate)}</span>}
      </Plate>
    )
  }

  return (
    <>
      <Stage ref={stageRef} role="group" aria-label="기구·조직 추천">
        {shown.map(drawPlate)}
        <Plate type="button" $blank aria-label={createAriaLabel} onClick={onCreate}>
          <span className="board">
            <FiPlus size={24} aria-hidden />
          </span>
          <span className="name">{createLabel}</span>
          <span className="meta">명단에 없는 곳</span>
        </Plate>
      </Stage>
      {(hiddenCount > 0 || others.length > 0) && (
        <MoreRow>
          {hiddenCount > 0 && (
            <button
              type="button"
              aria-label={expanded ? '추천 조직 접기' : `추천 조직 ${hiddenCount}건 더 보기`}
              onClick={() => {
                playClickSound?.()
                setExpanded((previous) => !previous)
              }}
            >
              {expanded ? '접기' : `${hiddenCount}곳 더 보기`}
            </button>
          )}
          {others.length > 0 && (
            <button
              type="button"
              aria-expanded={othersOpen}
              onClick={() => {
                playClickSound?.()
                setOthersOpen((previous) => !previous)
              }}
            >
              같은 시기 다른 나라 {others.length}곳 {othersOpen ? '접기' : '보기'}
            </button>
          )}
        </MoreRow>
      )}
      {othersOpen && others.length > 0 && (
        <Stage role="group" aria-label="같은 시기 다른 나라의 기구·조직">
          {others.map(drawPlate)}
        </Stage>
      )}
    </>
  )
}

const Emblem = styled.span<{ $tinted: boolean }>`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 50%;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#33333a' : '#ffffff')};
  /* 인장처럼 두 겹 테 */
  box-shadow:
    0 0 0 3px ${({ theme }) => (theme.mode === 'dark' ? '#26262a' : '#f3f4f7')},
    0 0 0 4px
      ${({ $tinted, theme }) =>
        $tinted ? 'currentColor' : theme.mode === 'dark' ? '#4a4a52' : '#d3d7df'};

  ${({ $tinted, theme }) =>
    $tinted &&
    css`
      box-shadow:
        0 0 0 3px ${theme.mode === 'dark' ? '#26262a' : '#ffffff'},
        0 0 0 4px var(--brand, #8a8f99);
    `}

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: #ffffff;
  }
`

export const Stage = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
  gap: 14px 12px;

  @media (max-width: 640px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px 10px;
  }
`

export const Plate = styled.button<{ $blank?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;

  .board {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 96px;
    margin-bottom: 7px;
    border-radius: 14px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#26262a' : '#f3f4f7')};
    box-shadow: 0 0 0 1px ${({ theme }) => theme.colors.border.light};
    transition: box-shadow 0.14s ease;
  }
  ${({ $blank, theme }) =>
    $blank &&
    css`
      .board {
        border: 1px dashed ${theme.colors.border.default};
        background: transparent;
        box-shadow: none;
      }
    `}
  .check {
    position: absolute;
    right: 7px;
    bottom: 7px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    color: #ffffff;
    background: var(--side, #52525b);
    box-shadow: 0 0 0 2px #ffffff;
  }

  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 13px;
    font-weight: 650;
    line-height: 1.35;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  .meta {
    overflow: hidden;
    margin-top: 1px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11.5px;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover .board {
    box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.text.tertiary};
  }
  &[aria-pressed='true'] .board {
    box-shadow: 0 0 0 3px var(--side, ${({ theme }) => theme.colors.text.secondary});
  }
  &&:focus,
  &&:focus-visible {
    outline: none;
    box-shadow: none;
  }
  &:focus-visible .board {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 4px;
  }
`

const MoreRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;

  button {
    height: 28px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
