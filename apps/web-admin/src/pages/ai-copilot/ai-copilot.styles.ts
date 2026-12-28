import styled, { css, keyframes } from 'styled-components'

import {
  BODY_TEXT,
  DIGIT_DISPLAY,
  MOTION,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerChipFill,
  ledgerHairline,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerRowWash,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'

const ROUND_SANS =
  "'Google Sans', 'Pretendard Variable', Pretendard, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif"

export type MoodTone = 'indigo' | 'amber' | 'sky' | 'violet' | 'rose' | 'emerald'

const MOOD_COLORS: Record<
  MoodTone,
  {
    lightBg: string
    lightFg: string
    lightBorder: string
    darkBg: string
    darkFg: string
    darkBorder: string
  }
> = {
  indigo: {
    lightBg: 'rgba(99, 102, 241, 0.1)',
    lightFg: '#4f46e5',
    lightBorder: 'rgba(99, 102, 241, 0.22)',
    darkBg: 'rgba(129, 140, 248, 0.15)',
    darkFg: '#a5b4fc',
    darkBorder: 'rgba(129, 140, 248, 0.28)',
  },
  amber: {
    lightBg: 'rgba(245, 158, 11, 0.12)',
    lightFg: '#b45309',
    lightBorder: 'rgba(245, 158, 11, 0.25)',
    darkBg: 'rgba(251, 191, 36, 0.15)',
    darkFg: '#fcd34d',
    darkBorder: 'rgba(251, 191, 36, 0.28)',
  },
  sky: {
    lightBg: 'rgba(14, 165, 233, 0.11)',
    lightFg: '#0284c7',
    lightBorder: 'rgba(14, 165, 233, 0.24)',
    darkBg: 'rgba(56, 189, 248, 0.15)',
    darkFg: '#7dd3fc',
    darkBorder: 'rgba(56, 189, 248, 0.28)',
  },
  violet: {
    lightBg: 'rgba(139, 92, 246, 0.11)',
    lightFg: '#7c3aed',
    lightBorder: 'rgba(139, 92, 246, 0.24)',
    darkBg: 'rgba(167, 139, 250, 0.15)',
    darkFg: '#c4b5fd',
    darkBorder: 'rgba(167, 139, 250, 0.28)',
  },
  rose: {
    lightBg: 'rgba(244, 63, 94, 0.1)',
    lightFg: '#e11d48',
    lightBorder: 'rgba(244, 63, 94, 0.22)',
    darkBg: 'rgba(251, 113, 133, 0.15)',
    darkFg: '#fda4af',
    darkBorder: 'rgba(251, 113, 133, 0.28)',
  },
  emerald: {
    lightBg: 'rgba(16, 185, 129, 0.11)',
    lightFg: '#059669',
    lightBorder: 'rgba(16, 185, 129, 0.24)',
    darkBg: 'rgba(52, 211, 153, 0.15)',
    darkFg: '#6ee7b7',
    darkBorder: 'rgba(52, 211, 153, 0.28)',
  },
}

export const moodCss = (tone: MoodTone, mode: 'light' | 'dark') => {
  const palette = MOOD_COLORS[tone]
  return css`
    background: ${mode === 'dark' ? palette.darkBg : palette.lightBg};
    color: ${mode === 'dark' ? palette.darkFg : palette.lightFg};
  `
}

const pulseAnim = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
`

const spinAnim = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`

/* ==================== WORKSPACE SHELL ==================== */

export const WorkspaceRoot = styled.div`
  ${BODY_TEXT}
  position: relative;
  width: 100%;
  height: var(--canvas-height, 100vh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};

  &::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 360px;
    pointer-events: none;
    z-index: 0;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'radial-gradient(circle at 50% 0%, rgba(251, 191, 36, 0.065), rgba(129, 140, 248, 0.06) 44%, transparent 72%)'
        : 'radial-gradient(circle at 50% 0%, rgba(245, 158, 11, 0.065), rgba(99, 102, 241, 0.05) 44%, transparent 72%)'};
  }

  @media (max-width: 980px) {
    height: auto;
    min-height: var(--canvas-height, 100vh);
    overflow: visible;
  }
`

export const TopChromeBar = styled.header`
  position: relative;
  z-index: 2;
  min-height: 54px;
  flex-shrink: 0;
  padding: 8px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(18, 19, 23, 0.78)'
      : 'rgba(255, 255, 255, 0.8)'};
  backdrop-filter: blur(10px);

  @media (max-width: 980px) {
    height: auto;
    padding: 10px 16px;
    flex-wrap: wrap;
    gap: 10px;
  }
`

export const ChromeLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;

  @media (max-width: 980px) {
    flex-wrap: wrap;
    gap: 10px 12px;
    width: 100%;
  }
`

export const BrandTitleWrap = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 9px;
`

export const BrandIconBadge = styled.span`
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  ${({ theme }) => moodCss('amber', theme.mode)}
`

export const BrandTitle = styled.h1`
  margin: 0;
  font-family: ${ROUND_SANS};
  font-size: 14.5px;
  font-weight: 750;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
`

export const UnderlineTabs = styled.nav`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.04)'
      : 'rgba(15, 23, 42, 0.04)'};

  @media (max-width: 640px) {
    overflow-x: auto;
    max-width: 100%;
  }
`

export const UnderlineTabBtn = styled.button<{ $active: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 13px;
  border: none;
  border-radius: 999px;
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : '#ffffff'
      : 'transparent'};
  box-shadow: ${({ theme, $active }) =>
    $active && theme.mode !== 'dark'
      ? '0 1px 4px rgba(15, 23, 42, 0.07)'
      : 'none'};
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 550)};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  cursor: pointer;
  white-space: nowrap;
  transition:
    color ${MOTION.fast} ease,
    background-color ${MOTION.fast} ease,
    box-shadow ${MOTION.fast} ease;

  svg {
    color: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? '#fcd34d'
          : '#d97706'
        : theme.colors.text.tertiary};
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const ChromeRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-left: auto;
`

export const CorpusPill = styled.div`
  ${DIGIT_DISPLAY}
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.04)'
      : 'rgba(15, 23, 42, 0.035)'};
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;

  b {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }

  @media (max-width: 1180px) {
    display: none;
  }
