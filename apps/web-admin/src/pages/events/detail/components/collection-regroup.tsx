/**
 * 묶음 전개의 **재구성 도구** — 하위 사건을 개별↔묶음으로 바꾸고, 여러 개를 골라 새 묶음으로 묶거나
 * 이미 있는 묶음 밑으로 옮기고, 하위 묶음을 한 번에 해체하거나 개별 하위를 상위에서 분리한다.
 */
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react'

import { useQueryClient } from '@tanstack/react-query'

import {
  FiCheck,
  FiChevronDown,
  FiChevronRight,
  FiCornerLeftUp,
  FiLayers,
  FiMoreHorizontal,
  FiPlus,
  FiScissors,
  FiX,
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
import {
  type CreateEventDto,
  type UpdateEventDto,
  createEvent,
  deleteEvent,
  updateEvent,
} from '@/shared/api/events'
import { invalidateEventQueries } from '@/shared/api/invalidate-events'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

import { type DatedLike, spanOfChildren } from './collection-development.lib'
import { crossPatchErrorMessage } from './detail-network.lib'

/**
 * 하위 묶음 해체 공용 실행기 — 묶음 안의 직계 하위들을 targetParentId(상위 묶음 또는 null=최상위 독립 사건)로
 * 모두 옮긴 뒤, 껍데기 묶음을 휴지통으로 지우거나('delete-wrapper') 개별 사건('to-single')으로 전환한다.
 * 자식 쪽에서 개별 updateEvent를 수행하므로 추가 상위(extraParents)가 걸린 자식이 섞여 있어도 안전하게 처리된다.
 */
export async function disbandCollectionWith(input: {
  collectionId: string
  childIds: ReadonlyArray<string>
  targetParentId: string | null
  mode: 'delete-wrapper' | 'to-single' | 'detach-only'
}): Promise<{ movedCount: number }> {
  let movedCount = 0
  for (const childId of input.childIds) {
    await updateEvent(
      childId,
      (input.targetParentId === null
        ? { parentEventId: null, extraParentEventIds: [] }
        : { parentEventId: input.targetParentId }) as unknown as UpdateEventDto,
    )
    movedCount += 1
  }
  if (input.mode === 'delete-wrapper') {
    await deleteEvent(input.collectionId)
  } else if (input.mode === 'to-single') {
    await updateEvent(input.collectionId, {
      kind: 'SINGLE',
    } as UpdateEventDto)
  }
  return { movedCount }
}

/* ───────────────────────── 행 메뉴(⋯) ───────────────────────── */

/**
 * 행 도구 — '⋯' 하나에 종류 바꾸기 · 하위 추가 · 묶음 해체 · 위로 꺼내기 · 하위 연결 해제.
 */
export function RowMenu({
  parentId,
  liftTargetParentId,
  rootId,
  child,
  childIds,
  phases,
  manualPhaseId,
  autoPhasePosition,
  onAssignPhase,
  onKindChanged,
  onAddUnder,
}: {
  /** 이 행의 현재 직속 상위 사건 ID (꺼낸 하위가 올라갈 곳이기도 함) */
  parentId: string
  /** 이 행 자체가 하위 묶음 안에 들어 있을 때(depth > 1), 한 단계 밖 상위로 꺼낼 목적지 ID */
  liftTargetParentId?: string | null
  rootId: string
  child: { id: string; title: string; isCollection: boolean }
  /** 묶음의 직계 하위 id — 꺼내기·해체 대상 */
  childIds: string[]
  /** 직계 하위일 때 선택 가능한 국면 목록 */
  phases?: ReadonlyArray<{ id: string; title: string }>
  /** 수동 배정된 국면 ID (null이면 날짜 자동 배정) */
  manualPhaseId?: string | null
  /** 날짜 기준 자동 배정된 국면 번호(1부터) */
  autoPhasePosition?: number | null
  onAssignPhase?: (phaseId: string | null, label: string) => void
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
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)',
      ) ?? [],
    )
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = keyEvent.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length]?.focus()
  }

  const refreshTreeAround = (extraIds: ReadonlyArray<string | null | undefined> = []) => {
    const uniqueIds = Array.from(
      new Set(
        [rootId, parentId, child.id, liftTargetParentId, ...extraIds].filter(
          (idItem): idItem is string => Boolean(idItem),
        ),
      ),
    )
    for (const targetEventId of uniqueIds) {
      invalidateEventQueries(queryClient, { eventId: targetEventId })
    }
  }

  const changeKind = async () => {
    const toCollection = !child.isCollection
    if (!toCollection && childIds.length > 0) {
      const ok = await confirm({
        title: '하위 꺼내고 개별 사건으로 전환',
        message: `‘${child.title}’ 안에 하위 사건 ${childIds.length}건이 있습니다.\n하위 ${childIds.length}건을 먼저 상위 바로 밑으로 꺼낸 뒤 ‘${child.title}’을(를) 개별 사건으로 전환할까요?`,
        confirmLabel: '꺼내고 전환',
      })
      if (!ok) return
      setBusy(true)
      try {
        await disbandCollectionWith({
          collectionId: child.id,
          childIds,
          targetParentId: parentId,
          mode: 'to-single',
        })
        onKindChanged?.('SINGLE')
        refreshTreeAround(childIds)
        notify.success(
          `하위 ${childIds.length}건을 위로 꺼내고 '${child.title}'을(를) 개별 사건으로 전환했습니다`,
        )
      } catch (error) {
        refreshTreeAround(childIds)
        notify.error(
          `개별 사건으로 바꾸지 못했습니다 — ${crossPatchErrorMessage(error)}`,
        )
      } finally {
        setBusy(false)
      }
      return
    }

    setBusy(true)
    try {
      await updateEvent(child.id, {
        kind: toCollection ? 'COLLECTION' : 'SINGLE',
      } as UpdateEventDto)
      onKindChanged?.(toCollection ? 'COLLECTION' : 'SINGLE')
      refreshTreeAround()
      notify.success(
        `'${child.title}'을(를) ${toCollection ? '묶음' : '개별 사건'}으로 바꿨습니다`,
      )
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
      }
      notify.success(`'${child.title}' 밑의 ${moved}건을 위로 꺼냈습니다`)
    } catch (error) {
      notify.error(
        `${moved}건 꺼낸 뒤 멈췄습니다 — ${crossPatchErrorMessage(error)}`,
      )
    } finally {
      refreshTreeAround(childIds)
      setBusy(false)
    }
  }

  /** 하위 묶음 해체 — 안에 든 사건들은 상위 바로 밑으로 올리고 껍데기 묶음 사건은 휴지통으로 정리 */
  const disbandSubGroup = async () => {
    const hasNested = childIds.length > 0
    const ok = await confirm({
      title: '하위 묶음 해체',
      message: hasNested
        ? `‘${child.title}’ 묶음을 해체할까요?\n안에 있던 하위 사건 ${childIds.length}건은 상위 사건 바로 밑으로 올라가고, 묶음 껍데기(‘${child.title}’)는 휴지통으로 이동합니다.`
        : `비어 있는 ‘${child.title}’ 묶음을 해체(휴지통으로 이동)할까요?`,
      confirmLabel: '묶음 해체',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const { movedCount } = await disbandCollectionWith({
        collectionId: child.id,
        childIds,
        targetParentId: parentId,
        mode: 'delete-wrapper',
      })
      refreshTreeAround(childIds)
      notify.success(
        movedCount > 0
          ? `'${child.title}' 묶음을 해체하고 하위 ${movedCount}건을 위로 올렸습니다`
          : `'${child.title}' 묶음을 해체했습니다`,
      )
    } catch (error) {
      refreshTreeAround(childIds)
      notify.error(`묶음을 해체하지 못했습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      setBusy(false)
    }
  }

  /** 이 행 자체가 하위 묶음 안에 있을 때(depth > 1), 바깥 상위 사건 바로 밑으로 한 단계 꺼내기 */
  const liftSelfOutOfSubGroup = async () => {
    if (!liftTargetParentId) return
    setBusy(true)
    try {
      await updateEvent(child.id, {
        parentEventId: liftTargetParentId,
      } as UpdateEventDto)
      refreshTreeAround()
      notify.action(`'${child.title}'을(를) 하위 묶음 밖으로 꺼냈습니다`, {
        label: '되돌리기',
        onClick: () => {
          void updateEvent(child.id, {
            parentEventId: parentId,
          } as UpdateEventDto).then(() => refreshTreeAround())
        },
      })
    } catch (error) {
      notify.error(`꺼내지 못했습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      setBusy(false)
    }
  }

  /** 이 사건의 하위 소속을 완전히 해제해 최상위 독립 사건으로 분리 */
  const detachSelfToRoot = async () => {
    const ok = await confirm({
      title: '하위 연결 해제',
      message: `‘${child.title}’을(를) 하위 목록에서 빼서 독립된 최상위 사건으로 분리할까요?\n(사건 기록 자체는 삭제되지 않습니다.)`,
      confirmLabel: '하위 해제',
    })
    if (!ok) return
    setBusy(true)
    try {
      await updateEvent(
        child.id,
        {
          parentEventId: null,
          extraParentEventIds: [],
        } as unknown as UpdateEventDto,
      )
      refreshTreeAround()
      notify.action(`'${child.title}'의 하위 연결을 해제했습니다`, {
        label: '되돌리기',
        onClick: () => {
          void updateEvent(child.id, {
            parentEventId: parentId,
          } as UpdateEventDto).then(() => refreshTreeAround())
        },
      })
    } catch (error) {
      notify.error(
        `하위 연결을 해제하지 못했습니다 — ${crossPatchErrorMessage(error)}`,
      )
    } finally {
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
        title="종류 바꾸기 · 묶음 해체 · 하위 해제"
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
          {child.isCollection && (
            <MenuRow
              type="button"
              role="menuitem"
              $danger
              title="안의 하위 사건들을 상위 바로 밑으로 올리고 이 묶음 껍데기는 휴지통으로 정리합니다"
              onClick={() => run(disbandSubGroup)}
            >
              <FiScissors aria-hidden />
              이 묶음 해체{childIds.length > 0 ? ` (${childIds.length}건 위로)` : ''}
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

          {phases && phases.length > 0 && onAssignPhase && (
            <>
              <MenuDivider role="separator" />
              <MenuSectionLabel>시기 국면 배정</MenuSectionLabel>
              <MenuRow
                type="button"
                role="menuitemradio"
                aria-checked={!manualPhaseId}
                onClick={() => {
                  if (manualPhaseId) {
                    run(() => onAssignPhase(null, '날짜 자동 배정'))
                  } else {
                    close(true)
                  }
                }}
              >
                {!manualPhaseId ? <FiCheck aria-hidden /> : <MenuIconSpacer aria-hidden />}
                <span>
                  날짜대로 자동
                  {!manualPhaseId && autoPhasePosition != null ? ` (${autoPhasePosition}국면)` : ''}
                </span>
              </MenuRow>
              {phases.map((phaseItem, phaseIdx) => {
                const isPicked = manualPhaseId === phaseItem.id
                const shortPhaseTitle =
                  phaseItem.title.length > 18
                    ? `${phaseItem.title.slice(0, 17)}…`
                    : phaseItem.title
                return (
                  <MenuRow
                    key={phaseItem.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isPicked}
                    title={`${phaseIdx + 1}국면 · ${phaseItem.title}`}
                    onClick={() => {
                      if (!isPicked) {
                        run(() =>
                          onAssignPhase(
                            phaseItem.id,
                            `${phaseIdx + 1}국면 '${phaseItem.title}'`,
                          ),
                        )
                      } else {
                        close(true)
                      }
                    }}
                  >
                    {isPicked ? <FiCheck aria-hidden /> : <MenuIconSpacer aria-hidden />}
                    <span>
                      {phaseIdx + 1}국면 · {shortPhaseTitle}
                    </span>
                  </MenuRow>
                )
              })}
            </>
          )}

          <MenuDivider role="separator" />

          {Boolean(liftTargetParentId) && (
            <MenuRow
              type="button"
              role="menuitem"
              title="하위 묶음에서 빼내어 상위 사건 바로 밑으로 한 단계 올립니다"
              onClick={() => run(liftSelfOutOfSubGroup)}
            >
              <FiCornerLeftUp aria-hidden />
              하위 묶음 밖으로 꺼내기
            </MenuRow>
          )}
          <MenuRow
            type="button"
            role="menuitem"
            $danger
            title="상위 사건과의 소속 연결을 끊고 독립된 최상위 사건으로 분리합니다"
            onClick={() => run(detachSelfToRoot)}
          >
            <FiX aria-hidden />
            하위 연결 해제 (독립 사건으로)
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
    <ExpandButton
      type="button"
      title={`하위 사건 ${count}건`}
      aria-expanded={expanded}
      aria-label={`${title} 하위 사건 ${expanded ? '접기' : '펼치기'}`}
      onClick={onToggle}
    >
      {count}
      {expanded ? <FiChevronDown aria-hidden /> : <FiChevronRight aria-hidden />}
    </ExpandButton>
  )
}

/** 간트('하위 사건' 탭) 묶음 머리 줄에서 그 자리에서 바로 하위 묶음을 해체하는 인라인 알약 버튼 */
export function DisbandGroupButton({
  rootId,
  parentId,
  groupId,
  groupTitle,
  childIds,
}: {
  rootId: string
  parentId: string
  groupId: string
  groupTitle: string
  childIds: ReadonlyArray<string>
}) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  const handleDisband = async () => {
    if (busy) return
    const ok = await confirm({
      title: '하위 묶음 해체',
      message:
        childIds.length > 0
          ? `‘${groupTitle}’ 묶음을 해체할까요?\n안에 있던 하위 사건 ${childIds.length}건은 상위 사건 바로 밑으로 올라가고, 묶음 껍데기(‘${groupTitle}’)는 휴지통으로 이동합니다.`
          : `비어 있는 ‘${groupTitle}’ 묶음을 해체(휴지통으로 이동)할까요?`,
      confirmLabel: '묶음 해체',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const { movedCount } = await disbandCollectionWith({
        collectionId: groupId,
        childIds,
        targetParentId: parentId,
        mode: 'delete-wrapper',
      })
      for (const targetId of Array.from(
        new Set([rootId, parentId, groupId, ...childIds]),
      )) {
        invalidateEventQueries(queryClient, { eventId: targetId })
      }
      notify.success(
        movedCount > 0
          ? `'${groupTitle}' 묶음을 해체하고 하위 ${movedCount}건을 위로 올렸습니다`
          : `'${groupTitle}' 묶음을 해체했습니다`,
      )
    } catch (error) {
      notify.error(`묶음을 해체하지 못했습니다 — ${crossPatchErrorMessage(error)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <InlineDisbandPill
      type="button"
      data-edit-only=""
      disabled={busy}
      title={`'${groupTitle}' 묶음 해체 (안의 하위 사건은 위로 올리고 묶음은 정리)`}
      aria-label={`'${groupTitle}' 묶음 해체`}
      onClick={(clickEvent) => {
        clickEvent.stopPropagation()
        void handleDisband()
      }}
    >
      해체
    </InlineDisbandPill>
  )
}

const InlineDisbandPill = styled.button`
  flex-shrink: 0;
  height: 19px;
  padding: 0 7px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(0, 0, 0, 0.055)'};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: ${metaText};
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.error};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(248, 113, 113, 0.14)'
        : 'rgba(220, 38, 38, 0.08)'};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

/* ───────────────────────── 골라서 묶기 / 해체 ───────────────────────── */

/**
 * 새 묶음 만들기 — 사건 생성 한 번(parentEventId·kind=묶음·childEventIds)이라 하위 이동은 서버가 한 트랜잭션에.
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
  parentEventId?: string | null
}

/**
 * 고른 하위를 **새 묶음**으로 묶거나, **기존 묶음 밑**으로 옮기거나,
 * 반대로 **하위 묶음에서 밖으로 꺼내거나 하위 연결 자체를 해제**하는 통합 막대.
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
  onMakeChapter?: (title: string, selected: RegroupCandidate[]) => Promise<void>
  chapterBlockedReason?: string | null
}) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [targetId, setTargetId] = useState('')
  const [busy, setBusy] = useState(false)

  const selectedIds = new Set(selected.map((item) => item.id))
  const targets = candidates.filter((candidate) => !selectedIds.has(candidate.id))
  const count = selected.length
  const nestedSelected = selected.filter(
    (item) => Boolean(item.parentEventId) && item.parentEventId !== parent.id,
  )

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
      for (const item of selected)
        invalidateEventQueries(queryClient, { eventId: item.id })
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
      notify.error(
        `국면을 만들지 못했습니다 — ${crossPatchErrorMessage(error)}`,
      )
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
        await updateEvent(item.id, {
          parentEventId: target.id,
        } as UpdateEventDto)
        moved += 1
        invalidateEventQueries(queryClient, { eventId: item.id })
      }
      notify.success(`${moved}건을 '${target.title}' 밑으로 옮겼습니다`)
      onDone()
    } catch (error) {
      notify.error(
        `${moved}건 옮긴 뒤 멈췄습니다 — ${crossPatchErrorMessage(error)}`,
      )
    } finally {
      invalidateEventQueries(queryClient, { eventId: parent.id })
      invalidateEventQueries(queryClient, { eventId: target.id })
      setBusy(false)
    }
  }

  const liftSelectedToRootParent = async () => {
    if (nestedSelected.length === 0) return
    setBusy(true)
    let moved = 0
    const touchedParents = new Set<string>([parent.id])
    try {
      for (const item of nestedSelected) {
        if (item.parentEventId) touchedParents.add(item.parentEventId)
        await updateEvent(item.id, {
          parentEventId: parent.id,
        } as UpdateEventDto)
        moved += 1
        invalidateEventQueries(queryClient, { eventId: item.id })
      }
      notify.success(
        `${moved}건을 하위 묶음에서 꺼내 상위 바로 밑으로 옮겼습니다`,
      )
      onDone()
    } catch (error) {
      notify.error(
        `${moved}건 꺼낸 뒤 멈췄습니다 — ${crossPatchErrorMessage(error)}`,
      )
    } finally {
      for (const pid of Array.from(touchedParents)) {
        invalidateEventQueries(queryClient, { eventId: pid })
      }
      setBusy(false)
    }
  }

  const detachSelectedFromHierarchy = async () => {
    if (count === 0) return
    const ok = await confirm({
      title: '선택한 하위 연결 해제',
      message: `고른 ${count}건을 하위에서 해제해 독립된 최상위 사건으로 분리할까요?\n(사건 기록 자체는 삭제되지 않습니다.)`,
      confirmLabel: `${count}건 하위 해제`,
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    let detached = 0
    const touchedParents = new Set<string>([parent.id])
    try {
      for (const item of selected) {
        if (item.parentEventId) touchedParents.add(item.parentEventId)
        await updateEvent(
          item.id,
          {
            parentEventId: null,
            extraParentEventIds: [],
          } as unknown as UpdateEventDto,
        )
        detached += 1
        invalidateEventQueries(queryClient, { eventId: item.id })
      }
      notify.success(`${detached}건의 하위 연결을 해제했습니다`)
      onDone()
    } catch (error) {
      notify.error(
        `${detached}건 해제 뒤 멈췄습니다 — ${crossPatchErrorMessage(error)}`,
      )
    } finally {
      for (const pid of Array.from(touchedParents)) {
        invalidateEventQueries(queryClient, { eventId: pid })
      }
      setBusy(false)
    }
  }

  return (
    <Bar role="region" aria-label="골라서 묶기" aria-busy={busy}>
      <BarCount>
        {count > 0 ? `${count}건 고름` : '묶거나 해제할 하위 사건을 고르세요'}
      </BarCount>
      <BarGroup
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault()
          void (chapterAllowed ? makeChapter() : groupIntoNew())
        }}
      >
        <BarInput
          value={title}
          onChange={(changeEvent) => setTitle(changeEvent.target.value)}
          placeholder={
            onMakeChapter
              ? '이름 — 예: 전시 내부 위기와 6월 시위'
              : '새 묶음 이름 — 예: 7월 위기'
          }
          aria-label={onMakeChapter ? '국면 또는 새 묶음 이름' : '새 묶음 이름'}
          disabled={busy}
        />
        {onMakeChapter && (
          <BarPrimary
            type="submit"
            disabled={busy || count === 0 || !title.trim() || !chapterAllowed}
            title={
              chapterBlockedReason ??
              '깊이는 그대로 — 고른 사건의 처음~끝을 기간으로 하는 목차(국면)'
            }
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
          <BarPrimary
            type="submit"
            disabled={busy || count === 0 || !title.trim()}
          >
            새 묶음으로 묶기
          </BarPrimary>
        )}
      </BarGroup>
      {onMakeChapter && chapterBlockedReason && (
        <BarHint>{chapterBlockedReason}</BarHint>
      )}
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
          <BarSecondary
            type="submit"
            disabled={busy || count === 0 || !targetId}
          >
            그 밑으로 옮기기
          </BarSecondary>
        </BarGroup>
      )}
      {count > 0 && (
        <BarActionCluster>
          {nestedSelected.length > 0 && (
            <BarSecondary
              type="button"
              disabled={busy}
              onClick={() => void liftSelectedToRootParent()}
              title="고른 항목 중 하위 묶음 안에 들어 있는 사건들을 바깥 상위 사건 바로 밑으로 꺼냅니다"
            >
              묶음에서 꺼내기 ({nestedSelected.length})
            </BarSecondary>
          )}
          <BarDangerBtn
            type="button"
            disabled={busy}
            onClick={() => void detachSelectedFromHierarchy()}
            title="고른 사건들의 하위 소속을 해제해 최상위 독립 사건으로 분리합니다"
          >
            하위 해제 ({count})
          </BarDangerBtn>
        </BarActionCluster>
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
  min-width: 212px;
  padding: 4px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 8px 24px rgba(0, 0, 0, 0.5)'
      : '0 8px 24px rgba(0, 0, 0, 0.1)'};
`

const MenuDivider = styled.div`
  height: 1px;
  margin: 4px 6px;
  background: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
`

const MenuSectionLabel = styled.div`
  padding: 5px 10px 3px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${metaText};
`

const MenuIconSpacer = styled.span`
  display: inline-block;
  flex-shrink: 0;
  width: 14px;
  height: 14px;
`

const MenuRow = styled.button<{ $danger?: boolean }>`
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
  color: ${({ $danger, theme }) =>
    $danger ? theme.colors.error : theme.colors.text.primary};
  cursor: pointer;

  svg {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    color: ${({ $danger, theme }) =>
      $danger ? theme.colors.error : metaText};
  }
  &:hover,
  &:focus-visible {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    outline: none;
  }
`

const BarHint = styled.span`
  flex-basis: 100%;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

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

const Bar = styled.div`
  position: sticky;
  bottom: 12px;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  max-width: 780px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 6px 20px rgba(0, 0, 0, 0.5)'
      : '0 6px 20px rgba(0, 0, 0, 0.10)'};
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

const BarActionCluster = styled.div`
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

const BarDangerBtn = styled.button`
  padding: 6px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(248, 113, 113, 0.45)'
        : 'rgba(220, 38, 38, 0.35)'};
  background: transparent;
  color: ${({ theme }) => theme.colors.error};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(248, 113, 113, 0.12)'
        : 'rgba(220, 38, 38, 0.06)'};
  }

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
