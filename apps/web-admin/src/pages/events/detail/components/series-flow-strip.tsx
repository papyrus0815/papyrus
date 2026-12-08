/**
 * 정기 시리즈 흐름 띠 — 아세안 정상회의·APEC·쿼드·WTO 각료회의·올림픽·당대회처럼
 * 주기적으로 열리는 회의·행사의 한 회차 상세에서:
 *  1) 이 사건이 시리즈의 몇 회차·몇 번째인지
 *  2) ← 직전 회차 / 다음 회차 → 탐색
 *  3) 아직 다음 회차 사건이 등록되지 않았을 때 "주기 규칙·확정 일정 기반 다음 개최 시점 안내"
 *     및 원클릭 [+ 차기 회차 등록] 진입점을 한 줄 카드로 보여 준다.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { FiCalendar, FiEdit2, FiPlus, FiRefreshCw, FiX } from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import styled, { keyframes } from 'styled-components'

import {
  buildSeriesModalLaunchPayload,
  type EventSeriesItem,
  FORECAST_KIND_BADGE,
  listEventSeries,
  type SeriesModalLaunchPayload,
} from '@/shared/api/event-series'
import type { UpdateEventDto } from '@/shared/api/events'
import { pathKeys } from '@/shared/router'
import { Z_INDEX } from '@/shared/styles/z-index'
import { EventRegisterModal } from '@/widgets/event-form/ui/event-register-modal'
import { EventSeriesFormModal } from '@/widgets/event-series/event-series-quick-create-modal'

import { type EventDetail, usePrefetchEventDetail } from '../use-event-detail'

interface SeriesFlowStripProps {
  event: EventDetail
  onPatch?: (patch: UpdateEventDto) => void
}

export function SeriesFlowStrip({ event, onPatch }: SeriesFlowStripProps) {
  const ctx = event.seriesContext
  const navigate = useNavigate()
  const prefetchEvent = usePrefetchEventDetail()
  const trackRef = useRef<HTMLDivElement | null>(null)
  const [editLinkOpen, setEditLinkOpen] = useState(false)
  const [registerPrefill, setRegisterPrefill] =
    useState<SeriesModalLaunchPayload | null>(null)

  const prevEditionId = ctx?.prevEdition?.id ?? null
  const nextEditionId = ctx?.nextEdition?.id ?? null

  /* { / } (Shift + [ / ]) 단축키로 이전·다음 정기 시리즈 회차 넘김 */
  useEffect(() => {
    if (!prevEditionId && !nextEditionId) return undefined
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.defaultPrevented || keyEvent.metaKey || keyEvent.ctrlKey || keyEvent.altKey) {
        return
      }
      const target = keyEvent.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      if (keyEvent.key === '{' && prevEditionId) {
        keyEvent.preventDefault()
        navigate(pathKeys.events.detail(prevEditionId), { viewTransition: true })
      } else if (keyEvent.key === '}' && nextEditionId) {
        keyEvent.preventDefault()
        navigate(pathKeys.events.detail(nextEditionId), { viewTransition: true })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prevEditionId, nextEditionId, navigate])

  /* 회차가 많은 시리즈에서 현재 회차 알약을 트랙 가운데로 자동 스크롤 */
  useEffect(() => {
    const trackEl = trackRef.current
    if (!trackEl || trackEl.scrollWidth <= trackEl.clientWidth) return
    const currentEl = trackEl.querySelector<HTMLElement>('[aria-current="page"]')
    if (!currentEl) return
    const targetLeft =
      currentEl.offsetLeft - trackEl.clientWidth / 2 + currentEl.offsetWidth / 2
    trackEl.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' })
  }, [event.id, ctx?.id])

  if (!ctx) return null

  const seriesHubHref = ctx.organizationId
    ? `/organizations?selected=${encodeURIComponent(ctx.organizationId)}&tab=series&series=${encodeURIComponent(ctx.id)}`
    : `/organizations?view=series&series=${encodeURIComponent(ctx.id)}`

  const forecast = ctx.forecast
  const badgeMeta = FORECAST_KIND_BADGE[forecast.kind]
  const showForecastBar =
    !ctx.nextEdition &&
    forecast.kind !== 'ENDED' &&
    Boolean(forecast.headline)

  const timelinePoints = ctx.editionsTimeline ?? []
  const intermediateGaps = (ctx.missingRanges ?? []).filter(
    (gap) => !gap.isLeadingGap,
  )

  const openModalForSeries = (overrideEdition?: number) => {
    setRegisterPrefill(
      buildSeriesModalLaunchPayload(
        {
          id: ctx.id,
          title: ctx.title,
          organizationId: ctx.organizationId,
          defaultDomain: ctx.defaultDomain ?? event.domain ?? 'DIPLOMACY',
          defaultEventType: ctx.defaultEventType ?? event.type ?? 'SUMMIT',
          forecast,
        },
        overrideEdition != null ? { overrideEdition } : undefined,
      ),
    )
  }

  const progressRatio =
    ctx.editionCount > 0
      ? Math.max(0.06, Math.min(1, ctx.position / ctx.editionCount))
      : 0

  return (
    <>
      <Strip aria-label={`${ctx.title} 정기 시리즈 흐름`}>
        {ctx.editionCount > 1 && (
          <SeriesProgressTrack aria-hidden>
            <SeriesProgressFill style={{ width: `${Math.round(progressRatio * 100)}%` }} />
          </SeriesProgressTrack>
        )}
        <Head>
          <Where>
            <SeriesIconBadge aria-hidden>
              <FiRefreshCw size={11} />
            </SeriesIconBadge>
            <SeriesLink to={seriesHubHref} title="정기 시리즈 전체 회차·주기 관리 보기">
              {ctx.title}
            </SeriesLink>
            {ctx.currentEditionBadge && (
              <EditionChip>{ctx.currentEditionBadge}</EditionChip>
            )}
            <span className="meta">
              {' '}
              · 등록 {ctx.editionCount}건 중 <b>{ctx.position}번째</b> ·{' '}
              {ctx.cadenceLabel}
            </span>
            {onPatch && (
              <InlineEditBtn
                type="button"
                onClick={() => setEditLinkOpen(true)}
                title="회차 번호·표기 수정 또는 시리즈 연결 변경"
              >
                <FiEdit2 size={11} /> 회차 편집
              </InlineEditBtn>
            )}
          </Where>

          <Steps>
            {ctx.prevEdition && (
              <StepLink
                to={pathKeys.events.detail(ctx.prevEdition.id)}
                viewTransition
                onMouseEnter={() => prefetchEvent(ctx.prevEdition!.id)}
                title={`${ctx.prevEdition.title} (단축키 {)`}
                aria-label={`이전 회차: ${ctx.prevEdition.title}`}
              >
                ←{' '}
                <span>
                  {ctx.prevEdition.editionBadge ?? ctx.prevEdition.title}
                </span>
                <SeriesKeyHint aria-hidden>{'{'}</SeriesKeyHint>
              </StepLink>
            )}
            {ctx.nextEdition && (
              <StepLink
                to={pathKeys.events.detail(ctx.nextEdition.id)}
                viewTransition
                onMouseEnter={() => prefetchEvent(ctx.nextEdition!.id)}
                title={`${ctx.nextEdition.title} (단축키 })`}
                aria-label={`다음 회차: ${ctx.nextEdition.title}`}
              >
                <SeriesKeyHint aria-hidden>{'}'}</SeriesKeyHint>
                <span>
                  {ctx.nextEdition.editionBadge ?? ctx.nextEdition.title}
                </span>{' '}
                →
              </StepLink>
            )}
          </Steps>
        </Head>

        {timelinePoints.length > 1 && (
          <TimelineTrack ref={trackRef} role="list" aria-label={`${ctx.title} 역대 회차 트랙`}>
            {timelinePoints.map((pt) => {
              const isCurrent = pt.id === event.id
              const label = pt.editionBadge ?? pt.startDate?.slice(0, 4) ?? '회차'
              const tooltip = [
                pt.editionBadge ? `[${pt.editionBadge}]` : null,
                pt.title,
                pt.hostCountryName
                  ? `${pt.hostCountryFlagEmoji ?? ''}${pt.hostCountryName}`.trim()
                  : null,
                pt.startDate ? pt.startDate.slice(0, 10) : null,
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <TimelineDotLink
                  key={pt.id}
                  role="listitem"
                  to={pathKeys.events.detail(pt.id)}
                  $current={isCurrent}
                  $future={pt.isFuture}
                  aria-current={isCurrent ? 'page' : undefined}
                  title={tooltip}
                  onMouseEnter={() => {
                    if (!isCurrent) prefetchEvent(pt.id)
                  }}
                >
                  <TimelineDot $current={isCurrent} $future={pt.isFuture} />
                  <TimelineDotLabel $current={isCurrent}>
                    {pt.hostCountryFlagEmoji ? `${pt.hostCountryFlagEmoji} ` : ''}
                    {label}
                  </TimelineDotLabel>
                </TimelineDotLink>
              )
            })}
          </TimelineTrack>
        )}

        {intermediateGaps.length > 0 && (
          <MissingGapBar role="status">
            <span>
              중간 결번 감지:{' '}
              {intermediateGaps
                .map((gapItem) =>
                  gapItem.fromEdition === gapItem.toEdition
                    ? `제${gapItem.fromEdition}차`
                    : `제${gapItem.fromEdition}~${gapItem.toEdition}차(${gapItem.count}건)`,
                )
                .join(', ')}{' '}
              미등록
            </span>
            <MissingGapBtn
              type="button"
              onClick={() => openModalForSeries(intermediateGaps[0].fromEdition)}
            >
              <FiPlus size={11} /> 제{intermediateGaps[0].fromEdition}차 등록
            </MissingGapBtn>
          </MissingGapBar>
        )}

        {showForecastBar && (
          <ForecastRow $tone={badgeMeta.tone}>
            <ForecastLeft>
              <ForecastTonePill $tone={badgeMeta.tone}>
                <FiCalendar size={11} />
                {badgeMeta.label}
              </ForecastTonePill>
              <ForecastText>{forecast.headline}</ForecastText>
              {forecast.note && (
                <ForecastNote>· {forecast.note}</ForecastNote>
              )}
            </ForecastLeft>
            <ForecastActions>
              {forecast.scheduledEventId &&
              forecast.scheduledEventId !== event.id ? (
                <NextActionLink
                  to={pathKeys.events.detail(forecast.scheduledEventId)}
                  onMouseEnter={() => prefetchEvent(forecast.scheduledEventId)}
                >
                  예정 사건 보기 →
                </NextActionLink>
              ) : (
                <NextActionButton
                  type="button"
                  onClick={() => openModalForSeries()}
                >
                  <FiPlus size={12} /> 차기 회차 등록
                </NextActionButton>
              )}
            </ForecastActions>
          </ForecastRow>
        )}
      </Strip>

      {registerPrefill && (
        <EventRegisterModal
          isOpen
          onClose={() => setRegisterPrefill(null)}
          initialDomain={registerPrefill.initialDomain}
          initialEventType={registerPrefill.initialEventType}
          initialCountries={registerPrefill.initialCountries}
          initialSeriesPrefill={registerPrefill.initialSeriesPrefill}
        />
      )}

      {editLinkOpen && onPatch && (
        <EventSeriesLinkModal
          event={event}
          onClose={() => setEditLinkOpen(false)}
          onSave={(patch) => {
            onPatch(patch)
            setEditLinkOpen(false)
          }}
        />
      )}
    </>
  )
}

