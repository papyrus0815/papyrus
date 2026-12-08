/**
 * 인물 등록 2단계 — AI 초안이 찾았지만 DB에 없는 가문·부모를 그 칸 바로 옆에 둔다.
 *
 * 예전엔 맨 위 '미등록 연관 후보' 띠에 있어, 2단계의 가문·아버지·어머니 칸이 왜 비었는지 칸에서는 알 수 없었다.
 * 부모는 사건 등록의 'AI가 찾은 인물'처럼 칩을 누르면 AI 인물 초안(생몰·국적·약력)을 먼저 보여 주고,
 * 확인한 뒤 생성·연결한다(예전엔 누르는 즉시 보이지 않는 초안으로 만들었다).
 */
import { useEffect, useRef, useState } from 'react'

import { FiChevronDown, FiChevronRight, FiPlus, FiRefreshCw, FiX } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import type { PersonFormAssistDate, PersonFormAssistResponse } from '@/shared/api/ai-copilot'

export type AiFoundParentSlot = 'father' | 'mother'

const SLOT_LABEL: Record<AiFoundParentSlot, string> = { father: '부친', mother: '모친' }

function yearText(date: PersonFormAssistDate | null | undefined): string | null {
  if (!date?.year) return null
  return `${date.era === 'BC' ? '기원전 ' : ''}${date.year}`
}

function lifeLabelOf(draft: PersonFormAssistResponse): string | null {
  const birth = yearText(draft.birth)
  const death = draft.isAlive ? '' : yearText(draft.death)
  if (!birth && !death) return null
  return `${birth ?? '?'}–${death ?? ''}`
}

function draftDisplayName(draft: PersonFormAssistResponse, fallback: string): string {
  if (!draft.name) return fallback
  if (draft.nameDisplayOrder === 'western') return [draft.name, draft.middleName, draft.surname].filter(Boolean).join(' ')
  return `${draft.surname ?? ''}${draft.name}`
}

/* ── 공용 블록(카드 대신 왼쪽 선 띠) ─────────────────────────────── */

function FoundBlock({
  id,
  title,
  hint,
  onDismiss,
  children,
}: {
  id: string
  title: string
  hint: string
  onDismiss: () => void
  children: React.ReactNode
}) {
  return (
    <Block id={id} tabIndex={-1} aria-label={title}>
      <BlockHead>
        <BlockTitle>{title}</BlockTitle>
        <BlockHint>{hint}</BlockHint>
        <DismissBtn type="button" aria-label={`${title} 닫기`} onClick={onDismiss}>
          <FiX size={13} aria-hidden />
        </DismissBtn>
      </BlockHead>
      {children}
    </Block>
  )
}

/* ── 가문 ─────────────────────────────────────────────────────── */

export function AiFoundDynasty({
  name,
  busy,
  onCreate,
  onDismiss,
}: {
  name: string
  busy: boolean
  onCreate: () => void
  onDismiss: () => void
}) {
  return (
    <FoundBlock
      id="ai-found-dynasty"
      title="AI가 찾은 가문"
      hint="DB에 없는 가문입니다 — 표기만 다른 가문이 있으면 그쪽에 잇자고 묻습니다"
      onDismiss={onDismiss}
    >
      <ItemRow>
        <ItemName>{name}</ItemName>
        <SmallPrimaryBtn type="button" onClick={onCreate} disabled={busy}>
          {busy ? <SpinIcon size={12} aria-hidden /> : <FiPlus size={12} aria-hidden />}
          {busy ? '만드는 중…' : '가문 생성·연결'}
        </SmallPrimaryBtn>
      </ItemRow>
    </FoundBlock>
  )
}

/* ── 부모 ─────────────────────────────────────────────────────── */

type DraftState =
  | { status: 'loading' }
  | { status: 'ready'; draft: PersonFormAssistResponse }
  | { status: 'failed' }

export interface AiFoundParentItem {
  slot: AiFoundParentSlot
  name: string
}

