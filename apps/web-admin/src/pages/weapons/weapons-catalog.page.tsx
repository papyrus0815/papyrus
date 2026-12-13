/**
 * 병기·장비 총람 — `/weapons`.
 *
 * 군사(부대 편제, `/military`)와 따로 둔 카탈로그. 기갑·차량 / 항공기 / 화포·보병화기 / 함선 네 마스터를
 * 한 원장에 모아 종류 탭·분류·운용국·검색으로 거른다. 행을 누르면 상세(제원·투입된 사건)로 간다.
 * 사건 진영의 '투입 병기'는 여기 등록된 것에서 고른다.
 */
import React, { useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiCrosshair, FiPlus, FiSearch, FiX } from 'react-icons/fi'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerChipFill,
} from '@/entities/event/ui/ledger-tokens'
import { getUploadImageUrl } from '@/shared/api/upload'
import {
  WEAPON_CATEGORY_LABELS,
  WEAPON_KIND_LABELS,
  WEAPON_KIND_SLUGS,
  WEAPON_KINDS,
  type WeaponKind,
  type WeaponListItem,
  formatServicePeriod,
  weaponApi,
  weaponCategoryLabel,
  weaponQueryKeys,
} from '@/shared/api/weapon'
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value'
import { useDocumentTitle } from '@/shared/hooks/use-document-title.hook'
import { pathKeys } from '@/shared/router'
import { EmptyStateSpotlight } from '@/shared/ui/empty-state/empty-state'
import { PrimaryActionButton } from '@/shared/ui/primary-action-button'
import { SearchableSelect, type SearchableSelectOption } from '@/shared/ui/searchable-select'
import { UnderlineTabBadge, UnderlineTabButton, UnderlineTabNav } from '@/shared/ui/underline-tabs'
import {
  LedgerFilterChip,
  LedgerSearchBox,
  LedgerSearchInput,
  LedgerViewSwitch,
  LedgerViewSwitchItem,
} from '@/widgets/country/country-detail/ui/country-ledger-primitives'
import { WeaponFormModal } from '@/widgets/weapon/weapon-form-modal'

type KindTab = 'ALL' | WeaponKind
type SortMode = 'name' | 'era'

const isKindTab = (value: string | null): value is KindTab =>
  value === 'ALL' || (WEAPON_KINDS as readonly string[]).includes(value ?? '')