interface EventSeriesLinkModalProps {
  event: Pick<
    EventDetail,
    | 'id'
    | 'title'
    | 'domain'
    | 'type'
    | 'seriesId'
    | 'seriesEdition'
    | 'seriesEditionLabel'
    | 'organizations'
  >
  onClose: () => void
  onSave: (patch: UpdateEventDto) => void
}

/**
 * 사건에 정기 시리즈(EventSeries)와 회차 번호·표기를 연결·수정·해제하는 모달
 */
export function EventSeriesLinkModal({
  event,
  onClose,
  onSave,
}: EventSeriesLinkModalProps) {
  const [selectedSeriesId, setSelectedSeriesId] = useState(
    event.seriesId ?? '',
  )
  const [editionInput, setEditionInput] = useState(
    event.seriesEdition != null ? String(event.seriesEdition) : '',
  )
  const [editionLabelInput, setEditionLabelInput] = useState(
    event.seriesEditionLabel ?? '',
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [createSeriesOpen, setCreateSeriesOpen] = useState(false)

  const seriesQuery = useQuery({
    queryKey: ['event-series', 'all-for-picker'],
    queryFn: () => listEventSeries(),
    staleTime: 30_000,
  })

  useEffect(() => {
    // 사건명에서 '제43차' 같은 회차 숫자를 초기 추론 (아직 비어 있을 때만)
    if (!event.seriesId && !editionInput) {
      const editionMatch = event.title.match(/제\s*(\d{1,3})\s*차/)
      if (editionMatch) setEditionInput(editionMatch[1])
    }
  }, [event.seriesId, event.title, editionInput])

  useEffect(() => {
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape' && !createSeriesOpen) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, createSeriesOpen])

  const filteredSeries = useMemo(() => {
    const all = seriesQuery.data ?? []
    const queryText = searchQuery.trim().toLowerCase()
    if (!queryText) return all
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(queryText) ||
        (item.shortTitle?.toLowerCase().includes(queryText) ?? false) ||
        (item.organization?.name.toLowerCase().includes(queryText) ?? false) ||
        (item.organization?.shortName?.toLowerCase().includes(queryText) ?? false),
    )
  }, [seriesQuery.data, searchQuery])

  const selectedSeries: EventSeriesItem | undefined = useMemo(
    () => (seriesQuery.data ?? []).find((seriesItem) => seriesItem.id === selectedSeriesId),
    [seriesQuery.data, selectedSeriesId],
  )

  const handleApply = () => {
    if (!selectedSeriesId) {
      onSave({
        seriesId: null,
        seriesEdition: null,
        seriesEditionLabel: null,
      } as UpdateEventDto)
      return
    }
    const parsedEdition = editionInput.trim()
      ? Number.parseInt(editionInput.trim(), 10)
      : null
    onSave({
      seriesId: selectedSeriesId,
      seriesEdition:
        parsedEdition != null && Number.isFinite(parsedEdition) && parsedEdition > 0
          ? parsedEdition
          : null,
      seriesEditionLabel: editionLabelInput.trim() || null,
    } as UpdateEventDto)
  }

  const defaultOrgId = event.organizations?.[0]?.organizationId ?? null
  const inferredSeriesTitle = event.title
    .replace(/^제\s*\d+(?:\s*[·,~-]\s*\d+)?\s*차\s*/, '')
    .replace(/\s*\(\d{4}\)\s*$/, '')
    .trim()

  return createPortal(
    <ModalOverlay onClick={onClose}>
      <ModalCard onClick={(clickEvent) => clickEvent.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>정기 회의·행사 시리즈 연결</ModalTitle>
          <ModalClose type="button" onClick={onClose} aria-label="닫기">
            <FiX size={18} />
          </ModalClose>
        </ModalHeader>

        <ModalBody>
          <FieldGroup>
            <FieldHeadRow>
              <FieldLabel>소속 정기 시리즈 선택</FieldLabel>
              <NewSeriesBtn
                type="button"
                onClick={() => setCreateSeriesOpen(true)}
              >
                <FiPlus size={12} /> 새 정기 시리즈 만들기
              </NewSeriesBtn>
            </FieldHeadRow>
            <SearchInput
              type="search"
              value={searchQuery}
              onChange={(changeEvent) => setSearchQuery(changeEvent.target.value)}
              placeholder="시리즈명 또는 기구명 검색 (예: 아세안, APEC, 쿼드, WTO)…"
            />
            <SeriesListBox>
              <SeriesOptionBtn
                type="button"
                $active={!selectedSeriesId}
                onClick={() => setSelectedSeriesId('')}
              >
                <span>연결 안 함 (단발 사건)</span>
              </SeriesOptionBtn>
              {filteredSeries.map((item) => (
                <SeriesOptionBtn
                  key={item.id}
                  type="button"
                  $active={selectedSeriesId === item.id}
                  onClick={() => {
                    setSelectedSeriesId(item.id)
                    if (
                      !editionInput &&
                      item.forecast.expectedEdition != null &&
                      event.seriesId !== item.id
                    ) {
                      const titleMatch = event.title.match(/제\s*(\d{1,3})\s*차/)
                      if (!titleMatch) {
                        setEditionInput(String(item.forecast.expectedEdition))
                      }
                    }
                  }}
                >
                  <div>
                    <strong>{item.title}</strong>
                    {item.organization && (
                      <OptionSub> · {item.organization.name}</OptionSub>
                    )}
                  </div>
                  <OptionMeta>
                    {item.forecast.cadenceLabel} · {item.editionCount}건
                  </OptionMeta>
                </SeriesOptionBtn>
              ))}
            </SeriesListBox>
          </FieldGroup>

          {selectedSeriesId && (
            <>
              {selectedSeries && (
                <SelectedSeriesHint>
                  주기: <strong>{selectedSeries.forecast.cadenceLabel}</strong>
                  {selectedSeries.forecast.headline
                    ? ` · ${selectedSeries.forecast.headline}`
                    : ''}
                </SelectedSeriesHint>
              )}
              <EditionGrid>
                <FieldGroup>
                  <FieldLabel>
                    정규 회차 번호 <Muted>(숫자, 선택)</Muted>
                  </FieldLabel>
                  <SmallInput
                    type="number"
                    min={1}
                    max={9999}
                    value={editionInput}
                    onChange={(changeEvent) => setEditionInput(changeEvent.target.value)}
                    placeholder="예: 43 (특별회의면 비움)"
                  />
                </FieldGroup>
                <FieldGroup>
                  <FieldLabel>
                    회차 표기 오버라이드 <Muted>(선택)</Muted>
                  </FieldLabel>
                  <SmallInput
                    value={editionLabelInput}
                    onChange={(changeEvent) => setEditionLabelInput(changeEvent.target.value)}
                    placeholder="예: 제44·45차, 특별 정상회의"
                  />
                </FieldGroup>
              </EditionGrid>
            </>
          )}

          <ModalFooter>
            {event.seriesId && (
              <DetachBtn
                type="button"
                onClick={() =>
                  onSave({
                    seriesId: null,
                    seriesEdition: null,
                    seriesEditionLabel: null,
                  } as UpdateEventDto)
                }
              >
                연결 해제
              </DetachBtn>
            )}
            <SaveBtn type="button" onClick={handleApply}>
              적용
            </SaveBtn>
          </ModalFooter>
        </ModalBody>
      </ModalCard>

      {createSeriesOpen && (
        <EventSeriesFormModal
          defaultOrganizationId={defaultOrgId}
          defaultTitle={inferredSeriesTitle}
          defaultDomain={event.domain ?? 'DIPLOMACY'}
          defaultEventType={event.type ?? 'SUMMIT'}
          onClose={() => setCreateSeriesOpen(false)}
          onSaved={(created) => {
            setCreateSeriesOpen(false)
            setSelectedSeriesId(created.id)
          }}
        />
      )}
    </ModalOverlay>,
    document.body,
  )
}

/* ── styles ── */

const seriesProgressGrow = keyframes`
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
`

const Strip = styled.nav`
  position: relative;
  margin: 6px 0 2px;
  padding: 6px 0 2px;
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const SeriesProgressTrack = styled.div`
  position: relative;
  height: 2px;
  border-radius: 2px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)'};
  pointer-events: none;
`

const SeriesProgressFill = styled.div`
  height: 100%;
  border-radius: 2px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  transform-origin: left center;
  transition: width 0.36s cubic-bezier(0.22, 1, 0.36, 1);

  @media (prefers-reduced-motion: no-preference) {
    animation: ${seriesProgressGrow} 0.52s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 14px;
  font-size: 13px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};

  b {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  .meta {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const Where = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

const SeriesIconBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.117)' : 'rgba(128, 128, 128, 0.12)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const SeriesLink = styled(Link)`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: none;
  &:hover {
    text-decoration: underline;
  }
`

const EditionChip = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.143)' : 'rgba(128, 128, 128, 0.12)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const InlineEditBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const Steps = styled.div`
  display: flex;
  gap: 12px;
  min-width: 0;
`

const SeriesKeyHint = styled.kbd`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 3px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0;
  transition: opacity 0.16s ease;

  @media (hover: none) {
    display: none;
  }
`

const StepLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 24ch;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.16s ease;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.primary};

    ${SeriesKeyHint} {
      opacity: 0.85;
    }
  }
