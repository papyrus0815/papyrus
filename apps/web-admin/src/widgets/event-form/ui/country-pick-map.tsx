/**
 * 참여 국가 지도 — 그해의 세계를 펼쳐 놓고 나라를 짚는다.
 *
 * 이름이 늘어선 표에서 체크하던 것을, 지도에서 나라를 누르면 땅에 불이 들어오는 일로 바꾼다.
 * - 이름으로 고르는 일은 아래 나라 줄(nation-row)이 맡고, 지도는 어디인지와 고른 결과를 보여 준다.
 * - 핀 = 그해 있던 나라(역사 국가는 수도 자리, 현대 국가는 국기). 처음엔 고른 나라와 관계있는 나라만 이름을 펴고,
 *   나머지는 흐린 점으로 두었다가 다가가면(확대) 편다.
 * - 손가락에는 '마우스 올리기'가 없다 — 이름이 안 보이는 점은 첫 번째 누름에 이름을 보여 주고 두 번째에 고른다.
 * - 땅 = 그 나라가 있던 곳을 오늘날 국경으로 어림한 것(옛 국경 자료가 없다) — 지도에 그렇게 적어 둔다.
 * - 고른 나라의 땅은 진영색으로, 진영이 없으면 한 가지 색으로 켜진다.
 * - 나라를 골라도 지도는 움직이지 않는다. 마우스 휠은 페이지 스크롤을 가로채지 않게 쓰지 않는다.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { FiCheck, FiMinus, FiPlus } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import {
  type CountryPin,
  fitBox,
  MAP_AREAS,
  type MapAreaKey,
  type MapView,
  MAX_SCALE,
  openLabels,
  PIN_HEIGHT,
} from '../lib/country-pick-model'
import { type Land, WORLD_WIDTH } from '../lib/world-land'

const DEFAULT_COLOR = '#0284c7'
/** 유럽을 비출 때(약 4)보다 한 번 더 확대한 정도 */
const CLOSE_SCALE = 6

const areaBoxOf = (key: MapAreaKey) =>
  (MAP_AREAS.find((item) => item.key === key) ?? MAP_AREAS[0]).box

export interface CountryPickMapProps {
  pins: readonly CountryPin[]
  lands: readonly Land[] | null
  selectedKeys: ReadonlySet<string>
  /** 고른 나라의 진영색 — 없으면 기본색 */
  colorOf: (key: string) => string | null
  onToggle: (pin: CountryPin) => void
  /** 비추는 곳 — 끌거나 확대해서 벗어나도 나라 줄은 마지막으로 고른 곳을 따른다 */
  area: MapAreaKey
  onAreaChange: (area: MapAreaKey) => void
  /** 나라 줄에서 짚고 있는 나라 — 지도에서 이름을 펴 준다 */
  pointedKey?: string | null
  /** 왼쪽 아래 작은 글(땅은 어림한 것) */
  caption: string
  /** 세울 나라가 없을 때 가운데 안내 */
  emptyText?: string | null
}

