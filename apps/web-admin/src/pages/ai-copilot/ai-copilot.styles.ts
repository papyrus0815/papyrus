import styled, { css, keyframes } from 'styled-components'

import {
  BODY_TEXT,
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerChipFill,
  ledgerHairline,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerRowWash,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'

const pulseAnim = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
`

/* ==================== FULL-VIEWPORT WORKSPACE SHELL ==================== */

export const WorkspaceRoot = styled.div`
  ${BODY_TEXT}
  width: 100%;
  height: var(--canvas-height, 100vh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 980px) {
    height: auto;
    min-height: var(--canvas-height, 100vh);
    overflow: visible;
  }
`

export const TopChromeBar = styled.header`
  height: 54px;
  flex-shrink: 0;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};

  @media (max-width: 980px) {
    height: auto;
    padding: 12px 16px;
    flex-wrap: wrap;
    gap: 10px;
  }
`

export const ChromeLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 0;

  @media (max-width: 980px) {
    flex-wrap: wrap;
    gap: 8px 14px;
    width: 100%;
  }
`

export const BrandTitleWrap = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 9px;
`

export const HeadlineAccentBar = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  flex-shrink: 0;
`

export const BrandTitle = styled.h1`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
`

export const UnderlineTabs = styled.nav`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f0f4f9'};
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
        ? 'rgba(168, 199, 250, 0.18)'
        : '#ffffff'
      : 'transparent'};
  box-shadow: ${({ theme, $active }) =>
    $active && theme.mode !== 'dark'
      ? '0 1px 2px rgba(15, 23, 42, 0.08)'
      : 'none'};
  font: inherit;
  font-size: 12.5px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#d3e3fd'
        : '#0b57d0'
      : theme.colors.text.secondary};
  cursor: pointer;
  white-space: nowrap;
  transition:
    color ${MOTION.fast} ease,
    background-color ${MOTION.fast} ease;

  svg {
    color: ${({ theme, $active }) =>
      $active ? ledgerAccent(theme.mode) : theme.colors.text.tertiary};
  }

  &:hover {
    color: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? '#d3e3fd'
          : '#0b57d0'
        : theme.colors.text.primary};
  }

  @media (max-width: 980px) {
    height: 32px;
  }
`

export const ChromeRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;

  @media (max-width: 980px) {
    padding-bottom: 10px;
  }
`

export const CorpusSummaryMeta = styled.div`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-right: 4px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;

  b {
    color: ${({ theme }) => theme.colors.text.secondary};
    font-weight: 650;
  }

  @media (max-width: 1240px) {
    display: none;
  }
`

export const StatusDot = styled.span<{ $online: boolean }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ $online }) => ($online ? '#10b981' : '#f59e0b')};
`

export const MainStage = styled.main`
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
    $borderRight ? `1px solid ${ledgerHairlineStrong(theme.mode)}` : 'none'};
  border-left: ${({ theme, $borderLeft }) =>
    $borderLeft ? `1px solid ${ledgerHairlineStrong(theme.mode)}` : 'none'};
  background: ${({ theme, $tinted }) =>
    $tinted
      ? theme.mode === 'dark'
        ? '#202124'
        : '#f8fafd'
      : ledgerBackground(theme.mode)};

  @media (max-width: 980px) {
    width: 100%;
    height: auto;
    border-right: none;
    border-left: none;
    border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  }
`

export const PaneSubHeader = styled.div`
  min-height: 46px;
  flex-shrink: 0;
  padding: 6px 20px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
`

export const PaneSubTitle = styled.h2`
  margin: 0;
  font-size: 12.5px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  gap: 7px;

  span.count {
    ${DIGIT_DISPLAY}
    font-size: 11px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
    background: ${({ theme }) => ledgerChipFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

export const PaneScrollArea = styled.div<{ $padding?: string }>`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: ${({ $padding }) => $padding ?? '20px 24px'};
`

export const PaneFooterBar = styled.div<{ $rightSafeInset?: boolean }>`
  height: 54px;
  flex-shrink: 0;
  padding: 0 ${({ $rightSafeInset }) => ($rightSafeInset ? '84px' : '20px')} 0
    20px;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
