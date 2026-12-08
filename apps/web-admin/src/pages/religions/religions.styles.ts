import styled, { css } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'

/** 종교 목록·폼 공용 스타일 — AI Studio 플랫 모노크롬 규격 */

export const Page = styled.div<{ $narrow?: boolean }>`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

export const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  min-height: 42px;
  padding: 6px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

export const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

export const Title = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

export const CountBadge = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

export const Subtitle = styled.div`
  padding: 8px 20px;
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

export const Toolbar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const fieldSurface = css`
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
  transition: border-color 0.15s;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};

  &::placeholder {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#737373' : '#8a8a8a')};
  }
  &:focus {
    outline: none;
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e8e8e8' : '#171717'};
  }
`

export const SearchInput = styled.input`
  ${fieldSurface}
  height: 30px;
  padding: 0 10px;
  font-size: 12.5px;
  min-width: 210px;
`

export const Btn = styled.button<{
  $primary?: boolean
  $danger?: boolean
  $iconOnly?: boolean
}>`
  height: ${({ $iconOnly }) => ($iconOnly ? '28px' : '30px')};
  padding: ${({ $iconOnly }) => ($iconOnly ? '0 8px' : '0 12px')};
  border-radius: 6px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  transition: background 0.15s, border-color 0.15s, opacity 0.15s;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  ${({ theme, $primary, $danger }) => {
    if ($primary) {
      return css`
        background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
        border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        &:hover:not(:disabled) {
          opacity: 0.88;
        }
      `
    }
    if ($danger) {
      return theme.mode === 'dark'
        ? css`
            background: transparent;
            color: #f87171;
            border: 1px solid rgba(248, 113, 113, 0.28);
            &:hover:not(:disabled) {
              background: rgba(248, 113, 113, 0.1);
            }
          `
        : css`
            background: #ffffff;
            color: #b91c1c;
            border: 1px solid #fecaca;
            &:hover:not(:disabled) {
              background: #fef2f2;
            }
          `
    }
    return theme.mode === 'dark'
      ? css`
          background: transparent;
          color: #d4d4d4;
          border: 1px solid #2c2c2c;
          &:hover:not(:disabled) {
            background: #242424;
            color: #f0f0f0;
          }
        `
      : css`
          background: #ffffff;
          color: #262626;
          border: 1px solid #e0e0e0;
          &:hover:not(:disabled) {
            background: #f5f5f5;
            color: #171717;
          }
        `
  }}
`

export const List = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
`

export const ListItem = styled.li<{ $selected?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 11px 20px;
  border-radius: 0;
  cursor: pointer;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#ececec')};
  transition: background 0.12s;

  ${({ theme, $selected }) =>
    $selected
      ? css`
          background: ${theme.mode === 'dark' ? '#242424' : '#f3f3f3'};
          box-shadow: inset 2px 0 0
            ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        `
      : css`
          background: transparent;
          &:hover {
            background: ${theme.mode === 'dark' ? '#1e1e1e' : '#fafafa'};
          }
        `}
`

export const Badge = styled.div`
  width: 34px;
  height: 34px;
  border-radius: 6px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

export const ItemContent = styled.div`
  flex: 1;
  min-width: 0;
`

export const ItemName = styled.div`
  font-weight: 600;
  font-size: 13.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

export const ItemMeta = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  margin-top: 2px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

export const ItemDescription = styled.p<{ $expanded?: boolean }>`
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-line;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#b5b5b5' : '#404040')};
  ${({ $expanded }) =>
    !$expanded &&
    css`
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    `}
`

export const ItemActions = styled.div`
  display: flex;
  gap: 6px;
`

export const EmptyBox = styled.div`
  padding: 64px 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

export const MutedText = styled.p`
  margin: 0;
  padding: 48px 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

export const FormWrap = styled.div`
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 20px 24px 48px;
  box-sizing: border-box;
`

export const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

export const Row = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;

  label {
    font-weight: 600;
    font-size: 12.5px;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#262626')};
  }

  input,
  textarea {
    ${fieldSurface}
  }

  textarea {
    min-height: 150px;
    resize: vertical;
    font-family: inherit;
    line-height: 1.55;
  }
`

export const Hint = styled.p`
  font-size: 12px;
  margin: 2px 0 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#8a8a8a' : '#666666')};
`

export const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`
