import { Link } from 'react-router-dom'
import styled, { css, keyframes } from 'styled-components'

import {
  DIGIT_DISPLAY,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSubtleFill,
  MOTION,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { toolbarControlHeight } from '@/pages/events/styles/theme'

import * as S from '../../styles'
import { nameToneCss } from '../name-tone'
import { CLAMP_LINES } from './actors.lib'

export const mutedTextColor = (mode: 'light' | 'dark') =>
  mode === 'dark' ? 'rgba(255,255,255,0.64)' : 'rgba(0, 0, 0, 0.62)'

export type RoleVisualTone = 'blue' | 'rose' | 'emerald' | 'amber' | 'violet' | 'neutral'

export function roleVisualToneOf(role: string | null | undefined): RoleVisualTone {
  switch (role) {
    case 'INITIATOR':
      return 'blue'
    case 'TARGET':
    case 'VICTIM':
      return 'rose'
    case 'BENEFICIARY':
    case 'FOUNDED':
      return 'emerald'
    case 'MEDIATOR':
    case 'OBSERVER':
      return 'amber'
    case 'DISSOLVED':
      return 'violet'
    default:
      return 'neutral'
  }
}

const roleToneStyles = (tone: RoleVisualTone, mode: 'light' | 'dark') => {
  switch (tone) {
    case 'blue':
      return css`
        color: ${mode === 'dark' ? '#e5e5e5' : '#1f1f1f'};
        background: ${mode === 'dark' ? 'rgba(128, 128, 128, 0.16)' : 'rgba(128, 128, 128, 0.08)'};
      `
    case 'rose':
      return css`
        color: ${mode === 'dark' ? '#fca5a5' : '#b91c1c'};
        background: ${mode === 'dark' ? 'rgba(239,68,68,0.16)' : 'rgba(220,38,38,0.08)'};
      `
    case 'emerald':
      return css`
        color: ${mode === 'dark' ? '#6ee7b7' : '#047857'};
        background: ${mode === 'dark' ? 'rgba(16,185,129,0.16)' : 'rgba(5,150,105,0.08)'};
      `
    case 'amber':
      return css`
        color: ${mode === 'dark' ? '#fcd34d' : '#b45309'};
        background: ${mode === 'dark' ? 'rgba(245,158,11,0.16)' : 'rgba(217,119,6,0.08)'};
      `
    case 'violet':
      return css`
        color: ${mode === 'dark' ? '#f0f0f0' : '#1f1f1f'};
        background: ${mode === 'dark' ? 'rgba(128, 128, 128, 0.16)' : 'rgba(128, 128, 128, 0.08)'};
      `
    default:
      return css`
        color: ${mutedTextColor(mode)};
        background: ${ledgerSubtleFill(mode)};
      `
  }
}

/* ─── Section Top Header & Compact Unified Command Toolbar ─── */

export const ActorsCanvas = styled.div`
  ${S.breakout}
  display: flex;
  flex-direction: column;
  gap: 40px;

  @media (max-width: 768px) {
    gap: 32px;
  }
`

export const ActorsHeader = styled.div`
  ${S.breakout}
  padding-left: ${S.breakoutGutter};
  margin-bottom: -8px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
`

export const ActorsHeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 200px;
`

export const ActorsHeaderRight = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`

export const ActorsSubtitle = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const ActorsSummary = styled.span`
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
  ${DIGIT_DISPLAY}
`

export const CommandToolbarRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

export const CommandToolbarLeft = styled.div`
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;

  @media (max-width: 640px) {
    flex: 1 1 100%;
  }
`

export const CommandToolbarRight = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`

export const HeaderControlBtn = styled.button<{ $active?: boolean; $primary?: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  ${toolbarControlHeight}
  padding: 0 10px;
  border-radius: ${RADIUS.SM};
  /* 강조(active)도 테두리 없이 옅은 면만 — 툴바에 상자 하나만 테두리를 두르면 그것만 튀었다 */
  border: 1px solid transparent;
  background: ${({ theme, $active, $primary }) =>
    $primary
      ? ledgerAccent(theme.mode)
      : $active
        ? ledgerAccentSubtle(theme.mode)
        : 'transparent'};
  color: ${({ theme, $active, $primary }) =>
    $primary
      ? theme.mode === 'dark'
        ? ledgerBackground('dark')
        : '#ffffff'
      : $active
        ? ledgerAccent(theme.mode)
        : theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease,
    border-color ${MOTION.fast} ease,
    opacity ${MOTION.fast} ease;

  &:hover {
    ${({ theme, $primary, $active }) =>
      $primary
        ? css`
            opacity: 0.92;
          `
        : css`
            color: ${$active ? ledgerAccent(theme.mode) : theme.colors.text.primary};
            background: ${$active
              ? ledgerAccentSubtle(theme.mode)
              : ledgerHoverFill(theme.mode)};
          `}
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }

  svg {
    width: 14px;
    height: 14px;
  }
`

export const ManageBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 8px 12px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  line-height: 1.5;

  strong {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    font-weight: 700;
  }
`

/* ─── Pure Flat Hairline Ledger Sections (Zero Outer Card Box) ─── */

export const ActorSectionCard = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
  outline: ${({ $dragOver, theme }) =>
    $dragOver ? `2px dashed ${ledgerAccent(theme.mode)}` : 'none'};
  outline-offset: 4px;
`

export const ActorSectionHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 0 2px 2px;
`

export const ActorSectionTitleGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

export const ActorSectionTitleRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

export const SectionHintText = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const GroupLabel = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.012em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const GroupCount = styled.span<{ $muted?: boolean }>`
  display: inline-flex;
  align-items: center;
  padding: ${({ $muted }) => ($muted ? '0' : '1px 7px')};
  border-radius: ${RADIUS.PILL};
  background: ${({ theme, $muted }) =>
    $muted ? 'transparent' : ledgerAccentSubtle(theme.mode)};
  font-size: 11px;
  font-weight: ${({ $muted }) => ($muted ? 500 : 700)};
  color: ${({ theme, $muted }) =>
    $muted ? mutedTextColor(theme.mode) : ledgerAccent(theme.mode)};
  ${DIGIT_DISPLAY}
`

export const GroupCaption = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const ActorSectionHeadActions = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

export const ActorSectionBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
`

export const EmptyActorsCard = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 10px;
  padding: 10px 0;
  background: transparent;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
  font-size: 12.5px;
  line-height: 1.6;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

export const EmptyGroupLine = styled.div`
  padding: 6px 0;
  background: transparent;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

/* ─── Side Confrontation Open Columns & Zero-Border Cast Lists ─── */

export const SideColumns = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 32px 44px;
  padding-top: 6px;
  align-items: start;

  @container eventdetail (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const SideGroup = styled.div<{ $rest?: boolean; $dragOver?: boolean; $color?: string }>`
  position: relative;
  min-width: 0;
  padding: 0;
  background: transparent;
  outline: ${({ $dragOver, theme }) =>
    $dragOver ? `2px dashed ${ledgerAccent(theme.mode)}` : 'none'};
  outline-offset: 4px;
  ${({ $rest }) => ($rest ? 'grid-column: 1 / -1;' : '')}
`

export const SideHead = styled.div<{ $color?: string }>`
  margin: 0;
  padding: 4px 0 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const SideHeadTitle = styled.h4`
  margin: 0;
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 16.5px;
  font-weight: 800;
  letter-spacing: -0.018em;
  color: ${({ theme }) => theme.colors.text.primary};
  min-width: 0;
`

export const SideHeadRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

export const SideSwatch = styled.span<{ $color: string }>`
  flex-shrink: 0;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
`

export const SideOutcomeTag = styled.span<{ $outcome?: string | null }>`
  padding: 2px 8px;
  border-radius: ${RADIUS.PILL};
  font-size: 11px;
  font-weight: 750;
  cursor: ${({ title }) => (title ? 'help' : 'default')};
  background: ${({ $outcome, theme }) =>
    $outcome === 'VICTORY'
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.2)'
        : 'rgba(16, 185, 129, 0.12)'
      : $outcome === 'DEFEAT'
        ? theme.mode === 'dark'
          ? 'rgba(244, 63, 94, 0.2)'
          : 'rgba(244, 63, 94, 0.11)'
        : $outcome
          ? theme.mode === 'dark'
            ? 'rgba(245, 158, 11, 0.18)'
            : 'rgba(245, 158, 11, 0.12)'
          : ledgerSubtleFill(theme.mode)};
  color: ${({ $outcome, theme }) =>
    $outcome === 'VICTORY'
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : $outcome === 'DEFEAT'
        ? theme.mode === 'dark'
          ? '#fb7185'
          : '#be123c'
        : $outcome
          ? theme.mode === 'dark'
            ? '#fcd34d'
            : '#b45309'
          : theme.colors.text.secondary};
`

export const SideQuickAddBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 26px;
  padding: 0 8px;
  border-radius: ${RADIUS.XS};
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const SideCountryList = styled.ol<{ $restGrid?: boolean }>`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  ${SideGroup}[data-side-group='rest'] > & {
    @container eventdetail (min-width: 1180px) {
      &:has(> li:nth-child(2)) {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px 24px;
        align-items: start;
      }
    }
  }
`

export const CountryList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  @container eventdetail (min-width: 1280px) {
    &:not([data-manage]):has(> li:nth-child(2)) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 28px;
      align-items: start;
    }
  }
