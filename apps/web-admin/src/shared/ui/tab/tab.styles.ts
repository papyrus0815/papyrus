/**
 * 공용 세그먼트 탭 컴포넌트 (AI Studio 플랫 모노크롬 규격)
 */
import styled from 'styled-components'

export const PillTabNav = styled.div<{ $hugContent?: boolean }>`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  min-height: 40px;
  box-sizing: border-box;
  width: ${({ $hugContent }) => ($hugContent ? 'fit-content' : '100%')};
  max-width: 100%;
  min-width: 0;
  align-self: ${({ $hugContent }) => ($hugContent ? 'flex-start' : 'stretch')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#161616' : '#f4f4f4'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  overflow-x: auto;
  overflow-y: visible;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  touch-action: manipulation;
  &::-webkit-scrollbar {
    height: 4px;
  }
  &::-webkit-scrollbar-thumb {
    border-radius: 2px;
    background: ${({ theme }) => theme.colors.border.default};
  }
`

export const PillTabButton = styled.button<{ $active?: boolean }>`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 14px;
  min-height: 32px;
  box-sizing: border-box;
  border-radius: 4px;
  border: none;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#262626'
        : '#ffffff'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? '600' : '500')};
  line-height: 1.4;
  cursor: pointer;
  transition:
    color 0.14s ease,
    background 0.14s ease;
  white-space: nowrap;
  box-shadow: none;

  svg {
    flex-shrink: 0;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? '#262626'
          : '#ffffff'
        : theme.colors.hover};
  }
`
