/**
 * 인물 목록 + 우측 상세 패널 분할 — 사건 목록(/events)의 CatalogSplit·CatalogDetailDrawer와 같은 문법.
 *
 * - >1200px: 목록 | 패널 2열 그리드. 패널은 스크롤 컨테이너(ContentShell DetailPane) 안에서
 *   sticky로 붙어 목록을 내려도 제자리에 있고, 자기 안에서만 스크롤한다.
 * - ≤1200px: 우측에서 미끄러져 들어오는 fixed drawer + backdrop(dialog·포커스 트랩·Esc).
 *
 * 패널 안에서 다른 인물 링크를 누르면 스택에 쌓아 같은 패널에서 전환한다('뒤로'로 복귀) —
 * 예전 PersonInlineModal과 같은 동작.
 *
 * 인물 미선택이면 패널을 **아예 그리지 않아** 목록이 전폭을 쓴다. 닫힘 전환(0.24s)을 재생하려고
 * 닫힌 뒤 잠깐 더 마운트해 두고, 그동안은 마지막 인물을 붙들어 둔다.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  FiArrowLeft,
  FiArrowUpRight,
  FiChevronLeft,
  FiChevronRight,
  FiEdit2,
  FiX,
} from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { personKeys } from '@/entities/person/query-keys'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { useBodyScrollLock } from '@/shared/hooks/use-body-scroll-lock.hook'
import { useFocusTrap } from '@/shared/hooks/use-focus-trap.hook'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { Z_INDEX } from '@/shared/styles/z-index'
import { PersonDetailPanel } from '@/widgets/person/person-detail-panel/person-detail-panel'

/** 이 폭 이하에서는 drawer — 사건 목록과 같은 분기점 */
const DRAWER_QUERY = '(max-width: 1200px)'
const CLOSE_MS = 240

