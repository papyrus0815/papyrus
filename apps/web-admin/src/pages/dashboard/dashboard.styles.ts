import { motion } from 'framer-motion'
import styled, { css, keyframes } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'

const ROUND_SANS =
  "'Google Sans', 'Pretendard Variable', Pretendard, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif"

export type MoodTone = 'indigo' | 'amber' | 'sky' | 'violet' | 'rose' | 'emerald'

const MOOD_COLORS: Record<
  MoodTone,
  { lightBg: string; lightFg: string; darkBg: string; darkFg: string }
> = {
  indigo: {
    lightBg: 'rgba(99, 102, 241, 0.1)',
    lightFg: '#4f46e5',
    darkBg: 'rgba(129, 140, 248, 0.15)',
    darkFg: '#a5b4fc',
  },
  amber: {
    lightBg: 'rgba(245, 158, 11, 0.12)',
    lightFg: '#b45309',
    darkBg: 'rgba(251, 191, 36, 0.15)',
    darkFg: '#fcd34d',
  },
  sky: {
    lightBg: 'rgba(14, 165, 233, 0.11)',
    lightFg: '#0284c7',
    darkBg: 'rgba(56, 189, 248, 0.15)',
    darkFg: '#7dd3fc',
  },
  violet: {
    lightBg: 'rgba(139, 92, 246, 0.11)',
    lightFg: '#7c3aed',
    darkBg: 'rgba(167, 139, 250, 0.15)',
    darkFg: '#c4b5fd',
  },
  rose: {
    lightBg: 'rgba(244, 63, 94, 0.1)',
    lightFg: '#e11d48',
    darkBg: 'rgba(251, 113, 133, 0.15)',
    darkFg: '#fda4af',
  },
  emerald: {
    lightBg: 'rgba(16, 185, 129, 0.11)',
    lightFg: '#059669',
    darkBg: 'rgba(52, 211, 153, 0.15)',
    darkFg: '#6ee7b7',
  },
}

const moodCss = (tone: MoodTone, mode: 'light' | 'dark') => {
  const palette = MOOD_COLORS[tone]
  return css`
    background: ${mode === 'dark' ? palette.darkBg : palette.lightBg};
    color: ${mode === 'dark' ? palette.darkFg : palette.lightFg};
  `
}

export const DashboardContainer = styled(motion.div)`
  position: relative;
  width: 100%;
  height: var(--canvas-height, 100vh);
  overflow-y: auto;
  overflow-x: hidden;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  box-sizing: border-box;

  &::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 440px;
    pointer-events: none;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'radial-gradient(circle at 50% 0%, rgba(251, 191, 36, 0.08), rgba(129, 140, 248, 0.07) 42%, transparent 70%)'
        : 'radial-gradient(circle at 50% 0%, rgba(245, 158, 11, 0.075), rgba(99, 102, 241, 0.055) 42%, transparent 70%)'};
  }
`

export const Canvas = styled.div`
  position: relative;
  z-index: 1;
  width: min(690px, 100%);
  margin: 0 auto;
  padding: clamp(48px, 8.5vh, 92px) 24px
    calc(64px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 34px;
  box-sizing: border-box;
`

/* ─── 1. 초대형 역사 시계 & 시간의 다리(N년 전 오늘) ─── */

export const ClockHero = styled.section`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
  width: 100%;
`

export const EraDatePill = styled.div<{ $tone: MoodTone }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 13px;
  border-radius: 999px;
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  ${({ theme, $tone }) => moodCss($tone, theme.mode)}
`

const colonBreathe = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.32; }
`

export const BigClockButton = styled.button`
  appearance: none;
  border: none;
  background: transparent;
  padding: 4px 14px;
  margin: 0;
  border-radius: 24px;
  cursor: pointer;
  display: inline-flex;
  align-items: baseline;
  justify-content: center;
  gap: 10px;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${ROUND_SANS};
  transition: transform 0.18s ease;

  @media (prefers-reduced-motion: no-preference) {
    &:hover {
      transform: scale(1.015);
    }
    &:active {
      transform: scale(0.99);
    }
  }

  &:focus-visible {
    outline: 2px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#818cf8' : '#6366f1')};
    outline-offset: 4px;
  }
`

