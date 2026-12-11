/**
 * 민족 지도 — 기원지·거주지(원), 이동(화살표 곡선), 세운·관련 나라(점).
 *
 * - 구글 지도 키(서버 설정 googleMapsWebApiKey)가 있으면 Google Maps JS SDK, 없거나 실패하면 Leaflet로 대신 그린다.
 * - '옛 지도'는 현대 국경·지명·도로를 숨긴 지형도 — 옛 민족 이야기에 현대 국경이 섞이지 않게.
 * - 연대 막대(year)에서 벗어난 도형은 지우지 않고 옅게 — 앞뒤 흐름이 보이게.
 * - onMapClick이 있으면 지도를 눌러 좌표를 고른다(기록 입력).
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Circle as LeafletCircle,
  CircleMarker,
  MapContainer,
  Polyline as LeafletPolyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import styled, { useTheme } from 'styled-components'

import { loadGoogleMapsJsSdk } from '@/shared/lib/person-place-google-map.lib'

import {
  boundsOfFeatures,
  type EthnicityMapFeature,
  isActiveInYear,
  MAP_LAYER_COLOR,
} from '../model/ethnicity-map-model'

export type EthnicityMapStyle = 'ancient' | 'modern' | 'satellite'

interface EthnicityMapProps {
  features: EthnicityMapFeature[]
  /** 연대 막대 — null이면 전 시기 */
  year: number | null
  selectedId?: string | null
  onSelectFeature?: (featureId: string) => void
  onMapClick?: (latitude: number, longitude: number) => void
  mapStyle?: EthnicityMapStyle
  /** px 또는 CSS 길이 (예: 'calc(100vh - 180px)') */
  height?: number | string
  /** 도형이 없을 때 보여 줄 중심 */
  fallbackCenter?: [number, number]
}