export function AiFoundParents({
  items,
  loadDraft,
  creatingSlot,
  onCreate,
  onSkip,
  onDismiss,
}: {
  items: AiFoundParentItem[]
  /** AI 인물 초안 — 실패하면 null */
  loadDraft: (item: AiFoundParentItem) => Promise<PersonFormAssistResponse | null>
  creatingSlot: AiFoundParentSlot | null
  /** 확인한 초안(없으면 null)으로 만들고 그 부모 칸에 잇는다 */
  onCreate: (item: AiFoundParentItem, draft: PersonFormAssistResponse | null) => void
  onSkip: (slot: AiFoundParentSlot) => void
  onDismiss: () => void
}) {
  const [openSlot, setOpenSlot] = useState<AiFoundParentSlot | null>(null)
  const [drafts, setDrafts] = useState<Partial<Record<AiFoundParentSlot, DraftState>>>({})
  const regionRef = useRef<HTMLDivElement>(null)

  // 펼친 초안에서 Esc는 초안만 접는다 — 등록창 전체를 닫을지 묻지 않게(사건 등록의 후보 카드와 같다)
  useEffect(() => {
    const region = regionRef.current
    if (!region || !openSlot) return
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return
      keyEvent.stopPropagation()
      const slot = openSlot
      setOpenSlot(null)
      region.querySelector<HTMLButtonElement>(`[data-parent-slot="${slot}"]`)?.focus()
    }
    region.addEventListener('keydown', handleKeyDown, true)
    return () => region.removeEventListener('keydown', handleKeyDown, true)
  }, [openSlot])

  const fetchDraft = (item: AiFoundParentItem) => {
    setDrafts((previous) => ({ ...previous, [item.slot]: { status: 'loading' } }))
    loadDraft(item)
      .then((draft) =>
        setDrafts((previous) => ({
          ...previous,
          [item.slot]: draft ? { status: 'ready', draft } : { status: 'failed' },
        })),
      )
      .catch(() => setDrafts((previous) => ({ ...previous, [item.slot]: { status: 'failed' } })))
  }

  const toggle = (item: AiFoundParentItem) => {
    if (openSlot === item.slot) {
      setOpenSlot(null)
      return
    }
    setOpenSlot(item.slot)
    if (!drafts[item.slot]) fetchDraft(item)
  }

  const openItem = items.find((item) => item.slot === openSlot) ?? null
  const openState = openItem ? drafts[openItem.slot] : undefined

  return (
    <FoundBlock
      id="ai-found-parents"
      title="AI가 찾은 부모"
      hint="아직 등록되지 않았습니다 — 눌러서 AI 초안을 확인한 뒤 생성·연결하세요"
      onDismiss={onDismiss}
    >
      <div ref={regionRef}>
        <Chips>
          {items.map((item) => (
            <Chip
              key={item.slot}
              type="button"
              data-parent-slot={item.slot}
              aria-expanded={openSlot === item.slot}
              $open={openSlot === item.slot}
              onClick={() => toggle(item)}
            >
              <ChipRole>{SLOT_LABEL[item.slot]}</ChipRole>
              <ChipName>{item.name}</ChipName>
              {openSlot === item.slot ? <FiChevronDown size={12} aria-hidden /> : <FiChevronRight size={12} aria-hidden />}
            </Chip>
          ))}
        </Chips>
        {openItem && (
          <Preview aria-live="polite">
            {!openState || openState.status === 'loading' ? (
              <PreviewStatus>
                <SpinIcon size={12} aria-hidden /> {openItem.name} 인물 초안을 받는 중…
              </PreviewStatus>
            ) : openState.status === 'failed' ? (
              <PreviewStatus>
                초안을 받지 못했어요 — 이름만으로 만들 수 있어요.
                <LinkBtn type="button" onClick={() => fetchDraft(openItem)}>
                  다시 받기
                </LinkBtn>
              </PreviewStatus>
            ) : (
              <>
                <PreviewHead>
                  <PreviewName>{draftDisplayName(openState.draft, openItem.name)}</PreviewName>
                  {openState.draft.originalName && <PreviewMeta>{openState.draft.originalName}</PreviewMeta>}
                  {lifeLabelOf(openState.draft) && <PreviewMeta>{lifeLabelOf(openState.draft)}</PreviewMeta>}
                  {(openState.draft.matchedCountryName || openState.draft.suggestedCountryName) && (
                    <PreviewMeta>
                      {openState.draft.matchedCountryName ?? openState.draft.suggestedCountryName}
                      {!openState.draft.matchedCountryName && ' (DB에 없음 — 이 인물의 국적으로)'}
                    </PreviewMeta>
                  )}
                </PreviewHead>
                {openState.draft.biography && <PreviewBio>{openState.draft.biography}</PreviewBio>}
              </>
            )}
            <PreviewActions>
              <PreviewHint>이름·국적·생몰을 넣어 만들고 {SLOT_LABEL[openItem.slot]} 칸에 잇습니다. 나머지는 그 인물 페이지에서 고치세요.</PreviewHint>
              <SmallGhostBtn type="button" onClick={() => onSkip(openItem.slot)}>
                건너뛰기
              </SmallGhostBtn>
              <SmallPrimaryBtn
                type="button"
                disabled={creatingSlot !== null || openState?.status === 'loading' || !openState}
                onClick={() => onCreate(openItem, openState?.status === 'ready' ? openState.draft : null)}
              >
                {creatingSlot === openItem.slot ? <SpinIcon size={12} aria-hidden /> : <FiPlus size={12} aria-hidden />}
                {creatingSlot === openItem.slot ? '만드는 중…' : '생성·연결'}
              </SmallPrimaryBtn>
            </PreviewActions>
          </Preview>
        )}
      </div>
    </FoundBlock>
  )
}

