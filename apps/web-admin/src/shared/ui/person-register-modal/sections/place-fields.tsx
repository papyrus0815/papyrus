/**
 * 인물 등록/수정 폼의 출생지 · 사망지 · 묘소/안장지 입력 (생애 영역).
 * - 범용 장소 정본(Place) 검색 + Google 지도 URL·좌표 붙여넣기 + 핀 피커 모달(HeadquartersPinPickerModal)
 * - 당대 지명 표기(historicalLabel)와 현대 정본 위치(Place)를 분리 기록
 *
 * 조판 — 장소 하나 = **칸 하나, 두 줄**: 윗줄 현대 위치 검색 + 핀, 아랫줄 당대 지명. 예전엔 장소마다 칸 셋이
 * 온 폭으로 서서 세 장소가 칸 아홉 개로 이어졌다.
 * - 당대 지명은 '당대' 꼬리표로 — 두 줄 모두 지명이라 꼬리표 없이는 어느 쪽인지 모른다
 * - 좌표가 찍혀 있으면 핀이 또렷해져 '핀 있음'을 말한다
 * - 지도는 맨 아래 한 줄 — 고른 장소가 칩으로 서고, 누른 하나만 펼친다
 * - 안장·이장 비고는 쓰는 인물이 드물어 접어 두고, 값이 있으면 펼친다
 *
 * 출생지는 '출생' 묶음, 사망지는 '사망' 묶음에 놓이도록 조각(PlaceSlots)을 children 함수로 넘긴다.
 */
import React, { useState } from 'react'

import { FiCopy, FiMap, FiPlus } from 'react-icons/fi'
import { softButtonCss, softFieldFill } from '@/shared/styles/soft-field'
import styled from 'styled-components'

import { placeApi } from '@/shared/api/place'
import {
  HeadquartersMapPreview,
  HeadquartersPinPickerModal,
} from '@/shared/ui/headquarters-location-field'
import {
  PlaceSelect as PlaceAutocomplete,
  type PlaceHistoryEntry,
  type PlaceResult,
} from '@/shared/ui/place-autocomplete/place-autocomplete'
import { FONT, RADIUS } from '../_form-primitives'
import { LifeLine, LifeLineBody, LifeLineLabel, MemoArea } from './life-layout'

/** 묶음마다 놓일 장소 조각 */
export interface PlaceSlots {
  birth: React.ReactNode
  death: React.ReactNode
  /** 묘소 칸을 쓰지 않는 폼이면 null */
  burial: React.ReactNode
  /** 고른 장소가 없으면 null */
  map: React.ReactNode
}

export interface PlaceFieldsProps {
  /** 출생지/사망지 자동완성의 국가 스코프 */
  countryId: string
  birthPlace: PlaceResult | null
  deathPlace: PlaceResult | null
  burialPlace?: PlaceResult | null
  birthHistoricalLabel?: string
  deathHistoricalLabel?: string
  burialHistoricalLabel?: string
  burialNote?: string
  setBirthPlace: (place: PlaceResult | null) => void
  setDeathPlace: (place: PlaceResult | null) => void
  setBurialPlace?: (place: PlaceResult | null) => void
  setBirthHistoricalLabel?: (value: string) => void
  setDeathHistoricalLabel?: (value: string) => void
  setBurialHistoricalLabel?: (value: string) => void
  setBurialNote?: (value: string) => void
  setBirthCityId: (id: string) => void
  setDeathCityId: (id: string) => void
  onCopyBirthToDeathPlace: () => void
  markDirty: () => void
  placeHistory?: ReadonlyArray<PlaceHistoryEntry>
  onPlaceListOpen?: () => void
  /** 조각을 원하는 자리에 놓는다. 없으면 차례로 쌓는다 */
  children?: (slots: PlaceSlots) => React.ReactNode
}

type PlaceRole = 'birth' | 'death' | 'burial'

function hasCoordinates(place: PlaceResult | null): boolean {
  return place?.latitude != null && place?.longitude != null
}

function samePlace(left: PlaceResult | null, right: PlaceResult | null): boolean {
  if (!left || !right) return false
  if (left.placeId && right.placeId) return left.placeId === right.placeId
  return (left.shortName ?? left.displayName) === (right.shortName ?? right.displayName)
}

interface PlaceLineProps {
  title: string
  place: PlaceResult | null
  onPlaceChange: (place: PlaceResult | null) => void
  searchPlaceholder: string
  historicalLabel: string
  onHistoricalLabelChange?: (value: string) => void
  historicalPlaceholder: string
  onOpenPin: () => void
  countryId: string
  placeHistory?: ReadonlyArray<PlaceHistoryEntry>
  onPlaceListOpen?: () => void
  /** 칸 아래 보조 액션(출생지와 같음·비고 추가) */
  action?: React.ReactNode
  /** 줄 아래 덧붙임(안장 비고) */
  children?: React.ReactNode
}

