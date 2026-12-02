import { useState } from 'react'

import { FiCheck, FiCpu, FiRefreshCw, FiX } from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

import {
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import type { EventNarrativeSectionDraft } from '@/shared/api/ai-copilot'
import {
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { notify } from '@/shared/ui/toast'

const MODEL_SELECT_OPTIONS = [
  { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (빠른 초안)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (추론)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (초고속)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (심층 서술)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (최상위)' },
] as const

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
  const [draftResult, setDraftResult] = useState<{
    leadSummaryHtml: string
    sections: EventNarrativeSectionDraft[]
    latencyMs: number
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
      setDraftResult({
        leadSummaryHtml: res.leadSummaryHtml,
        sections: res.sections,
        latencyMs: res.latencyMs,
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

  return (
    <ComposerCard role="region" aria-label={`AI ${kindLabel} 초안 도우미`}>
      <ComposerTopRow>
        <ComposerTitleGroup>
          <AiBadge>
            <FiCpu size={12} aria-hidden />
            <span>AI {kindLabel} 작성</span>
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
            {MODEL_SELECT_OPTIONS.map((opt) => (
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
            if ((keyEvent.metaKey || keyEvent.ctrlKey) && keyEvent.key === 'Enter') {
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
              <span>{draftResult ? '다시 생성' : `${kindLabel} 초안 생성`}</span>
            </>
          )}
        </GenerateBtn>
      </InputActionRow>

      {draftResult && (
        <PreviewBox>
          <PreviewHeader>
            <strong>
              생성된 {kindLabel} 초안 미리보기 · 단락 {draftResult.sections.length}개
              <span>({(draftResult.latencyMs / 1000).toFixed(1)}초 소요)</span>
            </strong>
            <span>반영 후에도 본문에서 자유롭게 직접 다듬을 수 있습니다</span>
          </PreviewHeader>

          {targetKind !== 'narrative' && draftResult.leadSummaryHtml && (
            <PreviewLeadBlock>
              <PreviewTag>{kindLabel} 개괄 요약</PreviewTag>
              <p>{stripHtmlTags(draftResult.leadSummaryHtml)}</p>
            </PreviewLeadBlock>
          )}

          {draftResult.sections.length > 0 && (
            <PreviewSectionStack>
              {draftResult.sections.map((sec, idx) => (
                <PreviewSectionItem key={`${sec.title}-${idx}`}>
                  <div className="sec-head">
                    <span className="sec-num">{idx + 1}</span>
                    <strong>{sec.title}</strong>
                  </div>
                  <p>{stripHtmlTags(sec.contentHtml)}</p>
                </PreviewSectionItem>
              ))}
            </PreviewSectionStack>
          )}

          <ApplyActionBar>
            {targetKind === 'narrative' ? (
              <>
                <ApplyPrimaryBtn
                  type="button"
                  onClick={() => {
                    onApply({
                      mode: hasExistingSections
                        ? 'sections-append'
                        : 'sections-replace',
                      leadSummaryHtml: draftResult.leadSummaryHtml,
                      sections: draftResult.sections,
                    })
                    notify.success(
                      `전개 단락 ${draftResult.sections.length}개를 반영했습니다.`,
                    )
                  }}
                >
                  <FiCheck size={13} aria-hidden />
                  <span>
                    {hasExistingSections
                      ? `단락 ${draftResult.sections.length}개 뒤에 이어 추가`
                      : `전개 단락 ${draftResult.sections.length}개 반영`}
                  </span>
                </ApplyPrimaryBtn>
                {hasExistingSections && (
                  <ApplySecondaryBtn
                    type="button"
                    onClick={() => {
                      onApply({
                        mode: 'sections-replace',
                        leadSummaryHtml: draftResult.leadSummaryHtml,
                        sections: draftResult.sections,
                      })
                      notify.success('기존 전개 단락을 새 초안으로 교체했습니다.')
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
                  onClick={() => {
                    onApply({
                      mode: 'both',
                      leadSummaryHtml: draftResult.leadSummaryHtml,
                      sections: draftResult.sections,
                    })
                    notify.success(
                      `${kindLabel} 개괄 요약과 단락 ${draftResult.sections.length}개를 반영했습니다.`,
                    )
                  }}
                >
                  <FiCheck size={13} aria-hidden />
                  <span>
                    {hasExistingLead || hasExistingSections
                      ? '개괄 요약 덮어쓰기 + 단락 이어 추가'
                      : `개괄 요약 + 단락 ${draftResult.sections.length}개 한 번에 반영`}
                  </span>
                </ApplyPrimaryBtn>

                {draftResult.sections.length > 0 && (
                  <ApplySecondaryBtn
                    type="button"
                    onClick={() => {
                      onApply({
                        mode: 'sections-append',
                        leadSummaryHtml: draftResult.leadSummaryHtml,
                        sections: draftResult.sections,
                      })
                      notify.success(
                        `${kindLabel} 단락 ${draftResult.sections.length}개를 이어 추가했습니다.`,
                      )
                    }}
                  >
                    세부 단락만 추가
                  </ApplySecondaryBtn>
                )}

                {draftResult.leadSummaryHtml && (
                  <ApplySecondaryBtn
                    type="button"
                    onClick={() => {
                      onApply({
                        mode: 'lead-only',
                        leadSummaryHtml: draftResult.leadSummaryHtml,
                        sections: draftResult.sections,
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
  display: flex;
  align-items: center;
  gap: 6px;
`

const ModelSelect = styled.select`
  height: 28px;
  padding: 0 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  cursor: pointer;
`

const CloseIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHairline(theme.mode)};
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
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 600;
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
  align-items: stretch;
  gap: 8px;

  @media (max-width: 640px) {
    flex-direction: column;
  }
`

const PromptTextarea = styled.textarea`
  flex: 1;
  min-height: 54px;
  padding: 8px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  resize: vertical;

  &:focus {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: -1px;
  }
`

const GenerateBtn = styled.button`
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
    opacity: 0.65;
    cursor: wait;
  }
`

const PreviewBox = styled.div`
  margin-top: 2px;
  padding: 12px 14px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => theme.colors.surface};
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const PreviewHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 8px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 12.5px;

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
  line-height: 1.62;
  color: ${({ theme }) => theme.colors.text.primary};

  p {
    margin: 4px 0 0;
    white-space: pre-line;
  }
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

const PreviewSectionItem = styled.div`
  padding: 8px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.primary};

  .sec-head {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 4px;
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

  p {
    margin: 0;
    color: ${({ theme }) => theme.colors.text.secondary};
    white-space: pre-line;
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

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`
