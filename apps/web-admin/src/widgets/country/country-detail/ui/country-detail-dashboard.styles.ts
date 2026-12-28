import styled, { css } from 'styled-components'

import {
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerInkLine,
  ledgerSubtleFill,
} from './country-ledger-primitives'

/* ─── Design tokens ───────────────────────────────────────────────────── */

const radius = { sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, pill: 999 }
const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
}

const PRIMARY = '#1f1f1f'
const PRIMARY_INK = '#171717'
const PRIMARY_SOFT_BG = 'rgba(0, 0, 0, 0.06)'
const PRIMARY_SOFT_BORDER = 'rgba(0, 0, 0, 0.16)'

const SUCCESS = '#10b981'
const SUCCESS_SOFT_BG = 'rgba(16, 185, 129, 0.12)'

/* 카테고리별 액센트 — KPI는 indigo, 등록현황은 5색 */
export type AccentKey =
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'amber'
  | 'sky'
  | 'emerald'

interface AccentDef {
  base: string
  ink: string
  soft: string
  border: string
  glow: string
  watermark: string
}

const ACCENTS: Record<AccentKey, AccentDef> = {
  indigo: {
    base: '#525252',
    ink: '#262626',
    soft: 'rgba(115, 115, 115, 0.12)',
    border: 'rgba(115, 115, 115, 0.25)',
    glow: 'rgba(115, 115, 115, 0.24)',
    watermark: 'rgba(115, 115, 115, 0.06)',
  },
  violet: {
    base: '#8b5cf6',
    ink: '#7c3aed',
    soft: 'rgba(139, 92, 246, 0.10)',
    border: 'rgba(139, 92, 246, 0.22)',
    glow: 'rgba(139, 92, 246, 0.28)',
    watermark: 'rgba(139, 92, 246, 0.06)',
  },
  rose: {
    base: '#f43f5e',
    ink: '#e11d48',
    soft: 'rgba(244, 63, 94, 0.10)',
    border: 'rgba(244, 63, 94, 0.22)',
    glow: 'rgba(244, 63, 94, 0.26)',
    watermark: 'rgba(244, 63, 94, 0.06)',
  },
  amber: {
    base: '#f59e0b',
    ink: '#d97706',
    soft: 'rgba(245, 158, 11, 0.12)',
    border: 'rgba(245, 158, 11, 0.26)',
    glow: 'rgba(245, 158, 11, 0.30)',
    watermark: 'rgba(245, 158, 11, 0.07)',
  },
  sky: {
    base: '#0ea5e9',
    ink: '#0284c7',
    soft: 'rgba(14, 165, 233, 0.10)',
    border: 'rgba(14, 165, 233, 0.22)',
    glow: 'rgba(14, 165, 233, 0.28)',
    watermark: 'rgba(14, 165, 233, 0.06)',
  },
  emerald: {
    base: '#10b981',
    ink: '#059669',
    soft: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.26)',
    glow: 'rgba(16, 185, 129, 0.28)',
    watermark: 'rgba(16, 185, 129, 0.07)',
  },
}

const accent = ($k: AccentKey | undefined, key: keyof AccentDef) =>
  ACCENTS[$k ?? 'indigo'][key]

/* ─── Surface helpers (Flat Ledger — 무그림자·무들썩임) ───────────────── */

const surfaceStatic = css`
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  box-shadow: none;
`

const surfaceInteractive = css<{ $accent?: AccentKey }>`
  ${surfaceStatic}
  cursor: pointer;
  transition:
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;
  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    border-color: ${({ theme, $accent }) =>
      $accent ? accent($accent, 'border') : ledgerHairlineHover(theme.mode)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme, $accent }) =>
      $accent ? accent($accent, 'base') : ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

/* ─── Layout root ─────────────────────────────────────────────────────── */

export const DashboardRoot = styled.div<{ $tinted?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 24px clamp(24px, 3vw, 40px) 64px;
  gap: 24px;
  /* $tinted(국가 대시보드): 바탕은 아주 옅은 회색, 그 위 카드는 흰 면(테 없음) — 회색 상자를 여러 장 쌓지 않는다.
     같은 Root를 쓰는 인물·관계 탭은 그대로 흰 바탕 */
  /* 내용이 짧아도 회색 바탕이 화면 끝까지 닿게(위 머리·탭 높이만큼 뺀다) — 부모가 늘어나지 않는 구조라 높이로 메운다 */
  ${({ $tinted }) =>
    $tinted ? 'flex: 1 0 auto; min-height: calc(100dvh - 130px);' : ''}
  background: ${({ theme, $tinted }) =>
    $tinted && theme.mode !== 'dark' ? '#f4f5f7' : ledgerBackground(theme.mode)};

  @media (max-width: 768px) {
    padding: 18px 16px 40px;
    gap: 20px;
  }
`

