/**
 * 'AI가 찾은 …' 블록 — 참여 국가·참여 인물 칸 바로 아래에 AI 초안이 남긴 할 일(미등록 후보·근거)을 모은다.
 * 예전엔 이것들이 모달 맨 위 띠로 쌓여, 4단계에서 인물을 고르면서도 맨 위까지 올라가야 했다.
 * 카드 없이 왼쪽 선 하나(카드 안 카드 금지).
 */
import type { ReactNode } from 'react'

import { FiX, FiZap } from 'react-icons/fi'
import styled from 'styled-components'

export interface AiFoundBlockProps {
  /** 맨 위 요약 줄의 '미등록 인물 3' 같은 버튼이 데려오는 자리 */
  id: string
  title: string
  hint?: string
  onDismiss?: () => void
  children: ReactNode
}

export function AiFoundBlock({ id, title, hint, onDismiss, children }: AiFoundBlockProps) {
  return (
    <Block id={id} role="region" aria-label={title} tabIndex={-1}>
      <Head>
        <LeadBadge aria-hidden="true">
          <FiZap size={11.5} />
        </LeadBadge>
        <Title>{title}</Title>
        {hint && <Hint>{hint}</Hint>}
        {onDismiss && (
          <DismissBtn type="button" onClick={onDismiss} aria-label={`${title} 닫기`} title="닫기">
            <FiX size={13} aria-hidden />
          </DismissBtn>
        )}
      </Head>
      {children}
    </Block>
  )
}

const Block = styled.div`
  margin: 12px 0 4px;
  padding: 10px 12px 11px 13px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.156)'
        : 'rgba(128, 128, 128, 0.2)'};
  border-left: 3px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.055)'
      : 'rgba(128, 128, 128, 0.025)'};
  display: flex;
  flex-direction: column;
  gap: 9px;
  font-size: 12px;
  scroll-margin-top: 96px;

  &:focus {
    outline: none;
  }
`

const Head = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  min-height: 24px;
`

const LeadBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  flex-shrink: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.22)'
      : 'rgba(128, 128, 128, 0.1)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const Title = styled.strong`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const Hint = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DismissBtn = styled.button`
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
