import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import styled from 'styled-components'
import { Z_INDEX, OVERLAY_STYLES } from '@/shared/styles/z-index'

/**
 * FormSidePanel Props 인터페이스
 */
interface FormSidePanelProps {
  /** 패널 표시 여부 */
  isOpen: boolean
  /** 패널 제목 */
  title: string
  /** 닫기 핸들러 */
  onClose: () => void
  /** 제출 버튼 라벨 */
  submitLabel: string
  /** 폼 ID (제출 버튼과 연결) */
  formId: string
  /** 제출 버튼 비활성화 여부 */
  submitDisabled?: boolean
  /** 헤더 아래 추가 컨텐츠 (선택적) */
  headerExtra?: React.ReactNode
  /** 폼 컨텐츠 */
  children: React.ReactNode
  /** 패널 너비(px). 기본 600. 수반 등록 등 그리드 폼은 760 권장 */
  panelWidth?: number
}

/**
 * FormSidePanel 공통 컴포넌트
 * - 우측에서 슬라이드되는 플러시(flush) 인스펙터 폼 패널
 * - 오버레이 + 48px 헤더 + 컨텐츠 + 푸터(제출 버튼) 구조
 * - CountryForm, HistoricalCountryForm, ContinentForm 등에서 사용
 */
export function FormSidePanel({
  isOpen,
  title,
  onClose,
  submitLabel,
  formId,
  submitDisabled = false,
  headerExtra,
  children,
  panelWidth = 600,
}: FormSidePanelProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <Overlay
            as={motion.div}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />

          <Panel
            $width={panelWidth}
            as={motion.div}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
          >
            <Header>
              <Title>{title}</Title>
              <CloseButton onClick={onClose} type="button" aria-label="닫기">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
                    fill="currentColor"
                  />
                </svg>
              </CloseButton>
            </Header>

            {headerExtra}

            <Content>{children}</Content>

            <Footer>
              <CancelButton type="button" onClick={onClose}>
                취소
              </CancelButton>
              <SubmitButton
                type="submit"
                form={formId}
                disabled={submitDisabled}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"
                    fill="currentColor"
                  />
                </svg>
                {submitLabel}
              </SubmitButton>
            </Footer>
          </Panel>
        </>
      )}
    </AnimatePresence>
  )
}

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: ${OVERLAY_STYLES.BACKGROUND};
  backdrop-filter: ${OVERLAY_STYLES.BACKDROP_FILTER};
  -webkit-backdrop-filter: ${OVERLAY_STYLES.BACKDROP_FILTER};
  z-index: ${Z_INDEX.DRAWER_OVERLAY};
`

const Panel = styled.div<{ $width?: number }>`
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(${(p) => p.$width ?? 600}px, 100vw);
  max-height: 100vh;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border-left: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  border-radius: 0;
  z-index: ${Z_INDEX.DRAWER_CONTENT};
  display: flex;
  flex-direction: column;
  box-shadow: -8px 0 24px
    rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? '0.45' : '0.08')});
`

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  padding: 10px 20px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  flex-shrink: 0;
`

const Title = styled.h2`
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  letter-spacing: -0.02em;
  line-height: 1.3;
`

const CloseButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.15s, color 0.15s, border-color 0.15s;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#242424' : '#f2f2f2'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5'};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  }
`

const Content = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 20px;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.border.default};
    border-radius: 3px;
  }
`

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  flex-shrink: 0;
`

const CancelButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  background: transparent;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#404040')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  transition: background 0.15s, color 0.15s;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#242424' : '#f4f4f4'};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  }
`

const SubmitButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 16px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  font-size: 13px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  transition: opacity 0.15s;

  &:hover:not(:disabled) {
    opacity: 0.88;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  svg {
    width: 16px;
    height: 16px;
  }
`