`

function toneColors(
  tone: 'blue' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate',
  dark: boolean,
) {
  switch (tone) {
    case 'emerald':
      return {
        bg: dark ? 'rgba(16,185,129,0.12)' : 'rgba(16,185,129,0.08)',
        pillBg: dark ? 'rgba(16,185,129,0.24)' : 'rgba(16,185,129,0.16)',
        text: dark ? '#6ee7b7' : '#047857',
      }
    case 'amber':
      return {
        bg: dark ? 'rgba(245,158,11,0.13)' : 'rgba(245,158,11,0.09)',
        pillBg: dark ? 'rgba(245,158,11,0.24)' : 'rgba(245,158,11,0.18)',
        text: dark ? '#fcd34d' : '#b45309',
      }
    case 'rose':
      return {
        bg: dark ? 'rgba(244,63,94,0.12)' : 'rgba(244,63,94,0.07)',
        pillBg: dark ? 'rgba(244,63,94,0.24)' : 'rgba(244,63,94,0.15)',
        text: dark ? '#fda4af' : '#be123c',
      }
    case 'slate':
      return {
        bg: dark ? 'rgba(148,163,184,0.10)' : 'rgba(100,116,139,0.07)',
        pillBg: dark ? 'rgba(148,163,184,0.20)' : 'rgba(100,116,139,0.15)',
        text: dark ? '#d4d4d4' : '#525252',
      }
    default:
      return {
        bg: dark ? 'rgba(128, 128, 128, 0.12)' : 'rgba(128, 128, 128, 0.07)',
        pillBg: dark ? 'rgba(128, 128, 128, 0.24)' : 'rgba(128, 128, 128, 0.15)',
        text: dark ? '#e5e5e5' : '#1f1f1f',
      }
  }
}

const ForecastRow = styled.div<{
  $tone: 'blue' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate'
}>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 8px 11px;
  border-radius: 8px;
  background: ${({ theme, $tone }) =>
    toneColors($tone, theme.mode === 'dark').bg};
`

