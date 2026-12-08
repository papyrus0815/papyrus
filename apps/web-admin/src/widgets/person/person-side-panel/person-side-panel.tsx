/**
 * 인물 목록 + 우측 상세 드로어 (전 해상도 블러 백드롭 우측 슬라이드인 오버레이 포털).
 *
 * - 사건 목록(/events)의 CatalogDetailDrawer와 동일한 문법:
 *   본문(카드 격자·요약 벤토·생몰 연표)의 폭을 찌그러뜨리거나 재패킹하지 않고,
 *   document.body 포털 + 블러 백드롭 위로 우측에서 슬라이드인한다.
 * - 드로어가 열린 동안 전역 좌측 사이드바(NavRail)에 `inert`를 부여해 호버·클릭·포커스 누수를 차단한다.
 * - 패널 안에서 다른 인물 링크를 누르면 스택에 쌓아 같은 패널에서 전환('뒤로'로 복귀)하고,
 *   소속 국가 클릭 시 페이지를 이탈하지 않고 CountryInlineModal을 띄운다.
 * - 상단 HeroCard가 보이는 동안에는 헤더 제목 중복을 피하고, 스크롤해 HeroCard를 지나면 인물명을 표시한다.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useQuery } from '@tanstack/react-query'
import {
  FiArrowLeft,
  FiArrowUpRight,
  FiBookmark,
  FiChevronLeft,
  FiChevronRight,
  FiEdit2,
  FiX,
} from 'react-icons/fi'
import styled from 'styled-components'

import { personKeys } from '@/entities/person/query-keys'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { useBodyScrollLock } from '@/shared/hooks/use-body-scroll-lock.hook'
import { useFocusTrap } from '@/shared/hooks/use-focus-trap.hook'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { Z_INDEX } from '@/shared/styles/z-index'
import {
  CountryInlineModal,
  type CountryInlineModalTarget,
} from '@/widgets/country/country-inline-modal/country-inline-modal'
import { PersonDetailPanel } from '@/widgets/person/person-detail-panel/person-detail-panel'

const CLOSE_MS = 240

export interface PersonSplitViewProps {
  /** 패널에 띄울 인물. null이면 패널 닫힘. */
  personId: string | null
  onClose: () => void
  /** 헤더 '상세 페이지' — 지금 패널에 보이는 인물(스택 최상단)의 전용 상세로 이동 */
  onOpenDetail?: (id: string) => void
  /** 패널 안에서 링크로 다른 인물로 옮겨갔을 때 — '최근 본 인물' 기록 등 */
  onPersonShown?: (id: string) => void
  /** 패널 안 ✎ 편집 — id는 지금 보이는 인물 */
  onEdit?: (id: string) => void
  /** 현재 필터·정렬된 목록 인물 ID 순서 — 제공 시 헤더에 이전/다음 스테퍼 표시 */
  orderedPersonIds?: string[]
  /** 스테퍼(이전/다음)로 목록 내 다른 인물 선택 시 호출 */
  onSelectPerson?: (id: string) => void
  /** 고정(핀)된 인물 ID 집합 — 제공 시 드로어 헤더에서 바로 고정 토글 지원 */
  pinnedIds?: ReadonlySet<string>
  onTogglePin?: (id: string) => void
  /** 외부 모달(수정 모달 등)이 드로어 위에 열려 있을 때 포커스 트랩 및 단축키 일시 중지 */
  suspendFocusTrap?: boolean
  /** 목록 지면 */
  children: ReactNode
}

export function PersonSplitView({
  personId,
  onClose,
  onOpenDetail,
  onPersonShown,
  onEdit,
  orderedPersonIds,
  onSelectPerson,
  pinnedIds,
  onTogglePin,
  suspendFocusTrap = false,
  children,
}: PersonSplitViewProps) {
  const open = personId != null

  // 닫힘 전환이 끝날 때까지 마운트 유지 + 그동안 보여줄 마지막 인물
  const [mounted, setMounted] = useState(open)
  const [lastPersonId, setLastPersonId] = useState(personId)
  if (personId != null && personId !== lastPersonId) setLastPersonId(personId)
  useEffect(() => {
    if (open) {
      setMounted(true)
      return
    }
    const timer = window.setTimeout(() => setMounted(false), CLOSE_MS)
    return () => window.clearTimeout(timer)
  }, [open])

  return (
    <ListHost>
      <ListColumn>{children}</ListColumn>
      {mounted && lastPersonId && (
        <PersonSidePanel
          open={open}
          personId={lastPersonId}
          onClose={onClose}
          onOpenDetail={onOpenDetail}
          onPersonShown={onPersonShown}
          onEdit={onEdit}
          orderedPersonIds={orderedPersonIds}
          onSelectPerson={onSelectPerson}
          pinnedIds={pinnedIds}
          onTogglePin={onTogglePin}
          suspendFocusTrap={suspendFocusTrap}
        />
      )}
    </ListHost>
  )
}