export const Section = styled.section<{ $wide?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${space.lg}px;
  padding-top: 26px;
  border-top: 1px solid ${({ theme }) => ledgerInkLine(theme.mode)};
  scroll-margin-top: 112px;
  min-width: 0;

  ${({ $wide }) =>
    $wide &&
    css`
      grid-column: 1 / -1;
    `}

  &:first-of-type {
    padding-top: 0;
    border-top: none;
  }

  & & {
    padding-top: 0;
    border-top: none;
  }
`

export const SectionTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: ${space.xs}px;
`

export const SectionTitleIcon = styled.div`
  width: 26px;
  height: 26px;
  border-radius: ${RADIUS.SM};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.secondary};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};

  svg {
    width: 14px;
    height: 14px;
  }
`

export const SectionTitleText = styled.h2`
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.015em;
`

export const SectionAction = styled.button`
  appearance: none;
  margin-left: auto;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color ${MOTION.fast} ease,
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  svg {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: -2px;
  }

  & + & {
    margin-left: 0;
  }
`

export const SectionHeaderActions = styled.div`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;

  > button {
    margin-left: 0;
  }
`

export const SectionCountChip = styled.span.attrs<{
  'data-section-count'?: string
}>({
  'data-section-count': '',
})`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: ${space.xs}px;
  padding: 2px 7px;
  border-radius: ${RADIUS.SM};
  font-size: 11.5px;
  font-weight: 600;
  ${DIGIT_DISPLAY}
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
`

export const CardPanel = styled.div`
  position: relative;
  border-radius: ${RADIUS.MD};
  padding: ${space.lg}px ${space.xl}px;
  ${surfaceStatic}
  display: flex;
  flex-direction: column;
  gap: ${space.md}px;
  overflow: hidden;
`

export const CardPanelTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${space.md}px;
`

export const CardPanelTitle = styled.h3`
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const CardPanelHint = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ─── Completeness — 도넛 차트 ────────────────────────────────────────── */

export const CompletenessRow = styled.div`
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: ${space.xl}px;
  @media (max-width: 480px) {
    grid-template-columns: 1fr;
    justify-items: center;
    text-align: center;
  }
`

export const DonutWrap = styled.div`
  position: relative;
  width: 96px;
  height: 96px;
  flex-shrink: 0;
`

export const DonutSvg = styled.svg`
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
`

export const DonutTrackCircle = styled.circle`
  fill: none;
  stroke: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15, 23, 42, 0.08)'};
  stroke-width: 10;
`

export const DonutFillCircle = styled.circle<{ $full: boolean }>`
  fill: none;
  stroke: ${({ $full, theme }) =>
    $full ? SUCCESS : ledgerAccent(theme.mode)};
  stroke-width: 10;
  stroke-linecap: round;
  transition:
    stroke-dashoffset 0.5s cubic-bezier(0.22, 1, 0.36, 1),
    stroke 0.3s ease;
`

export const DonutCenter = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0;
`

export const DonutPercent = styled.span`
  font-size: 22px;
  font-weight: 800;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.03em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
`

export const DonutSubLabel = styled.span`
  margin-top: 2px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-transform: uppercase;
  letter-spacing: 0.06em;
`

export const CompletenessTextCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${space.sm}px;
  min-width: 0;
`

export const CompletenessLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 500;
`

export const CompletenessLineStrong = styled.span`
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
`

export const CompletionFullState = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${space.sm}px;
  padding: 6px 10px;
  border-radius: 6px;
  background: ${SUCCESS_SOFT_BG};
  color: ${SUCCESS};
  font-size: 12px;
  font-weight: 700;
  align-self: flex-start;
`

export const CompletionCheckIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  svg {
    width: 14px;
    height: 14px;
  }
`

export const MissingChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const missingChipBase = css`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: ${radius.pill}px;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255,255,255,0.05)'
      : 'rgba(15, 23, 42, 0.04)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
  /* 비어 있다는 표시는 속 빈 점으로 — 빨간 점은 '오류'로 읽혀 할 일 목록이 경고판이 됐다 */
  &::before {
    content: '';
    width: 6px;
    height: 6px;
    box-sizing: border-box;
    border-radius: ${radius.pill}px;
    border: 1.5px solid currentColor;
    opacity: 0.6;
    flex-shrink: 0;
  }
`

export const MissingChip = styled.span`
  ${missingChipBase}
