/**
 * 인물 목록 페이지 크롬(검색·툴바·뷰 전환·활성 필터) 스타일.
 *
 * 사건 목록(`pages/events/styles/list-toolbar.styles.ts`)과 **같은 시각 언어**를 쓴다 —
 * 34px 컨트롤 높이 · radius 8 · 차분한 단색 indigo · 불투명 focus 링.
 * widgets 레이어는 pages를 import할 수 없어(FSD) 토큰 값만 동일하게 옮겨 둔다.
 * 사건 쪽 토큰(`BRAND`)을 바꾸면 여기도 함께 바꿀 것.
 */
import styled, { css } from 'styled-components'

export const BRAND = {
  primary: '#171717',
  primaryHover: '#2c2c2c',
  primarySoft: 'rgba(0, 0, 0, 0.04)',
  primarySoftHover: 'rgba(0, 0, 0, 0.07)',
  primaryFill: 'rgba(0, 0, 0, 0.08)',
  primaryBorder: '#d4d4d4',
  primaryBorderHover: '#171717',
  /** 반투명 금지 — 양 테마에서 WCAG 1.4.11(3:1) 통과하는 단색 */
  focusRing: '0 0 0 1px #737373',
  primaryTextOnDark: '#f0f0f0',
  primarySoftDark: 'rgba(255, 255, 255, 0.06)',
  primaryFillDark: 'rgba(255, 255, 255, 0.12)',
} as const

export const MOTION_FAST = '0.14s ease'

/** 행 메타 텍스트 — 순수 중립 모노크롬 */
export const metaText = ({ theme }: { theme: { mode: string } }) =>
  theme.mode === 'dark' ? '#9e9e9e' : '#666666'

/** 목록 표면색 — sticky 헤더 오클루전용(반투명 금지). */
export const surface = ({ theme }: { theme: { mode: string } }) =>
  theme.mode === 'dark' ? '#181818' : '#ffffff'

export const hairline = ({ theme }: { theme: { mode: string } }) =>
  theme.mode === 'dark' ? '#262626' : '#e5e5e5'

/** 시각적으로만 숨김 — 헤딩 탐색·라이브 영역용 */
export const srOnly = css`
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
`

export const VisuallyHiddenTitle = styled.h1`
  ${srOnly}
`

/* ─── 상단 툴바: 검색 · 필터 그룹 · 액션 ─────────────────────────────── */

/* 사건 목록 툴바처럼 아래 구분선 없이 — 선 하나 + 여백 14px가 목록을 70px 아래로 밀었다 */
export const TopBar = styled.div`
  /* 보기 탭 라벨 접힘을 뷰포트가 아니라 툴바 자신의 폭으로 — 사이드바 유무와 무관하게 */
  container: persontoolbar / inline-size;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-height: 42px;
  margin: 0 calc(-1 * var(--person-pane-gutter, clamp(16px, 1.5vw, 28px)));
  padding: 5px var(--person-pane-gutter, clamp(16px, 1.5vw, 28px));
  background: ${surface};
  border-bottom: 1px solid ${hairline};
`

export const Search = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 220px;
  min-width: 180px;
  max-width: 380px;
  height: 32px;
  border-radius: 6px;
  transition: border-color ${MOTION_FAST}, background ${MOTION_FAST};
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: #202020;
          border: 1px solid #2c2c2c;
          &:focus-within {
            background: #181818;
            border-color: #666666;
          }
        `
      : css`
          background: #fafafa;
          border: 1px solid #e0e0e0;
          &:focus-within {
            background: #ffffff;
            border-color: #171717;
          }
        `}

  @media (max-width: 640px) {
    max-width: none;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const SearchIcon = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 0 8px 0 11px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#8c8c8c' : '#737373')};
  flex-shrink: 0;
  pointer-events: none;
`

export const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  padding-right: 10px;
  font-size: 13.5px;
  font-weight: 500;
  letter-spacing: -0.005em;
  color: ${({ theme }) => theme.colors.text.primary};
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-weight: 400;
  }
  &::-webkit-search-cancel-button {
    display: none;
  }
`

export const SearchKbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-right: 8px;
  height: 20px;
  min-width: 20px;
  padding: 1px 6px;
  border-radius: 5px;
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 600;
  pointer-events: none;
  user-select: none;
  flex-shrink: 0;
  transition: opacity ${MOTION_FAST};
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: #262626;
          border: 1px solid #333333;
          color: #a3a3a3;
        `
      : css`
          background: #ffffff;
          border: 1px solid #e0e0e0;
          color: #737373;
        `}
  ${Search}:focus-within & {
    opacity: 0.4;
  }
  @media (max-width: 640px) {
    display: none;
  }
