/**
 * 계승 흐름 — 한 왕국 계열이 나뉘고(상속 분할) 합쳐지는(통일) 모습을 강처럼 그린다.
 *
 * - 가로 = 연도, 띠 하나 = 나라 하나, 띠 두께 = 그해 다스린 땅 넓이(권역 경계 개략)
 * - 띠 사이 곡선 = 그해 옮겨 간 땅(두께 = 넓이). 갈라지면 분할, 모이면 통일
 * - 띠 아래 ▲ 바깥 나라에서 들어온 땅(정복·편입), ▽ 바깥으로 떨어져 나간 땅(이탈)
 * - 띠를 짚으면 큰 지도에서 그 나라만 진하게, 누르면 그 나라를 고르고 그해로
 * - 점선 상자 = 한 군주가 여러 왕국을 함께 다스린 기간(동군연합)
 * - 위 표지: ◆ 분할 · ● 통일 · ◎ 한 군주 아래 재통일 · ◇ 해체 (작은 점 = 병합·분배·이양)
 * - 아래 카드 = 갈림길마다 그해 지도(새로 생긴·합친 나라 이름, 한 군주 아래 묶인 땅은 빗금).
 * - 맨 아래 연대기 = 갈림길 전부를 글로(누가 무엇을 받았나·다스린 이).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import styled, { useTheme } from 'styled-components'

import type { RegionAtlas } from '@/shared/api/region-holdings'

import { type ColorPlan, buildRegionFeatures } from '../lib/region-layer'
import {
  FLOW_EVENT_LABEL,
  type FlowEvent,
  type FlowEventKind,
  type FlowLane,
  type SuccessionFlow as Flow,
  layoutRows,
  polygonAreaKm2,
} from '../lib/succession-flow'

interface Props {
  flow: Flow
  atlas: RegionAtlas
  plan: ColorPlan
  isDark: boolean
  year: number
  roots: Array<{ id: string; name: string }>
  /** 큰 지도에서 고른 나라 — 그 띠에 테두리 */
  selectedId: string | null
  onChangeRoot: (rootId: string) => void
  onJumpYear: (year: number) => void
  /** 띠를 누르면 그 나라를 고른다 */
  onSelectCountry: (countryId: string) => void
  /** 띠를 짚는 동안 큰 지도에서 그 나라만 진하게 (null = 놓음) */
  onHoverCountry: (countryId: string | null) => void
  onOpenEvent: (eventId: string) => void
}

const PAD_X = 14
const TIER_HEIGHT = 16
const TIER_COUNT = 4
const AXIS_HEIGHT = 16
const LABEL_HEIGHT = 14
const ROW_PAD = 8
const BAND_MAX = 30
const BAND_MIN = 2
const RIBBON_DX = 10
const LABEL_CHAR_PX = 11.5
const MAP_WIDTH = 168
const MAP_HEIGHT = 110
/** 이보다 좁으면 줄이지 않고 가로로 넘긴다 — 휴대폰에서 843년 뒤가 잘리지 않게 */
const MIN_CHART_WIDTH = 760

/** 카드 지도 이름표 — "아우스트라시아 분국" → "아우스트라시아" */
function shortName(name: string): string {
  return name.replace(/\s*\(.*?\)\s*$/, '').replace(/\s+(왕국|분국|공국)$/, '')
}

function formatYear(year: number): string {
  return year < 0 ? `기원전 ${-year}` : String(year)
}

function tickStep(span: number): number {
  const candidates = [5, 10, 25, 50, 100, 200, 500]
  return candidates.find((step) => span / step <= 10) ?? 1000
}

/** 채움색 위 글자색 — 밝은 칠에는 어두운 글자 */
function inkOn(fill: string): string {
  const hex = fill.replace('#', '')
  if (hex.length !== 6) return '#ffffff'
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
  return luminance > 0.4 ? '#1a1a1a' : '#ffffff'
}

/** 큰 갈림길 표지 모양 — 같은 해 여러 종류면 앞선 것 */
const GLYPH_ORDER: FlowEventKind[] = ['union', 'dissolve', 'unify', 'split']

function Glyph({ kind, x, y, color }: { kind: FlowEventKind; x: number; y: number; color: string }) {
  const size = 4.5
  if (kind === 'unify') return <circle cx={x} cy={y} r={size} fill={color} />
  if (kind === 'union')
    return (
      <g>
        <circle cx={x} cy={y} r={size} fill="none" stroke={color} strokeWidth={1.5} />
        <circle cx={x} cy={y} r={1.6} fill={color} />
      </g>
    )
  const diamond = `M${x},${y - size - 0.5} L${x + size + 0.5},${y} L${x},${y + size + 0.5} L${x - size - 0.5},${y} Z`
  if (kind === 'dissolve') return <path d={diamond} fill="none" stroke={color} strokeWidth={1.5} />
  return <path d={diamond} fill={color} />
}

