/**
 * 최신 Google AI Studio (`aistudio.google.com`) 스타일 풀높이(top: 0 ~ bottom: 0) 좌측 접이식 사이드바.
 *
 * - 상단 글로벌 헤더 바가 없으며, 좌측 사이드바가 화면 최상단부터 최하단까지 이어진다.
 * - 사이드바 상단: 좌측 `Papyrus AI Studio` 워드마크 + 우측 사이드바 접기/펼치기 아이콘 버튼(`[◧]`)
 * - 사이드바 중앙: `홈`, `사료 리서치`, `통합 검색(⌘K)` 및 아코디언 도메인 섹션
 * - 사이드바 하단: 테마 · 사운드 · 알림 유틸리티 및 계정 프로필
 */
import React, { useEffect, useMemo, useState } from 'react'

import {
  FiCheckSquare,
  FiChevronDown,
  FiChevronRight,
  FiCpu,
  FiHome,
  FiMenu,
  FiMoon,
  FiSearch,
  FiSidebar,
  FiSun,
} from 'react-icons/fi'
import { useLocation, useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { useMediaQuery } from '@/shared/hooks/use-media-query.hook'
import { useThemeStore } from '@/shared/styles/theme.store'
import { Z_INDEX } from '@/shared/styles/z-index'
import { useCommandPaletteStore } from '@/widgets/command-palette'
import { DropdownPanel, IconButton } from '@/widgets/header/header-shared.ui'
import { NotificationBell } from '@/widgets/header/notification-bell.ui'
import { SoundSettings } from '@/widgets/header/sound-settings.ui'
import { useNavItems, type NavItemSpec } from '@/widgets/header/use-nav-items'
import { UserMenu } from '@/widgets/header/user-menu.ui'

import { RailButton } from './rail-button'

const SIDEBAR_COLLAPSED_KEY = 'papyrus:nav-sidebar-collapsed'
const EXPANDED_WIDTH = '236px'
const COLLAPSED_WIDTH = '64px'

const PRIMARY_NAV_KEYS = new Set([
  'countries',
  'events',
  'dashboard-person',
])

const POLITY_GROUP_KEYS = new Set([
  'government',
  'dashboard-legislature',
  'heads-of-state',
  'heads-of-state-atlas',
  'political-parties',
  'dashboard-military',
  'weapons',
  'organizations',
  'treaties',
])

const detectIsMac = (): boolean => {
  if (typeof navigator === 'undefined') return false
  const uaData = (
    navigator as Navigator & { userAgentData?: { platform?: string } }
  ).userAgentData
  const source = uaData?.platform || navigator.userAgent
  return /Mac/i.test(source)
}

function StudioSparkleIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.5C12.45 7.4 16.6 11.55 21.5 12C16.6 12.45 12.45 16.6 12 21.5C11.55 16.6 7.4 12.45 2.5 12C7.4 11.55 11.55 7.4 12 2.5Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function NavRail() {
  const { pathname } = useLocation()
  return <NavRailBody pathname={pathname} />
}

const NavRailBody = React.memo(function NavRailBody({
  pathname,
}: {
  pathname: string
}) {
  const navigate = useNavigate()
  const { mode, toggleTheme } = useThemeStore()
  const openCommandPalette = useCommandPaletteStore(
    (state) => state.openPalette,
  )
  const playClickSound = useClickSound()
  const isMac = useMemo(detectIsMac, [])
  const isMobile = useMediaQuery('(max-width: 640px)')
  const items = useNavItems(pathname)

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
    } catch {
      return false
    }
  })

  const [polityOpen, setPolityOpen] = useState(true)
  const [societyOpen, setSocietyOpen] = useState(true)

  const [isBellOpen, setIsBellOpen] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isUserOpen, setIsUserOpen] = useState(false)
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    if (isMobile) {
      root.style.setProperty('--nav-rail-width', '0px')
      return
    }
    root.style.setProperty(
      '--nav-rail-width',
      isCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH,
    )
  }, [isCollapsed, isMobile])

  const handleToggleSidebar = () => {
    playClickSound()
    if (isMobile) {
      setIsMobileNavOpen((prev) => !prev)
      return
    }
    setIsCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  useEffect(() => {
    const root = document.documentElement
    if (isMobileNavOpen) root.dataset.mobileNav = 'open'
    else delete root.dataset.mobileNav
    if (!isMobileNavOpen) return
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') setIsMobileNavOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMobileNavOpen])

  useEffect(() => {
    setIsMobileNavOpen(false)
  }, [pathname])

  const effectiveCollapsed = isMobile ? false : isCollapsed

  const { primaryItems, polityItems, societyItems } = useMemo(() => {
    const primary: NavItemSpec[] = []
    const polity: NavItemSpec[] = []
    const society: NavItemSpec[] = []

    for (const item of items) {
      if (PRIMARY_NAV_KEYS.has(item.key)) {
        primary.push(item)
      } else if (POLITY_GROUP_KEYS.has(item.key)) {
        polity.push(item)
      } else {
        society.push(item)
      }
    }
    return {
      primaryItems: primary,
      polityItems: polity,
      societyItems: society,
    }
  }, [items])

  return (
    <>
      <MobileNavToggle
        type="button"
        aria-label="메뉴 열기"
        aria-expanded={isMobileNavOpen}
        onClick={() => {
          playClickSound()
          setIsMobileNavOpen(true)
        }}
      >
        <FiMenu size={20} />
      </MobileNavToggle>

      <MobileNavBackdrop
        aria-hidden="true"
        onClick={() => setIsMobileNavOpen(false)}
      />

      <Sidebar
        aria-label="전역 내비게이션"
        $collapsed={effectiveCollapsed}
      >
        {/* 1. 사이드바 상단 브랜드 워드마크 + 우측 접기/펼치기 토글 (AI Studio 정본 배치) */}
        <SidebarTopRow $collapsed={effectiveCollapsed}>
          {!effectiveCollapsed && (
            <BrandLockup
              type="button"
              onClick={() => {
                playClickSound()
                navigate('/')
              }}
            >
              <StudioSparkleIcon />
              <BrandWordmark>
                <strong>Papyrus</strong>
                <span>AI Studio</span>
              </BrandWordmark>
            </BrandLockup>
          )}

          <CollapseToggleBtn
            type="button"
            aria-label={
              effectiveCollapsed ? '사이드바 펼치기' : '사이드바 접기'
            }
            title={
              effectiveCollapsed ? '사이드바 펼치기' : '사이드바 접기'
            }
            onClick={handleToggleSidebar}
          >
            <FiSidebar size={17} />
          </CollapseToggleBtn>
        </SidebarTopRow>

        {/* 2. 상단 워크스페이스 진입 & 통합 검색 */}
        <TopGroup>
          <RailButton
            label="홈"
            collapsed={effectiveCollapsed}
            active={pathname === '/'}
            icon={<FiHome size={17} />}
            onClick={() => {
              playClickSound()
              navigate('/')
            }}
          />

          <RailButton
            label="사료 리서치"
            collapsed={effectiveCollapsed}
            active={pathname.startsWith('/ai-copilot')}
            icon={<FiCpu size={17} />}
            onClick={() => {
              playClickSound()
              navigate('/ai-copilot')
            }}
          />

          <RailButton
            label="작업 게시판"
            collapsed={effectiveCollapsed}
            active={pathname.startsWith('/dev-worklog')}
            icon={<FiCheckSquare size={17} />}
            onClick={() => {
              playClickSound()
              navigate('/dev-worklog')
            }}
          />

          <RailButton
            label="통합 검색"
            collapsed={effectiveCollapsed}
            icon={<FiSearch size={17} />}
            trailing={<ShortcutKbd>{isMac ? '⌘K' : 'Ctrl+K'}</ShortcutKbd>}
            onClick={() => {
              playClickSound()
              openCommandPalette()
            }}
          />
        </TopGroup>

        <SectionRule $collapsed={effectiveCollapsed} />

        {/* 3. 도메인 내비게이션 스크롤 영역 */}
        <NavScroll $collapsed={effectiveCollapsed}>
          <NavGroup>
            {!effectiveCollapsed && (
              <StaticGroupLabel>핵심 아카이브</StaticGroupLabel>
            )}
            {primaryItems.map((item) => (
              <RailButton
                key={item.key}
                label={item.label}
                icon={item.icon}
                collapsed={effectiveCollapsed}
                active={item.active}
                onClick={item.onClick}
              />
            ))}
          </NavGroup>

          <NavGroup>
            {effectiveCollapsed ? (
              <SectionRule $collapsed />
            ) : (
              <AccordionGroupBtn
                type="button"
                aria-expanded={polityOpen}
                onClick={() => setPolityOpen((prev) => !prev)}
              >
                <span>정치 · 통치 기구</span>
                {polityOpen ? (
                  <FiChevronDown size={13} />
                ) : (
                  <FiChevronRight size={13} />
                )}
              </AccordionGroupBtn>
            )}
            {(effectiveCollapsed || polityOpen) &&
              polityItems.map((item) => (
                <RailButton
                  key={item.key}
                  label={item.label}
                  icon={item.icon}
                  collapsed={effectiveCollapsed}
                  active={item.active}
                  onClick={item.onClick}
                />
              ))}
          </NavGroup>

          <NavGroup>
            {effectiveCollapsed ? (
              <SectionRule $collapsed />
            ) : (
              <AccordionGroupBtn
                type="button"
                aria-expanded={societyOpen}
                onClick={() => setSocietyOpen((prev) => !prev)}
              >
                <span>사회 · 경제 · 계보</span>
                {societyOpen ? (
                  <FiChevronDown size={13} />
                ) : (
                  <FiChevronRight size={13} />
                )}
              </AccordionGroupBtn>
            )}
            {(effectiveCollapsed || societyOpen) &&
              societyItems.map((item) => (
                <RailButton
                  key={item.key}
                  label={item.label}
                  icon={item.icon}
                  collapsed={effectiveCollapsed}
                  active={item.active}
                  onClick={item.onClick}
                />
              ))}
          </NavGroup>
        </NavScroll>

        {/* 4. 사이드바 하단 설정 · 알림 · 계정 푸터 */}
        <SidebarFooter $collapsed={effectiveCollapsed}>
          <UtilityRow $collapsed={effectiveCollapsed}>
            <IconButton
              type="button"
              aria-label={
                mode === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'
              }
              title={
                mode === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'
              }
              onClick={() => {
                playClickSound()
                toggleTheme()
              }}
            >
              {mode === 'dark' ? <FiSun size={17} /> : <FiMoon size={17} />}
            </IconButton>

            <SoundSettings
              isOpen={isSettingsOpen}
              onToggle={() => {
                setIsBellOpen(false)
                setIsUserOpen(false)
                setIsSettingsOpen((prev) => !prev)
              }}
              onClose={() => setIsSettingsOpen(false)}
              playClickSound={playClickSound}
            />

            <NotificationBell
              isOpen={isBellOpen}
              onToggle={() => {
                setIsSettingsOpen(false)
                setIsUserOpen(false)
                setIsBellOpen((prev) => !prev)
              }}
              onClose={() => setIsBellOpen(false)}
              playClickSound={playClickSound}
            />
          </UtilityRow>

          <AccountSlot $collapsed={effectiveCollapsed}>
            <UserMenu
              compact
              variant={effectiveCollapsed ? 'icon' : 'panel'}
              isOpen={isUserOpen}
              onToggle={() => {
                setIsBellOpen(false)
                setIsSettingsOpen(false)
                setIsUserOpen((prev) => !prev)
              }}
              onClose={() => setIsUserOpen(false)}
              onOpenSettings={() => setIsSettingsOpen(true)}
              playClickSound={playClickSound}
            />
          </AccountSlot>
        </SidebarFooter>
      </Sidebar>
    </>
  )
})

const Sidebar = styled.nav<{ $collapsed: boolean }>`
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: var(--nav-rail-width, 236px);
  display: flex;
  flex-direction: column;
  padding: 0 ${({ $collapsed }) => ($collapsed ? '8px' : '10px')} 10px;
  gap: 6px;
  z-index: ${Z_INDEX.HEADER};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#141414' : '#fcfcfc'};
  border-right: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1);

  /* 하단 푸터 드롭다운은 위·오른쪽 방향으로 펼쳐 뷰포트 밖 잘림 방지 */
  ${DropdownPanel} {
    top: auto;
    bottom: calc(100% + 8px);
    right: auto;
    left: 0;
    transform-origin: left bottom;
  }

  ${IconButton} {
    width: 32px;
    height: 32px;
    border-radius: 6px;
    color: ${({ theme }) => theme.colors.text.secondary};

    &:hover {
      background: ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.07)'
          : 'rgba(0, 0, 0, 0.055)'};
      color: ${({ theme }) => theme.colors.text.primary};
    }
  }

  @media (max-width: 640px) {
    width: 256px;
    padding: 0 10px 14px;
    transform: translateX(-100%);
    transition: transform 0.22s cubic-bezier(0.4, 0, 0.2, 1);
    z-index: ${Z_INDEX.MODAL_OVERLAY + 1};
    border-right: 1px solid ${({ theme }) => theme.colors.border.default};

    html[data-mobile-nav='open'] & {
      transform: translateX(0);
      box-shadow: 12px 0 36px rgba(0, 0, 0, 0.32);
    }
  }
`

const SidebarTopRow = styled.div<{ $collapsed: boolean }>`
  height: 42px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: ${({ $collapsed }) =>
    $collapsed ? 'center' : 'space-between'};
  margin: 0 ${({ $collapsed }) => ($collapsed ? '-8px' : '-10px')} 4px;
  padding: ${({ $collapsed }) => ($collapsed ? '0' : '0 8px 0 14px')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  flex-shrink: 0;
`

const BrandLockup = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
  border: none;
  background: transparent;
  cursor: pointer;
  min-width: 0;
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover {
    opacity: 0.9;
  }
`

const BrandWordmark = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 16.5px;
  letter-spacing: -0.02em;
  line-height: 1;
  white-space: nowrap;

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 15px;
    font-weight: 400;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const CollapseToggleBtn = styled.button`
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(0, 0, 0, 0.055)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const TopGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  flex-shrink: 0;
`

const ShortcutKbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border-radius: 6px;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(31, 31, 31, 0.06)'};
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const NavScroll = styled.div<{ $collapsed: boolean }>`
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: ${({ $collapsed }) => ($collapsed ? 'center' : 'stretch')};
  gap: 8px;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;

  &:hover {
    scrollbar-color: ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.18)'
          : 'rgba(0, 0, 0, 0.16)'}
      transparent;
  }

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: transparent;
  }

  &:hover::-webkit-scrollbar-thumb {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.18)'
        : 'rgba(0, 0, 0, 0.16)'};
  }