`

export const SearchClear = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-right: 8px;
  border: none;
  border-radius: 50%;
  flex-shrink: 0;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.11)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
`

/** 필터 드롭다운 묶음 — 사건의 [카테고리|대륙|국가|기간] 그룹과 같은 외곽 */
export const FilterGroup = styled.div`
  display: inline-flex;
  align-items: stretch;
  height: 32px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#ffffff')};

  & > * + * {
    border-left: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  }
`

export const Actions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
`

/** 보조 액션 — ghost. 활성(aria-pressed)일 때는 모노크롬 인스펙터 틴트. */
export const GhostBtn = styled.button<{ $hideOnMobile?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
  font-weight: 500;
  letter-spacing: -0.005em;
  cursor: pointer;
  transition: background ${MOTION_FAST}, color ${MOTION_FAST},
    border-color ${MOTION_FAST};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
  }
  &[aria-pressed='true'] {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#3a3a3a' : '#d4d4d4')};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f2f2f2')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }

  ${({ $hideOnMobile }) =>
    $hideOnMobile &&
    css`
      @media (max-width: 640px) {
        display: none;
      }
    `}
`

export const PrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: pointer;
  transition: background ${MOTION_FAST}, border-color ${MOTION_FAST};
  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#dcdcdc' : '#2c2c2c')};
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#dcdcdc' : '#2c2c2c')};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 2px;
  }
`

/* ─── 활성 필터 칩 줄 ─────────────────────────────────────────────────── */

export const ActiveFiltersRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 10px;
`

export const ActiveFilterLabel = styled.span`
  padding: 0 4px 0 2px;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const ActiveFilterChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px 3px 9px;
  border-radius: 5px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#3a3a3a' : '#d4d4d4')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f5f5f5')};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background ${MOTION_FAST}, border-color ${MOTION_FAST};

  & > svg {
    opacity: 0.6;
  }
  &:hover {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#525252' : '#a3a3a3')};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#ebebeb')};
  }
  &:hover > svg {
    opacity: 1;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
`

export const ActiveFilterClear = styled.button`
  padding: 3px 9px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
`

/* ─── 뷰 전환 줄: 세그먼트 · 표시 옵션 · 메타 ─────────────────────────── */

export const ViewRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 10px;

  @media (max-width: 640px) {
    gap: 8px 10px;
  }
`

export const ViewSegmented = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: #202020;
          border: 1px solid #2c2c2c;
        `
      : css`
          background: #f5f5f5;
          border: 1px solid #e5e5e5;
        `}
`

export const ViewSegment = styled.button<{ $active: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  height: 26px;
  padding: 0 10px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? (theme.mode === 'dark' ? '#3a3a3a' : '#dcdcdc') : 'transparent'};
  border-radius: 4px;
  font-family: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 650 : 500)};
  letter-spacing: -0.005em;
  cursor: pointer;
  background: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? '#2c2c2c' : '#ffffff') : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  box-shadow: none;
  transition: background ${MOTION_FAST}, color ${MOTION_FAST}, border-color ${MOTION_FAST};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
  & > svg {
    flex-shrink: 0;
    opacity: ${({ $active }) => ($active ? 1 : 0.72)};
  }

  /* 데스크톱·태블릿에서는 뷰 한글 라벨을 항상 노출해 탐색성을 보장하고,
     매우 좁은 모바일 폭에서만 비활성 탭 라벨을 접는다 */
  @media (max-width: 560px) {
    &[aria-selected='false'] > span.label {
      ${srOnly}
    }
  }
  @media (max-width: 640px) {
    height: 30px;
    padding: 0 9px;
  }
`

export const DisplayOptions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

export const Select = styled.select`
  height: 32px;
  padding: 0 26px 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background-color: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23737373' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 9px center;

  option {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#ffffff')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:hover {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#404040' : '#bdbdbd')};
  }
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#8c8c8c' : '#171717')};
  }
`

export const IconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: color ${MOTION_FAST}, background ${MOTION_FAST}, border-color ${MOTION_FAST};
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#404040' : '#bdbdbd')};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#262626' : '#fafafa'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
  & > svg {
    transition: transform ${MOTION_FAST};
  }
`

/** 우측 끝 결과 요약 — "<strong>123</strong>명 · 평균 수명 61년" */
export const ViewMeta = styled.div`
  margin-left: auto;
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    font-size: 13px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const MetaDot = styled.span<{ $color: string }>`
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 5px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  transform: translateY(-1px);
`