const ForecastLeft = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-size: 12.5px;
`

const ForecastTonePill = styled.span<{
  $tone: 'blue' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate'
}>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: ${({ theme, $tone }) =>
    toneColors($tone, theme.mode === 'dark').pillBg};
  color: ${({ theme, $tone }) =>
    toneColors($tone, theme.mode === 'dark').text};
`

const ForecastText = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ForecastNote = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
`

const ForecastActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const NextActionLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
  white-space: nowrap;
  &:hover {
    opacity: 0.92;
  }
`

const NextActionButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 7px;
  border: none;
  font-size: 12px;
  font-weight: 700;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
  white-space: nowrap;
  cursor: pointer;
  &:hover {
    opacity: 0.92;
  }
`

const TimelineTrack = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding: 4px 2px 2px;
  scrollbar-width: thin;
`

const TimelineDotLink = styled(Link)<{ $current: boolean; $future: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  text-decoration: none;
  white-space: nowrap;
  border: 1px solid
    ${({ $current, $future, theme }) =>
      $current
        ? theme.colors.primary
        : $future
          ? 'rgba(16,185,129,0.4)'
          : theme.colors.border.light};
  background: ${({ $current, $future, theme }) =>
    $current
      ? `${theme.colors.primary}18`
      : $future
        ? 'rgba(16,185,129,0.08)'
        : theme.colors.background.primary};
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    transform: translateY(-1px);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:hover {
      transform: none;
    }
  }