/** 구글 '옛 지도' — 현대 행정 경계·지명·도로·시설을 숨기고 양피지 톤으로 */
const HIDE_MODERN = [
  { featureType: 'administrative', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'labels', stylers: [{ visibility: 'off' }] },
]
const ANCIENT_GOOGLE_STYLES_LIGHT = [
  ...HIDE_MODERN,
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#efe8d8' }] },
  { featureType: 'landscape.natural.terrain', elementType: 'geometry', stylers: [{ color: '#e4dac4' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c9d6d8' }] },
]
const ANCIENT_GOOGLE_STYLES_DARK = [
  ...HIDE_MODERN,
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#2a2925' }] },
  { featureType: 'landscape.natural.terrain', elementType: 'geometry', stylers: [{ color: '#34322c' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#1a2224' }] },
]

let cachedGoogleKey: Promise<string | null> | null = null

function loadGoogleKey(): Promise<string | null> {
  if (!cachedGoogleKey) {
    cachedGoogleKey = import('@/shared/api/place')
      .then(({ placeApi }) => placeApi.getConfig())
      .then((config) => config.googleMapsWebApiKey ?? null)
      .catch(() => null)
  }
  return cachedGoogleKey
}

/** 도형 모양이 바뀔 때만 범위를 다시 맞춘다(연대 막대·선택으로는 움직이지 않게) */
function shapeSignature(features: EthnicityMapFeature[]): string {
  return features
    .map((feature) =>
      feature.shape === 'route'
        ? `${feature.id}:${feature.path.flat().join(',')}`
        : `${feature.id}:${feature.latitude},${feature.longitude}`,
    )
    .join('|')
}

export function EthnicityMap(props: EthnicityMapProps) {
  const [googleKey, setGoogleKey] = useState<string | null | undefined>(undefined)
  const [googleFailed, setGoogleFailed] = useState(false)

  useEffect(() => {
    let alive = true
    void loadGoogleKey().then((key) => {
      if (alive) setGoogleKey(key)
    })
    return () => {
      alive = false
    }
  }, [])

  const height = props.height ?? 420
  const isDark = useTheme().mode === 'dark'
  if (googleKey === undefined) return <MapFrame style={{ height }} aria-busy="true" />
  if (googleKey && !googleFailed) {
    return (
      <GoogleEthnicityMap
        {...props}
        height={height}
        isDark={isDark}
        apiKey={googleKey}
        onSdkError={() => setGoogleFailed(true)}
      />
    )
  }
  return <LeafletEthnicityMap {...props} height={height} isDark={isDark} />
}

// ── Google Maps ──

/* eslint-disable @typescript-eslint/no-explicit-any -- Google Maps JS SDK는 스크립트로 불러와 타입이 없다 */
function GoogleEthnicityMap({
  features,
  year,
  selectedId,
  onSelectFeature,
  onMapClick,
  mapStyle = 'ancient',
  height,
  fallbackCenter = [48, 15],
  apiKey,
  onSdkError,
  isDark,
}: EthnicityMapProps & { height: number | string; apiKey: string; onSdkError: () => void; isDark: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const sdkRef = useRef<any>(null)
  const overlaysRef = useRef<any[]>([])
  const infoWindowRef = useRef<any>(null)
  const clickListenerRef = useRef<any>(null)
  const [ready, setReady] = useState(false)
  const onSelectRef = useRef(onSelectFeature)
  onSelectRef.current = onSelectFeature
  const onMapClickRef = useRef(onMapClick)
  onMapClickRef.current = onMapClick

  // 지도는 한 번만 만든다
  useEffect(() => {
    let cancelled = false
    loadGoogleMapsJsSdk(apiKey)
      .then((gmaps) => {
        if (cancelled || !containerRef.current) return
        sdkRef.current = gmaps
        mapRef.current = new gmaps.Map(containerRef.current, {
          center: { lat: fallbackCenter[0], lng: fallbackCenter[1] },
          zoom: 4,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
        })
        infoWindowRef.current = new gmaps.InfoWindow()
        clickListenerRef.current = mapRef.current.addListener('click', (event: any) => {
          const handler = onMapClickRef.current
          if (handler && event.latLng) {
            handler(Number(event.latLng.lat().toFixed(4)), Number(event.latLng.lng().toFixed(4)))
          }
        })
        setReady(true)
      })
      .catch(() => {
        if (!cancelled) onSdkError()
      })
    return () => {
      cancelled = true
      clickListenerRef.current?.remove?.()
    }
    // 의존성 일부러 뺌 — 지도 생성은 키가 바뀔 때만
  }, [apiKey])

  // 지도 모양
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    if (mapStyle === 'satellite') {
      map.setOptions({ mapTypeId: 'hybrid', styles: null })
    } else {
      map.setOptions({
        mapTypeId: mapStyle === 'ancient' ? 'terrain' : 'roadmap',
        styles: mapStyle === 'ancient' ? (isDark ? ANCIENT_GOOGLE_STYLES_DARK : ANCIENT_GOOGLE_STYLES_LIGHT) : null,
      })
    }
  }, [ready, mapStyle, isDark])

  // 도형 다시 그리기
  useEffect(() => {
    const map = mapRef.current
    const gmaps = sdkRef.current
    if (!ready || !map || !gmaps) return
    overlaysRef.current.forEach((overlay) => overlay.setMap(null))
    overlaysRef.current = []

    const openInfo = (feature: EthnicityMapFeature, position: any) => {
      const infoWindow = infoWindowRef.current
      if (infoWindow) {
        const box = document.createElement('div')
        box.style.cssText = 'font-size:12.5px;line-height:1.5;color:#171717;'
        const title = document.createElement('strong')
        title.textContent = feature.label
        box.appendChild(title)
        if (feature.period) {
          const period = document.createElement('div')
          period.textContent = feature.period
          period.style.color = '#666'
          box.appendChild(period)
        }
        infoWindow.setContent(box)
        infoWindow.setPosition(position)
        infoWindow.open({ map })
      }
      onSelectRef.current?.(feature.id)
    }

    for (const feature of features) {
      const active = isActiveInYear(feature, year)
      const selected = feature.id === selectedId
      const color = MAP_LAYER_COLOR[feature.layer]
      const strokeOpacity = active ? (feature.draft ? 0.7 : 0.95) : 0.22
      let overlay: any
      if (feature.shape === 'area') {
        overlay = new gmaps.Circle({
          map,
          center: { lat: feature.latitude, lng: feature.longitude },
          radius: feature.radiusKm * 1000,
          strokeColor: color,
          strokeOpacity,
          strokeWeight: selected ? 3 : feature.draft ? 1 : 1.5,
          fillColor: color,
          fillOpacity: active ? (selected ? 0.28 : feature.draft ? 0.08 : 0.16) : 0.03,
          clickable: true,
          zIndex: selected ? 20 : 5,
        })
        overlay.addListener('click', (event: any) => openInfo(feature, event.latLng))
      } else if (feature.shape === 'route') {
        overlay = new gmaps.Polyline({
          map,
          path: feature.path.map(([lat, lng]) => ({ lat, lng })),
          geodesic: true,
          strokeColor: color,
          strokeOpacity: feature.draft ? 0 : strokeOpacity,
          strokeWeight: selected ? 4 : 2.5,
          icons: [
            ...(feature.draft
              ? [
                  {
                    icon: { path: 'M 0,-1 0,1', strokeOpacity, scale: 3 },
                    offset: '0',
                    repeat: '12px',
                  },
                ]
              : []),
            {
              icon: {
                path: gmaps.SymbolPath.FORWARD_CLOSED_ARROW,
                scale: selected ? 4 : 3,
                strokeColor: color,
                strokeOpacity,
                fillColor: color,
                fillOpacity: strokeOpacity,
              },
              offset: '100%',
            },
          ],
          zIndex: selected ? 30 : 10,
        })
        overlay.addListener('click', (event: any) => openInfo(feature, event.latLng))
      } else {
        overlay = new gmaps.Marker({
          map,
          position: { lat: feature.latitude, lng: feature.longitude },
          title: feature.period ? `${feature.label} (${feature.period})` : feature.label,
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: selected ? 8 : 6,
            fillColor: color,
            fillOpacity: active ? 1 : 0.3,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
          label: active
            ? {
                text: feature.label,
                color: isDark && mapStyle !== 'satellite' ? '#f0ece2' : '#1c1a16',
                fontSize: '11px',
                fontWeight: '600',
                className: isDark && mapStyle !== 'satellite' ? 'ethnicity-map-label is-dark' : 'ethnicity-map-label',
              }
            : undefined,
          zIndex: selected ? 40 : 15,
        })
        overlay.addListener('click', () => openInfo(feature, overlay.getPosition()))
      }
      overlaysRef.current.push(overlay)
    }
  }, [ready, features, year, selectedId, isDark, mapStyle])

  // 도형 모양이 바뀌면 범위 맞추기
  const signature = shapeSignature(features)
  useEffect(() => {
    const map = mapRef.current
    const gmaps = sdkRef.current
    if (!ready || !map || !gmaps) return
    const bounds = boundsOfFeatures(features)
    if (!bounds) return
    map.fitBounds(
      new gmaps.LatLngBounds({ lat: bounds[0][0], lng: bounds[0][1] }, { lat: bounds[1][0], lng: bounds[1][1] }),
      { top: 36, left: 36, bottom: 36, right: 110 },
    )
    // 의존성 일부러 뺌 — 모양이 바뀔 때만
  }, [ready, signature])

  return (
    <MapFrame
      ref={containerRef}
      style={{ height, cursor: onMapClick ? 'crosshair' : undefined }}
      role="region"
      aria-label="민족 지도"
      $google
    />
  )
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ── Leaflet (키 없음·실패 시) ──

const ESRI_ATTRIBUTION = 'Tiles &copy; Esri'
const CARTO_ATTRIBUTION = '&copy; OpenStreetMap contributors &copy; CARTO'

/** 옛 지도 = 지명·국경 없는 음영 기복도에 양피지(라이트)·먹색(다크) 필터 */
function leafletTilesOf(mapStyle: EthnicityMapStyle, isDark: boolean): { url: string; attribution: string; className: string } {
  if (mapStyle === 'satellite') {
    return {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: ESRI_ATTRIBUTION,
      className: '',
    }
  }
  if (mapStyle === 'modern') {
    return {
      url: `https://{s}.basemaps.cartocdn.com/${isDark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`,
      attribution: CARTO_ATTRIBUTION,
      className: '',
    }
  }
  return {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
    attribution: ESRI_ATTRIBUTION,
    className: isDark ? 'ethnicity-tiles-ancient-dark' : 'ethnicity-tiles-ancient-light',
  }
}

/** 나라 이름표가 점 오른쪽에 붙으므로 오른쪽을 더 띄운다 */
const FIT_PADDING_TOP_LEFT: [number, number] = [36, 36]
const FIT_PADDING_BOTTOM_RIGHT: [number, number] = [110, 36]

function LeafletFit({ features, signature }: { features: EthnicityMapFeature[]; signature: string }) {
  const map = useMap()
  const featuresRef = useRef(features)
  featuresRef.current = features
  const fit = useCallback(() => {
    const bounds = boundsOfFeatures(featuresRef.current)
    if (!bounds) return
    map.invalidateSize({ animate: false })
    map.fitBounds(Leaflet.latLngBounds(bounds), {
      paddingTopLeft: FIT_PADDING_TOP_LEFT,
      paddingBottomRight: FIT_PADDING_BOTTOM_RIGHT,
      maxZoom: 7,
    })
  }, [map])
  // 모양이 바뀔 때 맞춘다 — 첫 배치(높이 100%)가 끝난 뒤에
  useEffect(() => {
    const frame = requestAnimationFrame(fit)
    return () => cancelAnimationFrame(frame)
  }, [fit, signature])
  // 칸 크기가 바뀌면(창 크기·고정 칸) 다시 맞춘다
  useEffect(() => {
    const container = map.getContainer()
    if (typeof ResizeObserver === 'undefined') return
    let lastWidth = container.clientWidth
    let lastHeight = container.clientHeight
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === lastWidth && container.clientHeight === lastHeight) return
      lastWidth = container.clientWidth
      lastHeight = container.clientHeight
      fit()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [map, fit])
  return null
}

function LeafletClick({ onMapClick }: { onMapClick?: (latitude: number, longitude: number) => void }) {
  useMapEvents({
    click: (event) => {
      onMapClick?.(Number(event.latlng.lat.toFixed(4)), Number(event.latlng.lng.toFixed(4)))
    },
  })
  return null
}

function LeafletEthnicityMap({
  features,
  year,
  selectedId,
  onSelectFeature,
  onMapClick,
  mapStyle = 'ancient',
  height,
  fallbackCenter = [48, 15],
  isDark,
}: EthnicityMapProps & { height: number | string; isDark: boolean }) {
  const signature = useMemo(() => shapeSignature(features), [features])
  const tiles = leafletTilesOf(mapStyle, isDark)
  return (
    <MapFrame style={{ height }} role="region" aria-label="민족 지도" $dark={isDark}>
      <MapContainer
        center={fallbackCenter}
        zoom={4}
        style={{ height: '100%', width: '100%', cursor: onMapClick ? 'crosshair' : undefined }}
        worldCopyJump
      >
        <TileLayer
          key={`${mapStyle}-${isDark ? 'dark' : 'light'}`}
          url={tiles.url}
          attribution={tiles.attribution}
          className={tiles.className}
          maxNativeZoom={13}
        />
        <LeafletFit features={features} signature={signature} />
        {onMapClick && <LeafletClick onMapClick={onMapClick} />}
        {features.map((feature) => {
          const active = isActiveInYear(feature, year)
          const selected = feature.id === selectedId
          const color = MAP_LAYER_COLOR[feature.layer]
          const opacity = active ? (feature.draft ? 0.7 : 0.95) : 0.22
          const handlers = { click: () => onSelectFeature?.(feature.id) }
          const tooltip = (
            <Tooltip sticky>
              <strong>{feature.label}</strong>
              {feature.period ? ` · ${feature.period}` : ''}
            </Tooltip>
          )
          if (feature.shape === 'area') {
            return (
              <LeafletCircle
                key={feature.id}
                center={[feature.latitude, feature.longitude]}
                radius={feature.radiusKm * 1000}
                pathOptions={{
                  color,
                  opacity,
                  weight: selected ? 3 : feature.draft ? 1 : 1.5,
                  dashArray: feature.draft ? '6 6' : undefined,
                  fillColor: color,
                  fillOpacity: active ? (selected ? 0.28 : feature.draft ? 0.08 : 0.16) : 0.03,
                }}
                eventHandlers={handlers}
              >
                {tooltip}
              </LeafletCircle>
            )
          }
          if (feature.shape === 'route') {
            const end = feature.path[feature.path.length - 1]
            return (
              <Fragment key={feature.id}>
                <LeafletPolyline
                  positions={feature.path}
                  pathOptions={{ color, opacity, weight: selected ? 4 : 2.5, dashArray: feature.draft ? '8 8' : undefined }}
                  eventHandlers={handlers}
                >
                  {tooltip}
                </LeafletPolyline>
                {/* 도착점 — Leaflet에는 화살촉이 없어 끝점을 찍는다 */}
                <CircleMarker
                  center={end}
                  radius={selected ? 5 : 4}
                  pathOptions={{ color, opacity, fillColor: color, fillOpacity: opacity }}
                  eventHandlers={handlers}
                />
              </Fragment>
            )
          }
          return (
            <CircleMarker
              key={feature.id}
              center={[feature.latitude, feature.longitude]}
              radius={selected ? 8 : 6}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: color, fillOpacity: active ? 1 : 0.3, opacity: active ? 1 : 0.4 }}
              eventHandlers={handlers}
            >
              <Tooltip permanent={active} direction="right" offset={[8, 0]} className="ethnicity-map-tooltip">
                {feature.label}
              </Tooltip>
            </CircleMarker>
          )
        })}
      </MapContainer>
    </MapFrame>
  )
}

const MapFrame = styled.div<{ $google?: boolean; $dark?: boolean }>`
  position: relative;
  width: 100%;
  overflow: hidden;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 10px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#23221f' : '#efe8d8')};

  .leaflet-container {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#23221f' : '#efe8d8')};
    font-family: inherit;
  }
  /* 옛 지도 — 음영 기복도를 양피지·먹색으로 */
  .ethnicity-tiles-ancient-light {
    filter: sepia(0.35) saturate(0.8) brightness(1.03) contrast(0.92);
  }
  .ethnicity-tiles-ancient-dark {
    filter: invert(0.92) sepia(0.25) hue-rotate(180deg) saturate(0.5) brightness(0.72) contrast(1.05);
  }
  /* 나라 이름 — 상자 없이 글자만 */
  .ethnicity-map-tooltip {
    padding: 0;
    border: none;
    background: transparent;
    box-shadow: none;
    font-size: 11px;
    font-weight: 600;
    color: ${({ $dark }) => ($dark ? '#f0ece2' : '#1c1a16')};
    text-shadow: ${({ $dark }) =>
      $dark ? '0 0 3px #000, 0 0 3px #000' : '0 0 3px #fff, 0 0 3px #fff, 0 0 2px #fff'};

    &::before {
      display: none;
    }
  }
  .leaflet-control-zoom a {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#1f1f1f' : '#ffffff')};
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.light};
  }
  .leaflet-control-attribution {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(20,20,20,0.7)' : 'rgba(255,255,255,0.7)')};
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 10px;
  }
  .ethnicity-map-label {
    transform: translate(0, -16px);
    text-shadow:
      0 0 3px #fff,
      0 0 3px #fff;
  }
  .ethnicity-map-label.is-dark {
    text-shadow:
      0 0 3px #000,
      0 0 3px #000;
  }
`
