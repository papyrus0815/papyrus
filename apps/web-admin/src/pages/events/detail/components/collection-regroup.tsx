/**
 * 묶음 전개의 **재구성 도구** — 하위 사건을 개별↔묶음으로 바꾸고, 여러 개를 골라 새 묶음으로 묶거나
 * 이미 있는 묶음 밑으로 옮기고, 묶음 하위는 그 자리에서 펼쳐 그 아래에 또 더한다.
 *
 * 예전엔 하위 하나를 묶음으로 바꾸려면 그 상세로 들어가 종류를 바꾸고, 그 밑에 넣을 사건마다 다시
 * 상세로 들어가 상위를 고쳐야 했다(1차세계대전 하위 18건 중 7월 위기 11건을 한 묶음으로 → 상세 왕복 12번).
 */
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react'

import { useQueryClient } from '@tanstack/react-query'

import {
  FiChevronDown,
  FiChevronRight,
  FiCornerLeftUp,
  FiLayers,
  FiMoreHorizontal,
  FiPlus,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { type CreateEventDto, type UpdateEventDto, createEvent, updateEvent } from '@/shared/api/events'
import { invalidateEventQueries } from '@/shared/api/invalidate-events'
import { notify } from '@/shared/ui/toast'

import { type DatedLike, spanOfChildren } from './collection-development.lib'
import { crossPatchErrorMessage } from './detail-network.lib'

/* ───────────────────────── 행 메뉴(⋯) ───────────────────────── */

/**
 * 행 도구 — '⋯' 하나에 종류 바꾸기 · 하위 추가 · 모두 위로 꺼내기.
 *
 * 예전엔 행마다 '개별 | 묶음' 두 칸과 묶음 도구 두 단추가 숨어 있다가 마우스가 지나가면 깜빡였고, 숨은 동안에도
 * 키보드 탭이 멈춰 프랑스 혁명 전개 108행에 탭 정지점이 367개였다(행당 3.4). 지금은 행당 하나.
 *
 * 종류 바꾸기는 서버 규칙을 그대로 따른다 — 전개 단락이 있는 개별은 묶음이 못 되고, 하위가 남은 묶음은 개별이
 * 못 된다. 거부 사유는 서버 문장 그대로 알린다(같은 규칙을 여기서 또 계산하지 않는다).
 * 꺼내기는 그 묶음의 하위를 묶음의 상위 밑으로 올린다. 빈 묶음은 남는다(지우기는 파괴라 여기서 하지 않는다).
 */
export function RowMenu({
  parentId,
  rootId,
  child,
  childIds,
  onKindChanged,
  onAddUnder,
}: {
  /** 이 행의 상위 — 꺼낸 하위가 갈 곳이기도 하다 */
  parentId: string
  rootId: string
  child: { id: string; title: string; isCollection: boolean }
  /** 묶음의 직계 하위 id — 꺼내기 대상 */
  childIds: string[]
  /** 바뀐 종류를 부모에 알린다 — 응답에 종류가 없는 하위의 하위도 화면이 바로 따라오게 */
  onKindChanged?: (kind: 'SINGLE' | 'COLLECTION') => void
  onAddUnder: () => void
}) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const hostRef = useRef<HTMLSpanElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }

  /* 바깥 클릭·Esc로 닫기, 위아래 화살표로 항목 사이 */
  useEffect(() => {
    if (!open) return undefined
    menuRef.current
      ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus()
    const onPointer = (pointerEvent: MouseEvent) => {
      if (!hostRef.current?.contains(pointerEvent.target as Node))
        setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [open])

  const onMenuKey = (keyEvent: ReactKeyboardEvent<HTMLDivElement>) => {
    if (keyEvent.key === 'Escape') {
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      close(true)
      return
    }
    if (keyEvent.key !== 'ArrowDown' && keyEvent.key !== 'ArrowUp') return
    keyEvent.preventDefault()
    const items = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)',
      ) ?? []),
    ]
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = keyEvent.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length]?.focus()
  }

  const changeKind = async () => {
    const toCollection = !child.isCollection
    setBusy(true)
    try {
      await updateEvent(child.id, {
        kind: toCollection ? 'COLLECTION' : 'SINGLE',
      } as UpdateEventDto)
      onKindChanged?.(toCollection ? 'COLLECTION' : 'SINGLE')
      invalidateEventQueries(queryClient, { eventId: parentId })
      invalidateEventQueries(queryClient, { eventId: child.id })
      notify.success(`'${child.title}'을(를) ${toCollection ? '묶음' : '개별 사건'}으로 바꿨습니다`)
    } catch (error) {
      const message = crossPatchErrorMessage(error)
      notify.error(
        toCollection
          ? `묶음으로 바꾸지 못했습니다 — ${message}`
          : `개별 사건으로 바꾸지 못했습니다 — ${message}`,
      )
    } finally {
      setBusy(false)
    }
  }

  const liftAll = async () => {
    if (childIds.length === 0) return
    setBusy(true)
    let moved = 0
    try {
      for (const id of childIds) {
        await updateEvent(id, { parentEventId: parentId } as UpdateEventDto)
        moved += 1
        invalidateEventQueries(queryClient, { eventId: id })
      }
      notify.success(`'${child.title}' 밑의 ${moved}건을 위로 꺼냈습니다`)
    } catch (error) {
      notify.error(`${moved}건 꺼낸 뒤 멈췄습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      invalidateEventQueries(queryClient, { eventId: rootId })
      invalidateEventQueries(queryClient, { eventId: parentId })
      invalidateEventQueries(queryClient, { eventId: child.id })
      setBusy(false)
    }
  }

  const run = (action: () => void | Promise<void>) => {
    close(true)
    void action()
  }

  return (
    <MenuHost ref={hostRef}>
      <MenuTrigger
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`'${child.title}' 메뉴`}
        title="종류 바꾸기 · 하위 추가 · 꺼내기"
        disabled={busy}
        onClick={() => setOpen((prev) => !prev)}
      >
        <FiMoreHorizontal aria-hidden />
      </MenuTrigger>
      {open && (
        <MenuPanel
          ref={menuRef}
          role="menu"
          aria-label={`'${child.title}' 메뉴`}
          onKeyDown={onMenuKey}
        >
          {child.isCollection && (
            <MenuRow
              type="button"
              role="menuitem"
              onClick={() => run(onAddUnder)}
            >
              <FiPlus aria-hidden />이 묶음에 하위 추가
            </MenuRow>
          )}
          {child.isCollection && childIds.length > 0 && (
            <MenuRow
              type="button"
              role="menuitem"
              title="이 묶음의 하위를 묶음의 상위 밑으로 올린다 — 빈 묶음은 남는다"
              onClick={() => run(liftAll)}
            >
              <FiCornerLeftUp aria-hidden />
              하위 {childIds.length}건 모두 위로 꺼내기
            </MenuRow>
          )}
          <MenuRow
            type="button"
            role="menuitem"
            onClick={() => run(changeKind)}
          >
            <FiLayers aria-hidden />
            {child.isCollection ? '개별 사건으로 바꾸기' : '묶음으로 바꾸기'}
          </MenuRow>
        </MenuPanel>
      )}
    </MenuHost>
  )
}

/** 묶음 하위 행의 펼침 단추 — '하위 보기' 글자 + 갈매기 */
export function ExpandToggle({
  expanded,
  onToggle,
  title,
  count,
}: {
  expanded: boolean
  onToggle: () => void
  title: string
  /** 그 묶음 바로 밑 하위 수 — 접혀 있어도 얼마나 있는지 */
  count: number
}) {
  return (
    <ExpandButton type="button" title={`하위 사건 ${count}건`} aria-expanded={expanded} aria-label={`${title} 하위 사건 ${expanded ? '접기' : '펼치기'}`} onClick={onToggle}>
      {count}
      {expanded ? <FiChevronDown aria-hidden /> : <FiChevronRight aria-hidden />}
    </ExpandButton>
  )
}

/* ───────────────────────── 골라서 묶기 ───────────────────────── */

/**
 * 새 묶음 만들기 — 사건 생성 한 번(parentEventId·kind=묶음·childEventIds)이라 하위 이동은 서버가 한 트랜잭션에.
 * 기간은 묶이는 것들의 처음~끝(spanOfChildren). 골라서 묶기 막대와 끌어다 놓기가 같이 쓴다.
 */
export async function createCollectionWith(input: {
  parentId: string
  title: string
  members: ReadonlyArray<DatedLike & { id: string }>
  domain?: string | null
}): Promise<{ id: string; title: string }> {
  const span = spanOfChildren(input.members)
  const created = await createEvent({
    title: input.title,
    kind: 'COLLECTION',
    parentEventId: input.parentId,
    ...(input.domain ? { domain: input.domain } : {}),
    ...(span ?? {}),
    childEventIds: input.members.map((member) => member.id),
  } as CreateEventDto)
  return { id: created.id, title: created.title ?? input.title }
}

export interface RegroupCandidate extends DatedLike {
  id: string
  title: string
  isCollection: boolean
}

/**
 * 고른 하위를 **새 묶음**으로(이름만 적으면 기간은 고른 것들에서) 또는 **이미 있는 묶음 밑**으로.
 *
 * - 새 묶음: 사건 생성 한 번(parentEventId = 이 사건, kind = 묶음, childEventIds = 고른 것) — 서버가 하위
 *   이동을 한 트랜잭션으로 한다(반쯤 옮겨진 상태가 남지 않는다).
 * - 기존 묶음: 고른 것마다 주 상위를 그 묶음으로. 고른 것 자신은 옮길 곳에서 뺀다(자기 밑으로는 못 간다).
 */
export function RegroupBar({
  parent,
  selected,
  candidates,
  onDone,
  onCancel,
  onMakeChapter,
  chapterBlockedReason = null,
}: {
  parent: { id: string; domain?: string | null }
  selected: RegroupCandidate[]
  /** 이 사건의 하위 중 묶음 — '기존 묶음으로 옮기기'의 행선지 */
  candidates: RegroupCandidate[]
  onDone: () => void
  onCancel: () => void
  /**
   * 고른 것을 **국면**으로 — 깊이를 늘리지 않는 목차. 주면 이것이 기본 동작이 되고 '새 묶음'은 보조로 내려간다
   * (예전엔 '새 묶음으로 묶기'뿐이라 고르기가 곧 한 단 더 깊은 트리를 만들었다).
   */
  onMakeChapter?: (title: string, selected: RegroupCandidate[]) => Promise<void>
  /** 국면으로 못 나누는 까닭 — 하위 묶음 안의 사건이 섞였을 때 */
  chapterBlockedReason?: string | null
}) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [targetId, setTargetId] = useState('')
  const [busy, setBusy] = useState(false)

  const selectedIds = new Set(selected.map((item) => item.id))
  const targets = candidates.filter((candidate) => !selectedIds.has(candidate.id))
  const count = selected.length

  const groupIntoNew = async () => {
    const name = title.trim()
    if (!name || count === 0) return
    setBusy(true)
    try {
      const created = await createCollectionWith({
        parentId: parent.id,
        title: name,
        members: selected,
        domain: parent.domain,
      })
      invalidateEventQueries(queryClient, { eventId: parent.id })
      for (const item of selected) invalidateEventQueries(queryClient, { eventId: item.id })
      notify.success(`${count}건을 새 묶음 '${created.title}'으로 묶었습니다`)
      onDone()
    } catch (error) {
      notify.error(`묶지 못했습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const chapterAllowed = Boolean(onMakeChapter) && !chapterBlockedReason
  const makeChapter = async () => {
    const name = title.trim()
    if (!name || count === 0 || !onMakeChapter || chapterBlockedReason) return
    setBusy(true)
    try {
      await onMakeChapter(name, selected)
      onDone()
    } catch (error) {
      notify.error(`국면을 만들지 못했습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const moveInto = async () => {
    const target = targets.find((candidate) => candidate.id === targetId)
    if (!target || count === 0) return
    setBusy(true)
    let moved = 0
    try {
      for (const item of selected) {
        await updateEvent(item.id, { parentEventId: target.id } as UpdateEventDto)
        moved += 1
        invalidateEventQueries(queryClient, { eventId: item.id })
      }
      notify.success(`${moved}건을 '${target.title}' 밑으로 옮겼습니다`)
      onDone()
    } catch (error) {
      /* 하나씩 옮기므로 앞의 것은 이미 옮겨졌다 — 몇 건까지 됐는지 정직하게 알린다 */
      notify.error(`${moved}건 옮긴 뒤 멈췄습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      invalidateEventQueries(queryClient, { eventId: parent.id })
      invalidateEventQueries(queryClient, { eventId: target.id })
      setBusy(false)
    }
  }

  return (
    <Bar role="region" aria-label="골라서 묶기" aria-busy={busy}>
      <BarCount>{count > 0 ? `${count}건 고름` : '묶을 하위 사건을 고르세요'}</BarCount>
      <BarGroup
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault()
          void (chapterAllowed ? makeChapter() : groupIntoNew())
        }}
      >
        <BarInput
          value={title}
          onChange={(changeEvent) => setTitle(changeEvent.target.value)}
          placeholder={onMakeChapter ? '이름 — 예: 전시 내부 위기와 6월 시위' : '새 묶음 이름 — 예: 7월 위기'}
          aria-label={onMakeChapter ? '국면 또는 새 묶음 이름' : '새 묶음 이름'}
          disabled={busy}
        />
        {onMakeChapter && (
          <BarPrimary
            type="submit"
            disabled={busy || count === 0 || !title.trim() || !chapterAllowed}
            title={chapterBlockedReason ?? '깊이는 그대로 — 고른 사건의 처음~끝을 기간으로 하는 목차(국면)'}
          >
            국면으로 나누기
          </BarPrimary>
        )}
        {onMakeChapter ? (
          <BarSecondary
            type="button"
            disabled={busy || count === 0 || !title.trim()}
            onClick={() => void groupIntoNew()}
            title="고른 것을 하나의 사건(묶음)으로 — 트리가 한 단 깊어집니다"
          >
            새 묶음 사건으로
          </BarSecondary>
        ) : (
          <BarPrimary type="submit" disabled={busy || count === 0 || !title.trim()}>
            새 묶음으로 묶기
          </BarPrimary>
        )}
      </BarGroup>
      {/* 막을 때만 한 줄 — 국면·새 묶음의 차이는 두 단추의 설명(title)이 말한다. 늘 서 있으면 떠 있는 막대가 세 줄이 되어
          고르는 동안 화면 아래 행 두세 개를 가렸다 */}
      {onMakeChapter && chapterBlockedReason && <BarHint>{chapterBlockedReason}</BarHint>}
      {targets.length > 0 && (
        <BarGroup
          onSubmit={(submitEvent) => {
            submitEvent.preventDefault()
            void moveInto()
          }}
        >
          <BarSelect
            value={targetId}
            onChange={(changeEvent) => setTargetId(changeEvent.target.value)}
            aria-label="옮겨 넣을 묶음"
            disabled={busy}
          >
            <option value="">기존 묶음 고르기</option>
            {targets.map((target) => (
              <option key={target.id} value={target.id}>
                {target.title}
              </option>
            ))}
          </BarSelect>
          <BarSecondary type="submit" disabled={busy || count === 0 || !targetId}>
            그 밑으로 옮기기
          </BarSecondary>
        </BarGroup>
      )}
      <BarCancel type="button" onClick={onCancel} disabled={busy}>
        그만
      </BarCancel>
    </Bar>
  )
}

/* ───────────────────────── 조판 ───────────────────────── */

const MenuHost = styled.span`
  position: relative;
  display: inline-flex;
`

const MenuTrigger = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${metaText};
  cursor: pointer;

  svg {
    width: 16px;
    height: 16px;
  }
  &:hover,
  &[aria-expanded='true'] {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0, 0, 0, 0.06)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

const MenuPanel = styled.div`
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 20;
  min-width: 196px;
  padding: 4px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 8px 24px rgba(0, 0, 0, 0.5)'
      : '0 8px 24px rgba(0, 0, 0, 0.1)'};
`

const MenuRow = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  svg {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    color: ${metaText};
  }
  &:hover,
  &:focus-visible {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    outline: none;
  }
`

/** 국면과 새 묶음의 차이 한 줄 — 막대 맨 아래 전체 폭 */
const BarHint = styled.span`
  flex-basis: 100%;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* 하위 수 방울 — '7 ›'. 글('하위 7')이 행마다 붙어 어수선해 숫자만, 풀이는 aria·툴팁 */
const ExpandButton = styled.button`
  align-self: center;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  height: 20px;
  padding: 0 4px 0 8px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  svg {
    width: 13px;
    height: 13px;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 2px;
  }
`

/**
 * 골라서 묶기 막대 — 목록을 내려가며 고르는 동안 늘 보이도록 지면 아래에 붙는다(sticky).
 * 면은 지면색 + 위 그림자 한 겹(목록 위에 떠 있음을 말할 최소한).
 */
const Bar = styled.div`
  position: sticky;
  bottom: 12px;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  max-width: 720px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark' ? '0 6px 20px rgba(0, 0, 0, 0.5)' : '0 6px 20px rgba(0, 0, 0, 0.10)'};
`

const BarCount = styled.span`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const BarGroup = styled.form`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const BarInput = styled.input`
  width: 200px;
  max-width: 100%;
  padding: 6px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  font: inherit;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const BarSelect = styled.select`
  max-width: 220px;
  padding: 6px 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  font: inherit;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const BarPrimary = styled.button`
  padding: 6px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerAccent(theme.mode)};
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  /* 채운 면의 전경은 지면색 — 다크 강조색은 밝은 인디고라 흰 글자가 묻힌다 */
  color: ${({ theme }) => ledgerBackground(theme.mode)};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const BarSecondary = styled.button`
  padding: 6px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const BarCancel = styled.button`
  margin-left: auto;
  padding: 4px 2px;
  border: none;
  background: none;
  font: inherit;
  font-size: 12.5px;
  color: ${metaText};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
