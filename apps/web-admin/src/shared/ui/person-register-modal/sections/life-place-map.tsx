/**
 * 생애 지도 — 장소를 고르면 그 자리에 핀이 꽂히고, 태어난 곳에서 세상을 떠난 곳·묻힌 곳까지 이어진다.
 *
 * - 좌표가 있는 장소는 그 자리에, 없는 장소(등록 장소의 8할)는 지명으로 찾은 **대략의 위치**에 점선 핀으로.
 *   찾은 좌표는 보여 주기만 하고 값에는 넣지 않는다.
 * - 못 찾은 장소는 칩에서 바로 핀 창을 연다.
 * - 지도는 화면에 보일 때만 싣는다(폼은 숨은 단계도 마운트해 둔다).
 */
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'

import { useQueries } from '@tanstack/react-query'
import { FiMapPin } from 'react-icons/fi'
import styled from 'styled-components'

import { cityApi } from '@/shared/api/city'
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value'
import type { PlaceResult } from '@/shared/ui/place-autocomplete/place-autocomplete'

const LifePlaceMapCanvas = lazy(() => import('./life-place-map-canvas'))

export type LifePlaceRole = 'birth' | 'death' | 'burial'

export interface MapView {
  lat: number
  lng: number
  zoom: number
}

export interface LifePin {
  role: LifePlaceRole
  title: string
  /** 핀 이름표 — 출생·사망·안장 */
  short: string
  name: string
  lat: number
  lng: number
  approximate: boolean
}

export interface LifePlaceEntry {
  role: LifePlaceRole
  title: string
  place: PlaceResult | null
}

const SHORT_LABEL: Record<LifePlaceRole, string> = { birth: '출생', death: '사망', burial: '안장' }
const WORLD_VIEW: MapView = { lat: 30, lng: 40, zoom: 2 }

const nameOf = (entry: LifePlaceEntry) => entry.place?.shortName?.trim() ?? ''
const hasOwnCoordinates = (entry: LifePlaceEntry) =>
  entry.place?.latitude != null && entry.place?.longitude != null

/** 요소가 실제로 자리를 차지하는지 — 숨은 단계(display:none)면 false */
function useIsLaidOut(ref: React.RefObject<HTMLElement | null>) {
  const [isLaidOut, setIsLaidOut] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || isLaidOut || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (element.clientWidth > 0) setIsLaidOut(true)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, isLaidOut])
  return isLaidOut
}

interface LifePlaceMapProps {
  entries: LifePlaceEntry[]
  /** 국적 국가의 위치 — 장소를 고르기 전 지도가 여기서 열린다 */
  homePoint?: { lat: number; lng: number } | null
  /** 핀 창 열기. 지명으로 찾은 대략의 위치가 있으면 함께 넘겨 그 근처에서 시작한다 */
  onOpenPin: (role: LifePlaceRole, near: { lat: number; lng: number } | null) => void
}

export function LifePlaceMap({ entries, homePoint, onOpenPin }: LifePlaceMapProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const isLaidOut = useIsLaidOut(stageRef)
  const [focus, setFocus] = useState<{ role: LifePlaceRole; token: number } | null>(null)

  // 직접 입력은 치는 글자마다 값이 되므로 멈춘 뒤에 찾는다
  const lookupKey = useDebouncedValue(
    entries.map((entry) => (hasOwnCoordinates(entry) ? '' : nameOf(entry))).join('\n'),
    500,
  )
  const lookupNames = lookupKey.split('\n')
  const lookups = useQueries({
    queries: entries.map((_, index) => {
      const queryText = lookupNames[index] ?? ''
      return {
        queryKey: ['place-search', 'any', queryText],
        queryFn: () => cityApi.searchPlaces(queryText, undefined, { anyPlace: true }),
        enabled: isLaidOut && queryText.length >= 2,
        staleTime: 30 * 60_000,
      }
    }),
  })

  const located = entries.map((entry, index) => {
    const name = nameOf(entry)
    if (!name) return { entry, name, pin: null, isSearching: false }
    const base = { role: entry.role, title: entry.title, short: SHORT_LABEL[entry.role], name }
    if (hasOwnCoordinates(entry)) {
      const pin: LifePin = {
        ...base,
        lat: Number(entry.place?.latitude),
        lng: Number(entry.place?.longitude),
        approximate: false,
      }
      return { entry, name, pin, isSearching: false }
    }
    const isStale = lookupNames[index] !== name
    const hit = isStale ? undefined : lookups[index]?.data?.[0]
    const pin: LifePin | null = hit
      ? { ...base, lat: Number(hit.lat), lng: Number(hit.lng), approximate: true }
      : null
    return { entry, name, pin, isSearching: isStale || Boolean(lookups[index]?.isFetching) }
  })
  const chosen = located.filter((item) => item.name)
  const pinSignature = JSON.stringify(located.map((item) => item.pin).filter(Boolean))
  const pins = useMemo(() => JSON.parse(pinSignature) as LifePin[], [pinSignature])
  const fallback = homePoint ? { ...homePoint, zoom: 4 } : WORLD_VIEW

  return (
    <Stage ref={stageRef}>
      <Canvas>
        {isLaidOut && (
          <Suspense fallback={null}>
            <LifePlaceMapCanvas
              pins={pins}
              fallback={fallback}
              focus={focus}
              onPinClick={(role) => {
                const pin = pins.find((candidate) => candidate.role === role)
                onOpenPin(role, pin ? { lat: pin.lat, lng: pin.lng } : null)
              }}
            />
          </Suspense>
        )}
      </Canvas>
      {chosen.length === 0 ? (
        <Caption>
          <FiMapPin size={13} aria-hidden />
          장소를 고르면 여기에 핀이 꽂힙니다
        </Caption>
      ) : (
        <Chips role="group" aria-label="지도에서 볼 장소">
          {chosen.map(({ entry, name, pin, isSearching }) => {
            const status = pin
              ? pin.approximate
                ? '대략'
                : null
              : isSearching
                ? '찾는 중'
                : '핀 찍기'
            return (
              <Chip
                key={entry.role}
                type="button"
                aria-label={`${entry.title} ${name}${status ? ` · ${status}` : ''}`}
                title={
                  pin
                    ? pin.approximate
                      ? '지명으로 찾은 대략의 위치입니다. 정확한 자리는 지도 단추로 핀을 찍으세요'
                      : '핀을 찍은 위치로 이동'
                    : '지명으로 위치를 찾지 못했습니다. 눌러서 핀을 찍으세요'
                }
                onClick={() => {
                  if (pin) setFocus((prev) => ({ role: entry.role, token: (prev?.token ?? 0) + 1 }))
                  else onOpenPin(entry.role, null)
                }}
              >
                <strong>{SHORT_LABEL[entry.role]}</strong>
                <span>{name}</span>
                {status && <em>{status}</em>}
              </Chip>
            )
          })}
        </Chips>
      )}
    </Stage>
  )
}