`

export const MissingChipButton = styled.button`
  ${missingChipBase}
  appearance: none;
  cursor: pointer;
  font-family: inherit;
  transition:
    background ${MOTION.fast} ease,
    border-color ${MOTION.fast} ease,
    color ${MOTION.fast} ease;
  &:hover {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

export const EmptyHint = styled.p`
  margin: 0;
  padding: ${space.lg}px ${space.xl}px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  border-radius: 8px;
  line-height: 1.5;
  ${surfaceStatic}
`

/* ─── 최근 활동 — 무컨테이너 헤어라인 원장 ─────────────────────────── */

export const FeedPanel = styled.div`
  position: relative;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 14px;
`

export const ActivityToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
`

export const ActivityFilterGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
`

export const ActivityFilterPill = styled.button<{ $active: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? PRIMARY_SOFT_BORDER : theme.colors.border.light};
  background: ${({ $active }) => ($active ? PRIMARY_SOFT_BG : 'transparent')};
  color: ${({ theme, $active }) =>
    $active ? PRIMARY : theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    color: ${({ theme, $active }) =>
      $active ? PRIMARY : theme.colors.text.primary};
    border-color: ${({ theme, $active }) =>
      $active ? PRIMARY_SOFT_BORDER : theme.colors.border.medium};
  }
`

export const ActivityFilterCount = styled.span<{ $active: boolean }>`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme, $active }) =>
    $active ? PRIMARY : theme.colors.text.tertiary};
`

export const ActivitySummaryMeta = styled.span`
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const ActivityRightGroup = styled.div`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
`

export const ActivityHeadlineStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

export const ActivityHeadlineCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 14px;
  min-width: 0;
  border-right: 1px solid ${({ theme }) => theme.colors.border.light};

  &:first-child {
    padding-left: 2px;
  }

  &:last-child {
    border-right: none;
    padding-right: 2px;
  }

  @media (max-width: 960px) {
    &:nth-child(2n) {
      border-right: none;
    }

    &:nth-child(-n + 2) {
      border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
    }
  }

  @media (max-width: 560px) {
    padding: 9px 4px;
    border-right: none;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

    &:last-child {
      border-bottom: none;
    }
  }
`

export const ActivityHeadlineLabel = styled.span`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  letter-spacing: -0.01em;
`

export const ActivityHeadlineValue = styled.strong`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const ActivityHeadlineMeta = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const ActivityGroupBlock = styled.div`
  display: flex;
  flex-direction: column;
`

export const ActivityGroupHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 8px;
  font-size: 11.5px;
  font-weight: 800;
  color: ${({ theme }) => theme.colors.text.tertiary};
  letter-spacing: 0.04em;
`

export const ActivityGroupCount = styled.span`
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FeedList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};

  @media (min-width: 820px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const FeedItem = styled.li`
  position: relative;
  min-width: 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (min-width: 820px) {
    &:nth-child(odd) {
      border-right: 1px solid ${({ theme }) => theme.colors.border.light};
      padding-right: 14px;
    }
    &:nth-child(even) {
      padding-left: 14px;
    }
    &:last-child:nth-child(odd) {
      grid-column: 1 / -1;
      border-right: none;
      padding-right: 0;
    }
  }
`

export const FeedDot = styled.span<{ $accent?: AccentKey }>`
  display: none;
`

export const FeedRow = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 6px;
  border-radius: 6px;
  border: none;
  background: transparent;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  width: 100%;
  box-sizing: border-box;
  transition: background 0.14s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
  }
  &:focus-visible {
    outline: 2px solid ${PRIMARY};
    outline-offset: -2px;
  }
`

export const FeedAvatar = styled.div<{
  $accent?: AccentKey
  $round?: boolean
}>`
  width: 32px;
  height: 32px;
  border-radius: ${({ $round }) => ($round ? `${radius.pill}px` : '8px')};
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  overflow: hidden;
  background: ${({ $accent }) => accent($accent, 'soft')};
  color: ${({ $accent }) => accent($accent, 'ink')};
  border: 1px solid ${({ $accent }) => accent($accent, 'border')};
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  svg {
    width: 14px;
    height: 14px;
  }
`

export const FeedTextCol = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

export const FeedTitleLine = styled.span`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

export const FeedLabel = styled.span`
  min-width: 0;
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const FeedUpdateBadge = styled.span`
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  color: ${PRIMARY};
  background: ${PRIMARY_SOFT_BG};
`

export const FeedSubLabel = styled.span`
  min-width: 0;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.secondary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const FeedMetaCol = styled.span`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  flex-shrink: 0;
`

