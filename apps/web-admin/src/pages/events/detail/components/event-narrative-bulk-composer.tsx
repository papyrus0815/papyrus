/**
 * 사건 상세 'AI로 배경·전개·여파 한 번에 쓰기'.
 *
 * 단락 AI(EventNarrativeAiComposer)는 배경·전개·여파를 하나씩 따로 열어 세 번 돌려야 했고, 빈 상태에서는
 * 배경에만 AI 진입점이 있었다. 서술이 통째로 빈 사건(실측 77%)에서는 이 패널이 세 갈래를 **동시에** 만들고,
 * 미리 본 뒤 고른 갈래만 `onPatch` 한 번(되돌리기 토스트 한 번)으로 넣는다.
 *
 * - 묶음 사건은 전개 자리가 하위 사건이라 배경·여파만 만든다.
 * - 갈래마다 따로 실패·재시도한다(한 갈래 실패가 나머지를 막지 않게).
 * - 이미 있는 서술 단락은 id째 그대로 두고 새 단락을 뒤에 붙인다 — 이미 쓴 배경·여파 요약은 덮지 않는다.
 * - 미리보기는 글자만(태그를 걷어 React 텍스트로) — 저장은 AI가 준 HTML 그대로.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { FiCheck, FiCpu, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { ledgerHairline } from '@/entities/event/ui/ledger-tokens'
import {
  assistEventNarrative,
  syncAiVectorsIncremental,
  type EventNarrativeAssistResponse,
} from '@/shared/api/ai-copilot'
import type { UpdateEventDto } from '@/shared/api/events'
import { notify } from '@/shared/ui/toast'

import type { EventDetail } from '../use-event-detail'
import type { PatchOptions } from '../use-undoable-patch'
import { htmlToNarrativeText } from './narrative-text-html'
import * as S from './ai-panel.styles'
import {
  getSavedNarrativeFormat,
  NARRATIVE_FORMAT_OPTIONS,
  type NarrativeFormat,
  saveNarrativeFormat,
} from './narrative-format'
import {
  AFTERMATH_TYPE,
  BACKGROUND_TYPE,
  mergeSectionPayload,
  NARRATIVE_TYPE,
  sectionKindOf,
  type SectionKind,
  type SectionRow,
} from './narrative-sections.lib'

const KIND_LABEL: Record<SectionKind, string> = {
  background: '배경',
  narrative: '전개',
  aftermath: '여파',
}

const KIND_TYPE: Record<SectionKind, string> = {
  background: BACKGROUND_TYPE,
  narrative: NARRATIVE_TYPE,
  aftermath: AFTERMATH_TYPE,
}

type KindState =
  | { status: 'loading' }
  | { status: 'done'; draft: EventNarrativeAssistResponse }
  | { status: 'error'; message: string }

function toPlainText(html: string | null | undefined): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** 넣을 것이 있나 — 전개는 요약 칸이 없어 단락만 센다 */
function hasDraftContent(kind: SectionKind, draft: EventNarrativeAssistResponse): boolean {
  if (draft.sections.length > 0) return true
  return kind !== 'narrative' && Boolean(toPlainText(draft.leadSummaryHtml))
}

/** 서버 단락 → 저장 행. id를 실어 보내 기존 단락이 그대로(하위 사건 연결까지) 남게 한다 */
function existingRows(event: EventDetail, kind: SectionKind): SectionRow[] {
  return (event.eventSections ?? [])
    .filter((section) => sectionKindOf(section.sectionType) === kind)
    .map((section) => ({
      key: `existing-${section.id}`,
      serverId: section.id,
      title: section.title ?? '',
      content: section.content ?? '',
      sectionType: section.sectionType ?? KIND_TYPE[kind],
    }))
}

export interface EventNarrativeBulkComposerProps {
  event: EventDetail
  isCollection: boolean
  onPatch: (patch: UpdateEventDto, opts?: PatchOptions) => void
  onClose: () => void
  /** 반영한 갈래 — 페이지가 그 섹션을 펼쳐 보이게 */
  onApplied?: (kinds: SectionKind[]) => void
}

