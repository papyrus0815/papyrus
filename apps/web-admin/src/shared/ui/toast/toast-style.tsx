/**
 * 알림(토스트) 겉모습의 단일 정본 — 바탕·글자색·아이콘·컨테이너.
 *
 * 예전엔 종류마다 모양이 달랐다: 성공·실패는 라이브러리 원형 아이콘 + 초록·빨강 테두리, 안내·경고는
 * 운영체제 이모지(ℹ️ ⚠️ — 기기마다 그림이 다르다), 되돌리기 단추는 네모 테두리, 편집 되돌리기 막대와
 * 인물 등록 되돌리기는 각자 색을 썼다. 이제 모두 **짙은 알약 한 가지**에 Lucide 아이콘 원만 색을 바꾼다.
 *
 * 짙은 바탕은 라이트·다크 어느 화면에서도 테두리 없이 떠 보이고, 모달(흰·회색 카드)과도 한눈에 갈린다.
 * 알림 안에 직접 그리는 내용(되돌리기 막대 등)은 toastPalette의 색을 쓴다 — 테마 글자색을 쓰면
 * 라이트 모드에서 짙은 바탕 위 짙은 글자가 된다.
 */
import { type CSSProperties } from 'react'

import { createPortal } from 'react-dom'

import { Toaster } from 'react-hot-toast'
import { type IconType } from 'react-icons'
import {
  LuCheck,
  LuInfo,
  LuSparkles,
  LuTriangleAlert,
  LuX,
} from 'react-icons/lu'
import styled, { createGlobalStyle, useTheme } from 'styled-components'

import { Z_INDEX } from '@/shared/styles/z-index'

export interface ToastPalette {
  background: string
  foreground: string
  muted: string
  /** 알림 안 단추·트랙의 옅은 면 */
  fill: string
  fillHover: string
  shadow: string
}

export function toastPalette(mode: 'light' | 'dark' | string): ToastPalette {
  if (mode === 'dark') {
    return {
      background: '#303136',
      foreground: '#f4f4f5',
      muted: 'rgba(244, 244, 245, 0.62)',
      fill: 'rgba(255, 255, 255, 0.1)',
      fillHover: 'rgba(255, 255, 255, 0.16)',
      shadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
    }
  }
  return {
    background: '#1f2024',
    foreground: '#fafafa',
    muted: 'rgba(250, 250, 250, 0.62)',
    fill: 'rgba(255, 255, 255, 0.12)',
    fillHover: 'rgba(255, 255, 255, 0.2)',
    shadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
  }
}

/** 종류별 아이콘 원 색 — 짙은 바탕 위에서 또렷한 400~500 단계 */
export const TOAST_TONE = {
  success: '#10b981',
  error: '#ef4444',
  info: '#3b82f6',
  warning: '#f59e0b',
  celebrate: '#8b5cf6',
} as const

export type ToastTone = keyof typeof TOAST_TONE

const TONE_ICON: Record<ToastTone, IconType> = {
  success: LuCheck,
  error: LuX,
  info: LuInfo,
  warning: LuTriangleAlert,
  celebrate: LuSparkles,
}

/** 알림 앞 아이콘 원 — 20px 색 원 안에 흰 글리프 */
export function ToastIcon({ tone }: { tone: ToastTone }) {
  const Icon = TONE_ICON[tone]
  return (
    <IconDot $tone={TOAST_TONE[tone]} aria-hidden>
      <Icon />
    </IconDot>
  )
}

/** 앱 전역 알림 컨테이너 — app.tsx에서 한 번 렌더 */
export function AppToaster() {
  const theme = useTheme()
  const palette = toastPalette(theme.mode)

  const baseStyle: CSSProperties = {
    background: palette.background,
    color: palette.foreground,
    fontSize: '13px',
    lineHeight: 1.45,
    fontWeight: 500,
    letterSpacing: '-0.01em',
    borderRadius: '16px',
    padding: '8px 14px 8px 10px',
    border: 'none',
    boxShadow: palette.shadow,
    maxWidth: 'min(440px, calc(100vw - 32px))',
  }

  /*
   * body로 포털한다. 이 컴포넌트는 ContentContainer(position:relative; z-index:10) 안에 있어서
   * 알림의 z-index가 그 쌓임 맥락에 갇혔다 — body에 바로 붙는 모달 오버레이(9999)가 늘 위에
   * 와서, 모달 안에서 한 일의 알림(연결 모달의 '추가했습니다')이 어두운 배경 밑에 깔렸다.
   * 포털은 React 컨텍스트(테마)를 그대로 잇는다.
   */
  return createPortal(
    <>
      <ToasterLayout />
      <Toaster
        position="bottom-center"
        gutter={8}
        containerClassName="app-toaster"
        containerStyle={{ bottom: 24, zIndex: Z_INDEX.TOAST }}
        toastOptions={{
          duration: 3500,
          style: baseStyle,
          success: { duration: 3200, icon: <ToastIcon tone="success" /> },
          error: { duration: 4200, icon: <ToastIcon tone="error" /> },
          loading: {
            iconTheme: { primary: palette.foreground, secondary: palette.fill },
          },
        }}
      />
    </>,
    document.body,
  )
}

/*
 * 라이브러리 기본은 글을 가운데 정렬한다 — 두 줄로 넘치는 오류 문장이 가운데로 모여 읽기 어려웠다.
 * 아이콘 옆에서 왼쪽 정렬로 흐르게 한다.
 */
const ToasterLayout = createGlobalStyle`
  .app-toaster [role='status'] {
    justify-content: flex-start;
    text-align: left;
    margin: 2px 4px 2px 8px;
  }
`

const IconDot = styled.span<{ $tone: string }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: ${({ $tone }) => $tone};
  color: #ffffff;

  svg {
    width: 12px;
    height: 12px;
    stroke-width: 3;
  }
`
