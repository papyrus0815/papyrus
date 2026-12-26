/**
 * 인물 상세 '전기' AI — 전기 제목 줄의 [AI]로 여는 납작한 패널(카드 안 카드 금지: 위아래 가는 선만).
 *
 * - 보강: 지금 전기에 없는 측면만 새 단락으로 받아 뒤에 덧붙인다(기존 단락은 건드리지 않는다).
 * - 새로 쓰기: 전기 전체를 받아, 비어 있으면 그대로 저장하고 있으면 바꾸거나(확인) 뒤에 덧붙인다.
 * AI는 등록된 생몰·가족·재임·사건·관계·기존 전기를 근거로 쓴다(서버가 DB에서 읽는다). 받은 단락은 미리 보고
 * 고른 것만 저장한다 — 저장은 전기 섹션 편집기의 저장 경로를 그대로 쓴다(onApply).
 */
import { useEffect, useState } from 'react'

import type { IconType } from 'react-icons'
import {
  LuArrowUp,
  LuCheck,
  LuCirclePlus,
  LuCrown,
  LuFileText,
  LuFlag,
  LuHandshake,
  LuHourglass,
  LuInfo,
  LuMessageCircle,
  LuRotateCw,
  LuScale,
  LuSparkles,
  LuSprout,
  LuSquarePen,
  LuTrophy,
  LuUsers,
  LuX,
} from 'react-icons/lu'
import styled, { css, keyframes } from 'styled-components'

import {
  type PersonBiographyAssistMode,
  type PersonBiographyDraftSection,
  assistPersonBiography,
} from '@/shared/api/ai-copilot'
import { confirm } from '@/shared/ui/confirm-dialog'
import { VisuallyHidden } from '@/shared/ui/visually-hidden'

const SECTION_TYPE_META: Record<
  PersonBiographyDraftSection['sectionType'],
  { label: string; Icon: IconType }