export function EventNarrativeBulkComposer({
  event,
  isCollection,
  onPatch,
  onClose,
  onApplied,
}: EventNarrativeBulkComposerProps) {
  const kinds = useMemo<SectionKind[]>(
    () => (isCollection ? ['background', 'aftermath'] : ['background', 'narrative', 'aftermath']),
    [isCollection],
  )
  const [states, setStates] = useState<Partial<Record<SectionKind, KindState>>>({})
  const [picked, setPicked] = useState<Set<SectionKind>>(new Set())
  /** 작성 양식 — 산문 / 요약+항목(브라우저에 기억, 단락 AI와 같은 값) */
  const [format, setFormat] = useState<NarrativeFormat>(getSavedNarrativeFormat)
  const startedRef = useRef(false)
  const startedAtRef = useRef(Date.now())
  const [elapsedMs, setElapsedMs] = useState<number | null>(null)

  const runKind = useCallback(
    async (kind: SectionKind, runFormat: NarrativeFormat) => {
      setStates((prev) => ({ ...prev, [kind]: { status: 'loading' } }))
      try {
        const draft = await assistEventNarrative({
          eventId: event.id,
          targetKind: kind,
          format: runFormat,
        })
        if (draft.fallbackNotice) notify.info(draft.fallbackNotice)
        setStates((prev) => ({ ...prev, [kind]: { status: 'done', draft } }))
        setPicked((prev) => {
          const next = new Set(prev)
          if (hasDraftContent(kind, draft)) next.add(kind)
          return next
        })
      } catch (caught) {
        setStates((prev) => ({
          ...prev,
          [kind]: {
            status: 'error',
            message:
              caught instanceof Error && caught.message
                ? caught.message
                : `${KIND_LABEL[kind]} 초안을 만들지 못했습니다.`,
          },
        }))
      }
    },
    [event.id],
  )

  // 열리자마자 갈래마다 동시에 — 순서대로 돌리면 세 배를 기다린다
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    startedAtRef.current = Date.now()
    void Promise.allSettled(kinds.map((kind) => runKind(kind, format))).then(() =>
      setElapsedMs(Date.now() - startedAtRef.current),
    )
    // 열린 동안 한 번만(startedRef) — 다시 만들기는 갈래별 버튼·양식 바꾸기가 맡는다
  }, [runKind, kinds, format])

  const changeFormat = (next: NarrativeFormat) => {
    if (next === format) return
    setFormat(next)
    saveNarrativeFormat(next)
    setPicked(new Set())
    startedAtRef.current = Date.now()
    setElapsedMs(null)
    void Promise.allSettled(kinds.map((kind) => runKind(kind, next))).then(() =>
      setElapsedMs(Date.now() - startedAtRef.current),
    )
  }

  const loadingCount = kinds.filter((kind) => states[kind]?.status === 'loading' || !states[kind])
    .length
  const anyLoading = loadingCount > 0
  const pickedKinds = kinds.filter(
    (kind) => picked.has(kind) && states[kind]?.status === 'done',
  )

  const togglePick = (kind: SectionKind) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(kind)) next.delete(kind)
      else next.add(kind)
      return next
    })

  const apply = () => {
    if (pickedKinds.length === 0) return
    const rows: Record<SectionKind, SectionRow[]> = {
      background: existingRows(event, 'background'),
      narrative: existingRows(event, 'narrative'),
      aftermath: existingRows(event, 'aftermath'),
    }
    const patch: UpdateEventDto = {}
    let addedSections = 0
    for (const kind of pickedKinds) {
      const state = states[kind]
      if (state?.status !== 'done') continue
      const { draft } = state
      const created = draft.sections.map((section, index) => ({
        key: `ai-${kind}-${index}`,
        title: section.title,
        content: section.contentHtml,
        sectionType: KIND_TYPE[kind],
      }))
      rows[kind] = [...rows[kind], ...created]
      addedSections += created.length
      // 요약은 비어 있을 때만 — 이미 쓴 글을 덮지 않는다(전개는 요약 칸이 없다)
      const lead = draft.leadSummaryHtml?.trim()
      if (lead && kind === 'background' && !event.background?.trim()) patch.background = lead
      if (lead && kind === 'aftermath' && !event.aftermath?.trim()) patch.aftermath = lead
    }
    if (addedSections > 0) {
      patch.eventSections = mergeSectionPayload(rows.background, rows.narrative, rows.aftermath)
    }
    if (Object.keys(patch).length === 0) {
      notify.info('넣을 내용이 없습니다.')
      return
    }
    onPatch(patch, {
      savedLabel: `AI 서술 · ${pickedKinds.map((kind) => KIND_LABEL[kind]).join('·')}`,
    })
    window.setTimeout(() => {
      void syncAiVectorsIncremental({ eventIds: [event.id] }).catch(() => {})
    }, 650)
    onApplied?.(pickedKinds)
    onClose()
  }

  const title = `AI로 ${kinds.map((kind) => KIND_LABEL[kind]).join('·')} 쓰기`

  return (
    <S.Panel aria-label={title} aria-busy={anyLoading}>
      <S.ProgressLine $loading={anyLoading} aria-hidden="true" />
      <S.HeaderRow>
        <S.TitleLine>
          <S.AccentIcon aria-hidden="true">
            {anyLoading ? <S.SpinIcon size={13} /> : <FiCpu size={13.5} />}
          </S.AccentIcon>
          <S.TitleText>{title}</S.TitleText>
          <S.Meta>
            {anyLoading
              ? `${kinds.length - loadingCount}/${kinds.length} 완료`
              : elapsedMs != null
                ? `${(elapsedMs / 1000).toFixed(1)}초`
                : ''}
          </S.Meta>
        </S.TitleLine>
        <S.Controls>
          <S.CloseIconBtn type="button" onClick={onClose} aria-label={`${title} 닫기`} title="닫기">
            <FiX size={15} />
          </S.CloseIconBtn>
        </S.Controls>
      </S.HeaderRow>
      <S.Hint>
        사건 요약·참여국·연관 사건과 참고 자료를 바탕으로 갈래마다 요약과 시간순 단락 초안을 동시에
        만듭니다. 체크한 갈래만 넣고, 넣은 뒤에도 단락마다 고치거나 지울 수 있습니다.
      </S.Hint>
      <S.ChipWrap role="group" aria-label="작성 양식">
        <S.RowSub>양식</S.RowSub>
        {NARRATIVE_FORMAT_OPTIONS.map((option) => (
          <FormatPill
            key={option.value}
            type="button"
            $on={format === option.value}
            aria-pressed={format === option.value}
            title={option.hint}
            disabled={anyLoading}
            onClick={() => changeFormat(option.value)}
          >
            {option.label}
          </FormatPill>
        ))}
      </S.ChipWrap>

      {kinds.map((kind) => {
        const state = states[kind]
        const label = KIND_LABEL[kind]
        if (!state || state.status === 'loading') {
          return (
            <S.Group key={kind}>
              <S.GroupLabel>{label}</S.GroupLabel>
              <S.GroupBody aria-live="polite">
                <S.SkeletonCaption>{label} 초안을 쓰는 중…</S.SkeletonCaption>
                <S.SkeletonLine $width="78%" />
                <S.SkeletonLine $width="56%" />
              </S.GroupBody>
            </S.Group>
          )
        }
        if (state.status === 'error') {
          return (
            <S.Group key={kind}>
              <S.GroupLabel>{label}</S.GroupLabel>
              <S.GroupBody>
                <ErrorLine role="alert">{state.message}</ErrorLine>
                <div>
                  <S.TextLinkBtn type="button" onClick={() => void runKind(kind, format)}>
                    {label} 다시 만들기
                  </S.TextLinkBtn>
                </div>
              </S.GroupBody>
            </S.Group>
          )
        }
        const { draft } = state
        // 전개에는 요약 칸이 없어 넣지 않는다 — 넣지 않을 글은 미리보기에도 보이지 않는다
        const lead = kind === 'narrative' ? '' : toPlainText(draft.leadSummaryHtml)
        const hasContent = Boolean(lead) || draft.sections.length > 0
        const keepsExistingLead =
          (kind === 'background' && Boolean(event.background?.trim())) ||
          (kind === 'aftermath' && Boolean(event.aftermath?.trim()))
        return (
          <S.Group key={kind}>
            <S.GroupLabel>{label}</S.GroupLabel>
            <S.GroupBody>
              <S.CheckRow $dimmed={!picked.has(kind)}>
                <input
                  type="checkbox"
                  checked={picked.has(kind)}
                  disabled={!hasContent}
                  onChange={() => togglePick(kind)}
                />
                <span>
                  <S.RowMain>
                    {hasContent
                      ? `${label} 넣기${draft.sections.length > 0 ? ` · 단락 ${draft.sections.length}개` : ''}`
                      : `${label}에 쓸 내용을 찾지 못했습니다`}
                  </S.RowMain>
                  {keepsExistingLead && lead && <S.RowSub> · 이미 쓴 요약은 그대로 둡니다</S.RowSub>}
                </span>
              </S.CheckRow>
              {lead && !keepsExistingLead && <LeadPreview>{lead}</LeadPreview>}
              {draft.sections.length > 0 && (
                <SectionPreviewList>
                  {draft.sections.map((section, index) => (
                    <li key={`${kind}-${index}`}>
                      <SectionPreviewTitle>{section.title}</SectionPreviewTitle>
                      <SectionPreview contentHtml={section.contentHtml} />
                    </li>
                  ))}
                </SectionPreviewList>
              )}
              {hasContent && (
                <div>
                  <S.TextLinkBtn type="button" onClick={() => void runKind(kind, format)}>
                    {label} 다시 만들기
                  </S.TextLinkBtn>
                </div>
              )}
            </S.GroupBody>
          </S.Group>
        )
      })}

      <S.Footer>
        <S.Meta>
          {pickedKinds.length > 0
            ? `${pickedKinds.map((kind) => KIND_LABEL[kind]).join('·')}을 넣습니다`
            : anyLoading
              ? '초안이 오는 대로 여기에 보입니다'
              : '넣을 갈래를 골라 주세요'}
        </S.Meta>
        <S.FooterActions>
          <S.GhostBtn type="button" onClick={onClose}>
            닫기
          </S.GhostBtn>
          <S.PrimaryBtn type="button" disabled={pickedKinds.length === 0} onClick={apply}>
            <FiCheck size={13} aria-hidden />
            {pickedKinds.length > 0 ? `고른 ${pickedKinds.length}갈래 넣기` : '넣기'}
          </S.PrimaryBtn>
        </S.FooterActions>
      </S.Footer>
    </S.Panel>
  )
}

