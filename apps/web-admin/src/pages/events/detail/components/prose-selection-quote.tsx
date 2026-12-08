import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { FiCheck, FiCpu } from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

import { RADIUS, ledgerAccent, ledgerHairlineStrong } from '@/entities/event/ui/ledger-tokens'
import { formatDateRange } from '@/pages/events/utils/events.utils'

import { type EventDetail } from '../use-event-detail'

const MIN_QUOTE_LENGTH = 8
const MAX_QUOTE_LENGTH = 420
const CHARS_PER_MINUTE = 550
const MIN_CHARS_FOR_BADGE = 180

function stripHtmlTags(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 사건 개요 서사(요약 + 배경 + 전개 + 여파)의 전체 글자 수와 예상 읽기 시간(분)을 계산한다.
 * 짧은 메모 수준(< 180자)이면 null을 반환해 불필요한 배지를 숨긴다.
 */
export function estimateReadingMinutes(
  event: Pick<EventDetail, 'description' | 'background' | 'aftermath' | 'eventSections'>,
): { totalChars: number; minutes: number } | null {
  const parts: string[] = [
    stripHtmlTags(event.description),
    stripHtmlTags(event.background),
    stripHtmlTags(event.aftermath),
    ...(event.eventSections ?? []).flatMap((section) => [
      stripHtmlTags(section.title),
      stripHtmlTags(section.content),
    ]),
  ]
  const totalChars = parts.reduce((sum, text) => sum + text.length, 0)
  if (totalChars < MIN_CHARS_FOR_BADGE) return null
  return {
    totalChars,
    minutes: Math.max(1, Math.round(totalChars / CHARS_PER_MINUTE)),
  }
}

type ProseSectionKind = 'background' | 'narrative' | 'aftermath'

/** 단락 행 id('narrative-2')와 그 안쪽 id('narrative-2-body', 'narrative-2-h1') — 앞의 번호가 단락 순번이다 */
const ROW_ID_PATTERN = /^(?:background|narrative|aftermath)-(\d+)(?:-|$)/

/**
 * 선택이 시작된 요소가 어느 서사 섹션의 몇 번째 단락인지 읽는다(단락 밖 요약 줄이면 sectionIndex null).
 * 가장 가까운 '섹션-' id만 보면 단락 본문 래퍼('narrative-2-body')나 소제목('narrative-2-h1')에 먼저 걸려
 * 번호를 못 읽고 null이 되어, '이 구절 물어보기'가 열 AI 패널을 찾지 못했다 — 조상을 거슬러 올라가며 읽는다.
 */
export function locateSelectionSection(element: Element | null | undefined): {
  sectionKind: ProseSectionKind
  sectionIndex: number | null
} {
  const sectionRoot = element?.closest('#background, #narrative, #aftermath')
  const sectionKind: ProseSectionKind =
    sectionRoot?.id === 'narrative'
      ? 'narrative'
      : sectionRoot?.id === 'aftermath'
        ? 'aftermath'
        : 'background'
  let cursor: Element | null = element ?? null
  while (cursor && cursor !== sectionRoot) {
    const match = ROW_ID_PATTERN.exec(cursor.id)
    if (match) {
      const ordinal = Number.parseInt(match[1], 10)
      if (Number.isFinite(ordinal) && ordinal >= 1) return { sectionKind, sectionIndex: ordinal - 1 }
    }
    cursor = cursor.parentElement
  }
  return { sectionKind, sectionIndex: null }
}

interface ProseSelectionQuoteProps {
  containerRef: RefObject<HTMLElement | null>
  event: Pick<
    EventDetail,
    'title' | 'startDate' | 'endDate' | 'startDatePrecision' | 'endDatePrecision'
  >
  onAskSelection?: (payload: {
    text: string
    sectionKind: 'background' | 'narrative' | 'aftermath'
    sectionIndex: number | null
  }) => void
}

interface QuoteSelectionState {
  text: string
  left: number
  top: number
  above: boolean
  sectionKind: 'background' | 'narrative' | 'aftermath'
  sectionIndex: number | null
}

/**
 * 서사 본문에서 문장을 드래그해 선택하면 선택 영역 바로 위에 떠오르는 '구절 인용 복사 · AI 질문' 미니 툴바.
 * 평소에는 화면에 전혀 나타나지 않으며, 인라인 편집기 내부 선택은 방해하지 않는다.
 */
export function ProseSelectionQuote({
  containerRef,
  event,
  onAskSelection,
}: ProseSelectionQuoteProps) {
  const [quoteState, setQuoteState] = useState<QuoteSelectionState | null>(null)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | null>(null)
  const pillRef = useRef<HTMLDivElement | null>(null)

  const clearSelectionToolbar = useCallback(() => {
    setQuoteState(null)
    setCopied(false)
  }, [])

  const evaluateSelection = useCallback(() => {
    const host = containerRef.current
    if (!host || typeof window === 'undefined') return
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      clearSelectionToolbar()
      return
    }

    const anchorNode = selection.anchorNode
    const focusNode = selection.focusNode
    if (!anchorNode || !focusNode || !host.contains(anchorNode) || !host.contains(focusNode)) {
      clearSelectionToolbar()
      return
    }

    /* 인라인 편집 중(textarea · input · contenteditable)에는 네이티브 편집을 방해하지 않는다 */
    const anchorElement =
      anchorNode.nodeType === Node.ELEMENT_NODE
        ? (anchorNode as HTMLElement)
        : anchorNode.parentElement
    if (
      anchorElement?.closest(
        'input, textarea, [contenteditable="true"], [data-inline-editing], #comments',
      )
    ) {
      clearSelectionToolbar()
      return
    }

    const normalized = selection.toString().replace(/\s+/g, ' ').trim()
    if (normalized.length < MIN_QUOTE_LENGTH || normalized.length > MAX_QUOTE_LENGTH) {
      clearSelectionToolbar()
      return
    }

    const range = selection.getRangeAt(0)
    const rect = range.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      clearSelectionToolbar()
      return
    }

    const pillHalfWidth = onAskSelection ? 140 : 76
    const viewportWidth = window.innerWidth
    const clampedLeft = Math.max(
      pillHalfWidth + 12,
      Math.min(rect.left + rect.width / 2, viewportWidth - pillHalfWidth - 12),
    )
    const placeAbove = rect.top > 56
    const topPosition = placeAbove ? rect.top - 10 : rect.bottom + 10

    const { sectionKind, sectionIndex } = locateSelectionSection(anchorElement)

    setCopied(false)
    setQuoteState({
      text: normalized,
      left: clampedLeft,
      top: topPosition,
      above: placeAbove,
      sectionKind,
      sectionIndex,
    })
  }, [containerRef, clearSelectionToolbar, onAskSelection])

  useEffect(() => {
    const onPointerUp = () => {
      window.requestAnimationFrame(evaluateSelection)
    }
    const onKeyUp = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        clearSelectionToolbar()
        return
      }
      if (keyEvent.shiftKey) {
        window.requestAnimationFrame(evaluateSelection)
      }
    }
    const onSelectionChange = () => {
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed) {
        if (!copied) setQuoteState(null)
      }
    }
    const onScrollOrResize = () => {
      clearSelectionToolbar()
    }

    document.addEventListener('mouseup', onPointerUp)
    document.addEventListener('keyup', onKeyUp)
    document.addEventListener('selectionchange', onSelectionChange)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    return () => {
      document.removeEventListener('mouseup', onPointerUp)
      document.removeEventListener('keyup', onKeyUp)
      document.removeEventListener('selectionchange', onSelectionChange)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [evaluateSelection, clearSelectionToolbar, copied])

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    },
    [],
  )

  if (!quoteState || typeof document === 'undefined') return null

  const handleCopyQuote = async () => {
    const datePart = event.startDate
      ? formatDateRange(
          event.startDate,
          event.endDate ?? undefined,
          event.startDatePrecision ?? undefined,
          event.endDatePrecision ?? undefined,
        )
      : ''
    const urlPart = typeof window !== 'undefined' ? window.location.href : ''
    const formatted = `“${quoteState.text}” — ${event.title}${datePart ? ` (${datePart})` : ''}${urlPart ? ` ${urlPart}` : ''}`
    try {
      await navigator.clipboard?.writeText(formatted)
      setCopied(true)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null
        setCopied(false)
        setQuoteState(null)
      }, 1200)
    } catch {
      /* 클립보드가 제한된 환경에서는 조용히 무시 */
    }
  }

  return createPortal(
    <QuotePillGroup
      ref={pillRef}
      role="toolbar"
      aria-label="선택한 구절 도구"
      $above={quoteState.above}
      style={{ left: `${quoteState.left}px`, top: `${quoteState.top}px` }}
      onMouseDown={(mouseEvent) => {
        /* 클릭 순간 드래그 선택 영역이 풀리지 않도록 기본 포커스 이동 방지 */
        mouseEvent.preventDefault()
        mouseEvent.stopPropagation()
      }}
    >
      <QuoteActionBtn
        type="button"
        $copied={copied}
        onClick={(clickEvent) => {
          clickEvent.stopPropagation()
          void handleCopyQuote()
        }}
        aria-label={copied ? '선택한 구절 인용 복사됨' : '선택한 구절을 출처와 함께 인용 복사'}
      >
        {copied ? (
          <>
            <FiCheck size={13} aria-hidden />
            <span>인용 복사됨</span>
          </>
        ) : (
          <>
            <QuoteMark aria-hidden>“”</QuoteMark>
            <span>구절 인용 복사</span>
          </>
        )}
      </QuoteActionBtn>
      {onAskSelection && (
        <>
          <PillDivider aria-hidden />
          <QuoteActionBtn
            type="button"
            $ai
            onClick={(clickEvent) => {
              clickEvent.stopPropagation()
              const captured = quoteState
              clearSelectionToolbar()
              window.getSelection()?.removeAllRanges()
              onAskSelection({
                text: captured.text,
                sectionKind: captured.sectionKind,
                sectionIndex: captured.sectionIndex,
              })
            }}
            aria-label="선택한 구절에 대해 AI에게 질문하고 배경에 보충 달기"
          >
            <FiCpu size={12.5} aria-hidden />
            <span>이 구절 물어보기</span>
          </QuoteActionBtn>
        </>
      )}
    </QuotePillGroup>,
    document.body,
  )
}

