/**
 * 상세의 AI 패널(빈 칸 채우기·서술 한 번에 쓰기) 공용 스타일.
 * 단락 AI 초안(event-background-ai-composer)과 같은 결 — 카드 없이 위아래 hairline과 간격으로만 나눈다
 * (카드 안 카드 금지).
 */
import { FiRefreshCw } from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentHover,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`

const sweep = keyframes`
  0% { transform: translateX(-100%); }
  100% { transform: translateX(250%); }
`

const shimmer = keyframes`
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
`

export const SpinIcon = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`

export const Panel = styled.section`
  position: relative;
  margin: 0 0 24px;
  padding: 14px 0 0;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 12px;

  & > :last-child {
    margin-bottom: 14px;
  }
`

export const ProgressLine = styled.div<{ $loading?: boolean }>`
  position: absolute;
  top: -1px;
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;
  pointer-events: none;

  ${({ $loading, theme }) =>
    $loading &&
    css`
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        width: 40%;
        background: linear-gradient(
          90deg,
          transparent,
          ${ledgerAccent(theme.mode)},
          transparent
        );
        animation: ${sweep} 1.2s ease-in-out infinite;
      }
    `}
`

export const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
`

export const TitleLine = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

export const AccentIcon = styled.span`
  display: inline-flex;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

export const TitleText = styled.span`
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const Meta = styled.span`
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const Controls = styled.div`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
`

export const CloseIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

export const Hint = styled.p`
  margin: 0;
  max-width: 680px;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SkeletonBlock = styled.div`
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 9px;
`

export const SkeletonCaption = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SkeletonLine = styled.span<{ $width: string }>`
  display: block;
  width: ${({ $width }) => $width};
  height: 10px;
  border-radius: 5px;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  animation: ${shimmer} 1.4s ease-in-out infinite;
`

export const Notice = styled.p<{ $tone?: 'error' | 'muted' }>`
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme, $tone }) =>
    $tone === 'error' ? theme.colors.error : theme.colors.text.secondary};
`

/** 결과 묶음 — 왼쪽 이름 칸 + 오른쪽 항목들. 묶음 사이는 hairline 한 줄 */
export const Group = styled.div`
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: 4px 16px;
  padding-top: 10px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const GroupLabel = styled.span`
  padding-top: 5px;
  font-size: 12px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const GroupBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

export const CheckRow = styled.label<{ $dimmed?: boolean }>`
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 4px 0;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.primary};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.5 : 1)};
  cursor: pointer;

  input {
    flex: 0 0 auto;
    margin: 0;
    transform: translateY(2px);
    accent-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

export const RowMain = styled.span`
  font-weight: 600;
`

export const RowSub = styled.span`
  min-width: 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const ChipWrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 3px 0;
`

export const ToggleChip = styled.button<{ $on: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $on }) =>
      $on ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $on }) => ($on ? ledgerAccentSubtle(theme.mode) : 'transparent')};
  color: ${({ theme, $on }) =>
    $on ? ledgerAccent(theme.mode) : theme.colors.text.tertiary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  text-decoration: ${({ $on }) => ($on ? 'none' : 'line-through')};
  cursor: pointer;
`

export const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

export const FooterActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

export const PrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#1b1c1d' : '#ffffff')};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const GhostBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const TextLinkBtn = styled.button`
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const ExtraTextArea = styled.textarea`
  width: 100%;
  min-height: 64px;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  line-height: 1.55;
  resize: vertical;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }
`

/** 히어로 오른쪽 '인용 복사' 곁의 AI 진입점 — 같은 크기, 강조색 글자로만 구분 */
export const HeroAiTrigger = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 6px;
  border: 0;
  background: ${({ theme, $active }) => ($active ? ledgerAccentSubtle(theme.mode) : 'transparent')};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.16s ease;

  svg {
    width: 13px;
    height: 13px;
  }

  &:hover {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
    outline-offset: 1px;
  }

  @container eventdetail (max-width: 720px) {
    span {
      display: none;
    }
  }
`
