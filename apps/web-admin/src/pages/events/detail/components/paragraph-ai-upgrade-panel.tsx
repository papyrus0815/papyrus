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
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import type { EventNarrativeGroundedRef } from '@/shared/api/ai-copilot'
import {
  SHARED_AI_ASSIST_CHOICES,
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

  const runParagraphAsk = async (overrideQuestion?: string) => {
    const query = (overrideQuestion ?? questionText).trim()
    if (!query || loading) return
    setLoading(true)
    try {
      const { askEventNarrativeQa } = await import('@/shared/api/ai-copilot')
      const latestBaseText =
        turns.length > 0 && !turns[turns.length - 1].applied
          ? plainTextToHtmlParagraphs(turns[turns.length - 1].upgradedText)
          : paragraphContentHtml
      const latestBaseTitle =
        turns.length > 0 && !turns[turns.length - 1].applied
          ? turns[turns.length - 1].upgradedTitle
          : paragraphTitle

      const res = await askEventNarrativeQa({
        eventId,
        targetKind,
        question: query,
        selectedExcerpt: activeExcerpt,
        targetSectionIndex: paragraphIndex,
        paragraphTitle: latestBaseTitle,
        paragraphContentHtml: latestBaseText,
        currentLeadHtml: currentLeadHtml ?? null,
        currentSections: allSections.map((sec) => ({
          title: sec.title,
          contentHtml: sec.contentHtml,
        })),
        history: turns.slice(-3).map((turnItem) => ({
          question: turnItem.question,
          answer: turnItem.answer,
        })),
        preferredModel: selectedModel,
      })

      const nextTurn: ParagraphQaTurn = {
        id: `pqa-${Date.now()}`,
        question: query,
        excerpt: activeExcerpt,
        answer: res.answer,
        upgradedTitle: res.upgradedParagraph.title || paragraphTitle,
        upgradedText: stripHtmlTags(res.upgradedParagraph.contentHtml),
        appendOnlyText: stripHtmlTags(res.appendDraft.contentHtml),
        followUpSuggestions: res.followUpSuggestions ?? [],
        groundedRefs: res.groundedRefs ?? [],
        latencyMs: res.latencyMs,
        applied: false,
      }
      setTurns((prev) => [...prev, nextTurn])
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
          <FiMessageSquare size={12} aria-hidden />
          <span>질문 · {paragraphLabel} 업그레이드</span>
        </TriggerBtn>
      </TriggerRow>
    )
  }

  return (
    <DrawerCard role="region" aria-label={`${paragraphLabel} AI 질문 및 업그레이드`}>
      <DrawerHeader>
        <HeaderTitleWrap>
          <ParagraphBadge>{paragraphLabel}</ParagraphBadge>
          <HeaderSubText>
            이 단락에 적힌 내용에 대해 물어보고, 답변 맥락을 녹여 이 단락을 바로 업그레이드합니다
          </HeaderSubText>
        </HeaderTitleWrap>

        <HeaderRight>
          <ModelSelect
            aria-label="단락 업그레이드 AI 모델"
            value={selectedModel}
            onChange={(ev) => {
              const nextModel = ev.target.value
              setSelectedModel(nextModel)
              savePreferredAiModel(nextModel)
            }}
          >
            {SHARED_AI_ASSIST_CHOICES.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </ModelSelect>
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
        <ExcerptRow>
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
        </ExcerptRow>
      )}

      <QuickChipsRow>
        {quickUpgradePrompts.map((promptItem) => (
          <QuickChip
            key={promptItem}
            type="button"
            disabled={loading}
            onClick={() => {
              setQuestionText(promptItem)
              void runParagraphAsk(promptItem)
            }}
          >
            ✦ {promptItem}
          </QuickChip>
        ))}
      </QuickChipsRow>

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
          placeholder={`이 단락 내용 중 궁금한 점이나 더 보강하고 싶은 포인트를 적어 주세요 (⌘+Enter)`}
        />
        <AskSubmitBtn
          type="button"
          disabled={loading || !questionText.trim()}
          onClick={() => void runParagraphAsk()}
        >
          {loading ? (
            <>
              <SpinIcon size={13} aria-hidden />
              <span>분석 중…</span>
            </>
          ) : (
            <>
              <FiMessageSquare size={13} aria-hidden />
              <span>물어보기</span>
            </>
          )}
        </AskSubmitBtn>
      </InputRow>

      {turns.length > 0 && (
        <TurnList>
          {turns.map((turnItem, turnIdx) => {
            const isLatestTurn = turnIdx === turns.length - 1
            const upgradedHtml = plainTextToHtmlParagraphs(
              turnItem.upgradedText,
            )
            const appendOnlyHtml = plainTextToHtmlParagraphs(
              turnItem.appendOnlyText,
            )
            return (
              <TurnBox key={turnItem.id}>
                <QuestionLine>
                  <span className="q-tag">질문</span>
                  <strong>{turnItem.question}</strong>
                  <span className="q-ms">
                    {(turnItem.latencyMs / 1000).toFixed(1)}초
                  </span>
                </QuestionLine>

                <AnswerBody>{turnItem.answer}</AnswerBody>

                {turnItem.groundedRefs.length > 0 && (
                  <RefStrip>
                    <RefLabel>
                      <FiBookOpen size={11} aria-hidden />
                      아카이브 근거
                    </RefLabel>
                    {turnItem.groundedRefs.map((refObj) => (
                      <RefPill key={refObj.refKey}>
                        [{refObj.refKey}] {refObj.title}
                        {refObj.locator ? ` · ${refObj.locator}` : ''}
                      </RefPill>
                    ))}
                  </RefStrip>
                )}

                {isLatestTurn && turnItem.followUpSuggestions.length > 0 && (
                  <QuickChipsRow>
                    {turnItem.followUpSuggestions.map((followItem) => (
                      <QuickChip
                        key={followItem}
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setQuestionText(followItem)
                          void runParagraphAsk(followItem)
                        }}
                      >
                        ↳ {followItem}
                      </QuickChip>
                    ))}
                  </QuickChipsRow>
                )}

                {isLatestTurn && (
                  <UpgradePreviewCard>
                    <UpgradePreviewHead>
                      <span className="up-label">
                        ✦ {paragraphLabel} 업그레이드 미리보기 (기존 내용 + 답변 맥락 통합 · 수정 가능)
                      </span>
                      <div className="up-tools">
                        <CompareToggleBtn
                          type="button"
                          onClick={() =>
                            setShowOriginalCompare((prev) => !prev)
                          }
                        >
                          <FiEye size={11.5} aria-hidden />
                          <span>
                            {showOriginalCompare ? '원문 접기' : '기존 원문 비교'}
                          </span>
                        </CompareToggleBtn>
                        {turnItem.applied && (
                          <AppliedBadge>
                            <FiCheck size={11} aria-hidden />
                            업그레이드 반영됨
                          </AppliedBadge>
                        )}
                      </div>
                    </UpgradePreviewHead>

                    {showOriginalCompare && (
                      <OriginalCompareBox>
                        <strong>기존 {paragraphLabel} 원문</strong>
                        <p>{plainOriginal}</p>
                      </OriginalCompareBox>
                    )}

                    {allowTitleEdit && (
                      <UpgradeTitleInput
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

                    <UpgradeBodyTextarea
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
                            title: turnItem.upgradedTitle.trim() || paragraphTitle,
                            contentHtml: upgradedHtml,
                          })
                          setTurns((prev) =>
                            prev.map((row) =>
                              row.id === turnItem.id
                                ? { ...row, applied: true }
                                : row,
                            ),
                          )
                          notify.success(`${paragraphLabel} 내용을 업그레이드했습니다.`)
                        }}
                      >
                        <FiCheck size={13} aria-hidden />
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
                  </UpgradePreviewCard>
                )}
              </TurnBox>
            )
          })}
        </TurnList>
      )}
    </DrawerCard>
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
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.28)'
        : 'rgba(79, 70, 229, 0.22)'};
  background: transparent;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 11.8px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0.86;
  transition: opacity 0.14s ease, background 0.14s ease, border-color 0.14s ease;

  &:hover {
    opacity: 1;
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  }
`

const DrawerCard = styled.div`
  margin-top: 8px;
  padding: 12px 14px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const ParagraphBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
