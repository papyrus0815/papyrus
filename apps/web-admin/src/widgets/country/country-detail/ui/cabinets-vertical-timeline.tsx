/**
 * 국가 상세 → 정부·행정 → 행정부·내각 「연표」 보기 — 세로 시간축 위에 행정부를 하나씩 꿴다.
 *
 *          │
 *   1885  (사진)  이토 히로부미           1885.12.22 – 1888.04.30     임명 → 사임
 *   제1대   │      1차 이토 내각            2년 4개월 ▬▬▬▬▬▬            취임 44세
 *          │
 *   1890 ──┼─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─   ← 십 년 눈금
 *          │
 *   1891  (사진)  마쓰카타 마사요시 …
 *          ┆
 *          ┆   (기록이 빈 세월만큼 축이 점선으로 길어진다)
 *
 * 예전엔 연도 · 작은 빈 원 · 사진이 따로 서고 맨 위에 열 머리까지 붙어 표처럼 읽혔고, 줄 간격이 늘 같아
 * 1901→1945의 44년 공백과 1898년 한 해 세 내각이 같은 걸음으로 지나갔다. 이제 사진이 곧 축 위 마디이고,
 * 십 년마다 축에 눈금이 서며, 두 행정부 사이에 빈 세월이 있으면 그만큼 축이 (점선으로) 늘어난다.
 * 정치체 전환 · 군주 교체 · 대수 공백은 행 사이 표지(MarkerRow)가 글자로 말한다.
 *
 * 폭에 따라:
 *   - 넓은 칸(≥830px): 본문이 세 칸 — 수반·내각 | 재임 기간(막대가 칸 폭을 다 씀) | 취임 → 퇴임 · 정당 · 나이.
 *   - 중간(640~830px): 수반·내각 | 기간 + 사실(위아래).
 *   - 좁은 칸: 모두 한 칸에 위아래로.
 * 목록에는 수정 단추를 두지 않는다 — 행을 누르면 상세, 수정은 상세에서.
 */
import React from 'react'

import { FiAward, FiFlag, FiGitBranch } from 'react-icons/fi'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  ledgerAccent,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
} from '@/entities/event/ui/ledger-tokens'

import type { CabinetListMarker } from './cabinets-section.helpers'

export interface CabinetVerticalTimelineRow {
  id: string
  personId: string | null
  personName: string
  posTitle: string
  /** '제1대' · '제3대 2기' */
  termLabel: string | null
  cabinetName: string | null
  regimeLabel?: string | null
  territoryLabel: string | null
  /** 취임일이 걸친 군주 재위 연호 한 줄 */
  reignEraLine: string | null
  thumbUrl: string | null
  /** 소속(국가·정체) 구분 색 — 사진 테·재임 막대 */
  ringColor: string | null
  /** 이 행 앞에 끼울 표지(정치체 전환 · 군주 교체 · 기록 공백) */
  markers?: CabinetListMarker[]
  /** 취임 방식 → 퇴임 사유 라벨 */
  transition: { appointment: string | null; endReason: string | null } | null
  partyLabel: string | null
  partyColor: string | null
  /** 부호 있는 취임 연도(BC 음수) */
  startSignedYear: number | null
  startYearLabel: string | null
  /** 취임·퇴임 시점을 소수 연도로(1885.97) — 축 눈금·빈 세월 간격. 퇴임 null = 진행 중 */
  startYearFrac?: number | null
  endYearFrac?: number | null
  range: string
  durationLabel: string | null
  durationDays: number | null
  ageAtStart: number | null
  /** 군주 재위 행(정부 수반이 없던 시대) — 나이 앞 낱말을 '취임' 대신 '즉위'로 */
  isReign?: boolean
  achievementCount: number
  isCurrent: boolean
  isDeleting: boolean
  ariaLabel: string
}

/** 두 날짜(부호 있는 ISO) 사이 대략 일수 — 막대·'N년 M개월'용(윤년 무시) */
export function approxDaysBetween(
  start: { signedYear: number; month: number; day: number },
  end: { signedYear: number; month: number; day: number },
): number {
  /* 서기 1년 바로 앞이 BC 1년 — 0년이 없으니 BC 쪽은 한 해 당긴다 */
  const toLinear = (parts: { signedYear: number; month: number; day: number }) =>
    (parts.signedYear < 0 ? parts.signedYear + 1 : parts.signedYear) * 365.25 +
    (parts.month - 1) * 30.44 +
    (parts.day - 1)
  return Math.max(0, Math.round(toLinear(end) - toLinear(start)))
}

