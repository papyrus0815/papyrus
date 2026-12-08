/**
 * 인물 등록 / 역대 수반 등록 등에서 공통 사용하는 폼 필드 스타일 (AI Studio 라이트/다크 모노크롬)
 */
import styled, { css } from 'styled-components'

export const FieldRow = styled.div`
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 24px;
  align-items: start;
  padding: 18px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    padding: 16px 0;
  }
`

export const FieldLabel = styled.label`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding-top: 8px;

  @media (max-width: 768px) {
    padding-top: 0;
  }
`

export const Required = styled.span`
  font-size: 12px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-left: 4px;
`

export const FieldControl = styled.div<{ $variant?: 'person' | 'datePair' }>`
  min-width: 0;
  max-width: ${({ $variant }) =>
    $variant === 'person' ? '360px' : $variant === 'datePair' ? '480px' : '380px'};
`

export const DatePairRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  > button {
    flex: 1;
    min-width: 0;
  }
`

const triggerButtonBase = css`
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  font-size: 13.5px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#181818' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  outline: none;
  transition: border-color 0.15s ease, background 0.15s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) => theme.colors.hover};
  }
  &:focus-visible {
    border-color: ${({ theme }) => theme.colors.text.primary};
  }
  span {
    flex: 1;
  }
  svg:last-of-type {
    flex-shrink: 0;
    opacity: 0.55;
  }
`

export const SelectTriggerButton = styled.button<{ $hasValue?: boolean }>`
  ${triggerButtonBase}
  color: ${({ $hasValue, theme }) =>
    $hasValue ? theme.colors.text.primary : theme.colors.text.tertiary};
`

/** 인물 선택 버튼 — 라이트/다크 모노크롬 */
export const PersonSelectButton = styled.button<{ $hasValue?: boolean }>`
  width: 100%;
  max-width: 360px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  font-size: 13.5px;
  color: ${({ $hasValue, theme }) =>
    $hasValue ? theme.colors.text.primary : theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#181818' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  outline: none;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    border-color: ${({ theme }) => theme.colors.text.primary};
  }
  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
    pointer-events: none;
  }
  svg:last-of-type {
    flex-shrink: 0;
    opacity: 0.55;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

/** 인물 선택 모달(PersonSelectModal) 리스트 아바타와 동일 톤 */
export const PersonAvatar = styled.div<{ $hasImage?: boolean }>`
  width: 40px;
  height: 40px;
  border-radius: 6px;
  background: ${({ $hasImage, theme }) =>
    $hasImage
      ? 'transparent'
      : theme.mode === 'dark'
        ? '#242424'
        : '#f2f2f2'};
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  svg {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const PersonLabel = styled.span`
  flex: 1;
  min-width: 0;
  font-weight: 600;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const DateFieldButton = styled.button<{ $hasValue?: boolean }>`
  ${triggerButtonBase}
  color: ${({ $hasValue, theme }) =>
    $hasValue ? theme.colors.text.primary : theme.colors.text.tertiary};

  > svg:first-child {
    color: ${({ theme }) => theme.colors.text.secondary};
    flex-shrink: 0;
  }
`
