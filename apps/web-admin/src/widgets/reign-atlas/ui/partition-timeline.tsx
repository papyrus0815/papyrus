/**
 * 분국 연표 — 한 왕국과 그 분국들이 권역을 가진 기간을 줄마다 가로 막대로.
 *
 * 막대 안은 그 나라 군주의 재위로 나눈다(사이 2px 간격). 재위 기록이 없으면 보유 메모의 이름표로. 주인이 바뀐 해(분할·재통합)에는
 * 축 위에 표지를 달고, 표지·막대를 누르면 지도가 그해로 간다. 세로 선은 지도의 현재 연도.
 * 막대가 끊긴 곳 = 그 분국이 없던(재통합된) 시기.
 */
import { useMemo } from 'react'

import styled from 'styled-components'

import type { RulerKind } from '../lib/atlas-model'
import type { PartitionTimeline as Timeline } from '../lib/region-layer'

export interface TimelineRuler {
  historicalCountryId: string | null
  kind: RulerKind
  name: string
  startYear: number
  endYear: number | null
}

interface Props {
  timeline: Timeline
  year: number
  /** 끝 없는 기간을 그릴 오른쪽 끝 (상위 왕국의 멸망 연도 등) */
  openEndYear: number
  rulers: TimelineRuler[]
  families: Array<{ id: string; name: string }>
  onChangeFamily: (familyId: string) => void
  onJumpYear: (year: number) => void
}

const LANE_HEIGHT = 26
const LABEL_WIDTH = 150

function formatYear(year: number): string {
  return year < 0 ? `기원전 ${-year}` : String(year)
}

/** 축 눈금 간격 — 대략 8칸 안팎 */
function tickStep(span: number): number {
  const candidates = [5, 10, 25, 50, 100, 200, 500]
  return candidates.find((step) => span / step <= 10) ?? 1000
}

export function PartitionTimeline({
  timeline,
  year,
  openEndYear,
  rulers,
  families,
  onChangeFamily,
  onJumpYear,
}: Props) {
  const minYear = timeline.minYear
  const maxYear = Math.max(openEndYear, timeline.maxYear, minYear + 1)
  const span = maxYear - minYear
  const percent = (value: number) =>
    `${(((Math.min(maxYear, Math.max(minYear, value)) - minYear) / span) * 100).toFixed(3)}%`

  const ticks = useMemo(() => {
    const step = tickStep(span)
    const first = Math.ceil(minYear / step) * step
    const list: number[] = []
    for (let value = first; value <= maxYear; value += step) list.push(value)
    return list
  }, [minYear, maxYear, span])

  /** 줄마다 막대 조각 — 기간을 군주 재위로 나눈다 */
  const laneSegments = useMemo(
    () =>
      timeline.lanes.map((lane) => {
        const laneRulers = rulers
          .filter(
            (ruler) =>
              ruler.historicalCountryId === lane.holderId &&
              ruler.kind === 'MONARCH',
          )
          .sort((left, right) => left.startYear - right.startYear)
        const segments: Array<{ start: number; end: number; label: string | null }> = []
        // 재위 기록이 없는 분국은 보유 메모의 이름표("테우데리크 1세 — …")로 나눈다
        if (laneRulers.length === 0 && lane.noteLabels.length > 0) {
          for (const piece of lane.noteLabels) {
            segments.push({ start: piece.start, end: piece.end ?? maxYear, label: piece.label })
          }
          return { lane, segments }
        }
        for (const laneSpan of lane.spans) {
          const spanEnd = laneSpan.end ?? maxYear
          let cursor = laneSpan.start
          for (const ruler of laneRulers) {
            // 재위 끝 연도는 그해까지 다스림 — 막대에서는 다음 해 앞까지
            const rulerEnd = (ruler.endYear ?? spanEnd) + 1
            const start = Math.max(cursor, ruler.startYear)
            const end = Math.min(spanEnd, rulerEnd)
            if (end <= start) continue
            if (start > cursor) segments.push({ start: cursor, end: start, label: null })
            segments.push({ start, end, label: ruler.name })
            cursor = end
          }
          if (cursor < spanEnd) segments.push({ start: cursor, end: spanEnd, label: null })
        }
        return { lane, segments }
      }),
    [timeline.lanes, rulers, maxYear],
  )

  return (
    <Section aria-label={`${timeline.familyName} 분국 연표`}>
      <Head>
        <HeadTitle>분국 연표</HeadTitle>
        {families.length > 1 ? (
          <FamilySelect
            value={timeline.familyId}
            onChange={(changeEvent) => onChangeFamily(changeEvent.target.value)}
            aria-label="연표에 볼 왕국"
          >
            {families.map((family) => (
              <option key={family.id} value={family.id}>
                {family.name}
              </option>
            ))}
          </FamilySelect>
        ) : (
          <HeadFamily>{timeline.familyName}</HeadFamily>
        )}
        <HeadHint>막대가 끊긴 곳은 재통합된 시기 · 누르면 지도가 그해로 갑니다</HeadHint>
      </Head>

      <Chart>
        <Axis style={{ marginLeft: LABEL_WIDTH }}>
          {ticks.map((tick) => (
            <Tick key={tick} style={{ left: percent(tick) }}>
              {formatYear(tick)}
            </Tick>
          ))}
          {timeline.changes.map((change) => (
            <ChangeMark
              key={change.year}
              type="button"
              style={{ left: percent(change.year) }}
              onClick={() => onJumpYear(change.year)}
              aria-label={`${formatYear(change.year)}년 — ${change.label}`}
              title={`${formatYear(change.year)} · ${change.label}`}
              $active={change.year === year}
            />
          ))}
        </Axis>

        {laneSegments.map(({ lane, segments }) => (
          <Lane key={lane.holderId}>
            <LaneLabel style={{ width: LABEL_WIDTH }} title={lane.holderName}>
              <Swatch style={{ background: lane.fill }} aria-hidden />
              {lane.holderName}
            </LaneLabel>
            <Track>
              {segments.map((segment) => (
                <Segment
                  key={`${segment.start}-${segment.end}`}
                  type="button"
                  style={{
                    left: percent(segment.start),
                    width: `calc(${percent(segment.end)} - ${percent(segment.start)} - 2px)`,
                    background: lane.fill,
                  }}
                  onClick={() => onJumpYear(segment.start)}
                  title={`${lane.holderName}${segment.label ? ` · ${segment.label}` : ''} · ${formatYear(segment.start)}~${formatYear(segment.end)}`}
                >
                  {segment.label && <SegmentText>{segment.label}</SegmentText>}
                </Segment>
              ))}
              <Cursor style={{ left: percent(year) }} aria-hidden />
            </Track>
          </Lane>
        ))}
      </Chart>
    </Section>
  )
}

