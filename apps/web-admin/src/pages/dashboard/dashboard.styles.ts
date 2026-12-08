import { motion } from 'framer-motion'
import styled from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'

const SANS =
  "'Google Sans', 'Pretendard Variable', Pretendard, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif"

export const DashboardContainer = styled(motion.div)`
  width: 100%;
  height: var(--canvas-height, 100vh);
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0;
  margin: 0;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  box-sizing: border-box;
`

export const StudioInner = styled.div`
  width: min(1040px, 100%);
  margin: 0 auto;
  padding: clamp(28px, 4.5vh, 48px) clamp(20px, 3.5vw, 44px)
    calc(48px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: 28px;
  box-sizing: border-box;
`

/* ─── 1. Google AI Studio Hero & Prompt Capsule ─── */

export const HeroSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 18px;
`

export const HeroHeader = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
`

export const StudioEyebrow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.12)' : '#e8f0fe'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
  font-family: ${SANS};
  font-size: 12px;
  font-weight: 600;
`

export const HeroTitle = styled.h1`
  margin: 0;
  font-family: ${SANS};
  font-size: clamp(24px, 3vw, 34px);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.24;
  color: ${({ theme }) => theme.colors.text.primary};

  span.gradient {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'linear-gradient(90deg, #8ab4f8 0%, #a8c7fa 50%, #d3e3fd 100%)'
        : 'linear-gradient(90deg, #0b57d0 0%, #1a73e8 55%, #4285f4 100%)'};
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
  }
`

export const HeroSubtitle = styled.p`
  margin: 0;
  font-family: ${SANS};
  font-size: 14px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const PromptCapsule = styled.form`
  width: 100%;
  border-radius: 24px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#37393b' : '#dde3ea')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f0f4f9'};
  padding: 14px 16px 12px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  &:focus-within {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#282a2c' : '#ffffff'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0'};
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? '0 6px 24px rgba(0, 0, 0, 0.32)'
        : '0 6px 24px rgba(11, 87, 208, 0.08)'};
  }
`

export const PromptInput = styled.input`
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${SANS};
  font-size: 14.5px;
  line-height: 1.5;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const PromptFooter = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const PromptQuickChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

export const CapsuleActionChip = styled.button`
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#37393b' : '#d5dde7')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1b1c1d' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: ${SANS};
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#5e5e5e' : '#b6c2d1'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#2d2f31' : '#f8fafd'};
  }
`

export const PromptSubmitBtn = styled.button`
  height: 34px;
  padding: 0 16px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1a73e8' : '#0b57d0'};
  color: #ffffff;
  font-family: ${SANS};
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1967d2' : '#0842a0'};
  }
`

/* ─── 2. Google AI Studio 4-Column Quick-Start Cards ─── */

export const StudioCardsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 520px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const StudioFeatureCard = styled.button`
  text-align: left;
  padding: 16px;
  border-radius: 16px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f8fafd'};
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  font-family: ${SANS};
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#2a2c2f' : '#eef3fa'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.45)' : '#adc8f6'};
  }
`

export const StudioCardTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
`

export const StudioCardIconBadge = styled.span`
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.14)' : '#d3e3fd'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
`

export const StudioCardArrow = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
`

export const StudioCardBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

export const StudioCardTitle = styled.div`
  font-size: 14px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.01em;
`

export const StudioCardDesc = styled.div`
  font-size: 12px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/* ─── 3. Quick Domain Directory Pills ─── */

export const DomainPillStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
`

export const TextButton = styled.button<{ $subtle?: boolean }>`
  background: ${({ theme, $subtle }) =>
    $subtle
      ? 'transparent'
      : theme.mode === 'dark'
        ? '#242628'
        : '#f0f4f9'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 13px;
  border-radius: 999px;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
  font-family: ${SANS};
  color: ${({ theme }) => theme.colors.text.secondary};

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#2d2f31' : '#e4ebf5'};
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span.count {
    ${DIGIT_DISPLAY}
    font-size: 11px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

/* ─── 4. 하단 큐레이션 · 인포그래픽 보드 ─── */

export const BottomSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

export const DeckModeBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-bottom: 10px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const DeckTabGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f0f4f9'};
  flex-wrap: wrap;
`

export const DeckTabBtn = styled.button<{ $active: boolean }>`
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(168, 199, 250, 0.18)'
        : '#ffffff'
      : 'transparent'};
  box-shadow: ${({ theme, $active }) =>
    $active && theme.mode !== 'dark'
      ? '0 1px 2px rgba(15, 23, 42, 0.08)'
      : 'none'};
  border: none;
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#d3e3fd'
        : '#0b57d0'
      : theme.colors.text.secondary};
  font-family: ${SANS};
  font-size: 12.5px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  height: 30px;
  padding: 0 13px;
  border-radius: 999px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    color: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? '#d3e3fd'
          : '#0b57d0'
        : theme.colors.text.primary};
  }
`

export const DeckTabCount = styled.span`
  font-size: 11px;
  opacity: 0.85;
  ${DIGIT_DISPLAY}
`

export const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
`

export const SectionTitle = styled.h2`
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${SANS};
`

export const ViewAllButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
  font-family: ${SANS};
  padding: 4px 10px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: background-color 0.15s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.12)' : '#e8f0fe'};
  }
