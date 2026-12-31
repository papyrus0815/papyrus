/** AI가 쓴 그대로인 칸의 이름 옆에 붙는 작은 ✦ — 사람이 고치면 사라진다. */
import { createContext, useContext } from 'react'

import { LuSparkles } from 'react-icons/lu'
import styled from 'styled-components'

import type { AiFilledKey } from '../lib/ai-filled'

const NONE: ReadonlySet<AiFilledKey> = new Set()
export const AiFilledContext = createContext<ReadonlySet<AiFilledKey>>(NONE)

export function AiFilledMark({ field }: { field: AiFilledKey }) {
  const marked = useContext(AiFilledContext).has(field)
  if (!marked) return null
  return (
    <Mark data-ai-mark={field} title="AI가 채운 칸입니다. 고치면 표시가 사라집니다" aria-hidden>
      <LuSparkles size={11} />
    </Mark>
  )
}

const Mark = styled.span`
  display: inline-flex;
  margin-left: 5px;
  vertical-align: -1px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#7c3aed')};
  scroll-margin: 120px;
`
