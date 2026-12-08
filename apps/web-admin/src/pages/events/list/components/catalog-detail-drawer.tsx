/**
 * 카탈로그 상세 패널 호스트 (전 해상도 블러 백드롭 우측 오버레이 드로어)
 *
 * - 데스크톱·모바일 공통: 본문 폭을 줄이지 않고 반투명 블러 백드롭 위로 우측에서 슬라이드인
 * - 포커스 트랩 + aria-modal 적용 (단, 드로어 위에서 인물·국가 등 상위 모달이 열리면 트랩을 일시 양보)
 * - Esc 닫기는 페이지의 단일 스택(`useCatalogShortcuts`)이 담당해 중첩 모달 동시 닫힘을 방지
 * - 드로어 내부에서 `Alt+↑/↓` 또는 `[` / `]`로 이전/다음 사건 연속 탐색 지원
 */
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import * as PageStyles from '../../styles/list-page.styles'
import { useFocusTrap } from '../hooks/use-focus-trap'

interface Props {
  open: boolean
  onClose: () => void
  /** 접근성 라벨에 표시할 사건 제목 */
  title?: string | null
  /** 사건이 바뀌면 내용을 교차 페이드한다 — 보통 선택된 사건 id */
  contentKey?: string | null
  /** 드로어 위에 다른 모달(인물·국가·요약 등)이 열렸을 때 포커스 트랩과 단축키를 일시 중지 */
  suspendFocusTrap?: boolean
  onPrev?: () => void
  onNext?: () => void
  children: React.ReactNode
}

export const CatalogDetailDrawer: React.FC<Props> = ({
  open,
  onClose,
  title,
  contentKey,
  suspendFocusTrap = false,
  onPrev,
  onNext,
  children,
}) => {
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    if (!open) {
      setEntered(false)
      return
    }
    const frame = window.requestAnimationFrame(() => setEntered(true))
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  const shown = open && entered
  const lastChildrenRef = useRef(children)
  if (open) lastChildrenRef.current = children

  const trapRef = useFocusTrap<HTMLDivElement>(open && !suspendFocusTrap)

  // 드로어가 열린 동안 좌측 전역 내비게이션 사이드바(NavRail)의 포커스·호버·클릭 활성화를 완전히 차단
  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const globalNav = document.querySelector<HTMLElement>(
      'nav[aria-label="전역 내비게이션"]',
    )
    if (!globalNav) return
    globalNav.setAttribute('inert', '')
    return () => {
      globalNav.removeAttribute('inert')
    }
  }, [open])

  // 드로어가 열린 상태에서 Alt+↑/↓ 또는 [ / ] 로 이전·다음 사건 연속 탐색
  useEffect(() => {
    if (!open || suspendFocusTrap) return
    const handleStepKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return
      }
      if ((event.altKey && event.key === 'ArrowUp') || event.key === '[') {
        if (onPrev) {
          event.preventDefault()
          onPrev()
        }
      } else if (
        (event.altKey && event.key === 'ArrowDown') ||
        event.key === ']'
      ) {
        if (onNext) {
          event.preventDefault()
          onNext()
        }
      }
    }
    window.addEventListener('keydown', handleStepKey)
    return () => window.removeEventListener('keydown', handleStepKey)
  }, [open, suspendFocusTrap, onPrev, onNext])

  const drawerNodes = (
    <>
      <PageStyles.DetailDrawerBackdrop
        $open={shown}
        onClick={onClose}
        aria-hidden="true"
      />
      <PageStyles.DetailPanelHost
        ref={trapRef}
        data-detail-panel=""
        data-catalog-drawer=""
        $open={shown}
        role="dialog"
        aria-modal={open ? true : undefined}
        aria-label={
          title ? `사건 상세: ${title}` : '사건 상세'
        }
      >
        <PageStyles.DetailPanelSwap key={contentKey ?? 'none'}>
          {open ? children : lastChildrenRef.current}
        </PageStyles.DetailPanelSwap>
      </PageStyles.DetailPanelHost>
    </>
  )

  if (typeof document === 'undefined') {
    return drawerNodes
  }

  // PageScene(position: fixed)은 루트 스태킹 컨텍스트(level 0)에 갇혀 NavRail(z-index: 100) 아래에 깔리므로,
  // document.body로 포털해 백드롭(z-index: 3000)이 좌측 사이드바까지 온전히 덮고 비활성화하게 한다.
  return createPortal(drawerNodes, document.body)
}