`

/* ==================== ONBOARDING & HOW-TO GUIDES ==================== */

export const HowToStepsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`

export const HowToStepCard = styled.div`
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f8fafd'};
  display: flex;
  flex-direction: column;
  gap: 5px;
`

export const StepBadge = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

export const StepTitle = styled.div`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const StepDesc = styled.p`
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const StarterCardsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 680px) {
    grid-template-columns: 1fr;
  }
`

export const StarterPromptCard = styled.button`
  text-align: left;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#ffffff'};
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  font: inherit;
  transition:
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  &:hover {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#2a2c2f' : '#f0f4f9'};
  }
`

export const StarterCategory = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

export const StarterQuestionText = styled.div`
  font-size: 13px;
  font-weight: 600;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const EmptyGuideWrap = styled.div`
  max-width: 560px;
  margin: 28px auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
`

export const FormatExamplePre = styled.pre`
  ${DIGIT_DISPLAY}
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f0f4f9'};
  font-size: 11.5px;
  line-height: 1.62;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
`

/* ==================== TAB 1: RESEARCH CANVAS & BOTTOM COMPOSER ==================== */

export const ResearchCanvasScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 32px clamp(24px, 4.5vw, 68px) 24px;
`

export const ResearchContentInner = styled.div`
  max-width: 840px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 22px;
`

export const QuestionTitle = styled.h2`
  margin: 0;
  font-size: 19px;
  font-weight: 750;
  line-height: 1.4;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const AnswerMetaLine = styled.div`
  ${DIGIT_DISPLAY}
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  padding-bottom: 14px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

export const ComposerDockWrap = styled.div`
  flex-shrink: 0;
  padding: 8px clamp(24px, 4.5vw, 68px) 20px;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
`

export const ComposerFrame = styled.div`
  max-width: 840px;
  margin: 0 auto;
  border-radius: 24px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#37393b' : '#dde3ea')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f0f4f9'};
  padding: 14px 18px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition:
    border-color ${MOTION.fast} ease,
    background-color ${MOTION.fast} ease,
    box-shadow ${MOTION.fast} ease;

  &:focus-within {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#282a2c' : '#ffffff'};
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? '0 4px 20px rgba(0, 0, 0, 0.32)'
        : '0 4px 20px rgba(11, 87, 208, 0.08)'};
  }
`

export const ComposerInput = styled.textarea`
  width: 100%;
  min-height: 46px;
  max-height: 150px;
  padding: 2px 2px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13.5px;
  line-height: 1.55;
  resize: none;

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

export const WelcomeCenter = styled.div`
  max-width: 780px;
  margin: 28px auto 0;
  display: flex;
  flex-direction: column;
  gap: 22px;

  h2 {
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  p.lead {
    margin: -10px 0 0;
    font-size: 13.5px;
    line-height: 1.6;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

/* ==================== REFERENCE SIDEBAR CARDS ==================== */

export const RefList = styled.div`
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

export const RefCard = styled.div<{ $highlighted?: boolean }>`
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid
    ${({ theme, $highlighted }) =>
      $highlighted
        ? ledgerAccent(theme.mode)
        : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $highlighted }) =>
    $highlighted
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? '#242628'
        : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition:
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  &:hover {
    border-color: ${({ theme, $highlighted }) =>
      $highlighted
        ? ledgerAccent(theme.mode)
        : ledgerHairlineHover(theme.mode)};
  }
`

export const RefBadgePill = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 6px;
  border-radius: ${RADIUS.PILL};
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
`

export const RefItemTitle = styled.div`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.38;
`

export const RefItemSnippet = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

/* ==================== TAB 2: FULL-BLEED DOCUMENT EDITOR ==================== */

export const DocMetaInputsBar = styled.div`
  padding: 10px 20px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 10px;
  background: ${({ theme }) => ledgerBackground(theme.mode)};

  @media (max-width: 680px) {
    grid-template-columns: 1fr;
  }
