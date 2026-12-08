import styled from 'styled-components'

import {
  FieldRow,
  FieldLabel,
} from '@/shared/ui/register-form-layout'

export { FieldLabel }

/** 중앙부처 등록 폼 행 (170px 레이블 컬럼, FieldRow 기반) */
export const FormFieldRow = styled(FieldRow)`
  grid-template-columns: 170px 1fr;
  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`
export const FormSelectBtn = styled.button<{ $hasValue?: boolean }>`
  width: 100%;
  max-width: 100%;
  padding: 10px 13px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  border-radius: 6px;
  font-size: 13.5px;
  color: ${(props) =>
    props.$hasValue
      ? props.theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'
      : props.theme.mode === 'dark'
        ? '#737373'
        : '#8a8a8a'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition:
    border-color 0.15s,
    background 0.15s;
  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.2)' : '#d4d4d4'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#fafafa'};
  }
`
export const FormTextareaField = styled.textarea`
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  padding: 10px 13px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  border-radius: 6px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  resize: vertical;
  min-height: 72px;
  outline: none;
  font-family: inherit;
  line-height: 1.6;
  transition: border-color 0.15s;
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
  }
`
export const FormInputField = styled.input`
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  padding: 10px 13px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  border-radius: 6px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  outline: none;
  transition:
    border-color 0.15s,
    background 0.15s;
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#fff'};
  }
`