const Section = styled.section`
  padding: 10px 16px 14px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-shrink: 0;
`

const Head = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-bottom: 8px;
`

const HeadTitle = styled.h2`
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HeadFamily = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FamilySelect = styled.select`
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
`

const HeadHint = styled.span`
  margin-left: auto;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Chart = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const Axis = styled.div`
  position: relative;
  height: 22px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const Tick = styled.span`
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  font-size: 10.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`

const ChangeMark = styled.button<{ $active: boolean }>`
  position: absolute;
  bottom: -5px;
  width: 9px;
  height: 9px;
  padding: 0;
  transform: translateX(-50%) rotate(45deg);
  border-radius: 2px;
  border: 1.5px solid ${({ theme }) => theme.colors.background.primary};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
  cursor: pointer;
  z-index: 1;
  &:hover,
  &:focus-visible {
    background: ${({ theme }) => theme.colors.text.primary};
  }
`

const Lane = styled.div`
  display: flex;
  align-items: center;
  height: ${LANE_HEIGHT}px;
`

const LaneLabel = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding-right: 10px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const Swatch = styled.i`
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex-shrink: 0;
`

const Track = styled.div`
  position: relative;
  flex: 1;
  height: 100%;
`

const Segment = styled.button`
  position: absolute;
  top: 3px;
  bottom: 3px;
  min-width: 2px;
  padding: 0 5px;
  border: none;
  border-radius: 4px;
  overflow: hidden;
  cursor: pointer;
  text-align: left;
  &:hover,
  &:focus-visible {
    filter: brightness(1.08);
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 1px;
  }
`

const SegmentText = styled.span`
  display: block;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 20px;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 0 2px rgba(0, 0, 0, 0.45);
`

const Cursor = styled.span`
  position: absolute;
  top: -4px;
  bottom: -4px;
  width: 2px;
  margin-left: -1px;
  background: ${({ theme }) => theme.colors.text.primary};
  pointer-events: none;
`
