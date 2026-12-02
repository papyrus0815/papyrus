import { useEffect, useRef, useState } from 'react'

import {
  FiBookOpen,
  FiCheck,
  FiCpu,
  FiMessageSquare,
  FiPlus,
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
import type {
  EventNarrativeGroundedRef,
  EventNarrativeSectionDraft,
} from '@/shared/api/ai-copilot'
import {
  SHARED_AI_ASSIST_CHOICES,
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { notify } from '@/shared/ui/toast'

const FOCUS_PRESETS_BY_KIND: Record<
  'background' | 'narrative' | 'aftermath',
  ReadonlyArray<{ label: string; prompt: string }>
> = {
  background: [
    {
      label: '시대 · 구조적 원인 중심',
      prompt:
        '장기적인 제도·사회·종교·경제적 모순과 선행 체제의 한계가 어떻게 누적되었는지 중심으로 서술해 주세요.',
    },
    {
      label: '당사국 외교 · 세력 갈등 중심',
      prompt:
        '참여 국가 및 진영 사이의 이해관계 충돌, 동맹 재편, 외교 교섭 결렬 과정을 중심으로 서술해 주세요.',
    },
    {
      label: '직접적 도화선 · 촉발 계기 중심',
      prompt:
        '사건 발생 직전의 결정적 계기와 초기 긴장 고조 과정을 시간 흐름에 따라 명확히 서술해 주세요.',
    },
  ],
  narrative: [
    {
      label: '발단 · 전환점 · 결말 시간순',
      prompt:
        '개막부터 주요 분수령과 최종 결말까지 시기별 핵심 국면으로 나누어 서술해 주세요.',
    },
    {
      label: '당사국 전략 · 의사결정 중심',
      prompt:
        '주요 행위자와 국가들의 핵심 결정·대응이 국면을 어떻게 바꾸었는지 중심으로 서술해 주세요.',
    },
  ],
  aftermath: [
    {
      label: '전후 체제 · 조약 변화 중심',
      prompt:
        '사건 직후 체결된 조약·법제 개편과 세력 균형 변화를 중심으로 정리해 주세요.',
    },
    {
      label: '장기적 역사 파장 중심',
      prompt:
        '단기 결과뿐 아니라 후속 사건과 국제·국내 질서에 남긴 중장기 영향을 나누어 정리해 주세요.',
    },
  ],
}

export interface NarrativeInquirySeed {
  seq: number
  excerpt?: string | null
  sectionIndex?: number | null
}

export interface EventNarrativeAiComposerProps {
  eventId: string
  eventTitle: string
  targetKind: 'background' | 'narrative' | 'aftermath'
  hasExistingLead: boolean
  hasExistingSections: boolean
  currentLeadHtml?: string | null
  currentSections?: ReadonlyArray<{ title: string; contentHtml: string }>
  inquirySeed?: NarrativeInquirySeed | null
  onApply: (payload: {
    mode: 'both' | 'sections-append' | 'sections-replace' | 'lead-only'
    leadSummaryHtml: string
    sections: EventNarrativeSectionDraft[]
  }) => void
  onAppendFromQa?: (payload: {
    appendKind: 'new-section' | 'append-to-target'
    targetSectionIndex: number | null
    title: string
    contentHtml: string
  }) => void
  onClose: () => void
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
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

interface EditableSectionDraft {
  id: string
  checked: boolean
  title: string
  contentText: string
}

interface QaTurnRecord {
  id: string
  question: string
  excerpt: string | null
  answer: string
  appendTitle: string
  appendText: string
  followUpSuggestions: string[]
  groundedRefs: EventNarrativeGroundedRef[]
  latencyMs: number
  appended: boolean
}

export function EventNarrativeAiComposer({
  eventId,
  eventTitle,
  targetKind,
  hasExistingLead,
  hasExistingSections,
  currentLeadHtml,
  currentSections = [],
  inquirySeed = null,
  onApply,
  onAppendFromQa,
  onClose,
}: EventNarrativeAiComposerProps) {
  const hasAnyExistingProse = hasExistingLead || hasExistingSections
  const [composerMode, setComposerMode] = useState<'qa' | 'draft'>(() =>
    inquirySeed || hasAnyExistingProse ? 'qa' : 'draft',
  )

  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )

  // --- Draft mode state ---
  const [focusPrompt, setFocusPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [leadDraftText, setLeadDraftText] = useState('')
  const [editableSections, setEditableSections] = useState<
    EditableSectionDraft[]
  >([])
  const [draftMeta, setDraftMeta] = useState<{
    latencyMs: number
    groundedRefs: EventNarrativeGroundedRef[]
  } | null>(null)

  // --- Q&A + Append mode state ---
  const [qaQuestion, setQaQuestion] = useState('')
  const [activeExcerpt, setActiveExcerpt] = useState<string | null>(
    () => inquirySeed?.excerpt ?? null,
  )
  const [targetSectionIdx, setTargetSectionIdx] = useState<number | null>(
    () => inquirySeed?.sectionIndex ?? null,
  )
  const [qaLoading, setQaLoading] = useState(false)
  const [qaTurns, setQaTurns] = useState<QaTurnRecord[]>([])
  const qaInputRef = useRef<HTMLTextAreaElement | null>(null)
  const handledSeedSeqRef = useRef<number>(inquirySeed?.seq ?? 0)

  useEffect(() => {
    if (!inquirySeed || inquirySeed.seq === handledSeedSeqRef.current) return
    handledSeedSeqRef.current = inquirySeed.seq
    setComposerMode('qa')
    setActiveExcerpt(inquirySeed.excerpt ?? null)
    setTargetSectionIdx(inquirySeed.sectionIndex ?? null)
    window.setTimeout(() => {
      qaInputRef.current?.focus()
    }, 40)
  }, [inquirySeed])

  const kindLabel =
    targetKind === 'background'
      ? '배경'
      : targetKind === 'narrative'
        ? '전개'
        : '여파'

  const presets = FOCUS_PRESETS_BY_KIND[targetKind]

  const qaQuickQuestions = activeExcerpt
    ? [
        '이 구절의 구체적인 역사적·제도적 배경과 원인을 설명해줘',
        '이 구절과 연결된 조약·법령이나 당사국 간 이해관계를 더 자세히 알려줘',
        '이 내용 앞뒤로 빠진 핵심 맥락이 있다면 보충해줘',
      ]
    : [
        `현재 적혀 있는 ${kindLabel}에서 빠진 선행 원인이나 도화선이 있는지 점검해줘`,
        `당사국·세력 양측의 입장과 외교적 갈등 구도를 더 자세히 설명해줘`,
        `관련된 조약·제도·경제적 배경을 보충 단락으로 정리해줘`,
      ]

  const handleGenerate = async (overridePrompt?: string) => {
    if (loading) return
    const promptToSend = (overridePrompt ?? focusPrompt).trim()
    setLoading(true)
    try {
      const { assistEventNarrative } = await import('@/shared/api/ai-copilot')
      const res = await assistEventNarrative({
        eventId,
        targetKind,
        focusPrompt: promptToSend || undefined,
        preferredModel: selectedModel,
      })
      setLeadDraftText(stripHtmlTags(res.leadSummaryHtml))
      setEditableSections(
        res.sections.map((sec, idx) => ({
          id: `sec-${idx}-${Date.now()}`,
          checked: true,
          title: sec.title,
          contentText: stripHtmlTags(sec.contentHtml),
        })),
      )
      setDraftMeta({
        latencyMs: res.latencyMs,
        groundedRefs: res.groundedRefs ?? [],
      })
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice)
      }
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : `AI ${kindLabel} 초안 생성 중 오류가 발생했습니다.`,
      )
    } finally {
      setLoading(false)
    }
  }

  const handleAskQuestion = async (overrideQuestion?: string) => {
    const questionText = (overrideQuestion ?? qaQuestion).trim()
    if (!questionText || qaLoading) return
    setQaLoading(true)
    try {
      const { askEventNarrativeQa } = await import('@/shared/api/ai-copilot')
      const res = await askEventNarrativeQa({
        eventId,
        targetKind,
        question: questionText,
        selectedExcerpt: activeExcerpt,
        targetSectionIndex: targetSectionIdx,
        currentLeadHtml: currentLeadHtml ?? null,
        currentSections: currentSections.map((sec) => ({
          title: sec.title,
          contentHtml: sec.contentHtml,
        })),
        history: qaTurns.slice(-3).map((turn) => ({
          question: turn.question,
          answer: turn.answer,
        })),
        preferredModel: selectedModel,
      })
      const newTurn: QaTurnRecord = {
        id: `qa-${Date.now()}`,
        question: questionText,
        excerpt: activeExcerpt,
        answer: res.answer,
        appendTitle: res.appendDraft.title,
        appendText: stripHtmlTags(res.appendDraft.contentHtml),
        followUpSuggestions: res.followUpSuggestions ?? [],
        groundedRefs: res.groundedRefs ?? [],
        latencyMs: res.latencyMs,
        appended: false,
      }
      setQaTurns((prev) => [...prev, newTurn])
      setQaQuestion('')
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice)
      }
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : `${kindLabel} 질문 처리 중 오류가 발생했습니다.`,
      )
    } finally {
      setQaLoading(false)
    }
  }

  const selectedSections: EventNarrativeSectionDraft[] = editableSections
    .filter((item) => item.checked && item.contentText.trim().length > 0)
    .map((item) => ({
      title: item.title.trim() || `${kindLabel} 단락`,
      contentHtml: plainTextToHtmlParagraphs(item.contentText),
    }))

  const builtLeadHtml = plainTextToHtmlParagraphs(leadDraftText)

  const targetSectionLabel =
    targetSectionIdx != null && currentSections[targetSectionIdx]
      ? `${targetSectionIdx + 1}단락${currentSections[targetSectionIdx].title.trim() ? ` (${currentSections[targetSectionIdx].title.trim()})` : ''}`
      : targetKind === 'narrative'
        ? null
        : `${kindLabel} 개괄 요약`

  return (
    <ComposerCard role="region" aria-label={`AI ${kindLabel} 도우미`}>
      <ComposerTopRow>
        <ModeTabs role="tablist" aria-label="AI 도우미 작업 방식">
          <ModeTabBtn
            type="button"
            role="tab"
            aria-selected={composerMode === 'qa'}
            $active={composerMode === 'qa'}
            onClick={() => setComposerMode('qa')}
          >
            <FiMessageSquare size={12} aria-hidden />
            <span>{kindLabel}에 질문 · 보충 달기</span>
          </ModeTabBtn>
          <ModeTabBtn
            type="button"
            role="tab"
            aria-selected={composerMode === 'draft'}
            $active={composerMode === 'draft'}
            onClick={() => setComposerMode('draft')}
          >
            <FiCpu size={12} aria-hidden />
            <span>전체 {kindLabel} 초안 작성</span>
          </ModeTabBtn>
        </ModeTabs>

        <TopControls>
          <ModelSelect
            aria-label="AI 작성 모델 선택"
            value={selectedModel}
            onChange={(changeEvent) => {
              const nextModel = changeEvent.target.value
              setSelectedModel(nextModel)
              savePreferredAiModel(nextModel)
            }}
          >
            {SHARED_AI_ASSIST_CHOICES.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </ModelSelect>
          <CloseIconBtn
            type="button"
            onClick={onClose}
            aria-label={`AI ${kindLabel} 도우미 닫기`}
            title="닫기"
          >
            <FiX size={15} />
          </CloseIconBtn>
        </TopControls>
      </ComposerTopRow>

      {composerMode === 'qa' ? (
        <>
          <ComposerHint>
            현재 적혀 있는 {kindLabel} 본문과 아카이브 사료를 바탕으로 궁금한 점을 해설하고, 답변을 다듬어 본문에 바로 덧붙입니다.
            (본문 구절을 마우스로 드래그해 <b>이 구절 물어보기</b>를 눌러도 바로 연결됩니다.)
          </ComposerHint>

          {(activeExcerpt || targetSectionIdx !== null) && (
            <ContextPinBar>
              {targetSectionIdx !== null && (
                <PinLocationBadge>
                  대상 위치: {kindLabel} {targetSectionIdx + 1}단락
                  <button
                    type="button"
                    aria-label="단락 지정 해제"
                    onClick={() => setTargetSectionIdx(null)}
                  >
                    <FiX size={11} />
                  </button>
                </PinLocationBadge>
              )}
              {activeExcerpt && (
                <PinnedQuoteChip>
                  <span>선택 구절: “{activeExcerpt.slice(0, 110)}{activeExcerpt.length > 110 ? '…' : ''}”</span>
                  <button
                    type="button"
                    aria-label="선택 구절 해제"
                    onClick={() => setActiveExcerpt(null)}
                  >
                    <FiX size={11} />
                  </button>
                </PinnedQuoteChip>
              )}
            </ContextPinBar>
          )}

          <PresetChipRow>
            {qaQuickQuestions.map((quickQ) => (
              <PresetChip
                key={quickQ}
                type="button"
                disabled={qaLoading}
                onClick={() => {
                  setQaQuestion(quickQ)
                  void handleAskQuestion(quickQ)
                }}
              >
                ✦ {quickQ}
              </PresetChip>
            ))}
          </PresetChipRow>

          <InputActionRow>
            <PromptTextarea
              ref={qaInputRef}
              rows={2}
              value={qaQuestion}
              disabled={qaLoading}
              onChange={(ev) => setQaQuestion(ev.target.value)}
              onKeyDown={(keyEvent) => {
                if (
                  (keyEvent.metaKey || keyEvent.ctrlKey) &&
                  keyEvent.key === 'Enter'
                ) {
                  keyEvent.preventDefault()
                  void handleAskQuestion()
                }
              }}
              placeholder={
                activeExcerpt
                  ? `선택한 구절에 대해 궁금한 점이나 더 보충할 내용을 물어보세요 (⌘+Enter)`
                  : `적혀 있는 ${kindLabel}에서 궁금한 제도·인물·인과관계를 물어보세요 (⌘+Enter)`
              }
            />
            <GenerateBtn
              type="button"
              disabled={qaLoading || !qaQuestion.trim()}
              onClick={() => void handleAskQuestion()}
            >
              {qaLoading ? (
                <>
                  <SpinIcon size={13} aria-hidden />
                  <span>답변 중…</span>
                </>
              ) : (
                <>
                  <FiMessageSquare size={13} aria-hidden />
                  <span>물어보기</span>
                </>
              )}
            </GenerateBtn>
          </InputActionRow>

          {qaTurns.length > 0 && (
            <QaThreadStack>
              {qaTurns.map((turn) => {
                const appendHtml = plainTextToHtmlParagraphs(turn.appendText)
                return (
                  <PreviewBox key={turn.id}>
                    <QaQuestionRow>
                      <span className="q-badge">질문</span>
                      <div className="q-body">
                        {turn.excerpt && (
                          <div className="q-excerpt">
                            “{turn.excerpt.slice(0, 90)}
                            {turn.excerpt.length > 90 ? '…' : ''}”
                          </div>
                        )}
                        <strong>{turn.question}</strong>
                      </div>
                      <span className="q-time">
                        {(turn.latencyMs / 1000).toFixed(1)}초
                      </span>
                    </QaQuestionRow>

                    <QaAnswerBlock>{turn.answer}</QaAnswerBlock>

                    {turn.groundedRefs.length > 0 && (
                      <GroundedRefStrip role="note">
                        <GroundedRefBadge>
                          <FiBookOpen size={11.5} aria-hidden />
                          <span>참조 근거 {turn.groundedRefs.length}건</span>
                        </GroundedRefBadge>
                        {turn.groundedRefs.map((refItem) => (
                          <GroundedRefTag key={refItem.refKey}>
                            [{refItem.refKey}] {refItem.title}
                            {refItem.locator ? ` · ${refItem.locator}` : ''}
                          </GroundedRefTag>
                        ))}
                      </GroundedRefStrip>
                    )}

                    {turn.followUpSuggestions.length > 0 && (
                      <PresetChipRow>
                        {turn.followUpSuggestions.map((followQ) => (
                          <PresetChip
                            key={followQ}
                            type="button"
                            disabled={qaLoading}
                            onClick={() => {
                              setQaQuestion(followQ)
                              void handleAskQuestion(followQ)
                            }}
                          >
                            ↳ {followQ}
                          </PresetChip>
                        ))}
                      </PresetChipRow>
                    )}

                    {onAppendFromQa && (
                      <AppendDraftCard>
                        <AppendDraftHead>
                          <PreviewTag>
                            본문에 바로 더 달기 (아카이브 문체로 정돈됨 · 수정 가능)
                          </PreviewTag>
                          {turn.appended && (
                            <AppendedDonePill>
                              <FiCheck size={11} aria-hidden />
                              본문에 추가됨
                            </AppendedDonePill>
                          )}
                        </AppendDraftHead>

                        <PreviewTitleInput
                          type="text"
                          aria-label="보충 단락 소제목 편집"
                          value={turn.appendTitle}
                          onChange={(ev) => {
                            const nextTitle = ev.target.value
                            setQaTurns((prev) =>
                              prev.map((row) =>
                                row.id === turn.id
                                  ? { ...row, appendTitle: nextTitle }
                                  : row,
                              ),
                            )
                          }}
                        />
                        <PreviewEditTextarea
                          rows={3}
                          aria-label="보충 단락 본문 편집"
                          value={turn.appendText}
                          onChange={(ev) => {
                            const nextBody = ev.target.value
                            setQaTurns((prev) =>
                              prev.map((row) =>
                                row.id === turn.id
                                  ? { ...row, appendText: nextBody }
                                  : row,
                              ),
                            )
                          }}
                        />

                        <ApplyActionBar>
                          <ApplyPrimaryBtn
                            type="button"
                            disabled={!appendHtml}
                            onClick={() => {
                              onAppendFromQa({
                                appendKind: 'new-section',
                                targetSectionIndex: targetSectionIdx,
                                title:
                                  turn.appendTitle.trim() ||
                                  `${kindLabel} 보충`,
                                contentHtml: appendHtml,
                              })
                              setQaTurns((prev) =>
                                prev.map((row) =>
                                  row.id === turn.id
                                    ? { ...row, appended: true }
                                    : row,
                                ),
                              )
                              notify.success(
                                targetSectionIdx !== null
                                  ? `${kindLabel} ${targetSectionIdx + 1}단락 바로 뒤에 새 보충 단락을 달았습니다.`
                                  : `새 ${kindLabel} 단락으로 뒤에 달았습니다.`,
                              )
                            }}
                          >
                            <FiPlus size={13} aria-hidden />
                            <span>
                              {targetSectionIdx !== null
                                ? `${targetSectionIdx + 1}단락 바로 뒤에 새 단락으로 달기`
                                : `새 ${kindLabel} 단락으로 뒤에 달기`}
                            </span>
                          </ApplyPrimaryBtn>

                          {targetSectionLabel && (
                            <ApplySecondaryBtn
                              type="button"
                              disabled={!appendHtml}
                              onClick={() => {
                                onAppendFromQa({
                                  appendKind: 'append-to-target',
                                  targetSectionIndex: targetSectionIdx,
                                  title: turn.appendTitle.trim(),
                                  contentHtml: appendHtml,
                                })
                                setQaTurns((prev) =>
                                  prev.map((row) =>
                                    row.id === turn.id
                                      ? { ...row, appended: true }
                                      : row,
                                  ),
                                )
                                notify.success(
                                  `${targetSectionLabel} 끝에 보충 문단을 덧붙였습니다.`,
                                )
                              }}
                            >
                              {targetSectionLabel} 끝에 문단 덧붙이기
                            </ApplySecondaryBtn>
                          )}
                        </ApplyActionBar>
                      </AppendDraftCard>
                    )}
                  </PreviewBox>
                )
              })}
            </QaThreadStack>
          )}
        </>
      ) : (
        <>
          <ComposerHint>
            이 사건에 등록된 시기·참여국·인물·연관 사건 맥락을 바탕으로{' '}
            {targetKind === 'narrative'
              ? '시간순 전개 단락 초안을 작성합니다.'
              : `${kindLabel} 개괄 요약과 세부 단락 초안을 작성합니다.`}
          </ComposerHint>

          <PresetChipRow>
            {presets.map((preset) => (
              <PresetChip
                key={preset.label}
                type="button"
                disabled={loading}
                onClick={() => {
                  setFocusPrompt(preset.prompt)
                  void handleGenerate(preset.prompt)
                }}
              >
                ✦ {preset.label}
              </PresetChip>
            ))}
          </PresetChipRow>

          <InputActionRow>
            <PromptTextarea
              rows={2}
              value={focusPrompt}
              disabled={loading}
              onChange={(changeEvent) =>
                setFocusPrompt(changeEvent.target.value)
              }
              onKeyDown={(keyEvent) => {
                if (
                  (keyEvent.metaKey || keyEvent.ctrlKey) &&
                  keyEvent.key === 'Enter'
                ) {
                  keyEvent.preventDefault()
                  void handleGenerate()
                }
              }}
              placeholder={`강조하고 싶은 ${kindLabel} 맥락이나 참고 원문을 적어 주세요 (비워두면 '${eventTitle}'의 등록 정보로 바로 작성 · ⌘+Enter)`}
            />
            <GenerateBtn
              type="button"
              disabled={loading}
              onClick={() => void handleGenerate()}
            >
              {loading ? (
                <>
                  <SpinIcon size={13} aria-hidden />
                  <span>작성 중…</span>
                </>
              ) : (
                <>
                  <FiCpu size={13} aria-hidden />
                  <span>
                    {draftMeta ? '다시 생성' : `${kindLabel} 초안 생성`}
                  </span>
                </>
              )}
            </GenerateBtn>
          </InputActionRow>

          {draftMeta && (
            <PreviewBox>
              <PreviewHeader>
                <strong>
                  생성된 {kindLabel} 초안 미리보기 · 선택 단락{' '}
                  {selectedSections.length}/{editableSections.length}개
                  <span>
                    ({(draftMeta.latencyMs / 1000).toFixed(1)}초 소요)
                  </span>
                </strong>
                <span>
                  반영 전 아래에서 문구를 다듬거나 원하는 단락만 체크해 반영할 수 있습니다
                </span>
              </PreviewHeader>

              {draftMeta.groundedRefs.length > 0 && (
                <GroundedRefStrip role="note" aria-label="참조된 아카이브 근거">
                  <GroundedRefBadge>
                    <FiBookOpen size={11.5} aria-hidden />
                    <span>
                      아카이브 사료·조약 근거 {draftMeta.groundedRefs.length}건 반영
                    </span>
                  </GroundedRefBadge>
                  {draftMeta.groundedRefs.map((refItem) => (
                    <GroundedRefTag key={refItem.refKey}>
                      [{refItem.refKey}] {refItem.title}
                      {refItem.locator ? ` · ${refItem.locator}` : ''}
                    </GroundedRefTag>
                  ))}
                </GroundedRefStrip>
              )}

              {targetKind !== 'narrative' && leadDraftText && (
                <PreviewLeadBlock>
                  <PreviewTag>{kindLabel} 개괄 요약 (편집 가능)</PreviewTag>
                  <PreviewEditTextarea
                    rows={3}
                    aria-label={`${kindLabel} 개괄 요약 편집`}
                    value={leadDraftText}
                    onChange={(ev) => setLeadDraftText(ev.target.value)}
                  />
                </PreviewLeadBlock>
              )}

              {editableSections.length > 0 && (
                <PreviewSectionStack>
                  {editableSections.map((sec, idx) => (
                    <PreviewSectionItem key={sec.id} $dimmed={!sec.checked}>
                      <div className="sec-head">
                        <label className="sec-check">
                          <input
                            type="checkbox"
                            checked={sec.checked}
                            onChange={() =>
                              setEditableSections((prev) =>
                                prev.map((row) =>
                                  row.id === sec.id
                                    ? { ...row, checked: !row.checked }
                                    : row,
                                ),
                              )
                            }
                          />
                          <span className="sec-num">{idx + 1}</span>
                        </label>
                        <PreviewTitleInput
                          type="text"
                          aria-label={`단락 ${idx + 1} 제목 편집`}
                          value={sec.title}
                          onChange={(ev) => {
                            const nextTitle = ev.target.value
                            setEditableSections((prev) =>
                              prev.map((row) =>
                                row.id === sec.id
                                  ? { ...row, title: nextTitle }
                                  : row,
                              ),
                            )
                          }}
                        />
                      </div>
                      <PreviewEditTextarea
                        rows={4}
                        aria-label={`단락 ${idx + 1} 본문 편집`}
                        value={sec.contentText}
                        onChange={(ev) => {
                          const nextBody = ev.target.value
                          setEditableSections((prev) =>
                            prev.map((row) =>
                              row.id === sec.id
                                ? { ...row, contentText: nextBody }
                                : row,
                            ),
                          )
                        }}
                      />
                    </PreviewSectionItem>
                  ))}
                </PreviewSectionStack>
              )}

              <ApplyActionBar>
                {targetKind === 'narrative' ? (
                  <>
                    <ApplyPrimaryBtn
                      type="button"
                      disabled={selectedSections.length === 0}
                      onClick={() => {
                        onApply({
                          mode: hasExistingSections
                            ? 'sections-append'
                            : 'sections-replace',
                          leadSummaryHtml: builtLeadHtml,
                          sections: selectedSections,
                        })
                        notify.success(
                          `선택한 전개 단락 ${selectedSections.length}개를 반영했습니다.`,
                        )
                      }}
                    >
                      <FiCheck size={13} aria-hidden />
                      <span>
                        {hasExistingSections
                          ? `선택 단락 ${selectedSections.length}개 이어 추가`
                          : `선택 단락 ${selectedSections.length}개 반영`}
                      </span>
                    </ApplyPrimaryBtn>
                    {hasExistingSections && selectedSections.length > 0 && (
                      <ApplySecondaryBtn
                        type="button"
                        onClick={() => {
                          onApply({
                            mode: 'sections-replace',
                            leadSummaryHtml: builtLeadHtml,
                            sections: selectedSections,
                          })
                          notify.success(
                            '기존 전개 단락을 선택한 초안으로 교체했습니다.',
                          )
                        }}
                      >
                        기존 단락 덮어쓰기
                      </ApplySecondaryBtn>
                    )}
                  </>
                ) : (
                  <>
                    <ApplyPrimaryBtn
                      type="button"
                      disabled={!builtLeadHtml && selectedSections.length === 0}
                      onClick={() => {
                        onApply({
                          mode: 'both',
                          leadSummaryHtml: builtLeadHtml,
                          sections: selectedSections,
                        })
                        notify.success(
                          `${kindLabel} 개괄 요약과 선택 단락 ${selectedSections.length}개를 반영했습니다.`,
                        )
                      }}
                    >
                      <FiCheck size={13} aria-hidden />
                      <span>
                        {hasExistingLead || hasExistingSections
                          ? `개괄 요약 덮어쓰기 + 선택 단락 ${selectedSections.length}개 이어 추가`
                          : `개괄 요약 + 선택 단락 ${selectedSections.length}개 한 번에 반영`}
                      </span>
                    </ApplyPrimaryBtn>

                    {selectedSections.length > 0 && (
                      <ApplySecondaryBtn
                        type="button"
                        onClick={() => {
                          onApply({
                            mode: 'sections-append',
                            leadSummaryHtml: builtLeadHtml,
                            sections: selectedSections,
                          })
                          notify.success(
                            `${kindLabel} 단락 ${selectedSections.length}개를 이어 추가했습니다.`,
                          )
                        }}
                      >
                        선택 단락만 추가
                      </ApplySecondaryBtn>
                    )}

                    {builtLeadHtml && (
                      <ApplySecondaryBtn
                        type="button"
                        onClick={() => {
                          onApply({
                            mode: 'lead-only',
                            leadSummaryHtml: builtLeadHtml,
                            sections: selectedSections,
                          })
                          notify.success(
                            `${kindLabel} 개괄 요약만 반영했습니다.`,
                          )
                        }}
                      >
                        개괄 요약만 반영
                      </ApplySecondaryBtn>
                    )}
                  </>
                )}
              </ApplyActionBar>
            </PreviewBox>
          )}
        </>
      )}
    </ComposerCard>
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

const ComposerCard = styled.div`
  margin: 0 0 18px;
  padding: 14px 16px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const ComposerTopRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

const ModeTabs = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : 'rgba(255, 255, 255, 0.8)'};
`

const ModeTabBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 5px;
  border: none;
  background: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? '#ffffff' : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
`

const ComposerHint = styled.span`
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const TopControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const ModelSelect = styled.select`
  padding: 4px 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
`

const CloseIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ContextPinBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
`

const PinLocationBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;

  button {
    display: inline-flex;
    align-items: center;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
`

const PinnedQuoteChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.75)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;

  button {
    display: inline-flex;
    align-items: center;
    padding: 0;
    border: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: pointer;
  }
`

const PresetChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const PresetChip = styled.button`
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const InputActionRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: stretch;

  @media (max-width: 640px) {
    flex-direction: column;
  }
`

const PromptTextarea = styled.textarea`
  flex: 1 1 auto;
  min-height: 54px;
  resize: vertical;
  padding: 8px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.68)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const GenerateBtn = styled.button`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 15px;
  min-height: 40px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const QaThreadStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const QaQuestionRow = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;

  .q-badge {
    flex: 0 0 auto;
    padding: 2px 7px;
    border-radius: 999px;
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    font-size: 11px;
    font-weight: 700;
  }

  .q-body {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .q-excerpt {
    font-size: 11.5px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  strong {
    font-size: 13px;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  .q-time {
    font-size: 11.5px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const QaAnswerBlock = styled.div`
  padding: 9px 11px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(30, 41, 59, 0.55)'
      : 'rgba(248, 250, 252, 0.92)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13px;
  line-height: 1.68;
  white-space: pre-line;
