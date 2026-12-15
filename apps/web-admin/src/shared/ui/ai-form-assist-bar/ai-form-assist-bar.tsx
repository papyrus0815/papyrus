import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  FiArrowRight,
  FiArrowUpRight,
  FiCheck,
  FiChevronDown,
  FiCornerDownLeft,
  FiCpu,
  FiPlus,
  FiRefreshCw,
  FiRotateCcw,
  FiUpload,
  FiX,
  FiZap,
} from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import { describeAiErrorForUser } from '@/shared/lib/ai-error-presenter'
import { Z_INDEX } from '@/shared/styles/z-index'

import {
  SHARED_AI_ASSIST_CHOICES,
  SHARED_AI_MODEL_CATALOG,
  type SharedAiModelSpec,
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from './ai-model-preference'

export interface AiAssistModelChoice {
  id: string
  label: string
}

export const AI_ASSIST_MODEL_CHOICES: ReadonlyArray<AiAssistModelChoice> =
  SHARED_AI_ASSIST_CHOICES

export interface AiModelSelectDropdownProps {
  value: string
  onChange: (nextModelId: string) => void
  disabled?: boolean
  ariaLabel?: string
}

/** 모델 메뉴 폭·최대 높이·화면 가장자리 여백 */
const MODEL_MENU_WIDTH = 312
const MODEL_MENU_MAX_HEIGHT = 300
const MODEL_MENU_EDGE = 12
const MODEL_MENU_GAP = 5

type ModelMenuCoords = {
  left: number
  top?: number
  bottom?: number
  maxHeight: number
}

/**
 * 모델 메뉴 자리 — 화면 기준(fixed)으로 잡는다. 도우미 바를 감싼 칸(진행선 때문에 overflow: hidden)과
 * 모달 본문 스크롤 영역 안에서 absolute로 열면 메뉴가 잘려 모델을 고를 수 없었다.
 * 아래 자리가 모자라고 위가 더 넓으면 위로 연다.
 */
function modelMenuCoordsFor(trigger: HTMLElement): ModelMenuCoords {
  const rect = trigger.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const menuWidth = Math.min(MODEL_MENU_WIDTH, viewportWidth - MODEL_MENU_EDGE * 2)
  const left = Math.max(
    MODEL_MENU_EDGE,
    Math.min(rect.right - menuWidth, viewportWidth - menuWidth - MODEL_MENU_EDGE),
  )
  const spaceBelow = viewportHeight - rect.bottom - MODEL_MENU_GAP - MODEL_MENU_EDGE
  const spaceAbove = rect.top - MODEL_MENU_GAP - MODEL_MENU_EDGE
  if (spaceBelow >= MODEL_MENU_MAX_HEIGHT || spaceBelow >= spaceAbove) {
    return {
      left,
      top: rect.bottom + MODEL_MENU_GAP,
      maxHeight: Math.min(MODEL_MENU_MAX_HEIGHT, Math.max(spaceBelow, 120)),
    }
  }
  return {
    left,
    bottom: viewportHeight - rect.top + MODEL_MENU_GAP,
    maxHeight: Math.min(MODEL_MENU_MAX_HEIGHT, spaceAbove),
  }
}

export const AiModelSelectDropdown: React.FC<AiModelSelectDropdownProps> = ({
  value,
  onChange,
  disabled = false,
  ariaLabel = 'AI 모델 선택',
}) => {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<ModelMenuCoords | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const updateCoords = useCallback(() => {
    if (!triggerRef.current) return
    setCoords(modelMenuCoordsFor(triggerRef.current))
  }, [])

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null)
      return
    }
    updateCoords()
  }, [open, updateCoords])

  const currentSpec: SharedAiModelSpec =
    SHARED_AI_MODEL_CATALOG.find((item) => item.id === value) ??
    SHARED_AI_MODEL_CATALOG[0]

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      // 메뉴는 body로 포털되어 wrapRef 밖에 있다 — 메뉴 안 클릭은 닫지 않는다
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('resize', updateCoords)
    window.addEventListener('scroll', updateCoords, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('resize', updateCoords)
      window.removeEventListener('scroll', updateCoords, true)
    }
  }, [open, updateCoords])

  return (
    <ModelDropdownRoot ref={wrapRef}>
      <ModelTriggerButton
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        $open={open}
        title={`초안 작성 모델: ${currentSpec.label} (${currentSpec.speedLabel})`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <FiCpu size={12} aria-hidden="true" />
        <ModelTriggerName>{currentSpec.label}</ModelTriggerName>
        <ModelChevron size={12} $open={open} aria-hidden="true" />
      </ModelTriggerButton>

      {open &&
        !disabled &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <ModelPopoverMenu
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              left: coords.left,
              top: coords.top,
              bottom: coords.bottom,
              maxHeight: coords.maxHeight,
            }}
          >
            {SHARED_AI_MODEL_CATALOG.map((spec, idx) => {
              const selected = spec.id === currentSpec.id
              return (
                <ModelOptionItem
                  key={spec.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  $selected={selected}
                  onClick={() => {
                    onChange(spec.id)
                    savePreferredAiModel(spec.id)
                    setOpen(false)
                  }}
                >
                  <ModelOptionTop>
                    <ModelOptionTitleGroup>
                      <ModelOptionName>{spec.label}</ModelOptionName>
                      <ModelMetaDot aria-hidden="true">·</ModelMetaDot>
                      <ModelTierText $paid={spec.tierHint === 'PAID_ONLY'}>
                        {idx === 0
                          ? '추천'
                          : spec.tierHint === 'PAID_ONLY'
                            ? '결제 연동'
                            : '무료'}
                      </ModelTierText>
                    </ModelOptionTitleGroup>
                    <ModelOptionMetaRight>
                      <ModelSpeedText>{spec.speedLabel}</ModelSpeedText>
                      {selected && (
                        <ModelSelectedCheck aria-hidden="true">
                          <FiCheck size={13} />
                        </ModelSelectedCheck>
                      )}
                    </ModelOptionMetaRight>
                  </ModelOptionTop>
                  <ModelOptionDesc>{spec.description}</ModelOptionDesc>
                </ModelOptionItem>
              )
            })}
          </ModelPopoverMenu>,
          document.body,
        )}
    </ModelDropdownRoot>
  )
}

