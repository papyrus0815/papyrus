/**
 * 국가 선택 피커 — 공용 단일 구현.
 *
 * 예전엔 같은 일(현대/역사 탭·대륙·검색·시대 힌트·역사국가 인라인 등록)을 하는 모달이
 * 세 벌(CountrySelectModal 1,511줄 / CountrySearchModal 828줄 / AdvancedCountrySelectModal
 * 1,085줄)에 국가원수 비교의 핀 추가 모달(606줄)까지 있었고, 그중 두 벌은 Esc·포커스 트랩·
 * aria-modal이 없었다. 전부 이 피커로 합쳤다.
 *
 * 선택 방식(`mode`) — 피커마다 "다중 선택"의 뜻이 달랐던 것을 이름으로 갈랐다:
 * - `single`: 누르면 고르고 닫힌다.
 * - `toggle`: 누를 때마다 `onSelect`가 불린다(담기·빼기는 호출부가 정한다). 닫지 않는다.
 * - `batch`: 피커 안에서 담았다 뺐다 하다가 '선택 완료'에서 `onCommit`으로 한 번에 넘긴다.
 *   ✕·Esc·바깥 클릭으로 닫으면 아무것도 넘기지 않는다. 넘기는 값은 **최종 선택 전체**다.
 * - `add`: 추가 전용. `selectedIds`(이미 담긴 것)는 '추가됨'으로 잠기고 아래로 내려가며,
 *   새로 고른 것만 'N개 추가'에서 `onCommit`으로 넘긴다. 빼기는 피커가 아니라 호출부 행에서 한다 —
 *   역할·비고 같은 메타데이터가 달린 행을 피커 토글로 지우면 그 정보가 조용히 사라지기 때문이다.
 *
 * **document.body로 포털**한다 — 사건 등록 폼 등 다른 모달 안에서 열리기 때문이다.
 * 부모 모달 DOM 안에 남으면 (1) 부모 셸의 `backdrop-filter`가 containing block을 만들어
 * `position: fixed`가 부모 박스에 갇히고(다크 테마에서만 재현), (2) Esc의 native 이벤트가
 * 부모 모달 root까지 버블해 **자식 대신 부모가 닫힌다**.
 */
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'

import { createPortal } from 'react-dom'

