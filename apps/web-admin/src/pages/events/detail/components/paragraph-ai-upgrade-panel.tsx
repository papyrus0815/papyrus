import { useEffect, useRef, useState } from 'react'

import {
  FiBookOpen,
  FiCheck,
  FiEye,
  FiMessageSquare,
  FiRefreshCw,
  FiX,
} from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

import {
  ledgerAccent,
  ledgerHairline,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import type { EventNarrativeGroundedRef } from '@/shared/api/ai-copilot'
import { AiModelSelectDropdown } from '@/shared/ui/ai-form-assist-bar'
import {
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { notify } from '@/shared/ui/toast'

function stripHtmlTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

function plainTextToHtmlParagraphs(rawText: string): string {
  const blocks = rawText
    .split(/\n{2,}|\r\n\r\n/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
  if (blocks.length === 0) return ''
  return blocks
    .map((block) => {
      const escaped = block
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')
      return `<p>${escaped}</p>`
    })
    .join('')
}

interface ParagraphQaTurn {
  id: string
  question: string
  excerpt: string | null
  answer: string
  upgradedTitle: string
  upgradedText: string
  appendOnlyText: string
  followUpSuggestions: string[]
  groundedRefs: EventNarrativeGroundedRef[]
  latencyMs: number
  applied: boolean
  /** AI 해설을 받지 못해 서버가 아카이브 근거 목록으로 대신 답한 경우 */
  isFallback: boolean
}

/** 서버가 AI 응답 없이 근거 목록으로 대신 답했을 때 돌려주는 모델명 */
const QA_FALLBACK_MODEL_NAME = 'papyrus-narrative-qa-guard'

/** 해설을 빈 줄 기준 문단으로 나눈다 — 한 덩어리로 뭉쳐 보이지 않게 */
function splitAnswerParagraphs(answer: string): string[] {
  return answer
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
}

export interface ParagraphAiUpgradePanelProps {
  eventId: string
  targetKind: 'background' | 'narrative' | 'aftermath'
  paragraphLabel: string
  paragraphIndex: number | null
  paragraphTitle: string
  paragraphContentHtml: string
  allowTitleEdit: boolean
  currentLeadHtml?: string | null
  allSections: ReadonlyArray<{ title: string; contentHtml: string }>
  externalOpenSignal?: {
    seq: number
    excerpt?: string | null
  } | null
  onUpgradeParagraph: (next: { title: string; contentHtml: string }) => void
  onAppendToParagraph: (appendHtml: string) => void
}

export function ParagraphAiUpgradePanel({
  eventId,
  targetKind,
  paragraphLabel,
  paragraphIndex,
  paragraphTitle,
  paragraphContentHtml,
  allowTitleEdit,
  currentLeadHtml,
  allSections,
  externalOpenSignal = null,
  onUpgradeParagraph,
  onAppendToParagraph,
}: ParagraphAiUpgradePanelProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )
  const [questionText, setQuestionText] = useState('')
  const [activeExcerpt, setActiveExcerpt] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [turns, setTurns] = useState<ParagraphQaTurn[]>([])
  const [showOriginalCompare, setShowOriginalCompare] = useState(false)

  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const handledSignalSeqRef = useRef(0)

  useEffect(() => {
    if (
      !externalOpenSignal ||
      externalOpenSignal.seq === handledSignalSeqRef.current
    ) {
      return
    }
    handledSignalSeqRef.current = externalOpenSignal.seq
    setIsOpen(true)
    setActiveExcerpt(externalOpenSignal.excerpt ?? null)
    window.setTimeout(() => {
      inputRef.current?.focus()
    }, 40)
  }, [externalOpenSignal])

  const plainOriginal = stripHtmlTags(paragraphContentHtml)
  if (!plainOriginal && !isOpen) {
    return null
  }

  const quickUpgradePrompts = activeExcerpt
    ? [
        '이 구절의 구체적인 배경·원인을 설명하고 단락 내용을 더 탄탄하게 업그레이드해줘',
        '이 구절과 관련된 당사국 입장·제도·조약 맥락을 보태어 이 단락을 보강해줘',
      ]
    : [
        '이 단락에서 빠진 구체적 경위·인과관계를 설명하고 단락 내용을 업그레이드해줘',
        '양측 당사국의 입장과 시대적 맥락을 보태어 이 단락을 더 깊이 있게 다듬어줘',
        '연도·제도·핵심 용어 설명을 보강해 이 단락의 완성도를 높여줘',
      ]

  const runParagraphAsk = async (
    overrideQuestion?: string,
    retry?: { turnId: string; excerpt: string | null },
  ) => {
    const query = (overrideQuestion ?? questionText).trim()
    if (!query || loading) return
    // 다시 시도면 실패한 문답은 맥락·기준 원문에서 빼고, 그때 지목했던 구절로 다시 묻는다
    const baseTurns = retry
      ? turns.filter((turnItem) => turnItem.id !== retry.turnId)
      : turns
    const excerptForQuery = retry ? retry.excerpt : activeExcerpt
    setLoading(true)
    try {
      const { askEventNarrativeQa } = await import('@/shared/api/ai-copilot')
      const lastTurn = baseTurns.length > 0 ? baseTurns[baseTurns.length - 1] : null
      const latestBaseText =
        lastTurn && !lastTurn.applied && !lastTurn.isFallback
          ? plainTextToHtmlParagraphs(lastTurn.upgradedText)
          : paragraphContentHtml
      const latestBaseTitle =
        lastTurn && !lastTurn.applied && !lastTurn.isFallback
          ? lastTurn.upgradedTitle
          : paragraphTitle

      const res = await askEventNarrativeQa({
        eventId,
        targetKind,
        question: query,
        selectedExcerpt: excerptForQuery,
        targetSectionIndex: paragraphIndex,
        paragraphTitle: latestBaseTitle,
        paragraphContentHtml: latestBaseText,
        currentLeadHtml: currentLeadHtml ?? null,
        currentSections: allSections.map((sec) => ({
          title: sec.title,
          contentHtml: sec.contentHtml,
        })),
        history: baseTurns
          .filter((turnItem) => !turnItem.isFallback)
          .slice(-3)
          .map((turnItem) => ({
          question: turnItem.question,
          answer: turnItem.answer,
        })),
        preferredModel: selectedModel,
      })

      const nextTurn: ParagraphQaTurn = {
        id: `pqa-${Date.now()}`,
        question: query,
        excerpt: excerptForQuery,
        answer: res.answer,
        upgradedTitle: res.upgradedParagraph.title || paragraphTitle,
        upgradedText: stripHtmlTags(res.upgradedParagraph.contentHtml),
        appendOnlyText: stripHtmlTags(res.appendDraft.contentHtml),
        followUpSuggestions: res.followUpSuggestions ?? [],
        groundedRefs: res.groundedRefs ?? [],
        latencyMs: res.latencyMs,
        applied: false,
        isFallback: res.modelName === QA_FALLBACK_MODEL_NAME,
      }
      setTurns((prev) => [
        ...(retry ? prev.filter((turnItem) => turnItem.id !== retry.turnId) : prev),
        nextTurn,
      ])
      setQuestionText('')
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice)
      }
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : '단락 질문·업그레이드 처리 중 오류가 발생했습니다.',
      )
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) {
    return (
      <TriggerRow>
        <TriggerBtn
          type="button"
          onClick={() => {
            setIsOpen(true)
            window.setTimeout(() => inputRef.current?.focus(), 40)
          }}
        >
          <FiMessageSquare size={12} aria-hidden="true" />
          <span>질문 · {paragraphLabel} 업그레이드</span>
        </TriggerBtn>
      </TriggerRow>
    )
  }

  return (
    <FlushDrawerSection
      role="region"
      aria-label={`${paragraphLabel} AI 질문 및 업그레이드`}
    >
      <DrawerHeader>
        <HeaderTitleWrap>
          <ParagraphTitle>{paragraphLabel} AI 보강</ParagraphTitle>
          <HeaderSubText>
            이 단락에 대해 질문하고 답변 맥락을 녹여 바로 보강합니다.
          </HeaderSubText>
        </HeaderTitleWrap>

        <HeaderRight>
          <AiModelSelectDropdown
            ariaLabel="단락 업그레이드 AI 모델"
            value={selectedModel}
            disabled={loading}
            onChange={(nextModel) => {
              setSelectedModel(nextModel)
              savePreferredAiModel(nextModel)
            }}
          />
          <CloseBtn
            type="button"
            aria-label={`${paragraphLabel} 질문창 닫기`}
            onClick={() => setIsOpen(false)}
          >
            <FiX size={14} />
          </CloseBtn>
        </HeaderRight>
      </DrawerHeader>

      {activeExcerpt && (
        <ExcerptLine>
          <span>
            선택 구절: “{activeExcerpt.slice(0, 100)}
            {activeExcerpt.length > 100 ? '…' : ''}”
          </span>
          <button
            type="button"
            aria-label="선택 구절 해제"
            onClick={() => setActiveExcerpt(null)}
          >
            <FiX size={11} />
          </button>
        </ExcerptLine>
      )}

      <QuickLinksRow>
        {quickUpgradePrompts.map((promptItem) => (
          <QuickLinkBtn
            key={promptItem}
            type="button"
            disabled={loading}
            onClick={() => {
              setQuestionText(promptItem)
              void runParagraphAsk(promptItem)
            }}
          >
            {promptItem}
          </QuickLinkBtn>
        ))}
      </QuickLinksRow>

      <InputRow>
        <AskTextarea
          ref={inputRef}
          rows={2}
          value={questionText}
          disabled={loading}
          onChange={(ev) => setQuestionText(ev.target.value)}
          onKeyDown={(keyEvent) => {
            if (
              (keyEvent.metaKey || keyEvent.ctrlKey) &&
              keyEvent.key === 'Enter'
            ) {
              keyEvent.preventDefault()
              void runParagraphAsk()
            }
          }}
          placeholder="이 단락 내용 중 궁금한 점이나 더 보강하고 싶은 포인트를 적어 주세요 (⌘+Enter)"
        />
        <AskSubmitBtn
          type="button"
          disabled={loading || !questionText.trim()}
          onClick={() => void runParagraphAsk()}
        >
          {loading ? (
            <>
              <SpinIcon size={13} aria-hidden="true" />
              <span>분석 중…</span>
            </>
          ) : (
            <span>물어보기</span>
          )}
        </AskSubmitBtn>
      </InputRow>

      {turns.length > 0 && (
        <TurnLedgerList>
          {turns.map((turnItem, turnIdx) => {
            const isLatestTurn = turnIdx === turns.length - 1
            const upgradedHtml = plainTextToHtmlParagraphs(
              turnItem.upgradedText,
            )
            const appendOnlyHtml = plainTextToHtmlParagraphs(
              turnItem.appendOnlyText,
            )
            return (
              <TurnLedgerRow key={turnItem.id}>
                <QuestionLine>
                  <span className="q-tag">Q.</span>
                  <strong>{turnItem.question}</strong>
                  <span className="q-ms">
                    {(turnItem.latencyMs / 1000).toFixed(1)}초
                  </span>
                </QuestionLine>

                {turnItem.isFallback && (
                  <FallbackLine role="status">
                    <span>
                      AI 해설을 받지 못해 아카이브 근거만 표시했습니다.
                    </span>
                    <RetryLinkBtn
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        void runParagraphAsk(turnItem.question, {
                          turnId: turnItem.id,
                          excerpt: turnItem.excerpt,
                        })
                      }
                    >
                      <FiRefreshCw size={11} aria-hidden="true" />
                      <span>다시 시도</span>
                    </RetryLinkBtn>
                  </FallbackLine>
                )}

                <AnswerFlushText $muted={turnItem.isFallback}>
                  {splitAnswerParagraphs(turnItem.answer).map(
                    (paragraphText, paragraphIdx) => (
                      <p key={paragraphIdx}>{paragraphText}</p>
                    ),
                  )}
                </AnswerFlushText>

                {turnItem.groundedRefs.length > 0 && (
                  <RefStrip>
                    <RefLabel>
                      <FiBookOpen size={11} aria-hidden="true" />
                      아카이브 근거:
                    </RefLabel>
                    {turnItem.groundedRefs.map((refObj) => (
                      <RefText key={refObj.refKey}>
                        [{refObj.refKey}] {refObj.title}
                        {refObj.locator ? ` (${refObj.locator})` : ''}
                      </RefText>
                    ))}
                  </RefStrip>
                )}

                {isLatestTurn && turnItem.followUpSuggestions.length > 0 && (
                  <QuickLinksRow>
                    {turnItem.followUpSuggestions.map((followItem) => (
                      <QuickLinkBtn
                        key={followItem}
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setQuestionText(followItem)
                          void runParagraphAsk(followItem)
                        }}
                      >
                        ↳ {followItem}
                      </QuickLinkBtn>
                    ))}
                  </QuickLinksRow>
                )}

                {isLatestTurn && !turnItem.isFallback && (
                  <UpgradeFlushSection>
                    <UpgradePreviewHead>
                      <span className="up-label">
                        {paragraphLabel} 업그레이드 초안 (바로 다듬기 가능)
                      </span>
                      <div className="up-tools">
                        <CompareLinkBtn
                          type="button"
                          onClick={() =>
                            setShowOriginalCompare((prev) => !prev)
                          }
                        >
                          <FiEye size={11.5} aria-hidden="true" />
                          <span>
                            {showOriginalCompare ? '원문 접기' : '기존 원문 비교'}
                          </span>
                        </CompareLinkBtn>
                        {turnItem.applied && (
                          <AppliedBadge>
                            <FiCheck size={11} aria-hidden="true" />
                            업그레이드 반영됨
                          </AppliedBadge>
                        )}
                      </div>
                    </UpgradePreviewHead>

                    {showOriginalCompare && (
                      <OriginalCompareFlush>
                        <strong>기존 {paragraphLabel} 원문</strong>
                        <p>{plainOriginal}</p>
                      </OriginalCompareFlush>
                    )}

                    {allowTitleEdit && (
                      <FlushTitleInput
                        type="text"
                        aria-label={`${paragraphLabel} 업그레이드 제목 편집`}
                        value={turnItem.upgradedTitle}
                        onChange={(ev) => {
                          const nextTitle = ev.target.value
                          setTurns((prev) =>
                            prev.map((row) =>
                              row.id === turnItem.id
                                ? { ...row, upgradedTitle: nextTitle }
                                : row,
                            ),
                          )
                        }}
                      />
                    )}

                    <FlushBodyTextarea
                      rows={4}
                      aria-label={`${paragraphLabel} 업그레이드 본문 편집`}
                      value={turnItem.upgradedText}
                      onChange={(ev) => {
                        const nextBody = ev.target.value
                        setTurns((prev) =>
                          prev.map((row) =>
                            row.id === turnItem.id
                              ? { ...row, upgradedText: nextBody }
                              : row,
                          ),
                        )
                      }}
                    />

                    <UpgradeActions>
                      <ApplyUpgradePrimaryBtn
                        type="button"
                        disabled={!upgradedHtml}
                        onClick={() => {
                          onUpgradeParagraph({
                            title:
                              turnItem.upgradedTitle.trim() || paragraphTitle,
                            contentHtml: upgradedHtml,
                          })
                          setTurns((prev) =>
                            prev.map((row) =>
                              row.id === turnItem.id
                                ? { ...row, applied: true }
                                : row,
                            ),
                          )
                          notify.success(
                            `${paragraphLabel} 내용을 업그레이드했습니다.`,
                          )
                        }}
                      >
                        <FiCheck size={13} aria-hidden="true" />
                        <span>{paragraphLabel} 업그레이드 적용</span>
                      </ApplyUpgradePrimaryBtn>

                      {appendOnlyHtml && (
                        <AppendOnlyBtn
                          type="button"
                          onClick={() => {
                            onAppendToParagraph(appendOnlyHtml)
                            setTurns((prev) =>
                              prev.map((row) =>
                                row.id === turnItem.id
                                  ? { ...row, applied: true }
                                  : row,
                              ),
                            )
                            notify.success(
                              `기존 ${paragraphLabel} 끝에 보충 문장만 덧붙였습니다.`,
                            )
                          }}
                        >
                          기존 글 유지하고 끝에만 덧붙이기
                        </AppendOnlyBtn>
                      )}
                    </UpgradeActions>
                  </UpgradeFlushSection>
                )}
              </TurnLedgerRow>
            )
          })}
        </TurnLedgerList>
      )}
    </FlushDrawerSection>
  )
}

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`

const SpinIcon = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`

