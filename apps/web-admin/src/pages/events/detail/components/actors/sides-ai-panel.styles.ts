/**
 * 'AI로 진영 정리' 제안 — 진영별 묶음.
 * 카드 없이 진영마다 왼쪽 색 줄 + 위 hairline으로만 나눈다(카드 안 카드 금지). 색은 반영 뒤 진영 색.
 */
import styled from 'styled-components'

import { ledgerHairline, ledgerHairlineStrong } from '@/entities/event/ui/ledger-tokens'
import { withAlpha } from '@/shared/ui/sidebar-list/accent-color'

export const SideList = styled.div`
  display: flex;
  flex-direction: column;
`

export const SideBlock = styled.div<{ $color: string; $dimmed?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 11px 0 11px 14px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};

  &::before {
    content: '';
    position: absolute;
    left: 0;
    top: 11px;
    bottom: 11px;
    width: 3px;
    border-radius: 2px;
    background: ${({ $color }) => $color};
    opacity: ${({ $dimmed }) => ($dimmed ? 0.3 : 1)};
    transition: opacity 0.15s ease;
  }
`

/** 진영 머리 — 바꿀 것이 있으면 label(체크로 켜고 끔), 없으면 div */
export const SideHead = styled.label<{ $interactive?: boolean }>`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  min-width: 0;
  cursor: ${({ $interactive }) => ($interactive ? 'pointer' : 'default')};

  input {
    flex: 0 0 auto;
    margin: 0;
    accent-color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const ColorDot = styled.span<{ $color: string }>`
  flex: 0 0 auto;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
`

export const SideName = styled.span<{ $dimmed?: boolean }>`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.5 : 1)};
  text-decoration: ${({ $dimmed }) => ($dimmed ? 'line-through' : 'none')};
`

export const NewBadge = styled.span<{ $color: string }>`
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid ${({ $color }) => withAlpha($color, 0.45)};
  color: ${({ $color, theme }) => (theme.mode === 'dark' ? theme.colors.text.primary : $color)};
  font-size: 11px;
  font-weight: 650;
`

export const OutcomeNote = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const SideBody = styled.div<{ $dimmed?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 7px;
  opacity: ${({ $dimmed }) => ($dimmed ? 0.45 : 1)};
  transition: opacity 0.15s ease;
`

export const SideMeta = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const MemberWrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

export const MemberChip = styled.button<{ $color: string; $on: boolean; $static?: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px ${({ $static }) => ($static ? 'dashed' : 'solid')}
    ${({ theme, $on, $color }) => ($on ? withAlpha($color, 0.5) : ledgerHairlineStrong(theme.mode))};
  background: ${({ theme, $on, $static, $color }) =>
    $on && !$static ? withAlpha($color, theme.mode === 'dark' ? 0.2 : 0.08) : 'transparent'};
  color: ${({ theme, $on }) => ($on ? theme.colors.text.primary : theme.colors.text.tertiary)};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  text-decoration: ${({ $on }) => ($on ? 'none' : 'line-through')};
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  svg {
    flex: 0 0 auto;
    opacity: 0.65;
  }
`

export const ChipNote = styled.span`
  font-size: 11px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
