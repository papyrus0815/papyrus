import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  FiCheck,
  FiCode,
  FiDownload,
  FiEdit2,
  FiLayers,
  FiMap,
  FiRotateCcw,
  FiSearch,
  FiTrash2,
} from 'react-icons/fi'
import styled from 'styled-components'

import { cityApi } from '@/shared/api/city'
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value'
import { notify } from '@/shared/ui/toast'

import {
  computeSphericalPolygonAreaKm2,
  parseGeoJsonToGeometry,
} from './jurisdiction-geometry.lib'
import type {
  GarrisonMapPoint,
  JurisdictionGeometry,
  JurisdictionGeometryType,
  JurisdictionReferenceShape,
} from './jurisdiction-map.types'

const LazyJurisdictionLeafletCanvas = lazy(
  () => import('./jurisdiction-leaflet-canvas'),
)

export interface JurisdictionMapFieldLabels {
  polygonSavedLabel?: string
  lineSavedLabel?: string
  polygonDrawPrompt?: (minPoints: number, currentCount: number) => string
  lineDrawPrompt?: (minPoints: number, currentCount: number) => string
  emptyHint?: string
  drawBtnLabel?: string
  editBtnLabel?: string
  confirmBtnLabel?: string
  polygonTypeLabel?: string
  lineTypeLabel?: string
  loadingLabel?: string
}

export interface JurisdictionMapFieldProps {
  value: JurisdictionGeometry | null
  onChange: (next: JurisdictionGeometry | null) => void
  garrisonPoint?: GarrisonMapPoint | null
  initialFocusPoint?: { lat: number; lng: number } | null
  referenceShapes?: ReadonlyArray<JurisdictionReferenceShape>
  enableBoundaryImport?: boolean
  onFillEstimatedAreaKm2?: (areaKm2: number) => void
  accentColor?: string
  countryName?: string | null
  labels?: JurisdictionMapFieldLabels
}

