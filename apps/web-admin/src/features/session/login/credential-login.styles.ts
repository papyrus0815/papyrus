import styled, { css, keyframes } from 'styled-components'

const shake = keyframes`
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-4px); }
  40% { transform: translateX(4px); }
  60% { transform: translateX(-2px); }
  80% { transform: translateX(2px); }
`

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`

const slideIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

export const LoginFormWrapper = styled.div`
  width: 100%;
`

export const LoginForm = styled.form<{
  $hasError: boolean
  $isLoading: boolean
}>`
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 18px;

  ${({ $hasError }) =>
    $hasError &&
    css`
      @media (prefers-reduced-motion: no-preference) {
        animation: ${shake} 0.32s ease-in-out;
      }
    `}
`

export const ErrorAlert = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 12px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(242, 139, 130, 0.08)'
      : 'rgba(179, 38, 30, 0.05)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(242, 139, 130, 0.34)'
        : 'rgba(179, 38, 30, 0.28)'};
  border-radius: 7px;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${slideIn} 0.16s ease-out;
  }
`

export const ErrorIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 2px;
  flex-shrink: 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f28b82' : '#b3261e')};
`

export const ErrorMessage = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f6c7c3' : '#9c1f18')};
  font-weight: 500;
  line-height: 1.5;
  flex: 1;
  min-width: 0;
  word-break: keep-all;
`

export const ErrorDismissButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  margin: -2px -2px 0 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f28b82' : '#b3261e')};
  opacity: 0.72;
  cursor: pointer;
  flex-shrink: 0;
  transition: opacity 0.14s ease, background-color 0.14s ease;

  &:hover {
    opacity: 1;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(242, 139, 130, 0.14)'
        : 'rgba(179, 38, 30, 0.08)'};
  }
`

export const InputGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 15px;
`

export const InputField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

export const LabelRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 20px;
`

export const InputLabel = styled.label`
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  transition: color 0.15s ease;
`

export const CapsLockBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#9a5b00')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(252, 211, 77, 0.1)'
      : 'rgba(176, 96, 0, 0.08)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(252, 211, 77, 0.28)'
        : 'rgba(176, 96, 0, 0.24)'};
`

export const InputWrapper = styled.div<{
  $hasValue: boolean
  $invalid?: boolean
}>`
  position: relative;
  display: flex;
  align-items: center;
  height: 42px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#161616' : '#ffffff'};
  border: 1px solid
    ${({ theme, $invalid }) =>
      $invalid
        ? theme.mode === 'dark'
          ? 'rgba(242, 139, 130, 0.55)'
          : '#c53030'
        : theme.colors.border.default};
  border-radius: 7px;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    box-shadow 0.15s ease;

  &:hover:not(:focus-within) {
    border-color: ${({ theme, $invalid }) =>
      $invalid
        ? theme.mode === 'dark'
          ? 'rgba(242, 139, 130, 0.7)'
          : '#b3261e'
        : theme.colors.border.medium};
  }

  &:focus-within {
    border-color: ${({ theme, $invalid }) =>
      $invalid
        ? theme.mode === 'dark'
          ? '#f28b82'
          : '#b3261e'
        : theme.mode === 'dark'
          ? '#e5e5e5'
          : '#171717'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1b1b1b' : '#ffffff'};
    box-shadow: ${({ theme, $invalid }) =>
      $invalid
        ? theme.mode === 'dark'
          ? '0 0 0 3px rgba(242, 139, 130, 0.14)'
          : '0 0 0 3px rgba(179, 38, 30, 0.1)'
        : theme.mode === 'dark'
          ? '0 0 0 3px rgba(255, 255, 255, 0.06)'
          : '0 0 0 3px rgba(23, 23, 23, 0.06)'};
  }
`

export const InputIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 100%;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
  transition: color 0.15s ease;

  ${InputWrapper}:focus-within & {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const Input = styled.input`
  flex: 1;
  height: 100%;
  padding: 0 12px 0 0;
  border: none;
  outline: none;
  font-size: 14px;
  font-weight: 450;
  color: ${({ theme }) => theme.colors.text.primary};
  background: transparent;
  min-width: 0;

  @media (max-width: 480px) {
    font-size: 16px;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-weight: 400;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`

export const PasswordToggle = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-right: 4px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const FieldErrorText = styled.span`
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f28b82' : '#b3261e')};
`

export const FormOptions = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 2px;
`

export const CheckboxLabel = styled.label`
  display: inline-flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
  user-select: none;
`

export const HiddenCheckbox = styled.input`
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
`

export const CustomCheckboxBox = styled.span<{ $checked: boolean }>`
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid
    ${({ theme, $checked }) =>
      $checked
        ? theme.mode === 'dark'
          ? '#f0f0f0'
          : '#171717'
        : theme.colors.border.medium};
  background: ${({ theme, $checked }) =>
    $checked
      ? theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'
      : 'transparent'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    box-shadow 0.14s ease;

  ${HiddenCheckbox}:focus-visible + & {
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`

export const CheckboxTextGroup = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

export const CheckboxTitle = styled.span`
  font-size: 13px;
  font-weight: 550;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const CheckboxHint = styled.span`
  font-size: 11.5px;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SubmitButton = styled.button<{
  $isReady: boolean
  $isLoading: boolean
}>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 42px;
  padding: 0 18px;
  margin-top: 4px;
  border-radius: 7px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: ${({ $isLoading }) => ($isLoading ? 'wait' : 'pointer')};
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease,
    opacity 0.15s ease;

  ${({ $isReady, $isLoading, theme }) => {
    if ($isLoading) {
      return css`
        background: ${theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5'};
        color: ${theme.colors.text.secondary};
        border: 1px solid ${theme.colors.border.default};
      `
    }
    if ($isReady) {
      return css`
        background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
        border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};

        &:hover {
          background: ${theme.mode === 'dark' ? '#ffffff' : '#2b2b2b'};
          border-color: ${theme.mode === 'dark' ? '#ffffff' : '#2b2b2b'};
        }
      `
    }
    return css`
      background: ${theme.mode === 'dark' ? '#242424' : '#f2f2f2'};
      color: ${theme.colors.text.secondary};
      border: 1px solid ${theme.colors.border.default};

      &:hover {
        background: ${theme.mode === 'dark' ? '#2b2b2b' : '#eaeaea'};
        color: ${theme.colors.text.primary};
      }
    `
  }}

  svg {
    transition: transform 0.15s ease;
  }

  &:hover:not(:disabled) svg {
    transform: translateX(2px);
  }
`

export const ButtonContent = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
`

export const LoadingSpinner = styled.span`
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: ${spin} 0.75s linear infinite;
`