`

export const StatusDot = styled.span<{ $online: boolean }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
  background: ${({ $online }) => ($online ? '#10b981' : '#f59e0b')};
`

export const SpinningIcon = styled.span<{ $spinning?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  ${({ $spinning }) =>
    $spinning &&
    css`
      animation: ${spinAnim} 1s linear infinite;
    `}
`

export const HelpCircleBtn = styled.button<{ $active?: boolean }>`
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? ledgerAccentBorder(theme.mode)
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.09)'
          : 'rgba(15, 23, 42, 0.09)'};
  background: ${({ theme, $active }) =>
    $active
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : '#ffffff'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

export const MainStage = styled.main`
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  overflow: hidden;

  @media (max-width: 980px) {
    flex-direction: column;
    overflow: visible;
  }
`

/* ==================== PANE PRIMITIVES ==================== */

export const FlexColumnPane = styled.section<{
  $width?: string
  $flex?: string
  $borderRight?: boolean
  $borderLeft?: boolean
  $tinted?: boolean
}>`
  ${({ $width, $flex }) =>
    $width
      ? css`
          width: ${$width};
          flex-shrink: 0;
        `
      : css`
          flex: ${$flex ?? '1'};
          min-width: 0;
        `}
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: ${({ theme, $borderRight }) =>
    $borderRight ? `1px solid ${ledgerHairline(theme.mode)}` : 'none'};
  border-left: ${({ theme, $borderLeft }) =>
    $borderLeft ? `1px solid ${ledgerHairline(theme.mode)}` : 'none'};
  background: ${({ theme, $tinted }) =>
    $tinted
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.015)'
        : 'rgba(15, 23, 42, 0.016)'
      : 'transparent'};

  @media (max-width: 980px) {
    width: 100%;
    height: auto;
    border-right: none;
    border-left: none;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

export const PaneSubHeader = styled.div`
  min-height: 50px;
  flex-shrink: 0;
  padding: 8px 22px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

export const PaneSubTitle = styled.h2`
  margin: 0;
  font-family: ${ROUND_SANS};
  font-size: 13px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  gap: 7px;

  span.count {
    ${DIGIT_DISPLAY}
    font-size: 11px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    ${({ theme }) => moodCss('indigo', theme.mode)}
  }
`

export const PaneScrollArea = styled.div<{ $padding?: string }>`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: ${({ $padding }) => $padding ?? '20px 24px'};
`

export const PaneFooterBar = styled.div<{ $rightSafeInset?: boolean }>`
  min-height: 58px;
  flex-shrink: 0;
  padding: 8px ${({ $rightSafeInset }) => ($rightSafeInset ? '84px' : '22px')}
    8px 22px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(18, 19, 23, 0.72)'
      : 'rgba(255, 255, 255, 0.8)'};
`

/* ==================== TAB 1: OPEN READING ROOM (EMPTY) & READING DESK ==================== */

export const OpenReadingRoomScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: clamp(34px, 6.5vh, 72px) 24px 48px;
`

export const ReadingRoomHero = styled.div`
  width: min(680px, 100%);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
`

export const HeroIntroStack = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
`

export const ArchivePillBadge = styled.div<{ $tone?: MoodTone }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 13px;
  border-radius: 999px;
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.01em;
  ${({ theme, $tone = 'amber' }) => moodCss($tone, theme.mode)}
`

export const HeroHeading = styled.h2`
  margin: 0;
  font-family: ${ROUND_SANS};
  font-size: clamp(22px, 3vw, 28px);
  font-weight: 750;
  letter-spacing: -0.03em;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const HeroSubLead = styled.p`
  margin: 0;
  max-width: 520px;
  font-size: 13.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const StarterSection = styled.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const StarterHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const StarterCardsGrid = styled.div`
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`

export const StarterPromptCard = styled.button`
  text-align: left;
  padding: 14px 16px;
  border-radius: 18px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.075)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(28, 29, 36, 0.72)' : '#ffffff'};
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  font: inherit;
  transition:
    transform 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  .arrow {
    opacity: 0.35;
    transition:
      opacity 0.16s ease,
      transform 0.16s ease;
  }

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.38)'
        : 'rgba(99, 102, 241, 0.3)'};
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? '0 8px 24px rgba(0, 0, 0, 0.28)'
        : '0 8px 24px rgba(15, 23, 42, 0.06)'};

    .arrow {
      opacity: 1;
      transform: translateX(2px);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    &:hover {
      transform: translateY(-1px);
    }
  }
