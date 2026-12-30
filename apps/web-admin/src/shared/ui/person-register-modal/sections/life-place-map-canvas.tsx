/**
 * 생애 지도 캔버스 — 출생 → 사망 → 묘소 핀과 그 사이를 잇는 선(Leaflet). life-place-map이 늦게 불러온다.
 * 보기만 하는 지도다: 핀을 옮기는 일은 핀 창(HeadquartersPinPickerModal)에서만 한다 — 훑다가 잘못 눌러 위치가 바뀌지 않게.
 */
import { useEffect, useMemo, useRef } from 'react'

import Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapContainer, Marker, Polyline, TileLayer, ZoomControl, useMap } from 'react-leaflet'

import type { LifePin, LifePlaceRole, MapView } from './life-place-map'

interface LifePlaceMapCanvasProps {
  pins: LifePin[]
  /** 핀이 하나도 없을 때 볼 곳(국적 국가) */
  fallback: MapView
  focus: { role: LifePlaceRole; token: number } | null
  onPinClick: (role: LifePlaceRole) => void
}

/** 같은 자리의 핀은 하나로 — '출생 · 사망'이 겹쳐 글자가 가려지지 않게 */
interface PinSpot {
  key: string
  lat: number
  lng: number
  approximate: boolean
  pins: LifePin[]
}

function groupPins(pins: LifePin[]): PinSpot[] {
  const spots = new Map<string, PinSpot>()
  for (const pin of pins) {
    const key = `${pin.lat.toFixed(3)},${pin.lng.toFixed(3)}`
    const spot = spots.get(key)
    if (spot) {
      spot.pins.push(pin)
      spot.approximate = spot.approximate && pin.approximate
    } else {
      spots.set(key, { key, lat: pin.lat, lng: pin.lng, approximate: pin.approximate, pins: [pin] })
    }
  }
  return [...spots.values()]
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** 핀이 늘거나 옮겨지면 모두 보이게, 장소를 콕 집으면 그곳으로 */
function Viewport({ pins, fallback, focus }: Pick<LifePlaceMapCanvasProps, 'pins' | 'fallback' | 'focus'>) {
  const map = useMap()
  const isFirstRef = useRef(true)
  const pinsRef = useRef(pins)
  pinsRef.current = pins
  const signature = pins.map((pin) => `${pin.lat},${pin.lng},${pin.approximate}`).join('|')

  useEffect(() => {
    const animate = !isFirstRef.current && !prefersReducedMotion()
    isFirstRef.current = false
    const current = pinsRef.current
    if (current.length === 0) {
      map.setView([fallback.lat, fallback.lng], fallback.zoom, { animate })
      return
    }
    const maxZoom = current.every((pin) => pin.approximate) ? 6 : 8
    const bounds = Leaflet.latLngBounds(current.map((pin) => [pin.lat, pin.lng]))
    const options = { paddingTopLeft: [60, 42] as [number, number], paddingBottomRight: [60, 50] as [number, number], maxZoom }
    if (animate) map.flyToBounds(bounds, { ...options, duration: 0.8 })
    else map.fitBounds(bounds, { ...options, animate: false })
  }, [map, signature, fallback.lat, fallback.lng, fallback.zoom])

  useEffect(() => {
    if (!focus) return
    const pin = pinsRef.current.find((candidate) => candidate.role === focus.role)
    if (!pin) return
    const zoom = pin.approximate ? 6 : 11
    if (prefersReducedMotion()) map.setView([pin.lat, pin.lng], zoom)
    else map.flyTo([pin.lat, pin.lng], zoom, { duration: 0.8 })
  }, [map, focus])

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])

  return null
}

export default function LifePlaceMapCanvas({ pins, fallback, focus, onPinClick }: LifePlaceMapCanvasProps) {
  const spots = useMemo(() => groupPins(pins), [pins])
  return (
    <MapContainer
      center={[fallback.lat, fallback.lng]}
      zoom={fallback.zoom}
      minZoom={2}
      zoomControl={false}
      scrollWheelZoom={false}
      dragging={!Leaflet.Browser.mobile}
      worldCopyJump
      style={{ width: '100%', height: '100%' }}
    >
      <TileLayer
        attribution="&copy; Google Maps"
        url="https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=ko&gl=KR"
        subdomains={['0', '1', '2', '3']}
      />
      <ZoomControl position="topright" />
      <Viewport pins={pins} fallback={fallback} focus={focus} />
      {spots.length > 1 && (
        <Polyline
          positions={pins.map((pin) => [pin.lat, pin.lng])}
          className="life-route"
          pathOptions={{ weight: 2, dashArray: '2 7', lineCap: 'round' }}
          interactive={false}
        />
      )}
      {spots.map((spot) => (
        <Marker
          key={`${spot.key}:${spot.approximate}:${spot.pins.map((pin) => pin.role).join()}`}
          position={[spot.lat, spot.lng]}
          title={spot.pins.map((pin) => `${pin.title} ${pin.name}`).join(' · ')}
          icon={Leaflet.divIcon({
            className: 'life-pin',
            iconSize: [0, 0],
            // 고정 낱말만 넣는다 — 사용자가 적은 지명은 title(속성)로만
            html: `<span class="life-pin__label">${spot.pins.map((pin) => pin.short).join(' · ')}</span><span class="life-pin__dot${spot.approximate ? ' life-pin__dot--approx' : ''}"></span>`,
          })}
          eventHandlers={{ click: () => onPinClick(spot.pins[0].role) }}
        />
      ))}
    </MapContainer>
  )
}