export function CountryPickMap({
  pins,
  lands,
  selectedKeys,
  colorOf,
  onToggle,
  area,
  onAreaChange,
  pointedKey = null,
  caption,
  emptyText,
}: CountryPickMapProps) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 940, height: 400 })
  /** 손으로 끌거나 확대해 '비추는 곳'에서 벗어났는지 */
  const [roamed, setRoamed] = useState(false)
  const [view, setView] = useState<MapView>(() => fitBox(areaBoxOf(area), 940, 400, 0))
  /** 이름표가 접힌 나라 중 지금 이름을 보여 주는 나라(땅에 마우스를 올렸거나 손가락으로 한 번 누름) */
  const [peekKey, setPeekKey] = useState<string | null>(null)
  const touchRef = useRef(false)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ x: number; y: number; view: MapView; moved: boolean } | null>(null)

  const clampView = (next: MapView, frame = size): MapView => {
    // 세로는 늘 지도로 채우고, 세계 폭보다 더 멀어지지 않는다
    const scale = Math.max(Math.min(next.scale, MAX_SCALE), frame.width / WORLD_WIDTH)
    const halfWidth = frame.width / 2 / scale
    const halfHeight = frame.height / 2 / scale
    const between = (value: number, low: number, high: number) =>
      low > high ? (low + high) / 2 : Math.max(low, Math.min(high, value))
    return {
      scale,
      center: {
        x: between(next.center.x, halfWidth, WORLD_WIDTH - halfWidth),
        y: between(next.center.y, 80 + halfHeight, 760 - halfHeight),
      },
    }
  }

  const shownRef = useRef({ area, roamed })
  shownRef.current = { area, roamed }
  const clampRef = useRef(clampView)
  clampRef.current = clampView
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return undefined
    const measure = () => {
      const next = { width: frame.clientWidth || 940, height: frame.clientHeight || 400 }
      setSize(next)
      const shown = shownRef.current
      setView((previous) =>
        clampRef.current(
          shown.roamed ? previous : fitBox(areaBoxOf(shown.area), next.width, next.height, 0),
          next,
        ),
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  const shownAreaRef = useRef(area)
  const showArea = (key: MapAreaKey) => {
    shownAreaRef.current = key
    setRoamed(false)
    setPeekKey(null)
    setView(clampView(fitBox(areaBoxOf(key), size.width, size.height, 0)))
  }
  useEffect(() => {
    // 비출 곳이 밖에서 정해진 경우(사건명의 나라를 읽었을 때) — 나라를 고르는 동안에는 움직이지 않는다
    if (shownAreaRef.current !== area) showArea(area)
  })
  const zoomBy = (factor: number) => {
    setRoamed(true)
    setView((previous) => clampView({ ...previous, scale: previous.scale * factor }))
  }

  const pinsByLand = useMemo(() => {
    const byLand = new Map<string, CountryPin[]>()
    for (const pin of pins)
      for (const code of pin.landCodes) byLand.set(code, [...(byLand.get(code) ?? []), pin])
    return byLand
  }, [pins])

  /** 다가갔으면(대륙 하나를 비출 때보다 가까이) 모든 나라의 이름을 펴 본다 */
  const isClose = view.scale >= CLOSE_SCALE
  const standing = pins.flatMap((pin) => (pin.point ? [{ pin, point: pin.point }] : []))
  const placed = standing.map(({ pin, point }) => ({
    pin,
    selected: selectedKeys.has(pin.key),
    left: size.width / 2 + (point.x - view.center.x) * view.scale,
    top:
      size.height / 2 +
      (point.y - view.center.y) * view.scale +
      pin.stack * (PIN_HEIGHT + 3),
  }))
  const opened = openLabels(
    placed.filter(({ pin, selected }) => selected || isClose || pin.reason != null),
    size.width,
    size.height,
    [
      { left: 0, right: Math.min(392, size.width), top: 0, bottom: 46 },
      { left: 0, right: Math.min(230, size.width), top: size.height - 40, bottom: size.height },
      { left: size.width - 48, right: size.width, top: size.height - 82, bottom: size.height },
    ],
  )
  const pick = (pin: CountryPin) => {
    const byTouch = touchRef.current
    touchRef.current = false
    if (byTouch && !opened.has(pin.key) && peekKey !== pin.key) {
      setPeekKey(pin.key)
      return
    }
    onToggle(pin)
  }

  const pickLand = (land: Land) => {
    if (dragRef.current?.moved) return
    const here = pinsByLand.get(land.code) ?? []
    if (here.length === 1) pick(here[0])
    else if (here.length > 1) {
      // 한 땅에 여러 나라가 있었다 — 다가가서 고르게 한다
      setRoamed(true)
      setView(clampView(fitBox(land.box, size.width, size.height, 0.1)))
    }
  }

  useEffect(() => {
    if (!dragging) return undefined
    const move = (event: PointerEvent) => {
      const start = dragRef.current
      if (!start) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (!start.moved && Math.hypot(dx, dy) < 5) return
      if (!start.moved) setRoamed(true)
      start.moved = true
      setView(
        clampRef.current({
          scale: start.view.scale,
          center: {
            x: start.view.center.x - dx / start.view.scale,
            y: start.view.center.y - dy / start.view.scale,
          },
        }),
      )
    }
    const stop = () => setDragging(false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
  }, [dragging])

  return (
    <Frame
      ref={frameRef}
      role="group"
      aria-label="지도에서 참여국 고르기"
      $dragging={dragging}
      onPointerDownCapture={(event) => {
        touchRef.current = event.pointerType === 'touch'
      }}
      onKeyDownCapture={() => {
        touchRef.current = false
      }}
    >
      <svg
        width={size.width}
        height={size.height}
        aria-hidden="true"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          dragRef.current = { x: event.clientX, y: event.clientY, view, moved: false }
          setDragging(true)
        }}
      >
        <World
          $still={dragging}
          style={{
            transform: `translate(${size.width / 2 - view.center.x * view.scale}px, ${size.height / 2 - view.center.y * view.scale}px) scale(${view.scale})`,
          }}
        >
          {(lands ?? []).map((land, index) => {
            const here = pinsByLand.get(land.code) ?? []
            const lit = here.find((pin) => selectedKeys.has(pin.key))
            return (
              <LandShape
                key={land.code || `land-${index}`}
                d={land.path}
                $home={here.length > 0}
                $lit={Boolean(lit)}
                style={lit ? { fill: colorOf(lit.key) ?? DEFAULT_COLOR } : undefined}
                onClick={() => pickLand(land)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse' && here.length === 1) setPeekKey(here[0].key)
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType === 'mouse') setPeekKey(null)
                }}
              />
            )
          })}
        </World>
      </svg>

      {placed.map(({ pin, left, top, selected }) => {
        if (left < -90 || left > size.width + 90 || top < -20 || top > size.height + 20) return null
        const spot = opened.get(pin.key)
        const pointed = pointedKey === pin.key || (!spot && peekKey === pin.key)
        return (
          <Pin
            key={pin.key}
            type="button"
            aria-pressed={selected}
            aria-label={selected ? `${pin.name} 참여국에서 빼기` : `${pin.name} 참여국으로 고르기`}
            $open={Boolean(spot) || pointed}
            $pointed={pointed}
            $quiet={!selected && pin.reason == null}
            $aside={Boolean(spot && (spot.dx || spot.dy))}
            $still={dragging}
            style={
              {
                transform: `translate(${left}px, ${top}px)`,
                '--nation': colorOf(pin.key) ?? DEFAULT_COLOR,
                '--aside-x': `${spot?.dx ?? 0}px`,
                '--aside-y': `${spot?.dy ?? 0}px`,
              } as React.CSSProperties
            }
            onClick={() => pick(pin)}
          >
            <span className="dot" />
            <span className="label">
              {selected ? <FiCheck size={12} strokeWidth={3} /> : pin.flagEmoji && <i>{pin.flagEmoji}</i>}
              {pin.name}
            </span>
          </Pin>
        )
      })}

      <AreaBar role="group" aria-label="지도에서 비출 곳">
        {MAP_AREAS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={!roamed && area === item.key}
            onClick={() => {
              showArea(item.key)
              onAreaChange(item.key)
            }}
          >
            {item.label}
          </button>
        ))}
      </AreaBar>
      <ZoomBar>
        <button type="button" aria-label="지도 확대" onClick={() => zoomBy(1.7)}>
          <FiPlus size={15} />
        </button>
        <button type="button" aria-label="지도 축소" onClick={() => zoomBy(1 / 1.7)}>
          <FiMinus size={15} />
        </button>
      </ZoomBar>
      <Caption>{caption}</Caption>
      {emptyText && <EmptyNote>{emptyText}</EmptyNote>}
    </Frame>
  )
}

