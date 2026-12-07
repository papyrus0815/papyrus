import {
  type TextareaHTMLAttributes,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import {
  FiBookOpen,
  FiCheck,
  FiRefreshCw,
  FiX,
  FiZap,
} from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentHover,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import type {
  EventNarrativeGroundedRef,
  EventNarrativeSectionDraft,
} from '@/shared/api/ai-copilot'
import { AiModelSelectDropdown } from '@/shared/ui/ai-form-assist-bar'
import {
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { notify } from '@/shared/ui/toast'

import {
  getSavedNarrativeFormat,
  NARRATIVE_FORMAT_OPTIONS,
  type NarrativeFormat,
  saveNarrativeFormat,
} from './narrative-format'
import { htmlToNarrativeText, narrativeTextToHtml } from './narrative-text-html'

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
  /** 작성 양식 — 산문 / 요약+항목(브라우저에 기억) */
  const [format, setFormat] = useState<NarrativeFormat>(getSavedNarrativeFormat)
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

  const handleGenerate = async (
    overridePrompt?: string,
    overrideFormat?: NarrativeFormat,
  ) => {
    if (loading) return
    const promptToSend = (overridePrompt ?? focusPrompt).trim()
    setLoading(true)
    try {
      // 서술 한 번에와 같은 경로 — 이미 써 둔 다른 단락·개요와 겹치는 문장, 오늘 이후 시기의 단락은 서버가 거른다
      const { composeEventNarrative } = await import('@/shared/api/event-narrative-compose')
      const composed = await composeEventNarrative({
        eventId,
        kinds: [targetKind],
        focusPrompt: promptToSend || undefined,
        preferredModel: selectedModel,
        format: overrideFormat ?? format,
      })
      if (composed.errorDetail) throw new Error(composed.errorDetail)
      const res = {
        leadSummaryHtml: composed.drafts[0]?.leadSummaryHtml ?? '',
        sections: composed.drafts[0]?.sections ?? [],
        latencyMs: composed.latencyMs,
        groundedRefs: composed.groundedRefs,
        fallbackNotice: composed.fallbackNotice,
      }
      if (composed.removedRepeats > 0) {
        notify.info(`이미 써 둔 서술과 겹치는 문장 ${composed.removedRepeats}개를 뺐습니다.`)
      }
      setLeadDraftText(htmlToNarrativeText(res.leadSummaryHtml))
      setEditableSections(
        res.sections.map((sec, idx) => ({
          id: `sec-${idx}-${Date.now()}`,
          checked: true,
          title: sec.title,
          contentText: htmlToNarrativeText(sec.contentHtml),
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
      contentHtml: narrativeTextToHtml(item.contentText),
    }))

  const builtLeadHtml = narrativeTextToHtml(leadDraftText)
  const allSectionsChecked =
    editableSections.length > 0 &&
    editableSections.every((item) => item.checked)

  return (
    <FlushSection
      role="region"
      aria-label={`AI ${kindLabel} 초안 도우미`}
      aria-busy={loading}
    >
      <TopProgressLine $loading={loading} aria-hidden="true" />

      <HeaderRow>
        <TitleLine>
          <AccentIcon aria-hidden="true">
            {loading ? <SpinIcon size={13} /> : <FiZap size={13.5} />}
          </AccentIcon>
          <ComposerTitleText>AI {kindLabel} 초안</ComposerTitleText>
        </TitleLine>

        <TopControls>
          <AiModelSelectDropdown
            ariaLabel="AI 작성 모델 선택"
            value={selectedModel}
            disabled={loading}
            onChange={(nextModel) => {
              setSelectedModel(nextModel)
              savePreferredAiModel(nextModel)
            }}
          />
          <CloseIconBtn
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label={`AI ${kindLabel} 도우미 닫기`}
            title="닫기"
          >
            <FiX size={15} />
          </CloseIconBtn>
        </TopControls>
      </HeaderRow>

      <ComposerHint>
        등록된 시기·참여국·인물·연관 사건을 바탕으로{' '}
        {targetKind === 'narrative'
          ? '시간순 전개 단락을 씁니다.'
          : `${kindLabel} 개괄 요약과 세부 단락을 씁니다.`}{' '}
        관점을 고르면 바로 생성되고, 결과는 고친 뒤 원하는 단락만 반영할 수
        있습니다.
      </ComposerHint>

      <PresetRow role="group" aria-label="관점 선택">
        <FieldLabel>관점</FieldLabel>
        {presets.map((preset) => (
          <PresetPill
            key={preset.label}
            type="button"
            disabled={loading}
            title={preset.prompt}
            aria-pressed={focusPrompt.trim() === preset.prompt.trim()}
            $active={focusPrompt.trim() === preset.prompt.trim()}
            onClick={() => {
              setFocusPrompt(preset.prompt)
              void handleGenerate(preset.prompt)
            }}
          >
            {preset.label}
          </PresetPill>
        ))}
      </PresetRow>

      <PresetRow role="group" aria-label="작성 양식">
        <FieldLabel>양식</FieldLabel>
        {NARRATIVE_FORMAT_OPTIONS.map((option) => (
          <PresetPill
            key={option.value}
            type="button"
            disabled={loading}
            title={option.hint}
            aria-pressed={format === option.value}
            $active={format === option.value}
            onClick={() => {
              if (format === option.value) return
              setFormat(option.value)
              saveNarrativeFormat(option.value)
              // 이미 초안이 있으면 고른 양식으로 다시 쓴다
              if (draftMeta) void handleGenerate(undefined, option.value)
            }}
          >
            {option.label}
          </PresetPill>
        ))}
      </PresetRow>

      <PromptBlock>
        <PromptTextarea
          minRows={2}
          value={focusPrompt}
          disabled={loading}
          aria-label={`${kindLabel} 초안 요청`}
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
          placeholder={`강조할 ${kindLabel} 맥락이나 참고할 원문을 적어 주세요 (선택)`}
        />
        <PromptFooter>
          <PromptFootnote>
            비워 두면 &lsquo;{eventTitle}&rsquo;의 등록 정보만으로 씁니다 ·{' '}
            <Kbd>⌘/Ctrl</Kbd> <Kbd>Enter</Kbd>
          </PromptFootnote>
          <GenerateBtn
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
          >
            {loading ? (
              <>
                <SpinIcon size={12.5} aria-hidden="true" />
                <span>작성 중…</span>
              </>
            ) : draftMeta ? (
              <>
                <FiRefreshCw size={12.5} aria-hidden="true" />
                <span>다시 생성</span>
              </>
            ) : (
              <>
                <FiZap size={12.5} aria-hidden="true" />
                <span>초안 생성</span>
              </>
            )}
          </GenerateBtn>
        </PromptFooter>
      </PromptBlock>

      {loading && !draftMeta && (
        <SkeletonBlock aria-live="polite">
          <SkeletonCaption>
            &lsquo;{eventTitle}&rsquo; {kindLabel}을 쓰는 중입니다 · 보통
            10~30초 걸립니다
          </SkeletonCaption>
          <SkeletonLine $width="92%" />
          <SkeletonLine $width="78%" />
          <SkeletonLine $width="85%" />
          <SkeletonLine $width="40%" />
        </SkeletonBlock>
      )}

      {draftMeta && (
        <DraftSection $stale={loading}>
          <DraftHeader>
            <DraftTitle>
              <strong>초안</strong>
              <DraftMeta>
                {editableSections.length > 0 &&
                  `단락 ${selectedSections.length}/${editableSections.length} 선택 · `}
                {(draftMeta.latencyMs / 1000).toFixed(1)}초
              </DraftMeta>
            </DraftTitle>
            {editableSections.length > 1 && (
              <TextLinkBtn
                type="button"
                onClick={() => {
                  const next = !allSectionsChecked
                  setEditableSections((prev) =>
                    prev.map((row) => ({ ...row, checked: next })),
                  )
                }}
              >
                {allSectionsChecked ? '전체 해제' : '전체 선택'}
              </TextLinkBtn>
            )}
          </DraftHeader>

          {draftMeta.groundedRefs.length > 0 && (
            <GroundedRefLine role="note" aria-label="참조된 아카이브 근거">
              <GroundedRefBadge>
                <FiBookOpen size={11.5} aria-hidden="true" />
                <span>근거 {draftMeta.groundedRefs.length}</span>
              </GroundedRefBadge>
              {draftMeta.groundedRefs.map((refItem) => (
                <GroundedRefText key={refItem.refKey}>
                  {refItem.title}
                  {refItem.locator ? ` · ${refItem.locator}` : ''}
                </GroundedRefText>
              ))}
            </GroundedRefLine>
          )}

          {targetKind !== 'narrative' && leadDraftText && (
            <LeadBlock>
              <BlockLabelRow>
                <PreviewTag>개괄 요약</PreviewTag>
                {hasExistingLead && (
                  <ReplaceNote>반영하면 지금 요약을 바꿉니다</ReplaceNote>
                )}
              </BlockLabelRow>
              <BodyTextarea
                minRows={1}
                $lead
                aria-label={`${kindLabel} 개괄 요약 편집`}
                value={leadDraftText}
                onChange={(ev) => setLeadDraftText(ev.target.value)}
              />
            </LeadBlock>
          )}

          {editableSections.length > 0 && (
            <SectionList>
              {editableSections.map((sec, idx) => (
                <SectionRow key={sec.id} $dimmed={!sec.checked}>
                  <SectionCheck>
                    <input
                      type="checkbox"
                      aria-label={`단락 ${idx + 1} 반영`}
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
                    <SectionNumber>
                      {String(idx + 1).padStart(2, '0')}
                    </SectionNumber>
                  </SectionCheck>
                  <SectionFields>
                    <TitleInput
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
                    <BodyTextarea
                      minRows={1}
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
                  </SectionFields>
                </SectionRow>
              ))}
            </SectionList>
          )}

          <ApplyActionBar>
            <ApplyButtons>
              {targetKind === 'narrative' ? (
                <>
                  <ApplyPrimaryBtn
                    type="button"
                    disabled={loading || selectedSections.length === 0}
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
                    <FiCheck size={13} aria-hidden="true" />
                    <span>
                      {hasExistingSections
                        ? `단락 ${selectedSections.length}개 이어 추가`
                        : `단락 ${selectedSections.length}개 반영`}
                    </span>
                  </ApplyPrimaryBtn>
                  {hasExistingSections && selectedSections.length > 0 && (
                    <ApplySecondaryBtn
                      type="button"
                      disabled={loading}
                      $danger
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
                      기존 단락 교체
                    </ApplySecondaryBtn>
                  )}
                </>
              ) : (
                <>
                  <ApplyPrimaryBtn
                    type="button"
                    disabled={
                      loading || (!builtLeadHtml && selectedSections.length === 0)
                    }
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
                    <FiCheck size={13} aria-hidden="true" />
                    <span>
                      {selectedSections.length > 0
                        ? `요약 + 단락 ${selectedSections.length}개 반영`
                        : '요약 반영'}
                    </span>
                  </ApplyPrimaryBtn>

                  {selectedSections.length > 0 && (
                    <ApplySecondaryBtn
                      type="button"
                      disabled={loading}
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
                      단락만 추가
                    </ApplySecondaryBtn>
                  )}

                  {builtLeadHtml && (
                    <ApplySecondaryBtn
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        onApply({
                          mode: 'lead-only',
                          leadSummaryHtml: builtLeadHtml,
                          sections: selectedSections,
                        })
                        notify.success(`${kindLabel} 개괄 요약만 반영했습니다.`)
                      }}
                    >
                      요약만 반영
                    </ApplySecondaryBtn>
                  )}
                </>
              )}
            </ApplyButtons>
            <ApplyFootnote>
              {targetKind === 'narrative'
                ? hasExistingSections
                  ? '선택한 단락을 기존 전개 뒤에 이어 붙이고 바로 저장합니다.'
                  : '선택한 단락을 전개에 채우고 바로 저장합니다.'
                : hasExistingLead || hasExistingSections
                  ? '요약은 새 초안으로 바꾸고 단락은 뒤에 이어 붙여, 바로 저장합니다.'
                  : '요약과 선택한 단락을 채우고 바로 저장합니다.'}
            </ApplyFootnote>
          </ApplyActionBar>
        </DraftSection>
      )}
    </FlushSection>
  )
}

/**
 * 내용 높이에 맞춰 늘어나는 textarea — 고정 rows는 짧은 단락엔 빈칸을, 긴 단락엔 내부 스크롤을 만든다.
 */
function AutoGrowTextarea({
  minRows = 2,
  value,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [value])
  return <textarea ref={ref} rows={minRows} value={value} {...rest} />
}

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`

const sweep = keyframes`
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(260%);
  }
`

const shimmer = keyframes`
  0% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
  100% {
    opacity: 0.55;
  }
`

const SpinIcon = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`

/* 카드 없이 평평하게 — 위아래 hairline과 간격으로만 영역을 나눈다(카드 안 카드 금지). */
const FlushSection = styled.div`
  position: relative;
  margin: 0 0 20px;
  padding: 14px 0 0;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 12px;

  & > :last-child {
    margin-bottom: 14px;
  }
`

const TopProgressLine = styled.div<{ $loading?: boolean }>`
  position: absolute;
  top: -1px;
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;
  pointer-events: none;

  ${({ $loading, theme }) =>
    $loading &&
    css`
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        width: 40%;
        background: linear-gradient(
          90deg,
          transparent,
          ${ledgerAccent(theme.mode)},
          transparent
        );
        animation: ${sweep} 1.2s ease-in-out infinite;
      }
    `}
`

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: -6px;
`

const TitleLine = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

const AccentIcon = styled.span`
  display: inline-flex;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const ComposerTitleText = styled.span`
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ComposerHint = styled.p`
  margin: 0;
  max-width: 640px;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TopControls = styled.div`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
`

const CloseIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

const FieldLabel = styled.span`
  margin-right: 2px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const PresetRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const PresetPill = styled.button<{ $active?: boolean }>`
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 650 : 500)};
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    color 0.12s ease,
    background 0.12s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

/* 입력창과 그 아래 안내·버튼 줄을 한 덩어리로 — 테두리는 입력창 하나뿐 */
const PromptBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const PromptTextarea = styled(AutoGrowTextarea)`
  width: 100%;
  min-height: 60px;
  max-height: 240px;
  resize: none;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.55;
  outline: none;
  transition: border-color 0.12s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:hover:not(:focus):not(:disabled) {
    border-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
  }

  &:focus {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    box-shadow: 0 0 0 3px ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  }

  &:disabled {
    opacity: 0.6;
  }
`

const PromptFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  @media (max-width: 640px) {
    flex-direction: column;
    align-items: stretch;
  }
`

const PromptFootnote = styled.span`
  min-width: 0;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Kbd = styled.kbd`
  display: inline-block;
  padding: 0 5px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font: inherit;
  font-size: 10.5px;
  line-height: 16px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const GenerateBtn = styled.button`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#0e0f12' : '#ffffff')};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }

  &:disabled {
    opacity: 0.55;
    cursor: progress;
  }
`

const SkeletonBlock = styled.div`
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 9px;
`

const SkeletonCaption = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SkeletonLine = styled.span<{ $width: string }>`
  display: block;
  width: ${({ $width }) => $width};
  height: 10px;
  border-radius: 5px;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  animation: ${shimmer} 1.4s ease-in-out infinite;