export function SuccessionFlow({
  flow,
  atlas,
  plan,
  isDark,
  year,
  roots,
  selectedId,
  onChangeRoot,
  onJumpYear,
  onSelectCountry,
  onHoverCountry,
  onOpenEvent,
}: Props) {
  const theme = useTheme()
  const chartRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(960)
  const [hoverYear, setHoverYear] = useState<number | null>(null)
  const [hoverLaneId, setHoverLaneId] = useState<string | null>(null)

  // 짚은 띠 → 큰 지도 강조 (흐름이 사라지면 놓는다)
  useEffect(() => {
    onHoverCountry(hoverLaneId)
  }, [hoverLaneId, onHoverCountry])
  useEffect(() => () => onHoverCountry(null), [onHoverCountry])

  useEffect(() => {
    const element = chartRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width
      if (next) setWidth(Math.max(MIN_CHART_WIDTH, Math.floor(next)))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { minYear, maxYear } = flow
  const span = maxYear - minYear
  const xOf = (value: number) => PAD_X + ((value - minYear) / span) * (width - PAD_X * 2)

  // 가로로 넘길 만큼 좁으면 지금 연도가 보이게 옮긴다
  useEffect(() => {
    const element = chartRef.current
    if (!element || element.scrollWidth <= element.clientWidth) return
    if (year < minYear || year >= maxYear) return
    const target = PAD_X + ((year - minYear) / span) * (width - PAD_X * 2)
    if (target < element.scrollLeft + 40 || target > element.scrollLeft + element.clientWidth - 40) {
      element.scrollTo({ left: Math.max(0, target - element.clientWidth / 2), behavior: 'smooth' })
    }
  }, [year, minYear, maxYear, span, width])
  const scale = flow.maxArea > 0 ? BAND_MAX / flow.maxArea : 0
  const thickness = (area: number) => (area > 0 ? Math.max(BAND_MIN, area * scale) : 0)
  const areaAt = (lane: FlowLane, value: number) => lane.areas[value - minYear] ?? 0

  // 줄 배치 — 이름(11px 글자)이 다음 나라 띠와 겹치지 않게 폭에 맞춰 다시 짠다
  const rows = useMemo(
    () => layoutRows(flow.lanes, flow.transfers, (LABEL_CHAR_PX * span) / (width - PAD_X * 2)),
    [flow.lanes, flow.transfers, span, width],
  )
  const rowOf = (lane: FlowLane) => rows.get(lane.id) ?? 0

  // 줄 높이 — 그 줄에 오는 나라 중 가장 두꺼운 띠에 맞춘다
  const layout = useMemo(() => {
    const plotTop = TIER_COUNT * TIER_HEIGHT + AXIS_HEIGHT + 6
    const rowCount = Math.max(0, ...rows.values()) + 1
    const rowBands = Array.from({ length: rowCount }, (_, row) =>
      Math.max(
        BAND_MIN,
        ...flow.lanes
          .filter((lane) => rows.get(lane.id) === row)
          .map((lane) => Math.max(BAND_MIN, lane.maxArea * (flow.maxArea > 0 ? BAND_MAX / flow.maxArea : 0))),
      ),
    )
    const rowTops: number[] = []
    let cursor = plotTop
    for (const band of rowBands) {
      rowTops.push(cursor)
      cursor += LABEL_HEIGHT + band + ROW_PAD
    }
    return {
      plotTop,
      rowTops,
      rowBands,
      centers: rowBands.map((band, row) => rowTops[row] + LABEL_HEIGHT + band / 2),
      height: cursor + 4,
    }
  }, [flow, rows])

  const center = (lane: FlowLane) => layout.centers[rowOf(lane)]
  const laneById = useMemo(() => new Map(flow.lanes.map((lane) => [lane.id, lane])), [flow.lanes])

  // 띠 — 해마다 두께가 바뀌는 계단
  const bandPaths = flow.lanes.flatMap((lane) =>
    lane.segments.map((segment) => {
      const top: string[] = []
      const bottom: string[] = []
      for (let value = segment.start; value < segment.end; value += 1) {
        const half = thickness(areaAt(lane, value)) / 2
        const left = xOf(value)
        const right = xOf(value + 1)
        top.push(`${left.toFixed(1)},${(center(lane) - half).toFixed(1)} ${right.toFixed(1)},${(center(lane) - half).toFixed(1)}`)
        bottom.unshift(`${right.toFixed(1)},${(center(lane) + half).toFixed(1)} ${left.toFixed(1)},${(center(lane) + half).toFixed(1)}`)
      }
      return { key: `${lane.id}-${segment.start}`, lane, segment, pathData: `M${top.join(' L')} L${bottom.join(' L')} Z` }
    }),
  )

  // 곡선 — 보낸 띠의 위에서부터, 받는 띠의 위에서부터 차곡차곡
  const ribbons = useMemo(() => {
    const sourceOffsets = new Map<string, number>()
    const destOffsets = new Map<string, number>()
    const list: Array<{ key: string; pathData: string; fill: string; title: string }> = []
    const internal = flow.transfers
      .filter((transfer) => transfer.fromInside && transfer.toInside)
      .map((transfer) => ({ transfer, from: laneById.get(transfer.fromId!)!, to: laneById.get(transfer.toId!)! }))
      .filter(({ from, to }) => from && to)
      .sort((left, right) => left.transfer.year - right.transfer.year || center(left.to) - center(right.to))
    for (const { transfer, from, to } of internal) {
      if (rowOf(from) === rowOf(to)) continue
      const ribbonWidth = Math.max(1.5, transfer.area * scale)
      const sourceKey = `${transfer.year}|${from.id}`
      const destKey = `${transfer.year}|${to.id}`
      const sourceTop = center(from) - thickness(areaAt(from, transfer.year - 1)) / 2 + (sourceOffsets.get(sourceKey) ?? 0)
      const destTop = center(to) - thickness(areaAt(to, transfer.year)) / 2 + (destOffsets.get(destKey) ?? 0)
      sourceOffsets.set(sourceKey, (sourceOffsets.get(sourceKey) ?? 0) + ribbonWidth)
      destOffsets.set(destKey, (destOffsets.get(destKey) ?? 0) + ribbonWidth)
      const x = xOf(transfer.year)
      const left = x - RIBBON_DX
      const right = x + RIBBON_DX
      list.push({
        key: `${transfer.year}-${from.id}-${to.id}`,
        fill: to.fill,
        title: `${formatYear(transfer.year)} · ${from.name} → ${to.name} · ${transfer.regionNames.join(', ')}`,
        pathData: [
          `M${left},${sourceTop}`,
          `C${x},${sourceTop} ${x},${destTop} ${right},${destTop}`,
          `L${right},${destTop + ribbonWidth}`,
          `C${x},${destTop + ribbonWidth} ${x},${sourceTop + ribbonWidth} ${left},${sourceTop + ribbonWidth}`,
          'Z',
        ].join(' '),
      })
    }
    return list
  }, [flow, laneById, width, layout, rows])

  // ▲▽ 바깥과 주고받은 땅 — 띠 아래(위는 나라 이름 자리)
  const stubs = flow.transfers
    .filter((transfer) => transfer.fromInside !== transfer.toInside)
    .flatMap((transfer) => {
      const inbound = transfer.toInside
      const lane = laneById.get((inbound ? transfer.toId : transfer.fromId)!)
      if (!lane) return []
      const x = xOf(transfer.year)
      const half = thickness(areaAt(lane, inbound ? transfer.year : transfer.year - 1)) / 2
      const bottom = center(lane) + half
      const points = inbound
        ? `${x - 3.5},${bottom + 8} ${x + 3.5},${bottom + 8} ${x},${bottom + 1.5}`
        : `${x - 3.5},${bottom + 1.5} ${x + 3.5},${bottom + 1.5} ${x},${bottom + 8}`
      const other = inbound ? transfer.fromName : transfer.toName
      return [
        {
          key: `${transfer.year}-${transfer.fromId}-${transfer.toId}`,
          points,
          inbound,
          title: `${formatYear(transfer.year)} · ${inbound ? `${other ?? '주인 없음'} → ${lane.name}` : `${lane.name} → ${other ?? '주인 없음'}`} · ${transfer.regionNames.join(', ')}${inbound ? '' : ' (떨어져 나감)'}`,
        },
      ]
    })

  // 표지 — 큰 갈림길은 이름(연도)과 함께 4단으로 엇갈려 놓는다
  const markers = useMemo(() => {
    const tierEnds = new Array<number>(TIER_COUNT).fill(-Infinity)
    return flow.events
      .filter((event) => event.kinds.some((kind) => kind !== 'conquest' && kind !== 'breakaway'))
      .map((event) => {
        const x = xOf(event.year)
        if (!event.major)
          return { event, x, tier: TIER_COUNT - 1, glyph: null as FlowEventKind | null, showYear: false }
        const labelWidth = 10 + formatYear(event.year).length * 6.4
        let tier = tierEnds.findIndex((end) => end + 4 <= x - 5)
        // 네 단이 다 차면 연도 없이 표지만(연도는 짚으면 보인다)
        const showYear = tier >= 0
        if (tier < 0) tier = tierEnds.indexOf(Math.min(...tierEnds))
        tierEnds[tier] = x - 5 + (showYear ? labelWidth : 10)
        const glyph = GLYPH_ORDER.find((kind) => event.kinds.includes(kind)) ?? 'split'
        return { event, x, tier, glyph, showYear }
      })
  }, [flow.events, width])

  const ticks = useMemo(() => {
    const step = tickStep(span)
    const list: number[] = []
    for (let value = Math.ceil(minYear / step) * step; value < maxYear; value += step) list.push(value)
    return list
  }, [minYear, maxYear, span])

  const eventByYear = useMemo(() => new Map(flow.events.map((event) => [event.year, event])), [flow.events])

  /** 짚은 자리 → 연도와 그 줄에서 그해 땅을 가진 나라 (가로로 넘겨도 맞게 그림 기준) */
  const pointerAt = (clientX: number, clientY: number): { year: number; laneId: string | null } | null => {
    const box = svgRef.current?.getBoundingClientRect()
    if (!box) return null
    const ratio = (clientX - box.left - PAD_X) / (width - PAD_X * 2)
    const picked = Math.min(maxYear - 1, Math.max(minYear, Math.floor(minYear + ratio * span)))
    const localY = clientY - box.top
    const row = layout.rowTops.findIndex(
      (top, index) => localY >= top && localY < top + LABEL_HEIGHT + layout.rowBands[index] + ROW_PAD,
    )
    const lane =
      row < 0 ? null : flow.lanes.find((candidate) => rowOf(candidate) === row && areaAt(candidate, picked) > 0)
    return { year: picked, laneId: lane?.id ?? null }
  }

  const jumpWith = (event: FlowEvent) => onJumpYear(event.year)
  const ink = theme.colors.text.primary
  const muted = theme.colors.text.tertiary
  const grid = theme.colors.border.light
  const surface = theme.colors.background.primary

  const hoverLanes =
    hoverYear == null
      ? []
      : flow.lanes
          .filter((lane) => areaAt(lane, hoverYear) > 0)
          .sort((left, right) => rowOf(left) - rowOf(right))
  const hoverTotal = hoverYear == null ? 0 : flow.totalAreas[hoverYear - minYear] ?? 0
  const hoverEvent = hoverYear == null ? null : eventByYear.get(hoverYear) ?? null

  return (
    <Section aria-label={`${flow.rootName} 계승 흐름`}>
      <Head>
        <HeadTitle>계승 흐름</HeadTitle>
        {roots.length > 1 ? (
          <RootSelect
            value={flow.rootId}
            onChange={(changeEvent) => onChangeRoot(changeEvent.target.value)}
            aria-label="흐름을 볼 왕국"
          >
            {roots.map((root) => (
              <option key={root.id} value={root.id}>
                {root.name}
              </option>
            ))}
          </RootSelect>
        ) : (
          <HeadRoot>{flow.rootName} 계열</HeadRoot>
        )}
        <Legend aria-label="범례">
          <LegendItem>
            <svg width="10" height="10" aria-hidden>
              <Glyph kind="split" x={5} y={5} color={ink} />
            </svg>
            분할
          </LegendItem>
          <LegendItem>
            <svg width="10" height="10" aria-hidden>
              <Glyph kind="unify" x={5} y={5} color={ink} />
            </svg>
            통일
          </LegendItem>
          <LegendItem>
            <svg width="10" height="10" aria-hidden>
              <Glyph kind="union" x={5} y={5} color={ink} />
            </svg>
            한 군주 아래 재통일
          </LegendItem>
          <LegendItem>
            <svg width="10" height="10" aria-hidden>
              <Glyph kind="dissolve" x={5} y={5} color={ink} />
            </svg>
            해체
          </LegendItem>
          <LegendItem>▲ 바깥에서 들어온 땅 · ▽ 떨어져 나간 땅</LegendItem>
          <LegendItem>띠 두께 = 다스린 땅 넓이(개략)</LegendItem>
        </Legend>
      </Head>

      <Chart ref={chartRef}>
        <svg
          ref={svgRef}
          width={width}
          height={layout.height}
          role="img"
          aria-label={`${flow.rootName} 계열이 ${formatYear(minYear)}년부터 ${formatYear(maxYear - 1)}년까지 나뉘고 합쳐진 흐름`}
        >
          {/* 눈금 */}
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={xOf(tick)}
                x2={xOf(tick)}
                y1={layout.plotTop - 2}
                y2={layout.height - 4}
                stroke={grid}
                strokeWidth={1}
              />
              <text
                x={xOf(tick)}
                y={TIER_COUNT * TIER_HEIGHT + 12}
                textAnchor="middle"
                fontSize={10.5}
                fill={muted}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatYear(tick)}
              </text>
            </g>
          ))}

          {/* 한 군주 아래 묶인 기간 */}
          {flow.unions.map((union) => {
            const unionRows = union.laneIds.map((id) => rows.get(id) ?? 0)
            const top = Math.min(...unionRows.map((row) => layout.rowTops[row])) - 2
            const bottom = Math.max(
              ...unionRows.map((row) => layout.rowTops[row] + LABEL_HEIGHT + layout.rowBands[row]),
            ) + 3
            const left = xOf(union.start) - 2
            const right = Math.max(xOf(union.end) + 2, left + 8)
            return (
              <rect
                key={`${union.start}-${union.label}`}
                x={left}
                y={top}
                width={right - left}
                height={bottom - top}
                rx={4}
                fill={ink}
                fillOpacity={0.05}
                stroke={theme.colors.text.secondary}
                strokeDasharray="3 2"
                strokeWidth={1}
              >
                <title>{`${formatYear(union.start)}~${formatYear(union.end)} · ${union.label} 한 사람이 ${union.laneIds
                  .map((id) => laneById.get(id)?.name)
                  .filter(Boolean)
                  .join('·')}을 함께 다스림`}</title>
              </rect>
            )
          })}

          {/* 옮겨 간 땅 */}
          {ribbons.map((ribbon) => (
            <path key={ribbon.key} d={ribbon.pathData} fill={ribbon.fill} fillOpacity={0.6}>
              <title>{ribbon.title}</title>
            </path>
          ))}

          {/* 나라 띠 */}
          {bandPaths.map(({ key, lane, pathData }) => (
            <path
              key={key}
              d={pathData}
              fill={lane.fill}
              fillOpacity={hoverLaneId && hoverLaneId !== lane.id ? 0.35 : 1}
              stroke={lane.id === selectedId ? ink : surface}
              strokeWidth={lane.id === selectedId ? 1.5 : 0.5}
            />
          ))}

          {/* 다스린 이 — 띠가 두껍고 자리가 넉넉할 때만 */}
          {flow.lanes.flatMap((lane) =>
            lane.rulerLabels.flatMap((piece) => {
              const left = xOf(piece.start)
              const right = xOf(piece.end)
              const band = thickness(areaAt(lane, piece.start))
              const needed = piece.label.length * 6.2 + 8
              if (band < 12 || right - left < needed) return []
              return [
                <text
                  key={`${lane.id}-${piece.start}-${piece.label}`}
                  x={left + 4}
                  y={center(lane) + 3.5}
                  fontSize={10}
                  fontWeight={700}
                  fill={inkOn(lane.fill)}
                  pointerEvents="none"
                >
                  {piece.label}
                </text>,
              ]
            }),
          )}

          {/* 나라 이름 — 처음과 오래 비었다 다시 나올 때 */}
          {flow.lanes.flatMap((lane) =>
            lane.segments
              .filter((segment, index) => index === 0 || segment.start - lane.segments[index - 1].end > 20)
              .map((segment) => {
                const x = xOf(segment.start)
                const nearEnd = x > width - 120
                return (
                  <text
                    key={`${lane.id}-name-${segment.start}`}
                    x={nearEnd ? xOf(segment.end) : x + 1}
                    y={layout.rowTops[rowOf(lane)] + 10}
                    textAnchor={nearEnd ? 'end' : 'start'}
                    fontSize={11}
                    fontWeight={600}
                    fill={theme.colors.text.secondary}
                    pointerEvents="none"
                  >
                    {lane.name}
                  </text>
                )
              }),
          )}

          {stubs.map((stub) => (
            <polygon
              key={stub.key}
              points={stub.points}
              fill={stub.inbound ? muted : 'none'}
              stroke={muted}
              strokeWidth={stub.inbound ? 0 : 1}
            >
              <title>{stub.title}</title>
            </polygon>
          ))}

          {/* 지금 지도 연도 */}
          {year >= minYear && year < maxYear && (
            <line
              x1={xOf(year + 0.5)}
              x2={xOf(year + 0.5)}
              y1={layout.plotTop - 4}
              y2={layout.height - 2}
              stroke={ink}
              strokeWidth={2}
              pointerEvents="none"
            />
          )}

          {/* 짚은 연도 */}
          {hoverYear != null && (
            <line
              x1={xOf(hoverYear + 0.5)}
              x2={xOf(hoverYear + 0.5)}
              y1={layout.plotTop - 4}
              y2={layout.height - 2}
              stroke={muted}
              strokeWidth={1}
              strokeDasharray="2 2"
              pointerEvents="none"
            />
          )}

          {/* 짚기·누르기 받는 판 */}
          <rect
            x={PAD_X}
            y={layout.plotTop - 4}
            width={width - PAD_X * 2}
            height={layout.height - layout.plotTop + 4}
            fill="transparent"
            style={{ cursor: hoverLaneId ? 'pointer' : 'crosshair' }}
            onMouseMove={(moveEvent) => {
              const point = pointerAt(moveEvent.clientX, moveEvent.clientY)
              setHoverYear(point?.year ?? null)
              setHoverLaneId(point?.laneId ?? null)
            }}
            onMouseLeave={() => {
              setHoverYear(null)
              setHoverLaneId(null)
            }}
            onClick={(clickEvent) => {
              const point = pointerAt(clickEvent.clientX, clickEvent.clientY)
              if (!point) return
              if (point.laneId) onSelectCountry(point.laneId)
              onJumpYear(point.year)
            }}
          />

          {/* 갈림길 표지 */}
          {markers.map(({ event, x, tier, glyph, showYear }) => {
            const y = tier * TIER_HEIGHT + 8
            const label = `${formatYear(event.year)}년 ${event.title} — ${event.details.join(' / ')}${event.eventTitle ? ` · ${event.eventTitle}` : ''}`
            return (
              <MarkerGroup
                key={event.year}
                role="button"
                tabIndex={0}
                aria-label={label}
                onClick={() => jumpWith(event)}
                onKeyDown={(keyEvent) => {
                  if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                    keyEvent.preventDefault()
                    jumpWith(event)
                  }
                }}
                onMouseEnter={() => setHoverYear(event.year)}
                onMouseLeave={() => setHoverYear(null)}
              >
                <title>{label}</title>
                {glyph ? (
                  <>
                    <line
                      x1={x}
                      x2={x}
                      y1={y + 5}
                      y2={layout.plotTop - 2}
                      stroke={grid}
                      strokeWidth={1}
                    />
                    <rect x={x - 7} y={y - 7} width={14 + formatYear(event.year).length * 6.4} height={14} fill="transparent" />
                    <Glyph kind={glyph} x={x} y={y} color={event.year === year ? ink : theme.colors.text.secondary} />
                    {showYear && (
                      <text
                        x={x + 7}
                        y={y + 3.5}
                        fontSize={10.5}
                        fontWeight={event.year === year ? 700 : 600}
                        fill={event.year === year ? ink : theme.colors.text.secondary}
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {formatYear(event.year)}
                      </text>
                    )}
                  </>
                ) : (
                  <>
                    <rect x={x - 5} y={layout.plotTop - 9} width={10} height={9} fill="transparent" />
                    <circle cx={x} cy={layout.plotTop - 4} r={2.2} fill={muted} />
                  </>
                )}
              </MarkerGroup>
            )
          })}
        </svg>

        {hoverYear != null && (
          <Tooltip
            style={{
              left: Math.min(width - 260, Math.max(0, xOf(hoverYear) + 12)),
              top: layout.plotTop,
            }}
            role="status"
          >
            <TooltipYear>
              {formatYear(hoverYear)}년{hoverEvent ? ` · ${hoverEvent.title}` : ''}
            </TooltipYear>
            {hoverEvent &&
              hoverEvent.details.slice(0, 3).map((detail) => <TooltipDetail key={detail}>{detail}</TooltipDetail>)}
            {hoverLaneId && <TooltipHint>누르면 이 나라를 지도에서 고릅니다</TooltipHint>}
            {hoverLanes.map((lane) => {
              const ruler = lane.rulerLabels.find((piece) => piece.start <= hoverYear && hoverYear < piece.end)
              const share = hoverTotal > 0 ? Math.round((areaAt(lane, hoverYear) / hoverTotal) * 100) : 0
              return (
                <TooltipRow key={lane.id} $focused={lane.id === hoverLaneId}>
                  <Swatch style={{ background: lane.fill }} aria-hidden />
                  <TooltipName>{lane.name}</TooltipName>
                  <TooltipMeta>
                    {ruler ? `${ruler.label} · ` : ''}
                    {lane.counts[hoverYear - minYear]}곳 · {share}%
                  </TooltipMeta>
                </TooltipRow>
              )
            })}
          </Tooltip>
        )}
      </Chart>

      <KeyMaps flow={flow} atlas={atlas} plan={plan} isDark={isDark} year={year} onJumpYear={onJumpYear} />
      <Chronicle flow={flow} year={year} onJumpYear={onJumpYear} onOpenEvent={onOpenEvent} />
    </Section>
  )
}