import { FiArrowDown, FiArrowUp, FiCheck, FiPlus, FiSearch, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { useContinents } from '@/features/continent/use-continents.hook'
import { getStateTypeLabel } from '@/entities/historical-country/lib/utils'
import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { formatCountryPeriod } from '@/shared/lib/country-period'
import {
  boostByHintYearRange,
  filterCountriesByQuery,
  formatHintYearRange,
  isHintYearRangeUsable,
  matchesHintYearRange,
  type CountryHintYearRange,
} from '@/shared/lib/country-picker-filter'
import { glassCardMixin, scrollbarMixin } from '@/shared/styles/mixins'
import {
  HistoricalCountryCreateButton,
  HistoricalCountryCreateHost,
  HistoricalCountryCreateIcon,
  useCanCreateHistoricalCountry,
} from '@/shared/ui/country-picker-create/historical-country-create'
import { ModalOverlay } from '@/shared/ui/modal/modal.styles'
import { useModalBehavior } from '@/shared/ui/modal/use-modal-behavior.hook'

import {
  coerceSortField,
  moveAddedLast,
  sortHistoricalCountries,
  sortModernCountries,
  type CountryPickerHistoricalOption,
  type CountryPickerKind,
  type CountryPickerModernOption,
  type CountryPickerPick,
  type CountryPickerSortField,
} from './country-picker.lib'

interface CountryPickerBaseProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  /** 검색창 안내 문구 — 없으면 탭에 맞춘 기본 문구 */
  placeholder?: string
  modernCountries: CountryPickerModernOption[]
  historicalCountries: CountryPickerHistoricalOption[]
  /** 한쪽 탭만 보일 때(연결 현대국가·후임 역사국가 등). 기본 'all' */
  scope?: 'all' | CountryPickerKind
  /** 열릴 때 먼저 보여 줄 탭 — 생략하면 선택값·시대 힌트로 판단 */
  initialKind?: CountryPickerKind
  /** 지금 걸려 있는 값 — 체크 표시·여는 탭 결정·batch 초기값에 쓰인다 */
  selectedIds?: string[]
  /**
   * 시대 힌트(F42) — 저작 대상의 부호 연도 범위(BC 음수). 겹치는 역사국가를
   * 상단으로 올릴 뿐 **걸러내지 않는다**(망명·유년기 등 경계 사례 보호).
   */
  hintYearRange?: CountryHintYearRange
  /**
   * 선택 해제 — 주어지면 고른 값이 있을 때 헤더에 해제 버튼이 뜬다(검토 IA-14).
   * '전체 국가'·'선택 안 함' 같은 sentinel 행을 목록에 끼우면 이름 정렬에 섞여 파묻히고
   * 반대 탭에서는 사라진다 — 탭·정렬과 무관한 헤더 액션이 정답이다.
   */
  onClearSelection?: () => void
  /** 해제 버튼 글자 — 기본 '선택 해제' */
  clearSelectionLabel?: string
  /** 열릴 때 미리 적용할 대륙 id(검토 IA-9) */
  initialContinentId?: string
  /** 열릴 때 검색창에 미리 넣을 말 — AI가 쓴 나라 이름으로 기존 나라를 찾을 때 */
  initialSearchTerm?: string
  /** 대륙 이름 목록 — 없으면 공용 대륙 쿼리를 쓴다 */
  continentList?: { id: string; name: string }[]
  /** 목록을 아직 받는 중 — 빈 목록을 '결과 없음'으로 오인하지 않게 */
  isLoading?: boolean
}

export type CountryPickerProps = CountryPickerBaseProps &
  (
    | { mode: 'single' | 'toggle'; onSelect: (country: CountryPickerPick) => void }
    | { mode: 'batch' | 'add'; onCommit: (countries: CountryPickerPick[]) => void }
  )

const EMPTY_IDS: string[] = []

