import React from 'react'

import { softFieldCss } from '@/shared/styles/soft-field'
import styled from 'styled-components'

// ─── Styled primitives ────────────────────────────────────────────────────────

const StyledInput = styled.input<{ $error?: boolean }>`
  width: 100%;
  height: 36px;
  padding: 0 11px;
  font-size: 13.5px;
  line-height: 1.5;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#181818' : '#ffffff'};
  border: 1px solid
    ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.border.default};
  border-radius: 6px;
  box-shadow: none;
  outline: none;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
  box-sizing: border-box;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:hover:not(:disabled):not(:focus) {
    border-color: ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.border.medium};
  }

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
    border-color: ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &::-webkit-autofill {
    -webkit-box-shadow: 0 0 0 1000px
      ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fafafa')} inset;
    -webkit-text-fill-color: ${({ theme }) => theme.colors.text.primary};
    caret-color: ${({ theme }) => theme.colors.text.primary};
  }

  &[type='number'] {
    -moz-appearance: textfield;
    &::-webkit-outer-spin-button,
    &::-webkit-inner-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
  }

  /* iOS는 16px 미만 입력 포커스 시 화면을 자동 확대 — 모바일에서 16px로 막음 */
  @media (max-width: 768px) {
    font-size: 16px;
  }
  ${softFieldCss()}
`

const StyledTextarea = styled.textarea<{
  $error?: boolean
  $resize?: 'none' | 'vertical' | 'both'
}>`
  width: 100%;
  padding: 8px 11px;
  font-size: 13.5px;
  line-height: 1.55;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#181818' : '#ffffff'};
  border: 1px solid
    ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.border.default};
  border-radius: 6px;
  box-shadow: none;
  outline: none;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
  box-sizing: border-box;
  resize: ${({ $resize = 'vertical' }) => $resize};
  font-family: inherit;

  /* iOS 포커스 자동 확대 방지 (16px 미만 줌) */
  @media (max-width: 768px) {
    font-size: 16px;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:hover:not(:disabled):not(:focus) {
    border-color: ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.border.medium};
  }

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
    border-color: ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  ${softFieldCss()}
`

// ─── Public components ────────────────────────────────────────────────────────

export type FormInputProps = React.ComponentPropsWithRef<'input'> & {
  $error?: boolean
}

export const FormInput = React.forwardRef<HTMLInputElement, FormInputProps>(
  ({ $error, ...props }, ref) => (
    <StyledInput ref={ref} $error={$error} {...props} />
  ),
)
FormInput.displayName = 'FormInput'

export type FormTextareaProps = React.ComponentPropsWithRef<'textarea'> & {
  $error?: boolean
  $resize?: 'none' | 'vertical' | 'both'
}

export const FormTextarea = React.forwardRef<
  HTMLTextAreaElement,
  FormTextareaProps
>(({ $error, $resize, ...props }, ref) => (
  <StyledTextarea ref={ref} $error={$error} $resize={$resize} {...props} />
))
FormTextarea.displayName = 'FormTextarea'