export interface AiAssistHeaderButtonProps {
  active: boolean
  loading?: boolean
  onClick: () => void
  label?: string
}

export const AiAssistHeaderButton: React.FC<AiAssistHeaderButtonProps> = ({
  active,
  loading = false,
  onClick,
  label = 'AI 초안',
}) => {
  return (
    <HeaderTriggerBtn
      type="button"
      $active={active}
      disabled={loading}
      aria-expanded={active}
      title="사건명·인물명·재임/재위·법령명이나 참고 원문을 바탕으로 입력 칸을 자동으로 채웁니다"
      onClick={onClick}
    >
      {loading ? (
        <SpinRefreshIcon size={12} aria-hidden="true" />
      ) : (
        <FiZap size={12.5} aria-hidden="true" />
      )}
      <span>{loading ? 'AI 작성 중…' : label}</span>
    </HeaderTriggerBtn>
  )
}

export interface AiInlineQuickFillButtonProps {
  visible: boolean
  loading: boolean
  subjectLabel: string
  onClick: () => void
}

export const AiInlineQuickFillButton: React.FC<
  AiInlineQuickFillButtonProps
> = ({ visible, loading, subjectLabel, onClick }) => {
  if (!visible) return null
  const truncatedSubject =
    subjectLabel.length > 24 ? `${subjectLabel.slice(0, 24)}…` : subjectLabel
  return (
    <QuickFillRow>
      <QuickFillBtn type="button" disabled={loading} onClick={onClick}>
        {loading ? (
          <SpinRefreshIcon size={12} aria-hidden="true" />
        ) : (
          <FiZap size={12} aria-hidden="true" />
        )}
        <span>
          {loading
            ? `‘${truncatedSubject}’ 관련 정본을 대조해 채우는 중…`
            : `입력한 ‘${truncatedSubject}’ 기준으로 나머지 칸 자동 채우기`}
        </span>
        {!loading && <FiArrowRight size={11.5} aria-hidden="true" />}
      </QuickFillBtn>
    </QuickFillRow>
  )
}

