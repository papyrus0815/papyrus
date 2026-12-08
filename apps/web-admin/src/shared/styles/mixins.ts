/**
 * 프로젝트 공용 CSS 믹스인
 * - 다크/라이트 테마 조건부 스타일을 간결하게 작성하기 위한 헬퍼
 */
import { css } from 'styled-components'

// ─── 다크 전용 원시 믹스인 ────────────────────────────────────────────────────

/** 다크 모드: 리퀴드 글래스 효과 (blur + 반투명 배경/보더) */
export const darkGlassMixin = css`
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
`

/** 다크 모드: 약한 글래스 (blur 8px) */
export const darkGlassSoftMixin = css`
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
`

/** 다크 모드: 카드 hover 배경 */
export const darkHoverMixin = css`
  &:hover {
    background: rgba(255, 255, 255, 0.06);
  }
`

/** 다크 모드 전용 액센트 활성 상태 (Google AI Studio Blue 반투명) */
export const darkAccentActiveMixin = css`
  background: rgba(168, 199, 250, 0.16);
  border: 1px solid rgba(168, 199, 250, 0.38);
  color: #a8c7fa;
`

// ─── 테마 분기 함수 믹스인 ────────────────────────────────────────────────────

type ThemeBase = {
  mode?: string
  colors: {
    background: { primary: string; secondary: string; tertiary: string }
    border: { default: string; light: string }
    shadow: { sm: string; md: string; lg: string }
    text: { primary: string; secondary: string }
  }
}

/**
 * 모달/카드 컨테이너 — Google AI Studio 솔리드 M3 서피스 (다크: #202124, 라이트: #ffffff)
 */
export function glassCardMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #202124;
      border: 1px solid #333537;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.48);
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.default};
    box-shadow: 0 12px 36px rgba(15, 23, 42, 0.12);
  `
}

/**
 * 입력 필드 — Google AI Studio 인풋 서피스
 */
export function darkInputMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #242628;
      border: 1px solid #333537;
      color: ${theme.colors.text.primary};
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.default};
    color: ${theme.colors.text.primary};
  `
}

/**
 * KPI 패널 — 다크: 글래스, 라이트: 솔리드
 */
export function kpiPanelMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid ${theme.colors.border.default};
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.default};
  `
}

/**
 * 빈 상태 카드 — 다크: 글래스, 라이트: 솔리드
 */
export function emptyCardMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: rgba(255, 255, 255, 0.05);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid ${theme.colors.border.light};
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.light};
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  `
}

/**
 * 테마 모드에 따라 darkGlass / lightSolid 분기 (단순 배경+보더)
 * @example
 *   const Card = styled.div`${({ theme }) => glassOrSolidMixin(theme)}`
 */
export function glassOrSolidMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.default};
  `
}

// ─── 공용 스크롤바 ─────────────────────────────────────────────────────────────

/** 웹킷 커스텀 스크롤바 (6px, 테마 연동) */
export const scrollbarMixin = css`
  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.border.default};
    border-radius: 3px;
  }
  &::-webkit-scrollbar-thumb:hover {
    background: ${({ theme }) => theme.colors.border.medium};
  }
`

/** 얇은 스크롤바 (4px) */
export const scrollbarThinMixin = css`
  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.border.default};
    border-radius: 2px;
  }
`