// ── 핵심 연도 지도 카드 ─────────────────────────────────────

function KeyMaps({
  flow,
  atlas,
  plan,
  isDark,
  year,
  onJumpYear,
}: {
  flow: Flow
  atlas: RegionAtlas
  plan: ColorPlan
  isDark: boolean
  year: number
  onJumpYear: (year: number) => void
}) {
  const theme = useTheme()
  const stripRef = useRef<HTMLDivElement>(null)
  const hatchId = `succession-hatch-${useId().replace(/:/g, '')}`

  // 계열이 한 번이라도 가졌던 권역을 화면에 맞춘다
  const projection = useMemo(() => {
    const lineageRegionIds = new Set(
      atlas.holdings
        .filter((holding) => flow.lineageIds.has(holding.historicalCountryId) && holding.kind !== 'SUZERAIN')
        .map((holding) => holding.placeId),
    )
    const focus = atlas.regions.filter((region) => lineageRegionIds.has(region.id) && region.boundary)
    const points = focus.flatMap((region) => region.boundary!.coordinates.flat() as Array<[number, number]>)
    if (points.length === 0) return null
    const lats = points.map((point) => point[0])
    const lngs = points.map((point) => point[1])
    const minLat = Math.min(...lats)
    const maxLat = Math.max(...lats)
    const minLng = Math.min(...lngs)
    const maxLng = Math.max(...lngs)
    const lngScale = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
    const spanX = (maxLng - minLng) * lngScale
    const spanY = maxLat - minLat
    const fit = Math.min((MAP_WIDTH - 8) / spanX, (MAP_HEIGHT - 8) / spanY)
    const offsetX = (MAP_WIDTH - spanX * fit) / 2
    const offsetY = (MAP_HEIGHT - spanY * fit) / 2
    const project = ([lat, lng]: [number, number]): [number, number] => [
      offsetX + (lng - minLng) * lngScale * fit,
      offsetY + (maxLat - lat) * fit,
    ]
    const regions = atlas.regions
      .filter((region) => region.boundary)
      .map((region) => {
        const polygons = region.boundary!.coordinates as Array<Array<[number, number]>>
        // 이름표 자리 — 가장 넓은 조각의 점 평균
        const largest = [...polygons].sort((left, right) => polygonAreaKm2(right) - polygonAreaKm2(left))[0]
        const anchor = project([
          largest.reduce((sum, point) => sum + point[0], 0) / largest.length,
          largest.reduce((sum, point) => sum + point[1], 0) / largest.length,
        ])
        return {
          id: region.id,
          area: polygons.reduce((sum, polygon) => sum + polygonAreaKm2(polygon), 0),
          anchor,
          pathData: polygons
            .map(
              (polygon) =>
                `M${polygon.map((point) => project(point).map((value) => value.toFixed(1)).join(',')).join(' L')} Z`,
            )
            .join(' '),
        }
      })
    return { regions, regionById: new Map(regions.map((region) => [region.id, region])) }
  }, [atlas, flow.lineageIds])
  const regionPaths = projection?.regions ?? []

  const laneFill = useMemo(() => new Map(flow.lanes.map((lane) => [lane.id, lane.fill])), [flow.lanes])

  const cards = useMemo(
    () =>
      flow.keyYears.map((entry) => {
        const fills = new Map<string, string>()
        const holders = new Map<string, string>()
        for (const feature of buildRegionFeatures(atlas, entry.year, plan, isDark)) {
          const holderId = feature.holding.historicalCountryId
          holders.set(feature.regionId, holderId)
          fills.set(
            feature.regionId,
            laneFill.get(holderId) ?? theme.colors.background.quaternary,
          )
        }
        // 이름표 — 그 나라가 그해 가진 가장 넓은 권역 위에
        const labels = entry.focusIds.slice(0, 5).flatMap((countryId) => {
          const lane = flow.lanes.find((candidate) => candidate.id === countryId)
          const owned = [...holders.entries()]
            .filter(([, holderId]) => holderId === countryId)
            .map(([regionId]) => projection?.regionById.get(regionId))
            .filter((region): region is NonNullable<typeof region> => !!region)
            .sort((left, right) => right.area - left.area)
          if (!lane || owned.length === 0) return []
          return [{ id: countryId, text: shortName(lane.name), x: owned[0].anchor[0], y: owned[0].anchor[1] }]
        })
        const unionRegionIds = entry.union
          ? [...holders.entries()]
              .filter(([, holderId]) => entry.union!.laneIds.includes(holderId))
              .map(([regionId]) => regionId)
          : []
        return { ...entry, fills, labels, unionRegionIds }
      }),
    [flow.keyYears, flow.lanes, atlas, plan, isDark, laneFill, theme, projection],
  )

  const activeYear =
    year >= flow.minYear && year < flow.maxYear
      ? [...flow.keyYears].reverse().find((entry) => entry.year <= year)?.year ?? null
      : null

  // 지금 연도 카드가 보이게
  useEffect(() => {
    if (activeYear == null) return
    const strip = stripRef.current
    const card = strip?.querySelector<HTMLElement>(`[data-year="${activeYear}"]`)
    if (!strip || !card) return
    const left = card.offsetLeft - strip.offsetLeft
    if (left < strip.scrollLeft || left + card.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: Math.max(0, left - 24), behavior: 'smooth' })
    }
  }, [activeYear])

  return (
    <MapStrip ref={stripRef} aria-label="갈림길마다 그해 지도">
      {cards.map((card) => (
        <MapCard
          key={card.year}
          type="button"
          data-year={card.year}
          $active={card.year === activeYear}
          onClick={() => onJumpYear(card.year)}
          aria-label={`${formatYear(card.year)}년 ${card.title} — ${card.detail}. 지도를 그해로`}
          title={`${formatYear(card.year)} · ${card.title}\n${card.detail}`}
        >
          <svg width={MAP_WIDTH} height={MAP_HEIGHT} aria-hidden>
            <defs>
              <pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="5" stroke={theme.colors.text.primary} strokeWidth="1.4" strokeOpacity="0.55" />
              </pattern>
            </defs>
            <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill={theme.colors.background.secondary} />
            {regionPaths.map((region) => (
              <path
                key={region.id}
                d={region.pathData}
                fill={card.fills.get(region.id) ?? 'none'}
                stroke={card.fills.has(region.id) ? theme.colors.background.primary : theme.colors.border.light}
                strokeWidth={0.6}
              />
            ))}
            {/* 한 군주 아래 묶인 땅 — 왕국 색은 그대로, 위에 빗금 */}
            {card.unionRegionIds.map((regionId) => (
              <path key={`union-${regionId}`} d={projection?.regionById.get(regionId)?.pathData} fill={`url(#${hatchId})`} />
            ))}
            {card.labels.map((label) => (
              <MapLabel key={label.id} x={label.x} y={label.y} textAnchor="middle">
                {label.text}
              </MapLabel>
            ))}
            {card.union && (
              <MapLabel x={6} y={12} textAnchor="start">
                {`${card.union.label} 한 사람`}
              </MapLabel>
            )}
          </svg>
          <MapCaption>
            <MapYear>{formatYear(card.year)}</MapYear>
            <MapTitle>{card.title}</MapTitle>
          </MapCaption>
          <MapDetail>{card.detail}</MapDetail>
        </MapCard>
      ))}
    </MapStrip>
  )
}