/** 인물·사건·정체·재임 등 도메인 구분 */
export const FeedKind = styled.span<{ $accent?: AccentKey }>`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  color: ${({ $accent }) => accent($accent, 'ink')};
  background: ${({ $accent }) => accent($accent, 'soft')};
  white-space: nowrap;
`

export const FeedTime = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`

export const ActivityFooterRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding-top: 2px;
`

export const ActivityToggleBtn = styled.button`
  appearance: none;
  padding: 5px 11px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.medium};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

export const ActivityEmptyGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

export const ActivityEmptyCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 12px 14px;
  border-right: 1px solid ${({ theme }) => theme.colors.border.light};

  &:first-child {
    padding-left: 2px;
  }

  &:last-child {
    border-right: none;
    padding-right: 2px;
  }

  @media (max-width: 960px) {
    &:nth-child(2n) {
      border-right: none;
    }

    &:nth-child(-n + 2) {
      border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
    }
  }

  @media (max-width: 560px) {
    padding: 9px 4px;
    border-right: none;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

    &:last-child {
      border-bottom: none;
    }
  }
`

export const ActivityEmptyLabel = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const ActivityEmptyValue = styled.span`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.72;
`

export const FeedEmpty = styled.p`
  margin: 0;
  padding: ${space.lg}px 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  line-height: 1.5;
`

export const EmptyWithCta = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${space.md}px;
  padding: ${space.xl}px 0;
  & > p {
    padding: 0;
  }
`

export const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`

/* ─── 대륙 비교 칩 ───────────────────────────────────────────────────── */

export const CompareLine = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  z-index: 1;
`

/**
 * 대륙 평균 대비 — 방향은 부호(+/−)가 이미 말한다. 색은 쓰지 않는다.
 *
 * 예전엔 크면 초록, 작으면 빨강이었다. 인구·면적은 성적이 아니라 크기라서, 한국
 * 인구가 아시아 평균보다 적다는 사실이 빨간 경고로 찍혔다(-93%). 좋고 나쁨이 없는
 * 비교에 신호등 색을 입히면 없는 판단을 지어낸다.
 */
export const ComparePill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15, 23, 42, 0.045)'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
`

/* ─── 정치 카드 (선거) ──────────────────────────────────────────────── */

/* 선거 카드 — 큰 D-N 표기 */
export const ElectionDay = styled.div<{ $past?: boolean }>`
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: ${({ $past }) => ($past ? '#64748b' : PRIMARY_INK)};
`

export const ElectionMeta = styled.div`
  margin-top: 2px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const ElectionName = styled.span`
  display: block;
  max-width: 100%;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

/* ─── 활동 헤더 보조 텍스트 ─────────────────────────────────────────── */

export const LastUpdatedHint = styled.span`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;

  /* 아이콘이 글자(12px)보다 커서 20px로 떠 있었다 — 글자 높이에 맞춘다 */
  svg {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
  }
`

export const EmptyCtaButton = styled.button`
  appearance: none;
  cursor: pointer;
  font-family: inherit;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  background: ${PRIMARY};
  color: #ffffff;
  border: 1px solid ${PRIMARY_INK};
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
  svg {
    width: 13px;
    height: 13px;
  }
  &:hover {
    background: ${PRIMARY_INK};
  }
  &:focus-visible {
    outline: 2px solid ${PRIMARY};
    outline-offset: 2px;
  }
`

/* ── 개편(2026-08): 규모 지표 바 · 지금 · 하단 2열 ───────────────────────────── */

/**
 * 규모 지표 스펙 바 — 외곽 둥근 박스 및 점선 빈 상태 상자를 제거하고,
 * 상·하단 헤어라인 실선과 열 구분선으로 인구·면적·밀도·수도·GDP 등 핵심 제원을 정돈한다.
 */
