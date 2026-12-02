import { useState } from 'react'

import {
  FiBookOpen,
  FiCheck,
  FiCpu,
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

export interface EventNarrativeAiComposerProps {
  eventId: string
  eventTitle: string
  targetKind: 'background' | 'narrative' | 'aftermath'
  hasExistingLead: boolean
  hasExistingSections: boolean
  onApply: (payload: {
    mode: 'both' | 'sections-append' | 'sections-replace' | 'lead-only'
    leadSummaryHtml: string
    sections: EventNarrativeSectionDraft[]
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

export function EventNarrativeAiComposer({
  eventId,
  eventTitle,
  targetKind,
  hasExistingLead,
  hasExistingSections,
  onApply,
  onClose,
}: EventNarrativeAiComposerProps) {
  const [focusPrompt, setFocusPrompt] = useState('')
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )
  const [loading, setLoading] = useState(false)
  const [leadDraftText, setLeadDraftText] = useState('')
  const [editableSections, setEditableSections] = useState<
    EditableSectionDraft[]
  >([])
  const [draftMeta, setDraftMeta] = useState<{
    latencyMs: number
    groundedRefs: EventNarrativeGroundedRef[]
  } | null>(null)

  const kindLabel =
    targetKind === 'background'
      ? '배경'
      : targetKind === 'narrative'
        ? '전개'
        : '여파'

  const presets = FOCUS_PRESETS_BY_KIND[targetKind]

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

  const selectedSections: EventNarrativeSectionDraft[] = editableSections
    .filter((item) => item.checked && item.contentText.trim().length > 0)
    .map((item) => ({
      title: item.title.trim() || `${kindLabel} 단락`,
      contentHtml: plainTextToHtmlParagraphs(item.contentText),
    }))

  const builtLeadHtml = plainTextToHtmlParagraphs(leadDraftText)

  return (
    <ComposerCard role="region" aria-label={`AI ${kindLabel} 초안 도우미`}>
      <ComposerTopRow>
        <ComposerTitleGroup>
          <AiBadge>
            <FiCpu size={12} aria-hidden />
            <span>AI {kindLabel} 초안 작성</span>
          </AiBadge>
          <ComposerHint>
            이 사건에 등록된 시기·참여국·인물·연관 사건 맥락을 바탕으로{' '}
            {targetKind === 'narrative'
              ? '시간순 전개 단락 초안을 작성합니다.'
              : `${kindLabel} 개괄 요약과 세부 단락 초안을 작성합니다.`}
          </ComposerHint>
        </ComposerTitleGroup>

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
          onChange={(changeEvent) => setFocusPrompt(changeEvent.target.value)}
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
              <span>{draftMeta ? '다시 생성' : `${kindLabel} 초안 생성`}</span>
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
              <span>({(draftMeta.latencyMs / 1000).toFixed(1)}초 소요)</span>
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
                      notify.success(`${kindLabel} 개괄 요약만 반영했습니다.`)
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

const ComposerTitleGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const AiBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
`

const ComposerHint = styled.span`
  font-size: 12.5px;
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
  font-size: 11px;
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
  padding: 4px 8px;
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
  padding-top: 4px;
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
