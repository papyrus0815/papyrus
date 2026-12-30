/**
 * 사건 등록 '참여 진영' 1열 풀폭(Full-width) 대립 보드 스타일.
 *
 * 중첩 외곽 상자 없이 가로 전체 폭을 쓰면서,
 * [1진영 / 2진영] 배지 + 상단 2px 진영 구분선 + 진영 간 '── VS ──' 대립선 +
 * 승리(솔리드 에메랄드 '✓ 승리') vs 패배(로즈 틴트 '패배') 비대칭 고대비 토글로
 * 누가 어느 편이고 누가 이겼는지 한눈에 드러낸다.
 */
import styled, { css } from 'styled-components'

import type { SideOutcome } from '@/shared/api/event-sides'
import * as S from '@/pages/events/create/event-create.styles'

export const SidesCanvas = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 2px 0 8px;
  min-width: 0;
`

export const SidesHeaderBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
`

export const SidesHeaderLeft = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

export const SidesHeaderTitle = styled.span`
  font-size: 13.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

/* ── 미배정 바 (직관적인 '1진영 · 2진영' 원클릭 배정 버튼) ── */

export const BoardTopRow = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 0 12px;
  border-bottom: 1px dashed ${({ theme }) => theme.colors.border.default};
  background: ${({ $dragOver, theme }) =>
    $dragOver
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.03)'
      : 'transparent'};
`

export const Tray = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
`

export const TrayLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-right: 4px;
`

export const TrayChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 30px;
  padding: 0 5px 0 3px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
`

export const TrayChipMain = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 5px 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  svg {
    flex: 0 0 auto;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:hover {
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

/** 미배정 항목 옆의 명확한 '1진영' · '2진영' 배정 버튼 */
export const SlotDot = styled.button<{ $color: string }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  padding: 0 7px;
  border: none;
  border-radius: 5px;
  background: ${({ $color, theme }) =>
    `color-mix(in srgb, ${$color} ${theme.mode === 'dark' ? 22 : 11}%, transparent)`};
  color: ${({ $color, theme }) =>
    theme.mode === 'dark'
      ? `color-mix(in srgb, ${$color} 68%, #ffffff)`
      : $color};
  font-family: inherit;
  font-size: 11px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;

  &:hover,
  &:focus-visible {
    outline: none;
    background: ${({ $color }) => $color};
    color: #ffffff;
  }
`

export const TopControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
  margin-left: auto;
`

export const QuietLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;

  &:hover,
  &:focus-visible {
    outline: none;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)'};
  }
`

/* ── 1열 풀폭 진영 행 & 진영 간 VS 대립 구분선 ── */

export const SideColumns = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
`

