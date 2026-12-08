/**
 * 인물 상세 '전기' AI — 전기 제목 줄의 [AI]로 여는 납작한 패널(카드 안 카드 금지: 위아래 가는 선만).
 *
 * - 보강: 지금 전기에 없는 측면만 새 단락으로 받아 뒤에 덧붙인다(기존 단락은 건드리지 않는다).
 * - 새로 쓰기: 전기 전체를 받아, 비어 있으면 그대로 저장하고 있으면 바꾸거나(확인) 뒤에 덧붙인다.
 * AI는 등록된 생몰·가족·재임·사건·관계·기존 전기를 근거로 쓴다(서버가 DB에서 읽는다). 받은 단락은 미리 보고
 * 고른 것만 저장한다 — 저장은 전기 섹션 편집기의 저장 경로를 그대로 쓴다(onApply).
 */
import { useEffect, useState } from 'react'

import { FiCheck, FiRefreshCw, FiX, FiZap } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { sectionActionButtonCss } from './person-detail-panel.styles'

import {
  type PersonBiographyAssistMode,
  type PersonBiographyDraftSection,
  assistPersonBiography,
} from '@/shared/api/ai-copilot'
import { confirm } from '@/shared/ui/confirm-dialog'

const SECTION_TYPE_LABELS: Record<PersonBiographyDraftSection['sectionType'], string> = {
  life: '생애',
  achievement: '업적',
  evaluation: '평가',
  anecdote: '일화',
  narrative: '기타',
}

/** 서버가 만든 문단 HTML → 미리보기용 문단 평문(마크업을 그대로 그리지 않는다) */
export function draftParagraphs(contentHtml: string): string[] {
  return contentHtml
    .split(/<\/p>/i)
    .map((chunk) =>
      chunk
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .trim(),
    )
    .filter(Boolean)
}

export type BiographyAiPlacement = 'append' | 'replace'

type FetchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      mode: PersonBiographyAssistMode
      sections: PersonBiographyDraftSection[]
      modelName: string
      fallbackNotice: string | null
    }