export interface PersonSplitViewProps {
  /** 패널에 띄울 인물. null이면 패널 닫힘(목록 전폭). */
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
    <SplitGrid $hasPanel={mounted}>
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
        />
      )}
    </SplitGrid>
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
}: PersonSidePanelProps) {
  // 첫 프레임은 닫힌 모양으로 그리고 다음 프레임에 연다 — 그래야 여는 전환이 재생된다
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

  const [isDrawer, setIsDrawer] = useState(false)
  useEffect(() => {
    const mql = window.matchMedia(DRAWER_QUERY)
    const update = () => setIsDrawer(mql.matches)
    update()
    mql.addEventListener('change', update)
    return () => mql.removeEventListener('change', update)
  }, [])

  /** 패널 안 인물 링크 스택 — 목록에서 다른 인물을 고르면 초기화 */
  const [stack, setStack] = useState<string[]>([])
  useEffect(() => {
    setStack([])
  }, [personId])
  const activeId = stack[stack.length - 1] ?? personId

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
  const drawerActive = isDrawer && open
  useFocusTrap(hostRef, drawerActive)
  useBodyScrollLock(drawerActive)

  // 인물이 바뀌면 패널 스크롤을 맨 위로
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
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

  // Esc 및 [ / ] 이전·다음 인물 단축키
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      const target = event.target as HTMLElement | null
      const isTyping =
        target != null &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

      if (!isTyping && onSelectPerson) {
        if (event.key === '[' && prevPersonId) {
          event.preventDefault()
          onSelectPerson(prevPersonId)
          return
        }
        if (event.key === ']' && nextPersonId) {
          event.preventDefault()
          onSelectPerson(nextPersonId)
          return
        }
      }

      if (event.key !== 'Escape') return
      const inside = hostRef.current?.contains(document.activeElement) ?? false
      if (!isDrawer && !inside) return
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
    isDrawer,
    stack,
    personId,
    prevPersonId,
    nextPersonId,
    onSelectPerson,
    onPersonShown,
    onClose,
  ])

  return (
    <>
      <Backdrop $open={shown} onClick={onClose} aria-hidden="true" />
      <PanelHost
        ref={hostRef}
        $open={shown}
        role={isDrawer ? 'dialog' : 'region'}
        aria-modal={drawerActive ? true : undefined}
        aria-label={`인물 상세: ${titleName || '선택된 인물'}`}
      >
        <PanelHeader>
          {stack.length > 0 && (
            <IconButton type="button" onClick={goBack} aria-label="이전 인물로">
              <FiArrowLeft size={18} aria-hidden />
            </IconButton>
          )}
          <PanelTitle title={titleName}>{titleName || '인물'}</PanelTitle>
          {hasStepper && onSelectPerson && (
            <NavStepper role="group" aria-label="목록 내 인물 이동">
              <StepButton
                type="button"
                disabled={!prevPersonId}
                onClick={() => prevPersonId && onSelectPerson(prevPersonId)}
                aria-label="이전 인물"
                title="이전 인물 (단축키 [)"
              >
                <FiChevronLeft size={15} aria-hidden />
              </StepButton>
              <StepCounter aria-live="polite">
                {currentIndex + 1} / {orderedPersonIds!.length}
              </StepCounter>
              <StepButton
                type="button"
                disabled={!nextPersonId}
                onClick={() => nextPersonId && onSelectPerson(nextPersonId)}
                aria-label="다음 인물"
                title="다음 인물 (단축키 ])"
              >
                <FiChevronRight size={15} aria-hidden />
              </StepButton>
            </NavStepper>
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
          <IconButton type="button" onClick={onClose} aria-label="패널 닫기">
            <FiX size={18} aria-hidden />
          </IconButton>
        </PanelHeader>
        <PanelScroll ref={scrollRef} key={activeId}>
          <PersonDetailPanel
            personId={activeId}
            onClose={onClose}
            onEdit={(id) => onEdit?.(id)}
            hideHeaderActions
            embedInModal
            onLinkedPersonClick={pushPerson}
          />
        </PanelScroll>
      </PanelHost>
    </>
  )
}

const SplitGrid = styled.div<{ $hasPanel: boolean }>`
  display: grid;
  /* 폭을 보간하지 말 것 — 목록(차트·카드)이 매 프레임 재조판된다 */
  grid-template-columns: ${({ $hasPanel }) =>
    $hasPanel ? 'minmax(0, 1fr) clamp(420px, 30vw, 620px)' : 'minmax(0, 1fr)'};
  align-items: start;
  min-height: 100%;

  @media (max-width: 1200px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const ListColumn = styled.div`
  min-width: 0;
`

const surface = css`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-left: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const PanelHost = styled.div<{ $open: boolean }>`
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  ${surface}

  /* 데스크톱 — 그리드 두 번째 열, 스크롤 컨테이너 높이에 붙는다 */
  @media (min-width: 1201px) {
    position: sticky;
    top: 0;
    height: calc(100vh - var(--header-height, 0px));
    opacity: ${({ $open }) => ($open ? 1 : 0)};
    transform: translateX(${({ $open }) => ($open ? '0' : '16px')});
    transition:
      opacity 0.2s ease,
      transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @media (max-width: 1200px) {
    position: fixed;
    top: var(--header-height, 0px);
    right: 0;
    bottom: 0;
    width: min(480px, 92vw);
    z-index: ${Z_INDEX.DRAWER_CONTENT};
    box-shadow: ${({ $open }) => ($open ? '-12px 0 32px rgba(15, 17, 29, 0.18)' : 'none')};
    transform: translateX(${({ $open }) => ($open ? '0' : '100%')});
    transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
    pointer-events: ${({ $open }) => ($open ? 'auto' : 'none')};
    overscroll-behavior: contain;
  }

  @media (max-width: 640px) {
    width: 100vw;
    border-left: none;
  }

  @media (min-width: 1201px) and (prefers-reduced-motion: reduce) {
    transition: none;
    transform: none;
  }
  @media (max-width: 1200px) and (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const Backdrop = styled.div<{ $open: boolean }>`
  display: none;

  @media (max-width: 1200px) {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    opacity: ${({ $open }) => ($open ? 1 : 0)};
    pointer-events: ${({ $open }) => ($open ? 'auto' : 'none')};
    transition: opacity 0.2s ease;
    z-index: ${Z_INDEX.DRAWER_OVERLAY};
  }
`

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-height: 42px;
  padding: 5px 12px 5px 20px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const PanelTitle = styled.h2`
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
