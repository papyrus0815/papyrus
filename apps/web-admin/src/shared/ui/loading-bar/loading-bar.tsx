/**
 * 로딩바 — 앱 전역의 '불러오는 중' 표시. 스켈레톤(회색 막대·원으로 화면 모양을 흉내 내던 자리)을 모두 이것으로 바꿨다.
 *
 * 영역 맨 위에 얇은 막대 하나가 좌→우로 흐른다(라우트 전환 막대 `RouteProgressBar`와 같은 움직임·색).
 * - 짧은 로딩(캐시 적중 등)에 번쩍이지 않게 150ms 뒤에야 보인다 — 상태 없이 CSS 지연으로.
 * - `minHeight`로 자리를 잡아 두면 데이터가 들어올 때 아래 내용이 덜 출렁인다.
 * - 스크린리더엔 `label`을 읽어 준다(막대 자체는 장식).
 */
import React from 'react'

import styled, { keyframes } from 'styled-components'

export interface LoadingBarProps {
  /** 스크린리더용 — '행정부 목록을 불러오는 중' */
  label?: string
  /** 로딩 동안 잡아 둘 높이(px 또는 CSS 길이) */
  minHeight?: number | string
  /** 바깥 여백 없이(버튼·칸 안 등 좁은 자리) */
  bare?: boolean
  className?: string
  style?: React.CSSProperties
}

export function LoadingBar({
  label = '불러오는 중',
  minHeight,
  bare = false,
  className,
  style,
}: LoadingBarProps) {
  return (
    <Root
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={className}
      $bare={bare}
      style={{ ...(minHeight != null ? { minHeight } : null), ...style }}
    >
      <Track aria-hidden>
        <Fill />
      </Track>
      <ScreenReaderText>{label}</ScreenReaderText>
    </Root>
  )
}

const appear = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const slide = keyframes`
  0% { transform: translateX(-100%); }
  100% { transform: translateX(250%); }
`

const pulse = keyframes`
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
`

const Root = styled.div<{ $bare: boolean }>`
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: ${({ $bare }) => ($bare ? '0' : '12px 0')};
  opacity: 0;
  animation: ${appear} 0.2s ease-out 0.15s forwards;
`

const Track = styled.div`
  position: relative;
  width: 100%;
  height: 3px;
  border-radius: 999px;
  overflow: hidden;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.06)'};
`

const Fill = styled.div`
  position: absolute;
  inset: 0 auto 0 0;
  width: 40%;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.primary};
  animation: ${slide} 1.1s ease-in-out infinite;

  @media (prefers-reduced-motion: reduce) {
    width: 100%;
    animation: ${pulse} 1.4s ease-in-out infinite;
  }
`

const ScreenReaderText = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
`