export const JurisdictionMapField: React.FC<JurisdictionMapFieldProps> = ({
  value,
  onChange,
  garrisonPoint,
  initialFocusPoint,
  referenceShapes = [],
  enableBoundaryImport = false,
  onFillEstimatedAreaKm2,
  accentColor = '#2563eb',
  countryName,
  labels,
}) => {
  const hasValidSavedGeometry = Boolean(
    value &&
      ((value.type === 'POLYGON' && value.coordinates.length >= 3) ||
        (value.type === 'LINE' && value.coordinates.length >= 2)),
  )

  const [editing, setEditing] = useState(false)
  const [draftType, setDraftType] = useState<JurisdictionGeometryType>(
    value?.type ?? 'POLYGON',
  )
  const [draftCoords, setDraftCoords] = useState<Array<[number, number]>>(
    value?.coordinates ?? [],
  )
  const [mapLayer, setMapLayer] = useState<'roadmap' | 'hybrid'>('roadmap')
  const [searchText, setSearchText] = useState('')
  const [flyTarget, setFlyTarget] = useState<{
    lat: number
    lng: number
    token: number
  } | null>(null)
  const [fitBoundsCoords, setFitBoundsCoords] = useState<{
    coords: Array<[number, number]>
    token: number
  } | null>(null)
  const [geoJsonPasteOpen, setGeoJsonPasteOpen] = useState(false)
  const [geoJsonText, setGeoJsonText] = useState('')

  useEffect(() => {
    if (!editing) {
      setDraftType(value?.type ?? 'POLYGON')
      setDraftCoords(value?.coordinates ?? [])
    }
  }, [value, editing])

  const debouncedQuery = useDebouncedValue(searchText.trim(), 280)
  const placeSearchQuery = useQuery({
    queryKey: [
      'jurisdiction-place-search',
      debouncedQuery,
      enableBoundaryImport ? 'poly' : 'pt',
    ],
    queryFn: () =>
      cityApi.searchPlaces(debouncedQuery, undefined, {
        anyPlace: true,
        includePolygon: enableBoundaryImport,
      }),
    enabled: editing && debouncedQuery.length >= 2,
    staleTime: 5 * 60_000,
  })

  const suggestions = useMemo(
    () => (placeSearchQuery.data ?? []).slice(0, 5),
    [placeSearchQuery.data],
  )

  const minPoints = draftType === 'POLYGON' ? 3 : 2
  const canCommitDraft = draftCoords.length >= minPoints

  const activeCoords = editing ? draftCoords : (value?.coordinates ?? [])
  const activeType = editing ? draftType : (value?.type ?? 'POLYGON')
  const estimatedAreaKm2 = useMemo(
    () =>
      activeType === 'POLYGON' && activeCoords.length >= 3
        ? computeSphericalPolygonAreaKm2(activeCoords)
        : null,
    [activeType, activeCoords],
  )

  const commitIfValid = (
    nextType: JurisdictionGeometryType,
    nextCoords: Array<[number, number]>,
  ) => {
    const reqPts = nextType === 'POLYGON' ? 3 : 2
    if (nextCoords.length >= reqPts) {
      onChange({
        type: nextType,
        coordinates: nextCoords,
        color: accentColor,
      })
    } else if (nextCoords.length === 0) {
      onChange(null)
    }
  }

  const handleStartEdit = () => {
    setDraftType(value?.type ?? 'POLYGON')
    setDraftCoords(value?.coordinates ?? [])
    setEditing(true)
    if (!value && !garrisonPoint && countryName) {
      setSearchText(countryName)
    }
  }

  const handleAddVertex = (pt: [number, number]) => {
    const next = [...draftCoords, pt]
    setDraftCoords(next)
    commitIfValid(draftType, next)
  }

  const handleInsertVertex = (afterIdx: number, pt: [number, number]) => {
    const next = [
      ...draftCoords.slice(0, afterIdx + 1),
      pt,
      ...draftCoords.slice(afterIdx + 1),
    ]
    setDraftCoords(next)
    commitIfValid(draftType, next)
  }

  const applyImportedGeometry = (
    imported: JurisdictionGeometry,
    sourceName?: string,
  ) => {
    setDraftType(imported.type)
    setDraftCoords(imported.coordinates)
    commitIfValid(imported.type, imported.coordinates)
    setFitBoundsCoords({
      coords: imported.coordinates,
      token: Date.now(),
    })
    if (sourceName) {
      notify.success(
        `‘${sourceName}’ 경계(${imported.coordinates.length}개 지점)를 초안으로 불러왔습니다`,
      )
    }
  }

  const handleMoveVertex = (idx: number, pt: [number, number]) => {
    const next = draftCoords.map((item, itemIdx) => (itemIdx === idx ? pt : item))
    setDraftCoords(next)
    commitIfValid(draftType, next)
  }

  const handleRemoveVertex = (idx: number) => {
    const next = draftCoords.filter((_, itemIdx) => itemIdx !== idx)
    setDraftCoords(next)
    commitIfValid(draftType, next)
  }

  const handleUndo = () => {
    if (draftCoords.length === 0) return
    const next = draftCoords.slice(0, -1)
    setDraftCoords(next)
    commitIfValid(draftType, next)
  }

  const handleClear = () => {
    setDraftCoords([])
    onChange(null)
  }

  const handleSwitchType = (nextType: JurisdictionGeometryType) => {
    setDraftType(nextType)
    commitIfValid(nextType, draftCoords)
  }

  const handleFinishEdit = () => {
    if (draftCoords.length > 0 && !canCommitDraft) {
      // 점 개수가 부족한 채 닫으면 미완성 좌표를 정리한다
      setDraftCoords(value?.coordinates ?? [])
    }
    setEditing(false)
  }

  return (
    <Container>
      <TopControlBar>
        <StatusSide>
          <MapBadge $active={hasValidSavedGeometry || editing}>
            <FiMap size={12} />
          </MapBadge>
          {hasValidSavedGeometry && value ? (
            <StatusLabel>
              <strong>
                {value.type === 'POLYGON'
                  ? (labels?.polygonSavedLabel ?? '관할·작전 다각형')
                  : (labels?.lineSavedLabel ?? '담당 전선·방어선')}
              </strong>{' '}
              · 지점 {value.coordinates.length}개 지정됨
              {estimatedAreaKm2 != null ? (
                <>
                  {' '}
                  · 추정 약 {estimatedAreaKm2.toLocaleString('ko-KR')} km²
                  {onFillEstimatedAreaKm2 ? (
                    <AreaFillBtn
                      type="button"
                      onClick={() => onFillEstimatedAreaKm2(estimatedAreaKm2)}
                    >
                      면적 칸에 채우기
                    </AreaFillBtn>
                  ) : null}
                </>
              ) : null}
            </StatusLabel>
          ) : editing ? (
            <StatusLabel>
              {draftType === 'POLYGON'
                ? (labels?.polygonDrawPrompt
                    ? labels.polygonDrawPrompt(minPoints, draftCoords.length)
                    : `지도를 클릭해 관할 구역 꼭짓점을 ${minPoints}개 이상 찍어 주세요 (현재 ${draftCoords.length}개)`)
                : (labels?.lineDrawPrompt
                    ? labels.lineDrawPrompt(minPoints, draftCoords.length)
                    : `지도를 클릭해 담당 전선 지점을 ${minPoints}개 이상 찍어 주세요 (현재 ${draftCoords.length}개)`)}
              {referenceShapes.length > 0
                ? ` · 인접 경계 ${referenceShapes.length}곳 자석 스냅 활성`
                : ''}
            </StatusLabel>
          ) : (
            <StatusLabel $muted>
              {labels?.emptyHint ??
                '관할·작전구역 지도를 지정하면 위수지역·전선 지도가 함께 표시됩니다'}
            </StatusLabel>
          )}
        </StatusSide>

        <ButtonRow>
          {(hasValidSavedGeometry || editing) && (
            <LayerSwitch role="group" aria-label="관할 지도 레이어">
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
                <FiLayers size={10} /> 위성
              </LayerBtn>
            </LayerSwitch>
          )}

          {editing ? (
            <PrimaryTriggerBtn
              type="button"
              $accent={accentColor}
              onClick={handleFinishEdit}
            >
              <FiCheck size={12} />
              <span>
                {canCommitDraft
                  ? (labels?.confirmBtnLabel ?? '구역 확정')
                  : '그리기 닫기'}
              </span>
            </PrimaryTriggerBtn>
          ) : (
            <ActionBtn type="button" onClick={handleStartEdit}>
              <FiEdit2 size={11.5} />
              <span>
                {hasValidSavedGeometry
                  ? (labels?.editBtnLabel ?? '관할 구역 수정')
                  : (labels?.drawBtnLabel ?? '지도에 관할·작전구역 그리기')}
              </span>
            </ActionBtn>
          )}

          {hasValidSavedGeometry && !editing ? (
            <DangerIconBtn
              type="button"
              title="지정된 지도 도형 지우기"
              aria-label="지도 도형 지우기"
              onClick={handleClear}
            >
              <FiTrash2 size={12} />
            </DangerIconBtn>
          ) : null}
        </ButtonRow>
      </TopControlBar>

      {editing ? (
        <DrawToolbar>
          <TypeSwitch role="group" aria-label="도형 종류">
            <TypeBtn
              type="button"
              $active={draftType === 'POLYGON'}
              onClick={() => handleSwitchType('POLYGON')}
            >
              {labels?.polygonTypeLabel ?? '다각형 구역 (군관구 · 위수지역 · 해역)'}
            </TypeBtn>
            <TypeBtn
              type="button"
              $active={draftType === 'LINE'}
              onClick={() => handleSwitchType('LINE')}
            >
              {labels?.lineTypeLabel ?? '전선 · 선형 구역 (담당 정면 · 방어선)'}
            </TypeBtn>
          </TypeSwitch>

          <SearchJumpWrap>
            <SearchInputBox>
              <FiSearch size={12} />
              <input
                type="text"
                value={searchText}
                onChange={(changeEvent) => setSearchText(changeEvent.target.value)}
                placeholder="지역·도시·해역 이동 검색…"
                aria-label="지도 위치 검색"
              />
            </SearchInputBox>
            {suggestions.length > 0 && searchText.trim().length >= 2 ? (
              <JumpResultRow>
                {suggestions.map((placeItem) => {
                  const boundary = placeItem.boundaryGeometry
                  const hasBoundary = Boolean(
                    boundary &&
                      ((boundary.type === 'POLYGON' &&
                        boundary.coordinates.length >= 3) ||
                        (boundary.type === 'LINE' &&
                          boundary.coordinates.length >= 2)),
                  )
                  return (
                    <JumpChipGroup key={placeItem.placeId}>
                      <JumpChip
                        type="button"
                        onClick={() => {
                          if (
                            typeof placeItem.lat === 'number' &&
                            typeof placeItem.lng === 'number'
                          ) {
                            setFlyTarget({
                              lat: placeItem.lat,
                              lng: placeItem.lng,
                              token: Date.now(),
                            })
                            setSearchText('')
                          }
                        }}
                      >
                        {placeItem.shortName}
                      </JumpChip>
                      {enableBoundaryImport && hasBoundary && boundary ? (
                        <ImportBoundaryBtn
                          type="button"
                          title={`‘${placeItem.shortName}’의 실제 지리 경계(${boundary.coordinates.length}점)를 초안 다각형/선으로 불러옵니다`}
                          onClick={() => {
                            applyImportedGeometry(
                              {
                                type: boundary.type,
                                coordinates: boundary.coordinates,
                                color: accentColor,
                              },
                              placeItem.shortName,
                            )
                            setSearchText('')
                          }}
                        >
                          <FiDownload size={10} /> 경계 불러오기
                        </ImportBoundaryBtn>
                      ) : null}
                    </JumpChipGroup>
                  )
                })}
              </JumpResultRow>
            ) : null}
          </SearchJumpWrap>

          <EditQuickActions>
            {estimatedAreaKm2 != null && onFillEstimatedAreaKm2 ? (
              <SmallBtn
                type="button"
                onClick={() => onFillEstimatedAreaKm2(estimatedAreaKm2)}
              >
                추정 약 {estimatedAreaKm2.toLocaleString('ko-KR')} km² 채우기
              </SmallBtn>
            ) : null}
            {enableBoundaryImport ? (
              <SmallBtn
                type="button"
                onClick={() => setGeoJsonPasteOpen((prev) => !prev)}
              >
                <FiCode size={11} /> GeoJSON 붙여넣기
              </SmallBtn>
            ) : null}
            <SmallBtn
              type="button"
              disabled={draftCoords.length === 0}
              onClick={handleUndo}
            >
              <FiRotateCcw size={11} /> 되돌리기
            </SmallBtn>
            <SmallBtn
              type="button"
              disabled={draftCoords.length === 0}
              onClick={handleClear}
            >
              초기화
            </SmallBtn>
          </EditQuickActions>

          {enableBoundaryImport && geoJsonPasteOpen ? (
            <GeoJsonBox>
              <textarea
                rows={2}
                value={geoJsonText}
                onChange={(changeEvt) => setGeoJsonText(changeEvt.target.value)}
                placeholder='{"type":"Polygon","coordinates":[[[10.4,51.1],[11.5,51.2],[11.1,50.6],[10.4,51.1]]]}'
              />
              <SmallBtn
                type="button"
                disabled={!geoJsonText.trim()}
                onClick={() => {
                  const parsed = parseGeoJsonToGeometry(geoJsonText)
                  if (!parsed) {
                    notify.error('유효한 GeoJSON Polygon·MultiPolygon·LineString이 아닙니다')
                    return
                  }
                  applyImportedGeometry(
                    { ...parsed, color: accentColor },
                    'GeoJSON',
                  )
                  setGeoJsonText('')
                  setGeoJsonPasteOpen(false)
                }}
              >
                좌표 적용
              </SmallBtn>
            </GeoJsonBox>
          ) : null}
        </DrawToolbar>
      ) : null}

      {editing || hasValidSavedGeometry ? (
        <CanvasShell>
          <Suspense
            fallback={
              <MapFallback>
                {labels?.loadingLabel ?? '관할·작전구역 지도를 불러오는 중…'}
              </MapFallback>
            }
          >
            <LazyJurisdictionLeafletCanvas
              mode={editing ? 'edit' : 'view'}
              geometryType={editing ? draftType : (value?.type ?? 'POLYGON')}
              coordinates={editing ? draftCoords : (value?.coordinates ?? [])}
              accentColor={value?.color || accentColor}
              mapLayer={mapLayer}
              garrisonPoint={garrisonPoint}
              initialFocusPoint={initialFocusPoint}
              referenceShapes={referenceShapes}
              flyTarget={flyTarget}
              fitBoundsCoords={fitBoundsCoords}
              height={editing ? 300 : 210}
              onAddVertex={handleAddVertex}
              onInsertVertex={handleInsertVertex}
              onMoveVertex={handleMoveVertex}
              onRemoveVertex={handleRemoveVertex}
            />
          </Suspense>
        </CanvasShell>
      ) : null}
    </Container>
  )
}