/** 장소 한 칸 — 출생·사망·안장이 같은 꼴을 쓰도록 하나로 */
function PlaceLine({
  title,
  place,
  onPlaceChange,
  searchPlaceholder,
  historicalLabel,
  onHistoricalLabelChange,
  historicalPlaceholder,
  onOpenPin,
  countryId,
  placeHistory,
  onPlaceListOpen,
  action,
  children,
}: PlaceLineProps) {
  const pinned = hasCoordinates(place)

  return (
    <LifeLine role="group" aria-label={title}>
      <LifeLineLabel aria-hidden>장소</LifeLineLabel>
      <LifeLineBody>
        <PlaceBox>
          <SearchRow>
            <PlaceAutocomplete
              value={place}
              onChange={onPlaceChange}
              placeholder={searchPlaceholder}
              countryId={countryId || undefined}
              history={placeHistory}
              onOpen={onPlaceListOpen}
            />
            <PinButton
              type="button"
              $pinned={pinned}
              onClick={onOpenPin}
              aria-label={pinned ? `${title} 지도 핀 수정` : `${title} 지도에서 핀 찍기`}
              title={pinned ? '지도 핀 수정 · 위성 확인' : '지도에서 핀 찍기'}
            >
              <FiMap size={15} aria-hidden />
            </PinButton>
          </SearchRow>
          {onHistoricalLabelChange && (
            <HistoricalRow>
              <FieldTag aria-hidden>당대</FieldTag>
              <TaggedInput
                type="text"
                value={historicalLabel}
                onChange={(changeEvent) => onHistoricalLabelChange(changeEvent.target.value)}
                placeholder={historicalPlaceholder}
                aria-label={`${title} 당대 지명 표기`}
              />
            </HistoricalRow>
          )}
        </PlaceBox>
        {children}
        {action}
      </LifeLineBody>
    </LifeLine>
  )
}