export function CountryPicker(props: CountryPickerProps) {
  const {
    isOpen,
    onClose,
    title = '국가 선택',
    placeholder,
    modernCountries,
    historicalCountries,
    scope = 'all',
    initialKind,
    selectedIds = EMPTY_IDS,
    hintYearRange,
    onClearSelection,
    clearSelectionLabel = '선택 해제',
    initialContinentId,
    initialSearchTerm,
    continentList: continentListProp,
    isLoading = false,
  } = props
  const mode = props.mode
  /** batch·add는 피커 안의 초안을 고치다가 한 번에 넘긴다 */
  const usesDraft = mode === 'batch' || mode === 'add'
  const playClick = useClickSound()
  const { data: continentQueryData } = useContinents()
  const continentList = continentListProp ?? continentQueryData

  const [kind, setKind] = useState<CountryPickerKind>(
    scope === 'historical' ? 'historical' : initialKind ?? 'modern',
  )
  /**
   * 대륙 필터 값은 **continentId**다(검토 IA-9) — 이름이 키면 호출 화면(id)과 값을
   * 주고받을 수 없고, 동명 대륙이 조용히 합쳐지고, 이름이 바뀌면 필터가 무효가 된다.
   */
  const [continentId, setContinentId] = useState<string>(initialContinentId ?? 'all')
  const [searchTerm, setSearchTerm] = useState('')
  const deferredSearchTerm = useDeferredValue(searchTerm)
  const [sortBy, setSortBy] = useState<CountryPickerSortField>('name')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [createOpen, setCreateOpen] = useState(false)
  /** batch·add 모드 — 피커 안에서만 담았다 뺐다 하는 초안. '선택 완료' 전엔 호출부가 모른다. */
  const [draftIds, setDraftIds] = useState<string[]>([])
  /** 인라인 등록으로 방금 만든 역사국가 — 목록 refetch 전에도 이름·종류를 잃지 않도록 보관 */
  const [createdCountries, setCreatedCountries] = useState<CountryPickerHistoricalOption[]>([])
  const wasOpenRef = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)

  /**
   * Esc·포커스 트랩·스크롤락·포커스 복원 일괄.
   *
   * `createOpen`(역사국가 등록 폼이 이 모달 *안에* 열린 상태)일 때는 Esc와 트랩을 끈다 —
   * 등록 폼 셸(CountryFormShell)이 Esc를 window에서 듣는데, 여기서 먼저 잡아
   * stopPropagation하면 **등록 폼 대신 피커가 닫힌다**.
   */
  useModalBehavior({
    isOpen,
    onClose,
    containerRef,
    closeOnEsc: !createOpen,
    trapFocus: !createOpen,
  })
  const canCreateHistorical = useCanCreateHistoricalCountry()

  /**
   * 열리는 순간에만 초기화 — 현재 선택이 역사국가면 역사 탭으로 연다(F19①).
   * 무조건 '현대'로 열면 역사국가 선택분이 보이지 않아 미선택으로 오인하게 된다.
   */
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false
      setCreateOpen(false)
      return
    }
    if (wasOpenRef.current) return
    wasOpenRef.current = true
    // add 모드의 selectedIds는 '이미 담긴 것'이라 여는 탭을 정할 근거가 아니다
    const selectedInHistorical =
      mode !== 'add' &&
      historicalCountries.some((country) => selectedIds.includes(country.id))
    const hintEndYear = hintYearRange?.endYear ?? hintYearRange?.startYear
    const hintInHistoricalEra = hintEndYear != null && hintEndYear < 1945
    setKind(
      scope !== 'all'
        ? scope
        : initialKind
          ? initialKind
          : selectedInHistorical || hintInHistoricalEra
            ? 'historical'
            : 'modern',
    )
    setContinentId(initialContinentId ?? 'all')
    setSearchTerm(initialSearchTerm ?? '')
    setDraftIds(mode === 'add' ? [] : selectedIds)
    setCreatedCountries([])
  }, [isOpen, mode, scope, initialKind, selectedIds, historicalCountries, initialContinentId, initialSearchTerm, hintYearRange])

  /** add 모드에서 잠긴(이미 담긴) id — 다른 모드에선 비어 있다 */
  const addedIdSet = useMemo(
    () => new Set(mode === 'add' ? selectedIds : []),
    [mode, selectedIds],
  )

  const effectiveSortBy = coerceSortField(kind, sortBy)

  const continentNameById = useMemo(() => {
    const map = new Map<string, string>()
    ;(continentList ?? []).forEach((continent) => {
      map.set(continent.id, continent.name)
    })
    return map
  }, [continentList])

  /**
   * 대륙 칩 — 현대 국가가 실제 속한 대륙만. **id를 값으로, 이름은 표시용**이다.
   * 이름을 못 찾은 대륙(참조 목록이 아직 안 옴)은 건너뛴다 — uuid를 보여 주느니 잠시 안 보이는 편이 낫다.
   */
  const continents = useMemo(() => {
    const seen = new Map<string, string>()
    modernCountries.forEach((country) => {
      if (!country.continentId || seen.has(country.continentId)) return
      const continentName = continentNameById.get(country.continentId)
      if (continentName) seen.set(country.continentId, continentName)
    })
    return Array.from(seen, ([id, name]) => ({ id, name })).sort((left, right) =>
      left.name.localeCompare(right.name, 'ko'),
    )
  }, [modernCountries, continentNameById])

  const getContinentName = useCallback(
    (country: CountryPickerModernOption | CountryPickerHistoricalOption) =>
      country.continentId ? continentNameById.get(country.continentId) : undefined,
    [continentNameById],
  )

  const visibleModern = useMemo(() => {
    if (kind !== 'modern') return []
    // 검색 필드는 공용 스펙(name·enName·localName·isoCode + 대륙명) 단일 출처(F19②)
    const searched = filterCountriesByQuery(modernCountries, deferredSearchTerm, getContinentName)
    const narrowed =
      continentId === 'all'
        ? searched
        : searched.filter((country) => country.continentId === continentId)
    return moveAddedLast(
      sortModernCountries(narrowed, effectiveSortBy, sortOrder, continentNameById),
      addedIdSet,
    )
  }, [
    addedIdSet,
    kind,
    modernCountries,
    deferredSearchTerm,
    getContinentName,
    continentId,
    effectiveSortBy,
    sortOrder,
    continentNameById,
  ])

  const visibleHistorical = useMemo(() => {
    if (kind !== 'historical') return []
    const searched = filterCountriesByQuery(historicalCountries, deferredSearchTerm, getContinentName)
    const sorted = sortHistoricalCountries(searched, effectiveSortBy, sortOrder)
    // 시대 힌트는 역사 탭에서만 — 상단 정렬만, 제외 없음(F42)
    return moveAddedLast(boostByHintYearRange(sorted, hintYearRange), addedIdSet)
  }, [addedIdSet, kind, historicalCountries, deferredSearchTerm, getContinentName, effectiveSortBy, sortOrder, hintYearRange])

  const visibleCount = kind === 'modern' ? visibleModern.length : visibleHistorical.length

  const isMulti = mode !== 'single'
  /** 체크 표시의 기준 — batch·add는 초안, 나머지는 호출부 값 */
  const checkedIds = usesDraft ? draftIds : selectedIds

  /** id → 표시용 항목. 목록에 없으면(방금 등록한 국가) 등록분에서 찾는다 */
  const resolvePick = (id: string): (CountryPickerPick & { flag: string | null }) | null => {
    const modern = modernCountries.find((country) => country.id === id)
    if (modern) {
      return { id, name: modern.name, isHistorical: false, flag: modern.flagEmoji || '🌐' }
    }
    const historical =
      historicalCountries.find((country) => country.id === id) ??
      createdCountries.find((country) => country.id === id)
    if (historical) return { id, name: historical.name, isHistorical: true, flag: null }
    return null
  }

  const pick = (country: CountryPickerPick) => {
    if (addedIdSet.has(country.id)) return
    playClick()
    if (props.mode === 'batch' || props.mode === 'add') {
      setDraftIds((previous) =>
        previous.includes(country.id)
          ? previous.filter((id) => id !== country.id)
          : [...previous, country.id],
      )
      return
    }
    if (props.mode === 'single' || props.mode === 'toggle') props.onSelect(country)
    if (props.mode === 'single') onClose()
  }

  const commit = () => {
    if (props.mode !== 'batch' && props.mode !== 'add') return
    const picks = draftIds
      .map(resolvePick)
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .map(({ id, name, isHistorical }) => ({ id, name, isHistorical }))
    // 추가 전용은 새로 고른 게 없으면 넘길 것도 없다(버튼도 잠겨 있다)
    if (props.mode === 'add' && picks.length === 0) return
    playClick()
    props.onCommit(picks)
    onClose()
  }

  /** 인라인 등록(F20) — 생성 즉시 선택해 저작 흐름(입력값)을 끊지 않는다 */
  const handleCreated = (created: { id: string; name: string }) => {
    setCreateOpen(false)
    if (props.mode === 'batch' || props.mode === 'add') {
      setCreatedCountries((previous) =>
        previous.some((country) => country.id === created.id) ? previous : [...previous, created],
      )
      setDraftIds((previous) => (previous.includes(created.id) ? previous : [...previous, created.id]))
      return
    }
    if (props.mode === 'single' || props.mode === 'toggle') {
      props.onSelect({ id: created.id, name: created.name, isHistorical: true })
    }
    if (props.mode === 'single') onClose()
  }

  const hintActive = isHintYearRangeUsable(hintYearRange)
  const showCreateCta = kind === 'historical' && canCreateHistorical
  const modernCountryOptions = useMemo(
    () => modernCountries.map(({ id, name }) => ({ id, name })),
    [modernCountries],
  )
  const historicalCountryOptions = useMemo(
    () => historicalCountries.map(({ id, name }) => ({ id, name })),
    [historicalCountries],
  )

  if (!isOpen) return null

  /**
   * 고른 국가 트레이 — 탭·검색·대륙 필터와 무관하게 **지금 담긴 것**을 늘 보여 주고 한 번에 뺀다.
   * 글자는 국기와 이름을 **한 문자열**로 — 목록 행 이름과 겹치지 않게.
   */
  const selectedEntries = checkedIds
    .map(resolvePick)
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

  /**
   * 한 줄 — 모든 모드 공통. 체크는 **단일 선택에도** 붙는다(검토 IA-14) — 지금 걸려 있는 값을
   * 정렬·스크롤 뒤에도 확인할 수 있어야 한다. 고르지 않은 줄은 마우스를 올렸을 때만 '+'.
   * add 모드에서 이미 담긴 줄은 잠기고 '추가됨'을 단다(눌러도 아무 일 없던 예전 함정 제거).
   */
  const renderRow = (country: CountryPickerPick, leading: React.ReactNode, trailing: React.ReactNode) => {
    const isAdded = addedIdSet.has(country.id)
    const isChecked = isAdded || checkedIds.includes(country.id)
    return (
      <CountryRow
        key={country.id}
        type="button"
        aria-pressed={isChecked}
        disabled={isAdded}
        $selected={isChecked && !isAdded}
        onClick={() => pick(country)}
      >
        {leading}
        <RowName>{country.name}</RowName>
        {trailing}
        {isAdded && <AddedBadge>추가됨</AddedBadge>}
        <RowCheck $selected={isChecked} aria-hidden="true">
          {isChecked ? <FiCheck size={13} /> : <FiPlus size={13} />}
        </RowCheck>
      </CountryRow>
    )
  }

  const modal = (
    <ModalOverlay onClick={onClose}>
      <ModalContent
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
          <ModalHeaderActions>
            {onClearSelection && selectedIds.length > 0 && (
              <ClearSelectionButton
                type="button"
                onClick={() => {
                  playClick()
                  onClearSelection()
                }}
              >
                {clearSelectionLabel}
              </ClearSelectionButton>
            )}
            <ModalCloseButton type="button" aria-label="닫기" onClick={onClose}>
              <FiX />
            </ModalCloseButton>
          </ModalHeaderActions>
        </ModalHeader>

        {/* 조작 한 줄 — [현대|역사] 전환 · 검색 · 정렬 */}
        <Controls>
          {scope === 'all' && (
            <TypeSegment role="radiogroup" aria-label="국가 종류">
              {(
                [
                  ['modern', '현대 국가'],
                  ['historical', '역사적 국가'],
                ] as const
              ).map(([type, label]) => (
                <TypeSegmentBtn
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={kind === type}
                  $active={kind === type}
                  onClick={() => {
                    setKind(type)
                    setContinentId('all')
                  }}
                >
                  {label}
                </TypeSegmentBtn>
              ))}
            </TypeSegment>
          )}
          <SearchWrapper>
            <FiSearch aria-hidden="true" />
            <SearchInput
              type="text"
              placeholder={placeholder ?? (kind === 'modern' ? '국가·ISO 코드 검색' : '역사국가 검색')}
              aria-label="국가 검색"
              data-autofocus=""
              value={searchTerm}
              onChange={(changeEvent) => setSearchTerm(changeEvent.target.value)}
            />
          </SearchWrapper>
          <SortRow>
            <SortFieldSelect
              aria-label="정렬 기준"
              value={effectiveSortBy}
              onChange={(changeEvent) =>
                setSortBy(changeEvent.target.value as CountryPickerSortField)
              }
            >
              {kind === 'modern' ? (
                <>
                  <option value="name">이름순</option>
                  <option value="isoCode">ISO 코드순</option>
                  <option value="continent">대륙순</option>
                  <option value="population">인구순</option>
                  <option value="areaSqKm">면적순</option>
                </>
              ) : (
                <>
                  <option value="name">이름순</option>
                  <option value="startYear">시작년도순</option>
                </>
              )}
            </SortFieldSelect>
            <SortOrderBtn
              type="button"
              aria-label={sortOrder === 'asc' ? '오름차순 — 누르면 내림차순' : '내림차순 — 누르면 오름차순'}
              title={sortOrder === 'asc' ? '오름차순' : '내림차순'}
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            >
              {sortOrder === 'asc' ? <FiArrowUp size={14} /> : <FiArrowDown size={14} />}
            </SortOrderBtn>
          </SortRow>
        </Controls>

        {kind === 'modern' && continents.length > 0 && (
          <ContinentRow role="radiogroup" aria-label="대륙">
            {[{ id: 'all', name: '전체' }, ...continents].map((continent) => (
              <ContinentChip
                key={continent.id}
                type="button"
                role="radio"
                aria-checked={continentId === continent.id}
                $active={continentId === continent.id}
                onClick={() => setContinentId(continent.id)}
              >
                {continent.name}
              </ContinentChip>
            ))}
          </ContinentRow>
        )}

        {isMulti && selectedEntries.length > 0 && (
          <SelectedTray aria-label="고른 국가">
            {selectedEntries.map((entry) => (
              <SelectedChip key={entry.id}>
                <span>{entry.flag ? `${entry.flag} ${entry.name}` : entry.name}</span>
                <SelectedChipRemove
                  type="button"
                  aria-label={`${entry.name} 빼기`}
                  onClick={() =>
                    pick({ id: entry.id, name: entry.name, isHistorical: entry.isHistorical })
                  }
                >
                  <FiX size={12} />
                </SelectedChipRemove>
              </SelectedChip>
            ))}
          </SelectedTray>
        )}

        {/* 시대 힌트 안내 — '걸러내지 않았다'를 함께 알린다 (F42) */}
        {hintActive && kind === 'historical' && (
          <HintNotice>
            <HintChip>시대 일치</HintChip>
            {formatHintYearRange(hintYearRange)}에 존속한 국가를 위로
            올렸습니다. 나머지도 그대로 있습니다.
          </HintNotice>
        )}

        {/*
         * 목록 — 한 나라 = **한 줄 한 단**(국기 · 이름 · 메타 · 체크). 두 단 격자는 가나다순이
         * 지그재그로 읽혀 찾는 이름을 눈으로 따라가기 어려웠다.
         */}
        <CountryList>
          {kind === 'modern' &&
            visibleModern.map((country) => {
              const meta = [
                country.isoCode,
                getContinentName(country),
                country.capital && `수도 ${country.capital}`,
              ]
              return renderRow(
                { id: country.id, name: country.name, isHistorical: false },
                <RowFlag aria-hidden="true">{country.flagEmoji || '🌐'}</RowFlag>,
                <RowMeta>{meta.filter(Boolean).join(' · ')}</RowMeta>,
              )
            })}
          {kind === 'historical' &&
            visibleHistorical.map((country) => {
              const meta = [
                formatCountryPeriod(country),
                country.stateType ? getStateTypeLabel(country.stateType) : null,
                country.enName,
              ]
              // 국기는 현대 국가만 — 역사국가 행마다 같은 🏛️를 세우면 반복만 된다
              return renderRow(
                { id: country.id, name: country.name, isHistorical: true },
                null,
                <>
                  {hintActive && matchesHintYearRange(country, hintYearRange) && (
                    <HintChip>시대 일치</HintChip>
                  )}
                  <RowMeta>{meta.filter(Boolean).join(' · ')}</RowMeta>
                </>,
              )
            })}
          {visibleCount === 0 && (
            <EmptyMessage>{isLoading ? '국가 목록을 불러오는 중…' : '검색 결과가 없습니다.'}</EmptyMessage>
          )}
          {/* F20: 없으면 폼을 떠나야 했던 흐름 — 여기서 등록하고 자동 선택 */}
          {showCreateCta && (
            <CreateCtaRow>
              <HistoricalCountryCreateButton
                type="button"
                $variant={visibleCount === 0 ? 'block' : 'inline'}
                onClick={() => {
                  playClick()
                  setCreateOpen(true)
                }}
              >
                <HistoricalCountryCreateIcon />
                {visibleCount === 0 ? '새 역사국가 등록' : '찾는 국가가 없나요? 새 역사국가 등록'}
              </HistoricalCountryCreateButton>
            </CreateCtaRow>
          )}
        </CountryList>

        {/* 여러 개를 고르는 모드는 고를 때마다 닫히지 않는다 — 끝났다는 동작이 있어야 한다 */}
        {isMulti && (
          <ModalFooter>
            <FooterSummary>
              {selectedEntries.length > 0
                ? `${selectedEntries.length}개 국가를 골랐습니다`
                : mode === 'add'
                  ? addedIdSet.size > 0
                    ? `이미 ${addedIdSet.size}개가 담겨 있습니다 — 새로 더할 국가를 고르세요`
                    : '누르면 담기고, 다시 누르면 빠집니다'
                  : '누르면 담기고, 다시 누르면 빠집니다'}
            </FooterSummary>
            {mode === 'add' ? (
              <DoneButton type="button" onClick={commit} disabled={selectedEntries.length === 0}>
                {selectedEntries.length > 0 ? `${selectedEntries.length}개 추가` : '추가'}
              </DoneButton>
            ) : mode === 'batch' ? (
              <DoneButton type="button" onClick={commit}>
                선택 완료
              </DoneButton>
            ) : (
              <DoneButton type="button" onClick={onClose}>
                완료
              </DoneButton>
            )}
          </ModalFooter>
        )}

        {/* 등록 모달 — ModalContent(stopPropagation) 안에 두어야 폼 클릭이
            오버레이 onClick={onClose}로 버블링돼 피커까지 닫히지 않는다 */}
        <HistoricalCountryCreateHost
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          modernCountries={modernCountryOptions}
          historicalCountries={historicalCountryOptions}
          onCreated={handleCreated}
        />
      </ModalContent>
    </ModalOverlay>
  )

  if (typeof document === 'undefined') return null

  return createPortal(modal, document.body)
}