// ── 연대기 ───────────────────────────────────────────────────

function Chronicle({
  flow,
  year,
  onJumpYear,
  onOpenEvent,
}: {
  flow: Flow
  year: number
  onJumpYear: (year: number) => void
  onOpenEvent: (eventId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [majorOnly, setMajorOnly] = useState(false)
  const listId = useId()
  const events = flow.events.filter((event) => !majorOnly || event.major)
  // 지금 연도에 해당하는 갈림길 — 그해 이전 마지막
  const currentYear = [...flow.events].reverse().find((event) => event.year <= year)?.year ?? null

  return (
    <ChronicleBox>
      <ChronicleHead>
        <ChronicleToggle
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? '연대기 접기' : '연대기 펼치기'} · 갈림길 {flow.events.length}개
        </ChronicleToggle>
        {open && (
          <ChronicleFilter>
            <input
              type="checkbox"
              checked={majorOnly}
              onChange={(changeEvent) => setMajorOnly(changeEvent.target.checked)}
            />
            큰 갈림길만(분할·통일·재통일·해체)
          </ChronicleFilter>
        )}
      </ChronicleHead>
      {open && (
        <ChronicleList id={listId}>
          {events.map((event) => (
            <ChronicleRow key={event.year} $current={event.year === currentYear} $major={event.major}>
              <ChronicleYear type="button" onClick={() => onJumpYear(event.year)} aria-label={`${formatYear(event.year)}년으로`}>
                {formatYear(event.year)}
              </ChronicleYear>
              <ChronicleKinds>
                {event.kinds.map((kind) => FLOW_EVENT_LABEL[kind]).join(' · ')}
              </ChronicleKinds>
              <ChronicleDetails>
                {event.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
                {event.eventId && event.eventTitle && (
                  <li>
                    <ChronicleEvent type="button" onClick={() => onOpenEvent(event.eventId!)}>
                      사건 · {event.eventTitle}
                    </ChronicleEvent>
                  </li>
                )}
              </ChronicleDetails>
            </ChronicleRow>
          ))}
        </ChronicleList>
      )}
    </ChronicleBox>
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
  margin-bottom: 4px;
`

const HeadTitle = styled.h2`
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HeadRoot = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RootSelect = styled.select`
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
`

const Legend = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-left: auto;
`

const LegendItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

const Chart = styled.div`
  position: relative;
  width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
`

const MarkerGroup = styled('g')`
  cursor: pointer;
  outline: none;
  &:focus-visible circle,
  &:focus-visible path {
    stroke: ${({ theme }) => theme.colors.text.primary};
    stroke-width: 2px;
  }
`

const Tooltip = styled.div`
  position: absolute;
  z-index: 2;
  width: 248px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
`

const TooltipYear = styled.div`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const TooltipDetail = styled.div`
  font-size: 11px;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const TooltipRow = styled.div<{ $focused: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: ${({ $focused }) => ($focused ? 700 : 400)};
`

const TooltipHint = styled.div`
  font-size: 10.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Swatch = styled.i`
  width: 9px;
  height: 9px;
  border-radius: 2px;
  flex-shrink: 0;
`

const TooltipName = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const TooltipMeta = styled.span`
  margin-left: auto;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`

const MapStrip = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 8px;
  padding-bottom: 4px;
  overflow-x: auto;
  scrollbar-width: thin;
`

const MapCard = styled.button<{ $active: boolean }>`
  flex: 0 0 auto;
  width: ${MAP_WIDTH + 2}px;
  padding: 0 0 6px;
  border-radius: 8px;
  border: 1px solid
    ${({ $active, theme }) => ($active ? theme.colors.text.primary : theme.colors.border.light)};
  background: ${({ theme }) => theme.colors.background.primary};
  overflow: hidden;
  cursor: pointer;
  text-align: left;
  svg {
    display: block;
  }
  &:hover {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 1px;
  }
`

const MapCaption = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 8px 0;
`

const MapYear = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
`

const MapTitle = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const MapDetail = styled.div`
  padding: 2px 8px 0;
  font-size: 10.5px;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 29px;
`

const MapLabel = styled.text`
  font-size: 9.5px;
  font-weight: 700;
  fill: ${({ theme }) => theme.colors.text.primary};
  stroke: ${({ theme }) => theme.colors.background.primary};
  stroke-width: 3px;
  stroke-linejoin: round;
  paint-order: stroke;
  pointer-events: none;
`

const ChronicleBox = styled.div`
  margin-top: 8px;
`

const ChronicleHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
`

const ChronicleToggle = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

const ChronicleFilter = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
`

const ChronicleList = styled.ol`
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  max-height: 320px;
  overflow-y: auto;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
`

const ChronicleRow = styled.li<{ $current: boolean; $major: boolean }>`
  display: grid;
  grid-template-columns: 48px 108px 1fr;
  gap: 10px;
  align-items: baseline;
  padding: 6px 4px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ $current, theme }) => ($current ? theme.colors.background.secondary : 'transparent')};
  color: ${({ $major, theme }) => ($major ? theme.colors.text.primary : theme.colors.text.secondary)};
  @media (max-width: 768px) {
    grid-template-columns: 48px 1fr;
    > ul {
      grid-column: 1 / -1;
    }
  }
`

const ChronicleYear = styled.button`
  padding: 0;
  border: none;
  background: none;
  font-size: 12.5px;
  font-weight: 700;
  color: inherit;
  font-variant-numeric: tabular-nums;
  text-align: left;
  cursor: pointer;
  text-decoration: underline;
  text-decoration-color: ${({ theme }) => theme.colors.border.light};
  text-underline-offset: 3px;
  &:hover {
    text-decoration-color: currentColor;
  }
`

const ChronicleKinds = styled.span`
  font-size: 12px;
  font-weight: 600;
`

const ChronicleDetails = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ChronicleEvent = styled.button`
  padding: 0;
  border: none;
  background: none;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
`
