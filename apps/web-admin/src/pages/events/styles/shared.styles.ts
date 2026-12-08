/**
 * Shared mixins
 *
 * 페이지 내에서 *여러 컴포넌트가 재사용*하는 mixin만 노출.
 * 페이지 외부 사용처가 없는 EmptyState/ButtonBase/ModalShell 등 컴포넌트는 dead code로 제거됨
 * (각 사용처가 자체 styled를 가짐 — list.styles의 EmptyCatalogState, modal.styles의 Modal 등).
 */

import { css } from 'styled-components'

import { KEYFRAMES } from './theme'

/** Pulse — opacity 펄스. reduced-motion에서 정지. */
export const pulseAnimation = css`
  animation: pulse 1.5s ease-in-out infinite;
  ${KEYFRAMES.pulse}

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

/** 스크롤바 mixin — overflow 컨테이너에 attach. */
export const customScrollbar = css`
  &::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
    border-radius: 3px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(128, 128, 128, 0.24);
    border-radius: 3px;
  }
  &::-webkit-scrollbar-thumb:hover {
    background: rgba(128, 128, 128, 0.38);
  }
`

