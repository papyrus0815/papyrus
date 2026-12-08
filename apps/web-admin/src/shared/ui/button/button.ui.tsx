import React from 'react'
import styled from 'styled-components'

const StyledButton = styled.button`
  background: ${({ theme }) => theme.colors.button?.primary || '#0b57d0'};
  color: ${({ theme }) => theme.colors.button?.text || '#ffffff'};
  border: none;
  padding: 10px 20px;
  border-radius: 999px;
  cursor: pointer;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  transition:
    background-color 0.15s ease,
    opacity 0.15s ease;
  box-shadow: none;
  position: relative;
  overflow: hidden;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button?.hover || '#0842a0'};
  }

  &:disabled {
    background: ${({ theme }) => theme.colors.button?.disabled || '#9ca3af'};
    cursor: not-allowed;
    opacity: 0.55;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.active || '#1a73e8'};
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
