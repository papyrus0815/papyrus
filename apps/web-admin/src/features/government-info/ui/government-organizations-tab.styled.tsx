import styled from 'styled-components'

import {
  GOV_BORDER_COLOR as BORDER_COLOR,
  GOV_MAIN_COLOR as MAIN,
} from '@/features/government-info/model/constants'
import { getCabinetsSectionPalette } from '@/shared/styles/country-detail-palette'
import { ModalBox } from '@/shared/ui/modal/modal.styles'

/* 행정기구 리스트·모달 (인물 리스트/인물 등록 모달 참조) */
export const OrgListHeader = styled.header`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 0 20px;
  margin-bottom: 24px;
`
export const OrgListHeaderRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
`
export const OrgListHeaderTitleBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`
export const OrgListHeaderTitle = styled.h2`
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: ${({ theme }) =>
    getCabinetsSectionPalette(theme.mode === 'dark').text};
  letter-spacing: -0.03em;
  display: flex;
  align-items: baseline;
  gap: 8px;
`
export const OrgListHeaderCount = styled.span`
  font-size: 13px;
  font-weight: 400;
  color: ${({ theme }) =>
    getCabinetsSectionPalette(theme.mode === 'dark').textMuted};
`
export const OrgListHeaderDesc = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }) =>
    getCabinetsSectionPalette(theme.mode === 'dark').textMuted};
  line-height: 1.5;
`
/** 행정부(cabinets)·중앙부처·통계 등 공통 섹션 소제목 */
export const GovSectionEyebrow = styled.div`
  margin-bottom: 18px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) =>
    getCabinetsSectionPalette(theme.mode === 'dark').textMuted};
  line-height: 1.4;
  letter-spacing: 0.06em;
  text-transform: uppercase;
`

export const OrgToolbarRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`
export const OrgSearchWrap = styled.div`
  flex: 1;
  min-width: 180px;
  max-width: 260px;
  position: relative;
`
export const OrgSearchInput = styled.input`
  width: 100%;
  padding: 8px 12px 8px 34px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fafafa'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : BORDER_COLOR};
  border-radius: 6px;
  outline: none;
  box-sizing: border-box;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#fff'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : MAIN};
  }
`
export const OrgCreateButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : MAIN)};
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s ease;
  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#ffffff' : '#2e2e2e'};
  }
`
export const OrgGrid = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`
export const OrgCard = styled.div`
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#fff'};
  border-radius: 6px;
  padding: 0;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  transition: border-color 0.15s ease;
  overflow: hidden;
  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.24)' : '#a3a3a3'};
  }
`
export const OrgCardContent = styled.div`
  padding: 18px 20px;
`
/* 행정기구 등록 모달 */
export const OrgModalBoxCustom = styled(ModalBox)`
  max-width: 720px;
  overflow: auto;
  display: flex;
  flex-direction: column;
`

export const OrgModalBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 28px 28px;
  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#f3f4f6'};
    border-radius: 3px;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.15)' : '#d4d4d4'};
    border-radius: 3px;
  }
`
export const OrgFormDesc = styled.div`
  margin: 0 0 20px;
  padding: 12px 16px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.5;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#fafafa'};
  border-radius: 6px;
  border-left: 3px solid ${({ theme }) => theme.colors.border.default};
  display: flex;
  align-items: flex-start;
  gap: 10px;
  svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.text.secondary};
    margin-top: 2px;
  }
`
export const OrgField = styled.div`
  margin-bottom: 18px;
`
export const OrgLabel = styled.label`
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  margin-bottom: 8px;
`
export const OrgInput = styled.input`
  width: 100%;
  padding: 10px 13px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  box-sizing: border-box;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  outline: none;
  transition: border-color 0.15s ease;
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : MAIN};
  }
`
export const OrgSelect = styled.select`
  width: 100%;
  padding: 10px 13px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  outline: none;
  transition: border-color 0.15s ease;
  &:focus {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : MAIN};
  }
`
export const OrgTextArea = styled.textarea`
  width: 100%;
  min-height: 88px;
  padding: 10px 13px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  box-sizing: border-box;
  resize: vertical;
  outline: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  transition: border-color 0.15s ease;
  &:focus {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : MAIN};
  }
`
export const OrgErrorText = styled.span`
  font-size: 13px;
  color: #dc2626;
  margin-top: 6px;
  display: block;
`
export const OrgFormActions = styled.div`
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-shrink: 0;
`
export const OrgPrimaryBtn = styled.button`
  padding: 10px 20px;
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : MAIN)};
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s ease;
  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#ffffff' : '#2e2e2e'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`
export const OrgCancelBtn = styled.button`
  padding: 10px 20px;
  font-size: 13.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#fafafa'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`
