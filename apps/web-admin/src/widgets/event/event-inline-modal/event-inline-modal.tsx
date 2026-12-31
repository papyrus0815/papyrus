/**
 * 사건 인라인 상세 모달 — 연보·전개·국가·인물 화면에서 사건 이름을 누르면 띄우는 공용 미리보기.
 *
 * 조판은 사건 상세 페이지 결(무보더 장부) — 카드·칩 테두리 대신 글자 크기와 간격으로 위계를 세우고,
 * 이미 받아 온 사건 데이터에서 대표 사진·참여국·주요 인물까지 보여 준다(예전엔 날짜와 요약뿐).
 *
 * 동작: 카드 클릭 → 모달 오픈 → 사용자가 내용 확인 → "사건 상세로 이동" 버튼으로 페이지 진입.
 * 페이지로 바로 이동하지 않는 이유: 연보는 *훑어보기* 컨텍스트이므로 작은 사건은 빠르게 보고
 * 다음으로 넘어가고, 진짜로 깊게 들어갈 사건만 상세 페이지에 진입하는 흐름이 자연스럽다.
 *
 * 사건 데이터는 `getEventById`로 별도 fetch — 연보 데이터(`PersonEventInput`)는 카드 표시용
 * 최소 필드만 들고 있어서 카테고리/장소/설명 등 모달에 필요한 풍부한 정보가 없다.
 */
