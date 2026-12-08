/**
 * 가이드라인이 꽂혔을 때 그 시점의 행별 재임자를 한 카드 리스트로 보여주는 우측 패널.
 * 페이지 본질 가치(같은 시점에 누가 있었나) 를 한눈에 전달하기 위한 컴포넌트.
 */
import { domainLabel } from '@/entities/event/model/event-domain'
import {
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerHairline,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { FiX } from 'react-icons/fi'
import { Link } from 'react-router'
import styled, { useTheme } from 'styled-components'

import {
  PERSON_RECORD_KIND_COLOR,
  PERSON_RECORD_KIND_LABEL,
  type PersonRecordItem,
} from '@/shared/api/person-records'
import {
  centuryYearRange,
  getCentury,
  parseIsoDateParts,
} from '@/shared/lib/iso-date'

import { sortSegmentsChronologically } from '../lib/sort-segments'
import type { TenureBar } from '../lib/normalize-tenures'
import { pickContemporary } from '../lib/pick-contemporary'
import { CATEGORY_TOKENS } from '../lib/category-tokens'
import { eventToneFor } from '../lib/event-color'
import type { PinnedRow } from '../model/types'
import type { RowTenuresResult } from '../api/use-all-rows-tenures'
import {
  useContemporaryEvents,
  type ContemporaryEvent,
} from '../api/use-contemporary-events'
import {
  PERSON_RECORDS_MAX_IDS,
  useContemporaryPersonRecords,
} from '../api/use-contemporary-person-records'

interface Props {
  highlightYear: number
  rows: PinnedRow[]
  rowsTenures: RowTenuresResult[]
  onClose: () => void
  /** 막대 클릭 시 인물 상세로 이동 — 페이지가 핸들러 제공 */
  onSelectPerson?: (personId: string) => void
  /** 사건 클릭 시 사건 상세로 이동 — 페이지가 핸들러 제공 */
  onSelectEvent?: (eventId: string) => void
}

function formatYear(y: number): string {
  return y < 0 ? `BC ${Math.abs(y)}` : String(y)
}

function calendarYearSpan(fromYear: number, toYear: number): number {
  if (fromYear < 0 && toYear > 0) return toYear - fromYear - 1
  return toYear - fromYear
}

function computeReignProgress(bar: TenureBar, highlightYear: number): {
  prefix: string
  elapsedYears: number
  totalLabel: string
  periodText: string
  pct: number
} | null {
  const startYear =
    parseIsoDateParts(bar.startDate)?.year ?? Math.floor(bar.startJulian)
  if (!Number.isFinite(startYear)) return null

  const endYear = bar.endDate
    ? (parseIsoDateParts(bar.endDate)?.year ??
      (bar.endJulian != null ? Math.floor(bar.endJulian) : null))
    : null
  const prefix =
    bar.isMonarchical || bar.positionCategory === 'MONARCH' ? '재위' : '재임'

  if (endYear != null && Number.isFinite(endYear)) {
    const totalYears = Math.max(1, calendarYearSpan(startYear, endYear))
    const elapsedYears = Math.max(
      1,
      Math.min(totalYears, calendarYearSpan(startYear, highlightYear) + 1),
    )
    const pct = Math.max(
      6,
      Math.min(100, Math.round((elapsedYears / totalYears) * 100)),
    )
    const periodText =
      startYear === endYear
        ? `${formatYear(startYear)}년`
        : `${formatYear(startYear)} ~ ${formatYear(endYear)}`
    return {
      prefix,
      elapsedYears,
      totalLabel: `총 ${totalYears}년`,
      periodText,
      pct,
    }
  }

  const currentYear = Math.max(highlightYear, new Date().getFullYear())
  const totalSoFar = Math.max(1, calendarYearSpan(startYear, currentYear) + 1)
  const elapsedYears = Math.max(
    1,
    calendarYearSpan(startYear, highlightYear) + 1,
  )
  const pct = Math.max(
    8,
    Math.min(100, Math.round((elapsedYears / totalSoFar) * 100)),
  )
  return {
    prefix,
    elapsedYears,
    totalLabel: '현직',
    periodText: `${formatYear(startYear)} ~ 현직`,
    pct,
  }
}

function categoryLabel(c: TenureBar['positionCategory']): string {
  // 동시대 패널은 '군주·왕족' 대신 짧은 '군주' 사용 — 토큰 라벨 첫 단어만
  if (c === 'MONARCH') return '군주'
  return CATEGORY_TOKENS[c].label
}

type SortMode = 'pin' | 'count' | 'name'

export function ContemporaryPanel({
  highlightYear,
  rows,
  rowsTenures,
  onClose,
  onSelectPerson,
  onSelectEvent,
}: Props) {
  const theme = useTheme()
  const isDark = theme?.mode === 'dark'
  const { events: yearEvents, isLoading: eventsLoading } = useContemporaryEvents(
    rows,
    highlightYear,
  )
  const [sortMode, setSortMode] = useState<SortMode>('pin')
  const rawEntries = useMemo(
    () => pickContemporary(rows, rowsTenures, highlightYear),
    [rows, rowsTenures, highlightYear],
  )
  const entries = useMemo(() => {
    if (sortMode === 'pin') return rawEntries
    const arr = rawEntries.slice()
    if (sortMode === 'count') {
      arr.sort((a, b) => b.bars.length - a.bars.length)
    } else if (sortMode === 'name') {
      arr.sort((a, b) => a.rowLabel.localeCompare(b.rowLabel, 'ko'))
    }
    return arr
  }, [rawEntries, sortMode])
  const totalBars = entries.reduce((acc, e) => acc + e.bars.length, 0)

  // 패널에 표시된 수장 personId — "그 해 한 일" 배치 조회·인물 축 비교 링크 공용
  const headPersonIds = useMemo(() => {
    const seen = new Set<string>()
    const ids: string[] = []
    for (const entry of rawEntries) {
      for (const bar of entry.bars) {
        if (bar.personId && !seen.has(bar.personId)) {
          seen.add(bar.personId)
          ids.push(bar.personId)
        }
      }
    }
    return ids
  }, [rawEntries])

  const {
    recordsByPerson,
    requestedIds,
    omittedCount,
    isLoading: recordsLoading,
  } = useContemporaryPersonRecords(headPersonIds, highlightYear)
  const requestedIdSet = useMemo(() => new Set(requestedIds), [requestedIds])

  // 인물 축 비교 링크 — 가이드라인 연도가 속한 세기 범위(toYear 배타), URL 계약 고정
  const compareRecordsUrl = useMemo(() => {
    const { fromYear, toYear } = centuryYearRange(getCentury(highlightYear))
    const ids = headPersonIds.slice(0, PERSON_RECORDS_MAX_IDS).join(',')
    return `/persons-timeline?view=records&recordPersonIds=${ids}&fromYear=${fromYear}&toYear=${toYear}`
  }, [highlightYear, headPersonIds])

  return (
    <Wrap
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: 280, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
      data-print-hide
      aria-label="동시대 요약 패널"
    >
      <Header>
        <HeaderTitle>
          <YearChip>{formatYear(highlightYear)}</YearChip>
          <span>년 동시대</span>
        </HeaderTitle>
        <CloseBtn type="button" onClick={onClose} aria-label="패널 닫기 (ESC)">
          <FiX size={14} />
        </CloseBtn>
      </Header>
      <Hint>
        같은 시점에 활동한 인물들 — {entries.length}행 중{' '}
        <strong>{entries.filter((e) => e.bars.length > 0).length}곳</strong>에서{' '}
        <strong>{totalBars}명</strong>
      </Hint>
      <SortRow>
        <SortLabel>정렬</SortLabel>
        <SortBtn $active={sortMode === 'pin'} onClick={() => setSortMode('pin')}>
          핀 순
        </SortBtn>
        <SortBtn $active={sortMode === 'count'} onClick={() => setSortMode('count')}>
          인물 많은 순
        </SortBtn>
        <SortBtn $active={sortMode === 'name'} onClick={() => setSortMode('name')}>
          가나다순
        </SortBtn>
      </SortRow>
      {headPersonIds.length > 0 && (
        <ScopeCaption>
          연보는 내 계정 기록만 표시
          {omittedCount > 0 &&
            ` · 기록 조회는 앞 ${PERSON_RECORDS_MAX_IDS}명만 (+${omittedCount}명 생략)`}
        </ScopeCaption>
      )}
      <List>
        {entries.length === 0 && (
          <EmptyHint>핀한 행이 없습니다</EmptyHint>
        )}
        {entries
          .filter((e) => e.bars.length > 0)
          .map((e) => (
            <Card key={e.rowId}>
              <CardHeader>
                {e.flagEmoji && <span>{e.flagEmoji}</span>}
                <CardTitle>{e.rowLabel || '미상 행'}</CardTitle>
              </CardHeader>
              <BarList>
                {e.bars.map((bar) => {
                  const clickable = onSelectPerson != null && bar.personId != null
                  const progress = computeReignProgress(bar, highlightYear)
                  return (
                    <BarItem
                      key={bar.id}
                      as={clickable ? 'button' : 'div'}
                      type={clickable ? 'button' : undefined}
                      $clickable={clickable}
                      onClick={
                        clickable
                          ? () => onSelectPerson!(bar.personId!)
                          : undefined
                      }
                    >
                      <BarSideAccent $category={bar.positionCategory} />
                      <BarMain>
                        <BarName>
                          {bar.regnalName ?? bar.personName ?? '미상'}
                          {bar.regnalName &&
                            bar.personName &&
                            bar.regnalName !== bar.personName && (
                              <BarNameSub> ({bar.personName})</BarNameSub>
                            )}
                        </BarName>
                        <BarMeta>
                          <CategoryBadge $category={bar.positionCategory}>
                            {categoryLabel(bar.positionCategory)}
                          </CategoryBadge>
                          {bar.positionTitle && bar.ordinal != null && (
                            <span>
                              {bar.ordinal}대 {bar.positionTitle}
                            </span>
                          )}
                          {bar.positionTitle && bar.ordinal == null && (
                            <span>{bar.positionTitle}</span>
                          )}
                        </BarMeta>
                        {progress && (
                          <ReignProgressBox>
                            <ReignProgressMeta>
                              <ReignProgressLabel>
                                {progress.prefix}{' '}
                                <strong>{progress.elapsedYears}년차</strong> /{' '}
                                {progress.totalLabel}
                              </ReignProgressLabel>
                              <ReignPeriodSpan>
                                {progress.periodText}
                              </ReignPeriodSpan>
                            </ReignProgressMeta>
                            <ReignProgressTrack aria-hidden="true">
                              <ReignProgressFill
                                $category={bar.positionCategory}
                                style={{ width: `${progress.pct}%` }}
                              />
                            </ReignProgressTrack>
                          </ReignProgressBox>
                        )}
                        {bar.personId && requestedIdSet.has(bar.personId) && (
                          <YearRecords
                            records={recordsByPerson.get(bar.personId)}
                            loading={recordsLoading}
                          />
                        )}
                      </BarMain>
                    </BarItem>
                  )
                })}
              </BarList>
            </Card>
          ))}
        {(() => {
          const empties = entries.filter((e) => e.bars.length === 0)
          if (empties.length === 0) return null
          return (
            <EmptyRowsSummary>
              <EmptyRowsLabel>이 시점 재임자 없음</EmptyRowsLabel>
              <EmptyRowsList>
                {empties.map((e) => (
                  <EmptyRowChip key={e.rowId}>
                    {e.flagEmoji && <span>{e.flagEmoji}</span>}
                    {e.rowLabel || '미상'}
                  </EmptyRowChip>
                ))}
              </EmptyRowsList>
            </EmptyRowsSummary>
          )
        })()}
        {headPersonIds.length > 0 && (
          <CompareLinkRow>
            <CompareLink to={compareRecordsUrl}>
              이 시점 인물 축으로 비교 →
            </CompareLink>
          </CompareLinkRow>
        )}
      </List>

      <EventsSection>
        <EventsHeader>
          <span>이 해의 사건</span>
          {yearEvents.length > 0 && <EventsCount>{yearEvents.length}</EventsCount>}
        </EventsHeader>
        {eventsLoading ? (
          <EventsEmpty>불러오는 중…</EventsEmpty>
        ) : yearEvents.length === 0 ? (
          <EventsEmpty>핀한 국가의 이 시점 사건이 없습니다</EventsEmpty>
        ) : (
          <EventsList>
            {yearEvents.map((ev) => {
              const tone = eventToneFor(ev.domain, isDark)
              const clickable = onSelectEvent != null
              return (
                <EventItem
                  key={ev.id}
                  as={clickable ? 'button' : 'div'}
                  type={clickable ? 'button' : undefined}
                  $clickable={clickable}
                  onClick={clickable ? () => onSelectEvent!(ev.id) : undefined}
                  style={{ borderLeftColor: tone.border }}
                >
                  <EventTitle>{ev.title}</EventTitle>
                  <EventMeta>
                    {ev.domain && (
                      <EventCatBadge
                        style={{ background: tone.background, color: tone.color }}
                      >
                        {domainLabel(ev.domain)}
                      </EventCatBadge>
                    )}
                    <EventYear>{formatEventYears(ev)}</EventYear>
                  </EventMeta>
                </EventItem>
              )
            })}
          </EventsList>
        )}
      </EventsSection>
    </Wrap>
  )
}

/** 단일 시점이면 연도 하나, 기간이면 "시작 ~ 끝" */
function formatEventYears(ev: ContemporaryEvent): string {
  if (ev.startYear === ev.endYear) return `${formatYear(ev.startYear)}년`
  return `${formatYear(ev.startYear)} ~ ${formatYear(ev.endYear)}`
}

/** 수장 한 명의 "그 해 한 일" — kind 칩 + 제목(+요약 1줄). 기록 없으면 미세 표기만 */
function YearRecords({
  records,
  loading,
}: {
  records: PersonRecordItem[] | undefined
  loading: boolean
}) {
  if (loading) return <RecordFaint>기록 불러오는 중…</RecordFaint>
  if (!records || records.length === 0) {
    return <RecordFaint>이 해 기록 없음</RecordFaint>
  }
  return (
    <RecordList>
      {records.map((record) => {
        const tone = PERSON_RECORD_KIND_COLOR[record.kind]
        return (
          <RecordRow key={`${record.kind}-${record.sourceId}`}>
            <RecordKindChip $base={tone.base} $soft={tone.soft}>
              {PERSON_RECORD_KIND_LABEL[record.kind]}
            </RecordKindChip>
            <RecordBody>
              <RecordTitle>{record.title}</RecordTitle>
              {record.summary && (
                <RecordSummary>{record.summary}</RecordSummary>
              )}
            </RecordBody>
          </RecordRow>
        )
      })}
    </RecordList>
  )
}

const Wrap = styled(motion.aside)`
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-left: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc'};
  overflow-y: auto;
  overflow-x: hidden;
  @media (max-width: 700px) {
    position: absolute !important;
    right: 0;
    top: 0;
    bottom: 0;
    width: min(280px, 80vw) !important;
    z-index: 6;
    box-shadow: -8px 0 20px rgba(0, 0, 0, 0.15);
  }
`

const Header = styled.div`
  min-height: 38px;
  padding: 8px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  position: sticky;
  top: 0;
  z-index: 1;
`

const HeaderTitle = styled.h3`
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const YearChip = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 4px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.12)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`

const CloseBtn = styled.button`
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Hint = styled.div`
  padding: 10px 16px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const SortRow = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-wrap: wrap;
`

const SortLabel = styled.span`
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-right: 4px;
`

const SortBtn = styled.button<{ $active: boolean }>`
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.border.dark : theme.colors.border.light};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.activeLight : theme.colors.background.primary};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  padding: 3px 8px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const List = styled.div`
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const EmptyHint = styled.p`
  margin: 0;
  padding: 16px;
  font-size: 12px;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Card = styled.div`
  background: ${({ theme }) => theme.colors.background.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  padding: 10px 12px;
`

const CardHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
`

const CardTitle = styled.div`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const EmptyRowsSummary = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px dashed ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.primary};
`

const EmptyRowsLabel = styled.div`
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EmptyRowsList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`

const EmptyRowChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 4px;
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.text.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
`

const BarList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const BarItem = styled.li<{ $clickable: boolean }>`
  display: flex;
  align-items: stretch;
  gap: 8px;
  padding: 4px 6px;
  margin: 0 -6px;
  border: none;
  background: transparent;
  border-radius: 6px;
  text-align: left;
  width: calc(100% + 12px);
  font: inherit;
  color: inherit;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  transition: background 0.15s;
  &:hover {
    background: ${({ $clickable, theme }) =>
      $clickable ? theme.colors.hover : 'transparent'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }
`

const BarSideAccent = styled.span<{ $category: TenureBar['positionCategory'] }>`
  flex-shrink: 0;
  width: 3px;
  border-radius: 2px;
  background: ${({ $category, theme }) =>
    CATEGORY_TOKENS[$category].bar[theme.mode === 'dark' ? 'dark' : 'light'].border};
`

const BarMain = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const BarName = styled.div`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const BarNameSub = styled.span`
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const BarMeta = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
  align-items: center;
`

const ReignProgressBox = styled.span`
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 3px;
`

const ReignProgressMeta = styled.span`
  ${DIGIT_DISPLAY}
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  font-size: 10px;
  line-height: 1.3;
