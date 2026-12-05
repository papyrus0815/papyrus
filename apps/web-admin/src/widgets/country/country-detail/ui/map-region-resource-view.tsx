/**
 * 지도 및 지역 — 자원 매장지(탄전·유전·가스전·광산) 전용 뷰
 *
 * 구성:
 *  1) 2열 벤토 인포그래픽 (매장지 유형 구성 / 채굴·생산 연표)
 *  2) 좌우 병렬 아틀라스 데스크: 좌측 원장 목록 + 우측(다중 핀 지도 + 상세/총람 패널)
 *
 * 탄전 > 탄광처럼 상위·하위 매장지를 잇고, 상세에서 하위 매장지를 바로 추가할 수 있다.
 */
import { type ReactNode, useEffect, useMemo, useState } from 'react'

import { FiEdit2, FiPlus, FiTrash2, FiZap } from 'react-icons/fi'
import { GiMining } from 'react-icons/gi'
import { useTheme } from 'styled-components'

import {
  type ResourceDeposit,
  type ResourceDepositType,
  useDeleteResourceDeposit,
  useResourceDeposits,
  useUpdateResourceDeposit,
} from '@/entities/country/api.resource-deposit'
import {
  BentoCard,
  BentoCardBadge,
  BentoCardBody,
  BentoCardHeader,
  BentoCardTitle,
  BentoCardTitleGroup,
  BentoGrid2Col,
  MiniDonutRing,
  type SegmentSlice,
  StackedSegmentBar,
} from '@/entities/event/ui/bento-primitives'
import { InlineText } from '@/pages/events/detail/components/inline'
import { LedgerTableSkeleton } from '@/shared/ui/ledger-skeleton'
import { ConfirmDialog } from '@/shared/ui/confirm-dialog/confirm-dialog'
import { notify } from '@/shared/ui/toast'

import {
  BentoLegendChip,
  BentoLegendWrap,
  FilterPill,
  LegendDot,
  ListEmptyState,
  ListToolbarRow,
  MapCard,
  PillToolbar,
  RankRowBtn,
  RankRowList,
  RankTrack,
  RegionDetailHeader,
  RegionDetailPanel,
  RegionListItem,
  RegionListPanel,
  RegionSplitLayout,
  RegisterButton,
  ResourceDepositFormModal,
  SearchInput,
  SortSelect,
  useListKeyboard,
  useRegionPalette,
  useRegionUrlState,
} from './map-region'
import {
  DEPOSIT_STATUS_LABEL,
  DEPOSIT_TYPE_LABEL,
  formatProductionPeriod,
  getDepositTypeBadge,
  getDepositTypeColor,
} from './map-region/resource-deposit-meta'

type DepositFilter = 'all' | ResourceDepositType
type DepositSort = 'name' | 'period' | 'recent'

const FILTER_VALUES = [
  'all',
  'COALFIELD',
  'OILFIELD',
  'GASFIELD',
  'MINE',
  'OTHER',
] as const
const SORT_VALUES = ['name', 'period', 'recent'] as const

const TYPE_ORDER: ResourceDepositType[] = [
  'COALFIELD',
  'OILFIELD',
  'GASFIELD',
  'MINE',
  'OTHER',
]

interface MapRegionResourceViewProps {
  country: {
    id: string
    name: string
    latitude?: number | null
    longitude?: number | null
  }
}

const FILTERS: { value: DepositFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  ...TYPE_ORDER.map((type) => ({ value: type, label: DEPOSIT_TYPE_LABEL[type] })),
]

const SORT_OPTIONS = [
  { value: 'name' as const, label: '이름순' },
  { value: 'period' as const, label: '생산 시작 연도순' },
  { value: 'recent' as const, label: '최근 등록순' },
]

function resourceNames(item: ResourceDeposit): string {
  return item.resources.map((resource) => resource.name).join('·')
}

function buildSubtitle(item: ResourceDeposit): string {
  const parts: string[] = []
  const names = resourceNames(item)
  if (names) parts.push(names)
  if (item.region) parts.push(item.region)
  const period = formatProductionPeriod(
    item.productionStartYear,
    item.productionEndYear,
  )
  if (period) parts.push(period)
  if (item.parentName) parts.push(`${item.parentName} 소속`)
  return parts.join(' · ')
}