const glide = css`
  @media (prefers-reduced-motion: no-preference) {
    transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
  }
`

const Frame = styled.div<{ $dragging: boolean }>`
  position: relative;
  width: 100%;
  height: 400px;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#17212b' : '#e3eff6')};
  user-select: none;

  > svg {
    display: block;
    cursor: ${({ $dragging }) => ($dragging ? 'grabbing' : 'grab')};
    touch-action: pan-y;
  }

  @media (max-width: 768px) {
    height: 270px;
  }
`

const World = styled('g')<{ $still: boolean }>`
  transform-origin: 0 0;
  ${({ $still }) => !$still && glide}
`

const LandShape = styled.path<{ $home: boolean; $lit: boolean }>`
  vector-effect: non-scaling-stroke;
  stroke-width: 0.7px;
  stroke: ${({ theme }) => (theme.mode === 'dark' ? '#17212b' : '#d3e2ea')};
  fill: ${({ $home, theme }) =>
    theme.mode === 'dark' ? ($home ? '#3a4651' : '#29333d') : $home ? '#ffffff' : '#f0f4f3'};
  fill-opacity: ${({ $lit }) => ($lit ? 0.62 : 1)};
  cursor: ${({ $home }) => ($home ? 'pointer' : 'inherit')};
  transition: fill 0.35s ease, fill-opacity 0.35s ease;

  &:hover {
    ${({ $home, $lit, theme }) =>
      $home && !$lit && `fill: ${theme.mode === 'dark' ? '#4b5965' : '#dbeaf2'};`}
  }
`

