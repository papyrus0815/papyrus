import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'

import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { Toaster } from 'react-hot-toast'
import { ThemeProvider, useTheme } from 'styled-components'
import styled, { keyframes } from 'styled-components'

import { attachAuthInterceptor } from '@/entities/session/session.lib'
import { BackgroundSlideshow } from '@/features/auth/login/ui/background-slideshow'
import { useEnvConfig } from '@/shared/hooks/use-env-config.hook'
import { useMediaQuery } from '@/shared/hooks/use-media-query.hook'
import { queryClient } from '@/shared/queryClient'
import { useBackgroundStore } from '@/shared/store/background.store'
import { getTheme } from '@/shared/styles/theme'
import { useThemeStore } from '@/shared/styles/theme.store'
import { Z_INDEX } from '@/shared/styles/z-index'
import { ConfirmHost } from '@/shared/ui/confirm-dialog'
import { HoverTipLayer } from '@/shared/ui/hover-tip'
import { EnvConfigModal } from '@/shared/ui/env-config-modal/env-config-modal.ui'
import { logError } from '@/shared/ui/error-handler/error-handler.lib'
import { ErrorHandler } from '@/shared/ui/error-handler/error.handler.ui'
import { SmartErrorBoundary } from '@/shared/ui/error-handler/smart-error-boundary'

import { BootstrappedRouter } from './browser-router'

attachAuthInterceptor()

// ThemeProvider 내부에서 테마 값을 읽어 Toaster에 전달
function ThemedToaster() {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  const bg = theme.colors.background.primary
  const border = theme.colors.border.default
  const textPrimary = theme.colors.text.primary

  const toastBase = {
    background: isDark ? '#1e1e1e' : '#ffffff',
    color: textPrimary,
    fontSize: '13px',
    lineHeight: 1.45,
    borderRadius: '6px',
    padding: '10px 14px',
    fontWeight: '500',
    letterSpacing: '-0.01em',
    boxShadow: isDark
      ? '0 8px 24px rgba(0, 0, 0, 0.45)'
      : '0 8px 24px rgba(0, 0, 0, 0.09)',
    border: `1px solid ${isDark ? '#2e2e2e' : border}`,
    maxWidth: 'min(420px, calc(100vw - 32px))',
    minWidth: '240px',
  } as const

  /*
   * body로 포털한다. 이 컴포넌트는 ContentContainer(position:relative; z-index:10) 안에 있어서
   * 알림의 z-index가 그 쌓임 맥락에 갇혔다 — body에 바로 붙는 모달 오버레이(9999)가 늘 위에
   * 와서, 모달 안에서 한 일의 알림(연결 모달의 '추가했습니다')이 어두운 배경 밑에 깔렸다.
   * 포털은 React 컨텍스트(테마)를 그대로 잇는다.
   */
  return createPortal(
    <Toaster
      position="bottom-center"
      gutter={8}
      containerStyle={{ bottom: 24, zIndex: Z_INDEX.TOAST }}
      toastOptions={{
        duration: 3500,
        style: toastBase,
        success: {
          duration: 3200,
          style: {
            ...toastBase,
            border: `1px solid ${isDark ? 'rgba(16, 185, 129, 0.32)' : 'rgba(16, 185, 129, 0.32)'}`,
          },
          iconTheme: {
            primary: theme.colors.success,
            secondary: isDark ? '#1e1e1e' : '#ffffff',
          },
        },
        error: {
          duration: 4200,
          style: {
            ...toastBase,
            border: `1px solid ${isDark ? 'rgba(239, 68, 68, 0.38)' : 'rgba(239, 68, 68, 0.32)'}`,
          },
          iconTheme: {
            primary: theme.colors.error,
            secondary: isDark ? '#1e1e1e' : '#ffffff',
          },
        },
        loading: {
          style: {
            ...toastBase,
          },
          iconTheme: {
            primary: theme.colors.text.primary,
            secondary: isDark ? '#1e1e1e' : '#ffffff',
          },
        },
      }}
    />,
    document.body,
  )
}

// 전역 배경 컨테이너
const GlobalBackgroundContainer = styled.div<{ $isVisible: boolean }>`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
  pointer-events: none;
  opacity: ${({ $isVisible }) => ($isVisible ? 1 : 0)};
  transition: opacity 0.5s ease;
`

// 바깥 프레임 오버레이 (Google AI Studio 차콜 / 쿨화이트 크롬 배경)
const BlackOverlay = styled.div<{ $isVisible: boolean }>`
  position: fixed;
  inset: 0;
  z-index: 0;
  background: ${({ theme }) => theme.colors.background.primary};
  opacity: ${({ $isVisible }) => ($isVisible ? 1 : 0)};
  transition: opacity 0.3s ease;
  pointer-events: none;
`

// 컨텐츠 컨테이너
const ContentContainer = styled.div<{ $hasGlobalBackground: boolean }>`
  position: relative;
  z-index: 10;
  width: 100%;
  min-height: 100vh;
  background: ${({ $hasGlobalBackground, theme }) =>
    $hasGlobalBackground ? 'transparent' : theme.colors.background.primary};
`