`

export const PersonList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  @container eventdetail (min-width: 1180px) {
    &:not([data-manage]):has(> li:nth-child(2)) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 28px;
      align-items: start;
    }
  }

  @container eventdetail (min-width: 1680px) {
    &:not([data-manage]):has(> li:nth-child(6)) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
`

/* ─── Shared Row Controls (Clean Single-Row + ⋯ Consolidation) ─── */

export const RowTopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
`

export const RowControls = styled.div`
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: opacity ${MOTION.fast} ease;
`

/*
 * 행 버튼(인물·참여 바꾸기·⋯)은 그 행에 마우스가 오거나 키보드 포커스가 들어올 때만 보인다 — 14개국·15명 사건에서
 * 상시 노출 버튼이 40개를 넘어 이름·서술보다 먼저 눈에 걸렸다. 터치(hover 없음)·정렬 모드(data-pinned)·
 * 메뉴가 열린 동안(aria-expanded)은 늘 보인다. opacity만 바꿔 자리는 지킨다(행 높이·줄바꿈이 흔들리지 않게).
 */
const revealRowControlsOnHover = css`
  @media (hover: hover) and (pointer: fine) {
    ${RowControls}:not([data-pinned]) {
      opacity: 0;
    }

    &:hover ${RowControls}, &:focus-within ${RowControls}, ${RowControls}:has([aria-expanded='true']) {
      opacity: 1;
    }
  }