export const MeridiemBubble = styled.span`
  font-size: clamp(15px, 2vw, 20px);
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  letter-spacing: -0.02em;
  align-self: center;
`

export const HugeClockTime = styled.time`
  display: inline-flex;
  align-items: baseline;
  font-family: ${ROUND_SANS};
  font-size: clamp(92px, 14.5vw, 152px);
  font-weight: 750;
  line-height: 0.95;
  letter-spacing: -0.055em;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};

  .colon {
    margin: 0 3px;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#d97706')};

    @media (prefers-reduced-motion: no-preference) {
      animation: ${colonBreathe} 2.2s ease-in-out infinite;
    }
  }
`

export const TimeBridgePill = styled.button`
  max-width: min(560px, 100%);
  height: 32px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.2)'
        : 'rgba(245, 158, 11, 0.22)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(251, 191, 36, 0.08)'
      : 'rgba(254, 243, 199, 0.5)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${ROUND_SANS};
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    transform 0.15s ease;

  .ago {
    flex-shrink: 0;
    font-weight: 700;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
    ${DIGIT_DISPLAY}
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.13)'
        : 'rgba(254, 243, 199, 0.8)'};
  }

  @media (prefers-reduced-motion: no-preference) {
    &:hover {
      transform: translateY(-1px);
    }
  }
`

export const GreetingLine = styled.p`
  margin: 2px 0 0;
  font-family: ${ROUND_SANS};
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/* ─── 2. 타임머신(연도 이동) & 사료 질문 알약 + 시대 점프 ─── */

export const SearchCenterGroup = styled.section`
  width: 100%;
  max-width: 580px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
`

export const SearchPillForm = styled.form<{ $timeTravel?: boolean }>`
  width: 100%;
  height: 54px;
  padding: 0 8px 0 14px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $timeTravel }) =>
      $timeTravel
        ? theme.mode === 'dark'
          ? 'rgba(56, 189, 248, 0.45)'
          : 'rgba(14, 165, 233, 0.4)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.1)'
          : 'rgba(15, 23, 42, 0.09)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(28, 29, 35, 0.9)' : '#ffffff'};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 6px 24px rgba(0, 0, 0, 0.28)'
      : '0 6px 24px rgba(15, 23, 42, 0.05)'};
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  &:focus-within {
    border-color: ${({ theme, $timeTravel }) =>
      $timeTravel
        ? theme.mode === 'dark'
          ? 'rgba(56, 189, 248, 0.65)'
          : 'rgba(14, 165, 233, 0.55)'
        : theme.mode === 'dark'
          ? 'rgba(129, 140, 248, 0.55)'
          : 'rgba(99, 102, 241, 0.45)'};
    box-shadow: ${({ theme, $timeTravel }) =>
      $timeTravel
        ? theme.mode === 'dark'
          ? '0 0 0 4px rgba(56, 189, 248, 0.14), 0 8px 26px rgba(0, 0, 0, 0.34)'
          : '0 0 0 4px rgba(14, 165, 233, 0.11), 0 8px 26px rgba(15, 23, 42, 0.07)'
        : theme.mode === 'dark'
          ? '0 0 0 4px rgba(129, 140, 248, 0.14), 0 8px 26px rgba(0, 0, 0, 0.34)'
          : '0 0 0 4px rgba(99, 102, 241, 0.1), 0 8px 26px rgba(15, 23, 42, 0.07)'};
  }
`

export const LeadIconDot = styled.span<{ $tone: MoodTone }>`
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  ${({ theme, $tone }) => moodCss($tone, theme.mode)}
`

export const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${ROUND_SANS};
  font-size: 14.5px;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const TimeTravelBadge = styled.span`
  flex-shrink: 0;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: 700;
  ${({ theme }) => moodCss('sky', theme.mode)}
