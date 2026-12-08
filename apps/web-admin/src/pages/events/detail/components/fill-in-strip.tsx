import { Fragment } from 'react'
import { FiCpu, FiPlus } from 'react-icons/fi'
import styled from 'styled-components'

import {
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHoverFill,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'

import { type FoldableSectionId } from './section-outline.lib'

interface FillInStripProps {
  items: ReadonlyArray<{
    id: FoldableSectionId
    label?: string
    fillLabel: string
    hint?: string
  }>
  onReveal: (id: FoldableSectionId) => void
  onRevealWithAi?: (id: FoldableSectionId) => void
}

export function FillInStrip({
  items,
  onReveal,
  onRevealWithAi,
}: FillInStripProps) {
  if (items.length === 0) return null
  return (
    <Pod id="fill-in" aria-label="비어 있는 기록 채우기">
      <PodLabel>더 기록하기</PodLabel>
      <ChipRow>
        {items.map((item) => (
          <Fragment key={item.id}>
            <AddChip
              type="button"
              onClick={() => onReveal(item.id)}
              title={item.hint ?? `${item.label ?? item.fillLabel} 작성 열기`}
            >
              <FiPlus size={12} aria-hidden />
              <span>{item.fillLabel}</span>
            </AddChip>
            {item.id === 'background' && onRevealWithAi && (
              <AiChip
                type="button"
                onClick={() => onRevealWithAi('background')}
                title="사건 맥락과 연관 기록을 바탕으로 AI 배경 초안 작성"
              >
                <FiCpu size={12} aria-hidden />
                <span>AI로 배경 쓰기</span>
              </AiChip>
            )}
          </Fragment>
        ))}
      </ChipRow>
    </Pod>
  )
}

const Pod = styled.section`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding: 4px 0;
  background: transparent;
`

const PodLabel = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
  white-space: nowrap;
`

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
`

const AddChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  margin: 0 -4px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.14s ease,
    color 0.14s ease;

  svg {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const AiChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.221)'
        : 'rgba(128, 128, 128, 0.26)'};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition:
    background 0.14s ease,
    border-color 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.13)'
        : 'rgba(128, 128, 128, 0.12)'};
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`
