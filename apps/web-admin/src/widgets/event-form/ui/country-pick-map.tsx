/**
 * 참여 국가 지도 — 그해의 세계를 펼쳐 놓고 나라를 짚는다.
 *
 * 이름이 늘어선 표에서 체크하던 것을, 지도에서 나라를 누르면 땅에 불이 들어오는 일로 바꾼다.
 * - 핀 = 그해 있던 나라(역사 국가는 수도 자리, 현대 국가는 국기). 이름표는 겹치지 않는 만큼만 편다.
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

export interface CountryPickMapProps {
  pins: readonly CountryPin[]
  lands: readonly Land[] | null
  selectedKeys: ReadonlySet<string>
  /** 고른 나라의 진영색 — 없으면 기본색 */
  colorOf: (key: string) => string | null
  onToggle: (pin: CountryPin) => void
  /** 처음 비출 나라들(이미 골랐거나 사건명에서 읽은 나라) — 없으면 세계 */
  focusKeys?: ReadonlySet<string>
  /** 왼쪽 아래 작은 글(땅 어림·지도에 없는 나라) */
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
  focusKeys,
  caption,
  emptyText,
}: CountryPickMapProps) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 940, height: 400 })
  const [area, setArea] = useState<MapAreaKey | null>('world')
  const [view, setView] = useState<MapView>(() => fitBox(MAP_AREAS[0].box, 940, 400, 0))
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

  const areaRef = useRef(area)
  areaRef.current = area
  const clampRef = useRef(clampView)
  clampRef.current = clampView
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return undefined
    const measure = () => {
      const next = { width: frame.clientWidth || 940, height: frame.clientHeight || 400 }
      setSize(next)
      const shown = MAP_AREAS.find((item) => item.key === areaRef.current)
      setView((previous) =>
        clampRef.current(shown ? fitBox(shown.box, next.width, next.height, 0) : previous, next),
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  // 처음 한 번만 — 고르는 동안에는 지도가 저절로 움직이지 않는다
  const focusedRef = useRef(false)
  useEffect(() => {
    if (focusedRef.current || pins.length === 0) return
    focusedRef.current = true
    const points = pins.filter((pin) => focusKeys?.has(pin.key)).map((pin) => pin.point)
    if (points.length === 0) return
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const around = 22
    const box = {
      minX: Math.min(...xs) - around,
      maxX: Math.max(...xs) + around,
      minY: Math.min(...ys) - around,
      maxY: Math.max(...ys) + around,
    }
    setArea(null)
    setView(clampRef.current(fitBox(box, size.width, size.height, 0)))
  }, [focusKeys, pins, size])

  const goTo = (key: MapAreaKey) => {
    const target = MAP_AREAS.find((item) => item.key === key)
    if (!target) return
    setArea(key)
    setView(clampView(fitBox(target.box, size.width, size.height, 0)))
  }
  const zoomBy = (factor: number) => {
    setArea(null)
    setView((previous) => clampView({ ...previous, scale: previous.scale * factor }))
  }

  const pinsByLand = useMemo(() => {
    const byLand = new Map<string, CountryPin[]>()
    for (const pin of pins)
      for (const code of pin.landCodes) byLand.set(code, [...(byLand.get(code) ?? []), pin])
    return byLand
  }, [pins])

  const placed = pins.map((pin) => ({
    pin,
    selected: selectedKeys.has(pin.key),
    left: size.width / 2 + (pin.point.x - view.center.x) * view.scale,
    top:
      size.height / 2 +
      (pin.point.y - view.center.y) * view.scale +
      pin.stack * (PIN_HEIGHT + 3),
  }))
  const opened = openLabels(placed, size.width, size.height)

  const pickLand = (land: Land) => {
    if (dragRef.current?.moved) return
    const here = pinsByLand.get(land.code) ?? []
    if (here.length === 1) onToggle(here[0])
    else if (here.length > 1) {
      // 한 땅에 여러 나라가 있었다 — 다가가서 고르게 한다
      setArea(null)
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
      if (!start.moved) setArea(null)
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
    <Frame ref={frameRef} role="group" aria-label="지도에서 참여국 고르기" $dragging={dragging}>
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
              />
            )
          })}
        </World>
      </svg>

      {placed.map(({ pin, left, top, selected }) => {
        if (left < -90 || left > size.width + 90 || top < -20 || top > size.height + 20) return null
        const spot = opened.get(pin.key)
        return (
          <Pin
            key={pin.key}
            type="button"
            aria-pressed={selected}
            aria-label={selected ? `${pin.name} 참여국에서 빼기` : `${pin.name} 참여국으로 고르기`}
            $open={Boolean(spot)}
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
            onClick={() => onToggle(pin)}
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
            aria-pressed={area === item.key}
            onClick={() => goTo(item.key)}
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
    height: 340px;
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

const Pin = styled.button<{ $open: boolean; $aside: boolean; $still: boolean }>`
  position: absolute;
  left: 0;
  top: 0;
  z-index: ${({ $open }) => ($open ? 2 : 1)};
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
    inset: 7px;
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

  &[aria-pressed='true'] {
    z-index: 3;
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
}: {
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
    <Seat aria-hidden="true" viewBox={`${point.x - reach} ${point.y - reach} ${reach * 2} ${reach * 2}`}>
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
  width: 36px;
  height: 36px;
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