`

/* 다시 생성하는 동안 이전 초안은 흐리게 두고 손대지 못하게 */
const DraftSection = styled.div<{ $stale?: boolean }>`
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 12px;
  opacity: ${({ $stale }) => ($stale ? 0.45 : 1)};
  pointer-events: ${({ $stale }) => ($stale ? 'none' : 'auto')};
  transition: opacity 0.18s ease;
`

const DraftHeader = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
`

const DraftTitle = styled.div`
  display: inline-flex;
  align-items: baseline;
  gap: 8px;

  strong {
    font-size: 13px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const DraftMeta = styled.span`
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TextLinkBtn = styled.button`
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const GroundedRefLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  font-size: 11.5px;
`

const GroundedRefBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 650;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const GroundedRefText = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LeadBlock = styled.div`
  padding-left: 12px;
  border-left: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const BlockLabelRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
`

const PreviewTag = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const ReplaceNote = styled.span`
  font-size: 11px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
`

const SectionList = styled.div`
  display: flex;
  flex-direction: column;
`

const SectionRow = styled.div<{ $dimmed?: boolean }>`
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  padding: 12px 0;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.45 : 1)};
  transition: opacity 0.14s ease;

  &:first-child {
    border-top: none;
    padding-top: 2px;
  }
`

const SectionCheck = styled.label`
  display: inline-flex;
  align-items: center;
  align-self: start;
  gap: 6px;
  height: 26px;
  cursor: pointer;

  input {
    margin: 0;
    accent-color: ${({ theme }) => ledgerAccent(theme.mode)};
    cursor: pointer;
  }
`