const Pin = styled.button<{
  $open: boolean
  $aside: boolean
  $still: boolean
  $pointed: boolean
  $quiet: boolean
}>`
  position: absolute;
  left: 0;
  top: 0;
  z-index: ${({ $open, $pointed }) => ($pointed ? 5 : $open ? 2 : 1)};
  width: 0;
  height: 0;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  cursor: pointer;
  ${({ $still }) => !$still && glide}

  .dot {
    position: absolute;
    left: -11px;
    top: -11px;
    display: ${({ $open, $aside }) => ($open && !$aside ? 'none' : 'block')};
    width: 22px;
    height: 22px;
  }
  .dot::before {
    content: '';
    position: absolute;
    inset: ${({ $quiet }) => ($quiet ? 8 : 7)}px;
    opacity: ${({ $quiet }) => ($quiet ? 0.45 : 1)};
    border-radius: 50%;
    background: ${({ theme }) => (theme.mode === 'dark' ? '#dbe4ea' : '#51646f')};
    box-shadow: 0 0 0 2px ${({ theme }) => (theme.mode === 'dark' ? '#17212b' : '#ffffff')};
  }

  .label {
    position: absolute;
    left: var(--aside-x, 0);
    top: var(--aside-y, 0);
    transform: translate(-50%, -50%);
    display: ${({ $open }) => ($open ? 'inline-flex' : 'none')};
    align-items: center;
    gap: 4px;
    height: ${PIN_HEIGHT}px;
    padding: 0 9px;
    border-radius: 999px;
    white-space: nowrap;
    font-size: 12px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#232d36' : '#ffffff')};
    box-shadow: 0 0 0 1px
      ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.13)' : 'rgba(30, 60, 80, 0.14)')};
    transition: background-color 0.2s ease, color 0.2s ease;
  }
  .label i {
    font-style: normal;
    font-size: 14px;
    line-height: 1;
  }

  &:hover,
  &:focus-visible {
    z-index: 5;
    outline: none;
  }
  &:hover .label,
  &:focus-visible .label {
    display: inline-flex;
    box-shadow: 0 0 0 2px var(--nation);
  }
  ${({ $aside }) =>
    !$aside &&
    css`
      &:hover .dot,
      &:focus-visible .dot {
        opacity: 0;
      }
    `}

  ${({ $pointed }) =>
    $pointed &&
    css`
      .label {
        box-shadow: 0 0 0 2px var(--nation);
      }
    `}

  &[aria-pressed='true'] {
    z-index: ${({ $pointed }) => ($pointed ? 5 : 3)};
  }
  &[aria-pressed='true'] .dot::before {
    background: var(--nation);
    box-shadow: 0 0 0 2px #ffffff;
  }
  &[aria-pressed='true'] .label {
    color: #ffffff;
    background: var(--nation);
    box-shadow: 0 0 0 2px ${({ theme }) => (theme.mode === 'dark' ? '#17212b' : '#ffffff')};
  }
  @media (prefers-reduced-motion: no-preference) {
    &[aria-pressed='true'] .label {
      animation: nation-pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
  }
  @keyframes nation-pop {
    0% {
      transform: translate(-50%, -50%) scale(0.86);
    }
    100% {
      transform: translate(-50%, -50%) scale(1);
    }
  }
`