function parseCoordPair(
  raw: string,
): { lat: number | null; lng: number | null } | null {
  const trimmed = raw.trim()
  if (!trimmed) return { lat: null, lng: null }
  const parts = trimmed.split(',').map((part) => part.trim())
  if (parts.length !== 2) return null
  const lat = Number(parts[0])
  const lng = Number(parts[1])
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null
  }
  return { lat, lng }
}

function validateYearInput(raw: string): string | null {
  if (!raw.trim()) return null
  const year = Number(raw.trim())
  return Number.isInteger(year) && year >= -9999 && year <= 9999
    ? null
    : '정수 연도를 입력하세요'
}

export function MapRegionResourceView({ country }: MapRegionResourceViewProps) {
  const palette = useRegionPalette()
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  const url = useRegionUrlState<DepositFilter, DepositSort>({
    prefix: 'resource',
    filterValues: FILTER_VALUES,
    sortValues: SORT_VALUES,
    defaultFilter: 'all',
    defaultSort: 'name',
  })

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ResourceDeposit | null>(null)
  const [createParentId, setCreateParentId] = useState<string | null>(null)
  const [autoRunAi, setAutoRunAi] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<ResourceDeposit | null>(
    null,
  )

  const { data: allDeposits = [], isLoading } = useResourceDeposits(country.id)
  const updateMutation = useUpdateResourceDeposit()
  const deleteMutation = useDeleteResourceDeposit()

  const saveInline = (
    itemId: string,
    patch: Parameters<typeof updateMutation.mutate>[0]['data'],
    successMsg = '저장했습니다',
  ) => {
    updateMutation.mutate(
      { id: itemId, data: patch },
      {
        onSuccess: () => notify.success(successMsg),
        onError: (err) =>
          notify.error(
            err instanceof Error ? err.message : '저장에 실패했습니다',
          ),
      },
    )
  }

  const childrenByParent = useMemo(() => {
    const map = new Map<string, ResourceDeposit[]>()
    for (const deposit of allDeposits) {
      if (!deposit.parentId) continue
      const list = map.get(deposit.parentId) ?? []
      list.push(deposit)
      map.set(deposit.parentId, list)
    }
    for (const list of map.values()) {
      list.sort((left, right) => left.name.localeCompare(right.name, 'ko'))
    }
    return map
  }, [allDeposits])

  const filteredAndSorted = useMemo(() => {
    let list = allDeposits
    if (url.filter !== 'all')
      list = list.filter((deposit) => deposit.type === url.filter)
    if (url.search.trim()) {
      const query = url.search.trim().toLowerCase()
      list = list.filter(
        (deposit) =>
          deposit.name.toLowerCase().includes(query) ||
          (deposit.localName ?? '').toLowerCase().includes(query) ||
          (deposit.region ?? '').toLowerCase().includes(query) ||
          (deposit.operatorName ?? '').toLowerCase().includes(query) ||
          deposit.resources.some((resource) =>
            resource.name.toLowerCase().includes(query),
          ),
      )
    }
    const sorted = [...list]
    if (url.sort === 'name') {
      sorted.sort((left, right) => left.name.localeCompare(right.name, 'ko'))
    } else if (url.sort === 'period') {
      sorted.sort(
        (left, right) =>
          (left.productionStartYear ?? Number.MAX_SAFE_INTEGER) -
            (right.productionStartYear ?? Number.MAX_SAFE_INTEGER) ||
          left.name.localeCompare(right.name, 'ko'),
      )
    } else {
      sorted.sort(
        (left, right) =>
          new Date(right.createdAt).getTime() -
          new Date(left.createdAt).getTime(),
      )
    }
    return sorted
  }, [allDeposits, url.filter, url.search, url.sort])

  const selectedItem = url.selectedId
    ? allDeposits.find((deposit) => deposit.id === url.selectedId) ?? null
    : null

  useEffect(() => {
    if (
      url.selectedId &&
      !isLoading &&
      !allDeposits.some((deposit) => deposit.id === url.selectedId)
    ) {
      url.setSelectedId(null)
    }
  }, [allDeposits, isLoading, url])

  const infographic = useMemo(() => {
    const counts: Record<ResourceDepositType, number> = {
      COALFIELD: 0,
      OILFIELD: 0,
      GASFIELD: 0,
      MINE: 0,
      OTHER: 0,
    }
    let pinnedCount = 0
    let activeCount = 0
    for (const deposit of allDeposits) {
      counts[deposit.type]++
      if (deposit.latitude != null && deposit.longitude != null) pinnedCount++
      if (deposit.status === 'ACTIVE') activeCount++
    }

    const typeSlices: SegmentSlice[] = TYPE_ORDER.map((type) => ({
      key: type,
      label: DEPOSIT_TYPE_LABEL[type],
      value: counts[type],
      color: getDepositTypeColor(type, isDark),
    })).filter((slice) => slice.value > 0)

    // 연표: 생산 기간이 있는 매장지를 시작 연도순으로 (필터 반영)
    const pool =
      url.filter !== 'all'
        ? allDeposits.filter((deposit) => deposit.type === url.filter)
        : allDeposits
    const timed = pool
      .filter(
        (deposit) =>
          deposit.productionStartYear != null ||
          deposit.productionEndYear != null,
      )
      .sort(
        (left, right) =>
          (left.productionStartYear ?? left.productionEndYear ?? 0) -
          (right.productionStartYear ?? right.productionEndYear ?? 0),
      )
      .slice(0, 6)
    const currentYear = new Date().getFullYear()
    const years = timed.flatMap((deposit) => [
      deposit.productionStartYear ?? deposit.productionEndYear!,
      deposit.productionEndYear ?? currentYear,
    ])
    const minYear = years.length > 0 ? Math.min(...years) : 0
    const maxYear = years.length > 0 ? Math.max(...years) : 0

    return {
      counts,
      pinnedCount,
      activeCount,
      typeSlices,
      timed,
      minYear,
      maxYear,
      currentYear,
    }
  }, [allDeposits, isDark, url.filter])

  useListKeyboard({
    items: filteredAndSorted,
    selectedId: url.selectedId,
    onSelect: url.setSelectedId,
    enabled: !formOpen && !pendingDelete,
  })

  const mapLocation = useMemo(() => {
    if (selectedItem?.latitude != null && selectedItem?.longitude != null) {
      return {
        latitude: Number(selectedItem.latitude),
        longitude: Number(selectedItem.longitude),
        name: selectedItem.name,
      }
    }
    return null
  }, [selectedItem])

  const mapMarkers = useMemo(
    () =>
      filteredAndSorted
        .filter(
          (deposit) => deposit.latitude != null && deposit.longitude != null,
        )
        .map((deposit) => ({
          id: deposit.id,
          latitude: Number(deposit.latitude),
          longitude: Number(deposit.longitude),
          name: deposit.name,
        })),
    [filteredAndSorted],
  )

  const openCreate = (parentId: string | null = null) => {
    setEditing(null)
    setCreateParentId(parentId)
    setAutoRunAi(false)
    setFormOpen(true)
  }
  const openEdit = (item: ResourceDeposit, options?: { withAi?: boolean }) => {
    setEditing(item)
    setCreateParentId(null)
    setAutoRunAi(options?.withAi ?? false)
    setFormOpen(true)
  }
  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
    setCreateParentId(null)
    setAutoRunAi(false)
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    try {
      await deleteMutation.mutateAsync(pendingDelete.id)
      notify.success('자원 매장지를 삭제했습니다')
      if (url.selectedId === pendingDelete.id) url.setSelectedId(null)
      setPendingDelete(null)
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '삭제에 실패했습니다')
    }
  }

  const createDefaultType: ResourceDepositType = createParentId
    ? (allDeposits.find((deposit) => deposit.id === createParentId)?.type ??
      'COALFIELD')
    : url.filter !== 'all'
      ? url.filter
      : 'COALFIELD'

  const yearSpan = Math.max(1, infographic.maxYear - infographic.minYear)

  const bentoSummary =
    !isLoading && allDeposits.length > 0 ? (
      <BentoGrid2Col aria-label="자원 매장지 인포그래픽 요약">
        <BentoCard>
          <BentoCardHeader>
            <BentoCardTitleGroup>
              <BentoCardTitle>자원 매장지 유형 구성</BentoCardTitle>
              <BentoCardBadge>
                총 {allDeposits.length.toLocaleString('ko-KR')}곳
              </BentoCardBadge>
            </BentoCardTitleGroup>
          </BentoCardHeader>
          <BentoCardBody>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <MiniDonutRing
                slices={infographic.typeSlices}
                size={70}
                strokeWidth={8.5}
                centerValue={allDeposits.length.toLocaleString('ko-KR')}
                centerLabel="매장지"
              />
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <StackedSegmentBar
                  slices={infographic.typeSlices}
                  height={9}
                  showPercent
                />
                <BentoLegendWrap>
                  {infographic.typeSlices.map((slice) => {
                    const active = url.filter === slice.key
                    return (
                      <BentoLegendChip
                        key={slice.key}
                        type="button"
                        $active={active}
                        onClick={() =>
                          url.setFilter(
                            active ? 'all' : (slice.key as DepositFilter),
                          )
                        }
                      >
                        <LegendDot $color={slice.color} />
                        <span>{slice.label}</span>
                        <strong>{slice.value}</strong>
                      </BentoLegendChip>
                    )
                  })}
                </BentoLegendWrap>
                <div
                  style={{
                    fontSize: 11,
                    color: palette.textSecondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  좌표 핀 {infographic.pinnedCount}곳
                  {infographic.activeCount > 0
                    ? ` · 운영 중 ${infographic.activeCount}곳`
                    : ''}
                </div>
              </div>
            </div>
          </BentoCardBody>
        </BentoCard>

        <BentoCard>
          <BentoCardHeader>
            <BentoCardTitleGroup>
              <BentoCardTitle>채굴·생산 연표</BentoCardTitle>
              <BentoCardBadge>
                {infographic.timed.length > 0
                  ? `${infographic.minYear} – ${infographic.maxYear}`
                  : '기간 미입력'}
              </BentoCardBadge>
            </BentoCardTitleGroup>
          </BentoCardHeader>
          <BentoCardBody>
            {infographic.timed.length === 0 ? (
              <div style={{ fontSize: 12, color: palette.textSecondary }}>
                생산 시작·종료 연도를 입력하면 연표가 그려집니다
              </div>
            ) : (
              <RankRowList>
                {infographic.timed.map((item) => {
                  const start =
                    item.productionStartYear ?? item.productionEndYear!
                  const end = item.productionEndYear ?? infographic.currentYear
                  const left = ((start - infographic.minYear) / yearSpan) * 100
                  const width = Math.max(
                    2,
                    ((end - start) / yearSpan) * 100,
                  )
                  const badge = getDepositTypeBadge(item.type, isDark)
                  const ongoing =
                    item.productionEndYear == null &&
                    item.productionStartYear != null
                  return (
                    <RankRowBtn
                      key={item.id}
                      type="button"
                      $withBadge
                      $active={url.selectedId === item.id}
                      onClick={() => url.setSelectedId(item.id)}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: badge.color,
                          background: badge.bg,
                          padding: '1px 5px',
                          borderRadius: 4,
                          gridColumn: 'span 2',
                          justifySelf: 'start',
                        }}
                      >
                        {badge.label}
                      </span>
                      <span
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: palette.text,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={item.name}
                      >
                        {item.name}
                      </span>
                      <RankTrack>
                        <div
                          style={{
                            marginLeft: `${left}%`,
                            width: `${width}%`,
                            height: '100%',
                            borderRadius: 2,
                            background: getDepositTypeColor(item.type, isDark),
                            opacity: ongoing ? 0.6 : 1,
                          }}
                        />
                      </RankTrack>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: palette.textSecondary,
                          whiteSpace: 'nowrap',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatProductionPeriod(
                          item.productionStartYear,
                          item.productionEndYear,
                        )}
                      </span>
                    </RankRowBtn>
                  )
                })}
              </RankRowList>
            )}
          </BentoCardBody>
        </BentoCard>
      </BentoGrid2Col>
    ) : null

  const listContent = (() => {
    if (isLoading) {
      return (
        <LedgerTableSkeleton
          rows={6}
          columns={3}
          showToolbar={false}
          label="자원 매장지 목록을 불러오는 중"
        />
      )
    }
    if (allDeposits.length === 0) {
      return (
        <ListEmptyState
          palette={palette}
          message="등록된 자원 매장지가 없습니다"
          action={
            <RegisterButton
              palette={palette}
              onClick={() => openCreate()}
              label="첫 매장지 등록"
            />
          }
        />
      )
    }
    if (filteredAndSorted.length === 0) {
      const message = url.search.trim()
        ? `"${url.search}" 검색 결과가 없습니다`
        : `${DEPOSIT_TYPE_LABEL[url.filter as ResourceDepositType] ?? ''} 항목이 없습니다`
      return (
        <ListEmptyState
          palette={palette}
          message={message}
          action={
            !url.search.trim() ? (
              <RegisterButton palette={palette} onClick={() => openCreate()} />
            ) : undefined
          }
        />
      )
    }
    return filteredAndSorted.map((item) => (
      <RegionListItem
        key={item.id}
        palette={palette}
        selected={url.selectedId === item.id}
        onSelect={() => url.setSelectedId(item.id)}
        title={item.name}
        subtitle={buildSubtitle(item) || DEPOSIT_TYPE_LABEL[item.type]}
        hasCoords={item.latitude != null && item.longitude != null}
        typeBadge={
          url.filter === 'all' ? getDepositTypeBadge(item.type, isDark) : null
        }
        onEdit={() => openEdit(item)}
        onDelete={() => setPendingDelete(item)}
      />
    ))
  })()

  const unselectedOverview =
    filteredAndSorted.length > 0 ? (
      <div>
        <div
          style={{
            paddingBottom: 10,
            marginBottom: 4,
            borderBottom: `1px solid ${palette.border}`,
            fontSize: 14,
            fontWeight: 800,
            color: palette.text,
          }}
        >
          {country.name} 자원 매장지 총람 ({filteredAndSorted.length}곳)
        </div>
        {filteredAndSorted.slice(0, 20).map((item) => (
          <FlatDepositRow
            key={item.id}
            palette={palette}
            item={item}
            isDark={isDark}
            onSelect={() => url.setSelectedId(item.id)}
          />
        ))}
      </div>
    ) : undefined

  const selectedChildren = selectedItem
    ? (childrenByParent.get(selectedItem.id) ?? [])
    : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {bentoSummary}

      <RegionSplitLayout
        ariaLabel="자원 매장지"
        minHeight={400}
        left={
          <RegionListPanel
            palette={palette}
            toolbar={
              <>
                <ListToolbarRow
                  palette={palette}
                  rightSlot={
                    <RegisterButton
                      palette={palette}
                      onClick={() => openCreate()}
                    />
                  }
                >
                  <SearchInput
                    palette={palette}
                    value={url.search}
                    onChange={url.setSearch}
                    placeholder="이름 · 자원 · 지역 · 운영 주체 검색"
                  />
                  <SortSelect
                    palette={palette}
                    value={url.sort}
                    options={SORT_OPTIONS}
                    onChange={url.setSort}
                  />
                </ListToolbarRow>
                <PillToolbar palette={palette}>
                  {FILTERS.map((filter) => (
                    <FilterPill
                      key={filter.value}
                      palette={palette}
                      active={url.filter === filter.value}
                      onClick={() => url.setFilter(filter.value)}
                    >
                      {filter.label}
                    </FilterPill>
                  ))}
                </PillToolbar>
              </>
            }
          >
            {listContent}
          </RegionListPanel>
        }
        right={
          <>
            <MapCard
              palette={palette}
              country={country}
              mapLocation={mapLocation}
              markers={mapMarkers}
              selectedMarkerId={url.selectedId}
              selectedDivisionQuery={
                selectedItem
                  ? [selectedItem.region, selectedItem.name]
                      .filter(Boolean)
                      .join(' ')
                  : null
              }
              selectedDivisionName={selectedItem?.name ?? null}
              onMarkerClick={(id) => url.setSelectedId(id)}
              zoom={{ withLocation: 9, withoutLocation: 6 }}
            />

            <RegionDetailPanel
              palette={palette}
              isSelected={!!selectedItem}
              empty={unselectedOverview}
              emptyIcon={<GiMining size={20} />}
              emptyTitle="등록된 자원 매장지가 없습니다"
              emptyDescription="탄전·유전·가스전·광산을 추가하면 지도와 연표로 탐색할 수 있습니다"
              header={
                selectedItem ? (
                  <RegionDetailHeader
                    palette={palette}
                    title={selectedItem.name}
                    subtitle={[
                      DEPOSIT_TYPE_LABEL[selectedItem.type],
                      selectedItem.isOffshore ? '해상' : null,
                      selectedItem.localName,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    rightSlot={
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <HeaderButton
                          palette={palette}
                          onClick={() =>
                            openEdit(selectedItem, { withAi: true })
                          }
                          title="이름을 기준으로 비어 있는 칸만 AI가 채웁니다 — 저장 전에 확인할 수 있습니다"
                        >
                          <FiZap size={12} /> AI로 빈 칸 채우기
                        </HeaderButton>
                        <HeaderButton
                          palette={palette}
                          onClick={() => openEdit(selectedItem)}
                        >
                          <FiEdit2 size={12} /> 수정
                        </HeaderButton>
                        <HeaderButton
                          palette={palette}
                          muted
                          onClick={() => setPendingDelete(selectedItem)}
                        >
                          <FiTrash2 size={12} /> 삭제
                        </HeaderButton>
                      </div>
                    }
                  />
                ) : null
              }
            >
              {selectedItem && (
                <div
                  key={selectedItem.id}
                  style={{
                    gridColumn: '1 / -1',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <InlineDetailRow palette={palette} label="주요 자원">
                    {selectedItem.resources.length > 0 ? (
                      <span>
                        {selectedItem.resources.map((resource, index) => (
                          <span key={resource.resourceId}>
                            {index > 0 ? ' · ' : ''}
                            <span
                              style={{
                                fontWeight: resource.isPrimary ? 700 : 400,
                              }}
                            >
                              {resource.name}
                            </span>
                          </span>
                        ))}
                      </span>
                    ) : (
                      <LinkButton
                        palette={palette}
                        onClick={() => openEdit(selectedItem)}
                      >
                        자원 추가
                      </LinkButton>
                    )}
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="소재 지역">
                    <InlineText
                      value={selectedItem.region ?? ''}
                      placeholder="추가"
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          { region: raw.trim() || null },
                          '소재 지역을 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="당대 국가">
                    {selectedItem.historicalCountryName ?? (
                      <LinkButton
                        palette={palette}
                        onClick={() => openEdit(selectedItem)}
                      >
                        지정
                      </LinkButton>
                    )}
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="상위 매장지">
                    {selectedItem.parentId ? (
                      <LinkButton
                        palette={palette}
                        onClick={() =>
                          url.setSelectedId(selectedItem.parentId!)
                        }
                      >
                        {selectedItem.parentName}
                      </LinkButton>
                    ) : (
                      <span style={{ color: palette.textSecondary }}>
                        없음 (최상위)
                      </span>
                    )}
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="운영 상태">
                    {selectedItem.status ? (
                      DEPOSIT_STATUS_LABEL[selectedItem.status]
                    ) : (
                      <span style={{ color: palette.textSecondary }}>미상</span>
                    )}
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="발견 연도">
                    <InlineText
                      value={
                        selectedItem.discoveredYear != null
                          ? String(selectedItem.discoveredYear)
                          : ''
                      }
                      placeholder="연도 추가"
                      validate={validateYearInput}
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          {
                            discoveredYear: raw.trim()
                              ? Math.round(Number(raw.trim()))
                              : null,
                          },
                          '발견 연도를 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="생산 시작 연도">
                    <InlineText
                      value={
                        selectedItem.productionStartYear != null
                          ? String(selectedItem.productionStartYear)
                          : ''
                      }
                      placeholder="연도 추가"
                      validate={validateYearInput}
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          {
                            productionStartYear: raw.trim()
                              ? Math.round(Number(raw.trim()))
                              : null,
                          },
                          '생산 시작 연도를 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="폐광·종료 연도">
                    <InlineText
                      value={
                        selectedItem.productionEndYear != null
                          ? String(selectedItem.productionEndYear)
                          : ''
                      }
                      placeholder="연도 추가"
                      validate={validateYearInput}
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          {
                            productionEndYear: raw.trim()
                              ? Math.round(Number(raw.trim()))
                              : null,
                          },
                          '폐광·종료 연도를 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="매장량">
                    <InlineText
                      value={selectedItem.reserves ?? ''}
                      placeholder="추가 (예: 추정 10억 t)"
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          { reserves: raw.trim() || null },
                          '매장량을 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="생산량">
                    <InlineText
                      value={selectedItem.production ?? ''}
                      placeholder="추가 (예: 최대 연 400만 t)"
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          { production: raw.trim() || null },
                          '생산량을 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="운영 주체">
                    <InlineText
                      value={selectedItem.operatorName ?? ''}
                      placeholder="추가"
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          { operatorName: raw.trim() || null },
                          '운영 주체를 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="면적 (km²)">
                    <InlineText
                      value={
                        selectedItem.areaSqKm != null
                          ? String(Number(selectedItem.areaSqKm))
                          : ''
                      }
                      placeholder="추가"
                      validate={(raw) => {
                        if (!raw.trim()) return null
                        const area = Number(raw.trim())
                        return Number.isFinite(area) && area >= 0
                          ? null
                          : '0 이상의 숫자를 입력하세요'
                      }}
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          {
                            areaSqKm: raw.trim() ? Number(raw.trim()) : null,
                          },
                          '면적을 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="중심 좌표">
                    <InlineText
                      value={
                        selectedItem.latitude != null &&
                        selectedItem.longitude != null
                          ? `${Number(selectedItem.latitude).toFixed(4)}, ${Number(selectedItem.longitude).toFixed(4)}`
                          : ''
                      }
                      placeholder="위도, 경도 추가"
                      validate={(raw) =>
                        parseCoordPair(raw) === null
                          ? '"위도, 경도" 형식 (위도 -90~90 · 경도 -180~180)'
                          : null
                      }
                      onSave={(raw) => {
                        const parsed = parseCoordPair(raw)
                        if (!parsed) return
                        saveInline(
                          selectedItem.id,
                          { latitude: parsed.lat, longitude: parsed.lng },
                          parsed.lat == null
                            ? '좌표를 해제했습니다'
                            : '좌표를 저장했습니다',
                        )
                      }}
                    />
                  </InlineDetailRow>
                  <InlineDetailRow palette={palette} label="해설">
                    <InlineText
                      value={selectedItem.description ?? ''}
                      placeholder="개발 배경·역사적 의미 추가"
                      onSave={(raw) =>
                        saveInline(
                          selectedItem.id,
                          { description: raw.trim() || null },
                          '해설을 저장했습니다',
                        )
                      }
                    />
                  </InlineDetailRow>

                  <div style={{ marginTop: 8 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingBottom: 6,
                        borderBottom: `1px solid ${palette.border}`,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: palette.textSecondary,
                        }}
                      >
                        하위 매장지 ({selectedChildren.length})
                      </span>
                      <LinkButton
                        palette={palette}
                        onClick={() => openCreate(selectedItem.id)}
                      >
                        <FiPlus size={12} /> 하위 추가
                      </LinkButton>
                    </div>
                    {selectedChildren.length === 0 ? (
                      <div
                        style={{
                          padding: '8px 0',
                          fontSize: 12,
                          color: palette.textSecondary,
                        }}
                      >
                        예: 탄전 안의 개별 탄광, 유전 안의 광구
                      </div>
                    ) : (
                      selectedChildren.map((child) => (
                        <FlatDepositRow
                          key={child.id}
                          palette={palette}
                          item={child}
                          isDark={isDark}
                          onSelect={() => url.setSelectedId(child.id)}
                        />
                      ))
                    )}
                  </div>
                </div>
              )}
            </RegionDetailPanel>
          </>
        }
      />

      <ResourceDepositFormModal
        isOpen={formOpen}
        countryId={country.id}
        editing={editing}
        defaultType={createDefaultType}
        defaultParentId={createParentId}
        autoRunAi={autoRunAi}
        onClose={closeForm}
      />

      <ConfirmDialog
        isOpen={!!pendingDelete}
        title="자원 매장지 삭제"
        message={
          pendingDelete
            ? (childrenByParent.get(pendingDelete.id)?.length ?? 0) > 0
              ? `"${pendingDelete.name}"을(를) 삭제하시겠습니까? 하위 매장지 ${childrenByParent.get(pendingDelete.id)!.length}곳은 남고 최상위로 바뀝니다. 이 작업은 되돌릴 수 없습니다.`
              : `"${pendingDelete.name}"을(를) 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`
            : ''
        }
        confirmLabel="삭제"
        cancelLabel="취소"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}

/** 패널 안 목록 한 줄 — 상자 없이 구분선만 (카드 안 카드 금지) */
function FlatDepositRow({
  palette,
  item,
  isDark,
  onSelect,
}: {
  palette: ReturnType<typeof useRegionPalette>
  item: ResourceDeposit
  isDark: boolean
  onSelect: () => void
}) {
  const badge = getDepositTypeBadge(item.type, isDark)
  const period = formatProductionPeriod(
    item.productionStartYear,
    item.productionEndYear,
  )
  const names = resourceNames(item)
  return (
    <button
      type="button"
      onClick={onSelect}
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr) auto',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        padding: '8px 0',
        border: 'none',
        borderBottom: `1px solid ${palette.border}`,
        background: 'transparent',
        textAlign: 'left',
        cursor: 'pointer',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: badge.color,
          background: badge.bg,
          padding: '1px 6px',
          borderRadius: 4,
        }}
      >
        {badge.label}
      </span>
      <span
        style={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: palette.text }}>
          {item.name}
        </span>
        {names && (
          <span
            style={{ fontSize: 11.5, color: palette.textSecondary, marginLeft: 6 }}
          >
            {names}
          </span>
        )}
      </span>
      <span style={{ fontSize: 11.5, color: palette.textSecondary }}>
        {period ?? (item.status ? DEPOSIT_STATUS_LABEL[item.status] : '')}
      </span>
    </button>
  )
}

function HeaderButton({
  palette,
  muted = false,
  title,
  onClick,
  children,
}: {
  palette: ReturnType<typeof useRegionPalette>
  muted?: boolean
  title?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        height: 28,
        padding: '0 9px',
        fontSize: 11.5,
        fontWeight: 600,
        borderRadius: 6,
        border: `1px solid ${palette.border}`,
        background: 'transparent',
        color: muted ? palette.textSecondary : palette.text,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function LinkButton({
  palette,
  onClick,
  children,
}: {
  palette: ReturnType<typeof useRegionPalette>
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: 0,
        border: 'none',
        background: 'transparent',
        color: palette.primary,
        fontSize: 12.5,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function InlineDetailRow({
  palette,
  label,
  children,
}: {
  palette: ReturnType<typeof useRegionPalette>
  label: string
  children: ReactNode
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '124px minmax(0, 1fr)',
        alignItems: 'center',
        gap: 10,
        padding: '6px 0',
        borderBottom: `1px solid ${palette.border}`,
        fontSize: 13,
      }}
    >
      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: palette.textSecondary,
        }}
      >
        {label}
      </span>
      <div style={{ minWidth: 0, color: palette.text }}>{children}</div>
    </div>
  )
}
