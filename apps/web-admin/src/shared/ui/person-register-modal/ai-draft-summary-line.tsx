/**
 * 인물 등록 — AI 초안을 채운 뒤 맨 위에 남는 한 줄.
 *
 * 채우고 나면 AI 패널(입력칸·예시·실행 줄, 약 225px)은 접고 이 줄만 남긴다 — 사건 등록 모달의
 * 'AI 초안 반영됨' 줄과 같은 구성: 반영 요약 · 남은 일(누르면 그 칸으로) · 저장 뒤 확인할 후보 · 되돌리기 · 다시 쓰기.
 */
import { FiCheck, FiChevronRight, FiEdit3, FiRotateCcw, FiX } from 'react-icons/fi'
import styled from 'styled-components'

export interface AiDraftSummaryItem {
  key: string
  label: string
  count: number
  onJump: () => void
}

interface AiDraftSummaryLineProps {
  summaryNote: string
  /** 남은 일 — 0건은 그리지 않는다 */
  items: AiDraftSummaryItem[]
  /** 저장한 뒤 3·4단계에서 확인할 후보(재위·인간관계) */
  laterNote?: string | null
  onUndo?: () => void
  onReopen: () => void
  onDismiss: () => void
}

export function AiDraftSummaryLine({
  summaryNote,
  items,
  laterNote,
  onUndo,
  onReopen,
  onDismiss,
}: AiDraftSummaryLineProps) {
  const pending = items.filter((item) => item.count > 0)
  return (
    <Line role="status" aria-label="AI 초안 확인">
      <Lead>
        <FiCheck size={13} aria-hidden />
        AI 초안 반영됨
      </Lead>
      <Note>{summaryNote}</Note>
      {pending.map((item) => (
        <JumpBtn key={item.key} type="button" onClick={item.onJump}>
          {item.label} <strong>{item.count}</strong>
          <FiChevronRight size={12} aria-hidden />
        </JumpBtn>
      ))}
      {laterNote && <Later>{laterNote}</Later>}
      <Actions>
        {onUndo && (
          <TextBtn type="button" onClick={onUndo}>
            <FiRotateCcw size={11.5} aria-hidden />
            이전 값으로 되돌리기
          </TextBtn>
        )}
        <TextBtn type="button" onClick={onReopen}>
          <FiEdit3 size={11.5} aria-hidden />
          다시 쓰기
        </TextBtn>
        <IconBtn type="button" aria-label="AI 초안 안내 닫기" title="안내 닫기" onClick={onDismiss}>
          <FiX size={13.5} aria-hidden />
        </IconBtn>
      </Actions>
    </Line>
  )
}

const Line = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin: 0 0 14px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(74, 222, 128, 0.28)'
        : 'rgba(22, 163, 74, 0.24)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.06)'
      : 'rgba(236, 253, 245, 0.7)'};
  font-size: 12.5px;
`

const Lead = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#86efac' : '#15803d')};
`

const Note = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
`

const JumpBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  cursor: pointer;

  strong {
    font-weight: 700;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const Later = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Actions = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
`

const TextBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const IconBtn = styled(TextBtn)`
  color: ${({ theme }) => theme.colors.text.tertiary};
`