`

export const StarterCategoryRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const MoodTagPill = styled.span<{ $tone: MoodTone }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-family: ${ROUND_SANS};
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  ${({ theme, $tone }) => moodCss($tone, theme.mode)}
`

export const StarterQuestionText = styled.div`
  font-family: ${ROUND_SANS};
  font-size: 13.5px;
  font-weight: 620;
  line-height: 1.46;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

/* ==================== COMPOSER CAPSULE (CENTER & DOCKED) ==================== */

export const ResearchCanvasScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 28px clamp(20px, 4vw, 56px) 20px;
`

export const ResearchContentInner = styled.div`
  max-width: 780px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
`

export const QuestionHeaderBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const QuestionTitle = styled.h2`
  margin: 0;
  font-family: ${ROUND_SANS};
  font-size: 20px;
  font-weight: 750;
  line-height: 1.38;
  letter-spacing: -0.025em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const AnswerMetaLine = styled.div`
  ${DIGIT_DISPLAY}
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AnswerPaperCard = styled.div`
  padding: 22px 24px;
  border-radius: 20px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 27, 33, 0.78)' : '#ffffff'};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 8px 28px rgba(0, 0, 0, 0.22)'
      : '0 6px 24px rgba(15, 23, 42, 0.035)'};
`

export const LoadingPaperCard = styled(AnswerPaperCard)`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 22px;
`

