import React, { useEffect, useRef, useState } from 'react'

import { LuCheck, LuChevronDown, LuRotateCcw, LuSparkles } from 'react-icons/lu'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  MOTION,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import type { AiModelOption } from '@/shared/api/ai-copilot'
import { Z_INDEX } from '@/shared/styles/z-index'
import { SHARED_AI_MODEL_CATALOG } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

const ROUND_SANS =
  "'Google Sans', 'Pretendard Variable', Pretendard, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif"

export const DEFAULT_MODEL_OPTIONS: AiModelOption[] =
  SHARED_AI_MODEL_CATALOG.map((spec) => ({
    id: spec.id,
    label: spec.label,
    series: spec.series,
    tierHint: spec.tierHint,
    speedLabel: spec.speedLabel,
    description: spec.description,
  }))

export function formatModelDisplayLabel(
  modelId: string | null | undefined,
  options: AiModelOption[] = DEFAULT_MODEL_OPTIONS,
): string {
  if (!modelId) return 'Gemini 3 Flash'
  const matched = options.find((item) => item.id === modelId)
  return matched ? matched.label : modelId
}

interface ModelSelectorPopoverProps {
  selectedModel: string
  serverDefaultModel?: string
  availableModels?: AiModelOption[]
  onSelectModel: (nextModel: string) => void
}

