/**
 * 단락 양식 바꾸기 — 이미 쓴 단락을 '요약 문단 + 굵은 항목 목록'으로 바꾼다.
 * AI는 사실을 더하거나 빼지 않고 양식만 바꾸고, 바꾸기 전·후를 나란히 본 뒤 반영한다.
 * 반영은 단락 수정과 같은 저장 경로라 5초 '되돌리기'가 그대로 붙는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { FiList, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { ledgerHairline } from '@/entities/event/ui/ledger-tokens'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import * as S from './ai-panel.styles'
import { htmlToNarrativeText } from './narrative-text-html'

/** 링크·사진·용어 연결이 든 단락 — 평문으로 다시 쓰면 사라져 바꾸지 않는다(서버와 같은 규칙) */
export function reformatBlockReason(contentHtml: string | null | undefined): string | null {
  if (contentHtml && /<img\b|<a\b|data-entity-|data-term-|data-mention|<table\b|<iframe\b/i.test(contentHtml)) {
    return '링크·사진·용어 연결이 있어 바꾸면 사라져요'
  }
  if (!contentHtml || !htmlToNarrativeText(contentHtml)) return '본문이 비어 있어요'
  return null
}

/** 본문의 강조 표기(*강조*)는 비교 칸에서 기호 없이 보인다 — 본문 화면에선 강조로 그려지는 표기 */
const dropEmphasisMarks = (text: string) => text.replace(/\*([^*\n]+?)\*/g, '$1')

/** 단락 본문을 그대로 그린다 — 문단은 문단, '항목: 내용' 목록은 굵은 항목으로 */
export function NarrativeHtmlPreview({ contentHtml }: { contentHtml: string }) {
  const blocks = htmlToNarrativeText(contentHtml).split(/\n{2,}/)
  return (
    <PreviewBody>
      {blocks.map((block, blockIndex) => {
        const lines = block.split('\n').filter((line) => line.trim())
        if (lines.length > 0 && lines.every((line) => line.startsWith('* '))) {
          return (
            <ul key={blockIndex}>
              {lines.map((line, lineIndex) => {
                const text = dropEmphasisMarks(line.slice(2))
                const labeled = /^([^:：]{1,40}?)\s*[:：]\s+(.+)$/.exec(text)
                return (
                  <li key={lineIndex}>
                    {labeled ? (
                      <>
                        <strong>{labeled[1]}</strong>: {labeled[2]}
                      </>
                    ) : (
                      text
                    )}
                  </li>
                )
              })}
            </ul>
          )
        }
        return <p key={blockIndex}>{dropEmphasisMarks(lines.join(' '))}</p>
      })}
    </PreviewBody>
  )
}

interface ParagraphReformatPanelProps {
  eventId: string
  paragraphLabel: string
  paragraphTitle: string
  paragraphContentHtml: string
  onApply: (contentHtml: string) => void
  onClose: () => void
}

type ReformatState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; contentHtml: string; missingNumbers: string[]; meta: string }