export const ComposerDockWrap = styled.div`
  flex-shrink: 0;
  padding: 8px clamp(20px, 4vw, 56px) 18px;
`

export const ComposerFrame = styled.div<{ $hero?: boolean }>`
  width: 100%;
  max-width: ${({ $hero }) => ($hero ? '680px' : '780px')};
  margin: 0 auto;
  border-radius: 22px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.1)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(28, 29, 36, 0.92)' : '#ffffff'};
  box-shadow: ${({ theme, $hero }) =>
    $hero
      ? theme.mode === 'dark'
        ? '0 12px 34px rgba(0, 0, 0, 0.34)'
        : '0 10px 30px rgba(15, 23, 42, 0.06)'
      : theme.mode === 'dark'
        ? '0 6px 22px rgba(0, 0, 0, 0.26)'
        : '0 6px 20px rgba(15, 23, 42, 0.045)'};
  padding: ${({ $hero }) => ($hero ? '16px 18px 12px' : '12px 16px 10px')};
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  &:focus-within {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.52)'
        : 'rgba(99, 102, 241, 0.42)'};
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? '0 0 0 4px rgba(129, 140, 248, 0.13), 0 12px 32px rgba(0, 0, 0, 0.36)'
        : '0 0 0 4px rgba(99, 102, 241, 0.09), 0 10px 28px rgba(15, 23, 42, 0.07)'};
  }
`

export const ComposerInput = styled.textarea<{ $hero?: boolean }>`
  width: 100%;
  min-height: ${({ $hero }) => ($hero ? '62px' : '44px')};
  max-height: 150px;
  padding: 2px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${ROUND_SANS};
  font-size: 14px;
  line-height: 1.58;
  resize: none;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:focus {
    outline: none;
  }
`

export const ComposerToolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const CutoffInlineBubble = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px 2px 4px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.28)'
        : 'rgba(245, 158, 11, 0.26)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(251, 191, 36, 0.09)'
      : 'rgba(254, 243, 199, 0.55)'};
`

export const EraMiniToggle = styled.button`
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: none;
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  ${({ theme }) => moodCss('amber', theme.mode)}
`

export const YearMiniInput = styled.input`
  ${DIGIT_DISPLAY}
  width: 64px;
  height: 24px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.12)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.25)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 700;
  text-align: center;

  &:focus {
    outline: none;
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#fcd34d' : '#d97706'};
  }
`

/* ==================== REFERENCE SIDEBAR CARDS ==================== */

export const RefList = styled.div`
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const RefCard = styled.div<{ $highlighted?: boolean }>`
  padding: 13px 15px;
  border-radius: 16px;
  border: 1px solid
    ${({ theme, $highlighted }) =>
      $highlighted
        ? theme.mode === 'dark'
          ? '#818cf8'
          : '#6366f1'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme, $highlighted }) =>
    $highlighted
      ? theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.13)'
        : 'rgba(99, 102, 241, 0.06)'
      : theme.mode === 'dark'
        ? 'rgba(28, 29, 36, 0.78)'
        : '#ffffff'};
  box-shadow: ${({ theme, $highlighted }) =>
    $highlighted
      ? theme.mode === 'dark'
        ? '0 0 0 3px rgba(129, 140, 248, 0.16)'
        : '0 0 0 3px rgba(99, 102, 241, 0.1)'
      : 'none'};
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition:
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease,
    box-shadow ${MOTION.fast} ease;

  &:hover {
    border-color: ${({ theme, $highlighted }) =>
      $highlighted
        ? theme.mode === 'dark'
          ? '#818cf8'
          : '#6366f1'
        : ledgerHairlineHover(theme.mode)};
  }
`

