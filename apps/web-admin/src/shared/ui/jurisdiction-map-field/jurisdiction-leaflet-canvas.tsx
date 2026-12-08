/**
 * 사령부·부대 관할·작전구역 및 영토 분할·이전 다각형 편집 지도 (Leaflet + Google Maps 타일)
 * - edit 모드: 클릭 꼭짓점 추가(인접 참고 도형 꼭짓점 자석 스냅), 드래그 미세 조정, 변 중간점(+) 삽입, 우클릭 삭제
 * - view 모드: 도형 + 참고 도형 + 본영/예하부대 핀 통합 렌더링
 */
import { Fragment, useEffect, useMemo } from 'react'

import Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'

import { snapToReferenceVertex } from './jurisdiction-geometry.lib'
import type {
  GarrisonMapPoint,
  JurisdictionGeometryType,
  JurisdictionReferenceShape,
  SubUnitMapPin,
} from './jurisdiction-map.types'

delete (Leaflet.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })
  ._getIconUrl
Leaflet.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const roundCoord = (coord: number) => Number(coord.toFixed(6))

export interface JurisdictionLeafletCanvasProps {
  mode: 'edit' | 'view'
  geometryType: JurisdictionGeometryType
  coordinates: Array<[number, number]>
  accentColor?: string
  mapLayer: 'roadmap' | 'hybrid'
  garrisonPoint?: GarrisonMapPoint | null
  initialFocusPoint?: { lat: number; lng: number } | null
  referenceShapes?: ReadonlyArray<JurisdictionReferenceShape>
  subUnitPins?: ReadonlyArray<SubUnitMapPin>
  flyTarget?: { lat: number; lng: number; token: number } | null
  fitBoundsCoords?: { coords: Array<[number, number]>; token: number } | null
  height: number
  onAddVertex?: (point: [number, number]) => void
  onInsertVertex?: (afterIndex: number, point: [number, number]) => void
  onMoveVertex?: (index: number, point: [number, number]) => void
  onRemoveVertex?: (index: number) => void
  onSelectSubUnit?: (unitId: string) => void
}

function MapClickHandler({
  enabled,
  referenceVertices,
  onAddVertex,
}: {
  enabled: boolean
  referenceVertices: ReadonlyArray<[number, number]>
  onAddVertex?: (point: [number, number]) => void
}) {
  const mapInstance = useMapEvents({
    click: (evt) => {
      if (!enabled || !onAddVertex) return
      const rawPt: [number, number] = [
        roundCoord(evt.latlng.lat),
        roundCoord(evt.latlng.lng),
      ]
      const snapped = snapToReferenceVertex(
        rawPt,
        referenceVertices,
        mapInstance.getZoom(),
      )
      onAddVertex(snapped.point)
    },
  })
  return null
}

function InvalidateOnResize() {
  const mapInstance = useMap()
  useEffect(() => {
    const container = mapInstance.getContainer()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => mapInstance.invalidateSize())
    observer.observe(container)
    return () => observer.disconnect()
  }, [mapInstance])
  return null
}

function InitialBoundsController({
  coordinates,
  garrisonPoint,
  initialFocusPoint,
  referenceShapes,
  subUnitPins,
}: {
  coordinates: Array<[number, number]>
  garrisonPoint?: GarrisonMapPoint | null
  initialFocusPoint?: { lat: number; lng: number } | null
  referenceShapes?: ReadonlyArray<JurisdictionReferenceShape>
  subUnitPins?: ReadonlyArray<SubUnitMapPin>
}) {
  const mapInstance = useMap()

  useEffect(() => {
    const allPoints: Array<[number, number]> = [...coordinates]
    if (allPoints.length === 0 && referenceShapes?.length) {
      for (const refShape of referenceShapes) {
        for (const coord of refShape.coordinates) {
          allPoints.push(coord)
        }
      }
    }
    if (garrisonPoint) {
      allPoints.push([garrisonPoint.lat, garrisonPoint.lng])
    }
    if (subUnitPins) {
      for (const pin of subUnitPins) {
        allPoints.push([pin.lat, pin.lng])
      }
    }
    if (allPoints.length === 0 && initialFocusPoint) {
      allPoints.push([initialFocusPoint.lat, initialFocusPoint.lng])
    }

    if (allPoints.length >= 2) {
      const bounds = Leaflet.latLngBounds(allPoints)
      if (bounds.isValid()) {
        mapInstance.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 })
      }
    } else if (allPoints.length === 1) {
      mapInstance.setView(allPoints[0]!, 8)
    }
    // 초기 마운트 시 한 번만 범위를 맞춘다 (편집 중 점 찍을 때 화면이 튀지 않게)
  }, [mapInstance])

  return null
}