`

export const DragGrip = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 24px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: grab;

  &:active {
    cursor: grabbing;
  }

  svg {
    width: 15px;
    height: 15px;
  }
`

export const GhostRowBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 26px;
  padding: 0 7px;
  border-radius: ${RADIUS.XS};
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }

  svg {
    width: 12.5px;
    height: 12.5px;
  }
`

export const SemanticRolePill = styled.button<{ $tone: RoleVisualTone; $active?: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  ${({ $tone, theme }) => roleToneStyles($tone, theme.mode)}
  ${({ $active, theme }) =>
    $active &&
    css`
      box-shadow: 0 0 0 2px ${ledgerAccentSubtle(theme.mode)};
    `}

  svg {
    width: 10px;
    height: 10px;
    opacity: 0.75;
  }

  &:hover {
    filter: brightness(0.96);
  }
`

export const QuickSideAssignBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px;
  border-radius: ${RADIUS.PILL};
  border: none;
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    opacity: 0.88;
  }
`

/* ─── Country Row (Pure Typographic Open Row + Clean Indented Delegation) ─── */

export const CountryRow = styled.li<{ $dragOver?: boolean; $editing?: boolean; $wide?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  ${({ $editing }) => ($editing ? 'grid-column: 1 / -1;' : '')}
  border-radius: 10px;
  background: ${({ theme, $editing }) =>
    $editing ? ledgerSubtleFill(theme.mode) : 'transparent'};
  outline: ${({ $dragOver, theme }) =>
    $dragOver ? `2px dashed ${ledgerAccent(theme.mode)}` : 'none'};
  outline-offset: -2px;
  transition: background ${MOTION.fast} ease;

  &:hover {
    background: ${({ theme, $editing }) =>
      $editing ? ledgerSubtleFill(theme.mode) : ledgerHoverFill(theme.mode)};
  }

  &[data-manage='true'][draggable='true'] {
    cursor: grab;
  }
  &[data-manage='true'][draggable='true']:active {
    cursor: grabbing;
  }
`

