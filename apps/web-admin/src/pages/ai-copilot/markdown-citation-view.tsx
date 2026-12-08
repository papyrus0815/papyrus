import React from 'react'
import styled from 'styled-components'

import {
  BODY_TEXT,
  DIGIT_DISPLAY,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerInkLine,
} from '@/entities/event/ui/ledger-tokens'

interface MarkdownCitationViewProps {
  content: string
  activeRefKey?: string | null
  onHoverCitation?: (refKey: string | null) => void
  onClickCitation?: (refKey: string) => void
}

/**
 * AI 응답 마크다운(제목, 불릿, 굵은 글씨, 인라인 코드)과
 * 인라인 각주 토큰([C1], [C2]...)을 파싱하여 클릭·하이라이트 가능한
 * 리걸테크·사료 브리핑 지면 스타일로 렌더링한다.
 */
export function MarkdownCitationView({
  content,
  activeRefKey,
  onHoverCitation,
  onClickCitation,
}: MarkdownCitationViewProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: React.ReactNode[] = []
  let bulletBuffer: string[] = []
  let keyCounter = 0

  const nextKey = (prefix: string): string => {
    keyCounter += 1
    return `${prefix}-${keyCounter}`
  }

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return
    const items = [...bulletBuffer]
    bulletBuffer = []
    blocks.push(
      <BulletList key={nextKey('ul')}>
        {items.map((itemText, idx) => (
          <li key={`li-${idx}`}>
            {renderInlineSegments(
              itemText,
              activeRefKey,
              onHoverCitation,
              onClickCitation,
            )}
          </li>
        ))}
      </BulletList>,
    )
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      flushBullets()
      continue
    }

    const h3Match = /^#{1,4}\s+(.+)$/.exec(trimmed)
    if (h3Match) {
      flushBullets()
      blocks.push(
        <SectionHeading key={nextKey('h')}>
          {renderInlineSegments(
            h3Match[1],
            activeRefKey,
            onHoverCitation,
            onClickCitation,
          )}
        </SectionHeading>,
      )
      continue
    }

    const bulletMatch = /^(?:[-*•]|\d+\.)\s+(.+)$/.exec(trimmed)
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1])
      continue
    }

    flushBullets()
    blocks.push(
      <Paragraph key={nextKey('p')}>
        {renderInlineSegments(
          trimmed,
          activeRefKey,
          onHoverCitation,
          onClickCitation,
        )}
      </Paragraph>,
    )
  }

  flushBullets()

  return <ProseContainer>{blocks}</ProseContainer>
}

function renderInlineSegments(
  text: string,
  activeRefKey?: string | null,
  onHoverCitation?: (refKey: string | null) => void,
  onClickCitation?: (refKey: string) => void,
): React.ReactNode[] {
  const tokenRegex = /(\[C\d+\]|\*\*[^*]+\*\*|`[^`]+`)/g
  const parts = text.split(tokenRegex)

  return parts.map((part, idx) => {
    if (!part) return null

    const citMatch = /^\[(C\d+)\]$/.exec(part)
    if (citMatch) {
      const refKey = citMatch[1]
      const isHighlighted = activeRefKey === refKey
      return (
        <CitationChip
          key={`cit-${idx}-${refKey}`}
          type="button"
          $active={isHighlighted}
          onMouseEnter={() => onHoverCitation?.(refKey)}
          onMouseLeave={() => onHoverCitation?.(null)}
          onClick={() => onClickCitation?.(refKey)}
          title={`근거 각주 ${refKey} 보기`}
        >
          {refKey}
        </CitationChip>
      )
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <StrongSpan key={`b-${idx}`}>{part.slice(2, -2)}</StrongSpan>
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <InlineCode key={`code-${idx}`}>{part.slice(1, -1)}</InlineCode>
    }

    return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>
  })
}

const ProseContainer = styled.div`
  ${BODY_TEXT}
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13.5px;
  line-height: 1.72;
`

const SectionHeading = styled.h3`
  margin: 8px 0 2px;
  padding-left: 10px;
  border-left: 2.5px solid ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};

  &:first-child {
    margin-top: 0;
  }
`

const Paragraph = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.primary};
`

const BulletList = styled.ul`
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;

  li {
    color: ${({ theme }) => theme.colors.text.primary};
    padding-left: 2px;
  }

  li::marker {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const StrongSpan = styled.strong`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const InlineCode = styled.code`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  padding: 1px 6px;
  border-radius: ${RADIUS.XS};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242424' : '#f4f4f4'};
  border: 1px solid ${({ theme }) => ledgerInkLine(theme.mode)};
`

const CitationChip = styled.button<{ $active: boolean }>`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin: 0 2px;
  padding: 0 6px;
  height: 19px;
  font-size: 10.5px;
  font-weight: 700;
  border-radius: 4px;
  cursor: pointer;
  vertical-align: baseline;
  transform: translateY(-1px);
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#141414'
        : '#ffffff'
      : ledgerAccent(theme.mode)};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'
      : ledgerAccentSubtle(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  transition: all 0.14s ease;

  &:hover {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
  }
`
