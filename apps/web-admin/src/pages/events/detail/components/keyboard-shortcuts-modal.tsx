import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { FiX } from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

import {
  DIGIT_DISPLAY,
  RADIUS,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { useBodyScrollLock } from '@/shared/hooks/use-body-scroll-lock.hook'
import { useFocusTrap } from '@/shared/hooks/use-focus-trap.hook'

interface KeyboardShortcutsModalProps {
  isOpen: boolean
  onClose: () => void
  tabLabels: ReadonlyArray<string>
  hasSiblings: boolean
  hasSeries?: boolean
}

/**
 * 사건 상세 키보드 단축키 안내 모달 (`?` 키 또는 상단 단축키 버튼으로 열림).
 */
export function KeyboardShortcutsModal({
  isOpen,
  onClose,
  tabLabels,
  hasSiblings,
  hasSeries = false,
}: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(dialogRef, isOpen)
  useBodyScrollLock(isOpen)

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, onClose])

  if (!isOpen || typeof document === 'undefined') return null

  const tabRangeLabel = tabLabels.length > 1 ? `1 ~ ${tabLabels.length}` : '1'

  return createPortal(
    <Backdrop onClick={onClose}>
      <Dialog
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-shortcuts-title"
        onClick={(clickEvent) => clickEvent.stopPropagation()}
      >
        <Header>
          <div>
            <Title id="event-shortcuts-title">키보드 빠른 조작</Title>
            <Subtitle>입력창 밖에서 키보드로 사건 기록을 빠르게 탐색합니다.</Subtitle>
          </div>
          <CloseBtn type="button" onClick={onClose} aria-label="단축키 안내 닫기">
            <FiX size={16} />
          </CloseBtn>
        </Header>

        <ShortcutList>
          <ShortcutRow>
            <ShortcutDesc>
              <strong>탭 바로 전환</strong>
              <span>{tabLabels.join(' · ')}</span>
            </ShortcutDesc>
            <KeyGroup>
              <Kbd>{tabRangeLabel}</Kbd>
            </KeyGroup>
          </ShortcutRow>

          <ShortcutRow $dimmed={!hasSiblings}>
            <ShortcutDesc>
              <strong>이전 · 다음 하위 사건 넘김</strong>
              <span>
                {hasSiblings
                  ? '같은 상위 사건 안의 형제 사건을 시간순으로 이동'
                  : '상위 사건에 속한 하위 사건에서 활성화됩니다'}
              </span>
            </ShortcutDesc>
            <KeyGroup>
              <Kbd>[</Kbd>
              <Kbd>]</Kbd>
            </KeyGroup>
          </ShortcutRow>

          {hasSeries && (
            <ShortcutRow>
              <ShortcutDesc>
                <strong>이전 · 다음 정기 시리즈 회차</strong>
                <span>연결된 정기 회의·행사 시리즈의 직전·다음 회차로 이동</span>
              </ShortcutDesc>
              <KeyGroup>
                <Kbd>{'{'}</Kbd>
                <Kbd>{'}'}</Kbd>
              </KeyGroup>
            </ShortcutRow>
          )}

          <ShortcutRow>
            <ShortcutDesc>
              <strong>이미지 뷰어 탐색</strong>
              <span>확대 창에서 이전·다음 사료 사진 전환</span>
            </ShortcutDesc>
            <KeyGroup>
              <Kbd>←</Kbd>
              <Kbd>→</Kbd>
            </KeyGroup>
          </ShortcutRow>

          <ShortcutRow>
            <ShortcutDesc>
              <strong>편집 취소 · 열린 창 닫기</strong>
              <span>인라인 편집을 물리고 모달·뷰어를 닫음</span>
            </ShortcutDesc>
            <KeyGroup>
              <Kbd>Esc</Kbd>
            </KeyGroup>
          </ShortcutRow>

          <ShortcutRow>
            <ShortcutDesc>
              <strong>단축키 안내 열기 · 닫기</strong>
              <span>언제든 이 안내 창을 토글</span>
            </ShortcutDesc>
            <KeyGroup>
              <Kbd>?</Kbd>
            </KeyGroup>
          </ShortcutRow>
        </ShortcutList>
      </Dialog>
    </Backdrop>,
    document.body,
  )
}

const backdropFade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const dialogPop = keyframes`
  from { opacity: 0; transform: translateY(8px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
`

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 995;
  background: rgba(10, 12, 18, 0.52);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${backdropFade} 0.16s ease both;
  }
`

const Dialog = styled.div`
  width: 100%;
  max-width: 440px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: 0 20px 48px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.55 : 0.18)});
  padding: 20px 22px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${dialogPop} 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const Header = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
`

const Title = styled.h2`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Subtitle = styled.p`
  margin: 3px 0 0;
  font-size: 12.5px;
  color: ${metaText};
`

const CloseBtn = styled.button`
  width: 28px;
  height: 28px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${metaText};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ShortcutList = styled.div`
  display: flex;
  flex-direction: column;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const ShortcutRow = styled.div<{ $dimmed?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 0;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.58 : 1)};

  &:last-child {
    border-bottom: none;
    padding-bottom: 2px;
  }
`

const ShortcutDesc = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    font-size: 13px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 11.5px;
    line-height: 1.45;
    color: ${metaText};
  }
`

const KeyGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
`

const Kbd = styled.kbd`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 7px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`