export function formatTenureDuration(days: number): string {
  if (days < 31) return `${Math.max(1, days)}일`
  const totalMonths = Math.round(days / 30.44)
  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  if (years === 0) return `${months}개월`
  return months === 0 ? `${years}년` : `${years}년 ${months}개월`
}

/** 두 행 사이에 끼우는 축 — 빈 세월 간격과 지나간 눈금 연도 */
export interface TimelineInterval {
  /** 빈 세월만큼 더하는 축 길이(px) */
  spacerPx: number
  /** 기록이 빈 구간(1년 반 이상) — 축을 점선으로 */
  dashed: boolean
  /** 이 사이에 지나간 눈금 연도(표시 순서대로) */
  ticks: number[]
}

const EMPTY_INTERVAL: TimelineInterval = { spacerPx: 0, dashed: false, ticks: [] }

/** 눈금 간격 — 목록 전체 폭에 따라 10년 · 50년 · 100년 */
export function timelineTickStep(spanYears: number): number {
  if (spanYears <= 150) return 10
  if (spanYears <= 450) return 50
  return 100
}

/**
 * 행마다 '바로 앞 행과의 사이'를 계산한다(0번은 빈 값). 과거순·최신순 모두 — 표시 순서의 이웃끼리 본다.
 * 빈 세월 = 앞 행정부가 끝난 뒤 다음이 서기까지(최신순이면 거꾸로). 눈금 = 두 취임 연도 사이를 지나간 배수 연도.
 */
export function buildTimelineIntervals(
  rows: readonly Pick<CabinetVerticalTimelineRow, 'startYearFrac' | 'endYearFrac'>[],
  nowYear: number,
): TimelineInterval[] {
  const starts = rows.map((row) => row.startYearFrac).filter((year): year is number => year != null)
  if (starts.length < 2) return rows.map(() => EMPTY_INTERVAL)
  const step = timelineTickStep(Math.max(...starts) - Math.min(...starts))
  return rows.map((row, rowIndex) => {
    const prevRow = rowIndex > 0 ? rows[rowIndex - 1] : null
    if (!prevRow || prevRow.startYearFrac == null || row.startYearFrac == null) return EMPTY_INTERVAL
    const descending = row.startYearFrac < prevRow.startYearFrac
    const gapYears = descending
      ? prevRow.startYearFrac - (row.endYearFrac ?? nowYear)
      : row.startYearFrac - (prevRow.endYearFrac ?? nowYear)
    const low = Math.min(prevRow.startYearFrac, row.startYearFrac)
    const high = Math.max(prevRow.startYearFrac, row.startYearFrac)
    const ticks: number[] = []
    for (let tick = Math.floor(low / step) * step + step; tick <= high; tick += step) ticks.push(tick)
    if (descending) ticks.reverse()
    return {
      spacerPx: gapYears > 0.5 ? Math.min(56, Math.round(gapYears * 5)) : 0,
      dashed: gapYears >= 1.5,
      ticks,
    }
  })
}

function formatTickYear(year: number): string {
  return year < 0 ? `BC ${Math.abs(year)}` : String(year)
}

function currentYearFraction(): number {
  const today = new Date()
  return today.getFullYear() + today.getMonth() / 12 + (today.getDate() - 1) / 365.25
}