export function ModelSelectorPopover({
  selectedModel,
  serverDefaultModel = 'gemini-3-flash-preview',
  availableModels,
  onSelectModel,
}: ModelSelectorPopoverProps) {
  const [open, setOpen] = useState(false)
  const [customInput, setCustomInput] = useState('')
  const rootRef = useRef<HTMLDivElement | null>(null)

  const modelList =
    availableModels && availableModels.length > 0
      ? availableModels
      : DEFAULT_MODEL_OPTIONS

  const activeId = selectedModel || serverDefaultModel
  const activeDisplay = formatModelDisplayLabel(activeId, modelList)
  const isCustomModel = !modelList.some((item) => item.id === activeId)

  useEffect(() => {
    if (!open) return
    const handleMouseDown = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleApplyCustom = () => {
    const cleaned = customInput.trim().replace(/^models\//i, '')
    if (!cleaned) return
    onSelectModel(cleaned)
    setCustomInput('')
    setOpen(false)
  }

  return (
    <AnchorWrap ref={rootRef}>
      <TriggerBtn
        type="button"
        $open={open}
        onClick={() => setOpen((prev) => !prev)}
        title="질의·문서 추출·기록 점검에 사용할 AI 모델을 선택합니다"
      >
        <SparkleIconWrap>
          <LuSparkles size={12} />
        </SparkleIconWrap>
        <TriggerLabel>{activeDisplay}</TriggerLabel>
        <LuChevronDown
          size={12.5}
          style={{
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: `transform ${MOTION.fast}`,
            opacity: 0.7,
          }}
        />
      </TriggerBtn>

      {open && (
        <PopoverPanel role="dialog" aria-label="AI 모델 선택">
          <PanelHeader>
            <PanelTitle>AI 분석 모델</PanelTitle>
            <ResetLinkBtn
              type="button"
              onClick={() => {
                onSelectModel(serverDefaultModel)
                setOpen(false)
              }}
            >
              <LuRotateCcw size={10.5} /> 기본값
            </ResetLinkBtn>
          </PanelHeader>

          <OptionList>
            {modelList.map((item) => {
              const isSelected = activeId === item.id
              return (
                <OptionCard
                  key={item.id}
                  type="button"
                  $selected={isSelected}
                  onClick={() => {
                    onSelectModel(item.id)
                    setOpen(false)
                  }}
                >
                  <OptionTopRow>
                    <OptionNameRow>
                      <OptionLabel>{item.label}</OptionLabel>
                      <TierBadge $paid={item.tierHint === 'PAID_ONLY'}>
                        {item.tierHint === 'PAID_ONLY'
                          ? '결제 연동 시'
                          : '무료 지원'}
                      </TierBadge>
                    </OptionNameRow>
                    <RightMeta>
                      <SpeedTag>{item.speedLabel}</SpeedTag>
                      {isSelected && (
                        <CheckMark>
                          <LuCheck size={13} />
                        </CheckMark>
                      )}
                    </RightMeta>
                  </OptionTopRow>
                  <OptionDesc>{item.description}</OptionDesc>
                  <ModelCodeText>{item.id}</ModelCodeText>
                </OptionCard>
              )
            })}
          </OptionList>

          <CustomSection>
            <CustomCaption>
              직접 모델 식별자 입력 {isCustomModel ? `(현재: ${activeId})` : ''}
            </CustomCaption>
            <CustomInputRow>
              <CustomInput
                value={customInput}
                onChange={(ev) => setCustomInput(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    ev.preventDefault()
                    handleApplyCustom()
                  }
                }}
                placeholder="예: gemini-4-argon, gemini-3.8-flash"
              />
              <ApplyBtn
                type="button"
                disabled={!customInput.trim()}
                onClick={handleApplyCustom}
              >
                적용
              </ApplyBtn>
            </CustomInputRow>
            <HelperFoot>
              선택한 모델은 브라우저에 자동 저장되며, 유료 전용 모델 호출이 제한될 경우 지원 모델로 자동 전환됩니다.
            </HelperFoot>
          </CustomSection>
        </PopoverPanel>
      )}
    </AnchorWrap>
  )
}

const AnchorWrap = styled.div`
  position: relative;
  display: inline-flex;
  align-items: center;
`

const SparkleIconWrap = styled.span`
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(167, 139, 250, 0.18)'
      : 'rgba(139, 92, 246, 0.12)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#7c3aed')};
`

const TriggerBtn = styled.button<{ $open?: boolean }>`
  height: 32px;
  padding: 0 11px 0 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $open }) =>
      $open
        ? ledgerAccentBorder(theme.mode)
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.09)'
          : 'rgba(15, 23, 42, 0.09)'};
  background: ${({ theme, $open }) =>
    $open
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : '#ffffff'};
  color: ${({ theme, $open }) =>
    $open ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all ${MOTION.fast};

  &:hover {
    border-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const TriggerLabel = styled.span`
  max-width: 145px;
  overflow: hidden;
  text-overflow: ellipsis;
`

const PopoverPanel = styled.div`
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 360px;
  z-index: ${Z_INDEX.DIALOG_OVERLAY};
  border-radius: 18px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1c1d22' : ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 18px 44px rgba(0, 0, 0, 0.56)'
      : '0 14px 36px rgba(15, 23, 42, 0.11)'};
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;

  @media (max-width: 640px) {
    right: -40px;
    width: 312px;
  }
`

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 8px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const PanelTitle = styled.span`
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ResetLinkBtn = styled.button`
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: ${ROUND_SANS};
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  padding: 3px 8px;
  border-radius: 999px;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const OptionList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 390px;
  overflow-y: auto;
`

const OptionCard = styled.button<{ $selected?: boolean }>`
  width: 100%;
  flex-shrink: 0;
  text-align: left;
  padding: 10px 12px;
  border-radius: 13px;
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? ledgerAccentBorder(theme.mode) : ledgerHairline(theme.mode)};
  background: ${({ theme, $selected }) =>
    $selected ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  transition: all ${MOTION.fast};

  &:hover {
    border-color: ${({ theme, $selected }) =>
      $selected
        ? ledgerAccentBorder(theme.mode)
        : ledgerHairlineHover(theme.mode)};
    background: ${({ theme, $selected }) =>
      $selected
        ? ledgerAccentSubtle(theme.mode)
        : ledgerHoverFill(theme.mode)};
  }
`

const OptionTopRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const OptionNameRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const OptionLabel = styled.span`
  font-family: ${ROUND_SANS};
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const TierBadge = styled.span<{ $paid?: boolean }>`
  font-family: ${ROUND_SANS};
  font-size: 10px;
  font-weight: 650;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $paid }) =>
      $paid
        ? theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.35)'
          : 'rgba(217, 119, 6, 0.26)'
        : theme.mode === 'dark'
          ? 'rgba(16, 185, 129, 0.35)'
          : 'rgba(5, 150, 105, 0.24)'};
  background: ${({ theme, $paid }) =>
    $paid
      ? theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.13)'
        : 'rgba(254, 243, 199, 0.72)'
      : theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.13)'
        : 'rgba(209, 250, 229, 0.72)'};
  color: ${({ theme, $paid }) =>
    $paid
      ? theme.mode === 'dark'
        ? '#fbbf24'
        : '#b45309'
      : theme.mode === 'dark'
        ? '#34d399'
        : '#047857'};
`

const RightMeta = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const SpeedTag = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 10.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CheckMark = styled.span`
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  display: inline-flex;
  align-items: center;
`

const OptionDesc = styled.span`
  font-size: 11.5px;
  line-height: 1.42;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ModelCodeText = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 10.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CustomSection = styled.div`
  padding-top: 8px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const CustomCaption = styled.span`
  font-family: ${ROUND_SANS};
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CustomInputRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
`

const CustomInput = styled.input`
  ${DIGIT_DISPLAY}
  flex: 1;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 11.5px;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }
`

const ApplyBtn = styled.button`
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const HelperFoot = styled.p`
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
