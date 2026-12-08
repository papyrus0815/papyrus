/**
 * 프로젝트 공용 CSS 믹스인 — Google AI Studio 플랫 솔리드 뉴트럴 서피스 규격
 */
import { css } from 'styled-components'

// ─── 다크 전용 원시 믹스인 ────────────────────────────────────────────────────

/** 다크 모드: 솔리드 뉴트럴 서피스 (구 글래스 호환 심볼) */
export const darkGlassMixin = css`
  background: #1c1c1c;
  border: 1px solid #2a2a2a;
`

/** 다크 모드: 보조 솔리드 뉴트럴 서피스 */
export const darkGlassSoftMixin = css`
  background: #1a1a1a;
  border: 1px solid #262626;
`

/** 다크 모드: 카드 hover 배경 */
export const darkHoverMixin = css`
  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }
`

/** 다크 모드 전용 액센트 활성 상태 (AI Studio 뉴트럴 강조) */
export const darkAccentActiveMixin = css`
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.24);
  color: #f0f0f0;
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
 * 모달/팝오버 컨테이너 — Google AI Studio 솔리드 뉴트럴 서피스 (다크: #1c1c1c, 라이트: #ffffff)
 */
export function glassCardMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #1c1c1c;
      border: 1px solid #2c2c2c;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.default};
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.1);
  `
}

/**
 * 입력 필드 — Google AI Studio 인풋 서피스
 */
export function darkInputMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #181818;
      border: 1px solid #2c2c2c;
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
 * KPI 패널 — 솔리드 뉴트럴 서피스
 */
export function kpiPanelMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #1c1c1c;
      border: 1px solid ${theme.colors.border.default};
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.default};
  `
}

/**
 * 빈 상태 카드 — 솔리드 뉴트럴 서피스
 */
export function emptyCardMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #1a1a1a;
      border: 1px solid ${theme.colors.border.light};
    `
  }
  return css`
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.light};
  `
}

/**
 * 테마 모드에 따라 다크/라이트 솔리드 뉴트럴 서피스 분기
 */
export function glassOrSolidMixin(theme: ThemeBase) {
  if (theme.mode === 'dark') {
    return css`
      background: #1c1c1c;
      border: 1px solid #2a2a2a;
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
