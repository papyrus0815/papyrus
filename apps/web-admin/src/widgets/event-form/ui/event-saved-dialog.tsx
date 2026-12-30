/**
 * 사건 저장 완료 창 — 무엇이 저장됐는지 보여 주고, 다음 할 일을 고르게 한다.
 *
 * 공용 ConfirmDialog는 문장 한 줄과 버튼만 그려 '어떤 사건이 저장됐나'를 알 수 없었고,
 * AI 바로가기가 본문 속 링크 글자로 섞여 버튼 다섯 개의 위계가 흐렸다. 여기서는
 * - 저장된 사건 요약(분야·제목·기간·장소)과 서술(배경·전개·여파)·참여 현황을 보여 주고
 * - '이어서 하기'(AI 서술·빈 칸 채우기)를 설명이 붙은 행으로, 푸터는 닫기·계속 등록·상세 보기로 나눈다.
 *
 * 데이터: 폼 본체가 저장 직후 상세 캐시를 시딩·ensure하므로 캐시에서 읽기만 한다(추가 요청 없음).
 * 캐시가 비어 있어도(테스트·예외) 요약만 빠지고 창은 그대로 동작한다.
 *
 * 접근성·포커스는 ConfirmDialog 규약 그대로: 초기 포커스 '닫기' — 주 액션 '상세 보기'는
 * 화면 이탈이라 반사적 Enter로 연속 등록 흐름이 끊기지 않게 한다. Esc·바깥 클릭 = 닫기.
 */
import React, { useRef } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import {
  FiCheck,
  FiChevronRight,
  FiCornerUpLeft,
  FiEdit3,
  FiZap,
} from 'react-icons/fi'
import styled from 'styled-components'

import { domainLabel, isEventDomainKey } from '@/entities/event/model/event-domain'
import { sectionKindOf, type SectionKind } from '@/pages/events/detail/components/narrative-sections.lib'
import type { EventDetail } from '@/pages/events/detail/use-event-detail'
import { eventKeys } from '@/shared/api/event-query-keys'
import { formatDateRange } from '@/shared/lib/iso-date'
import { Z_INDEX } from '@/shared/styles/z-index'
import { useModalBehavior } from '@/shared/ui/modal'
import { ModalBox, ModalOverlay } from '@/shared/ui/modal/modal.styles'
import { activeInk } from '@/pages/events/create/event-create.styles'

export type SavedAiMode = 'narrative' | 'gap-fill'

interface EventSavedDialogProps {
  /** 저장된 사건 id — null이면 닫힘 */
  eventId: string | null
  isEditMode: boolean
  /** '저장 후 이어서 등록'으로 예약한 연관 사건 제목 */
  queuedNextTitle: string | null
  onViewDetail: () => void
  onViewDetailWithAi: (mode: SavedAiMode) => void
  /** 계속 등록 — 수정 모드에선 없다 */
  onRegisterAnother?: () => void
  /** 상위 사건 맥락(하위 사건 등록 시) — 상위 사건 전개 연표로 바로 복귀 지원 */
  parentContext?: { id: string; title: string } | null
  onReturnToParent?: () => void
  onClose: () => void
}

const NARRATIVE_LABELS: Record<SectionKind, string> = {
  background: '배경',
  narrative: '전개',
  aftermath: '여파',
}
const NARRATIVE_ORDER: SectionKind[] = ['background', 'narrative', 'aftermath']

function hasText(html?: string | null): boolean {
  return Boolean(html && html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim())
}

/** 배경·전개·여파가 채워졌나 — 요약 칸(background·aftermath) 또는 해당 단락이 있으면 채운 것 */
function narrativeFilled(event: EventDetail): Record<SectionKind, boolean> {
  const kinds = new Set(
    (event.eventSections ?? [])
      .filter((section) => hasText(section.content))
      .map((section) => sectionKindOf(section.sectionType)),
  )
  return {
    background: kinds.has('background') || hasText(event.background),
    narrative: kinds.has('narrative'),
    aftermath: kinds.has('aftermath') || hasText(event.aftermath),
  }
}

/** 버튼에 넣을 제목 — 길면 줄인다 */
function shortTitle(title: string): string {
  return title.length > 14 ? `${title.slice(0, 13)}…` : title
}

