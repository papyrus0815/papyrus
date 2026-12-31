import styled, { css, keyframes } from 'styled-components'

const spin = keyframes`
  to { transform: rotate(360deg); }
`

const DANGER = { dark: '#f28b82', light: '#b3261e' } as const
/** 흰 글자가 또렷이 읽히도록 로고색보다 한 단계 짙다 */
const ENTER = { rest: '#5558e8', hover: '#4649d6' } as const

export const LoginForm = styled.form`
  display: flex;
  flex-direction: column;
`

/** 상자 없이 밑줄 하나 — 쓰는 줄만 진해진다 */
export const Line = styled.div<{ $invalid: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 2px solid ${({ theme }) => theme.colors.border.medium};
  transition: border-color 0.15s ease;

  & + & {
    margin-top: 12px;
  }

  &:focus-within {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#8b8ffb' : ENTER.rest)};
  }

  ${({ $invalid, theme }) =>
    $invalid &&
    css`
      &,
      &:focus-within {
        border-color: ${DANGER[theme.mode === 'dark' ? 'dark' : 'light']};
      }
    `}
`

export const Input = styled.input`
  flex: 1;
  min-width: 0;
  height: 54px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 17px;

  /* 밑줄이 이미 어디를 쓰는지 알려 준다 */
  &&:focus,
  &&:focus-visible {
    outline: none;
    box-shadow: none;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  /* 브라우저가 채워 넣을 때 칠하는 바탕을 지면색으로 덮는다 */
  &:-webkit-autofill {
    -webkit-text-fill-color: ${({ theme }) => theme.colors.text.primary};
    transition: background-color 99999s;
  }
`

export const PasswordToggle = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  margin-right: -10px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

/** 자리를 늘 비워 둬서 안내가 떠도 아래가 밀리지 않는다 */
export const Notice = styled.div`
  display: flex;
  align-items: center;
  min-height: 54px;
  padding: 6px 0;
  font-size: 14px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};

  [role='alert'] {
    color: ${({ theme }) => DANGER[theme.mode === 'dark' ? 'dark' : 'light']};
  }
`

export const SubmitButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  height: 54px;
  border: none;
  border-radius: 16px;
  background: ${ENTER.rest};
  color: #ffffff;
  font-size: 16.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease;

  &:hover {
    background: ${ENTER.hover};
  }

  &:disabled {
    cursor: wait;
    opacity: 0.75;
  }
`

export const Stay = styled.label`
  display: flex;
  align-items: center;
  gap: 9px;
  align-self: flex-start;
  margin-top: 18px;
  font-size: 14.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: ${ENTER.rest};
    cursor: pointer;
  }

  span {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const Spinner = styled.span`
  width: 15px;
  height: 15px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: ${spin} 0.75s linear infinite;
`
