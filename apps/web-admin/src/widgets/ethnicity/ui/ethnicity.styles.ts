/**
 * 민족 페이지 공용 스타일 — 플랫 모노크롬, 테두리는 4면 1px만(좌측 강조선 금지), 카드 안 카드 금지.
 */
import styled, { css } from 'styled-components'

export const buttonBase = css`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 6px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.12s,
    border-color 0.12s,
    color 0.12s;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`

export const GhostButton = styled.button`
  ${buttonBase}
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

export const DangerGhostButton = styled(GhostButton)`
  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
  }
`

export const SolidButton = styled.button`
  ${buttonBase}
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};

  &:hover:not(:disabled) {
    opacity: 0.9;
  }
`

export const FormRow = styled.div`
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
  padding: 14px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  &:last-child {
    border-bottom: none;
  }

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
    gap: 6px;
  }
`

export const FormLabel = styled.label`
  padding-top: 8px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 720px) {
    padding-top: 0;
  }
`

export const RequiredMark = styled.span`
  margin-left: 4px;
  color: ${({ theme }) => theme.colors.error};
`

const fieldBase = css`
  width: 100%;
  max-width: 460px;
  padding: 8px 11px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font: inherit;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  outline: none;
  transition: border-color 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

export const TextInput = styled.input`
  ${fieldBase}
`

export const TextArea = styled.textarea`
  ${fieldBase}
  min-height: 96px;
  resize: vertical;
  line-height: 1.55;
`

export const SelectInput = styled.select`
  ${fieldBase}
`

export const HelpText = styled.p`
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const WarnText = styled(HelpText)`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
`

export const ErrorBanner = styled.div`
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#4a1d1d' : '#fecaca')};
  border-radius: 6px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.error};
`