`

const NavGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
`

const StaticGroupLabel = styled.div`
  padding: 4px 12px 3px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.tertiary};
  user-select: none;
`

const AccordionGroupBtn = styled.button`
  width: 100%;
  height: 28px;
  padding: 0 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  user-select: none;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(31, 31, 31, 0.04)'};
  }
`

const SectionRule = styled.div<{ $collapsed?: boolean }>`
  width: ${({ $collapsed }) => ($collapsed ? '28px' : 'calc(100% - 16px)')};
  height: 1px;
  margin: 2px auto;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(31, 31, 31, 0.08)'};
  flex-shrink: 0;
`

const SidebarFooter = styled.div<{ $collapsed: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: ${({ $collapsed }) => ($collapsed ? 'center' : 'stretch')};
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(31, 31, 31, 0.08)'};
  flex-shrink: 0;
`

const UtilityRow = styled.div<{ $collapsed: boolean }>`
  display: flex;
  flex-direction: ${({ $collapsed }) => ($collapsed ? 'column' : 'row')};
  align-items: center;
  justify-content: ${({ $collapsed }) =>
    $collapsed ? 'center' : 'flex-start'};
  gap: 4px;
  padding: ${({ $collapsed }) => ($collapsed ? '0' : '0 4px')};
`

const AccountSlot = styled.div<{ $collapsed: boolean }>`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: ${({ $collapsed }) => ($collapsed ? 'center' : 'stretch')};
  container: user-panel / inline-size;
`

const MobileNavToggle = styled.button`
  display: none;

  @media (max-width: 640px) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: fixed;
    left: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    width: 44px;
    height: 44px;
    border-radius: 8px;
    border: 1px solid ${({ theme }) => theme.colors.border.default};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24);
    z-index: ${Z_INDEX.HEADER};
    cursor: pointer;

    html[data-mobile-nav='open'] & {
      display: none;
    }
  }
`

const MobileNavBackdrop = styled.div`
  display: none;

  @media (max-width: 640px) {
    html[data-mobile-nav='open'] & {
      display: block;
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.44);
      z-index: ${Z_INDEX.MODAL_OVERLAY};
    }
  }
`
