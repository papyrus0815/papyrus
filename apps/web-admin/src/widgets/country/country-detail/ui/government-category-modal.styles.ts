/**
 * 부처 카테고리 설정 모달 — `theme.gov`(CabinetsSectionPalette) + ThemeProvider
 */
import { motion } from 'framer-motion'
import styled from 'styled-components'

import { Z_INDEX } from '@/shared/styles/z-index'

export const CategoryModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.72)' : 'rgba(0, 0, 0, 0.45)'};
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
`
export const CategoryModalBox = styled(motion.div)`
  width: 100%;
  max-width: 560px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.gov!.bg};
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.gov!.borderMid};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 20px 48px rgba(0, 0, 0, 0.55)'
      : '0 16px 36px rgba(0, 0, 0, 0.14)'};
  z-index: ${Z_INDEX.MODAL_CONTENT};
  overflow: hidden;
`
export const CategoryModalHeader = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  border-bottom: 1px solid ${({ theme }) => theme.gov!.divider};
`
export const CategoryModalTitle = styled.h3`
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.text};
  letter-spacing: -0.015em;
  display: flex;
  align-items: center;
  gap: 8px;
  svg {
    color: ${({ theme }) => theme.gov!.textMuted};
    flex-shrink: 0;
  }
`
export const CategoryModalDesc = styled.p`
  margin: 6px 0 0 0;
  font-size: 13px;
  color: ${({ theme }) => theme.gov!.textMuted};
`
export const CategoryModalCloseBtn = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.gov!.textMuted};
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background 0.14s ease,
    color 0.14s ease;
  &:hover {
    background: ${({ theme }) => theme.gov!.cardBgHover};
    color: ${({ theme }) => theme.gov!.text};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`
export const CategoryModalBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 24px;
  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: ${({ theme }) => theme.gov!.bgSubtle};
    border-radius: 3px;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.gov!.borderMid};
    border-radius: 3px;
  }
`
export const CategoryFormBlock = styled.div`
  margin-bottom: 20px;
  padding: 16px;
  background: ${({ theme }) => theme.gov!.bgSubtle};
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.gov!.borderMid};
`
export const CategorySectionTitle = styled.div`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.textMuted};
  letter-spacing: 0.05em;
  text-transform: uppercase;
  margin-bottom: 14px;
`
export const CategoryFormLabel = styled.label`
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.text};
`
export const CategoryInput = styled.input`
  width: 100%;
  padding: 10px 12px;
  margin-bottom: 14px;
  font-size: 14px;
  color: ${({ theme }) => theme.gov!.text};
  border: 1px solid ${({ theme }) => theme.gov!.inputBorder};
  border-radius: 6px;
  background: ${({ theme }) => theme.gov!.inputBg};
  outline: none;
  box-sizing: border-box;
  transition:
    border-color 0.14s ease,
    box-shadow 0.14s ease;
  &::placeholder {
    color: ${({ theme }) => theme.gov!.placeholderText};
  }
  &:last-of-type {
    margin-bottom: 16px;
  }
  &:focus {
    border-color: ${({ theme }) => theme.gov!.accent};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`
export const CategoryBtnRow = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
`
export const CategoryPrimaryBtn = styled.button`
  padding: 9px 18px;
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.button.text};
  background: ${({ theme }) => theme.colors.button.primary};
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.14s ease;
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }
`
export const CategorySecondaryBtn = styled.button`
  padding: 9px 16px;
  font-size: 13.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.gov!.textMuted};
  background: ${({ theme }) => theme.gov!.btnBg};
  border: 1px solid ${({ theme }) => theme.gov!.borderMid};
  border-radius: 6px;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.gov!.btnHover};
    color: ${({ theme }) => theme.gov!.text};
  }
`
export const CategoryListSectionTitle = styled.div`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.textMuted};
  letter-spacing: 0.05em;
  text-transform: uppercase;
  margin-bottom: 10px;
`
export const CategoryList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
`
export const CategoryListItem = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  gap: 12px;
  border-radius: 6px;
  background: ${({ theme }) => theme.gov!.cardBg};
  border: 1px solid ${({ theme }) => theme.gov!.borderMid};
  transition:
    background 0.14s ease,
    border-color 0.14s ease;
  &:hover {
    background: ${({ theme }) => theme.gov!.cardBgHover};
    border-color: ${({ theme }) => theme.gov!.borderEmphasis};
  }
`
export const CategoryListItemLabel = styled.div`
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.text};
  span {
    color: ${({ theme }) => theme.gov!.textMuted};
    margin-left: 6px;
    font-weight: 500;
    font-size: 12.5px;
  }
`
export const CategoryItemActions = styled.div`
  display: flex;
  gap: 6px;
  flex-shrink: 0;
`
export const CategoryEditBtn = styled.button`
  padding: 6px 12px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.text};
  background: ${({ theme }) => theme.gov!.btnBg};
  border: 1px solid ${({ theme }) => theme.gov!.borderMid};
  border-radius: 6px;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.gov!.btnHover};
    border-color: ${({ theme }) => theme.gov!.borderEmphasis};
  }
`
export const CategoryDeleteBtn = styled.button`
  padding: 6px 12px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.gov!.danger};
  background: ${({ theme }) => theme.gov!.dangerBg};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(225, 29, 72, 0.35)' : '#fecaca'};
  border-radius: 6px;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(225, 29, 72, 0.22)' : '#fee2e2'};
  }
`
export const CategoryEmptyMessage = styled.li`
  padding: 28px 20px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.gov!.textMuted};
  background: ${({ theme }) => theme.gov!.bgSubtle};
  border-radius: 6px;
  border: 1px dashed ${({ theme }) => theme.gov!.borderMid};
  text-align: center;
  line-height: 1.55;
  list-style: none;
`
