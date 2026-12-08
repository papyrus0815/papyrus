import { lazy, Suspense, useMemo, useState } from 'react'

import { FiChevronDown, FiChevronUp, FiLayers, FiMap } from 'react-icons/fi'
import styled from 'styled-components'

import type { TerritoryMapShapeItem } from './territory-transfers-map.types'

const LazyTerritoryTransfersLeafletCanvas = lazy(
  () => import('./territory-transfers-leaflet-canvas'),
)

export interface TerritoryTransfersMapProps {
  items: ReadonlyArray<TerritoryMapShapeItem>
  title?: string
  height?: number
  highlightedItemId?: string | null
  onSelectItem?: (itemId: string) => void
}

export function TerritoryTransfersMap({
  items,
  title = '영토 분할 · 이전 지도',
  height = 280,
  highlightedItemId = null,
  onSelectItem,
}: TerritoryTransfersMapProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [mapLayer, setMapLayer] = useState<'roadmap' | 'hybrid'>('roadmap')
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null)

  const legendGroups = useMemo(() => {
    const byKey = new Map<
      string,
      { key: string; label: string; color: string; count: number }
    >()
    for (const item of items) {
      const existing = byKey.get(item.groupKey)
      if (existing) {
        existing.count += 1
      } else {
        byKey.set(item.groupKey, {
          key: item.groupKey,
          label: item.groupLabel,
          color: item.geometry.color || item.color,
          count: 1,
        })
      }
    }
    return [...byKey.values()]
  }, [items])

  if (items.length === 0) return null

  const resolvedActiveGroup = legendGroups.some(
    (group) => group.key === activeGroupKey,
  )
    ? activeGroupKey
    : null

  return (
    <MapCard aria-label={title}>
      <HeaderBar>
        <TitleSide>
          <MapIconBadge>
            <FiMap size={12} aria-hidden />
          </MapIconBadge>
          <MapTitle>{title}</MapTitle>
          <CountChip>{items.length}개 영역</CountChip>
        </TitleSide>

        <ControlSide>
          {!collapsed && legendGroups.length > 1 && (
            <LegendRow role="group" aria-label="영역 범례 필터">
              {legendGroups.map((group) => {
                const isSelected = resolvedActiveGroup === group.key
                const isDimmed =
                  resolvedActiveGroup !== null && !isSelected
                return (
                  <LegendChip
                    key={group.key}
                    type="button"
                    $active={isSelected}
                    $dimmed={isDimmed}
                    $color={group.color}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setActiveGroupKey((current) =>
                        current === group.key ? null : group.key,
                      )
                    }
                    title={`${group.label} 영역만 강조해서 보기`}
                  >
                    <Swatch $color={group.color} aria-hidden />
                    <span>{group.label}</span>
                    <small>{group.count}</small>
                  </LegendChip>
                )
              })}
            </LegendRow>
          )}

          {!collapsed && (
            <LayerSwitch role="group" aria-label="지도 배경 레이어">
              <LayerBtn
                type="button"
                $active={mapLayer === 'roadmap'}
                onClick={() => setMapLayer('roadmap')}
              >
                일반
              </LayerBtn>
              <LayerBtn
                type="button"
                $active={mapLayer === 'hybrid'}
                onClick={() => setMapLayer('hybrid')}
              >
                <FiLayers size={10} aria-hidden /> 위성
              </LayerBtn>
            </LayerSwitch>
          )}

          <CollapseBtn
            type="button"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((prev) => !prev)}
          >
            {collapsed ? (
              <>
                <span>지도 펼치기</span>
                <FiChevronDown size={13} aria-hidden />
              </>
            ) : (
              <>
                <span>접기</span>
                <FiChevronUp size={13} aria-hidden />
              </>
            )}
          </CollapseBtn>
        </ControlSide>
      </HeaderBar>

      {!collapsed && (
        <CanvasFrame>
          <Suspense
            fallback={<MapFallback>영토 영역 지도를 불러오는 중…</MapFallback>}
          >
            <LazyTerritoryTransfersLeafletCanvas
              items={items}
              activeGroupKey={resolvedActiveGroup}
              highlightedItemId={highlightedItemId}
              mapLayer={mapLayer}
              height={height}
              onSelectItem={onSelectItem}
            />
          </Suspense>
        </CanvasFrame>
      )}
    </MapCard>
  )
}

const MapCard = styled.div`
  display: flex;
  flex-direction: column;
  margin: 8px 0 12px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.1)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#f8fafc'};
  overflow: hidden;
`

const HeaderBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 8px 12px;
`

const TitleSide = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

const MapIconBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(59, 130, 246, 0.2)'
      : 'rgba(37, 99, 235, 0.1)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#93c5fd' : '#2563eb')};
`

const MapTitle = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CountChip = styled.span`
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.06)'};
`

const ControlSide = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
`

const LegendRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
`

const LegendChip = styled.button<{
  $active: boolean
  $dimmed: boolean
  $color: string
}>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, $color, theme }) =>
      $active
        ? $color
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.14)'
          : 'rgba(15, 23, 42, 0.13)'};
  background: ${({ $active, $color, theme }) =>
    $active
      ? `${$color}1c`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.03)'
        : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.52 : 1)};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.14s ease, border-color 0.14s ease;

  small {
    font-size: 10.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-variant-numeric: tabular-nums;
  }
`

const Swatch = styled.span<{ $color: string }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

const LayerSwitch = styled.div`
  display: inline-flex;
  border-radius: 6px;
  padding: 2px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.06)'};
`

const LayerBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 21px;
  padding: 0 8px;
  border: none;
  border-radius: 5px;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : '#ffffff'
      : 'transparent'};
`

const CollapseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.12)'};
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const CanvasFrame = styled.div`
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
`

const MapFallback = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 240px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