> = {
  life: { label: '생애', Icon: LuSprout },
  achievement: { label: '업적', Icon: LuTrophy },
  evaluation: { label: '평가', Icon: LuScale },
  anecdote: { label: '일화', Icon: LuMessageCircle },
  narrative: { label: '기타', Icon: LuFileText },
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

/**
 * AI가 근거로 읽을 기록의 개수 — 서버(ai-person-biography.service)가 읽는 묶음과 같은 갈래.
 * 패널 첫 화면에 보여 줘, 기록이 적으면 일반적인 글이 나온다는 것을 받기 전에 알 수 있게 한다.
 */
export interface BiographyAiGrounding {
  /** 짧은 생몰 표기(예: '1850–1920') — 모르면 null */
  lifespan: string | null
  /** 부모·배우자 */
  family: number
  /** 재위·재임 */
  tenures: number
  /** 연결된 사건 */
  events: number
  /** 인간관계 */
  relationships: number
}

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
  grounding,
  onApply,
  onClose,
}: {
  personId: string
  /** 안내 문구용 */
  personName?: string
  /** 근거 기록 개수 — 없으면 근거 줄을 그리지 않는다 */
  grounding?: BiographyAiGrounding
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
  /** 한 번이라도 초안을 받았는지 — 다시 요청하는 동안에도 버튼 이름을 '다시 받기'로 둔다 */
  const [received, setReceived] = useState(false)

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
      setReceived(true)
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
  const draftCount = fetchState.status === 'ready' ? fetchState.sections.length : 0
  const allSelected = draftCount > 0 && selectedCount === draftCount
  // 초안을 받은 뒤 방식을 바꾸면, 아래 단락은 예전 방식으로 받은 것임을 알린다(저장 버튼은 받은 방식을 따른다)
  const modeChangedAfterDraft = fetchState.status === 'ready' && fetchState.mode !== mode
  type Fact = { key: string; Icon: IconType; label: string; value: string }
  const countFact = (key: string, Icon: IconType, label: string, count: number): Fact[] =>
    count > 0 ? [{ key, Icon, label, value: String(count) }] : []
  // 0건은 그리지 않는다 — 있는 기록만 아이콘·숫자로
  const facts: Fact[] = grounding
    ? [
        ...(grounding.lifespan
          ? [{ key: 'life', Icon: LuHourglass, label: '생몰', value: grounding.lifespan }]
          : []),
        ...countFact('family', LuUsers, '부모·배우자', grounding.family),
        ...countFact('tenure', LuCrown, '재위·재임', grounding.tenures),
        ...countFact('event', LuFlag, '관련 사건', grounding.events),
        ...countFact('rel', LuHandshake, '인간관계', grounding.relationships),
      ]
    : []
  const thinRecords =
    grounding != null &&
    grounding.family + grounding.tenures + grounding.events + grounding.relationships < 2
  const toggleAll = () =>
    setSelected(
      allSelected
        ? new Set()
        : new Set(Array.from({ length: draftCount }, (_, index) => index)),
    )

  return (
    <Panel role="region" aria-label="전기 AI 작성">
      <PanelHead>
        <Badge aria-hidden="true">
          <LuSparkles size={14} />
        </Badge>
        <PanelTitle>AI로 전기 쓰기</PanelTitle>
        <CloseBtn type="button" aria-label="전기 AI 닫기" onClick={onClose}>
          <LuX size={16} aria-hidden="true" />
        </CloseBtn>
      </PanelHead>

      <Composer $disabled={loading}>
        <FocusInput
          rows={2}
          value={focusPrompt}
          onChange={(event) => setFocusPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.metaKey || event.ctrlKey) &&
              !event.nativeEvent.isComposing &&
              !loading
            ) {
              event.preventDefault()
              void requestDraft()
            }
          }}
          placeholder={`${personName ? `${personName}의 ` : ''}어떤 이야기를 더 담을까요? 비워 두면 고르게 써요`}
          aria-label="더 다룰 내용"
          maxLength={500}
          disabled={loading}
        />
        <ComposerBar>
          {hasExisting && (
            <Segmented role="radiogroup" aria-label="작성 방식">
              {(
                [
                  {
                    value: 'enrich' as const,
                    label: '부족한 부분 보강',
                    short: '보강',
                    Icon: LuCirclePlus,
                    desc: `지금 ${existingCount}개 단락에 없는 내용만 뒤에 덧붙여요`,
                  },
                  {
                    value: 'write' as const,
                    label: '전체 새로 쓰기',
                    short: '새로 쓰기',
                    Icon: LuSquarePen,
                    desc: '처음부터 다시 쓰고, 받은 뒤 바꿀지 덧붙일지 골라요',
                  },
                ]
              ).map((option) => (
                <SegmentBtn
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === option.value}
                  aria-label={option.label}
                  title={option.desc}
                  $active={mode === option.value}
                  disabled={loading}
                  onClick={() => setMode(option.value)}
                >
                  <option.Icon size={13} aria-hidden="true" />
                  {option.short}
                </SegmentBtn>
              ))}
            </Segmented>
          )}
          <SendBtn
            type="button"
            aria-label={received ? '다시 받기' : '초안 받기'}
            title={`${received ? '다시 받기' : '초안 받기'} (⌘↵)`}
            onClick={() => void requestDraft()}
            disabled={loading}
          >
            {received ? (
              <LuRotateCw size={15} aria-hidden="true" />
            ) : (
              <LuArrowUp size={17} aria-hidden="true" />
            )}
          </SendBtn>
        </ComposerBar>
      </Composer>

      {(facts.length > 0 || thinRecords) && (
        <Facts>
          <FactsLead>이 기록으로 써요</FactsLead>
          <FactList aria-label="근거로 쓸 기록">
            {facts.map((fact) => (
              <Fact key={fact.key} title={`${fact.label} ${fact.value}`}>
                <fact.Icon size={13} aria-hidden="true" />
                <VisuallyHidden>{fact.label} </VisuallyHidden>
                {fact.value}
              </Fact>
            ))}
          </FactList>
          {thinRecords && (
            <ThinNote>
              <LuInfo size={13} aria-hidden="true" />
              기록이 적어 짧게 나올 수 있어요
            </ThinNote>
          )}
        </Facts>
      )}

      {loading && (
        <LoadingBlock>
          <StatusLine role="status">
            <PulseIcon aria-hidden="true">
              <LuSparkles size={13} />
            </PulseIcon>
            쓰는 중이에요 · 10초쯤 걸려요
          </StatusLine>
          <SkeletonList aria-hidden="true">
            {[0, 1].map((index) => (
              <SkeletonItem key={index}>
                <SkeletonBar $w={index === 1 ? 22 : 30} $h={14} />
                <SkeletonBar $w={92} />
                <SkeletonBar $w={index === 1 ? 46 : 70} />
              </SkeletonItem>
            ))}
          </SkeletonList>
        </LoadingBlock>
      )}
      {fetchState.status === 'error' && (
        <StatusLine role="alert" $error>
          <LuInfo size={13} aria-hidden="true" />
          {fetchState.message}
        </StatusLine>
      )}

      {fetchState.status === 'ready' && (
        <>
          {modeChangedAfterDraft && (
            <StatusLine role="status">
              <LuInfo size={13} aria-hidden="true" />
              ‘{fetchState.mode === 'enrich' ? '보강' : '새로 쓰기'}’로 받은 초안이에요. 바꾼 방식은 다시 받아
              주세요
            </StatusLine>
          )}
          <DraftList aria-label="AI 전기 단락">
            {fetchState.sections.map((section, index) => {
              const checked = selected.has(index)
              const meta = SECTION_TYPE_META[section.sectionType] ?? SECTION_TYPE_META.narrative
              return (
                <DraftItem key={`${section.title}-${index}`} $dimmed={!checked}>
                  <DraftHead>
                    <HiddenCheck
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSection(index)}
                      aria-label={`${section.title} 넣기`}
                    />
                    <CheckMark $checked={checked} aria-hidden="true">
                      {checked && <LuCheck size={12} strokeWidth={3} />}
                    </CheckMark>
                    <DraftTitle>{section.title}</DraftTitle>
                    <TypeTag>
                      <meta.Icon size={12} aria-hidden="true" />
                      {meta.label}
                    </TypeTag>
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
          {fetchState.fallbackNotice && (
            <StatusLine>
              <LuInfo size={13} aria-hidden="true" />
              {fetchState.fallbackNotice}
            </StatusLine>
          )}
          <ApplyRow>
            <ApplyMeta title={fetchState.modelName}>
              {draftCount > 1 && (
                <SelectAllBtn type="button" onClick={toggleAll}>
                  {allSelected ? '모두 빼기' : '모두 넣기'}
                </SelectAllBtn>
              )}
              <span>
                {draftCount}개 중 {selectedCount}개 넣기
              </span>
            </ApplyMeta>
            {fetchState.mode === 'write' && hasExisting ? (
              <>
                <GhostBtn
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => void apply('append')}
                >
                  뒤에 덧붙이기
                </GhostBtn>
                <SolidBtn
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => void apply('replace')}
                >
                  <LuCheck size={14} aria-hidden="true" />
                  {selectedCount}개로 전기 바꾸기
                </SolidBtn>
              </>
            ) : (
              <SolidBtn
                type="button"
                disabled={selectedCount === 0}
                onClick={() => void apply('append')}
              >
                <LuCheck size={14} aria-hidden="true" />
                {hasExisting ? `${selectedCount}개 단락 덧붙이기` : `${selectedCount}개 단락 저장`}
              </SolidBtn>
            )}
          </ApplyRow>
        </>
      )}
    </Panel>
  )
}

