import { Fragment, useEffect, useMemo } from 'react'

import Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  MapContainer,
  Polygon,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet'

import type { TerritoryMapShapeItem } from './territory-transfers-map.types'

export interface TerritoryTransfersLeafletCanvasProps {
  items: ReadonlyArray<TerritoryMapShapeItem>
  activeGroupKey: string | null
  highlightedItemId: string | null
  mapLayer: 'roadmap' | 'hybrid'
  height: number
  onSelectItem?: (itemId: string) => void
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

function BoundsController({
  items,
  activeGroupKey,
}: {
  items: ReadonlyArray<TerritoryMapShapeItem>
  activeGroupKey: string | null
}) {
  const mapInstance = useMap()

  const boundsSignature = useMemo(() => {
    const targetItems = activeGroupKey
      ? items.filter((item) => item.groupKey === activeGroupKey)
      : items
    return targetItems
      .map(
        (item) =>
          `${item.id}:${item.geometry.type}:${item.geometry.coordinates.length}`,
      )
      .join('|')
  }, [items, activeGroupKey])

  useEffect(() => {
    const targetItems = activeGroupKey
      ? items.filter((item) => item.groupKey === activeGroupKey)
      : items
    const allCoords: Array<[number, number]> = []
    for (const item of targetItems) {
      for (const coord of item.geometry.coordinates) {
        allCoords.push([coord[0], coord[1]])
      }
    }
    if (allCoords.length >= 2) {
      const bounds = Leaflet.latLngBounds(allCoords)
      if (bounds.isValid()) {
        mapInstance.fitBounds(bounds, { padding: [32, 32], maxZoom: 11 })
      }
    } else if (allCoords.length === 1) {
      mapInstance.setView(allCoords[0]!, 8)
    }
  }, [mapInstance, boundsSignature])

  return null
}

export default function TerritoryTransfersLeafletCanvas({
  items,
  activeGroupKey,
  highlightedItemId,
  mapLayer,
  height,
  onSelectItem,
}: TerritoryTransfersLeafletCanvasProps) {
  const initialCenter: [number, number] = useMemo(() => {
    const firstCoord = items[0]?.geometry.coordinates[0]
    return firstCoord ? [firstCoord[0], firstCoord[1]] : [51.0, 10.8]
  }, [])

  const tileUrl =
    mapLayer === 'hybrid'
      ? 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=ko&gl=KR'
      : 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=ko&gl=KR'

  return (
    <div style={{ width: '100%', height }}>
      <MapContainer
        center={initialCenter}
        zoom={6}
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
        <BoundsController items={items} activeGroupKey={activeGroupKey} />

        {items.map((item) => {
          const isGroupMatched =
            !activeGroupKey || item.groupKey === activeGroupKey
          const isItemHighlighted = highlightedItemId === item.id
          const strokeColor = item.geometry.color || item.color
          const strokeOpacity = isGroupMatched ? 0.95 : 0.28
          const fillOpacity = isItemHighlighted
            ? 0.36
            : isGroupMatched
              ? 0.22
              : 0.05
          const strokeWeight = isItemHighlighted ? 3.2 : isGroupMatched ? 2.3 : 1.4

          const tooltipNode = (
            <Tooltip sticky direction="top" offset={[0, -6]}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 12.5 }}>{item.headline}</strong>
                <span style={{ fontSize: 11.5 }}>{item.subline}</span>
                {item.meta ? (
                  <span style={{ fontSize: 11, opacity: 0.82 }}>{item.meta}</span>
                ) : null}
              </div>
            </Tooltip>
          )

          if (
            item.geometry.type === 'POLYGON' &&
            item.geometry.coordinates.length >= 3
          ) {
            return (
              <Fragment key={item.id}>
                <Polygon
                  positions={item.geometry.coordinates}
                  pathOptions={{
                    color: strokeColor,
                    opacity: strokeOpacity,
                    weight: strokeWeight,
                    fillColor: strokeColor,
                    fillOpacity,
                  }}
                  eventHandlers={
                    onSelectItem
                      ? { click: () => onSelectItem(item.id) }
                      : undefined
                  }
                >
                  {tooltipNode}
                </Polygon>
              </Fragment>
            )
          }

          if (item.geometry.coordinates.length >= 2) {
            return (
              <Fragment key={item.id}>
                <Polyline
                  positions={item.geometry.coordinates}
                  pathOptions={{
                    color: strokeColor,
                    opacity: strokeOpacity,
                    weight: strokeWeight + 0.6,
                    dashArray: '8 5',
                  }}
                  eventHandlers={
                    onSelectItem
                      ? { click: () => onSelectItem(item.id) }
                      : undefined
                  }
                >
                  {tooltipNode}
                </Polyline>
              </Fragment>
            )
          }

          return null
        })}
      </MapContainer>
    </div>
  )
}