export const CountryCard = styled.div<{ $hasDelegates?: boolean }>`
  position: relative;
  padding: ${({ $hasDelegates }) => ($hasDelegates ? '9px 6px 3px' : '9px 6px')};
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  ${revealRowControlsOnHover}
`

export const CountryBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`

export const CountryNameLine = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;
  min-width: 0;
  font-size: 14.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const CountryFlag = styled.span<{ $monogram?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-right: 7px;
  border-radius: 6px;
  background: ${({ theme, $monogram }) =>
    $monogram ? ledgerSubtleFill(theme.mode) : 'transparent'};
  font-style: normal;
  vertical-align: middle;
  flex-shrink: 0;
  ${({ $monogram, theme }) =>
    $monogram
      ? css`
          font-size: 11.5px;
          font-weight: 800;
          color: ${theme.colors.text.secondary};
        `
      : css`
          font-size: 17px;
        `}
`

export const CountryLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  color: inherit;
  text-decoration: none;
  font-weight: inherit;
  line-height: 1.3;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
    outline: none;
  }
`

export const HistoricalCountryName = styled(CountryLink)``

export const CountryRoleTag = styled.span<{ $tone?: RoleVisualTone }>`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid transparent;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  ${({ $tone = 'neutral', theme }) => roleToneStyles($tone, theme.mode)}
`

export const CountryFacts = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  padding-left: 31px;
  font-size: 11.5px;
  line-height: 1.4;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const FactTag = styled.span<{ $color?: string }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 6px;
  border-radius: ${RADIUS.XS};
  font-size: 11px;
  font-weight: 600;
  line-height: 19px;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  ${({ $color }) =>
    $color
      ? `&::before { content: ''; width: 6px; height: 6px; border-radius: 2px; background: ${$color}; }`
      : ''}
`

export const CountryForceInline = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 1px 0 0 31px;
  max-width: 360px;
`

export const CountryForceHead = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    font-size: 12px;
    font-weight: 800;
    color: ${({ theme }) => theme.colors.text.primary};
    ${DIGIT_DISPLAY}
  }
`

export const CountryForceTrack = styled.div`
  height: 4px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0, 0, 0, 0.06)'};
  overflow: hidden;
`

const forceFillGrow = keyframes`
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
`

export const CountryForceFill = styled.div<{ $color?: string | null }>`
  height: 100%;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme, $color }) => $color || ledgerAccent(theme.mode)};
  transform-origin: left center;
  transition: width 0.36s cubic-bezier(0.22, 1, 0.36, 1);

  @media (prefers-reduced-motion: no-preference) {
    animation: ${forceFillGrow} 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

export const CountryMetaFlow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 5px;
  padding-left: 31px;
  font-size: 11.5px;
  line-height: 1.48;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const CountryMetaSep = styled.span`
  opacity: 0.42;
  user-select: none;