const Stage = styled.div`
  position: relative;
  /* Leaflet 안쪽 z-index(최대 1000)가 아래 검색 목록 위로 올라오지 않게 가둔다 */
  isolation: isolate;
  z-index: 0;
  overflow: hidden;
`

const Canvas = styled.div`
  /* 지도 안쪽 층을 여기 가둬야 칩·안내 글이 지도 위에 선다 */
  position: relative;
  z-index: 0;
  isolation: isolate;
  height: 240px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1b1d21' : '#eef1f4')};

  @container life-layout (max-width: 560px) {
    height: 200px;
  }

  .leaflet-container {
    background: transparent;
    font: inherit;
  }
  /* 지도는 배경 — 다크에선 밝은 타일을 뒤집어 어둡게, 라이트에선 채도만 낮춘다 */
  .leaflet-tile-pane {
    filter: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'invert(1) hue-rotate(180deg) saturate(0.45) brightness(0.85) contrast(0.9)'
        : 'saturate(0.7)'};
  }
  && .leaflet-control-attribution {
    background: transparent;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 10px;

    a {
      color: inherit;
    }
  }
  .leaflet-bar {
    border: 1px solid ${({ theme }) => theme.colors.border.default};
    border-radius: 9px;
    overflow: hidden;
    box-shadow: none;

    a {
      width: 26px;
      height: 26px;
      line-height: 25px;
      font-size: 15px;
      font-weight: 500;
      color: ${({ theme }) => theme.colors.text.secondary};
      background: ${({ theme }) => theme.colors.background.primary};
      border-bottom-color: ${({ theme }) => theme.colors.border.light};
    }
    a.leaflet-disabled {
      color: ${({ theme }) => theme.colors.text.tertiary};
      background: ${({ theme }) => theme.colors.background.primary};
      opacity: 0.6;
    }
  }

  .life-route {
    stroke: ${({ theme }) => theme.colors.text.primary};
    stroke-opacity: 0.6;
  }
  .life-pin__dot {
    position: absolute;
    left: -7px;
    top: -7px;
    width: 14px;
    height: 14px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 3px solid ${({ theme }) => theme.colors.background.primary};
    background: ${({ theme }) => theme.colors.text.primary};
    box-shadow: 0 1px 5px rgba(0, 0, 0, 0.4);
  }
  .life-pin__dot--approx {
    border: 2px dashed ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.background.primary};
  }
  .life-pin__label {
    position: absolute;
    bottom: 12px;
    left: 0;
    transform: translateX(-50%);
    padding: 3px 9px;
    border-radius: 999px;
    background: ${({ theme }) => theme.colors.text.primary};
    color: ${({ theme }) => theme.colors.background.primary};
    font-size: 11.5px;
    font-weight: 700;
    line-height: 1.4;
    white-space: nowrap;
  }
`

const Caption = styled.p`
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 6px 12px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
  font-weight: 500;
  pointer-events: none;
`

const Chips = styled.div`
  position: absolute;
  left: 12px;
  right: 90px;
  bottom: 12px;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  pointer-events: none;
`

const Chip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 240px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  pointer-events: auto;

  strong {
    flex-shrink: 0;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  em {
    flex-shrink: 0;
    font-style: normal;
    font-size: 11px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  @container life-layout (max-width: 560px) {
    span {
      display: none;
    }
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`
