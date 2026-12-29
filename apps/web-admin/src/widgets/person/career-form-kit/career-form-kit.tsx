/**
 * 학력·경력·수상 등록 창 공용 부품 — 사건 등록 페이지와 같은 결.
 * 칸은 테 없는 옅은 면, 단추는 알약, 분야는 파스텔 원 아이콘을 단 알약.
 */
import type { ReactNode } from 'react'

import styled, { css } from 'styled-components'

import { softFieldFill, softFieldHoverFill } from '@/shared/styles/soft-field'

export const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
`

export const TwoCol = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 12px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const Label = styled.label`
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const Required = styled.span`
  color: ${({ theme }) => theme.colors.alert.danger.fg};
`

export const DateHint = styled.p`
  margin: -6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
  word-break: keep-all;
`

export const FieldErrorText = styled.div`
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.alert.danger.fg};
  word-break: keep-all;
`

/** 입력 칸 — 평소엔 옅은 면, 쓰는 칸만 바탕색 + 테 */
export const softInputCss = css`
  width: 100%;
  box-sizing: border-box;
  border-radius: 12px;
  border: 1px solid transparent;
  background: ${({ theme }) => softFieldFill(theme)};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  outline: none;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover:not(:focus) {
    background: ${({ theme }) => softFieldHoverFill(theme)};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) => theme.colors.background.primary};
  }
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const TextInput = styled.input`
  ${softInputCss}
  height: 38px;
  padding: 0 14px;
`

export const TextArea = styled.textarea`
  ${softInputCss}
  padding: 11px 14px;
  resize: vertical;
  line-height: 1.6;
`

export const Spacer = styled.div`
  flex: 1;
`

const pillButtonCss = css`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 18px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

export const SaveBtn = styled.button`
  ${pillButtonCss}
  min-width: 84px;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }
`

export const ContinueBtn = styled.button`
  ${pillButtonCss}
  background: ${({ theme }) => softFieldFill(theme)};
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover:not(:disabled) {
    background: ${({ theme }) => softFieldHoverFill(theme)};
  }
`

export const CancelBtn = styled.button`
  ${pillButtonCss}
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};

  &:hover:not(:disabled) {
    background: ${({ theme }) => softFieldFill(theme)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

// ─── 파스텔 원 아이콘 ─────────────────────────────────────────────────────────

/** 옅은 색 원 안의 아이콘 — 사건 등록의 분야 카드·인물 등록 단계 목록과 같은 모양 */
export const ToneIcon = styled.span<{ $tone: string; $size?: number }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: ${({ $size = 32 }) => $size}px;
  height: ${({ $size = 32 }) => $size}px;
  border-radius: 50%;
  color: ${({ $tone, theme }) =>
    theme.mode === 'dark' ? `color-mix(in srgb, ${$tone} 65%, #ffffff)` : $tone};
  background: ${({ $tone, theme }) =>
    `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 24 : 13}%, transparent)`};
`

const TitleRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
`

/** 창 제목 — 앞에 단계 목록과 같은 색 원 아이콘 */
export function ToneTitle({
  tone,
  icon,
  children,
}: {
  tone: string
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <TitleRow>
      <ToneIcon $tone={tone} $size={28} aria-hidden="true">
        {icon}
      </ToneIcon>
      {children}
    </TitleRow>
  )
}

/** 분야 알약 — 고르면 그 색이 조금 짙어지고 옅은 테가 선다 */
export const ToneChip = styled.button<{ $active: boolean; $tone: string }>`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 14px 0 6px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, $tone }) =>
      $active ? `color-mix(in srgb, ${$tone} 55%, transparent)` : 'transparent'};
  background: ${({ $active, $tone, theme }) => {
    const strength = theme.mode === 'dark' ? ($active ? 24 : 10) : $active ? 14 : 6
    return `color-mix(in srgb, ${$tone} ${strength}%, transparent)`
  }};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? 750 : 600)};
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;

  &:hover:not(:disabled) {
    background: ${({ $tone, theme }) =>
      `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 24 : 14}%, transparent)`};
  }
  &:focus-visible {
    outline: 2px solid ${({ $tone }) => $tone};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`