export function EventSavedDialog({
  eventId,
  isEditMode,
  queuedNextTitle,
  onViewDetail,
  onViewDetailWithAi,
  onRegisterAnother,
  parentContext = null,
  onReturnToParent,
  onClose,
}: EventSavedDialogProps) {
  const isOpen = eventId !== null
  const queryClient = useQueryClient()
  const dialogBoxRef = useRef<HTMLDivElement | null>(null)
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  useModalBehavior({
    isOpen,
    onClose,
    containerRef: dialogBoxRef,
    initialFocusRef: closeBtnRef,
  })

  if (typeof document === 'undefined' || !isOpen || !eventId) return null

  // 셸 테스트처럼 일부 메서드만 있는 클라이언트도 있다(셸의 invalidateQueries?.()와 같은 이유) — 없으면 요약만 뺀다
  const event = queryClient.getQueryData?.<EventDetail>(eventKeys.detail(eventId)) ?? null
  const title = isEditMode ? '사건 수정 완료' : '사건 등록 완료'

  const period = event?.startDate
    ? formatDateRange(
        event.startDate,
        event.endDate ?? undefined,
        event.startDatePrecision,
        event.endDatePrecision,
      )
    : event?.startDateOriginal ?? null
  const domainText = event?.domain && isEventDomainKey(event.domain) ? domainLabel(event.domain) : null
  const filled = event ? narrativeFilled(event) : null
  const emptyNarratives = filled ? NARRATIVE_ORDER.filter((kind) => !filled[kind]) : []
  const countryCount =
    (event?.relatedCountries?.length ?? 0) + (event?.relatedHistoricalCountries?.length ?? 0)
  const personCount = event?.relatedPersons?.length ?? 0

  const narrativeHint = !filled
    ? '상세로 이동해 서술 일괄 작성을 엽니다'
    : emptyNarratives.length === 0
      ? '세 칸 모두 채워져 있어요 — 다시 다듬을 수 있습니다'
      : `비어 있는 칸(${emptyNarratives.map((kind) => NARRATIVE_LABELS[kind]).join('·')})을 한 번에 씁니다`

  const altLabel = queuedNextTitle
    ? `‘${shortTitle(queuedNextTitle)}’ 이어서 등록`
    : parentContext
      ? '다음 하위 사건 추가'
      : '사건 계속 등록'

  return createPortal(
    <ModalOverlay role="presentation" onClick={onClose} style={{ zIndex: Z_INDEX.MODAL_OVERLAY + 2 }}>
      <DialogBox
        ref={dialogBoxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-saved-dialog-title"
        aria-describedby="event-saved-dialog-desc"
        onClick={(clickEvent) => clickEvent.stopPropagation()}
        $maxWidth="460px"
      >
        <Header>
          <SuccessMark aria-hidden="true">
            <FiCheck size={16} strokeWidth={3} />
          </SuccessMark>
          <div>
            <Title id="event-saved-dialog-title">{title}</Title>
            <Lead id="event-saved-dialog-desc">
              {isEditMode
                ? '상세로 이동해 나머지 기록을 이어서 편집할 수 있습니다.'
                : '상세에서 본문·인물·군사 기록을 이어서 채우거나, 다음 사건을 등록하세요.'}
            </Lead>
          </div>
        </Header>

        {event && (
          <Summary aria-label="저장된 사건">
            {domainText && <DomainTag>{domainText}</DomainTag>}
            <EventTitle>{event.title}</EventTitle>
            {(period || event.location) && (
              <EventMeta>
                {[period, event.location].filter(Boolean).join(' · ')}
              </EventMeta>
            )}
            <StatusRow>
              {filled &&
                NARRATIVE_ORDER.map((kind) => (
                  <StatusChip key={kind} $on={filled[kind]}>
                    {filled[kind] && <FiCheck size={11} strokeWidth={3} aria-hidden="true" />}
                    {NARRATIVE_LABELS[kind]}
                    <VisuallyHiddenText>{filled[kind] ? ' 채움' : ' 비어 있음'}</VisuallyHiddenText>
                  </StatusChip>
                ))}
              <StatusDivider aria-hidden="true" />
              <StatusCount>참여 국가 {countryCount}</StatusCount>
              <StatusCount>인물 {personCount}</StatusCount>
            </StatusRow>
          </Summary>
        )}

        {!isEditMode && (
          <>
            {queuedNextTitle && (
              <QueuedNote role="note">
                예약한 <strong>‘{queuedNextTitle}’</strong> — &lsquo;이어서 등록&rsquo;을 누르면 제목과 연관
                사건(방금 등록한 사건)이 채워진 새 폼이 열립니다. 상세 보기·닫기를 고르면 예약은 사라집니다.
              </QueuedNote>
            )}
            <SectionLabel>이어서 하기</SectionLabel>
            <NextList>
              {parentContext && onReturnToParent && (
                <NextRow type="button" onClick={onReturnToParent}>
                  <NextIcon aria-hidden="true">
                    <FiCornerUpLeft size={15} />
                  </NextIcon>
                  <NextText>
                    <NextTitle>
                      ‘{shortTitle(parentContext.title)}’ 전개로 돌아가기
                    </NextTitle>
                    <NextHint>
                      방금 추가한 하위 사건이 연표에 반영된 상위 사건 화면으로 이동합니다
                    </NextHint>
                  </NextText>
                  <FiChevronRight size={16} aria-hidden="true" />
                </NextRow>
              )}
              <NextRow type="button" onClick={() => onViewDetailWithAi('narrative')}>
                <NextIcon aria-hidden="true">
                  <FiEdit3 size={15} />
                </NextIcon>
                <NextText>
                  <NextTitle>배경·전개·여파 AI로 쓰기</NextTitle>
                  <NextHint>{narrativeHint}</NextHint>
                </NextText>
                <FiChevronRight size={16} aria-hidden="true" />
              </NextRow>
              <NextRow type="button" onClick={() => onViewDetailWithAi('gap-fill')}>
                <NextIcon aria-hidden="true">
                  <FiZap size={15} />
                </NextIcon>
                <NextText>
                  <NextTitle>AI로 빈 칸 채우기</NextTitle>
                  <NextHint>참여국·인물·장소 등 비어 있는 항목을 찾아 채웁니다</NextHint>
                </NextText>
                <FiChevronRight size={16} aria-hidden="true" />
              </NextRow>
            </NextList>
          </>
        )}

        <Footer>
          <FooterBtn ref={closeBtnRef} type="button" onClick={onClose}>
            닫기
          </FooterBtn>
          <FooterSpacer />
          {!isEditMode && onRegisterAnother && (
            <FooterBtn type="button" onClick={onRegisterAnother}>
              {altLabel}
            </FooterBtn>
          )}
          <FooterBtn type="button" $primary onClick={onViewDetail}>
            상세 보기
          </FooterBtn>
        </Footer>
      </DialogBox>
    </ModalOverlay>,
    document.body,
  )
}

const DialogBox = styled(ModalBox)`
  border-radius: 16px;
  padding: 22px 22px 18px;
  gap: 16px;
  overflow-y: auto;
`

const Header = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 12px;
`

const SuccessMark = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  /* 다크의 success(#6dd58c)는 흰 글자와 대비가 낮다 — 바탕은 중립, 체크만 성공색 */
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.hover};
  color: ${({ theme }) => theme.colors.success};
`

const Title = styled.h2`
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Lead = styled.p`
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Summary = styled.section`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 10px;
`

const DomainTag = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EventTitle = styled.strong`
  font-size: 15px;
  font-weight: 650;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
`

const EventMeta = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const StatusRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
`

const StatusChip = styled.span<{ $on: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  border: 1px solid ${({ theme, $on }) => ($on ? 'transparent' : theme.colors.border.default)};
  background: ${({ theme, $on }) => ($on ? theme.colors.hover : 'transparent')};
  color: ${({ theme, $on }) => ($on ? theme.colors.text.primary : theme.colors.text.secondary)};
`

const StatusDivider = styled.span`
  width: 1px;
  height: 12px;
  margin: 0 2px;
  background: ${({ theme }) => theme.colors.border.default};
`

const StatusCount = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const VisuallyHiddenText = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
`

const QueuedNote = styled.p`
  margin: 0;
  padding: 8px 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SectionLabel = styled.span`
  margin-bottom: -8px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const NextList = styled.div`
  display: flex;
  flex-direction: column;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 10px;
  overflow: hidden;
`

const NextRow = styled.button`
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 14px;
  border: none;
  background: transparent;
  text-align: left;
  font: inherit;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: background 0.15s ease;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  &:hover,
  &:focus-visible {
    background: ${({ theme }) => theme.colors.hover};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: -2px;
  }
`

const NextIcon = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  color: ${({ theme }) => activeInk(theme)};
`

const NextText = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const NextTitle = styled.span`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const NextHint = styled.span`
  font-size: 12px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Footer = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 4px;

  @media (max-width: 480px) {
    flex-direction: column-reverse;
    align-items: stretch;

    & > button {
      width: 100%;
    }
  }
`

const FooterSpacer = styled.span`
  flex: 1;

  @media (max-width: 480px) {
    display: none;
  }
`

const FooterBtn = styled.button<{ $primary?: boolean }>`
  height: 34px;
  padding: 0 14px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, opacity 0.15s ease;

  ${({ $primary, theme }) =>
    $primary
      ? `
    border: 1px solid transparent;
    background: ${theme.colors.button.primary};
    color: ${theme.colors.button.text};
    &:hover { opacity: 0.9; }
  `
      : `
    border: 1px solid ${theme.colors.border.default};
    background: transparent;
    color: ${theme.colors.text.primary};
    &:hover { background: ${theme.colors.hover}; }
  `}
`
