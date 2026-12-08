import React, { useEffect, useId, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import styled from 'styled-components'
import errorIcon from '@/shared/assets/images/status/error.png'
import { useBodyScrollLock } from '@/shared/hooks/use-body-scroll-lock.hook'
import { useFocusTrap } from '@/shared/hooks/use-focus-trap.hook'

export interface ErrorModalProps {
  isOpen: boolean
  error: string
  onClose: () => void
}

const ModalOverlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.48);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
`

const ModalContent = styled(motion.div)`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  border-radius: 8px;
  padding: 28px 24px 24px;
  max-width: 420px;
  width: 90%;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.36);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 18px;
`

const ContentWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
`

const ErrorIcon = styled.div`
  width: 52px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
`

const ErrorTitle = styled.h2`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f87171' : '#dc2626')};
  font-size: 17px;
  font-weight: 700;
  text-align: center;
  margin: 0;
`

const ErrorMessage = styled.div`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#171717')};
  font-size: 13.5px;
  line-height: 1.55;
  text-align: center;
  padding: 12px 14px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#161616' : '#fafafa')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  word-wrap: break-word;
  overflow-wrap: break-word;
`

const ButtonGroup = styled.div`
  display: flex;
  gap: 8px;
`

const CloseButton = styled.button`
  flex: 1;
  height: 36px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  padding: 0 20px;
  border-radius: 6px;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover {
    opacity: 0.88;
  }
`

export const ErrorModal: React.FC<ErrorModalProps> = React.memo(
  ({ isOpen, error, onClose }) => {
    const contentRef = useRef<HTMLDivElement>(null)
    const titleId = useId()

    useBodyScrollLock(isOpen)
    useFocusTrap(contentRef, isOpen)

    useEffect(() => {
      if (!isOpen) return
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
    }, [isOpen, onClose])

    return (
      <AnimatePresence>
        {isOpen && (
          <ModalOverlay
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
          >
            <ModalContent
              ref={contentRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
            >
              <ContentWrapper>
                <ErrorIcon>
                  <img src={errorIcon} alt="" />
                </ErrorIcon>
                <ErrorTitle id={titleId}>문제가 발생했습니다</ErrorTitle>
                <ErrorMessage>{error}</ErrorMessage>
              </ContentWrapper>
              <ButtonGroup>
                <CloseButton type="button" onClick={onClose}>
                  확인
                </CloseButton>
              </ButtonGroup>
            </ModalContent>
          </ModalOverlay>
        )}
      </AnimatePresence>
    )
  },
)

ErrorModal.displayName = 'ErrorModal'
