/**
 * '부드러운 칸' — 1px 테 대신 옅은 면으로 서는 입력 칸.
 *
 * 등록 폼 한 화면에 테 두른 칸·단추가 스무 개 넘게 늘어서 어수선했다(인물 등록 모달 실측 30여 개).
 * 칸은 옅은 면(라이트 slate 4.5% · 다크 흰 6%)으로만 서고, 마우스를 올리면 면이 조금 짙어지며,
 * 포커스되면 바탕색 + 옅은 테로 '지금 쓰는 칸'을 알린다. 오류 칸은 붉은 테를 그대로 둔다.
 *
 * **범위 opt-in**: `[data-soft-fields]` 조상 안에서만 켜진다 — FormInput·Textarea·등록 키트는 앱 전체가
 * 쓰므로 기본 모양은 그대로 두고, 이 결을 고른 폼(인물 등록 모달 본문)만 감싼다.
 * 선택자에 조상 속성 하나가 더 붙어 컴포넌트 자체 규칙(:hover:not(:disabled):not(:focus) 등)보다 늘 이긴다.
 */
import { css } from 'styled-components'

import type { DefaultTheme, ExecutionContext } from 'styled-components'

/** 범위 속성 — 감싸는 요소에 `data-soft-fields=""` */
export const SOFT_FIELDS_ATTR = 'data-soft-fields'

/** 면 색은 `--soft-field-fill`·`--soft-field-hover`로 바꿀 수 있다(인물 등록 페이지가 단계 색을 옅게 입힌다) */
export const softFieldFill = (theme: DefaultTheme) =>
  `var(--soft-field-fill, ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'})`

export const softFieldHoverFill = (theme: DefaultTheme) =>
  `var(--soft-field-hover, ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.075)'})`

/** 섞이는 컴포넌트마다 props가 달라(오류·열림이 없는 칸도 있다) 실행 문맥에서 선택적으로 읽는다 */
type SoftFieldContext = ExecutionContext & { $error?: boolean; $open?: boolean }
const read = (props: ExecutionContext) => props as SoftFieldContext

const errorOr = (props: ExecutionContext, fallback: string) =>
  read(props).$error ? props.theme.colors.alert.danger.fg : fallback

/**
 * 입력 칸(또는 안에 맨 입력을 품은 칸 상자)에 섞는다.
 * `composite`: 안쪽 입력이 포커스를 받는 상자(날짜·장소·검색 칸) — :focus-within·$open으로 포커스 표시.
 */
export function softFieldCss(options: { composite?: boolean } = {}) {
  const focusSelectors = options.composite
    ? '[data-soft-fields] &:focus-within, [data-soft-fields] &[data-open]'
    : '[data-soft-fields] &:focus'
  return css`
    [data-soft-fields] & {
      border-color: ${(props: ExecutionContext) => errorOr(props, 'transparent')};
      background: ${({ theme }: ExecutionContext) => softFieldFill(theme)};
      border-radius: 12px;
      box-shadow: none;
    }
    [data-soft-fields] &:hover:not(:disabled):not(:focus):not(:focus-within) {
      border-color: ${(props: ExecutionContext) => errorOr(props, 'transparent')};
      background: ${({ theme }: ExecutionContext) => softFieldHoverFill(theme)};
    }
    ${focusSelectors} {
      border-color: ${(props: ExecutionContext) => errorOr(props, props.theme.colors.border.medium)};
      background: ${({ theme }: ExecutionContext) => theme.colors.background.primary};
      box-shadow: none;
    }
    ${options.composite
      ? css`
          [data-soft-fields] & {
            ${(props: ExecutionContext) =>
              read(props).$open
                ? `border-color: ${errorOr(props, props.theme.colors.border.medium)}; background: ${props.theme.colors.background.primary};`
                : ''}
          }
        `
      : ''}
  `
}

/**
 * 테 두른 보조 단추(지도 핀·'+ 추가'·서기 스위치 등) — 테를 걷고 옅은 면만.
 * `bare`: 이미 옅은 면 칸 **안**에 놓인 단추 — 면도 걷어 글자·아이콘만(면 위 면 겹침 방지).
 */
export function softButtonCss(options: { bare?: boolean } = {}) {
  return css`
    [data-soft-fields] & {
      border-color: transparent;
      background: ${({ theme }: ExecutionContext) =>
        options.bare ? 'transparent' : softFieldFill(theme)};
      ${options.bare ? '' : 'border-radius: 12px;'}
      box-shadow: none;
    }
    [data-soft-fields] &:hover:not(:disabled) {
      border-color: transparent;
      background: ${({ theme }: ExecutionContext) => softFieldHoverFill(theme)};
    }
  `
}
