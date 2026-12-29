/**
 * 표준 토스트 래퍼 — react-hot-toast 위에 success/error/info/warning/action/promise를
 * 얇게 감싸 메시지·duration을 한 곳에서 관리한다. 콜사이트에서는 항상 이 모듈을 쓴다.
 *
 * 스타일/위치/테마는 toast-style.tsx(AppToaster·toastPalette·ToastIcon)가 단일 책임으로 관리하므로
 * 여기서는 의미(variant)와 동작(action/promise)만 담당한다.
 */
import { type ReactElement } from 'react'

import toast, { type ToastOptions } from 'react-hot-toast'

import styled from 'styled-components'

import { ToastIcon, toastPalette } from './toast-style'

/** 토스트 지속시간(ms) — 콜사이트 매직넘버 제거용 중앙 정의 */
export const TOAST_DURATION = {
  short: 2500,
  base: 3500,
  success: 3200,
  error: 4200,
  /** 등급 상승·실행취소 등 사용자가 읽고 반응할 시간이 필요한 경우 */
  long: 5000,
} as const

/** 토스트 안에 띄우는 인라인 액션 버튼 (예: 실행 취소) */
export interface ToastActionConfig {
  label: string
  onClick: () => void
}

type NotifyType = 'success' | 'error' | 'info' | 'warning'

const VARIANT_ICON = {
  info: <ToastIcon tone="info" />,
  warning: <ToastIcon tone="warning" />,
  success: <ToastIcon tone="success" />,
  error: <ToastIcon tone="error" />,
} as const

/** 예전 콜사이트가 넘기던 이모지 아이콘 → 같은 뜻의 아이콘 원 (기기마다 그림이 다른 이모지를 걷는다) */
const LEGACY_EMOJI_ICON: Record<string, ReactElement> = {
  'ℹ️': VARIANT_ICON.info,
  '⚠️': VARIANT_ICON.warning,
}

function success(message: string, opts?: ToastOptions) {
  return toast.success(message, { duration: TOAST_DURATION.success, ...opts })
}

function error(message: string, opts?: ToastOptions) {
  return toast.error(message, { duration: TOAST_DURATION.error, ...opts })
}

function info(message: string, opts?: ToastOptions) {
  return toast(message, { icon: VARIANT_ICON.info, ...opts })
}

function warning(message: string, opts?: ToastOptions) {
  return toast(message, { icon: VARIANT_ICON.warning, ...opts })
}

function loading(message: string, opts?: ToastOptions) {
  return toast.loading(message, opts)
}

/**
 * 제네릭 토스트 — 커스텀 아이콘/이모지나 JSX 콘텐츠, `(t) => JSX` 렌더 함수가
 * 필요한 고급 케이스용. react-hot-toast `toast()`의 얇은 passthrough(반환값은 토스트 id).
 * 단순 의미 토스트는 success/error/info/warning을 쓴다.
 */
function show(content: Parameters<typeof toast>[0], opts?: ToastOptions) {
  const legacyIcon = typeof opts?.icon === 'string' ? LEGACY_EMOJI_ICON[opts.icon] : undefined
  return toast(content, legacyIcon ? { ...opts, icon: legacyIcon } : opts)
}

/** 축하 — 완성도 보너스·등급 상승처럼 기분 좋은 소식 (보라 반짝이) */
function celebrate(message: string, opts?: ToastOptions) {
  return toast(message, {
    icon: <ToastIcon tone="celebrate" />,
    duration: TOAST_DURATION.base,
    ...opts,
  })
}

function dismiss(id?: string) {
  toast.dismiss(id)
}

/**
 * 액션 버튼이 달린 토스트. 커스텀 useToast의 인라인 액션(실행취소)을 대체한다.
 * 버튼 클릭 시 onClick 실행 후 해당 토스트를 닫는다.
 */
function action(
  message: string,
  config: ToastActionConfig,
  opts?: { type?: NotifyType; duration?: number },
) {
  const icon = opts?.type ? VARIANT_ICON[opts.type] : undefined

  return toast(
    (instance) => (
      <ActionRow>
        <ActionMessage>{message}</ActionMessage>
        <ActionButton
          type="button"
          onClick={() => {
            config.onClick()
            toast.dismiss(instance.id)
          }}
        >
          {config.label}
        </ActionButton>
      </ActionRow>
    ),
    { duration: opts?.duration ?? TOAST_DURATION.long, icon },
  )
}

/**
 * 비동기 작업의 로딩→성공/실패 토스트를 한 번에 처리한다.
 * react-hot-toast의 toast.promise 얇은 래핑.
 */
function promise<T>(
  task: Promise<T>,
  messages: {
    loading: string
    success: string | ((value: T) => string)
    error: string | ((err: unknown) => string)
  },
  opts?: ToastOptions,
) {
  return toast.promise(task, messages, opts)
}

export const notify = {
  success,
  error,
  info,
  warning,
  loading,
  show,
  celebrate,
  action,
  promise,
  dismiss,
}

const ActionRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 12px;
`

const ActionMessage = styled.span`
  flex: 1;
`

/* 짙은 알림 바탕 위 옅은 알약 — 예전엔 테마 테두리 네모 단추라 라이트 모드에서 바탕과 어긋났다 */
const ActionButton = styled.button`
  flex-shrink: 0;
  border: none;
  background: ${({ theme }) => toastPalette(theme.mode).fill};
  color: ${({ theme }) => toastPalette(theme.mode).foreground};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  padding: 5px 12px;
  margin: -2px -4px -2px 0;
  border-radius: 999px;
  transition: background 0.15s ease;
  white-space: nowrap;

  &:hover {
    background: ${({ theme }) => toastPalette(theme.mode).fillHover};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => toastPalette(theme.mode).foreground};
    outline-offset: 2px;
  }
`
