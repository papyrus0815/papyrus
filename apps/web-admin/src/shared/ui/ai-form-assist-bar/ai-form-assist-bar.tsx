import React, { useEffect, useRef, useState } from 'react'

import {
  FiCheck,
  FiCornerDownLeft,
  FiCpu,
  FiRotateCcw,
  FiX,
  FiZap,
} from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import {
  SHARED_AI_ASSIST_CHOICES,
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from './ai-model-preference'

export interface AiAssistModelChoice {
  id: string
  label: string
}

export const AI_ASSIST_MODEL_CHOICES: ReadonlyArray<AiAssistModelChoice> =
  SHARED_AI_ASSIST_CHOICES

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
      <FiZap size={12.5} aria-hidden="true" />
      <span>{loading ? 'AI 작성 중...' : label}</span>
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
  return (
    <QuickFillRow>
      <QuickFillBtn type="button" disabled={loading} onClick={onClick}>
        <FiZap size={11.5} aria-hidden="true" />
        <span>
          {loading
            ? `‘${subjectLabel}’ 내용을 분석해 채우는 중...`
            : `입력한 ‘${subjectLabel.length > 22 ? `${subjectLabel.slice(0, 22)}…` : subjectLabel}’ 기준으로 나머지 칸 자동 채우기`}
        </span>
      </QuickFillBtn>
    </QuickFillRow>
  )
}

export interface AiFormAssistPanelProps {
  isOpen: boolean
  loading: boolean
  title: string
  placeholder: string
  examples?: ReadonlyArray<{ label: string; value: string }>
  initialSeedText?: string
  overwriteExisting: boolean
  onOverwriteChange: (next: boolean) => void
  onRun: (promptOrText: string, modelId: string) => void
  onClose: () => void
  lastSummaryNote?: string | null
  onUndo?: () => void
}

export const AiFormAssistPanel: React.FC<AiFormAssistPanelProps> = ({
  isOpen,
  loading,
  title,
  placeholder,
  examples = [],
  initialSeedText = '',
  overwriteExisting,
  onOverwriteChange,
  onRun,
  onClose,
  lastSummaryNote,
  onUndo,
}) => {
  const [inputText, setInputText] = useState('')
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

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

  const handleModelChange = (ev: React.ChangeEvent<HTMLSelectElement>) => {
    const next = ev.target.value
    setSelectedModel(next)
    savePreferredAiModel(next)
  }

  const triggerRun = () => {
    if (!effectiveText || loading) return
    onRun(effectiveText, selectedModel)
  }

  return (
    <PanelContainer role="region" aria-label={title}>
      <PanelTopBar>
        <TitleRow>
          <SparkBadge aria-hidden="true">
            <FiZap size={12} />
          </SparkBadge>
          <PanelTitleText>{title}</PanelTitleText>
        </TitleRow>

        <TopRightControls>
          <ModelSelectWrap title="초안 작성에 사용할 AI 모델">
            <FiCpu size={11.5} aria-hidden="true" />
            <ModelSelect
              aria-label="AI 모델 선택"
              value={selectedModel}
              onChange={handleModelChange}
              disabled={loading}
            >
              {AI_ASSIST_MODEL_CHOICES.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </ModelSelect>
          </ModelSelectWrap>

          <CloseIconBtn
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="AI 초안 도우미 닫기"
          >
            <FiX size={14} />
          </CloseIconBtn>
        </TopRightControls>
      </PanelTopBar>

      {examples.length > 0 && (
        <ExampleChipsRow>
          <ExamplePrefix>예시:</ExamplePrefix>
          {examples.map((ex) => (
            <ExampleChip
              key={ex.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setInputText(ex.value)
                textareaRef.current?.focus()
              }}
            >
              {ex.label}
            </ExampleChip>
          ))}
        </ExampleChipsRow>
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

      <PanelBottomBar>
        <OverwriteToggleLabel>
          <input
            type="checkbox"
            checked={overwriteExisting}
            disabled={loading}
            onChange={(ev) => onOverwriteChange(ev.target.checked)}
          />
          <span>이미 입력된 칸도 함께 덮어쓰기</span>
        </OverwriteToggleLabel>

        <ActionRightGroup>
          {lastSummaryNote && !loading && (
            <DoneBadge>
              <FiCheck size={11.5} />
              <span>{lastSummaryNote}</span>
            </DoneBadge>
          )}
          {onUndo && !loading && (
            <UndoBtn type="button" onClick={onUndo}>
              <FiRotateCcw size={11.5} />
              <span>이전 값으로 되돌리기</span>
            </UndoBtn>
          )}
          <RunPrimaryBtn
            type="button"
            disabled={loading || !effectiveText}
            onClick={triggerRun}
          >
            {loading ? (
              <span>내용 분석 및 양식 채우는 중...</span>
            ) : (
              <>
                <span>양식 자동 채우기</span>
                <FiCornerDownLeft size={12} />
              </>
            )}
          </RunPrimaryBtn>
        </ActionRightGroup>
      </PanelBottomBar>
    </PanelContainer>
  )
}

const slideDown = keyframes`
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

const HeaderTriggerBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.14s ease;

  @media (max-width: 768px) {
    height: 30px;
    padding: 0 10px;
  }

  ${({ theme, $active }) =>
    $active
      ? css`
          border: 1px solid
            ${theme.mode === 'dark'
              ? 'rgba(129, 140, 248, 0.55)'
              : 'rgba(79, 70, 229, 0.42)'};
          background: ${theme.mode === 'dark'
            ? 'rgba(99, 102, 241, 0.2)'
            : 'rgba(99, 102, 241, 0.1)'};
          color: ${theme.mode === 'dark' ? '#c7d2fe' : '#4338ca'};
        `
      : css`
          border: 1px solid
            ${theme.mode === 'dark'
              ? 'rgba(129, 140, 248, 0.28)'
              : 'rgba(99, 102, 241, 0.25)'};
          background: ${theme.mode === 'dark'
            ? 'rgba(99, 102, 241, 0.09)'
            : 'rgba(99, 102, 241, 0.05)'};
          color: ${theme.mode === 'dark' ? '#a5b4fc' : '#4f46e5'};
        `}

  &:hover:not(:disabled) {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.6)'
        : 'rgba(79, 70, 229, 0.5)'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(99, 102, 241, 0.22)'
        : 'rgba(99, 102, 241, 0.11)'};
  }

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`

const QuickFillRow = styled.div`
  margin-top: 6px;
  display: flex;
  align-items: center;
`

const QuickFillBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.28)'
        : 'rgba(99, 102, 241, 0.24)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(99, 102, 241, 0.1)'
      : 'rgba(99, 102, 241, 0.05)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a5b4fc' : '#4f46e5')};
  font: inherit;
  font-size: 12px;
  font-weight: 550;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition: all 0.14s ease;

  > svg {
    flex-shrink: 0;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(99, 102, 241, 0.18)'
        : 'rgba(99, 102, 241, 0.1)'};
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
`

const PanelContainer = styled.div`
  margin-bottom: 18px;
  padding: 13px 15px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.32)'
        : 'rgba(99, 102, 241, 0.26)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(30, 33, 48, 0.68)'
      : 'rgba(248, 250, 255, 0.95)'};
  display: flex;
  flex-direction: column;
  gap: 9px;
  animation: ${slideDown} 0.16s ease-out;