`

const TimelineDot = styled.span<{ $current: boolean; $future: boolean }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  background: ${({ $current, $future, theme }) =>
    $current
      ? theme.colors.primary
      : $future
        ? '#10b981'
        : theme.colors.text.tertiary};
  box-shadow: ${({ $current, theme }) =>
    $current ? `0 0 0 3px ${theme.colors.primary}28` : 'none'};
`

const TimelineDotLabel = styled.span<{ $current: boolean }>`
  font-size: 11px;
  font-weight: ${({ $current }) => ($current ? 700 : 600)};
  color: ${({ $current, theme }) =>
    $current ? theme.colors.primary : theme.colors.text.secondary};
`

const MissingGapBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(245, 158, 11, 0.1)'
      : 'rgba(245, 158, 11, 0.08)'};
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
`

const MissingGapBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid rgba(245, 158, 11, 0.45);
  background: transparent;
  color: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  &:hover {
    background: rgba(245, 158, 11, 0.14);
  }
`

/* ── Link Modal Styles ── */

const ModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  background: rgba(9, 9, 11, 0.56);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
`

const ModalCard = styled.div`
  width: min(500px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  border-radius: 16px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.34);
`

const ModalHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const ModalTitle = styled.h3`
  margin: 0;
  font-size: 15.5px;
  font-weight: 800;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ModalClose = styled.button`
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  padding: 4px;
  display: inline-flex;
`