export function ParagraphReformatPanel({
  eventId,
  paragraphLabel,
  paragraphTitle,
  paragraphContentHtml,
  onApply,
  onClose,
}: ParagraphReformatPanelProps) {
  const [state, setState] = useState<ReformatState>({ status: 'loading' })
  const runSeqRef = useRef(0)

  const run = useCallback(async () => {
    const seq = ++runSeqRef.current
    setState({ status: 'loading' })
    try {
      const { reformatEventParagraph } = await import('@/shared/api/event-paragraph-reformat')
      const res = await reformatEventParagraph({
        eventId,
        title: paragraphTitle,
        contentHtml: paragraphContentHtml,
        preferredModel: getSavedPreferredAiModel() || undefined,
      })
      if (seq !== runSeqRef.current) return
      if (!res.contentHtml) {
        setState({ status: 'error', message: res.errorDetail ?? 'AI가 결과를 주지 않았어요.' })
        return
      }
      setState({
        status: 'done',
        contentHtml: res.contentHtml,
        missingNumbers: res.missingNumbers,
        meta: `${res.modelName} · ${(res.latencyMs / 1000).toFixed(1)}초`,
      })
    } catch (error) {
      if (seq !== runSeqRef.current) return
      setState({
        status: 'error',
        message: error instanceof Error ? error.message : '양식을 바꾸지 못했어요.',
      })
    }
  }, [eventId, paragraphTitle, paragraphContentHtml])

  // 열리면 바로 한 번 만든다 — 원문이 바뀌면(다른 단락) 다시
  useEffect(() => {
    void run()
    return () => {
      runSeqRef.current += 1
    }
  }, [run])

  const loading = state.status === 'loading'

  return (
    <S.Panel aria-label={`${paragraphLabel} 요약+항목으로 바꾸기`} aria-busy={loading}>
      <S.ProgressLine $loading={loading} />
      <S.HeaderRow>
        <S.TitleLine>
          <S.AccentIcon>
            <FiList aria-hidden />
          </S.AccentIcon>
          <S.TitleText>{paragraphLabel} 요약+항목으로 바꾸기</S.TitleText>
          {state.status === 'done' && <S.Meta>{state.meta}</S.Meta>}
        </S.TitleLine>
        <S.Controls>
          <S.CloseIconBtn type="button" aria-label="양식 바꾸기 닫기" onClick={onClose}>
            <FiX />
          </S.CloseIconBtn>
        </S.Controls>
      </S.HeaderRow>
      <S.Hint>사실은 그대로 두고 양식만 바꿉니다. 바꾸기 전과 후를 비교한 뒤 반영하세요.</S.Hint>

      {loading && (
        <S.SkeletonBlock aria-live="polite">
          <S.SkeletonCaption>단락을 요약과 항목으로 정리하는 중…</S.SkeletonCaption>
          <S.SkeletonLine $width="92%" />
          <S.SkeletonLine $width="78%" />
          <S.SkeletonLine $width="64%" />
        </S.SkeletonBlock>
      )}

      {state.status === 'error' && <S.Notice $tone="error">{state.message}</S.Notice>}

      {state.status === 'done' && (
        <>
          <Compare>
            <CompareColumn>
              <ColumnLabel>지금</ColumnLabel>
              <NarrativeHtmlPreview contentHtml={paragraphContentHtml} />
            </CompareColumn>
            <CompareColumn>
              <ColumnLabel>바꾼 뒤</ColumnLabel>
              <NarrativeHtmlPreview contentHtml={state.contentHtml} />
            </CompareColumn>
          </Compare>
          {state.missingNumbers.length > 0 && (
            <S.Notice $tone="error">
              원문의 숫자 {state.missingNumbers.join(', ')}이(가) 바꾼 글에 없어요. 빠진 사실이 없는지
              확인하고 반영하세요.
            </S.Notice>
          )}
        </>
      )}

      <S.Footer>
        <S.FooterActions>
          <S.GhostBtn type="button" disabled={loading} onClick={() => void run()}>
            다시 만들기
          </S.GhostBtn>
          <S.PrimaryBtn
            type="button"
            disabled={state.status !== 'done'}
            onClick={() => {
              if (state.status !== 'done') return
              onApply(state.contentHtml)
              onClose()
            }}
          >
            이 양식으로 바꾸기
          </S.PrimaryBtn>
        </S.FooterActions>
      </S.Footer>
    </S.Panel>
  )
}

/* 전·후 비교 — 카드 없이 두 칸을 세로 hairline으로만 나눈다 */
const Compare = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0;

  @media (max-width: 860px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const CompareColumn = styled.div`
  min-width: 0;
  padding: 0 16px;

  &:first-child {
    padding-left: 0;
    border-right: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }

  &:last-child {
    padding-right: 0;
  }

  @media (max-width: 860px) {
    padding: 0;

    &:first-child {
      border-right: none;
      padding-bottom: 12px;
    }
  }
`

const ColumnLabel = styled.span`
  display: block;
  margin-bottom: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const PreviewBody = styled.div`
  font-size: 13px;
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.text.secondary};

  p {
    margin: 0 0 8px;
  }

  ul {
    margin: 0 0 8px;
    padding-left: 18px;
    list-style: disc;
  }

  li + li {
    margin-top: 2px;
  }

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