`

const PanelTopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const TitleRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
`

const SparkBadge = styled.span`
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(99, 102, 241, 0.22)'
      : 'rgba(99, 102, 241, 0.12)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a5b4fc' : '#4f46e5')};
`

const PanelTitleText = styled.span`
  font-size: 13px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const TopRightControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const ModelSelectWrap = styled.div`
  height: 26px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.12)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 17, 23, 0.65)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

const ModelSelect = styled.select`
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 550;
  outline: none;
  cursor: pointer;

  @media (max-width: 640px) {
    max-width: 146px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`

const CloseIconBtn = styled.button`
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ExampleChipsRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const ExamplePrefix = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ExampleChip = styled.button`
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.11)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: all 0.12s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.45)'
        : 'rgba(99, 102, 241, 0.4)'};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#c7d2fe' : '#4338ca')};
  }
`

const PromptTextarea = styled.textarea`
  width: 100%;
  min-height: 68px;
  max-height: 180px;
  resize: vertical;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.14)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(12, 14, 20, 0.78)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  outline: none;

  @media (max-width: 768px) {
    font-size: 16px;
  }

  &:focus {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.65)'
        : 'rgba(79, 70, 229, 0.55)'};
  }
`

const PanelBottomBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const OverwriteToggleLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  user-select: none;

  input {
    accent-color: #6366f1;
    cursor: pointer;
  }
`

const ActionRightGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;

  @media (max-width: 640px) {
    width: 100%;
    justify-content: flex-end;
  }
`

const DoneBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 550;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#34d399' : '#047857')};
`

const RunPrimaryBtn = styled.button`
  height: 31px;
  padding: 0 13px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#6366f1' : '#4f46e5'};
  color: #ffffff;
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
    min-height: 36px;
    padding: 0 15px;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#818cf8' : '#4338ca'};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const UndoBtn = styled.button`
  height: 29px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(148, 163, 184, 0.3)'
        : 'rgba(100, 116, 139, 0.28)'};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#818cf8' : '#4f46e5'};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#a5b4fc' : '#4338ca')};
  }
`

export interface AiUndoInlineStripProps {
  summaryNote: string
  onUndo: () => void
  onDismiss: () => void
}

export const AiUndoInlineStrip: React.FC<AiUndoInlineStripProps> = ({
  summaryNote,
  onUndo,
  onDismiss,
}) => {
  return (
    <UndoInlineStripWrap role="status" aria-label="AI 초안 반영 안내">
      <span>✓ AI 초안 반영됨 ({summaryNote})</span>
      <div>
        <button type="button" onClick={onUndo}>
          <FiRotateCcw size={12} aria-hidden="true" />
          이전 값으로 되돌리기
        </button>
        <button
          type="button"
          data-dismiss
          aria-label="안내 닫기"
          onClick={onDismiss}
        >
          닫기
        </button>
      </div>
    </UndoInlineStripWrap>
  )
}

const UndoInlineStripWrap = styled.div`
  margin-bottom: 14px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(52, 211, 153, 0.28)'
        : 'rgba(16, 185, 129, 0.26)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.08)'
      : 'rgba(236, 253, 245, 0.85)'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};

  > div {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 6px;
    border: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(148, 163, 184, 0.28)'
          : 'rgba(15, 23, 42, 0.16)'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;

    &[data-dismiss] {
      border-color: transparent;
      background: transparent;
      color: ${({ theme }) => theme.colors.text.secondary};
    }
  }
`