// Styled Components
/* 표면은 공용 glassCardMixin(web-admin 모달 규약), 오버레이도 공용 ModalOverlay */
const ModalContent = styled.div`
  ${({ theme }) => glassCardMixin(theme)}
  width: 100%;
  max-width: 640px;
  height: min(720px, 86vh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 8px;
  outline: none;
`

const ModalHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 16px 12px 20px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const ModalTitle = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

/** 헤더 우측 액션 묶음 — 선택 해제(IA-14)와 닫기 ✕ */
const ModalHeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
`

const ClearSelectionButton = styled.button`
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ModalCloseButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  svg {
    width: 16px;
    height: 16px;
  }
  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

/* [종류] [검색……] [정렬]. 좁으면 종류·정렬이 한 줄, 검색이 아래 한 줄을 통째로 쓴다. */
const Controls = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 20px 10px;

  @media (max-width: 560px) {
    padding: 10px 16px;
  }
`

const TypeSegment = styled.div`
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#161616' : '#f4f4f4')};
  flex-shrink: 0;
`

const TypeSegmentBtn = styled.button<{ $active: boolean }>`
  padding: 5px 11px;
  border: none;
  border-radius: 4px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  background: ${({ theme, $active }) =>
    $active ? (theme.mode === 'dark' ? '#262626' : '#ffffff') : 'transparent'};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 1px;
  }