export const FactBar = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const FactSpecGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  width: 100%;

  @media (max-width: 1180px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (max-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const Fact = styled.div<{ $missing?: boolean; $clickable?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 12px 16px;
  border-right: 1px solid ${({ theme }) => theme.colors.border.light};
  transition: background 0.14s ease;

  ${({ $clickable, theme }) =>
    $clickable &&
    css`
      cursor: pointer;
      &:hover {
        background: ${theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.035)'
          : 'rgba(115, 115, 115, 0.035)'};
      }
      &:focus-visible {
        outline: 2px solid ${PRIMARY};
        outline-offset: -2px;
        border-radius: 4px;
      }
    `}

  &:first-child {
    padding-left: 2px;
  }

  &:last-child {
    border-right: none;
    padding-right: 2px;
  }

  @media (max-width: 1180px) and (min-width: 641px) {
    &:nth-child(3n) {
      border-right: none;
    }
    &:nth-child(3n + 1) {
      padding-left: 2px;
    }
    &:nth-child(-n + 3) {
      border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
    }
  }

  @media (max-width: 640px) {
    padding: 10px 12px;
    &:nth-child(2n) {
      border-right: none;
    }
    &:nth-child(2n + 1) {
      padding-left: 2px;
    }
    &:nth-child(-n + 4) {
      border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
    }
  }
`

export const FactHeadRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const FactLabel = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FactValue = styled.span<{ $missing?: boolean }>`
  font-size: ${({ $missing }) => ($missing ? '14px' : '19px')};
  font-weight: ${({ $missing }) => ($missing ? 600 : 800)};
  letter-spacing: -0.02em;
  color: ${({ theme, $missing }) =>
    $missing ? theme.colors.text.tertiary : theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const FactUnit = styled.span`
  margin-left: 3px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FactSubNote = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const FactEmptyRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 8px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  width: 100%;
  box-sizing: border-box;
`

export const FactEmptyText = styled.span`
  flex: 1 1 240px;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const FactEmptyActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

export const FactEmptyAction = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition:
    border-color ${MOTION.fast} ease,
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  &:hover {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  }
`

export const FactDescriptionBar = styled.div`
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  width: 100%;
  box-sizing: border-box;
`

export const FactDescriptionLabel = styled.span`
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FactDescriptionText = styled.p`
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

export const FactDescriptionEditBtn = styled.button`
  appearance: none;
  flex-shrink: 0;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    border-color: #1f1f1f;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  }
`

/**
 * 첫 화면(Above-the-Fold) 국가 정체성 3단 요약 바 —
 * 스크롤 없이 "현행 정체·헌정 / 현직 국가원수·정부수반 / 직계 전신·역사 계보"를 한눈에 읽고 바로 이동한다.
 */
export const AtAGlanceStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const AtAGlanceCell = styled.button`
  appearance: none;
  border: none;
  border-right: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  font-family: inherit;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 11px 16px;
  cursor: pointer;
  transition: background 0.14s ease;

  &:first-child {
    padding-left: 2px;
  }

  &:last-child {
    border-right: none;
    padding-right: 2px;
  }

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.035)'
        : 'rgba(115, 115, 115, 0.035)'};
  }

  &:focus-visible {
    outline: 2px solid ${PRIMARY};
    outline-offset: -2px;
    border-radius: 4px;
  }

  @media (max-width: 900px) {
    padding: 10px 4px;
    border-right: none;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

    &:last-child {
      border-bottom: none;
    }
  }
`

export const AtAGlanceLabelRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
`

export const AtAGlanceLabel = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AtAGlanceArrow = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.primary};
  opacity: 0.78;
`

export const AtAGlanceMainRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

export const AtAGlanceAvatar = styled.span`
  width: 22px;
  height: 22px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top;
  }
`

export const AtAGlanceValue = styled.span<{ $muted?: boolean }>`
  font-size: 14px;
  font-weight: ${({ $muted }) => ($muted ? 600 : 800)};
  letter-spacing: -0.02em;
  color: ${({ theme, $muted }) =>
    $muted ? theme.colors.text.tertiary : theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const AtAGlanceSub = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

/** 하단 보조 — 최근 활동과 완성도를 나란히 */
/** 좁은 화면에서만 — 넓어지면 이 내용이 우측 레일로 간다 */
export const BottomRow = styled.div`
  padding-top: 30px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};

  /* 이 줄은 두 섹션을 나란히 세운다 — 각자 선을 그으면 한쪽만 그어져 짝짝이가 된다 */
  > section {
    padding-top: 0;
    border-top: none;
  }

  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  /* 두 칸이 서로 높이를 맞추면 짧은 쪽(완성도) 아래가 통째로 빈다 — 각자 내용만큼만 */
  align-items: start;
  gap: 16px;

  @media (max-width: 1100px) {
    grid-template-columns: minmax(0, 1fr);

    > section + section {
      padding-top: 30px;
      border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
    }
  }
`

/**
 * 기업·거시·경제 지표 묶음 그릇.
 *
 * 자료가 있는 섹션($wide)은 전체 폭(1 / -1)을 다 써서 두 장짜리 차트·피라미드·교역도를
 * 넉넉하게 펼치고, 아직 비어 있는 섹션들은 2열 격자로 나란히 앉혀 빈 안내 상자 다섯 개가
 * 세로로 1,400px 넘게 이어지는 스크롤 피로를 줄인다.
 */
export const IndicatorsGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${space.xxxl}px 24px;
  align-items: start;

  /* 이 그릇의 첫 섹션도 앞선 섹션(BottomRow)과 같은 구분선을 갖도록 보장 */
  > section:first-of-type {
    padding-top: 30px;
    border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
  }

  @media (min-width: 1100px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));

    /* 홀수 개 섹션이 모두 1칸일 때 마지막 섹션이 왼쪽 반만 차지해 우측이 비는 현상 방지 */
    > section:last-child:nth-child(odd) {
      grid-column: 1 / -1;
    }
  }
`

/* ─── 사건 연표 (2026-09) ─────────────────────────────────────────────── */

/**
 * 기록 2열 원장 + 사건 연표.
 *
 * 기록 원장이 2열 전체 폭을 쓰므로 사건 연표는 아래에 무컨테이너 실선 블록으로 이어 붙인다.
 */
export const RecordGrid = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
`

export const RecordGridBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  min-width: 0;
`

export const EventTimelineBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding-top: 12px;
`

export const EventTimelineLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ─── 국가 메모 기록 (country_record) ────────────────────────────────── */

export const CountryNotesBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
`

export const CountryNotesHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const CountryNotesActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;

  > button {
    margin-left: 0;
  }
`

export const CountryNotesList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};

  @media (min-width: 780px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const CountryNoteItem = styled.li`
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 10px 6px;
  min-width: 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (min-width: 780px) {
    &:nth-child(odd) {
      border-right: 1px solid ${({ theme }) => theme.colors.border.light};
      padding-right: 14px;
    }
    &:nth-child(even) {
      padding-left: 14px;
    }
    &:last-child:nth-child(odd) {
      grid-column: 1 / -1;
      border-right: none;
      padding-right: 6px;
    }
  }
`

export const CountryNoteDate = styled.span`
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const CountryNoteText = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`

/* ─── 교역 품목 (2026-09) ─────────────────────────────────────────────── */

/**
 * 수출·수입 두 블록의 그릇.
 *
 * 세로로 쌓아 두면 구조가 똑같은 두 덩어리가 위아래로 이어져 섹션이 길어지고,
 * 무엇보다 **두 방향을 나란히 못 본다** — '수출은 에너지 위주, 수입은 운송장비 위주'는
 * 두 그림을 번갈아 봐야 나오는 말이었다. 폭이 나면 좌우로 세운다.
 * 뷰포트가 아니라 이 그릇의 폭으로 판단한다(대시보드 열 폭은 화면 폭과 다르다).
 */
export const TradeGroupsContainer = styled.div`
  container-type: inline-size;
`

export const TradeItemGroups = styled.div`
  display: grid;
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @container (min-width: 720px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const TradeItemGroup = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 10px;
  margin-top: 4px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const TradeItemLabel = styled.span`
  flex-shrink: 0;
  width: 52px;
  padding-top: 3px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/**
 * 품목·상대 한 칸 — 이름과 값을 한 줄에 두고, **막대는 그 아래에 칸 너비만큼** 깐다.
 *
 * 두 번 갈아엎은 자리다. ① 알약 칩은 스무 개가 모두 같은 크기라 5.7%와 1.2%가 같아
 * 보였고, ② 칩 배경을 비중만큼 채웠더니 칩 너비가 글자 수를 따라가서 '석유제품
 * 4.1%'가 '원유 5.7%'보다 길어졌다 — 길이가 거짓말을 했다. ③ 이름·트랙·값을 가로로
 * 세웠더니 이번엔 짧은 이름과 막대 사이가 한 뼘씩 벌어졌다.
 * 이름 위·막대 아래로 쌓으면 셋이 다 풀린다 — 칸마다 트랙 길이가 같고(비교 성립),
 * 이름 길이와 무관하며(거짓 인코딩 없음), 빈 가로 여백도 없다.
 */
export const TradeItemRows = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(178px, 1fr));
  gap: 12px 22px;
  flex: 1 1 260px;
  min-width: 0;
`

export const TradeItemHead = styled.span`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
`

export const TradeItemName = styled.span`
  min-width: 0;
  word-break: keep-all;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const TradeItemValue = styled.span`
  flex-shrink: 0;
  font-size: 13.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const TradeItemRow = styled.span<{ $clickable?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};

  /* 누를 수 있는 칸만 반응한다 — 자유 입력 품목은 갈 곳이 없어 그대로 둔다 */
  &:hover ${TradeItemName} {
    text-decoration: ${({ $clickable }) => ($clickable ? 'underline' : 'none')};
    text-underline-offset: 3px;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.active};
    outline-offset: 3px;
    border-radius: 4px;
  }
`

export const TradeItemTrack = styled.span`
  height: 7px;
  border-radius: ${radius.pill}px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)'};
`

export const TradeItemFill = styled.span<{ $color: string }>`
  display: block;
  height: 100%;
  border-radius: ${radius.pill}px;
  background: ${({ $color }) => $color};
`

/** 상대·제도·연결 — 이름 뒤에 잔글씨로 붙는다 */
export const TradeItemPartner = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/* ─── 교역 분류 구성 범례 ────────────────────────────────────────────── */

export const TradeCompositionLegend = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 8px;
`

export const TradeCompositionLegendItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const TradeCompositionDot = styled.span<{ $color: string }>`
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: ${({ $color }) => $color};
`

/** 수출 블록과 수입 블록이 어디서 갈리는지 — 라벨만으로는 안 갈렸다 */
export const TradeDirectionHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
  margin-bottom: 4px;
`

export const TradeDirectionTitleGroup = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
`

export const TradeDirectionMeta = styled.div`
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 10px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    font-size: 13px;
    font-weight: 800;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const TradeDirectionName = styled.span<{ $color: string }>`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14.5px;
  font-weight: 800;
  color: ${({ theme }) => theme.colors.text.primary};

  &::before {
    content: '';
    width: 9px;
    height: 9px;
    border-radius: 3px;
    background: ${({ $color }) => $color};
  }
`

/** 막대가 무엇의 비율인지 — 이 문장이 없으면 등록분 비율을 전체 비율로 읽는다 */
export const TradeCoverageNote = styled.span`
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const TradeDirectionBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px 0 12px;

  /* 수출 블록이 어디서 끝나고 수입이 시작하는지 — 굵은 제목 대신 가는 선이 가른다 */
  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  /* 좌우로 서면 가르는 선의 방향도 바뀐다 */
  @container (min-width: 720px) {
    &:first-child:not(:last-child) {
      padding-right: 20px;
    }

    & + & {
      border-top: none;
      border-left: 1px solid ${({ theme }) => theme.colors.border.light};
      padding-left: 20px;
    }
  }
`

export const TradeSourceLine = styled.p`
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/** 섹션 제목 줄 우측 텍스트 링크 (‘전체 보기’) */
export const SectionLink = styled.button`
  margin-left: auto;
  border: none;
  background: transparent;
  padding: 4px 6px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.primary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
  }

  /*
   * 머리에 동작 버튼(수정·등록)과 링크가 함께 있으면 둘 다 margin-left:auto라 남는 폭을
   * 나눠 가져, 버튼이 제목 줄 한가운데 떴다(정체의 '수정'). 버튼 뒤에 오는 링크는 붙인다.
   */
  ${SectionAction} + & {
    margin-left: 0;
  }
`

/** 계보 요약 위 '이전 N개' 줄 — 좌측 정렬(SectionLink의 margin-left:auto 무효화) */
export const LineageMoreRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  > button {
    margin-left: 0;
  }
`

export const LineageFilterGroup = styled.div`
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.045)'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const LineageFilterPill = styled.button<{ $active: boolean }>`
  padding: 3px 9px;
  border: none;
  border-radius: 6px;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary : theme.colors.text.tertiary};
  background: ${({ theme, $active }) =>
    $active ? theme.colors.background.primary : 'transparent'};
  box-shadow: ${({ $active }) =>
    $active ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none'};
  transition:
    color 0.15s ease,
    background 0.15s ease;

  &:hover {
    color: ${({ theme, $active }) =>
      $active ? theme.colors.primary : theme.colors.text.primary};
  }
`

/** 섹션 상단 공통 4칸 헤어라인 요약 스트립 (지표 허브 · 역사 개요 등) */
export const SectionHeadlineStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 960px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

export const SectionHeadlineCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 14px;
  min-width: 0;
  border-right: 1px solid ${({ theme }) => theme.colors.border.light};

  &:first-child {
    padding-left: 2px;
  }

  &:last-child {
    border-right: none;
    padding-right: 2px;
  }

  @media (max-width: 960px) {
    &:nth-child(2n) {
      border-right: none;
    }
    &:nth-child(2n + 1) {
      padding-left: 2px;
    }
    &:nth-child(-n + 2) {
      border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
    }
  }

  @media (max-width: 560px) {
    padding: 9px 2px;
    border-right: none;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

    &:last-child {
      border-bottom: none;
    }
  }
`

export const SectionHeadlineLabel = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SectionHeadlineValue = styled.span<{ $muted?: boolean }>`
  font-size: 15px;
  font-weight: ${({ $muted }) => ($muted ? 600 : 800)};
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $muted }) =>
    $muted ? theme.colors.text.tertiary : theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const SectionHeadlineUnit = styled.span`
  margin-left: 2px;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const SectionHeadlineSub = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

/** 5대 지표(기업·인구 피라미드·지표 추이·국채 금리·교역) 미등록 항목 통합 헤어라인 원장 */
export const IndicatorsLedgerWrap = styled.div`
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const IndicatorsLedgerList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  border-top: 1px solid ${({ theme }) => theme.colors.border.medium};

  @container (min-width: 760px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export const IndicatorsLedgerItem = styled.li`
  min-width: 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @container (min-width: 760px) {
    &:nth-child(odd) {
      border-right: 1px solid ${({ theme }) => theme.colors.border.light};
      padding-right: 16px;
    }
    &:nth-child(even) {
      padding-left: 16px;
    }
    /* 홀수 개일 때 마지막 행은 전체 폭을 쓰게 해 우측 빈칸을 없앤다 */
    &:last-child:nth-child(odd) {
      grid-column: 1 / -1;
      border-right: none;
      padding-right: 0;
    }
  }
`

export const IndicatorsLedgerRow = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 13px 4px;
  box-sizing: border-box;
`

export const IndicatorsLedgerIcon = styled.span<{ $filled?: boolean }>`
  width: 34px;
  height: 34px;
  border-radius: 8px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme, $filled }) =>
    $filled
      ? theme.mode === 'dark'
        ? 'rgba(115, 115, 115, 0.16)'
        : 'rgba(115, 115, 115, 0.08)'
      : theme.mode === 'dark'
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(15, 23, 42, 0.04)'};
  color: ${({ theme, $filled }) =>
    $filled
      ? theme.mode === 'dark'
        ? '#e5e5e5'
        : '#1f1f1f'
      : theme.colors.text.secondary};
  border: 1px solid
    ${({ theme, $filled }) =>
      $filled
        ? theme.mode === 'dark'
          ? 'rgba(115, 115, 115, 0.35)'
          : 'rgba(115, 115, 115, 0.22)'
        : theme.colors.border.light};

  svg {
    width: 15px;
    height: 15px;
  }
`

export const IndicatorsLedgerBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`

export const IndicatorsLedgerTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

export const IndicatorsLedgerTitle = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const IndicatorsLedgerStatus = styled.span<{ $filled?: boolean }>`
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $filled }) =>
    $filled
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : theme.colors.text.tertiary};
  background: ${({ theme, $filled }) =>
    $filled
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.15)'
        : 'rgba(16, 185, 129, 0.09)'
      : theme.mode === 'dark'
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15, 23, 42, 0.045)'};
`

export const IndicatorsLedgerScope = styled.span<{ $filled?: boolean }>`
  font-size: 12px;
  font-weight: ${({ $filled }) => ($filled ? 600 : 500)};
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
  color: ${({ theme, $filled }) =>
    $filled ? theme.colors.text.primary : theme.colors.text.secondary};
  word-break: keep-all;
