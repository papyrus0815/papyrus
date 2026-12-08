/**
 * 가문 구성원 인포그래픽 모달 — 공통 styled components.
 */
import styled from 'styled-components'

const isDark = (mode: 'light' | 'dark') => mode === 'dark'

export const primarySoft = (mode: 'light' | 'dark') =>
  isDark(mode) ? 'rgba(255, 255, 255, 0.07)' : 'rgba(23, 23, 23, 0.05)'

/* ─── Stats strip ───────────────────────────────────────────────────────── */

export const StatsStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 18px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (isDark(theme.mode) ? '#1a1a1a' : '#fcfcfc')};
`

export const StatChip = styled.div<{ $accent?: boolean }>`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 11px;
  border-radius: 6px;
  background: ${({ theme, $accent }) =>
    $accent ? primarySoft(theme.mode) : theme.colors.background.primary};
  border: 1px solid
    ${({ theme, $accent }) =>
      $accent ? theme.colors.border.medium : theme.colors.border.light};
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`

export const StatLabel = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-weight: 500;
`

export const StatValue = styled.strong<{ $accent?: boolean }>`
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const StatSub = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11px;
  margin-left: 2px;
`

/* ─── Controls bar ──────────────────────────────────────────────────────── */

export const ControlsBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 18px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const SearchWrap = styled.div`
  position: relative;
  flex: 1;
  min-width: 200px;
  max-width: 320px;

  svg {
    position: absolute;
    left: 10px;
    top: 50%;
    transform: translateY(-50%);
    color: ${({ theme }) => theme.colors.text.tertiary};
    pointer-events: none;
  }
`

export const SearchInput = styled.input`
  width: 100%;
  height: 28px;
  padding: 0 10px 0 30px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  outline: none;
  transition: border-color 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

export const SortSelect = styled.select`
  height: 28px;
  padding: 0 26px 0 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  cursor: pointer;
  outline: none;
  appearance: none;
  background-image: ${({ theme }) =>
    `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='${encodeURIComponent(
      isDark(theme.mode) ? '#a3a3a3' : '#666666',
    )}' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M6 9l6 6 6-6'/></svg>")`};
  background-repeat: no-repeat;
  background-position: right 8px center;
`

export const ViewToggleGroup = styled.div`
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.primary};
  margin-left: auto;
`

export const ViewToggleBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 600;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  background: ${({ $active, theme }) =>
    $active ? (isDark(theme.mode) ? '#f0f0f0' : '#171717') : 'transparent'};
  color: ${({ $active, theme }) =>
    $active
      ? isDark(theme.mode)
        ? '#141414'
        : '#ffffff'
      : theme.colors.text.secondary};
  transition: background 0.15s ease, color 0.15s ease;

  &:hover:not([aria-pressed='true']) {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const Counter = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

/* ─── Body wrap ─────────────────────────────────────────────────────────── */

export const ViewBody = styled.div`
  padding: 16px 18px 20px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`