const TriggerRow = styled.div`
  display: flex;
  align-items: center;
  margin-top: 2px;
`

const TriggerBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 11.8px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0.86;
  transition: opacity 0.14s ease;

  &:hover {
    opacity: 1;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

// Zero outer card — flat left accent bar & bottom rule only
const FlushDrawerSection = styled.div`
  margin-top: 8px;
  padding: 10px 0 12px 12px;
  border-left: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 9px;
`

const DrawerHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

const HeaderTitleWrap = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 7px;
`

const ParagraphTitle = styled.span`
  font-size: 12.8px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const HeaderSubText = styled.span`
  font-size: 11.8px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const HeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
`

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ExcerptLine = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding-left: 8px;
  border-left: 2px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;

  button {
    display: inline-flex;
    padding: 0;
    border: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: pointer;
  }
`

const QuickLinksRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px 12px;
`

const QuickLinkBtn = styled.button`
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const InputRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: stretch;

  @media (max-width: 640px) {
    flex-direction: column;
  }
`

const AskTextarea = styled.textarea`
  flex: 1 1 auto;
  min-height: 50px;
  resize: vertical;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#fafbfc'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.5;
  outline: none;

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const AskSubmitBtn = styled.button`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 14px;
  min-height: 36px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const TurnLedgerList = styled.div`
  display: flex;
  flex-direction: column;
`

const TurnLedgerRow = styled.div`
  padding: 10px 0;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const QuestionLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;

  .q-tag {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    font-size: 12px;
    font-weight: 700;
  }

  strong {
    flex: 1 1 auto;
    font-size: 12.8px;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  .q-ms {
    font-size: 11px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const AnswerFlushText = styled.div<{ $muted: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: ${({ theme, $muted }) =>
    $muted ? theme.colors.text.secondary : theme.colors.text.primary};
  font-size: ${({ $muted }) => ($muted ? '12.8px' : '14px')};
  line-height: 1.78;
  white-space: pre-line;
  word-break: keep-all;

  p {
    margin: 0;
  }
`

const FallbackLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  padding-left: 8px;
  border-left: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#92400e')};
  font-size: 12px;
  font-weight: 550;
`

const RetryLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled) {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

const RefStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 11.2px;
`

const RefLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 650;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const RefText = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const UpgradeFlushSection = styled.div`
  margin-top: 2px;
  padding-top: 9px;
  border-top: 1px dashed ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const UpgradePreviewHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;

  .up-label {
    font-size: 11.8px;
    font-weight: 700;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  .up-tools {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
`

const CompareLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const AppliedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
`

const OriginalCompareFlush = styled.div`
  padding-left: 8px;
  border-left: 2px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    display: block;
    margin-bottom: 2px;
    font-size: 11.2px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  p {
    margin: 0;
    white-space: pre-line;
  }
`

const FlushTitleInput = styled.input`
  width: 100%;
  padding: 4px 0;
  border: none;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  outline: none;

  &:focus {
    border-bottom-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const FlushBodyTextarea = styled.textarea`
  width: 100%;
  resize: vertical;
  padding: 5px 0;
  border: none;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.62;
  outline: none;

  &:focus {
    border-bottom-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const UpgradeActions = styled.div`
  padding-top: 2px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const ApplyUpgradePrimaryBtn = styled.button`
  height: 31px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 13px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const AppendOnlyBtn = styled.button`
  height: 31px;
  display: inline-flex;
  align-items: center;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`
