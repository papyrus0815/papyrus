import { Suspense } from 'react'

import { Outlet, useLoaderData } from 'react-router-dom'
import styled from 'styled-components'

import { useSessionStore } from '@/entities/session'
import dnNunonchonKyungmae from '@/shared/assets/bgm/Dn_Nunonchon_Kyungmae.mp3'
import etMiniGame from '@/shared/assets/bgm/Et_MiniGame.mp3'
import flChinaVillage from '@/shared/assets/bgm/Fl_ChinaVillage.mp3'
import flChosunVillage from '@/shared/assets/bgm/Fl_ChosunVillage.mp3'
import flJapanVillage from '@/shared/assets/bgm/Fl_JapanVillage.mp3'
import dashboardBgm2 from '@/shared/assets/sound/dashboard bgm 2.mp3'
import dashboardBgm3 from '@/shared/assets/sound/dashboard bgm 3.mp3'
import dashboardBgm from '@/shared/assets/sound/dashboard bgm.mp3'
import { useBgmPlaylist } from '@/shared/hooks/use-bgm-playlist.hook'
import { logError } from '@/shared/ui/error-handler/error-handler.lib'
import { ErrorHandler } from '@/shared/ui/error-handler/error.handler.ui'
import { SmartErrorBoundary } from '@/shared/ui/error-handler/smart-error-boundary'
import { RouteProgressBar } from '@/shared/ui/route-progress'
import { LoadingBar } from '@/shared/ui/loading-bar'
import {
  CommandPalette,
  useCommandPaletteShortcut,
} from '@/widgets/command-palette'
import { AccountPanel, NavRail } from '@/widgets/nav-rail'

// Note: Simple layout only, wrapper removed per request

import { type LayoutLoaderData } from './layout.loader'

// 공용 SectionTitle 사용

/**
 * 🏛️ 애플리케이션의 메인 레이아웃.
 *
 * loader로부터 직접 세션 데이터를 받아 사용자 인증 상태에 따라
 * 다른 네비게이션 링크를 동적으로 렌더링합니다.
 */
export default function Layout() {
  // 💡 useLoaderData: loader 함수가 반환한 데이터를 즉시 사용.
  // 컴포넌트 내에서 별도의 데이터 fetching 로직이 필요 없어짐.
  const loaderData = useLoaderData() as LayoutLoaderData
  const session = 'session' in loaderData ? loaderData.session : null
  const { token } = useSessionStore()
  const isAuthenticated = !!session || !!token
  useCommandPaletteShortcut()

  return (
    <>
      <BgmPlaylistHost />

      {/* lazy 라우트 청크를 받는 동안 옛 화면에 멈춰 있는 구간의 표시 */}
      <RouteProgressBar />

      {/* 키보드 첫 정지점 — 레일·목록 사이드바(사건 257행)를 건너 본문으로. 포커스될 때만 보인다 */}
      <SkipLink href="#main-content" onClick={skipToContent}>
        본문으로 건너뛰기
      </SkipLink>

      {/* 전역 내비게이션 — 상단 바가 아니라 좌측 레일(디스코드식) */}
      {isAuthenticated && <NavRail />}

      <SmartErrorBoundary FallbackComponent={ErrorHandler} onError={logError}>
        {/* Suspense: Outlet의 페이지들이 lazy-loading 될 때 로딩 UI를 보여줌 */}
        <Suspense
          fallback={
            /* 화면 맨 위 로딩바 — 예전엔 라우트마다 화면 모양을 흉내 낸 스켈레톤 3종이었다 */
            <PageLoadingBarSlot>
              <LoadingBar bare label="화면을 불러오는 중" />
            </PageLoadingBarSlot>
          }
        >
          {/* 레일이 fixed라 본문을 그 폭만큼 밀어준다. 로그인 전에는 레일이 없어 0. */}
          <ContentArea id="app-content" tabIndex={-1} $railed={isAuthenticated}>
            <Outlet />
          </ContentArea>
        </Suspense>
      </SmartErrorBoundary>

      {/* 좌측 하단 계정 패널 — 레일+사이드바 하단에 걸친다(디스코드식) */}
      {isAuthenticated && <AccountPanel />}

      {isAuthenticated && <CommandPalette />}
    </>
  )
}

/**
 * 배경음악 플레이리스트 — 아무것도 그리지 않는 자리.
 *
 * 이 훅은 재생 중 재생 시각을 초당 여러 번 상태로 올린다. 예전엔 Layout이 직접 불러
 * (반환값은 쓰지도 않으면서) 음악이 켜져 있는 내내 **레이아웃 전체가 초당 여러 번** 다시
 * 그려졌다 — 사건 목록 스크롤 중 프로파일에 Layout이 잡힌 까닭. 컨트롤은 전역
 * (getPlaylistControls)으로 공유되므로 자리를 옮겨도 동작은 같다.
 */
function BgmPlaylistHost() {
  // 대시보드 BGM 플레이리스트 (자동 재생 비활성화 — 헤더 컨트롤로 수동 재생만 가능)
  useBgmPlaylist({
    playlist: [
      dashboardBgm,
      dashboardBgm2,
      dashboardBgm3,
      dnNunonchonKyungmae,
      etMiniGame,
      flChinaVillage,
      flChosunVillage,
      flJapanVillage,
    ],
    initialVolume: 0.1,
    autoPlay: false,
    shuffle: true,
  })
  return null
}

const PageLoadingBarSlot = styled.div`
  position: fixed;
  top: env(safe-area-inset-top, 0px);
  left: 0;
  right: 0;
  z-index: 10000;
  pointer-events: none;
`

const ContentArea = styled.div<{ $railed: boolean }>`
  ${({ $railed, theme }) =>
    $railed
      ? `
    margin-top: var(--app-top-bar-height, 52px);
    margin-left: var(--nav-rail-width, 232px);
    margin-right: var(--canvas-inset, 12px);
    margin-bottom: var(--canvas-inset, 12px);
    height: var(--canvas-height, calc(100vh - 64px));
    border-radius: var(--canvas-radius, 16px);
    border: 1px solid var(--canvas-border, ${theme.colors.border.default});
    background: ${theme.colors.background.primary};
    overflow-y: auto;
    overflow-x: hidden;
    transition: margin-left 0.22s cubic-bezier(0.4, 0, 0.2, 1);
  `
      : `
    min-height: 100vh;
  `}
  outline: none;

  @media (max-width: 640px) {
    margin-top: ${({ $railed }) => ($railed ? 'var(--app-top-bar-height, 52px)' : '0')};
    margin-left: 0;
    margin-right: 0;
    margin-bottom: 0;
    height: ${({ $railed }) =>
      $railed ? 'calc(100vh - var(--app-top-bar-height, 52px))' : '100vh'};
    border-radius: 0;
    border: none;
  }
`

/** 목록 사이드바가 있는 지면은 상세 칸으로, 없으면 콘텐츠 영역 전체로 포커스를 옮긴다 */
function skipToContent(clickEvent: React.MouseEvent<HTMLAnchorElement>) {
  clickEvent.preventDefault()
  const target = document.getElementById('main-content') ?? document.getElementById('app-content')
  target?.focus({ preventScroll: false })
}

const SkipLink = styled.a`
  position: fixed;
  top: 8px;
  left: 8px;
  z-index: 10000;
  padding: 10px 16px;
  border-radius: 8px;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 14px;
  font-weight: 600;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
  transform: translateY(-160%);
  transition: transform 0.12s;

  &:focus-visible {
    transform: none;
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`
