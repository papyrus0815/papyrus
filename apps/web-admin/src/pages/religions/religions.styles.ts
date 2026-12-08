import styled, { css } from 'styled-components'

/** 종교 목록·폼 공용 스타일 — 민족 카탈로그(ethnicities)와 같은 톤을 맞춘다. */

export const Page = styled.div<{ $narrow?: boolean }>`
  padding: 1.5rem 2rem;
  ${({ $narrow }) =>
    $narrow &&
    css`
      max-width: 640px;
      margin: 0 auto;
    `}
`

export const Title = styled.h1`
  font-size: 1.5rem;
  margin-bottom: 0.5rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f1f5f9' : '#0f172a')};
`

export const Subtitle = styled.p`
  font-size: 0.875rem;
  margin-bottom: 1.25rem;
  color: #64748b;
`

export const Toolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
  flex-wrap: wrap;
`

const fieldSurface = css`
  padding: 0.5rem 0.75rem;
  border-radius: 8px;
  font-size: 0.875rem;
  transition: all 0.2s;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: #f1f5f9;
          &::placeholder {
            color: #475569;
          }
          &:focus {
            outline: none;
            border-color: rgba(26, 115, 232, 0.5);
            background: rgba(255, 255, 255, 0.07);
          }
        `
      : css`
          background: white;
          border: 1px solid #e5e7eb;
          color: #0f172a;
          &:focus {
            outline: none;
            border-color: #1a73e8;
          }
        `}
`

export const SearchInput = styled.input`
  ${fieldSurface}
  min-width: 220px;
`

export const Btn = styled.button<{ $primary?: boolean; $danger?: boolean }>`
  padding: 0.5rem 1rem;
  border-radius: 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  font-weight: 500;
  transition: all 0.2s;
  &:hover {
    opacity: 0.9;
  }
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  ${({ theme, $primary, $danger }) => {
    if ($primary)
      return css`
        background: #1a73e8;
        color: white;
        border: none;
      `
    if ($danger && theme.mode === 'dark')
      return css`
        background: rgba(248, 113, 113, 0.1);
        color: #f87171;
        border: 1px solid rgba(248, 113, 113, 0.25);
      `
    if (theme.mode === 'dark')
      return css`
        background: rgba(255, 255, 255, 0.06);
        color: #94a3b8;
        border: 1px solid rgba(255, 255, 255, 0.1);
        &:hover {
          background: rgba(255, 255, 255, 0.1);
          color: #e2e8f0;
        }
      `
    return css`
      background: white;
      color: ${$danger ? '#b91c1c' : '#374151'};
      border: 1px solid ${$danger ? '#fecaca' : '#e5e7eb'};
    `
  }}
`

export const List = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

export const ListItem = styled.li<{ $selected?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.15s;
  ${({ theme, $selected }) =>
    theme.mode === 'dark'
      ? css`
          background: ${$selected ? 'rgba(26, 115, 232, 0.15)' : 'rgba(255, 255, 255, 0.04)'};
          border: 1px solid ${$selected ? 'rgba(26, 115, 232, 0.35)' : 'rgba(255, 255, 255, 0.08)'};
          &:hover {
            background: rgba(255, 255, 255, 0.07);
            border-color: rgba(255, 255, 255, 0.14);
          }
        `
      : css`
          background: ${$selected ? '#f0f0f0' : 'white'};
          border: 1px solid ${$selected ? '#c2e7ff' : '#e5e7eb'};
          &:hover {
            background: #f8fafc;
            border-color: #c2e7ff;
          }
        `}
`

export const Badge = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 10px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 1rem;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c2e7ff' : '#0842a0')};
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(26, 115, 232,0.14)' : '#f0f0f0')};
`

export const ItemContent = styled.div`
  flex: 1;
  min-width: 0;
`

export const ItemName = styled.div`
  font-weight: 600;
  font-size: 0.9375rem;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f1f5f9' : '#0f172a')};
`

export const ItemMeta = styled.div`
  font-size: 0.75rem;
  margin-top: 2px;
  color: #64748b;
`

export const ItemDescription = styled.p<{ $expanded?: boolean }>`
  margin: 6px 0 0;
  font-size: 0.8125rem;
  line-height: 1.55;
  white-space: pre-line;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#94a3b8' : '#475569')};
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
  gap: 8px;
`

export const EmptyBox = styled.div`
  padding: 48px;
  text-align: center;
  border-radius: 16px;
  font-size: 14px;
  color: #64748b;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.06);
        `
      : css`
          background: #f8fafc;
        `}
`

export const MutedText = styled.p`
  font-size: 14px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#475569' : '#64748b')};
`

export const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`

export const Row = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.35rem;

  label {
    font-weight: 500;
    font-size: 0.9rem;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#94a3b8' : '#374151')};
  }

  input,
  textarea {
    ${fieldSurface}
  }

  textarea {
    min-height: 160px;
    resize: vertical;
    font-family: inherit;
    line-height: 1.6;
  }
`

export const Hint = styled.p`
  font-size: 12px;
  margin: 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#475569' : '#64748b')};
`

export const Actions = styled.div`
  display: flex;
  gap: 0.75rem;
  margin-top: 0.5rem;
`