export function PersonBiographyAiComposer({
  personId,
  personName,
  existingCount,
  onApply,
  onClose,
}: {
  personId: string
  /** 안내 문구용 */
  personName?: string
  /** 지금 전기 단락 수 — 0이면 '새로 쓰기'만 */
  existingCount: number
  onApply: (
    sections: PersonBiographyDraftSection[],
    placement: BiographyAiPlacement,
  ) => void
  onClose: () => void
}) {
  const hasExisting = existingCount > 0
  const [mode, setMode] = useState<PersonBiographyAssistMode>(
    hasExisting ? 'enrich' : 'write',
  )
  const [focusPrompt, setFocusPrompt] = useState('')
  const [fetchState, setFetchState] = useState<FetchState>({ status: 'idle' })
  const [selected, setSelected] = useState<Set<number>>(new Set())

  // 전기가 다 지워져 비면 보강할 것이 없다
  useEffect(() => {
    if (!hasExisting) setMode('write')
  }, [hasExisting])

  const requestDraft = async () => {
    setFetchState({ status: 'loading' })
    try {
      const response = await assistPersonBiography({
        personId,
        mode,
        focusPrompt: focusPrompt.trim() || undefined,
      })
      if (response.sections.length === 0) {
        setFetchState({
          status: 'error',
          message: response.errorDetail || 'AI가 단락을 쓰지 못했습니다.',
        })
        return
      }
      setSelected(new Set(response.sections.map((_, index) => index)))
      setFetchState({
        status: 'ready',
        mode: response.mode,
        sections: response.sections,
        modelName: response.modelName,
        fallbackNotice: response.fallbackNotice ?? null,
      })
    } catch (error) {
      setFetchState({
        status: 'error',
        message:
          error instanceof Error && error.message
            ? `AI 전기 초안을 받지 못했습니다: ${error.message}`
            : 'AI 전기 초안을 받지 못했습니다.',
      })
    }
  }

  const toggleSection = (index: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })

  const apply = async (placement: BiographyAiPlacement) => {
    if (fetchState.status !== 'ready') return
    const chosen = fetchState.sections.filter((_, index) => selected.has(index))
    if (chosen.length === 0) return
    if (placement === 'replace' && hasExisting) {
      const ok = await confirm({
        title: '전기 바꾸기',
        message: `지금 전기 단락 ${existingCount}개를 지우고 AI 단락 ${chosen.length}개로 바꿀까요? 되돌릴 수 없습니다.`,
        confirmLabel: '바꾸기',
        danger: true,
      })
      if (!ok) return
    }
    onApply(chosen, placement)
    onClose()
  }

  const loading = fetchState.status === 'loading'
  const selectedCount = selected.size

  return (
    <Panel role="region" aria-label="전기 AI 작성">
      <PanelHead>
        <PanelTitle>
          <FiZap size={13} aria-hidden="true" />
          전기 AI
        </PanelTitle>
        <ModeGroup role="radiogroup" aria-label="작성 방식">
          {hasExisting && (
            <ModeBtn
              type="button"
              role="radio"
              aria-checked={mode === 'enrich'}
              $active={mode === 'enrich'}
              disabled={loading}
              onClick={() => setMode('enrich')}
            >
              부족한 부분 보강
            </ModeBtn>
          )}
          <ModeBtn
            type="button"
            role="radio"
            aria-checked={mode === 'write'}
            $active={mode === 'write'}
            disabled={loading}
            onClick={() => setMode('write')}
          >
            {hasExisting ? '전체 새로 쓰기' : '전기 쓰기'}
          </ModeBtn>
        </ModeGroup>
        <CloseBtn type="button" aria-label="전기 AI 닫기" onClick={onClose}>
          <FiX size={14} aria-hidden="true" />
        </CloseBtn>
      </PanelHead>

      <Hint>
        {mode === 'enrich'
          ? '지금 전기에 없거나 짧게 지나간 내용만 새 단락으로 받아 뒤에 덧붙입니다.'
          : `${personName ? `${personName}의 ` : ''}생애·업적·평가를 단락으로 새로 씁니다.`}{' '}
        등록된 생몰·가족·재임·사건·관계를 근거로 씁니다.
      </Hint>

      <FocusRow>
        <FocusInput
          value={focusPrompt}
          onChange={(event) => setFocusPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && !loading) {
              event.preventDefault()
              void requestDraft()
            }
          }}
          placeholder="더 다룰 내용 (선택) — 예: 임진왜란 시기를 자세히"
          aria-label="더 다룰 내용"
          maxLength={500}
          disabled={loading}
        />
        <PrimaryBtn type="button" onClick={() => void requestDraft()} disabled={loading}>
          {loading ? (
            '쓰는 중…'
          ) : fetchState.status === 'ready' ? (
            <>
              <FiRefreshCw size={12} aria-hidden="true" />
              다시 받기
            </>
          ) : (
            '초안 받기'
          )}
        </PrimaryBtn>
      </FocusRow>

      {loading && <StatusLine role="status">AI가 전기를 쓰고 있습니다 (10초 안팎)…</StatusLine>}
      {fetchState.status === 'error' && (
        <StatusLine role="alert" $error>
          {fetchState.message}
        </StatusLine>
      )}

      {fetchState.status === 'ready' && (
        <>
          <DraftList aria-label="AI 전기 단락">
            {fetchState.sections.map((section, index) => {
              const checked = selected.has(index)
              return (
                <DraftItem key={`${section.title}-${index}`} $dimmed={!checked}>
                  <DraftHead>
                    <DraftCheck
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSection(index)}
                      aria-label={`${section.title} 넣기`}
                    />
                    <TypeLabel>{SECTION_TYPE_LABELS[section.sectionType]}</TypeLabel>
                    <DraftTitle>{section.title}</DraftTitle>
                  </DraftHead>
                  <DraftBody>
                    {draftParagraphs(section.contentHtml).map((paragraph, paragraphIndex) => (
                      <p key={paragraphIndex}>{paragraph}</p>
                    ))}
                  </DraftBody>
                </DraftItem>
              )
            })}
          </DraftList>
          {fetchState.fallbackNotice && <Hint>{fetchState.fallbackNotice}</Hint>}
          <ApplyRow>
            <ModelNote>{fetchState.modelName}</ModelNote>
            {fetchState.mode === 'write' && hasExisting ? (
              <>
                <SecondaryBtn
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => void apply('append')}
                >
                  뒤에 덧붙이기
                </SecondaryBtn>
                <PrimaryBtn
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => void apply('replace')}
                >
                  <FiCheck size={12} aria-hidden="true" />
                  {selectedCount}개로 전기 바꾸기
                </PrimaryBtn>
              </>
            ) : (
              <PrimaryBtn
                type="button"
                disabled={selectedCount === 0}
                onClick={() => void apply('append')}
              >
                <FiCheck size={12} aria-hidden="true" />
                {hasExisting ? `${selectedCount}개 단락 덧붙이기` : `${selectedCount}개 단락 저장`}
              </PrimaryBtn>
            )}
          </ApplyRow>
        </>
      )}
    </Panel>
  )
}

