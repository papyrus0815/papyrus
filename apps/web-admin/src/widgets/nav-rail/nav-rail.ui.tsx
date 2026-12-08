/**
 * Google AI Studio (`aistudio.google.com`) 스타일 상단 글로벌 헤더 바 + 좌측 접이식 사이드바.
 *
 * 구조:
 * 1) TopHeaderBar (높이 52px, 고정 상단):
 *    - 좌측: 사이드바 접기/펼치기 아이콘 버튼 + Google AI Studio 톤의 `Papyrus AI Studio` 워드마크
 *    - 우측: 통합 검색 옴니박스(⌘K) + `+ 사료 리서치` 토널 알약 버튼 + 테마·사운드·알림·우상단 계정 아바타
 * 2) LeftSidebar (top: 52px ~ bottom: 0, 펼침 232px / 접힘 64px):
 *    - 핵심 메뉴(홈, 사료 리서치, 국가, 사건, 인물)
 *    - 접기/펼치기 가능한 아코디언 섹션(`정치 · 통치 기구`, `사회 · 경제 · 계보`)
 *    - 하단 접기/펼치기 토글 바
 */
import React, { useEffect, useMemo, useState } from 'react'

import {
  FiChevronDown,
  FiChevronRight,
  FiChevronsLeft,
  FiChevronsRight,
  FiCpu,
  FiHome,
  FiMenu,
  FiMoon,
  FiSearch,
  FiSun,
} from 'react-icons/fi'
import { useLocation, useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { useMediaQuery } from '@/shared/hooks/use-media-query.hook'
import { useThemeStore } from '@/shared/styles/theme.store'
import { Z_INDEX } from '@/shared/styles/z-index'
import { useCommandPaletteStore } from '@/widgets/command-palette'
import { IconButton } from '@/widgets/header/header-shared.ui'
import { NotificationBell } from '@/widgets/header/notification-bell.ui'
import { SoundSettings } from '@/widgets/header/sound-settings.ui'
import { useNavItems, type NavItemSpec } from '@/widgets/header/use-nav-items'
import { UserMenu } from '@/widgets/header/user-menu.ui'

import { RailButton } from './rail-button'

const SIDEBAR_COLLAPSED_KEY = 'papyrus:nav-sidebar-collapsed'
const EXPANDED_WIDTH = '232px'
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

/** Google AI Studio 4각 스파클 아이콘 */
function StudioSparkleIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="papyrus-studio-sparkle"
          x1="2"
          y1="2"
          x2="22"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4285f4" />
          <stop offset="55%" stopColor="#8ab4f8" />
          <stop offset="100%" stopColor="#a8c7fa" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.5C12.45 7.4 16.6 11.55 21.5 12C16.6 12.45 12.45 16.6 12 21.5C11.55 16.6 7.4 12.45 2.5 12C7.4 11.55 11.55 7.4 12 2.5Z"
        fill="url(#papyrus-studio-sparkle)"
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
      {/* 1. Google AI Studio 상단 글로벌 헤더 바 */}
      <TopHeaderBar role="banner">
        <HeaderLeft>
          <MenuToggleBtn
            type="button"
            aria-label={
              isMobile
                ? isMobileNavOpen
                  ? '메뉴 닫기'
                  : '메뉴 열기'
                : effectiveCollapsed
                  ? '사이드바 펼치기'
                  : '사이드바 접기'
            }
            title={
              effectiveCollapsed ? '사이드바 펼치기' : '사이드바 접기'
            }
            onClick={handleToggleSidebar}
          >
            <FiMenu size={19} />
          </MenuToggleBtn>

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
        </HeaderLeft>

        <HeaderCenter>
          <OmniboxSearchBtn
            type="button"
            onClick={() => {
              playClickSound()
              openCommandPalette()
            }}
          >
            <OmniboxLeft>
              <FiSearch size={15} />
              <span>국가, 사건, 인물, 조약 검색...</span>
            </OmniboxLeft>
            <OmniboxKbd>{isMac ? '⌘K' : 'Ctrl+K'}</OmniboxKbd>
          </OmniboxSearchBtn>
        </HeaderCenter>

        <HeaderRight>
          <StudioQuickPill
            type="button"
            $active={pathname.startsWith('/ai-copilot')}
            onClick={() => {
              playClickSound()
              navigate('/ai-copilot')
            }}
          >
            <FiCpu size={14} />
            <span>사료 리서치</span>
          </StudioQuickPill>

          <MobileSearchIconBtn
            type="button"
            aria-label="통합 검색"
            onClick={() => {
              playClickSound()
              openCommandPalette()
            }}
          >
            <FiSearch size={18} />
          </MobileSearchIconBtn>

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
            {mode === 'dark' ? <FiSun size={18} /> : <FiMoon size={18} />}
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

          <UserMenu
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
        </HeaderRight>
      </TopHeaderBar>

      {/* 모바일 서랍 배경 */}
      <MobileNavBackdrop
        aria-hidden="true"
        onClick={() => setIsMobileNavOpen(false)}
      />

      {/* 2. Google AI Studio 좌측 내비게이션 사이드바 */}
      <Sidebar
        aria-label="전역 내비게이션"
        $collapsed={effectiveCollapsed}
      >
        <NavScroll $collapsed={effectiveCollapsed}>
          <NavGroup>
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
          </NavGroup>

          <SectionRule $collapsed={effectiveCollapsed} />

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

        {!isMobile && (
          <BottomCollapseBar $collapsed={effectiveCollapsed}>
            <CollapseTextBtn
              type="button"
              onClick={handleToggleSidebar}
              aria-label={
                effectiveCollapsed ? '사이드바 펼치기' : '사이드바 접기'
              }
              title={
                effectiveCollapsed ? '사이드바 펼치기' : '사이드바 접기'
              }
            >
              {effectiveCollapsed ? (
                <FiChevronsRight size={17} />
              ) : (
                <>
                  <FiChevronsLeft size={16} />
                  <span>사이드바 접기</span>
                </>
              )}
            </CollapseTextBtn>
          </BottomCollapseBar>
        )}
      </Sidebar>
    </>
  )
})