import { useRef, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { createPortal } from 'react-dom'
import { FiArrowRight, FiChevronLeft, FiChevronRight, FiX, FiZap } from 'react-icons/fi'
import styled from 'styled-components'

import { domainAccent, eventDomainDef } from '@/entities/event/model/event-domain'
import { formatDomainPath } from '@/entities/event/model/event-type-registry'
import {
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentHover,
  ledgerHairline,
  ledgerHoverFill,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import { assistEventForm } from '@/shared/api/ai-copilot'
import { eventKeys } from '@/shared/api/event-query-keys'
import { getEventById, updateEvent } from '@/shared/api/events'
import { getUploadImageUrl } from '@/shared/api/upload'
import { eventDateLabel } from '@/shared/lib/event-date-label'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { glassCardMixin } from '@/shared/styles/mixins'
import { Z_INDEX } from '@/shared/styles/z-index'
import { confirm } from '@/shared/ui/confirm-dialog'
import { LoadingBar } from '@/shared/ui/loading-bar'
import { useModalBehavior } from '@/shared/ui/modal/use-modal-behavior.hook'
import { notify } from '@/shared/ui/toast'

/** 미리보기에 이름을 다 늘어놓지 않는다 — 나머지는 '외 n' */
const MAX_COUNTRIES = 8
const MAX_PERSONS = 5

export interface EventInlineModalProps {
  /** 열려 있는 사건 id. null이면 모달 닫힘. */
  eventId: string | null
  /** 모달 닫기 (오버레이/X/ESC) */
  onClose: () => void
  /** "사건 상세로 이동" 클릭 시. 부모가 navigate 수행. */
  onNavigate: (eventId: string) => void
  /**
   * 연보 화면 컨텍스트 — 이 사건에서 해당 인물이 맡았던 역할과 인물 시점 서술.
   * 있으면 모달 상단에 "이 인물의 역할 — {role}" 줄로 노출. 없으면 표시하지 않음.
   */
  personContext?: {
    role?: string | null
    note?: string | null
    /** 블록 제목 — 기본 '이 인물의 사건 기록'. 기업 상세는 '이 기업의 역할'처럼 바꿔 쓴다 */
    label?: string
  } | null
  /**
   * 차례 넘기기 — 사건 상세 '전개'처럼 흐름을 읽는 자리에서 연 미리보기. 앞·다음 사건으로 바로 넘어간다(←/→ 키도).
   * 예전엔 다음 사건을 보려면 닫고 → 다음 행 제목을 다시 눌러야 했다.
   */
  sequence?: {
    previous: { id: string; title: string } | null
    next: { id: string; title: string } | null
    /** 1부터 — '3 / 31' */
    position: number
    /** 어디쯤 — '제헌국민의회기 › 2국면 파리 봉기와 구체제의 붕괴'. 깊은 계층에서 차례 숫자만으로는 자리를 모른다 */
    context?: string | null
    total: number
    onGo: (eventId: string) => void
  } | null
}

export function EventInlineModal({
  eventId,
  onClose,
  onNavigate,
  personContext,
  sequence,
}: EventInlineModalProps) {
  // 공용 모달 동작 — Esc 닫기·포커스 트랩·바디 스크롤락·트리거 복원·aria-modal 일괄.
  // 처음 포커스는 대화상자 자체에 — 첫 버튼('다음 사건')에 주면 굵은 포커스 테두리가 강조처럼 보였다
  const panelRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()
  const [aiFillingId, setAiFillingId] = useState<string | null>(null)
  useModalBehavior({
    isOpen: !!eventId,
    onClose,
    containerRef: panelRef,
    initialFocusRef: panelRef,
  })

  const { data: event, isLoading } = useQuery({
    // 꺼져 있을 땐(eventId null) enabled:false라 빈 id 키는 조회되지 않는다
    queryKey: eventKeys.detail(eventId ?? ''),
    queryFn: () => getEventById(eventId!),
    enabled: !!eventId,
  })

  const category = eventDomainDef(event?.domain)
  const dateLabel = event ? eventDateLabel(event) : null
  const subtitle = [event?.subtitle, event?.originalTitle]
    .map((text) => text?.trim())
    .filter((text): text is string => Boolean(text) && text !== event?.title)
    .join(' · ')
  const childCount = event?.kind === 'COLLECTION' ? (event.childEvents?.length ?? 0) : 0
  const imageUrl = event?.thumbnail
    ? getUploadImageUrl(event.thumbnail) || event.thumbnail
    : null

  const countries = event
    ? [
        ...(event.relatedCountries ?? []).map((country) => ({
          key: `c-${country.id}`,
          name: country.name,
          flag: country.flagEmoji ?? null,
          initiator: country.role === 'INITIATOR',
          order: country.sortOrder ?? 0,
        })),
        ...(event.relatedHistoricalCountries ?? []).map((country) => ({
          key: `h-${country.id}`,
          name: country.name,
          flag: null,
          initiator: country.role === 'INITIATOR',
          order: country.sortOrder ?? 0,
        })),
      ].sort((left, right) => Number(right.initiator) - Number(left.initiator) || left.order - right.order)
    : []
  const persons = (event?.relatedPersons ?? [])
    .filter((link) => link.person)
    .map((link) => ({
      key: link.id,
      name: getPersonDisplayName({
        name: link.person?.name ?? '',
        surname: link.person?.surname,
        middleName: link.person?.middleName,
        nameDisplayOrder: link.person?.nameDisplayOrder,
        country: link.person?.country ?? undefined,
      }),
      role: link.role?.trim() || null,
    }))

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {eventId && (
        <Overlay
          key="event-inline-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={onClose}
          role="presentation"
        >
          <Box
            key="event-inline-modal-panel"
            ref={panelRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(keyEvent) => {
              if (!sequence) return
              const field = (keyEvent.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')
              if (field || keyEvent.altKey || keyEvent.metaKey || keyEvent.ctrlKey) return
              const target =
                keyEvent.key === 'ArrowLeft' ? sequence.previous : keyEvent.key === 'ArrowRight' ? sequence.next : null
              if (!target) return
              keyEvent.preventDefault()
              sequence.onGo(target.id)
            }}
            role="dialog"
            aria-modal="true"
            aria-label="사건 상세 미리보기"
          >
            <Head>
              <KickerRow>
                <Kicker $accent={domainAccent(event?.domain, 'light')} $accentDark={domainAccent(event?.domain, 'dark')}>
                  {event && (
                    <>
                      <category.Icon aria-hidden size={12} />
                      <span>{formatDomainPath(event.domain, event.type)}</span>
                    </>
                  )}
                </Kicker>
                <CloseBtn type="button" onClick={onClose} aria-label="닫기" title="닫기 (Esc)">
                  <FiX size={18} strokeWidth={2.2} />
                </CloseBtn>
              </KickerRow>
              <Title title={event?.title ?? ''}>
                {event?.title ?? (isLoading ? '불러오는 중…' : '사건')}
              </Title>
              {subtitle && <Subtitle>{subtitle}</Subtitle>}
              {event && (dateLabel || event.location || childCount > 0) && (
                <FactLine>
                  {dateLabel && <DateText>{dateLabel}</DateText>}
                  {event.location && <span>{event.location}</span>}
                  {childCount > 0 && <span>하위 사건 {childCount}건</span>}
                </FactLine>
              )}
            </Head>

            <Body>
              {isLoading && !event && <LoadingBar label="사건 정보를 불러오는 중" minHeight={160} />}
              {event && (
                <>
                  {imageUrl && (
                    <Figure>
                      <img src={imageUrl} alt="" loading="lazy" />
                    </Figure>
                  )}

                  {personContext && (personContext.role || personContext.note) && (
                    <PersonContextStrip>
                      <SmallLabel>{personContext.label ?? '이 인물의 사건 기록'}</SmallLabel>
                      {personContext.role && <PersonContextRole>{personContext.role}</PersonContextRole>}
                      {personContext.note && <PersonContextNote>{personContext.note}</PersonContextNote>}
                    </PersonContextStrip>
                  )}

                  {event.description ? (
                    <Description>{event.description}</Description>
                  ) : (
                    <EmptySummaryRow>
                      <EmptyDescription>아직 사건 요약이 없습니다.</EmptyDescription>
                      <AiSummaryBtn
                        type="button"
                        disabled={aiFillingId === event.id}
                        onClick={() => {
                          const targetId = event.id
                          setAiFillingId(targetId)
                          void assistEventForm({
                            promptOrText: event.title,
                            currentTitle: event.title,
                            currentDomain: event.domain,
                            currentEventType: event.type ?? null,
                            participantHints: countries.map((c) => c.name),
                          })
                            .then(async (res) => {
                              const nextDesc = res.description?.trim()
                              if (!nextDesc) return
                              setAiFillingId(null)
                              const isConfirmed = await confirm({
                                title: `‘${event.title}’ 요약으로 저장할까요?`,
                                message: nextDesc,
                                confirmLabel: '저장',
                              })
                              if (!isConfirmed) return
                              await updateEvent(targetId, { description: nextDesc })
                              await queryClient.invalidateQueries({
                                queryKey: eventKeys.detail(targetId),
                              })
                              notify.success('AI 사건 요약을 채웠습니다.')
                            })
                            .catch((err: unknown) => {
                              notify.error(
                                err instanceof Error
                                  ? err.message
                                  : 'AI 요약을 생성하지 못했습니다.',
                              )
                            })
                            .finally(() => {
                              setAiFillingId((cur) =>
                                cur === targetId ? null : cur,
                              )
                            })
                        }}
                      >
                        <FiZap size={12} aria-hidden />
                        <span>
                          {aiFillingId === event.id
                            ? 'AI 요약 작성 중…'
                            : 'AI로 요약 채우기'}
                        </span>
                      </AiSummaryBtn>
                    </EmptySummaryRow>
                  )}

                  {(countries.length > 0 || persons.length > 0) && (
                    <FactGrid>
                      {countries.length > 0 && (
                        <>
                          <SmallLabel as="dt">참여국</SmallLabel>
                          <dd>
                            {countries.slice(0, MAX_COUNTRIES).map((country) => (
                              <FactItem key={country.key} title={country.initiator ? '주도국' : undefined}>
                                {country.flag && <span aria-hidden>{country.flag}</span>}
                                <span className={country.initiator ? 'strong' : undefined}>{country.name}</span>
                              </FactItem>
                            ))}
                            {countries.length > MAX_COUNTRIES && (
                              <MoreText>외 {countries.length - MAX_COUNTRIES}</MoreText>
                            )}
                          </dd>
                        </>
                      )}
                      {persons.length > 0 && (
                        <>
                          <SmallLabel as="dt">인물</SmallLabel>
                          <dd>
                            {persons.slice(0, MAX_PERSONS).map((person) => (
                              <FactItem key={person.key}>
                                <span>{person.name}</span>
                                {person.role && <RoleText>{person.role}</RoleText>}
                              </FactItem>
                            ))}
                            {persons.length > MAX_PERSONS && (
                              <MoreText>외 {persons.length - MAX_PERSONS}명</MoreText>
                            )}
                          </dd>
                        </>
                      )}
                    </FactGrid>
                  )}
                </>
              )}
            </Body>

            {sequence && (
              <SequenceBar aria-label="앞뒤 사건">
                {sequence.context && <SequenceContext title={sequence.context}>{sequence.context}</SequenceContext>}
                <SequenceRow>
                  {sequence.previous ? (
                    <SequenceButton
                      type="button"
                      onClick={() => sequence.previous && sequence.onGo(sequence.previous.id)}
                      title={`앞 사건 — ${sequence.previous.title} (←)`}
                      aria-keyshortcuts="ArrowLeft"
                    >
                      <FiChevronLeft aria-hidden size={14} />
                      <span>{sequence.previous.title}</span>
                    </SequenceButton>
                  ) : (
                    <span />
                  )}
                  <SequencePosition title="← → 키로 앞뒤 사건을 넘길 수 있어요">
                    {sequence.position} / {sequence.total}
                  </SequencePosition>
                  {sequence.next ? (
                    <SequenceButton
                      type="button"
                      $end
                      onClick={() => sequence.next && sequence.onGo(sequence.next.id)}
                      title={`다음 사건 — ${sequence.next.title} (→)`}
                      aria-keyshortcuts="ArrowRight"
                    >
                      <span>{sequence.next.title}</span>
                      <FiChevronRight aria-hidden size={14} />
                    </SequenceButton>
                  ) : (
                    <span />
                  )}
                </SequenceRow>
              </SequenceBar>
            )}

            <Foot $divided={!sequence}>
              {sequence && <KeyHint>← → 앞뒤 사건 · Esc 닫기</KeyHint>}
              <PrimaryButton
                type="button"
                onClick={() => {
                  if (!eventId) return
                  onClose()
                  onNavigate(eventId)
                }}
                disabled={!eventId}
              >
                사건 상세로 이동
                <FiArrowRight size={14} strokeWidth={2.4} aria-hidden />
              </PrimaryButton>
            </Foot>
          </Box>
        </Overlay>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ─── styled ──────────────────────────────────────────────────────────
const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  overflow-y: auto;
`

const Box = styled(motion.div)`
  ${({ theme }) => glassCardMixin(theme)}
  max-width: 640px;
  width: 100%;
  max-height: 88vh;
  border-radius: 8px;
  z-index: ${Z_INDEX.MODAL_CONTENT};
  display: flex;
  flex-direction: column;
  overflow: hidden;

  /* 처음 포커스를 받는 대화상자 자체 — 테두리는 그리지 않는다(안의 버튼은 각자 포커스 링) */
  &:focus {
    outline: none;
  }
`

const Head = styled.header`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 20px 14px 24px;
`

const KickerRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 28px;
`

/* 분야 경로 — 테두리 칩 대신 분야색 작은 글자 */
const Kicker = styled.span<{ $accent: string; $accentDark: string }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 12px;
  font-weight: 650;
  color: ${({ theme, $accent, $accentDark }) => (theme.mode === 'dark' ? $accentDark : $accent)};

  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  svg {
    flex-shrink: 0;
  }
`

const CloseBtn = styled.button`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-right: -4px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Title = styled.h2`
  margin: 0;
  padding-right: 8px;
  font-size: 22px;
  font-weight: 750;
  line-height: 1.3;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
  overflow-wrap: anywhere;
`

const Subtitle = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* 날짜 · 장소 · 하위 사건 — 아이콘 없이 가운뎃점으로 */
const FactLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 0;
  margin-top: 4px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};

  & > * + *::before {
    content: '·';
    margin: 0 7px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const DateText = styled.span`
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 24px 20px;
`

const Figure = styled.figure`
  margin: 0;
  border-radius: 10px;
  overflow: hidden;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};

  img {
    display: block;
    width: 100%;
    max-height: 220px;
    object-fit: cover;
  }
`

const SmallLabel = styled.span`
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* 인물·기업 맥락 — 카드 대신 왼쪽 강조선 띠 */
const PersonContextStrip = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 2px 0 2px 12px;
  border-left: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
`

const PersonContextRole = styled.div`
  font-size: 13px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PersonContextNote = styled.div`
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
  word-break: keep-all;
  overflow-wrap: anywhere;
`

const Description = styled.div`
  font-size: 14px;
  line-height: 1.75;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: pre-wrap;
  word-break: keep-all;
  overflow-wrap: anywhere;
`

const EmptyDescription = styled.div`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* 참여국·인물 — 왼쪽 이름 칸 + 오른쪽 값. 칸 사이 hairline 한 줄 */
const FactGrid = styled.dl`
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  gap: 8px 14px;
  margin: 0;
  padding-top: 14px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};

  dt {
    padding-top: 1px;
  }
  dd {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin: 0;
    min-width: 0;
  }
`

const FactItem = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};

  .strong {
    font-weight: 650;
  }
`

const RoleText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EmptySummaryRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
`

const AiSummaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
`

const MoreText = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 앞뒤 사건 줄 — 국면 경로 한 줄 + 양 끝 사건 이름(넘치면 말줄임), 가운데 차례 */
const SequenceBar = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 16px 6px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const SequenceContext = styled.span`
  padding: 0 8px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SequenceRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
`

const SequenceButton = styled.button<{ $end?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: ${({ $end }) => ($end ? 'flex-end' : 'flex-start')};
  gap: 4px;
  min-width: 0;
  padding: 6px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  svg {
    flex-shrink: 0;
  }
  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SequencePosition = styled.span`
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Foot = styled.footer<{ $divided: boolean }>`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: ${({ $divided }) => ($divided ? '14px 24px' : '6px 24px 16px')};
  border-top: ${({ theme, $divided }) => ($divided ? `1px solid ${ledgerHairline(theme.mode)}` : 'none')};
`

const KeyHint = styled.span`
  margin-right: auto;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const PrimaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: 8px;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#1b1c1d' : '#ffffff')};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.12s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