`

export const SideInlineCue = styled.span<{ $color?: string }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
  ${({ $color }) =>
    $color
      ? `&::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: ${$color}; }`
      : ''}
`

export const FigureInlineSpan = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 3.5px;
  color: ${({ theme }) => mutedTextColor(theme.mode)};

  strong {
    font-size: 11.5px;
    font-weight: 760;
    color: ${({ theme }) => theme.colors.text.primary};
    ${DIGIT_DISPLAY}
  }
`

export const FigureInlineBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: baseline;
  gap: 3.5px;
  margin: 0 -3px;
  padding: 0 3px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
  cursor: pointer;
  transition: background ${MOTION.fast} ease;

  strong {
    font-size: 11.5px;
    font-weight: 760;
    color: ${({ theme }) => theme.colors.text.primary};
    ${DIGIT_DISPLAY}
  }

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

export const PeriodInlineEditor = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 4px 0 2px 31px;
  padding: 10px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
`

export const PeriodInlineGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(110px, 140px) minmax(0, 1fr);
  gap: 6px 8px;
  align-items: center;

  @container eventdetail (max-width: 480px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const PeriodInlineField = styled.label`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  span {
    font-size: 10.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.24)' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;
    ${DIGIT_DISPLAY}

    &:focus {
      outline: none;
      border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    }
  }
`

export const PeriodInlineActions = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;

  button {
    height: 25px;
    padding: 0 9px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    background: transparent;
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 11.5px;
    font-weight: 650;
    cursor: pointer;

    &:hover {
      background: ${({ theme }) => ledgerHoverFill(theme.mode)};
      color: ${({ theme }) => theme.colors.text.primary};
    }

    &[data-primary] {
      border-color: transparent;
      background: ${({ theme }) => ledgerAccent(theme.mode)};
      color: #ffffff;

      &:hover {
        opacity: 0.92;
      }
    }

    &[data-clear] {
      margin-right: auto;
      border-color: transparent;
      padding: 0 6px;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`

export const HeadInlineGroup = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
`

export const HeadNameBtn = styled.button`
  appearance: none;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

export const HeadQuickLinkBtn = styled.button`
  appearance: none;
  margin: 0;
  padding: 0 4px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 680;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

export const CountryRoleLine = styled.div<{ $hasContent: boolean }>`
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding-left: 31px;
  font-size: 14px;
  line-height: 1.56;
  letter-spacing: -0.005em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const CountryNoteLine = styled.div<{ $hasContent: boolean }>`
  box-sizing: border-box;
  padding-left: 31px;
  font-size: 13px;
  line-height: 1.52;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

/** 나라 행 아래에 선·상자 없이 순수 들여쓰기로 이어지는 소속 대표·인물 */
export const DelegationSection = styled.div`
  margin: 0 6px 8px 31px;
  padding: 0;
`

export const DelegationCaption = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 1px 6px 3px;
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const DelegationList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  @container eventdetail (min-width: 1440px) {
    &:has(> li:nth-child(2)) {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 2px 18px;
      align-items: start;

      > li[data-more] {
        grid-column: 1 / -1;
      }
    }
  }
`

export const DelegationMore = styled.button`
  align-self: flex-start;
  margin-top: 2px;
  padding: 2px 6px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: none;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

/* ─── Person Row (Flat Hairline Row & Indented Delegate Row) ─── */

export const PersonRow = styled.li<{
  $compact?: boolean
  $dragOver?: boolean
  $editing?: boolean
}>`
  position: relative;
  display: block;
  min-width: 0;
  ${({ $editing }) => ($editing ? 'grid-column: 1 / -1;' : '')}
  padding: ${({ $compact }) => ($compact ? '5px 8px' : '11px 10px')};
  border-radius: ${({ $compact }) => ($compact ? RADIUS.XS : '10px')};
  background: ${({ theme, $editing }) =>
    $editing ? ledgerSubtleFill(theme.mode) : 'transparent'};
  outline: ${({ $dragOver, theme }) =>
    $dragOver ? `2px dashed ${ledgerAccent(theme.mode)}` : 'none'};
  outline-offset: -2px;
  transition: background ${MOTION.fast} ease;

  &[draggable='true'] {
    cursor: grab;
  }
  &[draggable='true']:active {
    cursor: grabbing;
  }

  &:hover {
    background: ${({ theme, $editing }) =>
      $editing ? ledgerSubtleFill(theme.mode) : ledgerHoverFill(theme.mode)};
  }

  ${revealRowControlsOnHover}
`

export const PersonBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

export const PersonNameLine = styled.div<{ $compact?: boolean }>`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 7px;
  min-width: 0;
`

export const PersonAvatarBtn = styled.button`
  flex: none;
  align-self: center;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  display: inline-flex;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

export const PersonAvatar = styled.span<{
  $hasImage: boolean
  $compact?: boolean
  $memorial?: boolean
}>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${({ $compact }) => ($compact ? '22px' : '28px')};
  height: ${({ $compact }) => ($compact ? '22px' : '28px')};
  overflow: hidden;
  border-radius: 50%;
  /* 사진이 없으면 이름에서 뽑은 옅은 색 동그라미(--name-hue는 줄에서 건다) */
  ${({ theme, $hasImage }) => ($hasImage ? 'background: transparent;' : nameToneCss(theme.mode))}
  font-size: ${({ $compact }) => ($compact ? '10.5px' : '12px')};
  font-weight: 800;
  line-height: 1;
  transition:
    filter ${MOTION.fast} ease,
    box-shadow ${MOTION.fast} ease;

  ${({ $memorial, theme }) =>
    $memorial &&
    css`
      filter: grayscale(82%) contrast(0.95);
      box-shadow: 0 0 0 1px
        ${theme.mode === 'dark' ? 'rgba(244, 244, 245, 0.28)' : 'rgba(24, 24, 27, 0.22)'};

      ${PersonRow}:hover &,
      ${PersonAvatarBtn}:focus-visible & {
        filter: grayscale(0%) contrast(1);
      }
    `}

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

export const PersonNameBtn = styled.button<{ $compact?: boolean }>`
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  font-size: ${({ $compact }) => ($compact ? '13px' : '14.5px')};
  font-weight: ${({ $compact }) => ($compact ? 650 : 750)};
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  text-align: left;
  line-height: 1.3;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
    outline: none;
  }
`

export const PersonMetaLine = styled.div<{ $compact?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  padding-left: ${({ $compact }) => ($compact ? '28px' : '31px')};
  font-size: 11.5px;
  line-height: 1.42;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const OfficeAtEvent = styled.span`
  font-weight: 500;
`

export const PersonRoleLine = styled.div<{ $compact?: boolean }>`
  box-sizing: border-box;
  padding-left: ${({ $compact }) => ($compact ? '28px' : '31px')};
  font-size: 12.5px;
  line-height: 1.48;
  letter-spacing: -0.005em;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 600;
`

export const PersonNoteLine = styled.div<{ $hasContent: boolean; $compact?: boolean }>`
  box-sizing: border-box;
  padding-left: ${({ $compact }) => ($compact ? '28px' : '31px')};
  /* 인물 행적은 나라 설명(14px·본문색) 한 단 아래 — 같은 크기·색이라 나라·인물 문단이 한 벽으로 붙어 보였다 */
  font-size: 13.5px;
  line-height: 1.58;
  letter-spacing: -0.005em;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: flex;
  flex-direction: column;
`

export const PersonDeathCauseLine = styled.div<{ $compact?: boolean }>`
  box-sizing: border-box;
  padding-left: ${({ $compact }) => ($compact ? '28px' : '31px')};
  display: flex;
  align-items: baseline;
  gap: 5px;
  font-size: 11.5px;
  line-height: 1.45;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const AddInfoButton = styled.button<{ $compact?: boolean; $inline?: boolean }>`
  align-self: flex-start;
  margin-left: ${({ $inline, $compact }) => ($inline ? '0' : $compact ? '28px' : '31px')};
  padding: 1px 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 550;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  transition: color ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

/* ─── Alerts & Badges ─── */

export const MismatchNote = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  font-size: 10.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.alert.warning.fg};
  background: ${({ theme }) => theme.colors.alert.warning.bg};
  border-radius: ${RADIUS.PILL};
  white-space: nowrap;
`

export const ReplaceCountryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border: none;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 10.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    opacity: 0.88;
  }
`

/**
 * 사건 중 사망 배지.
 * - 사건에 의한 사망(!$during): 자극적인 붉은색 대신 연대표 DeathMark와 결을 맞춘 먹색 추모 원장 알약(4면 1px solid + 조화 아이콘).
 * - 기간 중 별세($during): 사건과 무관하게 기간만 겹친 병사·자연사는 테두리 없는 옅은 회색 보조 알약.
 */
export const DeathAtEventBadge = styled.span<{ $during?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  font-size: 10.5px;
  font-weight: ${({ $during }) => ($during ? 600 : 700)};
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $during }) =>
    $during ? theme.colors.text.secondary : theme.mode === 'dark' ? '#e4e4e7' : '#27272a'};
  background: ${({ theme, $during }) =>
    $during
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.05)'
        : 'rgba(15, 23, 42, 0.04)'
      : theme.mode === 'dark'
        ? 'rgba(244, 244, 245, 0.09)'
        : 'rgba(24, 24, 27, 0.055)'};
  border: 1px solid
    ${({ theme, $during }) =>
      $during
        ? 'transparent'
        : theme.mode === 'dark'
          ? 'rgba(244, 244, 245, 0.2)'
          : 'rgba(24, 24, 27, 0.16)'};
  border-radius: ${RADIUS.PILL};
  white-space: nowrap;
  cursor: ${({ title }) => (title ? 'help' : 'default')};

  svg {
    flex-shrink: 0;
    opacity: 0.85;
  }
`

/* ─── Flat Inline ActorEditPanel (No Nested Card Box, Unified 34px Inputs) ─── */

export const EditPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
  padding: 8px 2px 4px;
  background: transparent;
`

export const EditPanelHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const EditGrid = styled.div`
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: start;
  gap: 8px 14px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 5px;
  }
