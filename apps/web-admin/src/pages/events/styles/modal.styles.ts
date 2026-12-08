/**
 * Modal Styled Components
 * 모달 관련 스타일 — ledger polish 톤(평면, transform/lift 제거).
 */
import styled, { css } from 'styled-components'

import { glassCardMixin } from '@/shared/styles/mixins'

import { BRAND, MOTION, SHADOW } from './theme'

export const ModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  z-index: 1000;
`

/* Modal — radius 24 → 14 (admin 톤), shadow는 토큰 사용. */
export const Modal = styled.div`
  ${({ theme }) => glassCardMixin(theme)}
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border-radius: 16px;
  z-index: 1001;
  width: 90%;
  max-width: 480px;
  max-height: 70vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
`

export const ModalHeader = styled.div`
  padding: 20px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

export const ModalTitle = styled.h3`
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const ModalClose = styled.button`
  border: none;
  background: transparent;
  padding: 4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  transition: background ${MOTION.fast}, color ${MOTION.fast};
  color: ${({ theme }) => theme.colors.text.tertiary};

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const ModalContent = styled.div`
  padding: 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: rgba(128, 128, 128, 0.24); border-radius: 3px; }
`

export const ModalOption = styled.button<{ $active: boolean }>`
  border-radius: 8px;
  padding: 12px 14px;
  cursor: pointer;
  transition: background ${MOTION.fast}, border-color ${MOTION.fast};
  display: flex;
  gap: 14px;
  align-items: center;
  text-align: left;
  div { display: flex; flex-direction: column; gap: 4px; }
  ${({ theme, $active }) => theme.mode === 'dark' ? css`
    background: ${$active ? '#282828' : '#202020'};
    border: 1px solid ${$active ? '#484848' : '#2c2c2c'};
    strong { font-size: 14px; font-weight: 600; color: ${theme.colors.text.primary}; }
    span { font-size: 12px; color: ${theme.colors.text.secondary}; }
    &:hover {
      border-color: #404040;
      background: ${$active ? '#2e2e2e' : '#252525'};
    }
  ` : css`
    background: ${$active ? '#efefef' : '#ffffff'};
    border: 1px solid ${$active ? '#cccccc' : '#e5e5e5'};
    strong { font-size: 14px; font-weight: 600; color: #171717; }
    span { font-size: 12px; color: #666666; }
    &:hover {
      border-color: #cccccc;
      background: ${$active ? '#e8e8e8' : '#fafafa'};
    }
  `}

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const ModalOptionIcon = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#f2f2f2')};
  color: ${({ theme }) => theme.colors.text.primary};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  svg { width: 20px; height: 20px; }
`

export const SummaryModal = styled.div`
  ${({ theme }) => glassCardMixin(theme)}
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border-radius: 16px;
  z-index: 1001;
  width: 90%;
  max-width: 1000px;
  max-height: 85vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  @media (max-width: 768px) {
    width: 100%;
    max-width: calc(100vw - 24px);
    max-height: calc(100dvh - 32px);
    border-radius: 12px;
  }
`

export const SummarySubtitle = styled.p`
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const SummaryContent = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 24px;

  &::-webkit-scrollbar { width: 8px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: rgba(128, 128, 128, 0.24); border-radius: 4px; }
  &::-webkit-scrollbar-thumb:hover { background: rgba(128, 128, 128, 0.38); }
`

export const TreeContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const TreeNodeWrapper = styled.div<{ $depth: number }>`
  margin-left: ${({ $depth }) => $depth * 32}px;
  position: relative;

  ${({ $depth }) => $depth > 0 && `
    &::before {
      content: '';
      position: absolute;
      left: -16px;
      top: 20px;
      width: 12px;
      height: 2px;
      background: rgba(128, 128, 128, 0.35);
    }

    &::after {
      content: '';
      position: absolute;
      left: -16px;
      top: 0;
      bottom: 50%;
      width: 2px;
      background: rgba(128, 128, 128, 0.22);
    }
  `}
`

export const TreeNodeCard = styled.div<{
  $depth: number
  $importance: 'critical' | 'major' | 'notable'
}>`
  display: block;
  width: 100%;
  text-align: left;
  font: inherit;
  color: inherit;
  &:is(button) {
    cursor: pointer;
  }
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 10px;
  transition: border-color ${MOTION.fast}, background ${MOTION.fast};
  border: 1px solid ${({ $importance, theme }) => {
    switch ($importance) {
      case 'critical':
        return 'rgba(239, 68, 68, 0.35)'
      case 'major':
        return 'rgba(251, 191, 36, 0.4)'
      default:
        return theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5'
    }
  }};
  ${({ theme, $depth }) =>
    theme.mode === 'dark'
      ? css`
          background: ${$depth === 0 ? '#242424' : '#1e1e1e'};
          &:hover {
            border-color: #484848;
            background: #282828;
          }
        `
      : css`
          background: ${$depth === 0 ? '#fafafa' : '#ffffff'};
          &:hover {
            border-color: #cccccc;
            background: #f5f5f5;
          }
        `}

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const TreeNodeHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
`

export const TreeNodeTitle = styled.h4`
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  flex: 1;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const TreeNodeDate = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 600;
  margin-bottom: 6px;
`

export const TreeNodeSummary = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const TreeNodeChildren = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`
