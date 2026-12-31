/**
 * 좁은 화면의 AI 도우미 — 아래에서 올라오는 창.
 *
 * 옆 칸을 둘 수 없는 폭에서는 도우미가 양식 맨 위에 끼어들어, 열고 닫을 때마다 적던 칸이 밀려났다.
 * 양식은 그대로 두고 그 위로 올라왔다가, 채운 칸이나 찾은 자료로 갈 때 내려간다.
 */
import { type ReactNode, useRef } from 'react'

import { createPortal } from 'react-dom'
import styled, { keyframes } from 'styled-components'

import { glassCardMixin } from '@/shared/styles/mixins'
import { ModalOverlay, useModalBehavior } from '@/shared/ui/modal'

export function AiAssistSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const sheetRef = useRef<HTMLDivElement>(null)
  // 첫 초점은 창 자체 — 입력칸에 두면 열자마자 화면 자판이 절반을 가린다
  useModalBehavior({ isOpen: true, onClose, containerRef: sheetRef, initialFocusRef: sheetRef })
  return createPortal(
    <SheetOverlay
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <Sheet ref={sheetRef} role="dialog" aria-modal="true" aria-label="AI 도우미" tabIndex={-1}>
        {children}
      </Sheet>
    </SheetOverlay>,
    document.fullscreenElement ?? document.body,
  )
}

const rise = keyframes`
  from { transform: translateY(24px); opacity: 0; }
  to { transform: none; opacity: 1; }
`

const SheetOverlay = styled(ModalOverlay)`
  && {
    align-items: flex-end;
    padding: 0;
  }
`

const Sheet = styled.div`
  ${({ theme }) => glassCardMixin(theme)}
  width: 100%;
  max-width: 640px;
  max-height: calc(100dvh - 56px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding: 0 16px calc(20px + env(safe-area-inset-bottom, 0px));
  border-bottom: none;
  border-radius: 20px 20px 0 0;
  outline: none;
  animation: ${rise} 0.2s ease-out;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }

  /* 내용이 길어도 제목과 닫기는 늘 보인다 */
  [data-ai-assist-head] {
    position: sticky;
    top: 0;
    z-index: 3;
    margin: 0 -16px;
    padding: 14px 16px 8px;
    background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1e' : '#ffffff')};
  }
`
