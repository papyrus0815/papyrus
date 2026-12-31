import { useCallback, useEffect, useMemo, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiRefreshCw, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import {
  type EventCountryParticipant,
  defaultDomainForType,
  eventTypeLabel,
  isEventDomainKey,
  isEventTypeKey,
} from '@/entities/event/model'
import {
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerAccentHover,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSurface,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import {
  type SuggestedChildEvent,
  assistEventCollectionPlan,
} from '@/shared/api/event-collection-plan'
import {
  type EventSideInput,
  syncEventSides,
} from '@/shared/api/event-sides'
import {
  type CreateEventDto,
  type UpdateEventDto,
  createEvent,
  updateEvent,
} from '@/shared/api/events'
import { invalidateEventQueries } from '@/shared/api/invalidate-events'
import { notify } from '@/shared/ui/toast'

import { type EventPhase, formatPhasePoint } from './event-phase.lib'

export interface CollectionParentSideRef {
  id: string
  name: string
  color?: string | null
}

export interface CollectionChildSuggestionsPanelProps {
  eventId: string
  eventTitle: string
  domain?: string | null
  chapters: ReadonlyArray<EventPhase>
  inheritedCountries: ReadonlyArray<EventCountryParticipant>
  parentSides?: ReadonlyArray<CollectionParentSideRef>
  onClose: () => void
  onCreated?: () => void
}

function buildIsoPoint(
  era: 'BC' | 'AD',
  year: number | null,
  month: number | null,
  day: number | null,
): {
  iso: string
  precision: 'year' | 'month' | 'day'
} | null {
  if (year == null || year === 0) return null
  const sign = era === 'BC' || year < 0 ? '-' : ''
  const yearText = String(Math.abs(year)).padStart(4, '0')
  const monthText = String(month ?? 1).padStart(2, '0')
  const dayText = String(day ?? 1).padStart(2, '0')
  const precision: 'year' | 'month' | 'day' =
    day != null ? 'day' : month != null ? 'month' : 'year'
  return {
    iso: `${sign}${yearText}-${monthText}-${dayText}T00:00:00.000Z`,
    precision,
  }
}

function formatSuggestedSpan(item: SuggestedChildEvent): string {
  const startLabel = formatPhasePoint(
    item.startEra,
    item.startYear,
    item.startMonth,
    item.startDay,
  )
  const endLabel = formatPhasePoint(
    item.endEra,
    item.endYear,
    item.endMonth,
    item.endDay,
  )
  if (!endLabel || endLabel === startLabel) return startLabel
  return `${startLabel} – ${endLabel}`
}

/** 이보다 긴 개요는 세 줄만 보이고 펼쳐 읽는다 */
const LONG_SUMMARY_CHARS = 160

export function CollectionChildSuggestionsPanel({
  eventId,
  eventTitle,
  domain,
  chapters,
  inheritedCountries,
  parentSides = [],
  onClose,
  onCreated,
}: CollectionChildSuggestionsPanelProps) {
  const queryClient = useQueryClient()
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<SuggestedChildEvent[]>([])
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(
    () => new Set(),
  )

  const [openedIndices, setOpenedIndices] = useState<Set<number>>(
    () => new Set(),
  )

  const chapterIndexById = useMemo(() => {
    const map = new Map<string, number>()
    chapters.forEach((chapterItem, idx) => {
      map.set(chapterItem.id, idx + 1)
    })
    return map
  }, [chapters])

  const loadSuggestions = useCallback(async () => {
    setLoading(true)
    setErrorMessage(null)
    try {
      const response = await assistEventCollectionPlan({
        eventId,
        mode: 'children',
      })
      setSuggestions(response.suggestedChildEvents)
      setOpenedIndices(new Set())
      setSelectedIndices(
        new Set(response.suggestedChildEvents.map((_item, idx) => idx)),
      )
      if (response.suggestedChildEvents.length === 0) {
        setErrorMessage(
          response.errorDetail ||
            '추가로 추천할 빠진 주요 하위 사건을 찾지 못했습니다.',
        )
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'AI 하위 사건 추천을 불러오지 못했습니다.',
      )
    } finally {
      setLoading(false)
    }
  }, [eventId])

  useEffect(() => {
    void loadSuggestions()
  }, [loadSuggestions])

  const toggleIndex = (targetIdx: number) => {
    setSelectedIndices((previous) => {
      const next = new Set(previous)
      if (next.has(targetIdx)) next.delete(targetIdx)
      else next.add(targetIdx)
      return next
    })
  }

  const toggleOpened = (targetIdx: number) => {
    setOpenedIndices((previous) => {
      const next = new Set(previous)
      if (next.has(targetIdx)) next.delete(targetIdx)
      else next.add(targetIdx)
      return next
    })
  }

  const allSelected =
    suggestions.length > 0 && selectedIndices.size === suggestions.length

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIndices(new Set())
    } else {
      setSelectedIndices(new Set(suggestions.map((_item, idx) => idx)))
    }
  }

  const handleBatchCreate = async () => {
    if (submitting || selectedIndices.size === 0) return
    const picked = suggestions.filter((_item, idx) => selectedIndices.has(idx))
    if (picked.length === 0) return

    setSubmitting(true)
    let createdCount = 0
    try {
      for (const candidate of picked) {
        const startPoint = buildIsoPoint(
          candidate.startEra,
          candidate.startYear,
          candidate.startMonth,
          candidate.startDay,
        )
        if (!startPoint) continue

        const endPoint = buildIsoPoint(
          candidate.endEra,
          candidate.endYear,
          candidate.endMonth,
          candidate.endDay,
        )
        const resolvedType = isEventTypeKey(candidate.eventType)
          ? candidate.eventType
          : undefined
        const resolvedDomain = isEventDomainKey(domain)
          ? domain
          : ((resolvedType ? defaultDomainForType(resolvedType) : null) ??
            'MILITARY')

        const hasValidCoordinates =
          typeof candidate.locationLatitude === 'number' &&
          typeof candidate.locationLongitude === 'number' &&
          Number.isFinite(candidate.locationLatitude) &&
          Number.isFinite(candidate.locationLongitude)

        const createPayload: CreateEventDto = {
          title: candidate.title,
          ...(candidate.summary ? { description: candidate.summary } : {}),
          parentEventId: eventId,
          domain: resolvedDomain,
          kind: 'SINGLE',
          ...(resolvedType ? { type: resolvedType } : {}),
          startDate: startPoint.iso,
          startDatePrecision: startPoint.precision,
          ...(endPoint
            ? {
                endDate: endPoint.iso,
                endDatePrecision: endPoint.precision,
              }
            : {}),
          ...(candidate.location?.trim()
            ? { location: candidate.location.trim() }
            : {}),
          ...(hasValidCoordinates
            ? {
                locationLatitude: candidate.locationLatitude as number,
                locationLongitude: candidate.locationLongitude as number,
              }
            : {}),
          ...(inheritedCountries.length > 0
            ? { relatedCountries: [...inheritedCountries] }
            : {}),
        }

        const created = await createEvent(createPayload)
        createdCount += 1

        if (
          parentSides.length >= 2 &&
          (candidate.battleOutcomeKind === 'SIDE_VICTORY' ||
            candidate.battleOutcomeKind === 'DRAW')
        ) {
          const normalizedWinnerName =
            candidate.winnerSideName?.trim().toLowerCase() ?? ''
          const hasWinnerMatch =
            candidate.battleOutcomeKind === 'DRAW' ||
            parentSides.some(
              (sideRef) =>
                (candidate.winnerSideId && sideRef.id === candidate.winnerSideId) ||
                (normalizedWinnerName.length > 0 &&
                  sideRef.name.trim().toLowerCase() === normalizedWinnerName),
            )
          if (hasWinnerMatch) {
            const childSidesPayload: EventSideInput[] = parentSides.map(
              (sideRef) => {
                const isWinner =
                  (candidate.winnerSideId != null &&
                    sideRef.id === candidate.winnerSideId) ||
                  (normalizedWinnerName.length > 0 &&
                    sideRef.name.trim().toLowerCase() === normalizedWinnerName)
                return {
                  name: sideRef.name,
                  level: 'COALITION',
                  color: sideRef.color ?? null,
                  parentSideId: sideRef.id,
                  outcome:
                    candidate.battleOutcomeKind === 'DRAW'
                      ? 'DRAW'
                      : isWinner
                        ? 'VICTORY'
                        : 'DEFEAT',
                }
              },
            )
            try {
              await syncEventSides(created.id, childSidesPayload)
            } catch {
              // 진영 결과 동기화 실패 시에도 하위 사건 본문 등록은 유지
            }
          }
        }

        if (candidate.matchedPhaseId) {
          try {
            await updateEvent(created.id, {
              phaseId: candidate.matchedPhaseId,
            } as UpdateEventDto)
          } catch {
            // 날짜 기반 자동 배정이 기본 작동하므로 phaseId 수동 고정 실패는 무시
          }
        }
      }

      invalidateEventQueries(queryClient, { eventId })
      notify.success(`하위 사건 ${createdCount}건을 등록했습니다`)
      onCreated?.()
      onClose()
    } catch (err) {
      if (createdCount > 0) {
        invalidateEventQueries(queryClient, { eventId })
      }
      notify.error(
        err instanceof Error
          ? `일괄 등록 중 오류가 발생했습니다 (${createdCount}건 완료): ${err.message}`
          : '하위 사건 일괄 등록 중 오류가 발생했습니다.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Panel role="region" aria-label="AI 하위 사건 추천">
      <HeadRow>
        <HeadTitle>
          AI 하위 사건 추천
          {!loading && suggestions.length > 0 && (
            <CountText>{suggestions.length}건</CountText>
          )}
        </HeadTitle>
        <HeadTools>
          {!loading && suggestions.length > 0 && (
            <QuietAction
              type="button"
              disabled={submitting}
              onClick={toggleAll}
            >
              {allSelected ? '전체 해제' : '전체 선택'}
            </QuietAction>
          )}
          <QuietAction
            type="button"
            disabled={loading || submitting}
            onClick={() => void loadSuggestions()}
            title="다시 추천받기"
          >
            <FiRefreshCw aria-hidden="true" />
            <span>다시 추천</span>
          </QuietAction>
          <CloseBtn
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="AI 하위 사건 추천 닫기"
          >
            <FiX aria-hidden="true" />
          </CloseBtn>
        </HeadTools>
      </HeadRow>

      {loading ? (
        <StatusRow>
          ‘{eventTitle}’에서 아직 등록되지 않은 주요 하위 사건을 찾고 있습니다…
        </StatusRow>
      ) : suggestions.length === 0 ? (
        <StatusRow>
          {errorMessage ?? '추천할 하위 사건이 없습니다.'}
        </StatusRow>
      ) : (
        <>
          <ItemList>
            {suggestions.map((item, idx) => {
              const checked = selectedIndices.has(idx)
              const dateText = formatSuggestedSpan(item)
              const typeText = isEventTypeKey(item.eventType)
                ? eventTypeLabel(item.eventType)
                : null
              const phaseNum = item.matchedPhaseId
                ? (chapterIndexById.get(item.matchedPhaseId) ?? null)
                : null
              const outcomeText =
                item.battleOutcomeKind === 'SIDE_VICTORY' && item.winnerSideName
                  ? `✓ ${item.winnerSideName} 승`
                  : item.battleOutcomeKind === 'DRAW'
                    ? '무승부'
                    : null
              const hasCoordinates =
                item.locationLatitude != null && item.locationLongitude != null

              return (
                <ItemRow key={`${item.title}-${idx}`}>
                  <ItemLabel>
                    <Checkbox
                      type="checkbox"
                      checked={checked}
                      disabled={submitting}
                      onChange={() => toggleIndex(idx)}
                    />
                    <ItemContent>
                      <ItemTop>
                        {dateText && <DateSpan>{dateText}</DateSpan>}
                        <TitleSpan>{item.title}</TitleSpan>
                        {(typeText || phaseNum != null || item.location) && (
                          <MetaSpan>
                            {[
                              typeText,
                              phaseNum != null ? `${phaseNum}국면` : null,
                              item.location
                                ? `${hasCoordinates ? '📍 ' : ''}${item.location}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </MetaSpan>
                        )}
                        {outcomeText && (
                          <OutcomeBadge $draw={item.battleOutcomeKind === 'DRAW'}>
                            {outcomeText}
                          </OutcomeBadge>
                        )}
                      </ItemTop>
                      {item.summary && (
                        <SummaryText $clamped={!openedIndices.has(idx)}>
                          {item.summary}
                        </SummaryText>
                      )}
                      {(item.summary?.length ?? 0) > LONG_SUMMARY_CHARS && (
                        <MoreButton
                          type="button"
                          aria-expanded={openedIndices.has(idx)}
                          onClick={() => toggleOpened(idx)}
                        >
                          {openedIndices.has(idx) ? '접기' : '더 읽기'}
                        </MoreButton>
                      )}
                    </ItemContent>
                  </ItemLabel>
                </ItemRow>
              )
            })}
          </ItemList>

          <FootRow>
            <FootHint>
              {inheritedCountries.length > 0
                ? `상위 참여국 ${inheritedCountries.length}개국이 함께 연결됩니다`
                : '이미 등록된 하위 사건은 제외되었습니다'}
            </FootHint>
            <FootActions>
              <CancelBtn
                type="button"
                disabled={submitting}
                onClick={onClose}
              >
                취소
              </CancelBtn>
              <SubmitBtn
                type="button"
                disabled={submitting || selectedIndices.size === 0}
                onClick={() => void handleBatchCreate()}
              >
                {submitting
                  ? '등록 중…'
                  : `선택한 ${selectedIndices.size}건 일괄 등록`}
              </SubmitBtn>
            </FootActions>
          </FootRow>
        </>
      )}
    </Panel>
  )
}

/* ───────────────────────── Minimal Flat Styles ───────────────────────── */

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  margin: 4px 0 14px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerSurface(theme.mode)};
`

const HeadRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const HeadTitle = styled.div`
  display: inline-flex;
  align-items: baseline;
  gap: 7px;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CountText = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
`

const HeadTools = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const QuietAction = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
  cursor: pointer;
  transition:
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  svg {
    width: 12px;
    height: 12px;
  }

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
`

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const StatusRow = styled.div`
  padding: 18px 14px;
  font-size: 13px;
  color: ${metaText};
`

const ItemList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`

const ItemRow = styled.li`
  & + & {
    border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

const ItemLabel = styled.label`
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  column-gap: 10px;
  align-items: start;
  padding: 10px 14px;
  cursor: pointer;
  transition: background ${MOTION.fast} ease;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const Checkbox = styled.input`
  width: 15px;
  height: 15px;
  margin: 2px 0 0;
  accent-color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;
`

const ItemContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const ItemTop = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 3px 8px;
`

const DateSpan = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
`

const TitleSpan = styled.span`
  font-size: 13.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const MetaSpan = styled.span`
  font-size: 11.5px;
  color: ${metaText};
`

const OutcomeBadge = styled.span<{ $draw?: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme, $draw }) =>
    $draw ? theme.colors.text.secondary : ledgerAccent(theme.mode)};
`

const SummaryText = styled.p<{ $clamped: boolean }>`
  ${({ $clamped }) =>
    $clamped &&
    `display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;`}
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const MoreButton = styled.button`
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const FootRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const FootHint = styled.span`
  font-size: 12px;
  color: ${metaText};
`

const FootActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
`

const CancelBtn = styled.button`
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-radius: ${RADIUS.SM};
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SubmitBtn = styled.button`
  min-height: 32px;
  padding: 0 14px;
  border: none;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => ledgerBackground(theme.mode)};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
