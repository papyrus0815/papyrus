import { css } from 'styled-components'

/**
 * 국가 대시보드 숫자 — 자릿수는 맞추되(고정폭 숫자) 글꼴은 본문 그대로.
 *
 * 원장 공용 `DIGIT_DISPLAY`는 IBM Plex Mono 같은 코드 글꼴을 쓴다. 대시보드에선 그 규칙이
 * '역대 전체 (1)'·'지리 상세'·'6,794만 명'처럼 한글이 섞인 글자에도 걸려, 한글은 본문 글꼴로
 * 떨어지고 띄어쓰기만 고정폭으로 벌어져 글이 듬성듬성 보였다.
 */
export const DIGIT_DISPLAY = css`
  font-feature-settings: 'tnum' 1;
  font-variant-numeric: tabular-nums;
`