`

export const IndicatorsLedgerActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

export const IndicatorsLedgerFocusBtn = styled.button<{ $active?: boolean }>`
  appearance: none;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? theme.colors.primary : theme.colors.border.medium};
  background: ${({ theme, $active }) =>
    $active ? theme.colors.activeLight : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary : theme.colors.text.secondary};
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

export const IndicatorsLedgerActionBtn = styled.button<{ $filled?: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme, $filled }) =>
      $filled
        ? ledgerHairlineStrong(theme.mode)
        : ledgerAccentBorder(theme.mode)};
  background: ${({ theme, $filled }) =>
    $filled ? 'transparent' : ledgerAccentSubtle(theme.mode)};
  color: ${({ theme, $filled }) =>
    $filled ? theme.colors.text.secondary : ledgerAccent(theme.mode)};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background ${MOTION.fast} ease,
    border-color ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme, $filled }) =>
      $filled ? theme.colors.text.primary : ledgerAccent(theme.mode)};
    border-color: ${({ theme, $filled }) =>
      $filled
        ? ledgerHairlineHover(theme.mode)
        : ledgerAccent(theme.mode)};
    background: ${({ theme, $filled }) =>
      $filled
        ? ledgerHoverFill(theme.mode)
        : ledgerAccentSubtle(theme.mode)};
  }
`

export const IndicatorsLedgerTabLink = styled.button`
  appearance: none;
  padding: 6px 8px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

export const IndicatorsFilterBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 2px;
`

export const IndicatorsFilterChip = styled.button<{ $active: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? theme.colors.primary : theme.colors.border.light};
  background: ${({ theme, $active }) =>
    $active ? theme.colors.activeLight : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary : theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background 0.12s ease,
    color 0.12s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme, $active }) =>
      $active ? theme.colors.primary : theme.colors.text.primary};
  }
`