`

export const EditField = styled.div`
  display: contents;
`

export const EditInlinePair = styled.div`
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const EditInlineField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

export const EditLabel = styled.label`
  padding-top: 7px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.secondary};

  @media (max-width: 560px) {
    padding-top: 4px;
  }
`

export const EditInlineLabel = styled.label`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const ChoiceChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
`

export const ChoiceChip = styled.button<{ $selected: boolean; $muted?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 27px;
  padding: 0 10px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid
    ${({ $selected, $muted, theme }) =>
      $selected && !$muted
        ? ledgerAccent(theme.mode)
        : ledgerHairlineStrong(theme.mode)};
  background: ${({ $selected, $muted, theme }) =>
    !$selected
      ? theme.colors.background.primary
      : $muted
        ? ledgerHoverFill(theme.mode)
        : ledgerAccentSubtle(theme.mode)};
  color: ${({ $selected, $muted, theme }) =>
    $selected && !$muted
      ? ledgerAccent(theme.mode)
      : $muted
        ? mutedTextColor(theme.mode)
        : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $selected, $muted }) => ($selected && !$muted ? 700 : 550)};
  white-space: nowrap;
  cursor: ${({ $selected }) => ($selected ? 'default' : 'pointer')};

  &:hover {
    border-color: ${({ $selected, theme }) =>
      $selected ? undefined : ledgerAccentBorder(theme.mode)};
    color: ${({ $selected, theme }) =>
      $selected ? undefined : theme.colors.text.primary};
  }