export const RefBadgePill = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  ${({ theme }) => moodCss('indigo', theme.mode)}
`

export const RefItemTitle = styled.div`
  font-family: ${ROUND_SANS};
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.4;
`

export const RefItemSnippet = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.58;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

export const SidebarQuietState = styled.div`
  margin: 16px;
  padding: 18px 16px;
  border-radius: 16px;
  border: 1px dashed ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  text-align: center;
  font-size: 12.5px;
  line-height: 1.58;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ==================== TAB 2: MANUSCRIPT STUDIO ==================== */

export const ManuscriptCanvas = styled.div`
  flex: 1;
  min-height: 0;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const DocMetaInputsBar = styled.div`
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 10px;

  @media (max-width: 680px) {
    grid-template-columns: 1fr;
  }
`

export const EditorPaperWrap = styled.div`
  flex: 1;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 27, 33, 0.8)' : '#ffffff'};
  overflow: hidden;
  transition: border-color ${MOTION.fast} ease;

  &:focus-within {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.45)'
        : 'rgba(99, 102, 241, 0.38)'};
  }
`

export const FullBleedEditor = styled.textarea`
  flex: 1;
  width: 100%;
  min-height: 260px;
  padding: 18px 20px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13.5px;
  line-height: 1.74;
  resize: none;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:focus {
    outline: none;
  }
`

export const SamplePillBtn = styled.button<{ $active?: boolean }>`
  height: 27px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.35)'
          : 'rgba(245, 158, 11, 0.32)'
        : ledgerHairline(theme.mode)};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.14)'
        : 'rgba(254, 243, 199, 0.7)'
      : 'transparent'};
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#b45309'
      : theme.colors.text.secondary};
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 550)};
  cursor: pointer;
  white-space: nowrap;
  transition: all ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.18)'
          : 'rgba(254, 243, 199, 0.9)'
        : ledgerHoverFill(theme.mode)};
  }
`

export const TextLinkBtn = styled.button<{ $active?: boolean }>`
  height: 27px;
  padding: 0 10px;
  border: none;
  border-radius: 999px;
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

/* ==================== CUTE EMPTY STATES (TAB 2 & TAB 3) ==================== */

export const CalmEmptyCenter = styled.div`
  max-width: 480px;
  margin: clamp(32px, 7vh, 72px) auto 24px;
  padding: 28px 24px;
  border-radius: 22px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.07)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 27, 33, 0.65)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 14px;
`

export const EmptyIconBubble = styled.span<{ $tone: MoodTone }>`
  width: 46px;
  height: 46px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  ${({ theme, $tone }) => moodCss($tone, theme.mode)}
`

export const EmptyTitle = styled.h3`
  margin: 0;
  font-family: ${ROUND_SANS};
  font-size: 16.5px;
  font-weight: 750;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const EmptyLead = styled.p`
  margin: -4px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const FormatExamplePre = styled.pre`
  ${DIGIT_DISPLAY}
  width: 100%;
  margin: 4px 0 0;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#f8f9fb'};
  text-align: left;
  font-size: 11.5px;
  line-height: 1.62;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
  box-sizing: border-box;
`

/* ==================== TAB 3: AUDIT PRESET CARDS ==================== */

export const PresetCardBtn = styled.button<{ $active?: boolean }>`
  width: 100%;
  padding: 11px 13px;
  border-radius: 14px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? ledgerAccentBorder(theme.mode)
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme, $active }) =>
    $active
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(28, 29, 36, 0.7)'
        : '#ffffff'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: 650;
  line-height: 1.45;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 9px;
  cursor: pointer;
  transition: all ${MOTION.fast} ease;

  &:hover {
    border-color: ${({ theme, $active }) =>
      $active ? ledgerAccentBorder(theme.mode) : ledgerHairlineHover(theme.mode)};
    background: ${({ theme, $active }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }
`

/* ==================== SHARED CONTROLS & ROUNDED LEDGER CARDS ==================== */