`

const AppendDraftCard = styled.div`
  margin-top: 2px;
  padding: 10px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px dashed ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.45)' : 'rgba(248, 250, 252, 0.6)'};
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const AppendDraftHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
`

const AppendedDonePill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
`

const PreviewBox = styled.div`
  margin-top: 2px;
  padding: 12px 14px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const PreviewHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    font-size: 12.5px;
    color: ${({ theme }) => theme.colors.text.primary};

    span {
      margin-left: 6px;
      font-weight: 500;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`

const PreviewLeadBlock = styled.div`
  padding: 9px 11px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  font-size: 13px;
  line-height: 1.65;
  color: ${({ theme }) => theme.colors.text.primary};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const PreviewTag = styled.span`
  display: inline-block;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const PreviewSectionStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const PreviewSectionItem = styled.div<{ $dimmed?: boolean }>`
  padding: 8px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.primary};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.52 : 1)};
  transition: opacity 0.14s ease;

  .sec-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }

  .sec-check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;

    input {
      accent-color: #4f46e5;
      cursor: pointer;
    }
  }

  .sec-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    font-size: 11px;
    font-weight: 700;
  }
`

const GroundedRefStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 9px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  font-size: 11.5px;
`

const GroundedRefBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const GroundedRefTag = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PreviewTitleInput = styled.input`
  flex: 1 1 200px;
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

const PreviewEditTextarea = styled.textarea`
  width: 100%;
  resize: vertical;
  padding: 7px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.45)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.6;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ApplyActionBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
`

const ApplyPrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 13px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const ApplySecondaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  font-weight: 600;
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
