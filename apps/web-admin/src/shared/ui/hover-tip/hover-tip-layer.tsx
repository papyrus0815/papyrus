/**
 * 전역 hover 설명 — 단추에 단 `title`을 바로 뜨는 말풍선으로 보여 준다.
 *
 * 글자 단추를 아이콘으로 바꾸면서 이름·설명을 `title`에 옮겼는데, 브라우저 기본 툴팁은 1초쯤 늦게 작고 흐리게
 * 떠서 '설명이 없다'로 읽혔다. 앱 뿌리에 한 번 두면 `title`이 있는 단추·링크·탭·도움말(?)에 마우스를 올리거나
 * 키보드로 닿을 때 말풍선을 띄운다. 그동안만 `title`을 떼어 기본 툴팁이 겹쳐 뜨지 않게 하고, 떠나면 되돌린다.
 *
 * - 대상: button · a · [role=tab|button|img|menuitem] 의 `[title]`, 또는 `[data-tip]`(글을 직접 줄 때),
 *   그리고 글자 없이 아이콘만 든 단추의 `aria-label`(⋯ 메뉴처럼 title을 안 단 것)
 * - 제외: 지도(leaflet — 자체 툴팁), `[data-no-tip]` 안
 * - `\n`은 줄바꿈. 위 자리가 없으면 아래로
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import styled from 'styled-components'

const TARGET =
  'button[title], a[title], [role="tab"][title], [role="button"][title], [role="img"][title], [role="menuitem"][title], [data-tip]'
const SHOW_DELAY_MS = 280
/** 방금 말풍선을 봤으면 다음 단추는 바로 — 도구 줄을 훑을 때 매번 기다리지 않게 */
const WARM_MS = 400
const GAP = 8
const MARGIN = 8
const STASH = 'data-tip-title'
const ARIA_STASH = 'data-tip-aria'

interface TipState {
  el: HTMLElement
  text: string
}

function findTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null
  const el =
    node.closest<HTMLElement>(`${TARGET}, [${STASH}]`) ??
    // 아이콘만 든 단추 — 이름(aria-label)이 곧 설명
    (() => {
      const bare = node.closest<HTMLElement>('button[aria-label], a[aria-label], [role="button"][aria-label]')
      return bare && !bare.textContent?.trim() ? bare : null
    })()
  if (!el) return null
  if (el.closest('.leaflet-container, [data-no-tip]')) return null
  return el
}

function textOf(el: HTMLElement): string {
  return (
    el.getAttribute('data-tip') ||
    el.getAttribute('title') ||
    el.getAttribute(STASH) ||
    (el.textContent?.trim() ? '' : el.getAttribute('aria-label')) ||
    ''
  ).trim()
}

/** 기본 툴팁이 겹치지 않게 title을 잠시 떼어 둔다 */
function stash(el: HTMLElement) {
  const title = el.getAttribute('title')
  if (title === null) return
  el.setAttribute(STASH, title)
  el.removeAttribute('title')
  // 아이콘만 든 단추는 title이 곧 이름 — 떼어 둔 동안 화면 낭독기가 이름을 잃지 않게 잠시 aria-label로
  if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && !el.textContent?.trim()) {
    el.setAttribute('aria-label', title)
    el.setAttribute(ARIA_STASH, '')
  }
}

function restore(el: HTMLElement) {
  const stashed = el.getAttribute(STASH)
  if (stashed === null) return
  el.removeAttribute(STASH)
  if (el.hasAttribute(ARIA_STASH)) {
    el.removeAttribute(ARIA_STASH)
    el.removeAttribute('aria-label')
  }
  // 그 사이 React가 새 title을 달았으면 그대로 둔다
  if (!el.hasAttribute('title')) el.setAttribute('title', stashed)
}

export function HoverTipLayer() {
  const [tip, setTip] = useState<TipState | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const current = useRef<HTMLElement | null>(null)
  const lastHiddenAt = useRef(0)

  const hide = useCallback(() => {
    window.clearTimeout(timer.current)
    if (current.current) {
      restore(current.current)
      lastHiddenAt.current = Date.now()
    }
    current.current = null
    setTip(null)
    setPos(null)
  }, [])

  const show = useCallback(
    (el: HTMLElement, immediate: boolean) => {
      if (current.current === el) return
      if (current.current) restore(current.current)
      window.clearTimeout(timer.current)
      const text = textOf(el)
      if (!text) return
      current.current = el
      stash(el)
      const warm = Date.now() - lastHiddenAt.current < WARM_MS
      const open = () => {
        if (current.current !== el || !el.isConnected) return
        setPos(null)
        setTip({ el, text: textOf(el) || text })
      }
      if (immediate || warm) open()
      else timer.current = window.setTimeout(open, SHOW_DELAY_MS)
    },
    [],
  )

  useEffect(() => {
    const onOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const el = findTarget(event.target)
      if (el) show(el, false)
      else if (current.current) hide()
    }
    const onOut = (event: PointerEvent) => {
      const el = current.current
      if (!el) return
      const next = event.relatedTarget
      if (next instanceof Node && el.contains(next)) return
      hide()
    }
    const onFocusIn = (event: FocusEvent) => {
      const el = findTarget(event.target)
      // 키보드로 닿았을 때만(마우스 클릭 초점에는 띄우지 않는다)
      if (el && el.matches(':focus-visible')) show(el, true)
    }
    const onFocusOut = () => {
      if (current.current) hide()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && current.current) hide()
    }
    document.addEventListener('pointerover', onOver, true)
    document.addEventListener('pointerout', onOut, true)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('focusout', onFocusOut, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('blur', hide)
    return () => {
      document.removeEventListener('pointerover', onOver, true)
      document.removeEventListener('pointerout', onOut, true)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('focusout', onFocusOut, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('blur', hide)
      hide()
    }
  }, [hide, show])

  /* 자리 — 단추 위 가운데, 위가 모자라면 아래. 화면 양끝은 넘지 않게 */
  useLayoutEffect(() => {
    if (!tip || !tipRef.current) return
    const rect = tip.el.getBoundingClientRect()
    const box = tipRef.current.getBoundingClientRect()
    const below = rect.top - box.height - GAP < MARGIN
    const top = below ? rect.bottom + GAP : rect.top - box.height - GAP
    const left = Math.min(
      Math.max(MARGIN, rect.left + rect.width / 2 - box.width / 2),
      window.innerWidth - box.width - MARGIN,
    )
    setPos({ left, top, below })
  }, [tip])

  if (!tip) return null
  return createPortal(
    <Bubble
      ref={tipRef}
      role="tooltip"
      $ready={pos !== null}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
    >
      {tip.text}
    </Bubble>,
    document.body,
  )
}

const Bubble = styled.div<{ $ready: boolean }>`
  position: fixed;
  z-index: 10200;
  max-width: 280px;
  padding: 6px 10px;
  border-radius: 10px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f4f4f5' : '#1f2329')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#18181b' : '#f8fafc')};
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  white-space: pre-line;
  word-break: keep-all;
  overflow-wrap: anywhere;
  pointer-events: none;
  opacity: ${({ $ready }) => ($ready ? 1 : 0)};
  transform: translateY(${({ $ready }) => ($ready ? '0' : '2px')});
  transition:
    opacity 0.12s ease,
    transform 0.12s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`