export interface AiFormAssistPanelProps {
  isOpen: boolean
  loading: boolean
  title: string
  subtitle?: string
  placeholder: string
  examples?: ReadonlyArray<{ label: string; value: string }>
  initialSeedText?: string
  overwriteExisting: boolean
  onOverwriteChange: (next: boolean) => void
  onRun: (promptOrText: string, modelId: string) => void
  onClose: () => void
  lastSummaryNote?: string | null
  errorMessage?: string | null
  diagnosticNotes?: ReadonlyArray<string>
  auditLogHref?: string
  onUndo?: () => void
}

export const AiFormAssistPanel: React.FC<AiFormAssistPanelProps> = ({
  isOpen,
  loading,
  title,
  subtitle = '키워드·한 줄 설명·사료 원문을 입력하면 정본 DB와 대조해 빈 칸을 채웁니다.',
  placeholder,
  examples = [],
  initialSeedText = '',
  overwriteExisting,
  onOverwriteChange,
  onRun,
  onClose,
  lastSummaryNote,
  errorMessage,
  diagnosticNotes = [],
  auditLogHref = '/ai-copilot?tab=eval',
  onUndo,
}) => {
  const [inputText, setInputText] = useState('')
  const [diagExpanded, setDiagExpanded] = useState(false)
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const saved = getSavedPreferredAiModel()
    if (saved) setSelectedModel(saved)
    if (!inputText.trim() && initialSeedText.trim()) {
      setInputText(initialSeedText.trim())
    }
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus()
    }, 40)
    return () => window.clearTimeout(timer)
  }, [isOpen])

  if (!isOpen) return null

  const effectiveText = inputText.trim() || initialSeedText.trim()

  const handleModelChange = (next: string) => {
    setSelectedModel(next)
    savePreferredAiModel(next)
  }

  const handleFileLoad = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const content = String(reader.result ?? '').trim()
      if (content) {
        setInputText(content)
        textareaRef.current?.focus()
      }
    }
    reader.readAsText(file, 'utf-8')
    ev.target.value = ''
  }

  const triggerRun = () => {
    if (!effectiveText || loading) return
    onRun(effectiveText, selectedModel)
  }

  return (
    <FlushSection role="region" aria-label={title} $loading={loading}>
      <TopProgressRule $loading={loading} aria-hidden="true" />
      <SectionTopRow>
        <TitleInlineGroup>
          <AccentIconBadge aria-hidden="true">
            {loading ? <SpinRefreshIcon size={12.5} /> : <FiZap size={13} />}
          </AccentIconBadge>
          <SectionTitleText>{title}</SectionTitleText>
          <SectionSubtitleText>{subtitle}</SectionSubtitleText>
        </TitleInlineGroup>

        <TopRightControls>
          <AiModelSelectDropdown
            value={selectedModel}
            onChange={handleModelChange}
            disabled={loading}
            ariaLabel="AI 모델 선택"
          />

          <CloseIconBtn
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="AI 초안 도우미 닫기"
            title="닫기"
          >
            <FiX size={15} />
          </CloseIconBtn>
        </TopRightControls>
      </SectionTopRow>

      {(examples.length > 0 || inputText.trim().length > 0) && (
        <QuickBarRow>
          {/* 예시는 입력칸이 비었을 때만 — 쓰는 중엔 자리만 차지한다(비우기로 다시 볼 수 있다) */}
          {examples.length > 0 && !inputText.trim() ? (
            <ExampleLinksRow>
              <ExamplePrefix>예시</ExamplePrefix>
              {examples.map((ex) => {
                const isPicked = inputText.trim() === ex.value.trim()
                return (
                  <ExampleLinkBtn
                    key={ex.label}
                    type="button"
                    disabled={loading}
                    $active={isPicked}
                    onClick={() => {
                      setInputText(ex.value)
                      textareaRef.current?.focus()
                    }}
                  >
                    {ex.label}
                  </ExampleLinkBtn>
                )
              })}
            </ExampleLinksRow>
          ) : (
            <div />
          )}

          <InlineTextTools>
            <TextToolBtn
              type="button"
              disabled={loading}
              title="텍스트(.txt, .md) 사료·원문 파일 불러오기"
              onClick={() => fileInputRef.current?.click()}
            >
              <FiUpload size={11.5} aria-hidden="true" />
              <span>파일 불러오기</span>
            </TextToolBtn>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain"
              hidden
              onChange={handleFileLoad}
            />
            {inputText.trim().length > 0 && (
              <TextToolBtn
                type="button"
                disabled={loading}
                onClick={() => {
                  setInputText('')
                  textareaRef.current?.focus()
                }}
              >
                <span>비우기</span>
              </TextToolBtn>
            )}
          </InlineTextTools>
        </QuickBarRow>
      )}

      <PromptTextarea
        ref={textareaRef}
        rows={3}
        value={inputText}
        disabled={loading}
        placeholder={placeholder}
        onChange={(ev) => setInputText(ev.target.value)}
        onKeyDown={(ev) => {
          if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
            ev.preventDefault()
            ev.stopPropagation()
            ev.nativeEvent.stopImmediatePropagation()
            triggerRun()
          }
        }}
      />

      <SectionBottomRow>
        <BottomLeftMeta>
          <OverwriteSwitchLabel
            $checked={overwriteExisting}
            $disabled={loading}
          >
            <HiddenCheckbox
              type="checkbox"
              checked={overwriteExisting}
              disabled={loading}
              onChange={(ev) => onOverwriteChange(ev.target.checked)}
            />
            <SwitchTrack $checked={overwriteExisting} aria-hidden="true">
              <SwitchThumb $checked={overwriteExisting} />
            </SwitchTrack>
            <span>이미 입력된 칸도 덮어쓰기</span>
          </OverwriteSwitchLabel>

          {loading ? (
            <LoadingInlineText role="status" aria-live="polite">
              정본 데이터와 대조 중…
            </LoadingInlineText>
          ) : (
            <ShortcutInlineText aria-hidden="true">
              ⌘+Enter 실행
            </ShortcutInlineText>
          )}
        </BottomLeftMeta>

        <ActionRightGroup>
          {lastSummaryNote && !loading && (
            <DoneInlineText>
              <FiCheck size={12} aria-hidden="true" />
              <span>{lastSummaryNote}</span>
            </DoneInlineText>
          )}
          {diagnosticNotes.length > 0 && !loading && (
            <DiagToggleBtn
              type="button"
              onClick={() => setDiagExpanded((prev) => !prev)}
              aria-expanded={diagExpanded}
            >
              <span>{diagExpanded ? '진단 로그 접기' : '진단·호출 로그'}</span>
            </DiagToggleBtn>
          )}
          {onUndo && !loading && (
            <UndoGhostBtn type="button" onClick={onUndo}>
              <FiRotateCcw size={11.5} aria-hidden="true" />
              <span>이전 값으로 되돌리기</span>
            </UndoGhostBtn>
          )}
          <RunPrimaryBtn
            type="button"
            disabled={loading || !effectiveText}
            onClick={triggerRun}
          >
            {loading ? (
              <>
                <SpinRefreshIcon size={12.5} aria-hidden="true" />
                <span>내용 분석 및 양식 채우는 중…</span>
              </>
            ) : (
              <>
                <span>양식 자동 채우기</span>
                <FiCornerDownLeft size={12} aria-hidden="true" />
              </>
            )}
          </RunPrimaryBtn>
        </ActionRightGroup>
      </SectionBottomRow>

      {loading && (
        <LoadingSkeletonStrip role="status" aria-live="polite">
          <LoadingSkeletonCaption>
            정본 아카이브 대조 및 항목별 초안 구성 중…
          </LoadingSkeletonCaption>
          <LoadingSkeletonBars aria-hidden="true">
            <LoadingSkeletonBar $width="38%" />
            <LoadingSkeletonBar $width="64%" />
          </LoadingSkeletonBars>
        </LoadingSkeletonStrip>
      )}

      {!loading && (Boolean(errorMessage) || diagExpanded) && (() => {
        const parsedError = errorMessage
          ? describeAiErrorForUser(errorMessage)
          : null
        return (
          <DiagnosticFlushRegion
            role={errorMessage ? 'alert' : 'region'}
            aria-label="AI 호출 진단 및 오류 로그"
          >
            <DiagnosticHeaderLine>
              {parsedError ? (
                <DiagnosticErrorBlock>
                  <DiagnosticErrorHeadline>
                    <DiagnosticCauseInline $severity={parsedError.severity}>
                      {parsedError.badgeLabel}
                    </DiagnosticCauseInline>
                    <DiagnosticHeadlineSep aria-hidden="true">·</DiagnosticHeadlineSep>
                    <span>{parsedError.headline}</span>
                  </DiagnosticErrorHeadline>
                  <DiagnosticErrorGuide>
                    {parsedError.actionGuide}
                  </DiagnosticErrorGuide>
                </DiagnosticErrorBlock>
              ) : (
                <DiagnosticNeutralHeadline>
                  최근 AI 실행 진단 내역
                </DiagnosticNeutralHeadline>
              )}
              <DiagnosticLinksGroup>
                {parsedError?.actionUrl && (
                  <AuditLogExternalLink
                    href={parsedError.actionUrl.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>{parsedError.actionUrl.label}</span>
                    <FiArrowUpRight size={11.5} aria-hidden="true" />
                  </AuditLogExternalLink>
                )}
                {auditLogHref && (
                  <AuditLogExternalLink
                    href={auditLogHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>전체 AI 호출 로그</span>
                    <FiArrowUpRight size={11.5} aria-hidden="true" />
                  </AuditLogExternalLink>
                )}
              </DiagnosticLinksGroup>
            </DiagnosticHeaderLine>
            {diagnosticNotes.length > 0 && (
              <DiagnosticList>
                {diagnosticNotes.map((note, idx) => (
                  <li key={`${idx}-${note.slice(0, 24)}`}>{note}</li>
                ))}
              </DiagnosticList>
            )}
          </DiagnosticFlushRegion>
        )
      })()}
    </FlushSection>
  )
}