`

const HeaderSubText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const HeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const ModelSelect = styled.select`
  padding: 3px 7px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 11.5px;
  font-weight: 600;
`

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
`

const ExcerptRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;

  button {
    display: inline-flex;
    padding: 0;
    border: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: pointer;
  }
`

const QuickChipsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const QuickChip = styled.button`
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.8px;
  font-weight: 500;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:disabled {
    opacity: 0.55;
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
  padding: 7px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.7)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.5;
  outline: none;

  &:focus {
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
  min-height: 38px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const TurnList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const TurnBox = styled.div`
  padding: 10px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const QuestionLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 7px;

  .q-tag {
    flex: 0 0 auto;
    padding: 1px 6px;
    border-radius: 999px;
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    font-size: 11px;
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

const AnswerBody = styled.div`
  padding: 8px 10px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(30, 41, 59, 0.55)'
      : 'rgba(248, 250, 252, 0.92)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.8px;
  line-height: 1.66;
  white-space: pre-line;
`

const RefStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  font-size: 11.2px;
`

const RefLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const RefPill = styled.span`
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  color: ${({ theme }) => theme.colors.text.secondary};
`

const UpgradePreviewCard = styled.div`
  padding: 10px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px dashed ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.45)' : 'rgba(248, 250, 252, 0.65)'};
  display: flex;
  flex-direction: column;
  gap: 7px;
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
    gap: 8px;
  }
`

const CompareToggleBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.2px;
  font-weight: 600;
  cursor: pointer;
`

const AppliedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
`

const OriginalCompareBox = styled.div`
  padding: 7px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.4)' : '#ffffff'};
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    display: block;
    margin-bottom: 3px;
    font-size: 11.2px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  p {
    margin: 0;
    white-space: pre-line;
  }
`

const UpgradeTitleInput = styled.input`
  width: 100%;
  padding: 5px 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const UpgradeBodyTextarea = styled.textarea`
  width: 100%;
  resize: vertical;
  padding: 7px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.5)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.62;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const UpgradeActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const ApplyUpgradePrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 13px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.3px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const AppendOnlyBtn = styled.button`
  display: inline-flex;
  align-items: center;
  padding: 6px 11px;
  border-radius: ${RADIUS.SM};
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