`

const ReignProgressLabel = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 500;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const ReignPeriodSpan = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-weight: 500;
  white-space: nowrap;
`

const ReignProgressTrack = styled.span`
  display: block;
  width: 100%;
  height: 5px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) =>
    ledgerSubtleFill(theme.mode === 'dark' ? 'dark' : 'light')};
  border: 1px solid
    ${({ theme }) => ledgerHairline(theme.mode === 'dark' ? 'dark' : 'light')};
  overflow: hidden;
  box-shadow: none;
`

const ReignProgressFill = styled.span<{
  $category: TenureBar['positionCategory']
}>`
  display: block;
  height: 100%;
  border-radius: ${RADIUS.PILL};
  background: ${({ $category, theme }) =>
    CATEGORY_TOKENS[$category].bar[theme.mode === 'dark' ? 'dark' : 'light']
      .border};
  transition: width ${MOTION.normal} ease;
`

/* ── 그 해 한 일 (통합 기록) ─────────────────────────────────── */

const ScopeCaption = styled.div`
  padding: 0 16px 8px;
  font-size: 10px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RecordFaint = styled.span`
  font-size: 10px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.75;
`

const RecordList = styled.span`
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 2px;
`

const RecordRow = styled.span`
  display: flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
`

const RecordKindChip = styled.span<{ $base: string; $soft: string }>`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 700;
  line-height: 15px;
  letter-spacing: 0.02em;
  background: ${({ $soft }) => $soft};
  color: ${({ $base }) => $base};