const floating = css`
  position: absolute;
  z-index: 6;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(27, 33, 39, 0.92)' : 'rgba(255, 255, 255, 0.94)'};
  box-shadow: 0 0 0 1px
    ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.09)' : 'rgba(30, 60, 80, 0.1)')};
`

const AreaBar = styled.div`
  ${floating}
  left: 12px;
  top: 12px;
  display: flex;
  gap: 2px;
  max-width: calc(100% - 24px);
  overflow-x: auto;
  scrollbar-width: none;
  padding: 3px;
  border-radius: 999px;

  button {
    flex: none;
    height: 26px;
    padding: 0 11px;
    border: none;
    border-radius: 999px;
    background: transparent;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
    cursor: pointer;
  }
  button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  button[aria-pressed='true'] {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.13)' : 'rgba(30, 60, 80, 0.09)'};
  }
`

const ZoomBar = styled.div`
  ${floating}
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  border-radius: 10px;

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.secondary};
    cursor: pointer;
  }
  button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Caption = styled.p`
  ${floating}
  left: 12px;
  bottom: 12px;
  max-width: calc(100% - 76px);
  box-sizing: border-box;
  margin: 0;
  padding: 4px 10px;
  border-radius: 10px;
  font-size: 11px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9fb0bc' : '#5a707d')};
  pointer-events: none;
`

const EmptyNote = styled.p`
  ${floating}
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  margin: 0;
  padding: 10px 16px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
`

/** 명단의 작은 지도 조각 — 국기가 없는 옛 나라를 이름 첫 글자 대신 '어디 있던 나라인지'로 알아본다 */
export function SeatTile({
  point,
  lands,
  color,
  size = 36,
}: {
  size?: number
  point: { x: number; y: number }
  lands: readonly Land[]
  color: string | null
}) {
  const reach = 26
  const near = lands.filter(
    ({ box }) =>
      box.maxX > point.x - reach &&
      box.minX < point.x + reach &&
      box.maxY > point.y - reach &&
      box.minY < point.y + reach,
  )
  return (
    <Seat
      aria-hidden="true"
      style={{ width: size, height: size }}
      viewBox={`${point.x - reach} ${point.y - reach} ${reach * 2} ${reach * 2}`}
    >
      {near.map((land, index) => (
        <path key={land.code || index} d={land.path} />
      ))}
      <circle cx={point.x} cy={point.y} r={6} style={{ fill: color ?? DEFAULT_COLOR }} />
    </Seat>
  )
}

const Seat = styled.svg`
  flex: none;
  box-sizing: border-box;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#2f3a44' : '#d3e2ea')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#17212b' : '#e3eff6')};

  path {
    fill: ${({ theme }) => (theme.mode === 'dark' ? '#46535f' : '#ffffff')};
    stroke: ${({ theme }) => (theme.mode === 'dark' ? '#17212b' : '#d3e2ea')};
    stroke-width: 0.6;
  }
  circle {
    stroke: #ffffff;
    stroke-width: 2.4;
  }
`