export function CabinetsVerticalTimeline({
  rows,
  hidePosTitle = false,
  onSelect,
}: {
  rows: CabinetVerticalTimelineRow[]
  /** 목록 전체가 같은 직함이라 요약 줄에 한 번 쓴 경우 — 행마다 직함을 빼낸다 */
  hidePosTitle?: boolean
  onSelect: (cabinetId: string) => void
}) {
  const maxDays = Math.max(1, ...rows.map((row) => row.durationDays ?? 0))
  const longestLabel = maxDays > 1 ? formatTenureDuration(maxDays) : null
  const intervals = buildTimelineIntervals(rows, currentYearFraction())

  /**
   * 같은 사람이 잇달아 맡은 행(요시다 3·4·5차)은 한 묶음 — 첫 행만 사진·이름, 다음 행들은 축 위 작은 마디와
   * '내각 이름 + 연임'만. 표지나 눈금이 끼면 묶음을 끊는다 — 그 아래 사진 없는 행은 누구 행인지 안 보인다.
   */
  /*
   * 체제는 바뀔 때만, 그것도 행 사이 표지로 — 예전엔 내각 이름 뒤에 붙어 '1차 야마가타 내각 · 대일본제국 헌법
   * 체제 (메이지 헌법 체제)'가 두 줄로 넘쳤고, 체제가 바뀐 시점이 사람 정보에 묻혀 시간축에서 안 보였다.
   */
  const regimeChangeLabels = rows.map((row, rowIndex) => {
    if (!row.regimeLabel) return null
    for (let prevIndex = rowIndex - 1; prevIndex >= 0; prevIndex -= 1) {
      const prevRegime = rows[prevIndex].regimeLabel
      if (prevRegime) return prevRegime === row.regimeLabel ? null : row.regimeLabel
    }
    return row.regimeLabel
  })

  /*
   * 같은 사람이 몇 번째로 맡았는지(시간순) — 이토 히로부미가 네 번 나와도 처음 보는 이름처럼 읽혔다.
   * 세는 범위는 한 정치체 안 — 스코틀랜드 제임스 6세와 잉글랜드 제임스 1세는 같은 사람이어도 다른 왕관이라
   * '2번째'라 하면 거짓말이 된다. 정치체는 표시 순서대로 마지막 'polity' 표지를 물려받는다.
   */
  const polityByRowId = new Map<string, string>()
  let carriedPolity = ''
  rows.forEach((row) => {
    const polityMarker = row.markers?.find((marker) => marker.kind === 'polity')
    if (polityMarker) carriedPolity = polityMarker.label
    polityByRowId.set(row.id, carriedPolity)
  })
  const tenureOrdinalById = new Map<string, number>()
  const tenureCountByKey = new Map<string, number>()
  ;[...rows]
    .filter((row) => row.personId)
    .sort((left, right) => (left.startYearFrac ?? 0) - (right.startYearFrac ?? 0))
    .forEach((row) => {
      const countKey = `${row.personId}|${polityByRowId.get(row.id) ?? ''}`
      const ordinal = (tenureCountByKey.get(countKey) ?? 0) + 1
      tenureCountByKey.set(countKey, ordinal)
      tenureOrdinalById.set(row.id, ordinal)
    })

  const continuesPrevious = (rowIndex: number): boolean => {
    if (rowIndex <= 0 || rowIndex >= rows.length) return false
    const row = rows[rowIndex]
    const prevRow = rows[rowIndex - 1]
    if (!row.personId || row.personId !== prevRow.personId) return false
    if ((row.markers?.length ?? 0) > 0 || regimeChangeLabels[rowIndex]) return false
    return intervals[rowIndex].ticks.length === 0 && intervals[rowIndex].spacerPx === 0
  }

  return (
    <TimelineList aria-label="역대 행정부 연표">
      {rows.map((row, rowIndex) => {
        const markers = row.markers ?? []
        const interval = intervals[rowIndex]
        const isFirst = rowIndex === 0
        const isLast = rowIndex === rows.length - 1

        const isContinuation = continuesPrevious(rowIndex)
        /* 바로 앞 행과 같은 해(1898년 세 내각)면 연도를 옅게 — 같은 숫자가 세 번 같은 무게로 서면 소음이다 */
        const sameYearAsPrevious =
          rowIndex > 0 &&
          row.startYearLabel != null &&
          row.startYearLabel === rows[rowIndex - 1].startYearLabel
        const barPct =
          row.durationDays != null ? Math.max(2, Math.round((row.durationDays / maxDays) * 100)) : 0
        const regimeChange = regimeChangeLabels[rowIndex]
        const tenureOrdinal = tenureOrdinalById.get(row.id) ?? 0
        /* 처음 맡은 행엔 붙이지 않는다 — '1번째'는 정보가 없고 다시 나온 이름에서만 쓸모가 있다 */
        const repeatsPerson = !isContinuation && tenureOrdinal >= 2
        const subParts = [
          isContinuation ? null : row.cabinetName,
          row.territoryLabel && row.territoryLabel !== row.regimeLabel ? row.territoryLabel : null,
        ].filter(Boolean)
        return (
          <React.Fragment key={row.id}>
            {/* 눈금이 끼면 눈금 줄이 빈 세월을 대신 늘린다 — 간격만 두면 위가 휑하고 눈금이 아래로 몰렸다 */}
            {interval.spacerPx > 0 && interval.ticks.length === 0 ? (
              <SpacerRow aria-hidden style={{ height: interval.spacerPx }}>
                <span />
                <Spine $dashed={interval.dashed} $from="top" $to="bottom" />
              </SpacerRow>
            ) : null}
            {interval.ticks.map((tick) => (
              <TickRow key={`tick-${tick}`} aria-hidden $major={tick % 100 === 0} $void={interval.dashed}>
                <span className="tick-year">{formatTickYear(tick)}</span>
                <Spine $dashed={interval.dashed} $from="top" $to="bottom">
                  <span className="tick-mark" />
                </Spine>
                <span className="tick-rule" />
              </TickRow>
            ))}
            {markers.map((marker) => (
              <MarkerRow key={marker.key} $kind={marker.kind}>
                <span aria-hidden />
                <Spine aria-hidden $dashed={marker.kind === 'gap'} $from="top" $to="bottom" />
                {marker.kind === 'gap' ? (
                  <span className="marker-text">
                    <strong>{marker.label}</strong>
                    {marker.detail ? <span className="detail">{marker.detail}</span> : null}
                  </span>
                ) : marker.kind === 'partition' ? (
                  <span className="marker-text">
                    <FiGitBranch aria-hidden size={12} />
                    <strong>{marker.label}</strong>
                    {marker.detail ? <span className="detail">{marker.detail}</span> : null}
                  </span>
                ) : marker.kind === 'polity' ? (
                  <span className="marker-text">
                    <FiFlag aria-hidden size={12} />
                    <strong>{marker.label}</strong>
                    {marker.reignLabel ? (
                      <span className="reign-inline">
                        <span className="detail">군주</span>
                        {marker.reignLabel}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="marker-text">
                    <span className="detail">군주</span>
                    <strong>{marker.label}</strong>
                  </span>
                )}
              </MarkerRow>
            ))}
            {regimeChange ? (
              <MarkerRow $kind="regime">
                <span aria-hidden />
                <Spine aria-hidden $from="top" $to="bottom">
                  <span className="regime-node" />
                </Spine>
                <span className="marker-text">
                  <span className="detail">체제</span>
                  <strong>{regimeChange}</strong>
                </span>
              </MarkerRow>
            ) : null}
            <TimelineRow>
              <YearCol $repeat={sameYearAsPrevious}>
                <span className="year">{row.startYearLabel ?? '—'}</span>
                {row.termLabel ? <span className="term">{row.termLabel}</span> : null}
              </YearCol>
              <Spine
                aria-hidden
                $from={
                  isFirst && markers.length === 0 && !regimeChange && interval.ticks.length === 0
                    ? 'node'
                    : 'top'
                }
                $to={isLast ? 'node' : 'bottom'}
              >
                {isContinuation ? (
                  <span className="minor-node" />
                ) : (
                  <SpineAvatar $ring={row.ringColor} $current={row.isCurrent} $empty={!row.thumbUrl}>
                    {row.thumbUrl ? (
                      <img src={row.thumbUrl} alt="" />
                    ) : (
                      <span className="initial">{row.personName.slice(0, 1) || '?'}</span>
                    )}
                  </SpineAvatar>
                )}
              </Spine>
              <Body>
                <MainBtn
                  type="button"
                  disabled={row.isDeleting}
                  aria-label={row.ariaLabel}
                  onClick={() => onSelect(row.id)}
                >
                  <IdentityStack>
                    {isContinuation ? (
                      <NameLine $continuation>
                        <strong>{row.cabinetName ?? row.personName}</strong>
                        <span className="again">연임</span>
                      </NameLine>
                    ) : (
                      <NameLine>
                        <strong>{row.personName}</strong>
                        {repeatsPerson ? (
                          <span className="nth" title={`이 정치체에서 이 사람의 ${tenureOrdinal}번째 ${row.isReign ? '재위' : '행정부'}`}>
                            {tenureOrdinal}번째
                          </span>
                        ) : null}
                        {hidePosTitle ? null : <span className="pos">{row.posTitle}</span>}
                      </NameLine>
                    )}
                    {subParts.length > 0 ? <SubLine>{subParts.join(' · ')}</SubLine> : null}
                    {row.reignEraLine ? <EraLine>{row.reignEraLine}</EraLine> : null}
                  </IdentityStack>
                  <PeriodStack>
                    <span className="range">{row.range}</span>
                    {row.durationLabel ? (
                      <span className="duration">
                        <span className="duration-text">{row.durationLabel}</span>
                        {barPct > 0 ? (
                          <DurationTrack
                            aria-hidden
                            title={
                              longestLabel
                                ? `재임 ${row.durationLabel} — 이 목록 최장(${longestLabel}) 대비`
                                : undefined
                            }
                          >
                            <span
                              style={{
                                width: `${Math.min(100, barPct)}%`,
                                background: row.ringColor ?? undefined,
                              }}
                            />
                          </DurationTrack>
                        ) : null}
                      </span>
                    ) : null}
                  </PeriodStack>
                  <FactsStack>
                    {row.transition ? (
                      <span
                        className="transition"
                        title={`취임 ${row.transition.appointment ?? '미상'} → 퇴임 ${row.transition.endReason ?? (row.isCurrent ? '현직' : '미상')}`}
                      >
                        {row.transition.appointment ?? '—'}
                        {row.transition.endReason ? (
                          <>
                            <span className="arrow" aria-hidden>
                              →
                            </span>
                            {row.transition.endReason}
                          </>
                        ) : null}
                      </span>
                    ) : null}
                    <span className="facts">
                      {row.partyLabel ? (
                        <span className="party" title={`정당 ${row.partyLabel}`}>
                          <span
                            className="party-dot"
                            aria-hidden
                            style={row.partyColor ? { background: row.partyColor } : undefined}
                          />
                          {row.partyLabel}
                        </span>
                      ) : null}
                      {row.ageAtStart != null ? (
                        <span>
                          {row.isReign ? '즉위' : '취임'} {row.ageAtStart}세
                        </span>
                      ) : null}
                      {row.achievementCount > 0 ? (
                        <span className="award">
                          <FiAward aria-hidden size={11} />
                          업적 {row.achievementCount}
                        </span>
                      ) : null}
                      {row.isCurrent ? <span className="current">현직</span> : null}
                    </span>
                  </FactsStack>
                </MainBtn>
              </Body>
            </TimelineRow>
          </React.Fragment>
        )
      })}
    </TimelineList>
  )
}

/* ───────────────────────── 조판 ───────────────────────── */

const YEAR_COL_PX = 60
/** 축 칸 — 사진(64px)이 축 위 마디로 선다. 사진이 이 연표의 주인공이라 이름보다 먼저 눈에 걸리게 크게 */
const SPINE_COL_PX = 80
const AVATAR_PX = 64
const AVATAR_NARROW_PX = 48
/** 마디(사진 가운데) 세로 위치 */
const NODE_TOP_PX = 42
const COLUMN_GAP_PX = 14
/** 이 폭(목록 칸)부터 본문을 가로 세 칸으로 펼친다 */
const WIDE_PX = 830
const ROW_GRID = `${YEAR_COL_PX}px ${SPINE_COL_PX}px minmax(0, 1fr)`
const ROW_GRID_NARROW = `46px ${AVATAR_NARROW_PX + 12}px minmax(0, 1fr)`

const TimelineList = styled.ol`
  container-type: inline-size;
  list-style: none;
  margin: 0;
  padding: 4px 0 8px;
`

const rowGrid = `
  display: grid;
  grid-template-columns: ${ROW_GRID};
  column-gap: ${COLUMN_GAP_PX}px;

  @container (max-width: 560px) {
    grid-template-columns: ${ROW_GRID_NARROW};
    column-gap: 10px;
  }
`

/**
 * 축 한 토막 — 칸 가운데 세로선. $from/$to로 마디에서 끊는다(맨 위 행은 마디부터, 맨 아래 행은 마디까지).
 * 빈 세월 구간은 점선.
 */
const Spine = styled.span<{ $from: 'top' | 'node'; $to: 'bottom' | 'node'; $dashed?: boolean }>`
  position: relative;
  display: block;
  min-height: 100%;

  &::before {
    content: '';
    position: absolute;
    left: 50%;
    top: ${({ $from }) => ($from === 'node' ? `${NODE_TOP_PX}px` : '0')};
    bottom: ${({ $to }) => ($to === 'node' ? `calc(100% - ${NODE_TOP_PX}px)` : '0')};
    width: 0;
    margin-left: -1px;
    border-left: 2px ${({ $dashed }) => ($dashed ? 'dashed' : 'solid')}
      ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  }

  /* 연임 행 — 사진 대신 축 위 작은 마디 */
  .minor-node {
    position: absolute;
    z-index: 1;
    left: 50%;
    top: ${NODE_TOP_PX}px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    border: 2px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    background: ${({ theme }) => theme.colors.background.primary};
  }
  /* 눈금 — 축을 가로지르는 짧은 선 */
  .tick-mark {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 12px;
    height: 2px;
    border-radius: 1px;
    transform: translate(-50%, -50%);
    background: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  }
`

/** 사진이 곧 축 위 마디 — 바탕색 테로 축선을 끊어 사진이 선 위에 꿰인 것처럼 */
const SpineAvatar = styled.span<{ $ring: string | null; $current: boolean; $empty: boolean }>`
  position: absolute;
  z-index: 1;
  left: 50%;
  top: ${NODE_TOP_PX}px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${AVATAR_PX}px;
  height: ${AVATAR_PX}px;
  border-radius: 50%;
  overflow: hidden;
  transform: translate(-50%, -50%);
  /* 소속 색 테 · 바탕색 틈(축선 끊기) · 아래로 옅은 그림자 한 겹 — 사진이 지면에서 한 단 떠 보이게 */
  /*
   * 사진 없는 자리는 한 단 물러선다 — 같은 보라 테 + 큰 머리글자를 달면 사진 있는 행과 무게가 같아
   * '히·시·가·아'가 얼굴보다 먼저 눈에 걸렸다. 가는 중립 테 · 그림자 없음 · 작은 회색 머리글자.
   */
  box-shadow: ${({ theme, $ring, $current, $empty }) => {
    const gap = `0 0 0 6px ${theme.colors.background.primary}`
    if ($empty && !$current) {
      return `0 0 0 1.5px ${ledgerHairlineStrong(theme.mode)}, ${gap}`
    }
    const ring = $current ? ledgerAccent(theme.mode) : ($ring ?? ledgerHairlineStrong(theme.mode))
    const lift = theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.75)' : 'rgba(15, 23, 42, 0.45)'
    return `0 0 0 2.5px ${ring}, ${gap}, 0 10px 22px -10px ${lift}`
  }};
  background: ${({ theme, $empty }) =>
    $empty ? ledgerHoverFill(theme.mode) : theme.mode === 'dark' ? '#262626' : '#eef0f4'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  transition: transform 0.18s ease;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    /* 옛 초상은 얼굴이 위쪽 — 가운데로 자르면 이마·훈장만 남았다 */
    object-position: 50% 22%;
  }
  .initial {
    font-size: 19px;
    font-weight: 650;
    letter-spacing: -0.02em;
  }

  @container (max-width: 560px) {
    width: ${AVATAR_NARROW_PX}px;
    height: ${AVATAR_NARROW_PX}px;

    .initial {
      font-size: 15px;
    }
  }
`

const SpacerRow = styled.li`
  ${rowGrid}
`

/** 눈금 줄 — 왼쪽 연도 · 축 위 짧은 가로선 · 본문 쪽으로 옅은 점선. 세기(100의 배수)는 한 단 진하게 */
const TickRow = styled.li<{ $major: boolean; $void: boolean }>`
  ${rowGrid}
  align-items: center;
  /* 기록이 빈 구간의 눈금은 한 칸 길게 — 비어 있는 세월이 길이로 보이게 */
  height: ${({ $major, $void }) => ($void ? 40 : $major ? 30 : 24)}px;

  .tick-year {
    justify-self: end;
    ${DIGIT_DISPLAY}
    font-size: ${({ $major }) => ($major ? 12 : 11)}px;
    font-weight: ${({ $major }) => ($major ? 800 : 600)};
    letter-spacing: 0.01em;
    color: ${({ theme, $major }) => ($major ? theme.colors.text.secondary : theme.colors.text.tertiary)};
  }
  > ${Spine} {
    align-self: stretch;
  }
  .tick-rule {
    height: 0;
    border-top: 1px ${({ $major }) => ($major ? 'solid' : 'dashed')}
      ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

/** 행 사이 표지 — 정치체 전환(굵게) · 체제 전환(축 위 마름모) · 군주 교체(옅게) · 기록 공백(점선 축 + 옅은 띠) */
const MarkerRow = styled.li<{ $kind: CabinetListMarker['kind'] | 'regime' }>`
  ${rowGrid}
  min-height: ${({ $kind }) => ($kind === 'gap' ? 44 : 32)}px;

  .marker-text {
    align-self: center;
    display: inline-flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 8px;
    width: fit-content;
    max-width: 100%;
    margin-left: 14px;
    font-size: ${({ $kind }) => ($kind === 'polity' || $kind === 'partition' ? 13 : 12)}px;
    line-height: 1.4;
    word-break: keep-all;
    color: ${({ theme, $kind }) =>
      $kind === 'polity' || $kind === 'partition'
        ? theme.colors.text.primary
        : theme.colors.text.secondary};
    ${({ $kind, theme }) =>
      $kind === 'gap'
        ? `
      padding: 5px 10px;
      border-radius: 8px;
      border: 1px dashed ${ledgerHairlineStrong(theme.mode)};
      background: ${ledgerHoverFill(theme.mode)};
    `
        : ''}
  }
  .reign-inline {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    margin-left: 4px;
    font-size: 12px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  .reign-inline::before {
    content: '·';
    margin-right: 4px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  .marker-text strong {
    font-weight: ${({ $kind }) => ($kind === 'reign' ? 600 : 700)};
  }
  /* 체제 전환 — 축 위 작은 마름모. 사람 마디(원)와 모양으로 갈라 '시대가 바뀐 자리'로 읽힌다 */
  .regime-node {
    position: absolute;
    z-index: 1;
    left: 50%;
    top: 50%;
    width: 9px;
    height: 9px;
    transform: translate(-50%, -50%) rotate(45deg);
    border: 2px solid ${({ theme }) => theme.colors.text.secondary};
    background: ${({ theme }) => theme.colors.background.primary};
  }
  .marker-text svg {
    align-self: center;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
  .detail {
    ${DIGIT_DISPLAY}
    font-size: 11.5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const TimelineRow = styled.li`
  ${rowGrid}

  /* 행에 올리면 사진이 살짝 다가온다 */
  &:hover ${SpineAvatar}, &:focus-within ${SpineAvatar} {
    transform: translate(-50%, -50%) scale(1.06);
  }
  @media (prefers-reduced-motion: reduce) {
    &:hover ${SpineAvatar}, &:focus-within ${SpineAvatar} {
      transform: translate(-50%, -50%);
    }
  }
`

const YearCol = styled.div<{ $repeat: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  padding-top: ${NODE_TOP_PX - 12}px;
  ${DIGIT_DISPLAY}

  /* 연도는 축의 눈금 글자 — 이름(17/750)과 굵기를 다투지 않게 한 단 가볍고 한 톤 낮게 */
  .year {
    font-size: 19px;
    font-weight: 650;
    line-height: 1.1;
    letter-spacing: -0.02em;
    color: ${({ theme, $repeat }) => ($repeat ? theme.colors.text.tertiary : theme.colors.text.secondary)};
    opacity: ${({ $repeat }) => ($repeat ? 0.6 : 1)};
  }
  .term {
    margin-top: 3px;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  @container (max-width: 560px) {
    .year {
      font-size: 16px;
    }
  }
`

const Body = styled.div`
  position: relative;
  min-width: 0;
  /* 사진(64px)이 행 높이를 잡으므로 행 사이는 좁게 — 넓으면 사진끼리 떨어져 축이 끊겨 보였다 */
  padding-bottom: 8px;
`

/*
 * 행 단추 — 본문 세 덩이(수반 · 기간 · 사실). 좁으면 위아래, 중간이면 둘째 칸에 기간·사실,
 * 넓으면 가로 세 칸. 첫 줄(이름)을 축 위 사진 가운데 높이에 맞춘다.
 */
const MainBtn = styled.button`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  row-gap: 6px;
  width: 100%;
  min-height: ${NODE_TOP_PX * 2}px;
  padding: 9px 14px 10px;
  border: none;
  border-radius: 12px;
  background: transparent;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.14s ease;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }
  &:disabled {
    opacity: 0.5;
    cursor: progress;
  }

  @container (min-width: 640px) {
    grid-template-columns: minmax(0, 1fr) minmax(200px, 0.75fr);
    column-gap: 24px;

    > :first-child {
      grid-row: 1 / span 2;
    }
  }

  @container (min-width: ${WIDE_PX}px) {
    grid-template-columns: minmax(200px, 1.1fr) minmax(220px, 1.2fr) minmax(170px, 0.8fr);
    align-items: center;
    column-gap: 28px;

    > :first-child {
      grid-row: 1;
    }
  }
`

const IdentityStack = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const NameLine = styled.span<{ $continuation?: boolean }>`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 8px;

  strong {
    font-size: ${({ $continuation }) => ($continuation ? 14.5 : 17)}px;
    font-weight: ${({ $continuation }) => ($continuation ? 650 : 750)};
    line-height: 1.35;
    letter-spacing: -0.01em;
    color: ${({ theme, $continuation }) =>
      $continuation ? theme.colors.text.secondary : theme.colors.text.primary};
    word-break: keep-all;
  }
  .nth {
    font-size: 12px;
    font-weight: 600;
    ${DIGIT_DISPLAY}
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  .pos {
    font-size: 12.5px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  .again {
    align-self: center;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 18px;
    color: ${({ theme }) => theme.colors.text.secondary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const SubLine = styled.span`
  font-size: 13px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

const EraLine = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  word-break: keep-all;
`

/* 재임 기간 — 날짜 한 줄 + '2년 4개월 ▬▬▬'. 넓은 칸에선 막대가 칸 폭을 다 써(최장 대비) 행끼리 길이를 견준다 */
const PeriodStack = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 14px;
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}

  .range {
    white-space: nowrap;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  .duration {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }

  @container (min-width: ${WIDE_PX}px) {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;

    .range {
      font-size: 12.5px;
    }
    .duration {
      display: flex;
    }
    .duration-text {
      flex: 0 0 66px;
    }
  }
`

const DurationTrack = styled.span`
  display: inline-block;
  flex-shrink: 0;
  width: 72px;
  height: 4px;
  border-radius: 999px;
  background: ${({ theme }) => ledgerHairline(theme.mode)};
  overflow: hidden;

  span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  @container (min-width: ${WIDE_PX}px) {
    flex: 1 1 auto;
    width: auto;
    height: 6px;
  }
  @container (max-width: 560px) {
    display: none;
  }
`

/** 취임 → 퇴임 · 정당 · 나이 · 업적 */
const FactsStack = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 12px;
  min-width: 0;
  font-size: 12px;
  line-height: 1.45;

  .transition {
    display: inline-flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0 5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.secondary};
    word-break: keep-all;
  }
  .arrow {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 12px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    ${DIGIT_DISPLAY}
  }
  .facts:empty {
    display: none;
  }
  .facts > span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }
  .party {
    gap: 5px;
    min-width: 0;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
  .party-dot {
    flex-shrink: 0;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${({ theme }) => ledgerAccent(theme.mode)};
  }
  .current {
    font-weight: 700;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  @container (min-width: ${WIDE_PX}px) {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: flex-start;
    gap: 4px;
  }
`