const Container = styled.div`
  display: flex;
  flex-direction: column;
  margin-bottom: 8px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.1)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#f8fafc'};
  overflow: hidden;
`

const TopControlBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 10px;
  padding: 8px 11px;
`

const StatusSide = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

const MapBadge = styled.span<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  flex-shrink: 0;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary : theme.colors.text.tertiary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.2)'
        : 'rgba(26, 115, 232, 0.1)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.05)'};
`

const StatusLabel = styled.span<{ $muted?: boolean }>`
  font-size: 12px;
  line-height: 1.4;
  color: ${({ $muted, theme }) =>
    $muted ? theme.colors.text.tertiary : theme.colors.text.secondary};
  strong {
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ButtonRow = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
`

const ActionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : '#cbd5e1'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;
  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => theme.colors.primary};
  }
`

const PrimaryTriggerBtn = styled.button<{ $accent: string }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 11px;
  border-radius: 7px;
  border: none;
  background: ${({ $accent }) => $accent};
  color: #ffffff;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
`

const DangerIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 27px;
  height: 27px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0'};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  &:hover {
    color: #dc2626;
    border-color: rgba(220, 38, 38, 0.4);
  }
`

const LayerSwitch = styled.div`
  display: inline-flex;
  padding: 2px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.1)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