const accent = (mode: string) => (mode === 'dark' ? '#e8e8e8' : '#171717')
const onAccent = (mode: string) => (mode === 'dark' ? '#171717' : '#ffffff')
/** AI 표시 — 단색 화면에 한 점만 부드러운 라벤더 */
const aiTint = (mode: string) =>
  mode === 'dark'
    ? { bg: 'rgba(167, 139, 250, 0.16)', fg: '#c4b5fd' }
    : { bg: 'rgba(139, 92, 246, 0.1)', fg: '#7c3aed' }

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0 20px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.default};
`

const PanelHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: ${({ theme }) => aiTint(theme.mode).bg};
  color: ${({ theme }) => aiTint(theme.mode).fg};
`

const PanelTitle = styled.h3`
  flex: 1 1 auto;
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CloseBtn = styled.button`
  display: inline-flex;
  padding: 5px;
  border: none;
  border-radius: 50%;
  background: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.background.secondary};
  }
`

/** 입력 상자 하나 — 글칸 + 아래 줄(방식·보내기). 패널 자체는 상자가 아니다(상자 안 상자 금지) */
const Composer = styled.div<{ $disabled: boolean }>`
  display: flex;
  flex-direction: column;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 16px;
  background: ${({ theme }) => theme.colors.background.primary};
  transition: border-color 0.15s ease;
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.text.tertiary};
  }
  ${({ $disabled }) =>
    $disabled &&
    css`
      opacity: 0.7;
    `}
`

const FocusInput = styled.textarea`
  min-height: 52px;
  padding: 14px 16px 4px;
  border: none;
  background: none;
  resize: none;
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.primary};
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    outline: none;
  }
