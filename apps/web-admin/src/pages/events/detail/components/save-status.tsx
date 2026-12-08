import { useEffect, useState } from 'react'

import { FiLoader } from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import {
  ledgerHairlineStrong,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'

interface SaveStatusProps {
  isPending: boolean
  /** 마지막 성공 epoch — 변동 시 "방금 저장됨" 잠시 노출. */
  lastSavedAt: number | null
  /** 상단 고정 워크스페이스 바 내부에 인라인으로 배치할 때 true */
  inline?: boolean
}

/**
 * 페이지 우상단 sticky 저장 인디케이터.
 *
 * - 저장 중: spinner + "저장 중…"
 * - 직후 ~2.4s: 드로잉 ✓ + "방금 저장됨"
 * - 그 외: 숨김(idle은 시각 노이즈)
 *
 * 인라인 편집은 patch 빈도가 높아 매 patch마다 toast를 띄우면 화면이 묶임 —
 * 이 인디케이터 한 곳에서만 시그널.
 */
export function SaveStatus({ isPending, lastSavedAt, inline = false }: SaveStatusProps) {
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => {
    if (lastSavedAt == null) return
    setSavedFlash(true)
    const timerId = window.setTimeout(() => setSavedFlash(false), 2400)
    return () => window.clearTimeout(timerId)
  }, [lastSavedAt])

  const visible = isPending || savedFlash

  // 라이브 리전 컨테이너는 idle에도 항상 마운트 — 노드가 콘텐츠 변경 *이전부터*
  // 존재해야 스크린리더가 '저장 중/방금 저장됨' 갱신을 읽는다. 시각적 Pill만 조건부 렌더.
  return (
    <StatusLive $inline={inline} aria-live="polite" aria-atomic="true">
      {visible && (
        <Pill $state={isPending ? 'pending' : 'saved'} $inline={inline}>
          {isPending ? (
            <>
              <SpinIcon>
                <FiLoader />
              </SpinIcon>
              <span>저장 중…</span>
            </>
          ) : (
            <>
              <CheckSvg viewBox="0 0 16 16" fill="none" aria-hidden>
                <path
                  d="M3.2 8.4L6.5 11.6L12.8 4.8"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </CheckSvg>
              <span>방금 저장됨</span>
            </>
          )}
        </Pill>
      )}
    </StatusLive>
  )
}

/* idle에도 항상 마운트되는 빈 라이브 리전 래퍼 (레이아웃 영향 없음). */
const StatusLive = styled.div<{ $inline?: boolean }>`
  ${({ $inline }) =>
    $inline &&
    css`
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    `}
`

const fadeIn = keyframes`
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
`

const savedPop = keyframes`
  0% { transform: scale(0.95); }
  55% { transform: scale(1.03); }
  100% { transform: scale(1); }
`

const drawCheck = keyframes`
  from { stroke-dashoffset: 18; }
  to { stroke-dashoffset: 0; }
`

const spin = keyframes`
  to { transform: rotate(360deg); }
`

const Pill = styled.div<{ $state: 'pending' | 'saved'; $inline?: boolean }>`
  position: ${({ $inline }) => ($inline ? 'static' : 'sticky')};
  top: ${({ $inline }) => ($inline ? 'auto' : '12px')};
  z-index: 10;
  display: inline-flex;
  width: fit-content;
  margin-left: ${({ $inline }) => ($inline ? '0' : 'auto')};
  align-items: center;
  gap: 5px;
  padding: ${({ $inline }) => ($inline ? '3px 8px' : '5px 12px')};
  border-radius: ${({ $inline }) => ($inline ? RADIUS.SM : RADIUS.PILL)};
  font-size: ${({ $inline }) => ($inline ? '11.5px' : '12px')};
  font-weight: 600;
  border: 1px solid ${({ theme, $inline }) => ($inline ? 'transparent' : ledgerHairlineStrong(theme.mode))};
  background: ${({ theme, $inline }) => ($inline ? 'transparent' : theme.colors.background.primary)};
  color: ${({ theme }) => theme.colors.text.secondary};
  animation: ${fadeIn} 0.18s ease-out;
  pointer-events: none;

  svg {
    width: 12px;
    height: 12px;
  }

  ${({ $state, theme }) =>
    $state === 'saved' &&
    css`
      color: ${theme.colors.success ?? theme.colors.text.primary};
      @media (prefers-reduced-motion: no-preference) {
        animation: ${savedPop} 0.26s cubic-bezier(0.22, 1, 0.36, 1) both;
      }
    `}
`

const CheckSvg = styled.svg`
  width: 13px;
  height: 13px;
  flex-shrink: 0;

  path {
    stroke-dasharray: 18;
    stroke-dashoffset: 0;

    @media (prefers-reduced-motion: no-preference) {
      animation: ${drawCheck} 0.32s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
  }
`

const SpinIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;

  svg {
    animation: ${spin} 0.9s linear infinite;
  }
`
