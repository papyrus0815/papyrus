/**
 * 사건 등록 '진영' 칸 — 평평한 진영 열.
 *
 * 카드·점선 판·VS 막대를 걷어 냈다. 진영마다 위 색 줄 하나와 hairline만 두고, 열 전체가 끌어 놓는 자리다
 * (카드 안 카드 금지). 드문 기능(계파·맞바꾸기)은 ⋯ 메뉴, 소속 칩의 빼기는 마우스를 올릴 때만 보인다.
 */
import styled, { css } from 'styled-components'

import type { SideOutcome } from '@/shared/api/event-sides'
import * as S from '@/pages/events/create/event-create.styles'

/** '#rrggbb' + 투명도(0~1) → '#rrggbbaa'. 진영 색은 늘 6자리 hex */
const tint = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`

/* ── 위 줄: 미배정 + 진영 설정 ── */

export const BoardTopRow = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0 10px;
  border-radius: 8px;
  background: ${({ $dragOver, theme }) => ($dragOver ? `${theme.colors.primary}10` : 'transparent')};
  transition: background 0.14s ease;
`

export const Tray = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
`

export const TrayLabel = styled.span`
  margin-right: 2px;
  font-size: 12px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const TrayHint = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const TrayChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 6px 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: grab;

  &:active {
    cursor: grabbing;
  }

  svg {
    flex: 0 0 auto;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

/** 미배정 칩 끝의 진영 점 — 누르면 그 진영으로 */
export const SlotDot = styled.button<{ $color: string }>`
  width: 14px;
  height: 14px;
  padding: 0;
  border: 2px solid ${({ $color }) => $color};
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: background 0.12s ease, transform 0.12s ease;

  &:hover,
  &:focus-visible {
    outline: none;
    background: ${({ $color }) => $color};
    transform: scale(1.12);
  }
`

export const TopControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
`

export const QuietLinkBtn = styled.button`
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    outline: none;
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

/* ── 진영 열 ── */

export const SideColumns = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: 4px 24px;
  min-width: 0;
`

export const SideColumn = styled.div<{ $color: string; $dragOver?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 10px 0 12px;
  border-top: 2px solid ${({ $color }) => $color};
  border-radius: 0 0 8px 8px;
  background: ${({ $color, $dragOver }) => ($dragOver ? tint($color, 0.07) : 'transparent')};
  transition: background 0.14s ease;
`

export const SideHead = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

/** 진영 이름 — 비워 두면 '○○ 측'으로 저장되므로, 그 자동 이름은 진하게 보인다 */
export const SideNameField = styled.input<{ $color: string; $autoName?: boolean }>`
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 2px;
  border: none;
  border-bottom: 1px solid transparent;
  border-radius: 0;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: -0.015em;
  transition: border-color 0.15s ease;

  &::placeholder {
    color: ${({ theme, $autoName }) =>
      $autoName ? theme.colors.text.secondary : S.getC(theme).text.muted};
    font-weight: ${({ $autoName }) => ($autoName ? 700 : 600)};
  }

  &:hover {
    border-bottom-color: ${({ theme }) => S.getC(theme).border.default};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-bottom-color: ${({ $color }) => $color};
  }
`

const outcomeTone = (outcome: SideOutcome | '' | null | undefined, dark: boolean) => {
  if (outcome === 'VICTORY') return { line: '#10b981', fill: dark ? 'rgba(16,185,129,0.2)' : 'rgba(16,185,129,0.1)', text: dark ? '#34d399' : '#047857' }
  if (outcome === 'DEFEAT') return { line: '#ef4444', fill: dark ? 'rgba(239,68,68,0.2)' : 'rgba(239,68,68,0.08)', text: dark ? '#f87171' : '#b91c1c' }
  if (outcome) return { line: '#f59e0b', fill: dark ? 'rgba(245,158,11,0.2)' : 'rgba(245,158,11,0.1)', text: dark ? '#fbbf24' : '#b45309' }
  return null
}

/** 결과 — 칩 넷 대신 고르는 칸 하나. 고르면 그 결과 색으로 */
export const OutcomeSelect = styled.select<{ $outcome?: SideOutcome | '' | null }>`
  flex: 0 0 auto;
  height: 24px;
  padding: 0 22px 0 9px;
  border-radius: 999px;
  appearance: none;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
  ${({ $outcome, theme }) => {
    const tone = outcomeTone($outcome, theme.mode === 'dark')
    return tone
      ? css`
          border: 1px solid ${tone.line};
          background-color: ${tone.fill};
          color: ${tone.text};
        `
      : css`
          border: 1px solid ${S.getC(theme).border.light};
          background-color: transparent;
          color: ${theme.colors.text.tertiary};
        `
  }}

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }
`

export const FactionLine = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  select {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.default};
    background: ${({ theme }) => S.getC(theme).background.content};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;
  }