export function WeaponsCatalogPage() {
  useDocumentTitle('병기·장비 총람')
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const [kindTab, setKindTab] = useState<KindTab>(() => {
    const fromUrl = searchParams.get('kind')
    return isKindTab(fromUrl) ? fromUrl : 'ALL'
  })
  const [categoryFilter, setCategoryFilter] = useState<string>(() => searchParams.get('cat') ?? '')
  const [countryFilter, setCountryFilter] = useState<string>(() => searchParams.get('country') ?? '')
  const [searchInput, setSearchInput] = useState<string>(() => searchParams.get('q') ?? '')
  const [sortMode, setSortMode] = useState<SortMode>(() =>
    searchParams.get('sort') === 'era' ? 'era' : 'name',
  )
  const debouncedSearch = useDebouncedValue(searchInput, 180)
  const [formOpen, setFormOpen] = useState(false)

  /* 걸어 둔 거르기를 주소에 남긴다 — 상세에서 '목록'으로 돌아올 때 그대로 되살린다 */
  useEffect(() => {
    const next = new URLSearchParams()
    if (kindTab !== 'ALL') next.set('kind', kindTab)
    if (categoryFilter) next.set('cat', categoryFilter)
    if (countryFilter) next.set('country', countryFilter)
    if (debouncedSearch.trim()) next.set('q', debouncedSearch.trim())
    if (sortMode === 'era') next.set('sort', 'era')
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [kindTab, categoryFilter, countryFilter, debouncedSearch, sortMode, searchParams, setSearchParams])

  const listQuery = useQuery({
    queryKey: weaponQueryKeys.list(),
    queryFn: () => weaponApi.list(),
  })
  const allItems = useMemo(() => listQuery.data ?? [], [listQuery.data])

  const kindCounts = useMemo(() => {
    const counts: Record<KindTab, number> = {
      ALL: allItems.length,
      WEAPON: 0,
      GROUND_VEHICLE: 0,
      AIRCRAFT: 0,
      NAVAL_VESSEL: 0,
    }
    for (const item of allItems) counts[item.kind] += 1
    return counts
  }, [allItems])

  const deploymentTotal = useMemo(
    () => allItems.reduce((sum, item) => sum + item.deploymentCount, 0),
    [allItems],
  )

  const inKind = useMemo(
    () => (kindTab === 'ALL' ? allItems : allItems.filter((item) => item.kind === kindTab)),
    [allItems, kindTab],
  )

  const countryOptions = useMemo<SearchableSelectOption[]>(() => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const item of inKind) {
      if (!item.countryName) continue
      const prev = counts.get(item.countryName)
      counts.set(item.countryName, {
        label: item.countryFlagEmoji ? `${item.countryFlagEmoji} ${item.countryName}` : item.countryName,
        count: (prev?.count ?? 0) + 1,
      })
    }
    return [...counts.entries()]
      .sort((left, right) => right[1].count - left[1].count || left[0].localeCompare(right[0], 'ko'))
      .map(([name, info]) => ({ value: name, label: info.label, meta: `${info.count}종` }))
  }, [inKind])

  const categoryChips = useMemo(() => {
    if (kindTab === 'ALL') return []
    const counts = new Map<string, number>()
    for (const item of inKind) {
      if (item.category) counts.set(item.category, (counts.get(item.category) ?? 0) + 1)
    }
    return Object.entries(WEAPON_CATEGORY_LABELS[kindTab])
      .filter(([value]) => counts.has(value))
      .map(([value, label]) => ({ value, label, count: counts.get(value) ?? 0 }))
  }, [inKind, kindTab])

  const filteredItems = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    const rows = inKind.filter((item) => {
      if (categoryFilter && item.category !== categoryFilter) return false
      if (countryFilter && item.countryName !== countryFilter) return false
      if (!needle) return true
      return [item.name, item.manufacturerName, item.countryName, weaponCategoryLabel(item.kind, item.category)]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(needle))
    })
    if (sortMode === 'era') {
      return [...rows].sort(
        (left, right) =>
          (left.introducedYear ?? Number.MAX_SAFE_INTEGER) - (right.introducedYear ?? Number.MAX_SAFE_INTEGER) ||
          left.name.localeCompare(right.name, 'ko'),
      )
    }
    return rows
  }, [inKind, categoryFilter, countryFilter, debouncedSearch, sortMode])

  const hasFilters = Boolean(categoryFilter || countryFilter || debouncedSearch.trim())

  const openDetail = (item: WeaponListItem) =>
    navigate(pathKeys.weapons.detail(WEAPON_KIND_SLUGS[item.kind], item.id), {
      state: { listSearch: location.search },
    })

  const switchKind = (next: KindTab) => {
    setKindTab(next)
    setCategoryFilter('')
  }

  const resetFilters = () => {
    setCategoryFilter('')
    setCountryFilter('')
    setSearchInput('')
  }

  return (
    <PageCanvas>
      <TopChromeBar>
        <HeadlineGroup>
          <PageTitle>병기·장비 총람</PageTitle>
          <SummaryLine>
            <span>
              전체 <b>{kindCounts.ALL.toLocaleString('ko-KR')}</b>종
            </span>
            {WEAPON_KINDS.filter((kind) => kindCounts[kind] > 0).map((kind) => (
              <React.Fragment key={kind}>
                <span className="sep">·</span>
                <span>
                  {WEAPON_KIND_LABELS[kind]} <b>{kindCounts[kind].toLocaleString('ko-KR')}</b>
                </span>
              </React.Fragment>
            ))}
            {deploymentTotal > 0 ? (
              <>
                <span className="sep">·</span>
                <span>
                  사건 투입 <b>{deploymentTotal.toLocaleString('ko-KR')}</b>건
                </span>
              </>
            ) : null}
          </SummaryLine>
        </HeadlineGroup>
        <PrimaryActionButton $size="md" icon={<FiPlus size={14} />} onClick={() => setFormOpen(true)}>
          병기·장비 등록
        </PrimaryActionButton>
      </TopChromeBar>

      <TabBarRow>
        <UnderlineTabNav as="nav" aria-label="병기 종류">
          {(['ALL', ...WEAPON_KINDS] as KindTab[]).map((tab) => {
            const active = kindTab === tab
            return (
              <UnderlineTabButton key={tab} type="button" $active={active} onClick={() => switchKind(tab)}>
                <span>{tab === 'ALL' ? '전체' : WEAPON_KIND_LABELS[tab]}</span>
                <UnderlineTabBadge $active={active}>{kindCounts[tab].toLocaleString('ko-KR')}</UnderlineTabBadge>
              </UnderlineTabButton>
            )
          })}
        </UnderlineTabNav>
        <TabRightSlot>
          <LedgerViewSwitch role="group" aria-label="정렬">
            <LedgerViewSwitchItem type="button" $active={sortMode === 'name'} onClick={() => setSortMode('name')}>
              이름순
            </LedgerViewSwitchItem>
            <LedgerViewSwitchItem type="button" $active={sortMode === 'era'} onClick={() => setSortMode('era')}>
              도입 연대순
            </LedgerViewSwitchItem>
          </LedgerViewSwitch>
        </TabRightSlot>
      </TabBarRow>

      <ControlRow>
        <ControlLeft>
          <LedgerSearchBox style={{ width: 'clamp(220px, 26vw, 300px)' }}>
            <FiSearch />
            <LedgerSearchInput
              type="search"
              placeholder="이름, 제조사, 운용국 검색…"
              value={searchInput}
              onChange={(evt) => setSearchInput(evt.target.value)}
            />
            {searchInput ? (
              <ClearIconBtn type="button" aria-label="검색어 지우기" onClick={() => setSearchInput('')}>
                <FiX size={13} />
              </ClearIconBtn>
            ) : null}
          </LedgerSearchBox>
          <CountryPickerWrap>
            <SearchableSelect
              size="sm"
              ariaLabel="운용국 필터"
              clearable
              value={countryFilter}
              onChange={(next) => setCountryFilter(next)}
              placeholder={`전체 운용국 (${countryOptions.length})`}
              searchPlaceholder="국가 검색…"
              options={countryOptions}
            />
          </CountryPickerWrap>
          {categoryChips.length > 0 ? (
            <ChipRow role="group" aria-label="분류 필터">
              {categoryChips.map((chip) => (
                <LedgerFilterChip
                  key={chip.value}
                  type="button"
                  $active={categoryFilter === chip.value}
                  onClick={() => setCategoryFilter((prev) => (prev === chip.value ? '' : chip.value))}
                >
                  {chip.label}
                  <ChipCount>{chip.count}</ChipCount>
                </LedgerFilterChip>
              ))}
            </ChipRow>
          ) : null}
        </ControlLeft>
        <ResultCount>
          {filteredItems.length === allItems.length ? (
            <>
              전체 <strong>{allItems.length.toLocaleString('ko-KR')}</strong>종
            </>
          ) : (
            <>
              표시 <strong>{filteredItems.length.toLocaleString('ko-KR')}</strong> /{' '}
              {allItems.length.toLocaleString('ko-KR')}종
            </>
          )}
          {hasFilters ? (
            <ResetLink type="button" onClick={resetFilters}>
              거르기 풀기
            </ResetLink>
          ) : null}
        </ResultCount>
      </ControlRow>

      {listQuery.isLoading ? (
        <StateBox>불러오는 중…</StateBox>
      ) : listQuery.isError ? (
        <StateBox role="alert">
          병기 목록을 불러오지 못했습니다.{' '}
          <ResetLink type="button" onClick={() => void listQuery.refetch()}>
            다시 시도
          </ResetLink>
        </StateBox>
      ) : allItems.length === 0 ? (
        <EmptyStateSpotlight
          flat
          icon={<FiCrosshair size={22} />}
          title="등록된 병기·장비가 없습니다"
          description="전차·항공기·화포·함선을 등록하면 사건 진영의 투입 병기에서 고를 수 있습니다."
          primaryAction={{ label: '병기·장비 등록', icon: <FiPlus size={14} />, onClick: () => setFormOpen(true) }}
        />
      ) : filteredItems.length === 0 ? (
        <StateBox>
          조건에 맞는 병기가 없습니다.{' '}
          <ResetLink type="button" onClick={resetFilters}>
            거르기 풀기
          </ResetLink>
        </StateBox>
      ) : (
        <TableScroll>
          <Ledger>
            <thead>
              <tr>
                <th>이름</th>
                <th>분류</th>
                <th>운용국</th>
                <th>제조</th>
                <th className="num">운용 기간</th>
                <th className="num">사건 투입</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const imageSrc = item.imageUrl ? getUploadImageUrl(item.imageUrl) : ''
                return (
                  <tr
                    key={`${item.kind}-${item.id}`}
                    tabIndex={0}
                    onClick={() => openDetail(item)}
                    onKeyDown={(evt) => {
                      if (evt.key === 'Enter') openDetail(item)
                    }}
                  >
                    <td>
                      <NameCell>
                        {imageSrc ? <Thumb src={imageSrc} alt="" loading="lazy" /> : <ThumbBlank aria-hidden />}
                        <span className="name">{item.name}</span>
                      </NameCell>
                    </td>
                    <td>
                      <KindText>
                        {kindTab === 'ALL' ? <KindTag>{WEAPON_KIND_LABELS[item.kind]}</KindTag> : null}
                        {weaponCategoryLabel(item.kind, item.category) ?? <Muted>—</Muted>}
                      </KindText>
                    </td>
                    <td>
                      {item.countryName ? (
                        <>
                          {item.countryFlagEmoji ? `${item.countryFlagEmoji} ` : ''}
                          {item.countryName}
                        </>
                      ) : (
                        <Muted>—</Muted>
                      )}
                    </td>
                    <td>{item.manufacturerName ?? <Muted>—</Muted>}</td>
                    <td className="num">{formatServicePeriod(item) || <Muted>—</Muted>}</td>
                    <td className="num">
                      {item.deploymentCount > 0 ? `${item.deploymentCount}건` : <Muted>—</Muted>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </Ledger>
        </TableScroll>
      )}

      <WeaponFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        defaultKind={kindTab === 'ALL' ? 'GROUND_VEHICLE' : kindTab}
        onSaved={(saved) =>
          navigate(pathKeys.weapons.detail(WEAPON_KIND_SLUGS[saved.kind], saved.id), {
            state: { listSearch: location.search },
          })
        }
      />
    </PageCanvas>
  )
}

export default WeaponsCatalogPage

const PageCanvas = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 0 0 56px;
  box-sizing: border-box;
`

const TopChromeBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  min-height: 42px;
  padding: 6px 16px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const HeadlineGroup = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
`

const PageTitle = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SummaryLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}

  b {
    font-weight: 750;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  .sep {
    opacity: 0.55;
  }
`

const TabBarRow = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 0 16px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};

  ${UnderlineTabNav} {
    width: auto;
    flex: 1 1 auto;
    min-width: 0;
    margin-bottom: 0;
    border-bottom: none;
  }
`

const TabRightSlot = styled.div`
  display: inline-flex;
  align-items: center;
  padding-bottom: 7px;
  margin-left: auto;
`

const ControlRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 8px 16px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const ControlLeft = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
`

const CountryPickerWrap = styled.div`
  width: 210px;
`

const ChipRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
`

const ChipCount = styled.span`
  margin-left: 4px;
  font-size: 11px;
  opacity: 0.7;
  ${DIGIT_DISPLAY}
`

const ClearIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ResultCount = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ResetLink = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
`

const StateBox = styled.div`
  padding: 48px 16px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TableScroll = styled.div`
  overflow-x: auto;
`

const Ledger = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  th {
    position: sticky;
    top: 0;
    padding: 8px 12px;
    text-align: left;
    font-size: 11.5px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.tertiary};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
    border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    white-space: nowrap;
  }

  td {
    padding: 8px 12px;
    color: ${({ theme }) => theme.colors.text.secondary};
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    vertical-align: middle;
  }

  th:first-child,
  td:first-child {
    padding-left: 16px;
  }

  .num {
    text-align: right;
    white-space: nowrap;
    ${DIGIT_DISPLAY}
  }

  th:last-child,
  td:last-child {
    padding-right: 16px;
  }

  tbody tr {
    cursor: pointer;
    transition: background 0.12s ease;
  }

  tbody tr:hover,
  tbody tr:focus-visible {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    outline: none;
  }
`

const NameCell = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 180px;

  .name {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Thumb = styled.img`
  width: 36px;
  height: 26px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: 4px;
`

const ThumbBlank = styled.span`
  width: 36px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 4px;
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
`

const KindText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
`

const KindTag = styled.span`
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
`

const Muted = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.7;
`
