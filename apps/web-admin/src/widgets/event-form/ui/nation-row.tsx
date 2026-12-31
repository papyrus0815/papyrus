/**
 * 나라 줄 — 지도 바로 아래, 그해의 나라를 이름으로 고른다.
 *
 * 지도만으로는 유럽의 작은 나라들이 이름 없는 점으로 겹쳐 있어, 어디 있는 나라인지 모르면 고를 수 없었다.
 * 관계있어 보이는 나라부터 여덟 곳을 세우고, 짚으면 지도에서 그 자리가 켜진다. 고른 나라도 제자리에 남는다.
 */
import { useState } from 'react'

import { FiCheck } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import type { CountryPin } from '../lib/country-pick-model'
import { NATION_REASON_LABEL } from '../lib/nation-order'
import type { Land } from '../lib/world-land'
import { SeatTile } from './country-pick-map'

export const NATION_ROW_FIRST = 8

export function NationRow({
  label,
  nations,
  lands,
  selectedKeys,
  colorOf,
  onToggle,
  onPoint,
  playClickSound,
}: {
  label: string
  nations: readonly CountryPin[]
  lands: readonly Land[] | null
  selectedKeys: ReadonlySet<string>
  /** 고른 나라의 진영색 — 없으면 기본색 */
  colorOf: (key: string) => string | null
  onToggle: (nation: CountryPin) => void
  /** 짚고 있는 나라를 지도에 알린다 */
  onPoint: (key: string | null) => void
  playClickSound?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? nations : nations.slice(0, NATION_ROW_FIRST)
  const hiddenCount = nations.length - NATION_ROW_FIRST

  return (
    <>
      <Row role="group" aria-label={label}>
        {shown.map((nation) => {
          const selected = selectedKeys.has(nation.key)
          const meta =
            nation.reason && nation.reason !== 'major'
              ? NATION_REASON_LABEL[nation.reason]
              : nation.period
          return (
            <NationButton
              key={nation.key}
              type="button"
              aria-pressed={selected}
              aria-label={`${nation.name} ${selected ? '빼기' : '고르기'}`}
              style={{ '--nation': colorOf(nation.key) ?? undefined } as React.CSSProperties}
              onClick={() => onToggle(nation)}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') onPoint(nation.key)
              }}
              onPointerLeave={() => onPoint(null)}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible')) onPoint(nation.key)
              }}
              onBlur={() => onPoint(null)}
            >
              {nation.flagEmoji ? (
                <Mark aria-hidden>{nation.flagEmoji}</Mark>
              ) : nation.point && lands ? (
                <SeatTile
                  point={nation.point}
                  lands={lands}
                  color={selected ? colorOf(nation.key) : '#7b8d99'}
                  size={34}
                />
              ) : (
                <Mark aria-hidden>{nation.name.charAt(0)}</Mark>
              )}
              <span className="text">
                <span className="name">{nation.name}</span>
                {meta && <span className="meta">{meta}</span>}
              </span>
              <span className="check" aria-hidden>
                {selected && <FiCheck size={12} strokeWidth={3} />}
              </span>
            </NationButton>
          )
        })}
      </Row>
      {hiddenCount > 0 && (
        <MoreButton
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            playClickSound?.()
            setExpanded((previous) => !previous)
          }}
        >
          {expanded ? '접기' : `${hiddenCount}개국 더 보기`}
        </MoreButton>
      )}
    </>
  )
}

export const Row = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(208px, 1fr));
  gap: 8px;

  @media (max-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const Mark = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  font-size: 20px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#26262a' : '#eef0f4')};
`

/** $blank — 아직 등록되지 않은 나라(AI가 찾음)는 점선 */
export const NationButton = styled.button<{ $blank?: boolean }>`
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  min-height: 54px;
  padding: 7px 10px 7px 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#ffffff')};
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
  ${({ $blank, theme }) =>
    $blank &&
    css`
      border: 1px dashed ${theme.colors.border.default};
      background: transparent;
    `}

  .text {
    flex: 1;
    min-width: 0;
  }
  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 12.5px;
    font-weight: 650;
    line-height: 1.3;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  .meta {
    display: block;
    overflow: hidden;
    margin-top: 1px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11px;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .check {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    color: #ffffff;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &[aria-pressed='true'] {
    border-color: var(--nation, #0284c7);
    box-shadow: 0 0 0 1px var(--nation, #0284c7);
  }
  &[aria-pressed='true'] .check {
    background: var(--nation, #0284c7);
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  @media (max-width: 640px) {
    gap: 7px;
    padding: 7px;

    .check {
      display: none;
    }
    &[aria-pressed='true'] .check {
      display: inline-flex;
    }
  }
`

const MoreButton = styled.button`
  align-self: center;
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

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