// 전역 로딩 오버레이
const LoadingOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #0a0a0f;
  gap: 1.5rem;
`

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`

const Spinner = styled.div`
  width: 48px;
  height: 48px;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top-color: rgba(255, 255, 255, 0.8);
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`

const LoadingText = styled.p`
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.875rem;
  letter-spacing: 0.05em;
`

export default function App() {
  const { missingEnvKeys, showModal, closeModal } = useEnvConfig()
  const { mode } = useThemeStore()
  const { isEnabled: isBackgroundEnabled } = useBackgroundStore()
  const currentTheme = getTheme(mode)
  const [isBackgroundLoaded, setIsBackgroundLoaded] = useState(false)

  const handleBackgroundLoaded = () => {
    setIsBackgroundLoaded(true)
  }

  // 테마 변경 시 body에 data-theme 속성 + 바깥 크롬 배경색 동기화
  useEffect(() => {
    document.body.setAttribute('data-theme', mode)
    document.body.style.backgroundColor = getTheme(mode).colors.background.primary
    document.documentElement.style.colorScheme = mode === 'dark' ? 'dark' : 'light'
  }, [mode])

  // 전역 focus 에러 방지
  useEffect(() => {
    const handleGlobalError = (event: ErrorEvent) => {
      const message = event.message?.toLowerCase() || ''
      const filename = event.filename?.toLowerCase() || ''

      if (
        message.includes('focus') ||
        message.includes('blur') ||
        message.includes('activeelement') ||
        filename.includes('focus')
      ) {
        event.preventDefault()
        event.stopPropagation()
        return false
      }
    }

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = String(
        event.reason?.message || event.reason || '',
      ).toLowerCase()

      if (
        reason.includes('focus') ||
        reason.includes('blur') ||
        reason.includes('activeelement')
      ) {
        event.preventDefault()
      }
    }

    window.addEventListener('error', handleGlobalError)
    window.addEventListener('unhandledrejection', handleUnhandledRejection)

    return () => {
      window.removeEventListener('error', handleGlobalError)
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
    }
  }, [])

  return (
    <ThemeProvider theme={currentTheme}>
      {/* prefers-reduced-motion 사용자 설정을 framer-motion 전체에 전파 —
          개별 motion 컴포넌트가 분기하지 않아도 transform/레이아웃 애니메이션이 비활성화된다. */}
      <MotionConfig reducedMotion="user">
        <SmartErrorBoundary FallbackComponent={ErrorHandler} onError={logError}>
          {/* 검은 화면 (배경 꺼짐) */}
          <BlackOverlay $isVisible={!isBackgroundEnabled} />

          {/* 전역 배경 (모든 페이지 공유) */}
          <GlobalBackgroundContainer
            id="global-bg"
            $isVisible={isBackgroundEnabled}
          >
            <BackgroundSlideshow onLoaded={handleBackgroundLoaded} />
          </GlobalBackgroundContainer>

          {/* 배경 로딩 중 스피너 */}
          <AnimatePresence>
            {!isBackgroundLoaded && isBackgroundEnabled && (
              <LoadingOverlay
                as={motion.div}
                initial={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5 }}
              >
                <Spinner />
                <LoadingText>로딩 중...</LoadingText>
              </LoadingOverlay>
            )}
          </AnimatePresence>

          <ContentContainer $hasGlobalBackground={isBackgroundEnabled}>
            <QueryClientProvider client={queryClient}>
              <BootstrappedRouter />
              <DevtoolsLauncher />
              {/* Toast 알림 */}
              <ThemedToaster />
              {/* 명령형 confirm() 호스트 (window.confirm 대체) */}
              <ConfirmHost />
              {/* 단추 hover 설명 — title을 바로 뜨는 말풍선으로 */}
              <HoverTipLayer />
              {/* 환경 변수 설정 모달 */}
              {showModal && (
                <EnvConfigModal
                  missingEnvKeys={missingEnvKeys}
                  onClose={closeModal}
                />
              )}
            </QueryClientProvider>
          </ContentContainer>
        </SmartErrorBoundary>
      </MotionConfig>
    </ThemeProvider>
  )
}

/**
 * 개발용 React Query 도구 — 데스크톱 좌하단은 AccountPanel(유저 카드) 자리이고,
 * 좁은 화면(≤640) 좌하단은 메뉴(서랍) 버튼·우하단은 모바일 뷰 스위처 자리이므로
 * 데스크톱은 bottom-right, 모바일은 top-right로 배치해 UI 가림을 방지한다.
 */
function DevtoolsLauncher() {
  const isNarrow = useMediaQuery('(max-width: 640px)')
  return (
    <ReactQueryDevtools
      initialIsOpen={false}
      buttonPosition={isNarrow ? 'top-right' : 'bottom-right'}
    />
  )
}