`

export const FullBleedEditor = styled.textarea`
  flex: 1;
  width: 100%;
  min-height: 320px;
  padding: 18px 20px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1b1c1d' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13.5px;
  line-height: 1.72;
  resize: none;

  &:focus {
    outline: none;
  }
`

export const TextLinkBtn = styled.button<{ $active?: boolean }>`
  padding: 4px 8px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 550)};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

/* ==================== SHARED CONTROLS & LEDGER TABLES ==================== */

export const InlineRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

export const InputField = styled.input`
  height: 34px;
  padding: 0 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

export const TextAreaField = styled.textarea`
  width: 100%;
  min-height: 82px;
  padding: 9px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

export const FieldGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 7px;
`

export const FieldCaption = styled.label`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const PrimaryBtn = styled.button`
  height: 34px;
  padding: 0 18px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1a73e8' : '#0b57d0'};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: background ${MOTION.fast} ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1967d2' : '#0842a0'};
  }

  &:disabled {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: not-allowed;
  }
`

export const UtilityBtn = styled.button<{ $active?: boolean }>`
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? ledgerAccentBorder(theme.mode)
        : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerRowWash(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const SwitchToggle = styled.button<{ $checked: boolean }>`
  position: relative;
  width: 34px;
  height: 19px;
  padding: 0;
  border-radius: 999px;
  border: none;
  cursor: pointer;
  background: ${({ theme, $checked }) =>
    $checked
      ? ledgerAccent(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255,255,255,0.2)'
        : '#cbd5e1'};
  transition: background ${MOTION.fast} ease;

  &::after {
    content: '';
    position: absolute;
    top: 2.5px;
    left: ${({ $checked }) => ($checked ? '17.5px' : '2.5px')};
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    transition: left ${MOTION.fast} ease;
  }
`

export const QuietNoticeBar = styled.div`
  padding: 10px 14px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  font-size: 12px;
  line-height: 1.5;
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

export const FlatLedgerTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;

  th {
    padding: 8px 10px;
    text-align: left;
    font-size: 11px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.tertiary};
    border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    white-space: nowrap;
  }

  td {
    padding: 10px 10px;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
    vertical-align: top;
    line-height: 1.5;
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

export const DividedSummaryStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  padding-bottom: 20px;
  margin-bottom: 24px;

  > div {
    padding: 0 24px;
    border-left: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }

  > div:first-child {
    padding-left: 0;
    border-left: none;
  }

  @media (max-width: 900px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;

    > div {
      padding: 0;
      border-left: none;
    }
  }
`

export const SummaryMetricNumber = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  margin-top: 4px;
`

export const SummaryMetricSub = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-top: 3px;
`

export const LoadingText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  animation: ${pulseAnim} 1.2s ease-in-out infinite;
`

export const SidebarHelpBox = styled.div`
  margin: 14px;
  padding: 14px 15px;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
  line-height: 1.58;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    font-size: 12.5px;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

/* ==================== AUDIT & ERROR LOG LEDGER ==================== */

export const AuditHeaderBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding-bottom: 8px;
`

export const AuditTitleCluster = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
`

export const AuditFilterGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

export const AuditFilterBtn = styled.button<{
  $active: boolean
  $hasAlert?: boolean
}>`
  height: 26px;
  padding: 0 9px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: ${({ theme, $active }) =>
    $active ? ledgerSubtleFill(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
  font: inherit;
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
    font-weight: 650;
    color: ${({ theme, $active, $hasAlert }) => {
      if ($hasAlert) return theme.mode === 'dark' ? '#fca5a5' : '#dc2626'
      return $active ? theme.colors.text.secondary : theme.colors.text.tertiary
    }};
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active ? ledgerSubtleFill(theme.mode) : ledgerHoverFill(theme.mode)};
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