export interface AiUndoInlineStripProps {
  summaryNote: string
  onUndo: () => void
  onDismiss: () => void
  /** AI 초안 패널을 다시 열어 프롬프트를 고치거나 재실행할 때 */
  onReopen?: () => void
}

export const AiUndoInlineStrip: React.FC<AiUndoInlineStripProps> = ({
  summaryNote,
  onUndo,
  onDismiss,
  onReopen,
}) => {
  return (
    <UndoFlushBar role="status" aria-label="AI 초안 반영 안내">
      <UndoFlushLeft>
        <UndoCheckCircle aria-hidden="true">
          <FiCheck size={11.5} />
        </UndoCheckCircle>
        <strong>AI 초안 반영됨</strong>
        <span>{summaryNote}</span>
      </UndoFlushLeft>
      <UndoFlushRight>
        {onReopen && (
          <UndoActionPillBtn type="button" onClick={onReopen}>
            <span>다시 쓰기</span>
          </UndoActionPillBtn>
        )}
        <UndoActionPillBtn type="button" onClick={onUndo}>
          <FiRotateCcw size={11.5} aria-hidden="true" />
          <span>이전 값으로 되돌리기</span>
        </UndoActionPillBtn>
        <UndoDismissIconBtn
          type="button"
          data-dismiss
          aria-label="안내 닫기"
          title="안내 닫기"
          onClick={onDismiss}
        >
          <FiX size={13.5} aria-hidden="true" />
        </UndoDismissIconBtn>
      </UndoFlushRight>
    </UndoFlushBar>
  )
}

