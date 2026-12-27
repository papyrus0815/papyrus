import { type RefObject, useEffect, useState } from 'react'

import { FiArrowUp } from 'react-icons/fi'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  RADIUS,
  ledgerAccent,
  ledgerBackground,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'

interface ReadingProgressProps {
  /** 진행률을 측정할 내부 스크롤 컨테이너(=S.Page). 윈도우가 아닌 내부 스크롤. */
  targetRef: RefObject<HTMLElement | null>
  /** 진행 바 색 — 미지정 시 모노크롬 스튜디오 강조색을 쓴다. */
  color?: string
}

/**
 * 읽기 진행률 바 + 하단 우측 빠른 복귀 플로팅 칩.
 * 사건 본문이 길어질수록(전쟁·혁명 등) 현재 읽기 위치(%)를 직관적으로 알려주고
 * 한 번의 클릭으로 문서 맨 위로 부드럽게 복귀한다.
 */
export function ReadingProgress({ targetRef, color }: ReadingProgressProps) {
  const [progress, setProgress] = useState(0)
  const [showTopBtn, setShowTopBtn] = useState(false)

  useEffect(() => {
    const el = targetRef.current
    if (!el) return undefined

    let raf = 0
    const measure = () => {
      raf = 0
      const max = el.scrollHeight - el.clientHeight
      const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, el.scrollTop / max))
      setProgress(ratio)
      setShowTopBtn(el.scrollTop > 420 && max > 520)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }

    el.addEventListener('scroll', onScroll, { passive: true })
    measure()
    return () => {
      el.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [targetRef])

  const scrollToTop = () => {
    const el = targetRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      el.scrollTop = 0
    }
  }

  const pct = Math.round(progress * 100)

  return (
    <>
      <Track aria-hidden>
        <Fill
          $active={progress > 0.01}
          $color={color}
          style={{ transform: `scaleX(${progress})` }}
        />
      </Track>

      <FloatingTopButton
        type="button"
        $visible={showTopBtn}
        onClick={scrollToTop}
        aria-label={`문서 맨 위로 이동 (현재 ${pct}% 읽음)`}
        title="맨 위로 이동"
        tabIndex={showTopBtn ? 0 : -1}
      >
        <FiArrowUp size={13} aria-hidden />
        <PctLabel>{pct}%</PctLabel>
      </FloatingTopButton>
    </>
  )
}

const Track = styled.div`
  position: sticky;
  top: 0;
  z-index: 14;
  width: 100%;
  height: 2px;
  margin-bottom: -2px;
  background: transparent;
  pointer-events: none;
`

const Fill = styled.div<{ $active: boolean; $color?: string }>`
  width: 100%;
  height: 100%;
  transform-origin: left center;
  border-radius: 0;
  background: ${({ $color, theme }) => $color ?? ledgerAccent(theme.mode)};
  box-shadow: none;
  transition: transform 0.08s linear;
`

const FloatingTopButton = styled.button<{ $visible: boolean }>`
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid transparent;
  /* 글 위에 뜨는 단추 — 옅은 면을 지면색 위에 겹쳐 불투명하게(글자가 비치지 않게) */
  background:
    linear-gradient(${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')}, ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')}),
    ${({ theme }) => ledgerBackground(theme.mode)};
  color: ${({ theme }) => theme.colors.text.secondary};
  box-shadow: 0 6px 20px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.42 : 0.1)});
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  opacity: ${({ $visible }) => ($visible ? 1 : 0)};
  pointer-events: ${({ $visible }) => ($visible ? 'auto' : 'none')};
  transform: ${({ $visible }) =>
    $visible ? 'translateY(0) scale(1)' : 'translateY(10px) scale(0.92)'};
  transition:
    opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.26s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.16s ease,
    color 0.16s ease;

  &:hover {
    background:
      linear-gradient(${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)')}, ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)')}),
      ${({ theme }) => ledgerBackground(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
    transform: translateY(-2px) scale(1.02);

    svg {
      transform: translateY(-1.5px);
    }
  }

  &:active {
    transform: translateY(0) scale(0.98);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }

  svg {
    transition: transform 0.16s ease;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  @media (max-width: 768px) {
    right: 16px;
    bottom: 76px;
  }
`

const PctLabel = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11.5px;
`
