import { motion } from 'framer-motion'
import styled, { css, keyframes } from 'styled-components'

const shake = keyframes`
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-6px); }
  40% { transform: translateX(6px); }
  60% { transform: translateX(-3px); }
  80% { transform: translateX(3px); }
`

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`

const slideUp = keyframes`
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

export const FullScreenLoadingOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(20, 20, 20, 0.72)'
      : 'rgba(247, 247, 247, 0.72)'};
  backdrop-filter: blur(8px);
  gap: 1.25rem;
`

export const BigLoadingSpinner = styled.div`
  width: 42px;
  height: 42px;
  border: 3px solid ${({ theme }) => theme.colors.border.default};
  border-top-color: ${({ theme }) => theme.colors.active};
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`

export const LoadingText = styled.p`
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 0.95rem;
  font-weight: 500;
`

export const LoginFormWrapper = styled.div`
  width: 100%;
  pointer-events: auto !important;

  * {
    pointer-events: auto !important;
  }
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
      animation: ${shake} 0.4s ease-in-out;
    `}

  ${({ $isLoading }) =>
    $isLoading &&
    css`
      opacity: 0.82;
    `}
`

export const InputGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

export const InputField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 7px;

  &:focus-within label {
    color: ${({ theme }) => theme.colors.active};
  }
`

export const InputLabel = styled.label<{ $isFocused: boolean }>`
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ $isFocused, theme }) =>
    $isFocused ? theme.colors.active : theme.colors.text.secondary};
  transition: color 0.15s ease;
  display: flex;
  align-items: center;
  gap: 6px;
`

export const InputWrapper = styled.div<{
  $hasValue: boolean
}>`
  position: relative;
  display: flex;
  align-items: center;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242424' : '#f7f7f7'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 10px;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    box-shadow 0.15s ease;
  overflow: hidden;
  pointer-events: auto !important;

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.border.strong};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#282828' : '#ffffff'};
    box-shadow: 0 0 0 2px
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.1)'
          : 'rgba(0, 0, 0, 0.07)'};
  }

  &:hover:not(:focus-within) {
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

export const InputIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 46px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 17px;
  transition: color 0.15s ease;

  ${InputWrapper}:focus-within & {
    color: ${({ theme }) => theme.colors.active};
  }
`

export const Input = styled.input`
  flex: 1;
  padding: 13px 14px 13px 0;
  border: none;
  outline: none;
  font-size: 14.5px;
  font-weight: 450;
  color: ${({ theme }) => theme.colors.text.primary};
  background: transparent;
  min-width: 0;
  pointer-events: auto !important;
  user-select: text !important;
  -webkit-user-select: text !important;

  @media (max-width: 480px) {
    font-size: 16px;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-weight: 400;
  }
`

export const PasswordToggle = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
  border-radius: 999px;
  margin-right: 4px;
  flex-shrink: 0;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }

  svg {
    font-size: 17px;
  }
`

export const FormOptions = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
`

export const CheckboxWrapper = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 8px;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
  }
`

export const Checkbox = styled.input`
  width: 16px;
  height: 16px;
  accent-color: ${({ theme }) => theme.colors.primary};
  cursor: pointer;
  border-radius: 4px;
`

export const CheckboxLabel = styled.label`
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  user-select: none;
`

export const ForgotLink = styled.a`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.active};
  text-decoration: none;
  font-weight: 500;

  &:hover {
    text-decoration: underline;
  }
`

export const ErrorAlert = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 14px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(242, 139, 130, 0.12)'
      : 'rgba(179, 38, 30, 0.08)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(242, 139, 130, 0.35)'
        : 'rgba(179, 38, 30, 0.25)'};
  border-radius: 12px;
  animation: ${slideUp} 0.2s ease;
  word-wrap: break-word;
  overflow-wrap: break-word;
`

export const ErrorIcon = styled.span`
  font-size: 15px;
  flex-shrink: 0;
  margin-top: 1px;
`

export const ErrorMessage = styled.span`
  font-size: 13px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#f2b8b5' : '#b3261e'};
  font-weight: 500;
  line-height: 1.45;
  flex: 1;
  min-width: 0;
  word-break: keep-all;
`

export const SubmitButton = styled(motion.button)<{
  $isValid: boolean
  $isLoading: boolean
}>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 44px;
  padding: 0 24px;
  margin-top: 4px;
  border: none;
  border-radius: 999px;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: ${({ $isValid, $isLoading }) =>
    $isValid && !$isLoading ? 'pointer' : 'not-allowed'};
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    opacity 0.15s ease;

  ${({ $isValid, $isLoading, theme }) => {
    if ($isValid && !$isLoading) {
      return css`
        background: ${theme.colors.button.primary};
        color: ${theme.colors.button.text};

        &:hover {
          background: ${theme.colors.button.hover};
        }
      `
    }
    return css`
      background: ${theme.mode === 'dark' ? '#2a2a2a' : '#e8e8e8'};
      color: ${theme.colors.text.tertiary};
    `
  }}
`

export const ButtonContent = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
`

export const ButtonIcon = styled.span`
  font-size: 16px;
  display: flex;
  align-items: center;
`

export const LoadingSpinner = styled.div`
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top: 2px solid #ffffff;
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`

export const CardFooter = styled.div`
  padding: 16px 0 0;
  text-align: center;
`

export const FooterText = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const SignupLink = styled.a`
  color: ${({ theme }) => theme.colors.active};
  text-decoration: none;
  font-weight: 600;

  &:hover {
    text-decoration: underline;
  }
`