export const InlineRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
`

export const InputField = styled.input`
  height: 38px;
  padding: 0 13px;
  border-radius: 12px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.09)'
        : 'rgba(15, 23, 42, 0.09)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(28, 29, 36, 0.8)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${ROUND_SANS};
  font-size: 13px;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

export const TextAreaField = styled.textarea`
  width: 100%;
  min-height: 86px;
  padding: 11px 13px;
  border-radius: 14px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.09)'
        : 'rgba(15, 23, 42, 0.09)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(28, 29, 36, 0.8)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  box-sizing: border-box;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

export const FieldGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

export const FieldCaption = styled.label`
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const PrimaryBtn = styled.button`
  height: 34px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#6366f1' : '#4f46e5'};
  color: #ffffff;
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color ${MOTION.fast} ease,
    transform ${MOTION.fast} ease,
    opacity ${MOTION.fast} ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#818cf8' : '#4338ca'};
  }

  @media (prefers-reduced-motion: no-preference) {
    &:active:not(:disabled) {
      transform: scale(0.98);
    }
  }

  &:disabled {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    border-color: ${({ theme }) => ledgerHairline(theme.mode)};
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: not-allowed;
  }
`

export const UtilityBtn = styled.button<{ $active?: boolean }>`
  height: 31px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? ledgerAccentBorder(theme.mode)
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.09)'
          : 'rgba(15, 23, 42, 0.09)'};
  background: ${({ theme, $active }) =>
    $active
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : '#ffffff'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 620;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: all ${MOTION.fast} ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const SwitchToggle = styled.button<{ $checked: boolean }>`
  position: relative;
  width: 36px;
  height: 20px;
  padding: 0;
  border-radius: 999px;
  border: none;
  cursor: pointer;
  background: ${({ theme, $checked }) =>
    $checked
      ? theme.mode === 'dark'
        ? '#6366f1'
        : '#4f46e5'
      : theme.mode === 'dark'
        ? '#333640'
        : '#d4d8e1'};
  transition: background ${MOTION.fast} ease;

  &::after {
    content: '';
    position: absolute;
    top: 3px;
    left: ${({ $checked }) => ($checked ? '19px' : '3px')};
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    transition: left ${MOTION.fast} ease;
  }
`

export const QuietNoticeBar = styled.div`
  padding: 11px 15px;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.04)'
      : 'rgba(99, 102, 241, 0.05)'};
  font-size: 12px;
  line-height: 1.52;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const ToneText = styled.span<{
  $tone?: 'accent' | 'warn' | 'danger' | 'ok' | 'muted'
}>`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme, $tone }) => {
    const dark = theme.mode === 'dark'
    if ($tone === 'danger') return dark ? '#fca5a5' : '#dc2626'
    if ($tone === 'warn') return dark ? '#fcd34d' : '#b45309'
    if ($tone === 'ok') return dark ? '#6ee7b7' : '#059669'
    if ($tone === 'accent') return ledgerAccent(theme.mode)
    return theme.colors.text.tertiary
  }};
`

export const LedgerCardWrap = styled.div`
  border-radius: 16px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 27, 33, 0.72)' : '#ffffff'};
  overflow-x: auto;
`

export const FlatLedgerTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;

  th {
    padding: 10px 14px;
    text-align: left;
    font-family: ${ROUND_SANS};
    font-size: 11px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.tertiary};
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.02)'
        : 'rgba(15, 23, 42, 0.018)'};
    white-space: nowrap;
  }

  td {
    padding: 11px 14px;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
    vertical-align: top;
    line-height: 1.54;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  tbody tr:hover td {
    background: ${({ theme }) => ledgerRowWash(theme.mode)};
  }

  td.num {
    ${DIGIT_DISPLAY}
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.secondary};
    white-space: nowrap;
  }
`

export const LoadingText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: ${ROUND_SANS};
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  animation: ${pulseAnim} 1.4s ease-in-out infinite;
`

/* ==================== TAB 4: ARCHIVE INDEX & AUDIT STUDIO ==================== */

export const EvalContainer = styled.div`
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 24px;
`

