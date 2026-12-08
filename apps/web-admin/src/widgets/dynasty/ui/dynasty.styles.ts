/**
 * 가문 페이지 공통 styled components — 라이트/다크 테마 토큰 사용.
 * 클린·모던 톤: 단일 primary 액센트, 산세리프 통일, 넉넉한 여백.
 */
import styled, { css } from 'styled-components'

const isDark = (mode: 'light' | 'dark') => mode === 'dark'

/** primary 액센트의 옅은 글로우 (포커스/hover 등) — 모노크롬 중립 톤 */
const primaryGlow = (mode: 'light' | 'dark') =>
  isDark(mode) ? 'rgba(255, 255, 255, 0.08)' : 'rgba(23, 23, 23, 0.06)'

/** 라이트/다크 모드용 옅은 모노크롬 선택 배경 */
const primarySoft = (mode: 'light' | 'dark') =>
  isDark(mode) ? 'rgba(255, 255, 255, 0.07)' : 'rgba(23, 23, 23, 0.05)'

export { primaryGlow, primarySoft }

/* ─── Layout shell ──────────────────────────────────────────────────────── */

export const SectionRoot = styled.div`
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.background.primary};
  min-height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
`

/** 스티키 워크스페이스 상단 바 + 컨트롤 바 — AI Studio 플랫 규격 */
export const StickyHeader = styled.div<{ $compact?: boolean }>`
  position: sticky;
  top: 0;
  z-index: 10;
  background: ${({ theme }) => theme.colors.background.primary};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const StickyHeaderInner = styled.div<{ $compact?: boolean }>`
  display: flex;
  flex-direction: column;
`

export const HeaderTopRow = styled.div`
  min-height: 42px;
  padding: 6px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
`

export const TitleCluster = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

export const PageTitle = styled.h2`
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.01em;
  line-height: 1.2;
`

/** KPI 인라인 — 페이지 헤더에 칩처럼 들어감 */
export const KpiInlineGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding-left: 12px;
  border-left: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 640px) {
    padding-left: 0;
    border-left: none;
    gap: 10px;
  }
`

export const KpiInlineItem = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`

export const KpiInlineLabel = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-weight: 500;
`

export const KpiInlineValue = styled.strong`
  color: ${({ theme }) => theme.colors.text.primary};
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`

/** 스크롤되는 본문 컨테이너 — 외곽 패딩 제거(플랫 워크스페이스) */
export const ScrollBody = styled.div`
  width: 100%;
  padding: 0 0 64px;
`

/* ─── Buttons ───────────────────────────────────────────────────────────── */

export const SecondaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 11px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`

export const PrimarySolidButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (isDark(theme.mode) ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (isDark(theme.mode) ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (isDark(theme.mode) ? '#141414' : '#ffffff')};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
  transition: opacity 0.15s ease;

  &:hover:not(:disabled) {
    opacity: 0.9;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }
`

export const DangerButton = styled.button`
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (isDark(theme.mode) ? '#4a1d1d' : '#fecaca')};
  background: ${({ theme }) =>
    isDark(theme.mode) ? 'rgba(255,69,58,0.12)' : '#fef2f2'};
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.error};
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      isDark(theme.mode) ? 'rgba(255,69,58,0.2)' : '#fee2e2'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.error};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`

/* ─── Form (모달 본문에 들어가는 필드 그룹) ─────────────────────────────── */

export const FormGroupHeader = styled.h3`
  margin: 24px 0 4px;
  padding-top: 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.tertiary};

  &:first-of-type {
    margin-top: 0;
    padding-top: 0;
  }
`

export const FormRow = styled.div`
  display: grid;
  grid-template-columns: 200px 1fr;
  gap: 24px;
  align-items: start;
  padding: 18px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  &:last-child {
    border-bottom: none;
  }

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
    gap: 8px;
    padding: 14px 0;
  }
`

export const FormLabel = styled.label`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  padding-top: 10px;

  @media (max-width: 720px) {
    padding-top: 0;
  }
`

export const RequiredMark = styled.span`
  color: ${({ theme }) => theme.colors.error};
  margin-left: 4px;
`