export interface AiUnmatchedActionItem {
  key: string
  categoryLabel: string
  entityName: string
  subLabel?: string | null
  busy?: boolean
  onQuickCreate: () => void
}

export interface AiUnmatchedActionStripProps {
  items: ReadonlyArray<AiUnmatchedActionItem>
  onDismiss?: () => void
}

export const AiUnmatchedActionStrip: React.FC<AiUnmatchedActionStripProps> = ({
  items,
  onDismiss,
}) => {
  if (items.length === 0) return null
  return (
    <UnmatchedFlushBar role="region" aria-label="미등록 연관 항목 빠른 생성">
      <UnmatchedItemsWrap>
        <UnmatchedLeadLabel>미등록 연관 후보</UnmatchedLeadLabel>
        {items.map((item) => (
          <UnmatchedEntry key={item.key}>
            <UnmatchedCategory>{item.categoryLabel}</UnmatchedCategory>
            <UnmatchedEntityName>{item.entityName}</UnmatchedEntityName>
            {item.subLabel && (
              <UnmatchedSubLabel>({item.subLabel})</UnmatchedSubLabel>
            )}
            <UnmatchedCreateBtn
              type="button"
              disabled={item.busy}
              onClick={item.onQuickCreate}
            >
              {item.busy ? (
                <SpinRefreshIcon size={11} aria-hidden="true" />
              ) : (
                <FiPlus size={11.5} aria-hidden="true" />
              )}
              <span>{item.busy ? '생성 중…' : '빠른 생성·연결'}</span>
            </UnmatchedCreateBtn>
          </UnmatchedEntry>
        ))}
      </UnmatchedItemsWrap>
      {onDismiss && (
        <UndoDismissIconBtn
          type="button"
          aria-label="미등록 후보 안내 닫기"
          title="닫기"
          onClick={onDismiss}
        >
          <FiX size={13.5} aria-hidden="true" />
        </UndoDismissIconBtn>
      )}
    </UnmatchedFlushBar>
  )
}