const accent = (mode: string) => (mode === 'dark' ? '#e8e8e8' : '#171717')

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.default};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.default};
`

const PanelHead = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

const PanelTitle = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 750;
  color: ${({ theme }) => accent(theme.mode)};
`

const ModeGroup = styled.div`
  display: inline-flex;
  gap: 4px;
`

const ModeBtn = styled.button<{ $active: boolean }>`
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 650;
  border-radius: 999px;
  border: 1px solid transparent;
  background: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${({ $active, theme }) =>
    $active &&
    css`
      color: ${accent(theme.mode)};
      border-color: ${theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.45)' : 'rgba(128, 128, 128, 0.35)'};
    `}
  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
`

const CloseBtn = styled.button`
  margin-left: auto;
  display: inline-flex;
  padding: 4px;
  border: none;
  background: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Hint = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FocusRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
`

const FocusInput = styled.input`
  flex: 1 1 auto;
  min-width: 0;
  padding: 6px 0;
  font-size: 13px;
  border: none;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.default};
  background: none;
  color: ${({ theme }) => theme.colors.text.primary};
  &:focus {
    outline: none;
    border-bottom-color: ${({ theme }) => accent(theme.mode)};
  }
`

const PrimaryBtn = styled.button`
  ${sectionActionButtonCss}
  flex: 0 0 auto;
  border-color: ${({ theme }) => accent(theme.mode)};
  color: ${({ theme }) => accent(theme.mode)};
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

const SecondaryBtn = styled.button`
  ${sectionActionButtonCss}
  flex: 0 0 auto;
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

const StatusLine = styled.p<{ $error?: boolean }>`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme, $error }) =>
    $error ? (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c') : theme.colors.text.secondary};
`

const DraftList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
`

const DraftItem = styled.li<{ $dimmed: boolean }>`
  padding: 10px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.default};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.5 : 1)};
  transition: opacity 0.15s ease;
`

const DraftHead = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
`

const DraftCheck = styled.input`
  flex: 0 0 auto;
  margin: 0;
`

const TypeLabel = styled.span`
  flex: 0 0 auto;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DraftTitle = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const DraftBody = styled.div`
  margin: 6px 0 0 24px;
  font-size: 13px;
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.text.secondary};
  p {
    margin: 0 0 6px;
  }
  p:last-child {
    margin-bottom: 0;
  }
`

const ApplyRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
`

const ModelNote = styled.span`
  margin-right: auto;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