function FlyController({
  flyTarget,
  fitBoundsCoords,
}: {
  flyTarget?: { lat: number; lng: number; token: number } | null
  fitBoundsCoords?: { coords: Array<[number, number]>; token: number } | null
}) {
  const mapInstance = useMap()
  useEffect(() => {
    if (!flyTarget || flyTarget.token === 0) return
    mapInstance.flyTo(
      [flyTarget.lat, flyTarget.lng],
      Math.max(mapInstance.getZoom(), 7),
      { duration: 0.55 },
    )
  }, [flyTarget, mapInstance])

  useEffect(() => {
    if (!fitBoundsCoords || fitBoundsCoords.token === 0) return
    if (fitBoundsCoords.coords.length >= 2) {
      const bounds = Leaflet.latLngBounds(fitBoundsCoords.coords)
      if (bounds.isValid()) {
        mapInstance.fitBounds(bounds, { padding: [28, 28], maxZoom: 11 })
      }
    }
  }, [fitBoundsCoords, mapInstance])

  return null
}

function makeVertexIcon(index: number, color: string) {
  return Leaflet.divIcon({
    className: 'papyrus-jurisdiction-vertex',
    html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:2px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.38);color:#fff;font-size:9.5px;font-weight:700;display:flex;align-items:center;justify-content:center;line-height:1;">${index + 1}</div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  })
}

function makeMidpointIcon(color: string) {
  return Leaflet.divIcon({
    className: 'papyrus-jurisdiction-midpoint',
    html: `<div style="width:14px;height:14px;border-radius:50%;background:rgba(255,255,255,0.92);border:1.5px dashed ${color};box-shadow:0 1px 3px rgba(0,0,0,0.28);color:${color};font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;line-height:1;">+</div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  })
}

function makeHqIcon(color: string) {
  return Leaflet.divIcon({
    className: 'papyrus-unit-hq-pin',
    html: `<div style="width:24px;height:24px;border-radius:7px;background:${color};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.42);color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;">★</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  })
}

function makeSubUnitIcon(color: string) {
  return Leaflet.divIcon({
    className: 'papyrus-sub-unit-pin',
    html: `<div style="width:18px;height:18px;border-radius:5px;background:#ffffff;border:2px solid ${color};box-shadow:0 1px 4px rgba(15,23,42,0.32);color:${color};font-size:9.5px;font-weight:800;display:flex;align-items:center;justify-content:center;">▪</div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  })
}

function EditableVerticesLayer({
  coordinates,
  geometryType,
  accentColor,
  referenceVertices,
  onMoveVertex,
  onRemoveVertex,
  onInsertVertex,
}: {
  coordinates: Array<[number, number]>
  geometryType: JurisdictionGeometryType
  accentColor: string
  referenceVertices: ReadonlyArray<[number, number]>
  onMoveVertex?: (index: number, point: [number, number]) => void
  onRemoveVertex?: (index: number) => void
  onInsertVertex?: (afterIndex: number, point: [number, number]) => void
}) {
  const mapInstance = useMap()
  const midpointIcon = useMemo(() => makeMidpointIcon(accentColor), [accentColor])

  const midpoints = useMemo(() => {
    if (!onInsertVertex || coordinates.length < 2 || coordinates.length > 60) {
      return []
    }
    const list: Array<{ afterIndex: number; pos: [number, number] }> = []
    const edgeCount =
      geometryType === 'POLYGON' && coordinates.length >= 3
        ? coordinates.length
        : coordinates.length - 1
    for (let idx = 0; idx < edgeCount; idx += 1) {
      const ptA = coordinates[idx]!
      const ptB = coordinates[(idx + 1) % coordinates.length]!
      list.push({
        afterIndex: idx,
        pos: [
          roundCoord((ptA[0] + ptB[0]) / 2),
          roundCoord((ptA[1] + ptB[1]) / 2),
        ],
      })
    }
    return list
  }, [coordinates, geometryType, onInsertVertex])

  return (
    <>
      {midpoints.map((mid) => (
        <Marker
          key={`mid-${mid.afterIndex}-${mid.pos[0]}-${mid.pos[1]}`}
          position={mid.pos}
          icon={midpointIcon}
          eventHandlers={{
            click: (clickEvt) => {
              Leaflet.DomEvent.stopPropagation(clickEvt.originalEvent)
              onInsertVertex?.(mid.afterIndex, mid.pos)
            },
          }}
        >
          <Tooltip direction="top" offset={[0, -6]}>
            클릭하여 중간 꼭짓점 추가
          </Tooltip>
        </Marker>
      ))}

      {coordinates.map((coord, idx) => (
        <Marker
          key={`vtx-${idx}`}
          position={coord}
          draggable
          icon={makeVertexIcon(idx, accentColor)}
          eventHandlers={{
            dragend: (dragEvt) => {
              const latlng = (dragEvt.target as Leaflet.Marker).getLatLng()
              const rawPt: [number, number] = [
                roundCoord(latlng.lat),
                roundCoord(latlng.lng),
              ]
              const snapped = snapToReferenceVertex(
                rawPt,
                referenceVertices,
                mapInstance.getZoom(),
              )
              onMoveVertex?.(idx, snapped.point)
            },
            contextmenu: () => {
              onRemoveVertex?.(idx)
            },
          }}
        >
          <Tooltip direction="top" offset={[0, -8]}>
            지점 {idx + 1} (드래그 이동 · 인접 경계 자동 스냅 · 우클릭 삭제)
          </Tooltip>
        </Marker>
      ))}
    </>
  )
}

export default function JurisdictionLeafletCanvas({
  mode,
  geometryType,
  coordinates,
  accentColor = '#2563eb',
  mapLayer,
  garrisonPoint,
  initialFocusPoint,
  referenceShapes = [],
  subUnitPins = [],
  flyTarget,
  fitBoundsCoords,
  height,
  onAddVertex,
  onInsertVertex,
  onMoveVertex,
  onRemoveVertex,
  onSelectSubUnit,
}: JurisdictionLeafletCanvasProps) {
  const initialCenter: [number, number] = useMemo(() => {
    if (coordinates.length > 0) return coordinates[0]!
    if (referenceShapes.length > 0 && referenceShapes[0]!.coordinates.length > 0) {
      return referenceShapes[0]!.coordinates[0]!
    }
    if (garrisonPoint) return [garrisonPoint.lat, garrisonPoint.lng]
    if (initialFocusPoint) return [initialFocusPoint.lat, initialFocusPoint.lng]
    if (subUnitPins.length > 0) return [subUnitPins[0]!.lat, subUnitPins[0]!.lng]
    return [37.5665, 126.978]
  }, [])

  const initialZoom =
    coordinates.length > 0 ||
    referenceShapes.length > 0 ||
    garrisonPoint ||
    initialFocusPoint ||
    subUnitPins.length > 0
      ? 7
      : 3

  const referenceVertices = useMemo(() => {
    const pts: Array<[number, number]> = []
    for (const refShape of referenceShapes) {
      for (const coord of refShape.coordinates) {
        pts.push(coord)
      }
    }
    return pts
  }, [referenceShapes])

  const hqIcon = useMemo(() => makeHqIcon(accentColor), [accentColor])
  const subIcon = useMemo(() => makeSubUnitIcon(accentColor), [accentColor])

  const tileUrl =
    mapLayer === 'hybrid'
      ? 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=ko&gl=KR'
      : 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=ko&gl=KR'

  return (
    <div
      style={{
        height,
        width: '100%',
        cursor: mode === 'edit' ? 'crosshair' : 'grab',
      }}
    >
      <MapContainer
        center={initialCenter}
        zoom={initialZoom}
        style={{ width: '100%', height: '100%' }}
        scrollWheelZoom
        worldCopyJump
      >
        <TileLayer
          key={mapLayer}
          attribution="&copy; Google Maps"
          url={tileUrl}
          subdomains={['0', '1', '2', '3']}
        />
        <InvalidateOnResize />
        <InitialBoundsController
          coordinates={coordinates}
          garrisonPoint={garrisonPoint}
          initialFocusPoint={initialFocusPoint}
          referenceShapes={referenceShapes}
          subUnitPins={subUnitPins}
        />
        <FlyController
          flyTarget={flyTarget}
          fitBoundsCoords={fitBoundsCoords}
        />
        <MapClickHandler
          enabled={mode === 'edit'}
          referenceVertices={referenceVertices}
          onAddVertex={onAddVertex}
        />

        {/* 같은 사건의 인접 분할 조각 참고 레이어 */}
        {referenceShapes.map((refShape) => {
          if (refShape.type === 'POLYGON' && refShape.coordinates.length >= 3) {
            return (
              <Fragment key={`ref-${refShape.id}`}>
                <Polygon
                  positions={refShape.coordinates}
                  interactive={false}
                  pathOptions={{
                    color: refShape.color,
                    weight: 1.8,
                    dashArray: '5 4',
                    fillColor: refShape.color,
                    fillOpacity: 0.11,
                  }}
                />
              </Fragment>
            )
          }
          if (refShape.coordinates.length >= 2) {
            return (
              <Fragment key={`ref-${refShape.id}`}>
                <Polyline
                  positions={refShape.coordinates}
                  interactive={false}
                  pathOptions={{
                    color: refShape.color,
                    weight: 2,
                    dashArray: '5 4',
                    opacity: 0.65,
                  }}
                />
              </Fragment>
            )
          }
          return null
        })}

        {/* 편집 중 참고 꼭짓점 스냅 앵커 — 클릭하면 해당 경계 꼭짓점을 바로 잇는다 */}
        {mode === 'edit' &&
          referenceShapes.map((refShape) =>
            refShape.coordinates.slice(0, 80).map((refCoord, refIdx) => (
              <CircleMarker
                key={`snap-${refShape.id}-${refIdx}`}
                center={refCoord}
                radius={4.5}
                pathOptions={{
                  color: refShape.color,
                  weight: 1.5,
                  fillColor: '#ffffff',
                  fillOpacity: 0.9,
                }}
                eventHandlers={
                  onAddVertex
                    ? {
                        click: (clickEvt) => {
                          Leaflet.DomEvent.stopPropagation(
                            clickEvt.originalEvent,
                          )
                          onAddVertex([
                            roundCoord(refCoord[0]),
                            roundCoord(refCoord[1]),
                          ])
                        },
                      }
                    : undefined
                }
              >
                <Tooltip direction="top" offset={[0, -5]}>
                  인접 경계 꼭짓점 ({refShape.label}) — 클릭하여 맞물리기
                </Tooltip>
              </CircleMarker>
            )),
          )}

        {geometryType === 'POLYGON' && coordinates.length >= 3 ? (
          <Polygon
            positions={coordinates}
            pathOptions={{
              color: accentColor,
              weight: 2.5,
              fillColor: accentColor,
              fillOpacity: 0.2,
            }}
          />
        ) : coordinates.length >= 2 ? (
          <Polyline
            positions={coordinates}
            pathOptions={{
              color: accentColor,
              weight: 3,
              dashArray: geometryType === 'LINE' ? '8 5' : undefined,
            }}
          />
        ) : null}

        {garrisonPoint ? (
          <Marker
            position={[garrisonPoint.lat, garrisonPoint.lng]}
            icon={hqIcon}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              <strong>본영 · 주둔지</strong>
              {garrisonPoint.label ? `: ${garrisonPoint.label}` : ''}
            </Tooltip>
          </Marker>
        ) : null}

        {mode === 'view' &&
          subUnitPins.map((subPin) => (
            <Marker
              key={subPin.id}
              position={[subPin.lat, subPin.lng]}
              icon={subIcon}
              eventHandlers={
                onSelectSubUnit
                  ? { click: () => onSelectSubUnit(subPin.id) }
                  : undefined
              }
            >
              <Tooltip direction="top" offset={[0, -8]}>
                <strong>
                  {subPin.name}
                  {subPin.abbreviation ? ` (${subPin.abbreviation})` : ''}
                </strong>
                {subPin.garrison ? ` · ${subPin.garrison}` : ''}
              </Tooltip>
            </Marker>
          ))}

        {mode === 'edit' && (
          <EditableVerticesLayer
            coordinates={coordinates}
            geometryType={geometryType}
            accentColor={accentColor}
            referenceVertices={referenceVertices}
            onMoveVertex={onMoveVertex}
            onRemoveVertex={onRemoveVertex}
            onInsertVertex={onInsertVertex}
          />
        )}
      </MapContainer>
    </div>
  )
}