/** 단락 미리보기 — 요약 문단은 두 줄로 줄이고, '항목: 내용' 목록은 줄마다 굵은 항목으로 보인다 */
function SectionPreview({ contentHtml }: { contentHtml: string }) {
  const lines = htmlToNarrativeText(contentHtml).split('\n').filter((line) => line.trim())
  const prose = lines.filter((line) => !line.startsWith('* ')).join(' ')
  const items = lines
    .filter((line) => line.startsWith('* '))
    .map((line) => {
      const text = line.slice(2)
      const labeled = /^([^:：]{1,40}?)\s*[:：]\s+(.+)$/.exec(text)
      return labeled ? { label: labeled[1], body: labeled[2] } : { label: null, body: text }
    })
  return (
    <>
      {prose && <SectionPreviewBody>{prose}</SectionPreviewBody>}
      {items.length > 0 && (
        <PreviewItems>
          {items.map((item, index) => (
            <li key={index}>
              {item.label && <strong>{item.label}</strong>}
              {item.label ? `: ${item.body}` : item.body}
            </li>
          ))}
        </PreviewItems>
      )}
    </>
  )
}

const PreviewItems = styled.ul`
  margin: 2px 0 0;
  padding-left: 16px;
  list-style: disc;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};

  li {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const ErrorLine = styled.p`
  margin: 0;
  padding-top: 4px;
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.error};
`

const LeadPreview = styled.p`
  margin: 0 0 2px 22px;
  font-size: 12.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

/* 단락 목록 — 카드 없이 왼쪽 가는 선 하나로 묶는다 */
const SectionPreviewList = styled.ol`
  margin: 2px 0 2px 22px;
  padding: 0 0 0 12px;
  list-style: none;
  border-left: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const SectionPreviewTitle = styled.span`
  display: block;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

/* 양식 고르기 — 빈 칸 채우기의 키워드 칩과 같은 모양, 꺼진 쪽에 취소선만 없다 */
const FormatPill = styled(S.ToggleChip)`
  text-decoration: none;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const SectionPreviewBody = styled.span`
  display: -webkit-box;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`