export const TextInput = styled.input`
  width: 100%;
  max-width: 440px;
  padding: 8px 11px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font-size: 13.5px;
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

export const TextArea = styled.textarea`
  width: 100%;
  max-width: 440px;
  padding: 8px 11px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  resize: vertical;
  min-height: 80px;
  outline: none;
  font-family: inherit;
  transition: border-color 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

export const DateInput = styled.input<{ $filled: boolean }>`
  padding: 8px 11px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font-size: 13px;
  color: ${({ $filled, theme }) =>
    $filled ? theme.colors.text.primary : theme.colors.text.tertiary};
  background: ${({ theme }) => theme.colors.background.primary};
  cursor: pointer;
  min-width: 140px;
  font-family: inherit;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

export const FieldHelpText = styled.p`
  margin: 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FormError = styled.div`
  margin-bottom: 16px;
  padding: 10px 14px;
  background: ${({ theme }) =>
    isDark(theme.mode) ? 'rgba(255,69,58,0.12)' : '#fee2e2'};
  border: 1px solid
    ${({ theme }) => (isDark(theme.mode) ? '#4a1d1d' : '#fecaca')};
  border-radius: 6px;
  color: ${({ theme }) => theme.colors.error};
  font-size: 13px;
  font-weight: 500;
`

export const ImagePreviewBox = styled.div<{ $contain?: boolean }>`
  margin-top: 4px;
  border-radius: 6px;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};

  ${({ $contain }) =>
    $contain
      ? css`
          width: 120px;
          height: 120px;
          display: flex;
          align-items: center;
          justify-content: center;
        `
      : css`
          width: 100%;
          max-width: 280px;
          aspect-ratio: 16 / 10;
        `}

  img {
    width: 100%;
    height: 100%;
    object-fit: ${({ $contain }) => ($contain ? 'contain' : 'cover')};
    ${({ $contain }) =>
      $contain &&
      css`
        max-width: 100%;
        max-height: 100%;
      `}
  }
`

/* ─── Controls bar (search + sort) ─────────────────────────────────────── */

export const ControlsBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 16px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (isDark(theme.mode) ? '#1a1a1a' : '#fcfcfc')};
`

export const SearchWrap = styled.div`
  position: relative;
  flex: 1;
  min-width: 200px;
  max-width: 380px;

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
  padding: 0 28px 0 32px;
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
  /* 네이티브 검색 input 의 X 버튼 숨기기 — 우리가 직접 그림 */
  &::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }
`

export const SearchClearBtn = styled.button`
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 1px;
  }
`

/** "전체 / 진행 중 / 종료" 같은 세그먼트 토글 그룹 */
export const SegmentedGroup = styled.div`
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.primary};
`

export const SegmentedBtn = styled.button<{ $active: boolean }>`
  padding: 3px 10px;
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
  font-variant-numeric: tabular-nums;

  &:hover:not([aria-pressed='true']) {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: -2px;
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
    `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='${encodeURIComponent(
      isDark(theme.mode) ? '#a3a3a3' : '#666666',
    )}' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M6 9l6 6 6-6'/></svg>")`};
  background-repeat: no-repeat;
  background-position: right 8px center;

  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

export const ResultMeta = styled.div`
  margin-left: auto;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

/* ─── Row list ─────────────────────────────────────────────────────────── */

export const RowList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
`

/** 시대 정렬일 때 행 사이에 들어가는 century 라벨 (1500년대 등) */
export const EraGroupMarker = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 6px 16px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) => (isDark(theme.mode) ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
`

export const EraGroupCount = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-weight: 500;
  font-size: 10.5px;
`

/** 정렬 방향 (오름/내림) 토글 버튼 — SortSelect 옆 */
export const SortDirToggle = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

export const StatusPanel = styled.div`
  margin: 16px;
  padding: 48px 24px;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 13.5px;
  background: ${({ theme }) => theme.colors.background.secondary};
  border-radius: 6px;
  border: 1px dashed ${({ theme }) => theme.colors.border.medium};
`
