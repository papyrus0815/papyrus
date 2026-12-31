import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiPlus, FiRefreshCw, FiX } from 'react-icons/fi'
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
import { confirm } from '@/shared/ui/confirm-dialog'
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

/** 누가 이겼나 — 진영 이름 뒤의 괄호(나라 목록)는 길어서 뺀다 */
function formatOutcome(item: SuggestedChildEvent): string | null {
  if (item.battleOutcomeKind === 'DRAW') return '무승부'
  if (item.battleOutcomeKind !== 'SIDE_VICTORY') return null
  const winner = item.winnerSideName?.replace(/\s*\([^)]*\)\s*$/, '').trim()
  return winner ? `${winner} 승리` : null
}

interface SuggestionRow {
  key: string
  candidate: SuggestedChildEvent
  picked: boolean
  /** 웹 자료를 참고해 쓴 것인가 */
  isGrounded: boolean
  /** 개요를 펼쳐 읽는 중 */
  opened: boolean
  /** 이름과 개요를 고치는 중 */
  editing: boolean
  error: string | null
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
  const [loadingMore, setLoadingMore] = useState(false)
  const [rows, setRows] = useState<SuggestionRow[]>([])
  const [sources, setSources] = useState<Array<{ title: string; uri: string }>>(
    [],
  )
  // 다시 부르면 앞서 떠난 요청의 답은 버린다
  const requestRef = useRef(0)

  const chapterIndexById = useMemo(() => {
    const map = new Map<string, number>()
    chapters.forEach((chapterItem, idx) => {
      map.set(chapterItem.id, idx + 1)
    })
    return map
  }, [chapters])

  /** shownTitles가 있으면 이미 나온 것은 그대로 두고 새 사건만 뒤에 붙인다 */
  const loadSuggestions = useCallback(
    async (shownTitles: string[] = []) => {
      const isMore = shownTitles.length > 0
      const requestId = requestRef.current + 1
      requestRef.current = requestId
      setErrorMessage(null)
      if (isMore) setLoadingMore(true)
      else setLoading(true)
      try {
        const response = await assistEventCollectionPlan({
          eventId,
          mode: 'children',
          ...(isMore ? { excludeTitles: shownTitles } : {}),
        })
        if (requestRef.current !== requestId) return
        const found = response.suggestedChildEvents.map((candidate, idx) => ({
          key: `${requestId}-${idx}`,
          candidate,
          picked: true,
          isGrounded: (response.sources ?? []).length > 0,
          opened: false,
          editing: false,
          error: null,
        }))
        setRows((previous) => (isMore ? [...previous, ...found] : found))
        setSources((previous) => [
          ...(isMore ? previous : []),
          ...(response.sources ?? []),
        ])
        if (found.length === 0) {
          setErrorMessage(
            response.errorDetail ||
              '추가로 추천할 빠진 주요 하위 사건을 찾지 못했습니다.',
          )
        }
      } catch (err) {
        if (requestRef.current !== requestId) return
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'AI 하위 사건 추천을 불러오지 못했습니다.',
        )
      } finally {
        if (requestRef.current === requestId) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [eventId],
  )

  useEffect(() => {
    void loadSuggestions()
    return () => {
      requestRef.current += 1
    }
  }, [loadSuggestions])

  const patchRow = (key: string, patch: Partial<SuggestionRow>) =>
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )

  const pickedRows = rows.filter((row) => row.picked)
  const allSelected = rows.length > 0 && pickedRows.length === rows.length
  const hasBlankTitle = pickedRows.some((row) => !row.candidate.title.trim())
  const uncheckedCount = rows.filter((row) => !row.isGrounded).length
  const sourceLinks = sources.filter(
    (source, idx) =>
      sources.findIndex((other) => other.title === source.title) === idx,
  )

  const toggleAll = () =>
    setRows((previous) =>
      previous.map((row) => ({ ...row, picked: !allSelected })),
    )