/* ── styles ───────────────────────────────────────────────────── */

const Block = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 4px 0 10px;
  padding: 6px 0 6px 12px;
  border-left: 2px solid ${({ theme }) => theme.colors.primary};
  scroll-margin-top: 96px;

  /* 요약 줄에서 건너와 포커스만 받는 자리 — 테두리를 그리면 카드처럼 보인다 */
  &:focus {
    outline: none;
  }
`

const BlockHead = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
`

const BlockTitle = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.primary};
`

const BlockHint = styled.span`
  flex: 1 1 220px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DismissBtn = styled.button`
  display: inline-flex;
  padding: 2px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
`

const ItemRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

const ItemName = styled.span`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const Chip = styled.button<{ $open: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid ${({ theme, $open }) => ($open ? theme.colors.primary : theme.colors.border.light)};
  border-radius: 7px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
`

const ChipRole = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ChipName = styled.span`
  font-weight: 600;
`

const Preview = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0, 0, 0, 0.03)')};
`

const PreviewStatus = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PreviewHead = styled.div`
  display: flex;
  align-items: baseline;
  gap: 4px 10px;
  flex-wrap: wrap;
`

const PreviewName = styled.span`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PreviewMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-variant-numeric: tabular-nums;
`

const PreviewBio = styled.p`
  display: -webkit-box;
  max-width: 68ch;
  margin: 0;
  overflow: hidden;
  font-size: 12.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
`

const PreviewActions = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
`

const PreviewHint = styled.span`
  flex: 1 1 240px;
  font-size: 11.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const buttonBase = css`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
  height: 28px;
  padding: 0 11px;
  border-radius: 7px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const SmallGhostBtn = styled.button`
  ${buttonBase}
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SmallPrimaryBtn = styled.button`
  ${buttonBase}
  border: 1px solid transparent;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
`

const LinkBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.primary};
  cursor: pointer;
`

const SpinIcon = styled(FiRefreshCw)`
  animation: ai-found-family-spin 0.9s linear infinite;

  @keyframes ai-found-family-spin {
    to {
      transform: rotate(360deg);
    }
  }
`