// ─── Animations ─────────────────────────────────────────────────────────────

const fadeSlideIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

const spinAnim = keyframes`
  to {
    transform: rotate(360deg);
  }
`

const sweepLine = keyframes`
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(260%);
  }
`

const SpinRefreshIcon = styled(FiRefreshCw)`
  animation: ${spinAnim} 0.85s linear infinite;
`

// ─── Model Dropdown (Ghost Trigger + Clean Menu, No Nested Badges) ──────────

const ModelDropdownRoot = styled.div`
  position: relative;
  display: inline-flex;
  align-items: center;
`

const ModelTriggerButton = styled.button<{ $open?: boolean }>`
  height: 26px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid
    ${({ theme, $open }) =>
      $open ? theme.colors.border.default : 'transparent'};
  background: ${({ theme, $open }) =>
    $open ? theme.colors.hover : 'transparent'};
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font: inherit;
  font-size: 12px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.12s ease,
    color 0.12s ease,
    border-color 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const ModelTriggerName = styled.span`
  max-width: 136px;
  overflow: hidden;
  text-overflow: ellipsis;
`

const ModelChevron = styled(FiChevronDown)<{ $open?: boolean }>`
  opacity: 0.7;
  flex-shrink: 0;
  transform: ${({ $open }) => ($open ? 'rotate(180deg)' : 'rotate(0deg)')};
  transition: transform 0.14s ease;
`

const ModelPopoverMenu = styled.div`
  position: fixed;
  width: min(${MODEL_MENU_WIDTH}px, calc(100vw - ${MODEL_MENU_EDGE * 2}px));
  padding: 4px;
  /* body로 포털되므로 모달(MODAL_CONTENT) 위에 — 등록 모달 '더보기' 메뉴와 같은 층 */
  z-index: ${Z_INDEX.RICH_TEXT_EDITOR_OVERLAY + 30};
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 12px 28px rgba(0, 0, 0, 0.5)'
      : '0 10px 24px rgba(0, 0, 0, 0.09)'};
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  animation: ${fadeSlideIn} 0.12s ease-out;
`

const ModelOptionItem = styled.button<{ $selected?: boolean }>`
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: 4px;
  background: ${({ theme, $selected }) =>
    $selected
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.09)'
        : '#efefef'
      : 'transparent'};
  text-align: left;
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  transition: background-color 0.1s ease;

  &:hover {
    background: ${({ theme, $selected }) =>
      $selected
        ? theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.13)'
          : '#e6e6e6'
        : theme.colors.hover};
  }
`

const ModelOptionTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const ModelOptionTitleGroup = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
`

const ModelOptionName = styled.span`
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ModelMetaDot = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ModelTierText = styled.span<{ $paid?: boolean }>`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme, $paid }) =>
    $paid
      ? theme.mode === 'dark'
        ? '#fcc934'
        : '#b06000'
      : theme.colors.text.secondary};
`

const ModelOptionMetaRight = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
`

const ModelSpeedText = styled.span`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ModelSelectedCheck = styled.span`
  display: inline-flex;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ModelOptionDesc = styled.span`
  font-size: 11px;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.secondary};
`

// ─── Header Trigger Button (Single Flat Layer) ──────────────────────────────

const HeaderTriggerBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease,
    color 0.14s ease;

  @media (max-width: 768px) {
    height: 28px;
    padding: 0 9px;
  }

  ${({ theme, $active }) =>
    $active
      ? css`
          border: 1px solid ${theme.colors.button.primary};
          background: ${theme.colors.button.primary};
          color: ${theme.colors.button.text};
        `
      : css`
          border: 1px solid ${theme.colors.border.default};
          background: ${theme.mode === 'dark' ? '#202020' : '#f4f4f4'};
          color: ${theme.colors.text.primary};
        `}

  &:hover:not(:disabled) {
    border-color: ${({ theme, $active }) =>
      $active ? theme.colors.button.hover : theme.colors.border.medium};
    background: ${({ theme, $active }) =>
      $active ? theme.colors.button.hover : theme.colors.hover};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
`

// ─── Inline Quick Fill ──────────────────────────────────────────────────────

const QuickFillRow = styled.div`
  margin-top: 4px;
  display: flex;
  align-items: center;
`

const QuickFillBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#202020' : '#f4f4f4'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease;

  > svg {
    flex-shrink: 0;
  }

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
`

// ─── Editorial AI Studio Surface (Single Framed Layer, Zero Nested Cards) ───

const shimmerPulse = keyframes`
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.95; }
`

const FlushSection = styled.div<{ $loading?: boolean }>`
  position: relative;
  overflow: hidden;
  margin-bottom: 16px;
  padding: 12px 14px 13px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme, $loading }) =>
      $loading ? theme.colors.text.primary : theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1c1c1c' : '#fafafa'};
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: ${fadeSlideIn} 0.14s ease-out;
`

const TopProgressRule = styled.div<{ $loading?: boolean }>`
  position: absolute;
  top: 0;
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
        width: 42%;
        background: linear-gradient(
          90deg,
          transparent,
          ${theme.colors.text.primary},
          transparent
        );
        animation: ${sweepLine} 1.15s ease-in-out infinite;
      }
    `}
`

const SectionTopRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
`

const TitleInlineGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
`

const AccentIconBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 5px;
  flex-shrink: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#262626' : '#ebebeb'};
  color: ${({ theme }) => theme.colors.text.primary};
`

const SectionTitleText = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SectionSubtitleText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  @media (max-width: 720px) {
    display: none;
  }
`

const TopRightControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
`

const CloseIconBtn = styled.button`
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const QuickBarRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
`

const ExampleLinksRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const ExamplePrefix = styled.span`
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-right: 2px;
`

const ExampleLinkBtn = styled.button<{ $active?: boolean }>`
  height: 24px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? theme.colors.text.primary : theme.colors.border.default};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#262626'
        : '#ebebeb'
      : theme.mode === 'dark'
        ? '#181818'
        : '#ffffff'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 650 : 550)};
  cursor: pointer;
  transition:
    color 0.12s ease,
    border-color 0.12s ease,
    background-color 0.12s ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const InlineTextTools = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
`

const TextToolBtn = styled.button`
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: color 0.12s ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

// Only ONE bordered element in the entire section — matches standard modal FormInput!
const PromptTextarea = styled.textarea`
  display: block;
  width: 100%;
  min-height: 76px;
  max-height: 200px;
  resize: vertical;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#161616' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.55;
  outline: none;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &:hover:not(:disabled):not(:focus) {
    border-color: ${({ theme }) => theme.colors.border.medium};
  }

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#181818' : '#ffffff'};
    border-color: ${({ theme }) => theme.colors.text.primary};
  }

  @media (max-width: 768px) {
    font-size: 16px;
  }
`

const SectionBottomRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const BottomLeftMeta = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
`

const OverwriteSwitchLabel = styled.label<{
  $checked: boolean
  $disabled?: boolean
}>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: ${({ $disabled }) => ($disabled ? 'not-allowed' : 'pointer')};
  opacity: ${({ $disabled }) => ($disabled ? 0.55 : 1)};
  user-select: none;
`

const HiddenCheckbox = styled.input`
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
`

const SwitchTrack = styled.span<{ $checked: boolean }>`
  width: 28px;
  height: 16px;
  padding: 2px;
  border-radius: 999px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  background: ${({ theme, $checked }) =>
    $checked
      ? theme.colors.button.primary
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.18)'
        : 'rgba(0, 0, 0, 0.18)'};
  transition: background-color 0.15s ease;