export const MetricGrid4 = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`

export const MetricCard = styled.div`
  padding: 16px 18px;
  border-radius: 18px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 27, 33, 0.75)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

export const MetricCardTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const MetricIconDot = styled.span<{ $tone: MoodTone }>`
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  ${({ theme, $tone }) => moodCss($tone, theme.mode)}
`

export const SummaryMetricNumber = styled.div`
  ${DIGIT_DISPLAY}
  font-family: ${ROUND_SANS};
  font-size: 23px;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const SummaryMetricSub = styled.div`
  font-size: 11.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ==================== AUDIT & ERROR LOG LEDGER ==================== */

export const AuditHeaderBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
`

export const AuditTitleCluster = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
`

export const AuditFilterGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.03)'
      : 'rgba(15, 23, 42, 0.035)'};
`

export const AuditFilterBtn = styled.button<{
  $active: boolean
  $hasAlert?: boolean
}>`
  height: 26px;
  padding: 0 11px;
  border: none;
  border-radius: 999px;
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : '#ffffff'
      : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 550)};
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition:
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  span.count {
    ${DIGIT_DISPLAY}
    font-size: 10.5px;
    font-weight: 700;
    color: ${({ theme, $active, $hasAlert }) => {
      if ($hasAlert) return theme.mode === 'dark' ? '#fca5a5' : '#dc2626'
      return $active ? theme.colors.text.secondary : theme.colors.text.tertiary
    }};
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const AuditLedgerRow = styled.tr`
  background: transparent;
`

export const AuditTimeCell = styled.div`
  ${DIGIT_DISPLAY}
  display: flex;
  flex-direction: column;
  gap: 1px;
  white-space: nowrap;

  span.main {
    font-size: 12px;
    font-weight: 550;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  span.sub {
    font-size: 10.5px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const AuditStatusStack = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  white-space: nowrap;
`

export const AuditStatusInline = styled.span<{
  $tone: 'ok' | 'danger' | 'warn' | 'accent'
}>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.4;
  color: ${({ theme, $tone }) => {
    const dark = theme.mode === 'dark'
    if ($tone === 'danger') return dark ? '#fca5a5' : '#dc2626'
    if ($tone === 'warn') return dark ? '#fcd34d' : '#b45309'
    if ($tone === 'accent') return ledgerAccent(theme.mode)
    return theme.colors.text.secondary
  }};

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
    background: ${({ theme, $tone }) => {
      const dark = theme.mode === 'dark'
      if ($tone === 'danger') return dark ? '#f87171' : '#dc2626'
      if ($tone === 'warn') return dark ? '#fbbf24' : '#d97706'
      if ($tone === 'accent') return ledgerAccent(theme.mode)
      return '#10b981'
    }};
  }
`

export const AuditSubTag = styled.span`
  padding-left: 12px;
  font-size: 10.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AuditFeatureCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 150px;
  max-width: 240px;

  strong.feature {
    font-size: 12.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
    line-height: 1.38;
  }

  span.target {
    font-size: 11.5px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    line-height: 1.42;
    word-break: keep-all;
  }
`

export const AuditSuccessSummary = styled.div`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.5;
`

export const AuditErrorStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-width: 680px;
`

export const AuditErrorHeadline = styled.div`
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.45;
`

export const AuditErrorGuide = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.52;
`

export const AuditErrorMetaRow = styled.div`
  margin-top: 1px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AuditActionExternalLink = styled.a`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

export const AuditRawToggleBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 550;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

export const AuditRawDetailPre = styled.pre`
  ${DIGIT_DISPLAY}
  margin: 5px 0 0;
  padding: 6px 0 0;
  border-top: 1px dashed ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 11px;
  line-height: 1.52;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: pre-wrap;
  word-break: break-word;
`

export const AuditModelCell = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  white-space: nowrap;
  text-align: right;

  span.model {
    font-size: 12px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  span.meta {
    ${DIGIT_DISPLAY}
    font-size: 11px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const KeycapHint = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 7px;
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.tertiary};
`