`

const SearchWrapper = styled.div`
  flex: 1 1 200px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 11px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  transition: border-color 0.15s ease;

  svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.text.primary};
  }

  /* 좁으면 검색이 아래 한 줄을 통째로 쓴다(종류·정렬은 윗줄) */
  @media (max-width: 560px) {
    order: 3;
    flex-basis: 100%;
  }
`

const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-family: inherit;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  /* 포커스 표시는 감싼 칸(SearchWrapper:focus-within)이 한다 — 링이 안팎 두 겹이 되지 않게 */
  &:focus,
  &:focus-visible {
    outline: none;
    box-shadow: none;
  }
`

const SortRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;

  @media (max-width: 560px) {
    margin-left: auto;
  }
`

const SortFieldSelect = styled.select`
  height: 34px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background-color: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: inherit;
  font-size: 12.5px;
  cursor: pointer;
`

const SortOrderBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

/** 대륙 — 가로 칩 한 줄(넘치면 가로 스크롤) */
const ContinentRow = styled.div`
  display: flex;
  gap: 6px;
  padding: 0 20px 10px;
  overflow-x: auto;
  scrollbar-width: none;
  flex-shrink: 0;
  mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent);

  &::-webkit-scrollbar {
    display: none;
  }
`

const ContinentChip = styled.button<{ $active: boolean }>`
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme, $active }) => ($active ? theme.colors.button.primary : theme.colors.border.default)};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.button.primary : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.button.text : theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
`

/** 고른 국가 트레이 — 한 줄 칩, 넘치면 줄바꿈(높이 상한 안에서 스크롤) */
const SelectedTray = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 76px;
  overflow-y: auto;
  padding: 0 20px 10px;
  flex-shrink: 0;
`

const SelectedChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px 2px 9px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f2f2f2')};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
`

const SelectedChipRemove = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: rgba(239, 68, 68, 0.1);
  }
`

/** 목록 — 한 단. 줄 사이 구분은 선 없이 간격·hover 면으로만 */
const CountryList = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 6px 10px 10px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  ${scrollbarMixin}
`

const RowCheck = styled.span<{ $selected: boolean }>`
  flex-shrink: 0;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  color: ${({ $selected, theme }) =>
    $selected ? theme.colors.button.text : theme.colors.text.tertiary};
  background: ${({ $selected, theme }) =>
    $selected ? theme.colors.button.primary : 'transparent'};
  opacity: ${({ $selected }) => ($selected ? 1 : 0)};
  transition: opacity 0.12s ease;
`

const CountryRow = styled.button<{ $selected: boolean }>`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 38px;
  flex-shrink: 0;
  padding: 5px 10px;
  border: none;
  border-radius: 6px;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  background: ${({ $selected, theme }) =>
    $selected ? (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.09)' : '#efefef') : 'transparent'};
  transition: background 0.12s ease;

  &:hover {
    background: ${({ $selected, theme }) =>
      $selected
        ? theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.13)'
          : '#eaeaea'
        : theme.colors.hover};
  }
  &:hover ${RowCheck}, &:focus-visible ${RowCheck} {
    opacity: 1;
  }
  /* add 모드의 이미 담긴 줄 — 체크는 보이되 누를 수 없다 */
  &:disabled {
    cursor: default;
    background: transparent;
  }
  &:disabled ${RowCheck} {
    background: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: -2px;
  }
`

const RowFlag = styled.span`
  flex-shrink: 0;
  width: 24px;
  text-align: center;
  font-size: 19px;
  line-height: 1;
`

const RowName = styled.span`
  flex-shrink: 1;
  min-width: 0;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

/* 이름 옆에 붙는 구별 단서(ISO·대륙 / 존속 기간·형태) — 남는 폭을 쓰고 넘치면 말줄임 */
const RowMeta = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ModalFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px 12px 20px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-shrink: 0;
`

const FooterSummary = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const DoneButton = styled.button`
  height: 34px;
  padding: 0 18px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.button.text};
  background: ${({ theme }) => theme.colors.button.primary};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const AddedBadge = styled.span`
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const HintNotice = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 20px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-shrink: 0;
`

const HintChip = styled.span`
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.tertiary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
`

/** 인라인 등록 CTA 행 (F20) */
const CreateCtaRow = styled.div`
  display: flex;
  justify-content: center;
  padding: 8px 0 4px;
`

const EmptyMessage = styled.div`
  padding: 48px 20px;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 14px;
`