`

const SwitchThumb = styled.span<{ $checked: boolean }>`
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: ${({ theme, $checked }) =>
    $checked ? theme.colors.button.text : '#ffffff'};
  transform: ${({ $checked }) =>
    $checked ? 'translateX(12px)' : 'translateX(0)'};
  transition: transform 0.15s ease;
`

const ShortcutInlineText = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  @media (max-width: 640px) {
    display: none;
  }
`

const LoadingInlineText = styled.span`
  font-size: 12px;
  font-weight: 550;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ActionRightGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-left: auto;

  @media (max-width: 640px) {
    width: 100%;
    justify-content: flex-end;
  }
`

const DoneInlineText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#34d399' : '#047857')};
`

const UndoGhostBtn = styled.button`
  padding: 4px 6px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: color 0.12s ease, background-color 0.12s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

const RunPrimaryBtn = styled.button`
  height: 30px;
  padding: 0 14px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: opacity 0.14s ease, background-color 0.14s ease;

  @media (max-width: 640px) {
    min-height: 34px;
    padding: 0 14px;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const DiagToggleBtn = styled.button`
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const DiagnosticFlushRegion = styled.div`
  padding: 10px 0 2px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11.5px;
  line-height: 1.5;
  animation: ${fadeSlideIn} 0.14s ease-out;
`

const DiagnosticHeaderLine = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 14px;
`

const DiagnosticErrorBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
`

const DiagnosticErrorHeadline = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
  line-height: 1.45;
`

const DiagnosticCauseInline = styled.span<{ $severity?: 'danger' | 'warn' }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  color: ${({ theme, $severity }) =>
    $severity === 'warn'
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#b45309'
      : theme.mode === 'dark'
        ? '#fca5a5'
        : '#dc2626'};

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
  }
`

const DiagnosticHeadlineSep = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-weight: 400;
`

const DiagnosticErrorGuide = styled.div`
  padding-left: 11px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.5;
`

const DiagnosticLinksGroup = styled.div`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
`

const DiagnosticNeutralHeadline = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const AuditLogExternalLink = styled.a`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 11.5px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  white-space: nowrap;
`

const DiagnosticList = styled.ul`
  margin: 0;
  padding: 0 0 0 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LoadingSkeletonStrip = styled.div`
  padding-top: 8px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const LoadingSkeletonCaption = styled.span`
  font-size: 11.5px;
  font-weight: 550;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LoadingSkeletonBars = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
`

const LoadingSkeletonBar = styled.span<{ $width: string }>`
  display: block;
  width: ${({ $width }) => $width};
  height: 7px;
  border-radius: 3px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(0, 0, 0, 0.1)'};
  animation: ${shimmerPulse} 1.3s ease-in-out infinite;
`

// ─── Flush Undo Inline Strip ────────────────────────────────────────────────

const UndoFlushBar = styled.div`
  margin-bottom: 14px;
  padding: 7px 10px 7px 12px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(52, 211, 153, 0.28)'
        : 'rgba(16, 185, 129, 0.24)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.08)'
      : 'rgba(236, 253, 245, 0.78)'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: 12px;
  animation: ${fadeSlideIn} 0.14s ease-out;
`

const UndoCheckCircle = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  flex-shrink: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.24)'
      : 'rgba(16, 185, 129, 0.16)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
`

const UndoFlushLeft = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;

  strong {
    font-weight: 700;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
  }

  span {
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const UndoFlushRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
`

const UndoActionPillBtn = styled.button`
  height: 25px;
  padding: 0 9px;
  border-radius: 5px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

const UndoDismissIconBtn = styled.button`
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

const UnmatchedFlushBar = styled.div`
  margin-bottom: 14px;
  padding: 7px 12px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  font-size: 12px;
  animation: ${fadeSlideIn} 0.14s ease-out;
`

const UnmatchedItemsWrap = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  min-width: 0;
`

const UnmatchedLeadLabel = styled.strong`
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const UnmatchedEntry = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
`

const UnmatchedCategory = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const UnmatchedEntityName = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const UnmatchedSubLabel = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const UnmatchedCreateBtn = styled.button`
  height: 23px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
`