const ModalBody = styled.div`
  padding: 16px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const FieldGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const FieldHeadRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const FieldLabel = styled.label`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Muted = styled.span`
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const NewSeriesBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) => `${theme.colors.primary}15`};
  color: ${({ theme }) => theme.colors.primary};
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
`

const SearchInput = styled.input`
  height: 35px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13px;
`

const SeriesListBox = styled.div`
  max-height: 210px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
`

const SeriesOptionBtn = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? theme.colors.primary : 'transparent'};
  background: ${({ theme, $active }) =>
    $active ? `${theme.colors.primary}18` : 'transparent'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  &:hover {
    background: ${({ theme, $active }) =>
      $active ? `${theme.colors.primary}22` : theme.colors.background.primary};
  }
`

const OptionSub = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const OptionMeta = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

const SelectedSeriesHint = styled.div`
  padding: 8px 10px;
  border-radius: 9px;
  background: ${({ theme }) => theme.colors.background.secondary};
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const EditionGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
`

const SmallInput = styled.input`
  height: 35px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13px;
`

const ModalFooter = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
`

const DetachBtn = styled.button`
  height: 36px;
  padding: 0 12px;
  border-radius: 9px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.error};
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
`

const SaveBtn = styled.button`
  height: 36px;
  padding: 0 16px;
  border-radius: 9px;
  border: none;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
`