export function PlaceFields({
  countryId,
  birthPlace,
  deathPlace,
  burialPlace = null,
  birthHistoricalLabel = '',
  deathHistoricalLabel = '',
  burialHistoricalLabel = '',
  burialNote = '',
  setBirthPlace,
  setDeathPlace,
  setBurialPlace,
  setBirthHistoricalLabel,
  setDeathHistoricalLabel,
  setBurialHistoricalLabel,
  setBurialNote,
  setBirthCityId,
  setDeathCityId,
  onCopyBirthToDeathPlace,
  markDirty,
  placeHistory,
  onPlaceListOpen,
  children,
}: PlaceFieldsProps) {
  const [pickerRole, setPickerRole] = useState<PlaceRole | null>(null)
  const [burialNoteOpen, setBurialNoteOpen] = useState(false)
  const [mapRole, setMapRole] = useState<PlaceRole | null>(null)
  /* 수정 모드는 마운트 뒤에 값이 들어오므로 '열림'은 상태가 아니라 값에서도 파생 */
  const burialNoteVisible = burialNoteOpen || burialNote.trim() !== ''

  const getRoleState = (role: PlaceRole) => {
    if (role === 'birth') {
      return {
        place: birthPlace,
        setPlace: setBirthPlace,
        setCityId: setBirthCityId,
        histLabel: birthHistoricalLabel,
        title: '출생지',
      }
    }
    if (role === 'death') {
      return {
        place: deathPlace,
        setPlace: setDeathPlace,
        setCityId: setDeathCityId,
        histLabel: deathHistoricalLabel,
        title: '사망지',
      }
    }
    return {
      place: burialPlace,
      setPlace: setBurialPlace ?? (() => {}),
      setCityId: () => {},
      histLabel: burialHistoricalLabel,
      title: '묘소·안장지',
    }
  }

  const handleSavePinnedPlace = async (
    role: PlaceRole,
    saved: {
      headquarters: string
      headquartersLatitude: number | null
      headquartersLongitude: number | null
    },
  ) => {
    const target = getRoleState(role)
    const labelName =
      saved.headquarters.trim() ||
      target.place?.shortName ||
      target.histLabel.trim() ||
      '지정 위치'

    const nextLocal: PlaceResult = {
      displayName: labelName,
      shortName: labelName,
      placeId: target.place?.placeId,
      latitude: saved.headquartersLatitude,
      longitude: saved.headquartersLongitude,
      isManual: saved.headquartersLatitude == null,
    }
    target.setPlace(nextLocal)
    target.setCityId('')
    markDirty()

    if (
      saved.headquartersLatitude != null &&
      saved.headquartersLongitude != null
    ) {
      try {
        const canonical = await placeApi.resolve({
          id: target.place?.placeId ?? null,
          name: labelName,
          latitude: saved.headquartersLatitude,
          longitude: saved.headquartersLongitude,
          countryId: countryId || null,
          aliases: target.histLabel.trim()
            ? [{ name: target.histLabel.trim(), kind: 'HISTORICAL' }]
            : undefined,
        })
        target.setPlace({
          ...nextLocal,
          placeId: canonical.id,
          latitude: canonical.latitude,
          longitude: canonical.longitude,
          modernAddress: canonical.modernAddress,
          isManual: false,
        })
      } catch {
        // 오프라인 시 로컬 좌표 유지
      }
    }
  }

  const withDirty =
    (setter?: (value: string) => void) =>
    (value: string): void => {
      setter?.(value)
      markDirty()
    }

  const activePickerState = pickerRole ? getRoleState(pickerRole) : null
  /* 위치 지도 — 고른 장소만 칩으로, 한 번에 하나만 펼친다(장소마다 지도 줄이 서던 것을 한 줄로) */
  const mappedPlaces = (['birth', 'death', 'burial'] as const)
    .map((role) => ({ role, ...getRoleState(role) }))
    .filter((entry) => Boolean(entry.place?.shortName))
  const shownMap = mappedPlaces.find((entry) => entry.role === mapRole) ?? null
  const canCopyBirth = Boolean(birthPlace) && !samePlace(birthPlace, deathPlace)

  const slots: PlaceSlots = {
    birth: (
      <PlaceLine
        title="출생지"
        place={birthPlace}
        onPlaceChange={(place) => {
          setBirthPlace(place)
          setBirthCityId(place?.cityId ?? '')
          markDirty()
        }}
        searchPlaceholder="현대 지명 검색 · 지도 URL"
        historicalLabel={birthHistoricalLabel}
        onHistoricalLabelChange={
          setBirthHistoricalLabel ? withDirty(setBirthHistoricalLabel) : undefined
        }
        historicalPlaceholder="예: 한성부 건천동"
        onOpenPin={() => setPickerRole('birth')}
        countryId={countryId}
        placeHistory={placeHistory}
        onPlaceListOpen={onPlaceListOpen}
      />
    ),
    death: (
      <PlaceLine
        title="사망지"
        place={deathPlace}
        onPlaceChange={(place) => {
          setDeathPlace(place)
          setDeathCityId(place?.cityId ?? '')
          markDirty()
        }}
        searchPlaceholder="현대 지명 검색 · 지도 URL"
        historicalLabel={deathHistoricalLabel}
        onHistoricalLabelChange={
          setDeathHistoricalLabel ? withDirty(setDeathHistoricalLabel) : undefined
        }
        historicalPlaceholder="예: 교황령 로마"
        onOpenPin={() => setPickerRole('death')}
        countryId={countryId}
        placeHistory={placeHistory}
        onPlaceListOpen={onPlaceListOpen}
        action={
          canCopyBirth ? (
            <LabelActionBtn
              type="button"
              onClick={onCopyBirthToDeathPlace}
              title="출생지를 사망지로 복사"
            >
              <FiCopy size={11} aria-hidden />
              출생지와 같음
            </LabelActionBtn>
          ) : undefined
        }
      />
    ),
    burial: setBurialPlace ? (
        <PlaceLine
          title="묘소·안장지"
          place={burialPlace}
          onPlaceChange={(place) => {
            setBurialPlace(place)
            markDirty()
          }}
          searchPlaceholder="왕릉·묘소·묘지 검색 · 지도 URL"
          historicalLabel={burialHistoricalLabel}
          onHistoricalLabelChange={
            setBurialHistoricalLabel ? withDirty(setBurialHistoricalLabel) : undefined
          }
          historicalPlaceholder="능호·묘호 (예: 헌릉)"
          onOpenPin={() => setPickerRole('burial')}
          countryId={countryId}
          placeHistory={placeHistory}
          onPlaceListOpen={onPlaceListOpen}
          action={
            setBurialNote && !burialNoteVisible ? (
              <LabelActionBtn type="button" onClick={() => setBurialNoteOpen(true)}>
                <FiPlus size={11} aria-hidden />
                이장·안장 비고
              </LabelActionBtn>
            ) : undefined
          }
        >
          {setBurialNote && burialNoteVisible && (
            <MemoArea
              value={burialNote}
              autoFocus={burialNoteOpen && burialNote === ''}
              onChange={(changeEvent) => {
                setBurialNote(changeEvent.target.value)
                markDirty()
              }}
              placeholder="안장·이장 경위 (예: 1840년 세인트헬레나에서 파리로 이장)"
              aria-label="안장·이장 비고"
              rows={1}
            />
          )}
        </PlaceLine>
    ) : null,
    map: mappedPlaces.length > 0 ? (
          <LifeLine>
            <LifeLineLabel $chips>지도</LifeLineLabel>
            <LifeLineBody>
              <MapChips role="group" aria-label="지도에서 볼 장소">
                {mappedPlaces.map((entry) => {
                  const active = entry.role === mapRole
                  return (
                    <MapChip
                      key={entry.role}
                      type="button"
                      aria-pressed={active}
                      $active={active}
                      onClick={() => setMapRole(active ? null : entry.role)}
                      aria-label={`${entry.title} ${entry.place?.shortName ?? ''}`}
                      title={`${entry.place?.shortName ?? ''} · ${hasCoordinates(entry.place) ? '핀 좌표 기준' : '지명 검색 기준'}`}
                    >
                      {entry.title}
                    </MapChip>
                  )
                })}
              </MapChips>
              {shownMap?.place && (
                <HeadquartersMapPreview
                  key={shownMap.role}
                  headquarters={shownMap.place.modernAddress || shownMap.place.shortName}
                  latitude={shownMap.place.latitude ?? null}
                  longitude={shownMap.place.longitude ?? null}
                  departmentName={shownMap.title}
                  defaultExpanded
                  mapHeight={220}
                />
              )}
            </LifeLineBody>
          </LifeLine>
    ) : null,
  }

  return (
    <>
      {children ? (
        children(slots)
      ) : (
        <>
          {slots.birth}
          {slots.death}
          {slots.burial}
          {slots.map}
        </>
      )}

      {pickerRole && activePickerState && (
        <HeadquartersPinPickerModal
          isOpen
          onClose={() => setPickerRole(null)}
          initialHeadquarters={
            activePickerState.place?.shortName ??
            activePickerState.histLabel ??
            ''
          }
          initialLatitude={activePickerState.place?.latitude ?? null}
          initialLongitude={activePickerState.place?.longitude ?? null}
          departmentName={activePickerState.title}
          onSave={(saved) => {
            void handleSavePinnedPlace(pickerRole, saved)
            setPickerRole(null)
          }}
        />
      )}
    </>
  )
}

