import React from 'react'
import styled from 'styled-components'

const StyledButton = styled.button`
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  border: 1px solid transparent;
  height: 36px;
  padding: 0 16px;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  transition:
    background-color 0.15s ease,
    opacity 0.15s ease;
  box-shadow: none;
  position: relative;
  overflow: hidden;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }

  &:disabled {
    background: ${({ theme }) => theme.colors.button.disabled};
    cursor: not-allowed;
    opacity: 0.45;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode
  label?: string
  variant?: string
}

export default function Button({
  children,
  label,
  variant,
  ...props
}: ButtonProps) {
  return <StyledButton {...props}>{children || label}</StyledButton>
}
