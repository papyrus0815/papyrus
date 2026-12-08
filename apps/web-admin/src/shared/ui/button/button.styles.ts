import styled from 'styled-components'

/** 버튼의 기본 스타일 — Google AI Studio 알약(Pill) 컨트롤 */
const BaseButton = styled.button`
  padding: 8px 18px;
  font-size: 14px;
  font-weight: 600;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`

/** 기본 버튼 */
export const DefaultButton = styled(BaseButton)`
  background-color: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

/** 주요 액션 버튼 */
export const PrimaryButton = styled(BaseButton)`
  background-color: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  border-color: transparent;

  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.button.hover};
  }
`