const TopHeaderBar = styled.header`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: var(--app-top-bar-height, 52px);
  padding: 0 14px 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  z-index: ${Z_INDEX.NAV};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#131314' : '#f0f4f9'};

  ${IconButton} {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    color: ${({ theme }) => theme.colors.text.secondary};

    &:hover {
      background: ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(31, 31, 31, 0.07)'};
      color: ${({ theme }) => theme.colors.text.primary};
    }
  }
`

const HeaderLeft = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

const MenuToggleBtn = styled.button`
  width: 38px;
  height: 38px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(31, 31, 31, 0.07)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const BrandLockup = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 4px 8px 4px 4px;
  border: none;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover {
    opacity: 0.9;
  }
`

const BrandWordmark = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-size: 17.5px;
  letter-spacing: -0.02em;
  line-height: 1;

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 16px;
    font-weight: 400;
    color: ${({ theme }) => theme.colors.text.secondary};

    @media (max-width: 480px) {
      display: none;
    }
  }
`

const HeaderCenter = styled.div`
  flex: 1;
  max-width: 440px;
  display: flex;
  justify-content: center;
  min-width: 0;

  @media (max-width: 820px) {
    display: none;
  }
`

const OmniboxSearchBtn = styled.button`
  width: 100%;
  height: 36px;
  padding: 0 10px 0 14px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#2d2f31' : '#dce3ec'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1e1f20' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#282a2c' : '#ffffff'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#444746' : '#c4c7c5'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const OmniboxLeft = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const OmniboxKbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#2d2f31' : '#f0f4f9'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
`

const HeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

const StudioQuickPill = styled.button<{ $active?: boolean }>`
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? 'transparent'
        : theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.28)'
          : 'rgba(11, 87, 208, 0.22)'};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#a8c7fa'
        : '#0b57d0'
      : theme.mode === 'dark'
        ? 'rgba(168, 199, 250, 0.12)'
        : '#e1ecfe'};
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#062e6f'
        : '#ffffff'
      : theme.mode === 'dark'
        ? '#a8c7fa'
        : '#0b57d0'};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  margin-right: 4px;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? '#c2e7ff'
          : '#0842a0'
        : theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.2)'
          : '#d3e3fd'};
  }

  @media (max-width: 640px) {
    display: none;
  }
`

const MobileSearchIconBtn = styled(IconButton)`
  display: none;

  @media (max-width: 820px) {
    display: inline-flex;
  }
`

const Sidebar = styled.nav<{ $collapsed: boolean }>`
  position: fixed;
  top: var(--app-top-bar-height, 52px);
  left: 0;
  bottom: 0;
  width: var(--nav-rail-width, 232px);
  display: flex;
  flex-direction: column;
  padding: 4px ${({ $collapsed }) => ($collapsed ? '8px' : '12px')} 12px;
  gap: 6px;
  z-index: ${Z_INDEX.HEADER};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#131314' : '#f0f4f9'};
  transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1);

  @media (max-width: 640px) {
    top: var(--app-top-bar-height, 52px);
    width: 256px;
    padding: 10px 12px 16px;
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
  padding: 0 12px;
  border: none;
  border-radius: 8px;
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

const BottomCollapseBar = styled.div<{ $collapsed: boolean }>`
  padding-top: 6px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(31, 31, 31, 0.07)'};
  display: flex;
  justify-content: ${({ $collapsed }) =>
    $collapsed ? 'center' : 'flex-start'};
  flex-shrink: 0;
`

const CollapseTextBtn = styled.button`
  height: 34px;
  padding: 0 10px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(31, 31, 31, 0.06)'};
  }
`

const MobileNavBackdrop = styled.div`
  display: none;

  @media (max-width: 640px) {
    html[data-mobile-nav='open'] & {
      display: block;
      position: fixed;
      top: var(--app-top-bar-height, 52px);
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.44);
      z-index: ${Z_INDEX.MODAL_OVERLAY};
    }
  }
`