`

const ComposerBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px 8px 10px;
`

const Segmented = styled.div`
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.secondary};
`

const SegmentBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  transition:
    background 0.15s ease,
    color 0.15s ease;
  ${({ $active, theme }) =>
    $active &&
    css`
      background: ${theme.colors.background.primary};
      color: ${theme.colors.text.primary};
      box-shadow: 0 1px 2px rgba(0, 0, 0, ${theme.mode === 'dark' ? 0.4 : 0.08});
    `}
  &:disabled {
    cursor: default;
  }
`

const SendBtn = styled.button`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  background: ${({ theme }) => accent(theme.mode)};
  color: ${({ theme }) => onAccent(theme.mode)};
  transition: transform 0.12s ease;
  &:hover:not(:disabled) {
    transform: scale(1.06);
  }
  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
`

const Facts = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding: 0 4px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FactsLead = styled.span``

const FactList = styled.ul`
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
`

const Fact = styled.li`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.secondary};
  svg {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const ThinNote = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
`

const LoadingBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const pulse = keyframes`
  0%, 100% { opacity: 0.45; transform: scale(0.92); }
  50% { opacity: 1; transform: scale(1.08); }
`

const PulseIcon = styled.span`
  display: inline-flex;
  color: ${({ theme }) => aiTint(theme.mode).fg};
  animation: ${pulse} 1.4s ease-in-out infinite;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const SkeletonList = styled.div`
  display: flex;
  flex-direction: column;
`

const SkeletonItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 0 16px 28px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.default};
  &:first-child {
    border-top: none;
  }
`

const shimmer = keyframes`
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
`

const SkeletonBar = styled.span<{ $w: number; $h?: number }>`
  display: block;
  width: ${({ $w }) => $w}%;
  max-width: ${({ $w }) => ($w / 100) * 46}em;
  height: ${({ $h }) => $h ?? 10}px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.secondary};
  animation: ${shimmer} 1.6s ease-in-out infinite;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const StatusLine = styled.p<{ $error?: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 0 4px;
  font-size: 12.5px;
  line-height: 1.6;
  word-break: keep-all;
  color: ${({ theme, $error }) =>
    $error ? (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c') : theme.colors.text.secondary};
  svg {
    flex: 0 0 auto;
  }
`

const DraftList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
`

/** 미리보기 단락 — 저장된 전기(SectionTitle 17px·SectionBody 15px/1.85·46em)와 같은 조판 */
const DraftItem = styled.li<{ $dimmed: boolean }>`
  padding: 18px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.default};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.45 : 1)};
  transition: opacity 0.15s ease;
  &:first-child {
    border-top: none;
    padding-top: 6px;
  }
`

const DraftHead = styled.label`
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
`

const HiddenCheck = styled.input`
  position: absolute;
  opacity: 0;
  width: 18px;
  height: 18px;
  margin: 0;
  cursor: pointer;
  &:focus-visible + span {
    outline: 2px solid ${({ theme }) => accent(theme.mode)};
    outline-offset: 2px;
  }
`

const CheckMark = styled.span<{ $checked: boolean }>`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 6px;
  border: 1.5px solid
    ${({ theme, $checked }) => ($checked ? accent(theme.mode) : theme.colors.text.tertiary)};
  background: ${({ theme, $checked }) => ($checked ? accent(theme.mode) : 'transparent')};
  color: ${({ theme }) => onAccent(theme.mode)};
  transition:
    background 0.12s ease,
    border-color 0.12s ease;
`

const DraftTitle = styled.span`
  min-width: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.primary};
`

const TypeTag = styled.span`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DraftBody = styled.div`
  max-width: 46em;
  margin: 10px 0 0 28px;
  font-size: 15px;
  line-height: 1.85;
  word-break: keep-all;
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.text.primary};
  p {
    margin: 0 0 10px;
  }
  p:last-child {
    margin-bottom: 0;
  }
  @media (max-width: 640px) {
    margin-left: 0;
  }
`

const ApplyRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
`

const ApplyMeta = styled.div`
  margin-right: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SelectAllBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const pillBtnCss = css`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 16px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
`

const SolidBtn = styled.button`
  ${pillBtnCss}
  border: none;
  background: ${({ theme }) => accent(theme.mode)};
  color: ${({ theme }) => onAccent(theme.mode)};
`

const GhostBtn = styled.button`
  ${pillBtnCss}
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.text.secondary};
  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.background.secondary};
  }
`