  const handleBatchCreate = async () => {
    if (submitting || loadingMore || pickedRows.length === 0 || hasBlankTitle) {
      return
    }
    const isConfirmed = await confirm({
      title: `하위 사건 ${pickedRows.length}건을 등록할까요?`,
      message: pickedRows.map((row) => row.candidate.title.trim()).join(' · '),
      confirmLabel: '등록',
    })
    if (!isConfirmed) return
    setSubmitting(true)
    const createdKeys = new Set<string>()
    const failures = new Map<string, string>()
    // 이름이 겹치는 한 건 때문에 나머지가 멈추지 않도록 한 건씩 따로 등록한다
    for (const row of pickedRows) {
      const { candidate } = row
      try {
        const startPoint = buildIsoPoint(
          candidate.startEra,
          candidate.startYear,
          candidate.startMonth,
          candidate.startDay,
        )
        if (!startPoint) throw new Error('날짜를 알 수 없어 등록하지 못했습니다')

        const endPoint = buildIsoPoint(
          candidate.endEra,
          candidate.endYear,
          candidate.endMonth,
          candidate.endDay,
        )
        const resolvedType = isEventTypeKey(candidate.eventType)
          ? candidate.eventType
          : undefined
        // 정치 묶음 안의 전투처럼 싸움이 분명한 사건은 군사로 넣는다
        const isFighting =
          resolvedType === 'BATTLE' ||
          resolvedType === 'WAR' ||
          resolvedType === 'MOBILIZATION'
        const resolvedDomain = isFighting
          ? 'MILITARY'
          : isEventDomainKey(domain)
          ? domain
          : ((resolvedType ? defaultDomainForType(resolvedType) : null) ??
            'MILITARY')

        const hasValidCoordinates =
          typeof candidate.locationLatitude === 'number' &&
          typeof candidate.locationLongitude === 'number' &&
          Number.isFinite(candidate.locationLatitude) &&
          Number.isFinite(candidate.locationLongitude)

        const createPayload: CreateEventDto = {
          title: candidate.title.trim(),
          ...(candidate.summary?.trim()
            ? { description: candidate.summary.trim() }
            : {}),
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
        createdKeys.add(row.key)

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
      } catch (err) {
        const message = err instanceof Error ? err.message : ''
        failures.set(
          row.key,
          /already exists/i.test(message)
            ? '같은 이름의 사건이 이미 있습니다. 이름을 고쳐 다시 등록해 주세요.'
            : message || '등록하지 못했습니다.',
        )
      }
    }
    setSubmitting(false)

    if (createdKeys.size > 0) {
      invalidateEventQueries(queryClient, { eventId })
      notify.success(`하위 사건 ${createdKeys.size}건을 등록했습니다`)
      onCreated?.()
    }
    if (failures.size === 0) {
      onClose()
      return
    }
    notify.error(`${failures.size}건은 등록하지 못했습니다`)
    setRows((previous) =>
      previous
        .filter((row) => !createdKeys.has(row.key))
        .map((row) => {
          const error = failures.get(row.key)
          return error ? { ...row, picked: false, editing: true, error } : row
        }),
    )
  }

  return (
    <Panel role="region" aria-label="AI 하위 사건 추천">
      <HeadRow>
        <HeadTitle>
          AI 하위 사건 추천
          {!loading && rows.length > 0 && (
            <CountText>{rows.length}건</CountText>
          )}
        </HeadTitle>
        <HeadTools>
          {!loading && rows.length > 0 && (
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
            disabled={loading || loadingMore || submitting}
            onClick={() =>
              void loadSuggestions(rows.map((row) => row.candidate.title))
            }
          >
            {rows.length > 0 ? (
              <FiPlus aria-hidden="true" />
            ) : (
              <FiRefreshCw aria-hidden="true" />
            )}
            <span>
              {loadingMore
                ? '더 찾는 중…'
                : rows.length > 0
                  ? '더 찾기'
                  : '다시 찾기'}
            </span>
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
      ) : rows.length === 0 ? (
        <StatusRow>
          {errorMessage ?? '추천할 하위 사건이 없습니다.'}
        </StatusRow>
      ) : (
        <>
          <ItemList>
            {rows.map((row) => {
              const item = row.candidate
              const phaseNum = item.matchedPhaseId
                ? (chapterIndexById.get(item.matchedPhaseId) ?? null)
                : null
              const metaLine = [
                formatSuggestedSpan(item),
                isEventTypeKey(item.eventType)
                  ? eventTypeLabel(item.eventType)
                  : null,
                phaseNum != null ? `${phaseNum}국면` : null,
                item.location,
                formatOutcome(item),
              ]
                .filter(Boolean)
                .join(' · ')
              const isLong = (item.summary?.length ?? 0) > LONG_SUMMARY_CHARS

              return (
                <ItemRow key={row.key} $picked={row.picked}>
                  <ItemLabel>
                    <Checkbox
                      type="checkbox"
                      aria-label={item.title}
                      checked={row.picked}
                      disabled={submitting}
                      onChange={() => patchRow(row.key, { picked: !row.picked })}
                    />
                    <ItemContent>
                      {metaLine && <MetaSpan>{metaLine}</MetaSpan>}
                      {!row.editing && <TitleSpan>{item.title}</TitleSpan>}
                      {item.summary && !row.editing && (
                        <SummaryText $clamped={isLong && !row.opened}>
                          {item.summary}
                        </SummaryText>
                      )}
                    </ItemContent>
                  </ItemLabel>
                  <ItemExtra>
                    {row.editing && (
                      <>
                        <TitleInput
                          aria-label="사건 이름"
                          placeholder="사건 이름"
                          value={item.title}
                          disabled={submitting}
                          onChange={(changeEvent) =>
                            patchRow(row.key, {
                              candidate: {
                                ...item,
                                title: changeEvent.target.value,
                              },
                              error: null,
                              // 등록하지 못한 것은 이름을 고치면 다시 고른다
                              picked: row.error ? true : row.picked,
                            })
                          }
                        />
                        <SummaryInput
                          aria-label="개요"
                          placeholder="무슨 일이 있었나요"
                          rows={7}
                          value={item.summary ?? ''}
                          disabled={submitting}
                          onChange={(changeEvent) =>
                            patchRow(row.key, {
                              candidate: {
                                ...item,
                                summary: changeEvent.target.value,
                              },
                            })
                          }
                        />
                      </>
                    )}
                    {row.error && <ErrorText role="alert">{row.error}</ErrorText>}
                    <ItemTools>
                      {isLong && !row.editing && (
                        <MoreButton
                          type="button"
                          aria-expanded={row.opened}
                          onClick={() =>
                            patchRow(row.key, { opened: !row.opened })
                          }
                        >
                          {row.opened ? '접기' : '더 읽기'}
                        </MoreButton>
                      )}
                      <MoreButton
                        type="button"
                        disabled={
                          submitting || (row.editing && !item.title.trim())
                        }
                        onClick={() =>
                          patchRow(row.key, {
                            editing: !row.editing,
                            opened: true,
                          })
                        }
                      >
                        {row.editing ? '다 고쳤어요' : '고쳐 쓰기'}
                      </MoreButton>
                    </ItemTools>
                  </ItemExtra>
                </ItemRow>
              )
            })}
          </ItemList>

          <SourceRow>
            {errorMessage && <span>{errorMessage}</span>}
            {sourceLinks.length > 0 && (
              <span>
                참고한 웹 자료:{' '}
                {sourceLinks.map((source, idx) => (
                  <span key={source.uri}>
                    {idx > 0 && ', '}
                    <a href={source.uri} target="_blank" rel="noreferrer">
                      {source.title}
                    </a>
                  </span>
                ))}
              </span>
            )}
            {uncheckedCount > 0 && (
              <span>
                {sourceLinks.length > 0 ? `${uncheckedCount}건은 ` : ''}웹에서
                확인하지 못한 내용입니다. 등록하기 전에 한번 읽어 보세요.
              </span>
            )}
          </SourceRow>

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
                disabled={
                  submitting ||
                  loadingMore ||
                  pickedRows.length === 0 ||
                  hasBlankTitle
                }
                onClick={() => void handleBatchCreate()}
              >
                {submitting
                  ? '등록 중…'
                  : `선택한 ${pickedRows.length}건 일괄 등록`}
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

const ItemRow = styled.li<{ $picked: boolean }>`
  padding: 14px;
  opacity: ${({ $picked }) => ($picked ? 1 : 0.6)};

  & + & {
    border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

const ItemLabel = styled.label`
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  column-gap: 10px;
  align-items: start;
  cursor: pointer;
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

const TitleSpan = styled.span`
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const MetaSpan = styled.span`
  font-size: 12.5px;
  color: ${metaText};
`

const SummaryText = styled.p<{ $clamped: boolean }>`
  ${({ $clamped }) =>
    $clamped &&
    `display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;`}
  margin: 5px 0 0;
  max-width: 68ch;
  font-size: 13.5px;
  line-height: 1.65;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ItemExtra = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 68ch;
  margin: 6px 0 0 28px;
`

const ItemTools = styled.div`
  display: flex;
  gap: 16px;
`

const TitleInput = styled.input`
  padding: 4px 0 6px;
  border: 0;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};

  &:focus-visible {
    outline: none;
    border-bottom-color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SummaryInput = styled.textarea`
  padding: 4px 0;
  border: 0;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  resize: vertical;
  font: inherit;
  font-size: 13.5px;
  line-height: 1.65;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.primary};

  &:focus-visible {
    outline: none;
    border-bottom-color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ErrorText = styled.p`
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SourceRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 12px;
  color: ${metaText};

  a {
    color: inherit;
    text-underline-offset: 2px;
  }
`

const MoreButton = styled.button`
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