`

/* ── 소속 칩 ── */

export const MemberList = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

export const MemberChip = styled.span<{ $color: string }>`
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  height: 28px;
  padding: 0 3px 0 0;
  border-radius: 999px;
  border: 1px solid ${({ $color }) => tint($color, 0.38)};
  background: ${({ $color, theme }) => tint($color, theme.mode === 'dark' ? 0.16 : 0.06)};
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
`

export const MemberMain = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  height: 100%;
  padding: 0 4px 0 10px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: inherit;

  &:not(:disabled) {
    cursor: pointer;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 160px;
  }

  svg {
    flex: 0 0 auto;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

/** 칩 끝 작은 단추(빼기·시점·소속 인물 불러오기) — 마우스를 올리거나 포커스·활성 시 보인다 */
export const ChipAction = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary : theme.colors.text.tertiary};
  cursor: pointer;
  opacity: ${({ $active }) => ($active ? 1 : 0)};
  transition: opacity 0.12s ease, color 0.12s ease;

  ${MemberChip}:hover &,
  ${MemberChip}:focus-within &,
  &:focus-visible {
    opacity: 1;
  }

  @media (hover: none) {
    opacity: 1;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const ColumnHint = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AddLink = styled.button`
  align-self: flex-start;
  height: 24px;
  padding: 0 2px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    outline: none;
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

export const QuickWrap = styled.div`
  position: relative;
  min-width: 0;
`

export const QuickInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 12px;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

/** 진영 배정을 풀 때 끌어 놓는 자리 — 미배정이 없을 때 끄는 동안만 */
export const UnassignDrop = styled.div<{ $dragOver?: boolean }>`
  margin-top: 8px;
  padding: 8px 10px;
  border-top: 1px solid ${({ theme }) => S.getC(theme).border.light};
  border-radius: 0 0 8px 8px;
  background: ${({ $dragOver, theme }) => ($dragOver ? `${theme.colors.primary}10` : 'transparent')};
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const PeriodPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
`

export const PeriodPanelHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const PeriodPanelGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(96px, 118px) minmax(0, 1fr);
  gap: 6px 8px;
  align-items: center;
`

export const PeriodField = styled.label`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  span {
    font-size: 10.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  input {
    width: 100%;
    min-width: 0;
    height: 27px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.default};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.2)' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;

    &:focus,
    &:focus-visible {
      outline: none;
      border-color: ${({ theme }) => theme.colors.primary};
    }
  }
`

export const PeriodPanelActions = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;

  button {
    height: 24px;
    padding: 0 9px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.default};
    background: transparent;
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 11.5px;
    font-weight: 650;
    cursor: pointer;

    &:hover {
      color: ${({ theme }) => theme.colors.text.primary};
    }

    &[data-primary] {
      border-color: transparent;
      background: ${({ theme }) => theme.colors.primary};
      color: #ffffff;
    }

    &[data-clear] {
      margin-right: auto;
      padding: 0 6px;
      border-color: transparent;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`