interface PersonSidePanelProps {
  open: boolean
  personId: string
  onClose: () => void
  onOpenDetail?: (id: string) => void
  onPersonShown?: (id: string) => void
  onEdit?: (id: string) => void
  orderedPersonIds?: string[]
  onSelectPerson?: (id: string) => void
  pinnedIds?: ReadonlySet<string>
  onTogglePin?: (id: string) => void
  suspendFocusTrap?: boolean
}

function PersonSidePanel({
  open,
  personId,
  onClose,
  onOpenDetail,
  onPersonShown,
  onEdit,
  orderedPersonIds,
  onSelectPerson,
  pinnedIds,
  onTogglePin,
  suspendFocusTrap = false,
}: PersonSidePanelProps) {
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    if (!open) {
      setEntered(false)
      return
    }
    const frame = window.requestAnimationFrame(() => setEntered(true))
    return () => window.cancelAnimationFrame(frame)
  }, [open])
  const shown = open && entered

  /** 패널 안 인물 링크 스택 — 목록에서 다른 인물을 고르면 초기화 */
  const [stack, setStack] = useState<string[]>([])
  useEffect(() => {
    setStack([])
  }, [personId])
  const activeId = stack[stack.length - 1] ?? personId

  const [modalCountry, setModalCountry] =
    useState<CountryInlineModalTarget | null>(null)
  const [scrolledPastHero, setScrolledPastHero] = useState(false)

  useEffect(() => {
    if (!open) setModalCountry(null)
  }, [open])

  const { data: activePerson } = useQuery({
    queryKey: personKeys.detailFull(activeId),
    queryFn: () => getPersonDetailById(activeId),
    enabled: !!activeId,
  })
  const titleName = activePerson ? getPersonDisplayName(activePerson) : ''

  const goBack = () => {
    setStack((prev) => {
      if (prev.length === 0) return prev
      const next = prev.slice(0, -1)
      const nextActiveId = next[next.length - 1] ?? personId
      onPersonShown?.(nextActiveId)
      return next
    })
  }
  const pushPerson = (id: string) => {
    if (!id || id === activeId) return
    if (id === personId) {
      setStack([])
      onPersonShown?.(id)
      return
    }
    setStack((prev) => {
      const existingIdx = prev.indexOf(id)
      if (existingIdx !== -1) {
        return prev.slice(0, existingIdx + 1)
      }
      const next = [...prev, id]
      return next.length > 12 ? next.slice(next.length - 12) : next
    })
    onPersonShown?.(id)
  }

  const hostRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const overlaySuspended = suspendFocusTrap || modalCountry !== null
  const trapActive = open && !overlaySuspended
  useFocusTrap(hostRef, trapActive)
  useBodyScrollLock(open)

  // 드로어가 열린 동안 전역 좌측 내비게이션 사이드바(NavRail)의 호버·클릭·포커스 활성화 차단
  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const globalNav = document.querySelector<HTMLElement>(
      'nav[aria-label="전역 내비게이션"]',
    )
    if (!globalNav) return
    globalNav.setAttribute('inert', '')
    return () => {
      globalNav.removeAttribute('inert')
    }
  }, [open])

  // 인물이 바뀌면 패널 스크롤을 맨 위로 리셋하고 중복 타이틀 숨김 상태로 복귀
  useEffect(() => {
    setScrolledPastHero(false)
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [activeId])

  const currentIndex =
    orderedPersonIds && activeId ? orderedPersonIds.indexOf(activeId) : -1
  const hasStepper =
    currentIndex >= 0 &&
    !!orderedPersonIds &&
    orderedPersonIds.length > 1 &&
    !!onSelectPerson
  const prevPersonId =
    hasStepper && currentIndex > 0 ? orderedPersonIds![currentIndex - 1] : null
  const nextPersonId =
    hasStepper && currentIndex < orderedPersonIds!.length - 1
      ? orderedPersonIds![currentIndex + 1]
      : null

  // Esc 및 [ / ] · Alt+↑/↓ 이전·다음 인물 단축키
  useEffect(() => {
    if (!open || overlaySuspended) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey) {
        return
      }
      const target = event.target as HTMLElement | null
      const isTyping =
        target != null &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

      if (!isTyping && onSelectPerson) {
        if (
          ((!event.altKey && event.key === '[') ||
            (event.altKey && event.key === 'ArrowUp')) &&
          prevPersonId
        ) {
          event.preventDefault()
          onSelectPerson(prevPersonId)
          return
        }
        if (
          ((!event.altKey && event.key === ']') ||
            (event.altKey && event.key === 'ArrowDown')) &&
          nextPersonId
        ) {
          event.preventDefault()
          onSelectPerson(nextPersonId)
          return
        }
      }

      if (event.altKey || event.key !== 'Escape') return
      event.preventDefault()
      if (stack.length > 0) {
        const next = stack.slice(0, -1)
        const nextActiveId = next[next.length - 1] ?? personId
        setStack(next)
        onPersonShown?.(nextActiveId)
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    open,
    overlaySuspended,
    stack,
    personId,
    prevPersonId,
    nextPersonId,
    onSelectPerson,
    onPersonShown,
    onClose,
  ])

  const isActivePinned = Boolean(pinnedIds && activeId && pinnedIds.has(activeId))

  const drawerNodes = (
    <>
      <Backdrop $open={shown} onClick={onClose} aria-hidden="true" />
      <PanelHost
        ref={hostRef}
        $open={shown}
        role="dialog"
        aria-modal={open ? true : undefined}
        aria-label={`인물 상세: ${titleName || '선택된 인물'}`}
      >
        <PanelHeader>
          {stack.length > 0 && (
            <IconButton type="button" onClick={goBack} aria-label="이전 인물로">
              <FiArrowLeft size={17} aria-hidden />
            </IconButton>
          )}
          <PanelTitle
            $muted={!scrolledPastHero}
            title={scrolledPastHero ? titleName : undefined}
          >
            {scrolledPastHero
              ? titleName || '인물'
              : stack.length > 0
                ? `연결 인물 (${stack.length}단계)`
                : '인물 요약'}
          </PanelTitle>
          {hasStepper && onSelectPerson && (
            <NavStepper role="group" aria-label="목록 내 인물 이동">
              <StepButton
                type="button"
                disabled={!prevPersonId}
                onClick={() => prevPersonId && onSelectPerson(prevPersonId)}
                aria-label="이전 인물"
                title="이전 인물 ([ 또는 Alt+↑)"
              >
                <FiChevronLeft size={15} aria-hidden />
              </StepButton>
              <StepCounter aria-live="polite">
                {(currentIndex + 1).toLocaleString()} /{' '}
                {orderedPersonIds!.length.toLocaleString()}
              </StepCounter>
              <StepButton
                type="button"
                disabled={!nextPersonId}
                onClick={() => nextPersonId && onSelectPerson(nextPersonId)}
                aria-label="다음 인물"
                title="다음 인물 (] 또는 Alt+↓)"
              >
                <FiChevronRight size={15} aria-hidden />
              </StepButton>
            </NavStepper>
          )}
          {onTogglePin && activeId && (
            <PinIconButton
              type="button"
              $active={isActivePinned}
              aria-pressed={isActivePinned}
              aria-label={isActivePinned ? '고정 해제' : '상단에 고정'}
              title={isActivePinned ? '고정 해제' : '상단에 고정'}
              onClick={() => onTogglePin(activeId)}
            >
              <FiBookmark
                size={15}
                fill={isActivePinned ? 'currentColor' : 'none'}
                aria-hidden
              />
            </PinIconButton>
          )}
          {onEdit && (
            <OpenDetailButton type="button" onClick={() => onEdit(activeId)}>
              <FiEdit2 size={13} aria-hidden />
              수정
            </OpenDetailButton>
          )}
          {onOpenDetail && (
            <OpenDetailButton type="button" onClick={() => onOpenDetail(activeId)}>
              상세 페이지
              <FiArrowUpRight size={15} aria-hidden />
            </OpenDetailButton>
          )}
          <IconButton
            type="button"
            onClick={onClose}
            aria-label="패널 닫기"
            title="닫기 (Esc)"
          >
            <FiX size={18} aria-hidden />
          </IconButton>
        </PanelHeader>
        <PanelScroll
          ref={scrollRef}
          key={activeId}
          onScroll={(scrollEvent) => {
            const nextPast = scrollEvent.currentTarget.scrollTop > 88
            setScrolledPastHero((previous) =>
              previous === nextPast ? previous : nextPast,
            )
          }}
        >
          <PersonDetailPanel
            personId={activeId}
            onClose={onClose}
            onEdit={(id) => onEdit?.(id)}
            hideHeaderActions
            embedInModal
            onLinkedPersonClick={pushPerson}
            onOpenCountryModal={setModalCountry}
          />
        </PanelScroll>
      </PanelHost>

      <CountryInlineModal
        target={modalCountry}
        onClose={() => setModalCountry(null)}
        onSwitch={setModalCountry}
      />
    </>
  )

  if (typeof document === 'undefined') {
    return drawerNodes
  }

  return createPortal(drawerNodes, document.body)
}

