import { useMemo } from 'react'

import styled, { useTheme } from 'styled-components'

import { formatObservationValue } from '@/entities/evidence/lib/format-observation'
import {
  type SegmentSlice,
  StackedSegmentBar,
} from '@/entities/event/ui/bento-primitives'
import {
  DIGIT_DISPLAY,
  ledgerAccent,
  ledgerSubtleFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { type Observation } from '@/shared/api/evidence'
import { type SideUnitView } from '@/shared/api/event-sides'

import { type EventDetail } from '../../use-event-detail'
import { withSideColors } from '../side-colors'
import { subjectParticle } from '../side-metrics-commentary.lib'
import {
  buildMemberCells,
  buildSideMetricRows,
  buildUnitCells,
  comparableOf,
  formatRate,
  lossRate,
  representativeOf,
  sideLossOf,
  type SideSize,
  sideSizeOf,
} from '../side-metrics.lib'
import { SIDE_OUTCOME_LABEL } from '../side-outcome'
import {
  type CountryRowData,
  countrySideMapOf,
  effectivePersonSide,
  type EventPersonEntry,
} from './actors.lib'

const ROLE_GROUP_CONFIG: ReadonlyArray<{
  key: string
  label: string
  roles: ReadonlyArray<string>
}> = [
  { key: 'initiator', label: '주도·선포', roles: ['INITIATOR'] },
  { key: 'target', label: '대상·피해', roles: ['TARGET', 'VICTIM'] },
  { key: 'beneficiary', label: '수혜', roles: ['BENEFICIARY'] },
  { key: 'mediator', label: '중재·참관', roles: ['MEDIATOR', 'OBSERVER'] },
  { key: 'statehood', label: '성립·소멸', roles: ['FOUNDED', 'DISSOLVED'] },
  { key: 'participant', label: '일반 참여', roles: ['PARTICIPANT', 'ALLY', 'ADVERSARY', 'OTHER'] },
]

const ROLE_RAMP_LIGHT = ['#1f1f1f', '#525252', '#6e6e6e', '#9e9e9e', '#d4d4d4', '#e5e5e5'] as const
const ROLE_RAMP_DARK = ['#f2f2f2', '#d4d4d4', '#9e9e9e', '#6e6e6e', '#525252', '#334155'] as const

function sideMemberLabel(countryCount: number, personCount: number, unitCount = 0): string {
  return [
    countryCount > 0 && `${countryCount}개국`,
    personCount > 0 && `인물 ${personCount}명`,
    unitCount > 0 && `부대 ${unitCount}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

function formatSideFigure(metric: SideSize<Observation> | null): string | null {
  if (!metric) return null
  const formatted = formatObservationValue(
    metric.derived
      ? {
          ...metric.observation,
          value: String(Math.round(metric.value)),
          low: null,
          high: null,
          atLeast: false,
        }
      : metric.observation,
  )
  if (!metric.derived) return formatted
  return `${formatted} (${metric.derivedFrom === 'unit' ? '부대 합' : '나라 합'})`
}

function formatRatioShort(ratio: number): string {
  return ratio >= 10 ? String(Math.round(ratio)) : ratio.toFixed(1)
}

export interface SideHeaderStatPart {
  label: string
  value: string
  subNote?: string | null
}

export interface ComputedSideConfrontationItem {
  id: string
  name: string
  color: string
  outcomeCode: string | null
  outcome: string | null
  outcomeNote: string | null
  countries: CountryRowData[]
  personCount: number
  unitCount: number
  size: SideSize<Observation> | null
  loss: SideSize<Observation> | null
  rate: ReturnType<typeof lossRate>
  forceLabel: string | null
  lossLabel: string | null
  rosterHeadline: string
  countWeight: number
  primaryLabel: string | null
  weight: number
  headerStatParts: SideHeaderStatPart[]
}

export interface ComputedSideConfrontation {
  mode: 'numeric' | 'count' | 'mixed'
  primaryKind: 'size' | 'loss' | 'count' | 'mixed'
  metricName: string | null
  primaryDuelMeta: {
    leftPct: number
    rightPct: number
    ratioText: string | null
    largerSideName: string | null
  } | null
  hasAnyLossData: boolean
  hasAnyMembersOrMetrics: boolean
  items: ComputedSideConfrontationItem[]
}

export function computeSideConfrontationStats({
  sides,
  countryRows,
  persons,
  observations,
  sideUnits = [],
}: {
  sides: NonNullable<EventDetail['sides']>
  countryRows: CountryRowData[]
  persons: EventPersonEntry[]
  observations: Observation[]
  sideUnits?: ReadonlyArray<SideUnitView>
}): ComputedSideConfrontation | null {
  const coloredSides = withSideColors(sides.filter((side) => !side.parentSideId))
  if (coloredSides.length < 2) return null

  const sideIds = coloredSides.map((side) => side.id)
  const metricRows = buildSideMetricRows(observations, sideIds)
  const participantSide = new Map<string, { sideId: string; name: string }>()
  for (const row of countryRows) {
    if (row.participantId && row.sideId && sideIds.includes(row.sideId)) {
      participantSide.set(row.participantId, { sideId: row.sideId, name: row.name })
    }
  }
  const unitSide = new Map<string, { sideId: string; name: string }>()
  for (const unitItem of sideUnits) {
    if (sideIds.includes(unitItem.sideId)) {
      unitSide.set(unitItem.id, { sideId: unitItem.sideId, name: unitItem.unit.name })
    }
  }
  const memberCells = buildMemberCells(observations, participantSide)
  const unitCells = buildUnitCells(observations, unitSide)
  const countrySideByKey = countrySideMapOf(
    countryRows.filter((row) => !row.isHistorical),
    countryRows.filter((row) => row.isHistorical),
  )

  const items = coloredSides.map((side) => {
    const sideCountries = countryRows.filter((row) => row.sideId === side.id)
    const sidePersonsList = persons.filter(
      (person) => effectivePersonSide(person, countrySideByKey).sideId === side.id,
    )
    const personCount = sidePersonsList.length
    const unitCount = sideUnits.filter((unitItem) => unitItem.sideId === side.id).length
    const size = sideSizeOf(metricRows, memberCells, side.id, unitCells)
    const loss = sideLossOf(metricRows, memberCells, side.id, unitCells)
    const rate = lossRate(metricRows, side.id, memberCells, unitCells)
    const forceLabel = formatSideFigure(size)
    const lossLabel = formatSideFigure(loss)

    const headerStatParts: SideHeaderStatPart[] = []
    if (size && forceLabel) {
      headerStatParts.push({
        label: size.metricName,
        value: forceLabel,
      })
    }
    if (loss && lossLabel) {
      headerStatParts.push({
        label: loss.metricName,
        value: lossLabel,
        subNote: rate ? `손실률 ${formatRate(rate.rate)}` : null,
      })
    }

    return {
      id: side.id,
      name: side.name,
      color: side.color,
      outcomeCode: side.outcome ?? null,
      outcome: side.outcome ? SIDE_OUTCOME_LABEL[side.outcome] : null,
      outcomeNote: side.outcomeNote?.trim() || null,
      countries: sideCountries,
      personCount,
      unitCount,
      size,
      loss,
      rate,
      forceLabel,
      lossLabel,
      headerStatParts,
      rosterHeadline:
        sideCountries.length > 0
          ? `${sideCountries.length}개국`
          : personCount > 0
            ? `${personCount}명`
            : unitCount > 0
              ? `부대 ${unitCount}`
              : '미배정',
      countWeight: Math.max(1, sideCountries.length * 2 + personCount + unitCount),
    }
  })

  const measuredSize = items.filter((item) => item.size)
  const allLossSameKey =
    items.every((item) => item.loss !== null) &&
    new Set(items.map((item) => item.loss?.metricKey)).size === 1

  const primaryKind: 'size' | 'loss' | 'count' | 'mixed' =
    measuredSize.length === items.length
      ? 'size'
      : measuredSize.length > 0
        ? 'mixed'
        : allLossSameKey
          ? 'loss'
          : 'count'

  const mode: 'numeric' | 'count' | 'mixed' =
    primaryKind === 'size' || primaryKind === 'loss'
      ? 'numeric'
      : primaryKind === 'mixed'
        ? 'mixed'
        : 'count'

  const metricNames =
    primaryKind === 'loss'
      ? [items[0].loss!.metricName]
      : [...new Set(measuredSize.map((item) => item.size!.metricName))]

  const weightedItems: ComputedSideConfrontationItem[] = items.map((item) => ({
    ...item,
    primaryLabel: primaryKind === 'loss' ? item.lossLabel : item.forceLabel,
    weight:
      primaryKind === 'size'
        ? item.size!.value
        : primaryKind === 'loss'
          ? item.loss!.value
          : item.countWeight,
  }))

  let primaryDuelMeta: ComputedSideConfrontation['primaryDuelMeta'] = null
  if (weightedItems.length === 2 && mode !== 'mixed') {
    const [leftItem, rightItem] = weightedItems
    const sum = leftItem.weight + rightItem.weight
    const leftPct = sum > 0 ? Math.max(1, Math.min(99, Math.round((leftItem.weight / sum) * 100))) : 50
    const ratio =
      Math.max(leftItem.weight, rightItem.weight) /
      Math.max(1, Math.min(leftItem.weight, rightItem.weight))
    const larger = leftItem.weight >= rightItem.weight ? leftItem : rightItem
    primaryDuelMeta = {
      leftPct,
      rightPct: 100 - leftPct,
      ratioText: mode === 'numeric' && ratio >= 1.05 ? `${formatRatioShort(ratio)}배` : null,
      largerSideName: mode === 'numeric' && ratio >= 1.05 ? larger.name : null,
    }
  }

  const hasAnyMembersOrMetrics = weightedItems.some(
    (item) =>
      item.countries.length > 0 ||
      item.personCount > 0 ||
      item.unitCount > 0 ||
      Boolean(item.size || item.loss),
  )

  return {
    mode,
    primaryKind,
    metricName: mode === 'count' ? null : metricNames.join(' · '),
    primaryDuelMeta,
    hasAnyLossData: items.some((item) => Boolean(item.loss || item.rate)),
    hasAnyMembersOrMetrics,
    items: weightedItems,
  }
}

/**
 * 진영 열 바로 위에 얹는 단일 세력 비례 바 — 진영 이름·승패는 바로 아래 각 열 헤더가 이미 말하므로
 * 상단에 같은 이름을 두 번 찍지 않고 비례 막대와 배율 요약만 깔끔하게 잇는다.
 */
export function ConfrontationRatioStrip({
  sideStats,
  onShowMetrics,
}: {
  sideStats: ComputedSideConfrontation
  onShowMetrics?: () => void
}) {
  if (!sideStats.hasAnyMembersOrMetrics) return null
  return (
    <SingleBarWrap>
      <SingleTugTrack role="img" aria-label={`${sideStats.metricName ?? '참여 세력'} 비교`}>
        {sideStats.items.map((sideItem) => (
          <SingleTugSegment
            key={sideItem.id}
            $color={sideItem.color}
            style={{
              flexGrow: sideStats.mode === 'mixed' ? sideItem.countWeight : sideItem.weight,
            }}
          />
        ))}
      </SingleTugTrack>

      <BarMetaRow>
        <span>{sideStats.primaryDuelMeta ? `${sideStats.primaryDuelMeta.leftPct}%` : ''}</span>
        <BarCenterLabel>
          {sideStats.primaryDuelMeta?.ratioText && sideStats.primaryDuelMeta.largerSideName
            ? `${sideStats.metricName} — ${sideStats.primaryDuelMeta.largerSideName}${subjectParticle(sideStats.primaryDuelMeta.largerSideName)} ${sideStats.primaryDuelMeta.ratioText}`
            : (sideStats.metricName ?? '참여 세력 비중')}
          {onShowMetrics && (
            <>
              {' · '}
              <MetricsInlineBtn type="button" onClick={onShowMetrics}>
                {sideStats.mode !== 'count' || sideStats.hasAnyLossData
                  ? '수치 상세 비교 →'
                  : '수치 기록하기 →'}
              </MetricsInlineBtn>
            </>
          )}
        </BarCenterLabel>
        <span>{sideStats.primaryDuelMeta ? `${sideStats.primaryDuelMeta.rightPct}%` : ''}</span>
      </BarMetaRow>
    </SingleBarWrap>
  )
}

export interface ActorsInfographicBoardProps {
  event: EventDetail
  countryRows: CountryRowData[]
  persons: EventPersonEntry[]
  observations: Observation[]
  sideUnits?: ReadonlyArray<SideUnitView>
  departmentCount?: number
  readOnly?: boolean
  /** 아래 진영 컬럼 헤더에 이미 진영명·승패·수치가 통합되어 있을 때 대립 헤더 중복을 숨긴다 */
  suppressSideMatchup?: boolean
  onStartSides?: () => void
  onCountryClick: (countryId: string) => void
  onPersonClick: (personId: string) => void
  onShowMetrics?: () => void
}

export function ActorsInfographicBoard({
  event,
  countryRows,
  persons,
  observations,
  sideUnits = [],
  suppressSideMatchup = false,
  onShowMetrics,
}: ActorsInfographicBoardProps) {
  const theme = useTheme()
  const isDarkMode = theme.mode === 'dark'

  const coloredSides = useMemo(
    () => withSideColors((event.sides ?? []).filter((side) => !side.parentSideId)),
    [event.sides],
  )

  const roleSlices = useMemo<SegmentSlice[]>(() => {
    if (countryRows.length === 0) return []
    const ramp = isDarkMode ? ROLE_RAMP_DARK : ROLE_RAMP_LIGHT
    return ROLE_GROUP_CONFIG.map((group) => ({
      key: group.key,
      label: group.label,
      value: countryRows.filter((row) => group.roles.includes(row.role || 'PARTICIPANT')).length,
    }))
      .filter((slice) => slice.value > 0)
      .map((slice, index) => ({ ...slice, color: ramp[index % ramp.length] }))
  }, [countryRows, isDarkMode])

  const computedSideStats = useMemo(
    () =>
      computeSideConfrontationStats({
        sides: event.sides ?? [],
        countryRows,
        persons,
        observations,
        sideUnits,
      }),
    [event.sides, countryRows, persons, observations, sideUnits],
  )
  const sideStats = suppressSideMatchup ? null : computedSideStats

  const nonSideMetrics = useMemo(() => {
    if (coloredSides.length >= 2 || observations.length === 0) return null

    const eventByMetric = new Map<string, Observation[]>()
    for (const obs of observations) {
      if (obs.subjectType !== 'EVENT') continue
      eventByMetric.set(obs.metric.key, [...(eventByMetric.get(obs.metric.key) ?? []), obs])
    }
    const headlines = [...eventByMetric.values()]
      .map((list) => representativeOf(list))
      .filter((picked): picked is Observation => Boolean(picked))
      .slice(0, 4)

    const rowByParticipantId = new Map(
      countryRows.filter((row) => row.participantId).map((row) => [row.participantId!, row] as const),
    )
    const countryByMetric = new Map<
      string,
      Array<{ country: CountryRowData; observation: Observation; value: number }>
    >()
    const rawParticipantMetric = new Map<string, Map<string, Observation[]>>()
    for (const obs of observations) {
      if (obs.subjectType !== 'EVENT_PARTICIPANT') continue
      if (!rowByParticipantId.has(obs.subjectId)) continue
      const perParticipant = rawParticipantMetric.get(obs.metric.key) ?? new Map<string, Observation[]>()
      perParticipant.set(obs.subjectId, [...(perParticipant.get(obs.subjectId) ?? []), obs])
      rawParticipantMetric.set(obs.metric.key, perParticipant)
    }
    for (const [metricKey, perParticipant] of rawParticipantMetric.entries()) {
      const entries: Array<{ country: CountryRowData; observation: Observation; value: number }> = []
      for (const [participantId, list] of perParticipant.entries()) {
        const comp = comparableOf(list)
        const country = rowByParticipantId.get(participantId)
        if (comp && country) {
          entries.push({ country, observation: comp.observation, value: comp.value })
        }
      }
      if (entries.length >= 2) {
        entries.sort((left, right) => right.value - left.value)
        countryByMetric.set(metricKey, entries)
      }
    }
    const topCountryComparison = [...countryByMetric.values()][0] ?? null

    if (headlines.length === 0 && !topCountryComparison) return null
    return {
      headlines,
      countryComparison: topCountryComparison
        ? {
            metricName: topCountryComparison[0].observation.metric.name,
            entries: topCountryComparison,
          }
        : null,
    }
  }, [coloredSides.length, observations, countryRows])

  /* 진영이 없을 때만 역할 막대를 보조로 표시 — 진영이 있을 때는 막대가 여러 줄 쌓이지 않게 생략 */
  const showRoleLine = !computedSideStats && !nonSideMetrics && roleSlices.length >= 2
  if (!sideStats && !nonSideMetrics && !showRoleLine) return null

  return (
    <InfographicStrip aria-label="참여 구도 요약">
      {sideStats && (
        <StripColumn>
          {sideStats.items.length === 2 ? (
            <DuelWrap>
              <MatchupRow>
                {sideStats.items.map((sideItem, sideIdx) => {
                  const isRight = sideIdx === 1
                  const secondaryParts = [
                    sideStats.primaryKind === 'size' &&
                      sideItem.lossLabel &&
                      `${sideItem.loss?.metricName ?? '손실'} ${sideItem.lossLabel}`,
                    sideItem.rate && `손실률 ${formatRate(sideItem.rate.rate)}`,
                    sideStats.mode !== 'count' &&
                      sideMemberLabel(
                        sideItem.countries.length,
                        sideItem.personCount,
                        sideItem.unitCount,
                      ),
                    sideStats.mode === 'count' &&
                      sideMemberLabel(0, sideItem.personCount, sideItem.unitCount),
                  ].filter(Boolean)

                  return (
                    <MatchupSide
                      key={sideItem.id}
                      $alignRight={isRight}
                      $slot={isRight ? 'right' : 'left'}
                    >
                      <MatchupSideHead $alignRight={isRight}>
                        <ColorDot $color={sideItem.color} />
                        <SideName>{sideItem.name}</SideName>
                        {sideItem.outcome && (
                          <OutcomePill
                            $outcome={sideItem.outcomeCode}
                            title={sideItem.outcomeNote ?? undefined}
                          >
                            {sideItem.outcome}
                          </OutcomePill>
                        )}
                      </MatchupSideHead>

                      <HeadlineFigure>
                        {sideStats.mode === 'count'
                          ? sideItem.rosterHeadline
                          : (sideItem.primaryLabel ?? sideItem.rosterHeadline)}
                      </HeadlineFigure>

                      {secondaryParts.length > 0 && (
                        <SecondaryLine>{secondaryParts.join(' · ')}</SecondaryLine>
                      )}
                    </MatchupSide>
                  )
                })}

                <VsWord aria-hidden>vs</VsWord>
              </MatchupRow>

              <SingleBarWrap>
                <SingleTugTrack
                  role="img"
                  aria-label={`${sideStats.metricName ?? '참여 세력'} 비교`}
                >
                  {sideStats.items.map((sideItem) => (
                    <SingleTugSegment
                      key={sideItem.id}
                      $color={sideItem.color}
                      style={{
                        flexGrow:
                          sideStats.mode === 'mixed' ? sideItem.countWeight : sideItem.weight,
                      }}
                    />
                  ))}
                </SingleTugTrack>

                <BarMetaRow>
                  <span>
                    {sideStats.primaryDuelMeta ? `${sideStats.primaryDuelMeta.leftPct}%` : ''}
                  </span>
                  <BarCenterLabel>
                    {sideStats.primaryDuelMeta?.ratioText &&
                    sideStats.primaryDuelMeta.largerSideName
                      ? `${sideStats.metricName} — ${sideStats.primaryDuelMeta.largerSideName}${subjectParticle(sideStats.primaryDuelMeta.largerSideName)} ${sideStats.primaryDuelMeta.ratioText}`
                      : (sideStats.metricName ?? '참여 세력 비중')}
                    {onShowMetrics && (
                      <>
                        {' · '}
                        <MetricsInlineBtn type="button" onClick={onShowMetrics}>
                          {sideStats.mode !== 'count' || sideStats.hasAnyLossData
                            ? '수치 상세 비교 →'
                            : '수치 기록하기 →'}
                        </MetricsInlineBtn>
                      </>
                    )}
                  </BarCenterLabel>
                  <span>
                    {sideStats.primaryDuelMeta ? `${sideStats.primaryDuelMeta.rightPct}%` : ''}
                  </span>
                </BarMetaRow>
              </SingleBarWrap>
            </DuelWrap>
          ) : (
            <MultiSideRowGrid>
              {sideStats.items.map((sideItem) => (
                <MultiSideCell key={sideItem.id}>
                  <MatchupSideHead>
                    <ColorDot $color={sideItem.color} />
                    <SideName>{sideItem.name}</SideName>
                    {sideItem.outcome && (
                      <OutcomePill $outcome={sideItem.outcomeCode}>{sideItem.outcome}</OutcomePill>
                    )}
                  </MatchupSideHead>
                  <HeadlineFigure>
                    {sideItem.primaryLabel ?? sideItem.rosterHeadline}
                  </HeadlineFigure>
                  <SecondaryLine>
                    {[
                      sideStats.primaryKind === 'size' &&
                        sideItem.lossLabel &&
                        `손실 ${sideItem.lossLabel}`,
                      sideItem.rate && `손실률 ${formatRate(sideItem.rate.rate)}`,
                      sideMemberLabel(
                        sideItem.countries.length,
                        sideItem.personCount,
                        sideItem.unitCount,
                      ),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </SecondaryLine>
                </MultiSideCell>
              ))}
            </MultiSideRowGrid>
          )}
        </StripColumn>
      )}

      {nonSideMetrics && (
        <StripColumn>
          {nonSideMetrics.headlines.length > 0 && (
            <EventKpiStrip>
              {nonSideMetrics.headlines.map((obs) => (
                <EventKpiItem key={obs.id}>
                  <span className="kpi-label">{obs.metric.name}</span>
                  <strong className="kpi-value">{formatObservationValue(obs)}</strong>
                </EventKpiItem>
              ))}
              {onShowMetrics && (
                <MetricsInlineBtn type="button" onClick={onShowMetrics}>
                  수치 상세 →
                </MetricsInlineBtn>
              )}
            </EventKpiStrip>
          )}
        </StripColumn>
      )}

      {showRoleLine && (
        <RoleLine>
          <RoleLineLabel>
            당사국 역할
            <span>{countryRows.length}개국</span>
          </RoleLineLabel>
          <RoleLineBar>
            <StackedSegmentBar slices={roleSlices} height={6} />
          </RoleLineBar>
        </RoleLine>
      )}
    </InfographicStrip>
  )
}

/* ─── Pure Typographic + Single-Bar Open Canvas (Zero Lines, Zero Boxes) ─── */

const InfographicStrip = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 0;
  background: transparent;
`

const StripColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`

const DuelWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
`

const MatchupRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  grid-template-areas: 'left vs right';
  align-items: center;
  gap: 12px 28px;

  @container eventdetail (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'left'
      'right';
    gap: 16px;
  }
`

const MatchupSide = styled.div<{ $alignRight?: boolean; $slot: 'left' | 'right' }>`
  grid-area: ${({ $slot }) => $slot};
  display: flex;
  flex-direction: column;
  align-items: ${({ $alignRight }) => ($alignRight ? 'flex-end' : 'flex-start')};
  gap: 4px;
  min-width: 0;
  text-align: ${({ $alignRight }) => ($alignRight ? 'right' : 'left')};

  @container eventdetail (max-width: 640px) {
    align-items: flex-start;
    text-align: left;
  }
`

const MatchupSideHead = styled.div<{ $alignRight?: boolean }>`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  flex-direction: ${({ $alignRight }) => ($alignRight ? 'row-reverse' : 'row')};
  gap: 7px;
  min-width: 0;

  @container eventdetail (max-width: 640px) {
    flex-direction: row;
  }
`

const ColorDot = styled.span<{ $color: string }>`
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

const SideName = styled.span`
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const OutcomePill = styled.span<{ $outcome?: string | null }>`
  padding: 2px 8px;
  border-radius: ${RADIUS.PILL};
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
  background: ${({ $outcome, theme }) =>
    $outcome === 'VICTORY'
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.18)'
        : 'rgba(16, 185, 129, 0.11)'
      : $outcome === 'DEFEAT'
        ? theme.mode === 'dark'
          ? 'rgba(244, 63, 94, 0.18)'
          : 'rgba(244, 63, 94, 0.1)'
        : ledgerSubtleFill(theme.mode)};
  color: ${({ $outcome, theme }) =>
    $outcome === 'VICTORY'
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : $outcome === 'DEFEAT'
        ? theme.mode === 'dark'
          ? '#fb7185'
          : '#be123c'
        : theme.colors.text.secondary};
`

const HeadlineFigure = styled.strong`
  font-size: clamp(22px, 2.5vw, 28px);
  font-weight: 850;
  line-height: 1.15;
  letter-spacing: -0.025em;
  color: ${({ theme }) => theme.colors.text.primary};
  ${DIGIT_DISPLAY}
`

const SecondaryLine = styled.span`
  font-size: 12.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  ${DIGIT_DISPLAY}
`

const VsWord = styled.span`
  grid-area: vs;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
  user-select: none;

  @container eventdetail (max-width: 640px) {
    display: none;
  }
`

const SingleBarWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const SingleTugTrack = styled.div`
  display: flex;
  gap: 4px;
  width: 100%;
  height: 10px;
  border-radius: ${RADIUS.PILL};
  overflow: hidden;
`

const SingleTugSegment = styled.div<{ $color: string }>`
  flex: 1 1 0;
  min-width: 8px;
  border-radius: ${RADIUS.PILL};
  background: ${({ $color }) => $color};

  @media (prefers-reduced-motion: no-preference) {
    transition: flex-grow 0.4s cubic-bezier(0.22, 1, 0.36, 1);
  }
`

const BarMetaRow = styled.div`
  display: grid;
  grid-template-columns: minmax(36px, auto) minmax(0, 1fr) minmax(36px, auto);
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}

  > span:last-child {
    text-align: right;
  }
`

const BarCenterLabel = styled.span`
  text-align: center;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 500;
`

const MetricsInlineBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const MultiSideRowGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 20px 32px;
`

const MultiSideCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

const EventKpiStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px 28px;
  ${DIGIT_DISPLAY}
`

const EventKpiItem = styled.div`
  display: inline-flex;
  align-items: baseline;
  gap: 8px;

  .kpi-label {
    font-size: 12.5px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  .kpi-value {
    font-size: 20px;
    font-weight: 850;
    letter-spacing: -0.02em;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const RoleLine = styled.div`
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: start;
  gap: 6px 16px;

  @container eventdetail (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const RoleLineLabel = styled.div`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding-top: 1px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;

  span {
    font-size: 11.5px;
    font-weight: 600;
    /* tertiary는 작은 글자에서 4.0:1로 기준(4.5:1) 미달이었다 */
    color: ${({ theme }) => theme.colors.text.secondary};
    ${DIGIT_DISPLAY}
  }
`

const RoleLineBar = styled.div`
  min-width: 0;
  padding-top: 5px;
`