`

const LayerBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 21px;
  padding: 0 7px;
  border: none;
  border-radius: 4px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.25)'
        : 'rgba(26, 115, 232, 0.12)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
`

const DrawToolbar = styled.div`
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px 11px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.18)' : '#ffffff'};
`

const TypeSwitch = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const TypeBtn = styled.button<{ $active: boolean }>`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active
        ? theme.colors.primary
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.14)'
          : '#cbd5e1'};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.2)'
        : 'rgba(26, 115, 232, 0.09)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
`

const SearchJumpWrap = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const SearchInputBox = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : '#cbd5e1'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  min-width: 210px;
  flex: 1;
  input {
    border: none;
    outline: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;
    width: 100%;
  }
`

const JumpResultRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
`

const JumpChip = styled.button`
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => theme.colors.primary};
  }
`

const EditQuickActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const AreaFillBtn = styled.button`
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.primary};
  background: transparent;
  color: ${({ theme }) => theme.colors.primary};
  font: inherit;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
`

const JumpChipGroup = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

const ImportBoundaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(37, 99, 235, 0.2)'
      : 'rgba(37, 99, 235, 0.08)'};
  color: ${({ theme }) => theme.colors.primary};
  font: inherit;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
`

const GeoJsonBox = styled.div`
  display: flex;
  align-items: stretch;
  gap: 6px;

  textarea {
    flex: 1;
    min-width: 0;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => theme.colors.border.light};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 11.5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    resize: vertical;
  }
`

const SmallBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
`

const CanvasShell = styled.div`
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
  height: 210px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