const popAbove = keyframes`
  from {
    opacity: 0;
    transform: translate(-50%, calc(-100% + 5px)) scale(0.94);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -100%) scale(1);
  }
`

const popBelow = keyframes`
  from {
    opacity: 0;
    transform: translate(-50%, -5px) scale(0.94);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
`

const QuotePillGroup = styled.div<{ $above: boolean }>`
  position: fixed;
  z-index: 990;
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 4px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(20, 23, 31, 0.96)' : 'rgba(17, 24, 39, 0.94)'};
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.26);
  backdrop-filter: blur(8px);
  transform: ${({ $above }) =>
    $above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)'};

  @media (prefers-reduced-motion: no-preference) {
    animation: ${({ $above }) => ($above ? popAbove : popBelow)} 0.18s
      cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const PillDivider = styled.span`
  width: 1px;
  height: 15px;
  background: rgba(255, 255, 255, 0.2);
`

const QuoteActionBtn = styled.button<{ $copied?: boolean; $ai?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border: none;
  border-radius: ${RADIUS.PILL};
  background: transparent;
  color: ${({ $copied, $ai }) =>
    $copied ? '#a5f3fc' : $ai ? '#c2e7ff' : '#ffffff'};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.12);
    color: ${({ $ai }) => ($ai ? '#e6e6e6' : '#ffffff')};
  }
`

const QuoteMark = styled.span`
  font-family: Georgia, serif;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  opacity: 0.85;
`