`

const editControl = css`
  width: 100%;
  box-sizing: border-box;
  padding: 6px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.5;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    box-shadow: 0 0 0 2px ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  }
`

export const EditInput = styled.input`
  ${editControl}
  ${toolbarControlHeight}
  padding-top: 0;
  padding-bottom: 0;
`

export const EditTextarea = styled.textarea`
  ${editControl}
  min-height: 60px;
  resize: none;
  overflow: hidden;
`

export const EditFoot = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
`

export const EditHint = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`

export const EditDone = styled.button`
  flex: none;
  ${toolbarControlHeight}
  padding: 0 15px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) =>
      `color-mix(in srgb, ${ledgerAccent(theme.mode)} 16%, transparent)`};
  }
`

/* ─── Clamped Prose ─── */

export const ProseClamp = styled.div<{ $collapsed: boolean; $faded: boolean }>`
  ${({ $collapsed }) =>
    $collapsed &&
    css`
      max-height: calc(${CLAMP_LINES} * 1lh + 4px);
      overflow: hidden;
    `}
  /*
   * 넘칠 때 — 마지막 줄 끝 글자를 가로 그라데이션으로 흐리던 것을 걷었다('수개월~'처럼 반쯤 지워진 글자 위에
   * '더 보기'가 얹혔다). 높이를 줄 수로 못박고, 오른쪽 아래에 '… 더 보기'를 띄워(float) 마지막 줄 글이 그 앞에서
   * 낱말 단위로 끊기게 한다. 앞의 빈 float(::before)가 단추를 맨 아래 줄로 내린다.
   */
  ${({ $faded }) =>
    $faded &&
    css`
      height: calc(${CLAMP_LINES} * 1lh);
      max-height: none;

      &::before {
        content: '';
        float: right;
        width: 0;
        height: calc(100% - 1lh);
      }
    `}

  &:focus-within {
    max-height: none;
    mask-image: none;
  }

  &:focus-within + * {
    display: none;
  }

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const ClampHost = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
`

/** 접힌 글 마지막 줄 끝의 '… 더 보기' — ProseClamp 안에서 오른쪽 아래로 뜬다 */
export const InlineMoreToggle = styled.button`
  float: right;
  clear: right;
  height: 1lh;
  margin-left: 6px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  font-style: normal;
  color: ${({ theme }) => mutedTextColor(theme.mode)};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

export const MoreToggle = styled.button`
  align-self: flex-start;
  margin-top: 2px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  font-style: normal;
  color: ${({ theme }) => mutedTextColor(theme.mode)};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

export const ShowAllToggle = styled.button`
  display: block;
  width: 100%;
  ${toolbarControlHeight}
  padding: 0 12px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
  font-weight: 650;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.secondary};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

/* ─── Compact Ghost Add Chips for Secondary Institutional & Network Links ─── */

export const CollapsedActorSlot = styled.div`
  display: inline-flex;
  align-items: center;
  padding: 0;
`

export const CollapsedActorInfo = styled.div`
  display: none;
`

export const CollapsedActorChipBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  margin: 0 -4px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition:
    background ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  svg {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    flex-shrink: 0;
  }

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

/**
 * 진영 묶음 끝 '소속국과 다른 편' 머리 — 내전처럼 소속국과 반대편에 선 인물을 그 진영 안에 세울 때.
 * 나라 줄과 구분되는 작은 꼬리표일 뿐, 묶음을 하나 더 세우지 않는다.
 */
export const CrossSideLabel = styled.li`
  margin: 6px 0 2px;
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => mutedTextColor(theme.mode)};
`