const SectionNumber = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const SectionFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const TitleInput = styled.input`
  width: 100%;
  height: 26px;
  padding: 0;
  border: none;
  border-bottom: 1px dashed transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  outline: none;

  &:hover:not(:focus) {
    border-bottom-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
  }

  &:focus {
    border-bottom: 1px solid ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

/* 문서처럼 읽히는 편집칸 — 테두리 없이, 호버·포커스 때만 밑줄 */
const BodyTextarea = styled(AutoGrowTextarea)<{ $lead?: boolean }>`
  width: 100%;
  resize: none;
  overflow: hidden;
  padding: 2px 0 4px;
  border: none;
  border-bottom: 1px dashed transparent;
  background: transparent;
  color: ${({ theme, $lead }) =>
    $lead ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 13px;
  line-height: 1.7;
  outline: none;

  &:hover:not(:focus) {
    border-bottom-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
  }

  &:focus {
    color: ${({ theme }) => theme.colors.text.primary};
    border-bottom: 1px solid ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

/* 초안이 길어도 반영 버튼이 손 닿는 곳에 — 페이지 스크롤에 붙는 하단 바(면 없이 배경만 덮음) */
const ApplyActionBar = styled.div`
  position: sticky;
  bottom: 0;
  z-index: 2;
  margin: 0 -2px;
  padding: 10px 2px 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
`

const ApplyButtons = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const ApplyFootnote = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ApplyPrimaryBtn = styled.button`
  height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 14px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#0e0f12' : '#ffffff')};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const ApplySecondaryBtn = styled.button<{ $danger?: boolean }>`
  height: 32px;
  display: inline-flex;
  align-items: center;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.12s ease,
    color 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ theme, $danger }) =>
      $danger
        ? theme.mode === 'dark'
          ? '#fca5a5'
          : '#b91c1c'
        : theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
