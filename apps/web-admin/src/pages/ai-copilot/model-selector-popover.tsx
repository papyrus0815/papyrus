import React, { useEffect, useRef, useState } from 'react'

import { FiCheck, FiChevronDown, FiCpu, FiRotateCcw } from 'react-icons/fi'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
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

export const DEFAULT_MODEL_OPTIONS: AiModelOption[] = [
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 2~5초',
    description: '빠른 응답과 안정적인 사료 요약 · 기본 추천',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    series: 'GEMINI_4',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 10~18초',
    description: 'Gemini 4 경량 추론 모델 · 무료 키 사용 가능',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 1~3초',
    description: '초고속 경량 응답 · 빠른 초안 확인용',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    series: 'GEMINI_4',
    tierHint: 'PAID_ONLY',
    speedLabel: '약 5~12초',
    description: '고성능 추론 · 복합 사료 대조 특화 (유료 결제 연동 필요)',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    series: 'GEMINI_4',
    tierHint: 'PAID_ONLY',
    speedLabel: '약 12~25초',
    description: '최상위 심층 법률·조약 해석 모델 (유료 결제 연동 필요)',
  },
]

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
        <FiCpu size={12.5} />
        <TriggerLabel>{activeDisplay}</TriggerLabel>
        <FiChevronDown
          size={12}
          style={{
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: `transform ${MOTION.snappy}`,
          }}
        />
      </TriggerBtn>

      {open && (
        <PopoverPanel role="dialog" aria-label="AI 모델 선택">
          <PanelHeader>
            <PanelTitle>AI 분석 모델 선택</PanelTitle>
            <ResetLinkBtn
              type="button"
              onClick={() => {
                onSelectModel(serverDefaultModel)
                setOpen(false)
              }}
            >
              <FiRotateCcw size={10.5} /> 기본값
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
                      {isSelected && <CheckMark><FiCheck size={13} /></CheckMark>}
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
              선택한 모델은 브라우저에 자동 저장됩니다. 무료 등급 키에서 유료 전용 모델 선택 시 응답이 끊기지 않도록 지원 모델로 자동 전환해 안내합니다.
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

const TriggerBtn = styled.button<{ $open?: boolean }>`
  height: 30px;
  padding: 0 10px;
  border-radius: ${RADIUS.sm};
  border: 1px solid
    ${({ theme, $open }) =>
      $open ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $open }) =>
    $open ? ledgerAccentSubtle(theme.mode) : ledgerSubtleFill(theme.mode)};
  color: ${({ theme, $open }) =>
    $open ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all ${MOTION.snappy};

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
  width: 356px;
  z-index: ${Z_INDEX.DIALOG_OVERLAY};
  border-radius: ${RADIUS.md};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#14161b' : ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 18px 42px rgba(0, 0, 0, 0.62)'
      : '0 16px 38px rgba(15, 23, 42, 0.14)'};
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;

  @media (max-width: 640px) {
    right: -40px;
    width: 310px;
  }
`

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 2px 6px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const PanelTitle = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ResetLinkBtn = styled.button`
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const OptionList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 410px;
  overflow-y: auto;
`

const OptionCard = styled.button<{ $selected?: boolean }>`
  width: 100%;
  flex-shrink: 0;
  text-align: left;
  padding: 9px 10px;
  border-radius: ${RADIUS.sm};
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? ledgerAccentBorder(theme.mode) : ledgerHairline(theme.mode)};
  background: ${({ theme, $selected }) =>
    $selected ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  transition: all ${MOTION.snappy};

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
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const TierBadge = styled.span<{ $paid?: boolean }>`
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $paid }) =>
      $paid
        ? theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.35)'
          : 'rgba(217, 119, 6, 0.3)'
        : theme.mode === 'dark'
          ? 'rgba(16, 185, 129, 0.35)'
          : 'rgba(5, 150, 105, 0.28)'};
  background: ${({ theme, $paid }) =>
    $paid
      ? theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.12)'
        : 'rgba(254, 243, 199, 0.7)'
      : theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.12)'
        : 'rgba(209, 250, 229, 0.7)'};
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
  line-height: 1.4;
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
  font-size: 11px;
  font-weight: 600;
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
  height: 28px;
  padding: 0 8px;
  border-radius: ${RADIUS.sm};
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
  height: 28px;
  padding: 0 10px;
  border-radius: ${RADIUS.sm};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const HelperFoot = styled.p`
  margin: 0;
  font-size: 10.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
