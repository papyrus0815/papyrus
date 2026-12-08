/**
 * 사건 상세 'AI로 배경·전개·여파 한 번에 쓰기'.
 *
 * 세 갈래를 **한 요청**에서 나눠 쓴다(POST /ai/assist/event-narrative-compose). 예전에는 갈래마다 서로 모르는
 * 요청 세 개를 동시에 보내, 같은 사실이 세 갈래에 다 나오고 갈래마다 긴 요약이 붙었다. 서버가 앞 갈래·이미 써 둔
 * 서술과 겹치는 문장, 오늘 이후 시기의 단락을 걸러서 준다. 미리 본 뒤 고른 갈래만 `onPatch` 한 번으로 넣는다.
 *
 * - 묶음 사건은 전개 자리가 하위 사건이라 배경·여파만 만든다.
 * - 한 갈래만 다시 만들 때는 화면에 떠 있는 다른 갈래 초안을 함께 보내 겹치지 않게 한다.
 * - 이미 있는 서술 단락은 id째 그대로 두고 새 단락을 뒤에 붙인다 — 이미 쓴 배경·여파 요약은 덮지 않는다.
 * - 미리보기는 글자만(태그를 걷어 React 텍스트로) — 저장은 AI가 준 HTML 그대로.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { FiCheck, FiCpu, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { ledgerHairline } from '@/entities/event/ui/ledger-tokens'
import { syncAiVectorsIncremental } from '@/shared/api/ai-copilot'
import {
  composeEventNarrative,
  type NarrativeComposeKindDraft,
  type NarrativeComposeRef,
  type NarrativeComposeResponse,
} from '@/shared/api/event-narrative-compose'
import type { UpdateEventDto } from '@/shared/api/events'
import { describeAiErrorForUser } from '@/shared/lib/ai-error-presenter'
import { AiModelSelectDropdown } from '@/shared/ui/ai-form-assist-bar'
import {
  getSavedPreferredAiFormModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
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
  | { status: 'done'; draft: NarrativeComposeKindDraft }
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
function hasDraftContent(kind: SectionKind, draft: NarrativeComposeKindDraft): boolean {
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
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiFormModel() ?? '',
  )
  const [groundedRefs, setGroundedRefs] = useState<NarrativeComposeRef[]>([])
  const startedRef = useRef(false)
  const startedAtRef = useRef(Date.now())
  const [elapsedMs, setElapsedMs] = useState<number | null>(null)

  /** 서버가 걸러 낸 것 — 겹친 문장·미래 시기 단락 */
  const [filterNote, setFilterNote] = useState<string | null>(null)
  const statesRef = useRef(states)
  useEffect(() => {
    statesRef.current = states
  }, [states])

  const applyResponse = useCallback(
    (runKinds: SectionKind[], response: NarrativeComposeResponse) => {
      if (response.fallbackNotice) notify.info(response.fallbackNotice)
      if (Array.isArray(response.groundedRefs) && response.groundedRefs.length > 0) {
        setGroundedRefs(response.groundedRefs)
      }
      const notes = [
        response.removedRepeats > 0 ? `겹치는 문장 ${response.removedRepeats}개를 뺐습니다` : null,
        response.droppedFutureSections > 0
          ? `오늘 이후 시기의 단락 ${response.droppedFutureSections}개를 뺐습니다`
          : null,
      ].filter(Boolean)
      setFilterNote(notes.length > 0 ? notes.join(' · ') : null)
      setStates((prev) => {
        const next = { ...prev }
        for (const kind of runKinds) {
          const draft = response.drafts.find((item) => item.targetKind === kind)
          next[kind] = response.errorDetail
            ? { status: 'error', message: response.errorDetail }
            : { status: 'done', draft: draft ?? { targetKind: kind, leadSummaryHtml: '', sections: [] } }
        }
        return next
      })
      setPicked((prev) => {
        const next = new Set(prev)
        for (const kind of runKinds) {
          const draft = response.drafts.find((item) => item.targetKind === kind)
          if (!response.errorDetail && draft && hasDraftContent(kind, draft)) next.add(kind)
          else next.delete(kind)
        }
        return next
      })
    },
    [],
  )

  /** runKinds를 한 요청으로 — 한 갈래만이면 화면의 다른 갈래 초안을 '겹치지 말 것'으로 보낸다 */
  const runKinds = useCallback(
    async (
      runKindsList: SectionKind[],
      runFormat: NarrativeFormat,
      overrideModel?: string,
    ) => {
      setStates((prev) => {
        const next = { ...prev }
        for (const kind of runKindsList) next[kind] = { status: 'loading' }
        return next
      })
      const avoidTexts = kinds
        .filter((kind) => !runKindsList.includes(kind))
        .flatMap((kind) => {
          const state = statesRef.current[kind]
          if (state?.status !== 'done') return []
          return [
            toPlainText(state.draft.leadSummaryHtml),
            ...state.draft.sections.map((section) => toPlainText(section.contentHtml)),
          ].filter(Boolean)
        })
      const modelToSend = (overrideModel ?? selectedModel).trim()
      try {
        const response = await composeEventNarrative({
          eventId: event.id,
          kinds: runKindsList,
          format: runFormat,
          ...(modelToSend ? { preferredModel: modelToSend } : {}),
          ...(avoidTexts.length > 0 ? { avoidTexts } : {}),
        })
        applyResponse(runKindsList, response)
      } catch (caught) {
        const message =
          caught instanceof Error && caught.message ? caught.message : '서술 초안을 만들지 못했습니다.'
        setStates((prev) => {
          const next = { ...prev }
          for (const kind of runKindsList) next[kind] = { status: 'error', message }
          return next
        })
      }
    },
    [event.id, kinds, applyResponse, selectedModel],
  )

  const runAll = useCallback(
    (runFormat: NarrativeFormat, overrideModel?: string) => {
      startedAtRef.current = Date.now()
      setElapsedMs(null)
      void runKinds(kinds, runFormat, overrideModel).then(() =>
        setElapsedMs(Date.now() - startedAtRef.current),
      )
    },
    [runKinds, kinds],
  )
  const runKind = (kind: SectionKind, runFormat: NarrativeFormat) => runKinds([kind], runFormat)

  // 열리자마자 한 번 — 다시 만들기는 갈래별 버튼·양식 바꾸기가 맡는다
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    runAll(format)
  }, [runAll, format])

  const changeFormat = (next: NarrativeFormat) => {
    if (next === format) return
    setFormat(next)
    saveNarrativeFormat(next)
    setPicked(new Set())
    runAll(next)
  }

  const changeModel = (nextModel: string) => {
    setSelectedModel(nextModel)
    savePreferredAiModel(nextModel)
    setPicked(new Set())
    runAll(format, nextModel)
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
              ? '쓰는 중…'
              : elapsedMs != null
                ? `${(elapsedMs / 1000).toFixed(1)}초`
                : ''}
          </S.Meta>
        </S.TitleLine>
        <S.Controls>
          <AiModelSelectDropdown
            ariaLabel="AI 서술 모델 선택"
            value={selectedModel || 'gemini-3-flash-preview'}
            disabled={anyLoading}
            onChange={changeModel}
          />
          <S.CloseIconBtn type="button" onClick={onClose} aria-label={`${title} 닫기`} title="닫기">
            <FiX size={15} />
          </S.CloseIconBtn>
        </S.Controls>
      </S.HeaderRow>
      <S.Hint>
        사건 정본 기록과 아카이브·웹 검색 근거를 바탕으로 갈래마다 심층 서술을 나눠 씁니다. 같은 사실은
        한 갈래에만 두고, 이미 써 둔 단락과 겹치는 문장은 뺍니다. 체크한 갈래만 넣고, 넣은 뒤에도
        단락마다 고치거나 지울 수 있습니다.
      </S.Hint>
      {groundedRefs.length > 0 && !anyLoading && (
        <S.Meta>
          참고 근거 {groundedRefs.length}건:{' '}
          {groundedRefs
            .slice(0, 4)
            .map((refItem) => refItem.title)
            .join(' · ')}
        </S.Meta>
      )}
      {filterNote && !anyLoading && <S.Meta role="status">{filterNote}</S.Meta>}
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
          const errInfo = describeAiErrorForUser(state.message)
          return (
            <S.Group key={kind}>
              <S.GroupLabel>{label}</S.GroupLabel>
              <S.GroupBody>
                <ErrorStack role="alert">
                  <ErrorHeadRow>
                    {errInfo && (
                      <>
                        <ErrorCauseInline $severity={errInfo.severity}>
                          {errInfo.badgeLabel}
                        </ErrorCauseInline>
                        <ErrorHeadSep aria-hidden="true">·</ErrorHeadSep>
                      </>
                    )}
                    <ErrorHeadlineText>
                      {errInfo ? errInfo.headline : state.message}
                    </ErrorHeadlineText>
                  </ErrorHeadRow>
                  {errInfo && (
                    <ErrorGuideText>{errInfo.actionGuide}</ErrorGuideText>
                  )}
                </ErrorStack>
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
            ? `${pickedKinds.map((kind) => KIND_LABEL[kind]).join('·')}${
                // 마지막 갈래 이름의 받침 — 배경을 / 전개를 / 여파를
                pickedKinds[pickedKinds.length - 1] === 'background' ? '을' : '를'
              } 넣습니다`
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

const ErrorStack = styled.div`
  padding-top: 3px;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const ErrorHeadRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const ErrorCauseInline = styled.span<{ $severity: 'danger' | 'warn' }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme, $severity }) =>
    $severity === 'warn'
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#b45309'
      : theme.colors.error};

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
  }
`

const ErrorHeadSep = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ErrorHeadlineText = styled.span`
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ErrorGuideText = styled.p`
  margin: 0;
  padding-left: 11px;
  font-size: 11.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LeadPreview = styled.p`
  margin: 0 0 2px 22px;
  font-size: 12.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-line-clamp: 4;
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
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
`