`

export const EventGrid = styled.div`
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 680px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const EventCard = styled.button<{ $accentColor?: string }>`
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 16px;
  padding: 15px 16px 14px 22px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
  width: 100%;
  min-width: 0;
  position: relative;
  text-align: left;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#2a2c2f' : '#f8fafd'};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }

  &::before {
    content: '';
    position: absolute;
    left: 11px;
    top: 17px;
    width: 3px;
    height: 18px;
    background: ${({ $accentColor, theme }) =>
      $accentColor || theme.colors.active};
    border-radius: 999px;
  }
`

export const EventTitle = styled.div`
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${SANS};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const CardMetaRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  ${DIGIT_DISPLAY}
`

export const MetaDot = styled.span`
  display: inline-block;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.text.tertiary};
`

export const DescLine = styled.div`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: ${SANS};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const CardFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  margin-top: 2px;
`

export const OpenChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.14)' : '#e8f0fe'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
  font-size: 11.5px;
  font-weight: 600;

  svg {
    width: 12px;
    height: 12px;
    fill: currentColor;
  }
`

export const EmptyState = styled.div`
  grid-column: 1 / -1;
  padding: 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: ${SANS};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f8fafd'};
  border-radius: 16px;
`

export const InfographicGrid = styled.div`
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 12px;

  @media (max-width: 780px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const SurfaceCard = styled.section`
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 16px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`

export const CardHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
`

export const CardTitleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

export const CardTitle = styled.h3`
  margin: 0;
  font-size: 13.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${SANS};
`

export const CardBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#2d2f31' : '#f0f4f9'};
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  ${DIGIT_DISPLAY}
`

export const EraModeSwitch = styled.div`
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1b1c1d' : '#f0f4f9'};
`

export const EraModeBtn = styled.button<{ $active: boolean }>`
  height: 24px;
  padding: 0 10px;
  border: none;
  border-radius: 999px;
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(168, 199, 250, 0.18)'
        : '#ffffff'
      : 'transparent'};
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#a8c7fa'
        : '#0b57d0'
      : theme.colors.text.secondary};
  font-family: ${SANS};
  font-size: 11px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  cursor: pointer;
  ${DIGIT_DISPLAY}
`

export const SimpleCenturyBarsRow = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 112px;
  padding-top: 12px;
  overflow-x: auto;
`

export const SimpleCenturyCol = styled.button`
  flex: 1 1 24px;
  min-width: 22px;
  max-width: 48px;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  font-family: inherit;
  cursor: pointer;
`

export const SimpleCenturyCount = styled.span`
  font-size: 10px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  ${DIGIT_DISPLAY}
`

export const SimpleCenturyTrack = styled.div`
  width: 100%;
  flex: 1;
  min-height: 0;
  border-radius: 4px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1b1c1d' : '#f0f4f9'};
  display: flex;
  align-items: flex-end;
  overflow: hidden;
`

export const SimpleCenturyFill = styled.div<{ $color: string }>`
  width: 100%;
  border-radius: 4px 4px 0 0;
  background: ${({ $color }) => $color};
  opacity: 0.9;
`

export const SimpleCenturyLabel = styled.span`
  font-size: 10px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  ${DIGIT_DISPLAY}
`

export const DomainInfographicBody = styled.div`
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr);
  gap: 14px;
  align-items: center;

  @media (max-width: 500px) {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
  }
`

export const DonutWrap = styled.div`
  position: relative;
  width: 104px;
  height: 104px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`

export const DonutCenter = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  text-align: center;
`

export const DonutTotalNum = styled.span`
  font-size: 15px;
  font-weight: 700;
  line-height: 1.1;
  color: ${({ theme }) => theme.colors.text.primary};
  ${DIGIT_DISPLAY}
`

export const DonutTotalLabel = styled.span`
  font-size: 10px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const DomainBarList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  min-width: 0;
`

export const DomainBarRow = styled.button<{
  $active?: boolean
  $dimmed?: boolean
}>`
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) 64px;
  align-items: center;
  gap: 8px;
  padding: 3px 6px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? theme.colors.border.default : 'transparent'};
  border-radius: 8px;
  background: ${({ theme, $active }) =>
    $active ? theme.colors.hover : 'transparent'};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.45 : 1)};
  font-family: ${SANS};
  text-align: left;
  cursor: pointer;

  &:hover {
    opacity: 1;
    background: ${({ theme }) => theme.colors.hover};
  }
`

export const DomainLabelCell = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
`

export const DomainSwatch = styled.span<{ $color: string }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

export const DomainTrack = styled.span`
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.tertiary};
  overflow: hidden;
`

export const DomainFill = styled.span<{ $pct: number; $color: string }>`
  display: block;
  width: ${({ $pct }) => `${$pct}%`};
  height: 100%;
  border-radius: 999px;
  background: ${({ $color }) => $color};
`

export const DomainStatCell = styled.span`
  font-size: 11px;
  font-weight: 600;
  text-align: right;
  color: ${({ theme }) => theme.colors.text.secondary};
  ${DIGIT_DISPLAY}
`

export const VolumeGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 680px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const VolumeCard = styled.button`
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 16px;
  padding: 15px 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  text-align: left;
  font-family: ${SANS};
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#2a2c2f' : '#f8fafd'};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

export const VolumeTop = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const VolumeValue = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-size: 22px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  ${DIGIT_DISPLAY}
`

export const VolumeUnit = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const VolumeDesc = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
