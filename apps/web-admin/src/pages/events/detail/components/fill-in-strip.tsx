import { FiPlus } from 'react-icons/fi'
import styled from 'styled-components'

import {
  RADIUS,
  ledgerAccent,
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
}

export function FillInStrip({ items, onReveal }: FillInStripProps) {
  if (items.length === 0) return null
  return (
    <Pod id="fill-in" aria-label="비어 있는 기록 채우기">
      <PodLabel>더 기록하기</PodLabel>
      <ChipRow>
        {items.map((item) => (
          <AddChip
            key={item.id}
            type="button"
            onClick={() => onReveal(item.id)}
            title={item.hint ?? `${item.label ?? item.fillLabel} 작성 열기`}
          >
            <FiPlus size={12} aria-hidden />
            <span>{item.fillLabel}</span>
          </AddChip>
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