`

const RecordBody = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
`

const RecordTitle = styled.span`
  font-size: 11px;
  font-weight: 600;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RecordSummary = styled.span`
  font-size: 10px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const CompareLinkRow = styled.div`
  display: flex;
  justify-content: flex-end;
  padding: 2px 2px 0;
`

const CompareLink = styled(Link)`
  font-size: 11px;
  font-weight: 600;
  text-decoration: none;
  color: ${({ theme }) => theme.colors.primary};
  border-radius: 4px;
  &:hover {
    text-decoration: underline;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }
`

const CategoryBadge = styled.span<{ $category: TenureBar['positionCategory'] }>`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  background: ${({ $category, theme }) =>
    CATEGORY_TOKENS[$category].chip[theme.mode === 'dark' ? 'dark' : 'light'].background};
  color: ${({ $category, theme }) =>
    CATEGORY_TOKENS[$category].chip[theme.mode === 'dark' ? 'dark' : 'light'].color};
`

/* ── 이 해의 사건 섹션 ─────────────────────────────────────── */

const EventsSection = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const EventsHeader = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EventsCount = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 5px;
  border-radius: 4px;
  background: ${({ theme }) => theme.colors.activeLight};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`

const EventsEmpty = styled.p`
  margin: 0;
  padding: 4px 2px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EventsList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const EventItem = styled.li<{ $clickable: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 7px 9px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-left-width: 3px;
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.primary};
  text-align: left;
  font: inherit;
  color: inherit;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  transition: background 0.15s, border-color 0.15s;
  &:hover {
    background: ${({ $clickable, theme }) =>
      $clickable ? theme.colors.hover : theme.colors.background.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }
`

const EventTitle = styled.div`
  font-size: 12px;
  font-weight: 700;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

const EventMeta = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const EventCatBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
`

const EventYear = styled.span`
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`