const ListHost = styled.div`
  width: 100%;
  min-height: 100%;
`

const ListColumn = styled.div`
  min-width: 0;
  width: 100%;
`

const PanelHost = styled.div<{ $open: boolean }>`
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  position: fixed;
  top: var(--header-height, 0px);
  right: 0;
  bottom: 0;
  width: clamp(480px, 38vw, 660px);
  z-index: ${Z_INDEX.DRAWER_CONTENT};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border-left: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#e5e5e5')};
  box-shadow: ${({ $open, theme }) =>
    $open
      ? theme.mode === 'dark'
        ? '-16px 0 48px rgba(0, 0, 0, 0.55)'
        : '-16px 0 40px rgba(15, 23, 42, 0.16)'
      : 'none'};
  transform: translateX(${({ $open }) => ($open ? '0' : '100%')});
  transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: ${({ $open }) => ($open ? 'auto' : 'none')};
  overscroll-behavior: contain;

  @media (max-width: 1200px) {
    width: min(480px, 92vw);
  }

  @media (max-width: 640px) {
    width: 100vw;
    width: 100dvw;
    border-left: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const Backdrop = styled.div<{ $open: boolean }>`
  display: block;
  position: fixed;
  inset: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(0, 0, 0, 0.52)'
      : 'rgba(15, 23, 42, 0.28)'};
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  opacity: ${({ $open }) => ($open ? 1 : 0)};
  pointer-events: ${({ $open }) => ($open ? 'auto' : 'none')};
  transition: opacity 0.22s ease;
  overscroll-behavior: contain;
  z-index: ${Z_INDEX.DRAWER_OVERLAY};

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-height: 44px;
  padding: 6px 12px 6px 20px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const PanelTitle = styled.h2<{ $muted?: boolean }>`
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: ${({ $muted }) => ($muted ? '12.5px' : '14.5px')};
  font-weight: ${({ $muted }) => ($muted ? 600 : 700)};
  letter-spacing: -0.01em;
  color: ${({ $muted, theme }) =>
    $muted ? theme.colors.text.tertiary : theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.16s ease;
`

const NavStepper = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  height: 28px;
  padding: 0 2px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#fafafa')};
`

const StepButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#efefef')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
`

const StepCounter = styled.span`
  padding: 0 4px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  user-select: none;
`

const IconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f2f2f2')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 2px;
  }
`

const PinIconButton = styled(IconButton)<{ $active: boolean }>`
  color: ${({ $active, theme }) =>
    $active ? '#f59e0b' : theme.colors.text.secondary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.14)'
        : 'rgba(245, 158, 11, 0.10)'
      : 'transparent'};

  &:hover {
    color: ${({ $active, theme }) =>
      $active ? '#d97706' : theme.colors.text.primary};
    background: ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.22)'
          : 'rgba(245, 158, 11, 0.16)'
        : theme.mode === 'dark'
          ? '#262626'
          : '#f2f2f2'};
  }
`

const OpenDetailButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  height: 28px;
  padding: 0 10px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#282828' : '#f5f5f5')};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 2px;
  }
`

const PanelScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 20px 32px;

  @media (prefers-reduced-motion: no-preference) {
    animation: personPanelSwapIn 0.18s ease;
  }
  @keyframes personPanelSwapIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
`