/* ───────────────────────── 조판 ───────────────────────── */

const MapChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const MapChip = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  height: 30px;
  padding: 0 12px;
  border-radius: ${RADIUS.pill};
  border: 1px solid
    ${({ $active, theme }) =>
      $active
        ? theme.colors.primary
        : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : 'rgba(128, 128, 128, 0.08)'
      : 'transparent'};
  font-family: inherit;
  font-size: ${FONT.meta};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  ${({ $active }) => !$active && softButtonCss()}
`

/** 장소 칸 — 두 줄이 테 하나를 나눠 갖는다(안쪽 검색 칸의 테·면은 끈다) */
const PlaceBox = styled.div`
  box-sizing: border-box;
  min-width: 0;
  border: 1px solid var(--soft-input-border, transparent);
  border-radius: var(--soft-input-radius, 12px);
  background: var(--soft-input-fill, ${({ theme }) => softFieldFill(theme)});
  transition: border-color 0.15s ease;

  &:hover {
    border-color: var(--soft-input-border-hover, transparent);
  }
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }

  & > * {
    --soft-input-border: transparent;
    --soft-input-border-hover: transparent;
    --soft-input-fill: transparent;
    --soft-input-hover: transparent;
  }
`

const SearchRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  padding-right: 5px;

  /* 안쪽 검색 칸은 포커스돼도 제 테를 두르지 않는다 — 테는 바깥 칸 하나만 */
  [data-soft-fields] & > :first-child > :first-child {
    height: 39px;
    border-color: transparent;
    background: transparent;
    box-shadow: none;
  }
`

const HistoricalRow = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  margin: 0 12px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  cursor: text;
`

const FieldTag = styled.span`
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TaggedInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const PinButton = styled.button<{ $pinned: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ $pinned, theme }) =>
    $pinned ? theme.colors.text.primary : theme.colors.text.tertiary};
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => softFieldFill(theme)};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`

/* 칸 아래 작은 글자 액션 — 사건 폼 라벨 보조 액션과 같은 결 */
const LabelActionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  margin: -2px 0 0 -6px;
  padding: 2px 6px;
  font-family: inherit;
  font-size: ${FONT.meta};
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: none;
  border-radius: ${RADIUS.control};
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.activeLight};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`
