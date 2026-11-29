import { FiPlus } from 'react-icons/fi'
import styled from 'styled-components'

import {
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHoverFill,
  ledgerSubtleFill,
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

/**
 * 비어 있어 접어 둔 섹션들을 가로줄 없는 한 덩어리 칩 바로 모아 보여 준다.
 * 여러 곳에 흩어져 있던 '+ 작성' 목록을 이 자리 한 곳으로 단순화한다.
 */
export function FillInStrip({ items, onReveal }: FillInStripProps) {
  if (items.length === 0) return null
  return (
    <Pod id="fill-in" aria-label="비어 있는 기록 채우기">
      <PodLabel>비어 있는 기록 추가</PodLabel>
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
  gap: 10px 14px;
  padding: 12px 16px;
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
`

const PodLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${metaText};
  white-space: nowrap;
`

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const AddChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: none;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.28 : 0.05)});
  transition:
    background 0.16s ease,
    color 0.16s ease,
    transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);

  svg {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    transform: translateY(-1px);

    svg {
      transform: rotate(90deg);
    }
  }

  &:active {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    transform: translateY(0);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
    svg {
      transition: none;
    }
    &:hover {
      transform: none;
    }
  }
`