`

export const SubmitCircleBtn = styled.button<{ $timeTravel?: boolean }>`
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: none;
  background: ${({ theme, $timeTravel }) =>
    $timeTravel
      ? theme.mode === 'dark'
        ? '#38bdf8'
        : '#0284c7'
      : theme.mode === 'dark'
        ? '#818cf8'
        : '#4f46e5'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#0f172a' : '#ffffff')};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  transition:
    filter 0.14s ease,
    transform 0.14s ease;

  &:hover {
    filter: brightness(1.07);
  }

  @media (prefers-reduced-motion: no-preference) {
    &:active {
      transform: scale(0.94);
    }
  }
`

export const QuickBubbleRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
`

export const EraChipBtn = styled.button`
  height: 29px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(15, 23, 42, 0.04)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease,
    transform 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.08)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  @media (prefers-reduced-motion: no-preference) {
    &:hover {
      transform: translateY(-1px);
    }
  }
`

export const RowDotDivider = styled.span`
  width: 3px;
  height: 3px;
  border-radius: 50%;
  margin: 0 3px;
  background: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.45;
`

export const ActionBubbleBtn = styled.button<{ $tone?: MoodTone }>`
  height: 29px;
  padding: 0 12px;
  border-radius: 999px;
  border: none;
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease,
    transform 0.14s ease;

  ${({ theme, $tone }) =>
    $tone
      ? moodCss($tone, theme.mode)
      : css`
          background: ${theme.mode === 'dark'
            ? 'rgba(255, 255, 255, 0.06)'
            : 'rgba(15, 23, 42, 0.048)'};
          color: ${theme.colors.text.secondary};

          &:hover {
            background: ${theme.mode === 'dark'
              ? 'rgba(255, 255, 255, 0.11)'
              : 'rgba(15, 23, 42, 0.085)'};
            color: ${theme.colors.text.primary};
          }
        `}

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }

  @media (prefers-reduced-motion: no-preference) {
    &:not(:disabled):hover {
      transform: translateY(-1px);
    }
  }
`

export const KeyHint = styled.kbd`
  font-family: ${ROUND_SANS};
  font-size: 10.5px;
  font-weight: 650;
  opacity: 0.65;
`

/* ─── 3. 하단 연대기 서재 (4칸 미니 역사 카드) ─── */

export const DeskSection = styled.section`
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 13px;
`

export const DeskBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
`

export const TabRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
`

export const SoftTab = styled.button<{ $active: boolean }>`
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: none;
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.075)'
      : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
  font-family: ${ROUND_SANS};
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const MiniCount = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  opacity: 0.72;
  ${DIGIT_DISPLAY}
`

export const MoreLinkBtn = styled.button`
  border: none;
  background: transparent;
  padding: 4px 8px;
  border-radius: 999px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  transition: color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const CardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const ChronicleCardShell = styled.article`
  position: relative;
  border-radius: 18px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.065)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#ffffff'};
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    transform 0.15s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#fcfdff'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.13)'};
  }

  @media (prefers-reduced-motion: no-preference) {
    &:hover {
      transform: translateY(-1.5px);
    }
  }
`

export const ChronicleCardHit = styled.button`
  width: 100%;
  border: none;
  background: transparent;
  padding: 14px 38px 15px 16px;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-family: ${ROUND_SANS};
`

export const ChronicleTopMeta = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
`

export const YearCoordinate = styled.span`
  font-size: 12px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  ${DIGIT_DISPLAY}

  .ago {
    font-weight: 550;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const PolityCue = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 110px;
`

export const SoftGapHint = styled.span`
  font-family: ${ROUND_SANS};
  font-size: 11px;
  font-weight: 650;
  padding: 1px 7px;
  border-radius: 999px;
  white-space: nowrap;
  ${({ theme }) => moodCss('rose', theme.mode)}
`

export const MiniTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

export const CuteDot = styled.span<{ $color: string }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

export const MiniTitle = styled.span`
  font-size: 14.5px;
  font-weight: 650;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const StarCornerBtn = styled.button<{ $active: boolean }>`
  position: absolute;
  top: 11px;
  right: 11px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#f59e0b'
      : theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: ${({ $active }) => ($active ? 1 : 0)};
  transition: opacity 0.14s ease;

  ${ChronicleCardShell}:hover &,
  &:focus-visible {
    opacity: 1;
  }
`

export const QuietEmpty = styled.div`
  grid-column: 1 / -1;
  padding: 28px 16px;
  text-align: center;
  font-family: ${ROUND_SANS};
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