export const VsDivider = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 14px 0;
  user-select: none;

  &::before,
  &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: ${({ theme }) => theme.colors.border.light};
  }

  span {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const SideColumn = styled.div<{
  $color: string
  $dragOver?: boolean
  $selected?: boolean
}>`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 10px 0 6px;
  border-top: 2px solid ${({ $color }) => $color};
  border-radius: 0;
  background: ${({ $dragOver, theme }) =>
    $dragOver
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.025)'
      : 'transparent'};
  outline: ${({ $dragOver, theme }) =>
    $dragOver ? `1.5px dashed ${theme.colors.border.default}` : 'none'};
  outline-offset: 4px;
`

export const SideHead = styled.div<{ $selected?: boolean }>`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  min-width: 0;
`

export const SideHeadRight = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
  flex-shrink: 0;
`

/** 한눈에 읽히는 '1진영' · '2진영' 식별 배지 */
export const CampBadge = styled.button<{ $color: string; $selected?: boolean }>`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 9px;
  border: none;
  border-radius: 6px;
  background: ${({ $color, $selected, theme }) =>
    $selected
      ? $color
      : `color-mix(in srgb, ${$color} ${theme.mode === 'dark' ? 22 : 12}%, transparent)`};
  color: ${({ $color, $selected, theme }) =>
    $selected
      ? '#ffffff'
      : theme.mode === 'dark'
        ? `color-mix(in srgb, ${$color} 70%, #ffffff)`
        : $color};
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;

  &:hover {
    background: ${({ $color, $selected, theme }) =>
      $selected
        ? $color
        : `color-mix(in srgb, ${$color} ${theme.mode === 'dark' ? 30 : 18}%, transparent)`};
  }
`

export const SideNameField = styled.input<{ $color: string; $autoName?: boolean }>`
  flex: 1 1 200px;
  min-width: 0;
  height: 30px;
  padding: 0 4px;
  border: none;
  border-bottom: 1px solid transparent;
  border-radius: 0;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 15.5px;
  font-weight: 800;
  letter-spacing: -0.015em;
  transition: border-color 0.14s ease;

  &::placeholder {
    color: ${({ theme, $autoName }) =>
      $autoName ? theme.colors.text.secondary : S.getC(theme).text.muted};
    font-weight: ${({ $autoName }) => ($autoName ? 700 : 550)};
  }

  &:hover {
    border-bottom-color: ${({ theme }) => theme.colors.border.default};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-bottom-color: ${({ $color }) => $color};
  }
`

export const OutcomePillRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(15, 23, 42, 0.045)'};
`

const activeOutcomeStyles = (outcome: SideOutcome, dark: boolean) => {
  if (outcome === 'VICTORY') {
    return css`
      background: ${dark ? '#10b981' : '#059669'};
      color: ${dark ? '#022c22' : '#ffffff'};
      border-color: transparent;
      font-weight: 800;
    `
  }
  if (outcome === 'DEFEAT') {
    return css`
      background: ${dark ? 'rgba(244, 63, 94, 0.24)' : 'rgba(225, 29, 72, 0.12)'};
      color: ${dark ? '#fda4af' : '#be123c'};
      border-color: ${dark ? 'rgba(251, 113, 133, 0.4)' : 'rgba(225, 29, 72, 0.32)'};
      font-weight: 800;
    `
  }
  if (outcome === 'DRAW') {
    return css`
      background: ${dark ? 'rgba(245, 158, 11, 0.22)' : 'rgba(217, 119, 6, 0.13)'};
      color: ${dark ? '#fcd34d' : '#b45309'};
      border-color: ${dark ? 'rgba(251, 191, 36, 0.38)' : 'rgba(217, 119, 6, 0.3)'};
      font-weight: 750;
    `
  }
  return css`
    background: ${dark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(71, 85, 105, 0.11)'};
    color: ${dark ? '#cbd5e1' : '#334155'};
    border-color: ${dark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(71, 85, 105, 0.26)'};
    font-weight: 750;
  `
}

export const OutcomePill = styled.button<{
  $outcome: SideOutcome
  $active: boolean
}>`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 25px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.13s ease, color 0.13s ease, border-color 0.13s ease;

  ${({ $outcome, $active, theme }) =>
    $active
      ? activeOutcomeStyles($outcome, theme.mode === 'dark')
      : css`
          background: transparent;
          color: ${theme.colors.text.secondary};

          &:hover {
            color: ${theme.colors.text.primary};
            background: ${theme.mode === 'dark'
              ? 'rgba(255, 255, 255, 0.06)'
              : 'rgba(255, 255, 255, 0.8)'};
          }
        `}
`

export const SideBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`

export const FactionLine = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 380px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  select {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.light};
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;
  }
`

/* ── 소속 주체 칩 (가로 전체 폭에 여유 있게 한 줄로 흐른다) ── */

export const MemberList = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-width: 4px;
`

export const MemberChip = styled.span<{ $color: string }>`
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  height: 30px;
  padding: 0 5px 0 0;
  border-radius: 8px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.05)'};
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
  padding: 0 5px 0 11px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: inherit;

  &:not(:disabled) {
    cursor: pointer;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 260px;
  }

  svg {
    flex: 0 0 auto;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const ChipAction = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 21px;
  height: 21px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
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
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AddLink = styled.button<{ $color?: string }>`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 26px;
  padding: 0 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.12s ease, background 0.12s ease;

  &:hover,
  &:focus-visible {
    outline: none;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)'};
  }
`

export const QuickWrap = styled.div`
  position: relative;
  min-width: 0;
  max-width: 400px;
`

export const QuickInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 12.5px;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const UnassignDrop = styled.div<{ $dragOver?: boolean }>`
  padding: 6px 0;
  border-top: 1px dashed ${({ theme }) => theme.colors.border.light};
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const PeriodPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 520px;
  padding: 8px 0 4px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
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
  grid-template-columns: minmax(96px, 128px) minmax(0, 1fr);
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
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.light};
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;

    &:focus,
    &:focus-visible {
      outline: none;
      border-color: ${({ theme }) => theme.colors.text.primary};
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
    border: none;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 11.5px;
    font-weight: 650;
    cursor: pointer;

    &:hover {
      color: ${({ theme }) => theme.colors.text.primary};
    }

    &[data-primary] {
      background: ${({ theme }) => theme.colors.text.primary};
      color: ${({ theme }) => theme.colors.background.primary};
    }

    &[data-clear] {
      margin-right: auto;
      padding: 0 4px;
      background: transparent;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`
