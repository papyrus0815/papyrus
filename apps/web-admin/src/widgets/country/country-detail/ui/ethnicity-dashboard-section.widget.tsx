/**
 * 민족 페이지 (`/ethnicity` 본문) — 좌측 목록 사이드바 없이 한 화면.
 *
 * - 계보 목록: 상위 민족(parentId) 아래로 들여 쓴 전체 폭 목록. 검색하면 맞는 민족과 그 조상만 남는다.
 * - 줄을 누르면 전용 상세 화면(EthnicityDetailView): 지도(기원·거주·이동·정착·세운 나라)·연대 막대·개요·기원·이동 연대표·나라.
 * - 상세는 `?ethnicityId=`로 URL에 남는다(다른 화면에서 바로 열기, 브라우저 뒤로 가기로 목록).
 * - 등록·수정은 AI 초안 도우미가 있는 모달(EthnicityFormModal).
 */
import { useEffect, useMemo, useRef, useState } from 'react'

import { FiChevronRight, FiPlus, FiSearch, FiUsers, FiX } from 'react-icons/fi'
import { useSearchParams } from 'react-router-dom'
import styled from 'styled-components'

import {
  useCreateEthnicity,
  useDeleteEthnicity,
  useEthnicities,
  useUpdateEthnicity,
} from '@/features/ethnicity/use-ethnicities.hook'
import type { CreateEthnicityInput, Ethnicity } from '@/shared/api/ethnicity'
import { getUploadImageUrl } from '@/shared/api/upload'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import { formatSignedYear } from '@/widgets/ethnicity/model/ethnicity-map-model'
import {
  axisPercent,
  buildTimeAxis,
  spansWithDescendants,
  tickLabel,
} from '@/widgets/ethnicity/model/ethnicity-time-axis'
import { buildEthnicityTree } from '@/widgets/ethnicity/model/ethnicity-tree'
import { EthnicityDetailView } from '@/widgets/ethnicity/ui/ethnicity-detail-view'
import { GhostButton, SolidButton } from '@/widgets/ethnicity/ui/ethnicity.styles'
import { EthnicityFormModal } from '@/widgets/ethnicity/ui/ethnicity-form-modal'

const SELECTED_PARAM = 'ethnicityId'
const INDENT_PX = 22

type ModalState =
  | { mode: 'closed' }
  | { mode: 'create'; presetParentId: string | null }
  | { mode: 'edit'; ethnicity: Ethnicity }

export function EthnicityDashboardSection() {
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get(SELECTED_PARAM)
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<ModalState>({ mode: 'closed' })

  const { data: ethnicities = [], isLoading, isError, refetch } = useEthnicities()
  const createEthnicity = useCreateEthnicity()
  const updateEthnicity = useUpdateEthnicity()
  const deleteEthnicity = useDeleteEthnicity()

  const list = useMemo(() => (Array.isArray(ethnicities) ? ethnicities : []), [ethnicities])
  const rows = useMemo(() => buildEthnicityTree(list, query), [list, query])
  const linkedTotal = list.filter(
    (ethnicity) => (ethnicity.countryCount ?? 0) + (ethnicity.historicalCountryCount ?? 0) > 0,
  ).length
  const mappedTotal = list.filter((ethnicity) => (ethnicity.presenceCount ?? 0) > 0).length
  const spans = useMemo(() => spansWithDescendants(list), [list])
  const timeAxis = useMemo(
    () => buildTimeAxis([...spans.values()].map((span) => ({ start: span.start, end: span.end }))),
    [spans],
  )
  /** 언어 계통이 하나도 없으면 칸을 숨긴다 */
  const showLanguage = list.some((ethnicity) => Boolean(ethnicity.languageFamily?.trim()))

  const selectedEthnicity = selectedId ? list.find((ethnicity) => ethnicity.id === selectedId) ?? null : null

  /** 상세 열기·닫기 — 열 때는 기록을 남겨 브라우저 뒤로 가기로 목록에 돌아온다 */
  const select = (ethnicityId: string | null) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (ethnicityId) next.set(SELECTED_PARAM, ethnicityId)
        else next.delete(SELECTED_PARAM)
        return next
      },
      { replace: !ethnicityId },
    )
  }

  // 목록으로 돌아오면 보던 줄로 스크롤
  const listRef = useRef<HTMLUListElement>(null)
  const lastSelectedRef = useRef<string | null>(null)
  useEffect(() => {
    if (selectedId) {
      lastSelectedRef.current = selectedId
      window.scrollTo?.({ top: 0 })
      return
    }
    const lastId = lastSelectedRef.current
    if (!lastId || isLoading) return
    const row = listRef.current?.querySelector(`[data-ethnicity-id="${CSS.escape(lastId)}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, isLoading])

  const isSaving = createEthnicity.isPending || updateEthnicity.isPending

  const handleSubmit = async (payload: CreateEthnicityInput) => {
    if (modal.mode === 'edit') {
      await updateEthnicity.mutateAsync({ id: modal.ethnicity.id, data: payload })
      notify.success('민족을 고쳤습니다')
    } else {
      const created = await createEthnicity.mutateAsync(payload)
      notify.success('민족을 등록했습니다')
      if (created?.id) select(created.id)
    }
    setModal({ mode: 'closed' })
  }

  const handleDelete = async (ethnicity: Ethnicity) => {
    const childCount = list.filter((item) => item.parentId === ethnicity.id).length
    const ok = await confirm({
      title: '민족 삭제',
      message:
        childCount > 0
          ? `'${ethnicity.name}'을(를) 지웁니다. 하위 민족 ${childCount}곳은 맨 위 갈래로 올라갑니다.`
          : `'${ethnicity.name}'을(를) 지웁니다. 나라와의 연결도 함께 사라집니다.`,
      danger: true,
    })
    if (!ok) return
    await deleteEthnicity.mutateAsync(ethnicity.id)
    if (selectedId === ethnicity.id) select(null)
    notify.success('민족을 지웠습니다')
  }

  const formModal = (
    <EthnicityFormModal
      isOpen={modal.mode !== 'closed'}
      editing={modal.mode === 'edit' ? modal.ethnicity : null}
      presetParentId={modal.mode === 'create' ? modal.presetParentId : null}
      ethnicities={list}
      isSaving={isSaving}
      onClose={() => setModal({ mode: 'closed' })}
      onSubmit={handleSubmit}
    />
  )

  if (selectedId && !isLoading) {
    return (
      <Page>
        {selectedEthnicity ? (
          <EthnicityDetailView
            key={selectedEthnicity.id}
            ethnicity={selectedEthnicity}
            list={list}
            onBack={() => select(null)}
            onSelect={select}
            onEdit={() => setModal({ mode: 'edit', ethnicity: selectedEthnicity })}
            onAddChild={() => setModal({ mode: 'create', presetParentId: selectedEthnicity.id })}
            onDelete={() => void handleDelete(selectedEthnicity)}
            deleting={deleteEthnicity.isPending}
          />
        ) : (
          <Body>
            <StatusLine role="alert">
              민족을 찾을 수 없어요.{' '}
              <GhostButton type="button" onClick={() => select(null)}>
                목록으로
              </GhostButton>
            </StatusLine>
          </Body>
        )}
        {formModal}
      </Page>
    )
  }

  return (
    <Page>
      <TopBar>
        <TitleGroup>
          <FiUsers size={15} aria-hidden />
          <Title>민족</Title>
          <Count>{list.length}</Count>
        </TitleGroup>
        <SearchBox>
          <FiSearch size={13} aria-hidden />
          <SearchInput
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="이름·원어 이름 검색"
            aria-label="민족 검색"
          />
          {query && (
            <ClearSearch type="button" aria-label="검색 지우기" onClick={() => setQuery('')}>
              <FiX size={12} />
            </ClearSearch>
          )}
        </SearchBox>
        <SolidButton type="button" onClick={() => setModal({ mode: 'create', presetParentId: null })}>
          <FiPlus size={14} aria-hidden /> 새 민족
        </SolidButton>
      </TopBar>

      {list.length > 0 && (
        <Summary aria-label="요약">
          <SummaryItem>
            <SummaryValue>{list.length}</SummaryValue>민족
          </SummaryItem>
          <SummaryItem>
            <SummaryValue>{mappedTotal}</SummaryValue>지도 기록 있음
          </SummaryItem>
          <SummaryItem>
            <SummaryValue>{linkedTotal}</SummaryValue>나라와 이어짐
          </SummaryItem>
          <SummaryHint>민족을 누르면 기원지·거주지·이동·세운 나라를 지도로 보고, AI로 채울 수 있어요.</SummaryHint>
        </Summary>
      )}

      <Body>
        {isLoading ? (
          <StatusLine role="status">불러오는 중…</StatusLine>
        ) : isError ? (
          <StatusLine role="alert">
            민족 목록을 불러오지 못했어요.{' '}
            <GhostButton type="button" onClick={() => void refetch()}>
              다시 시도
            </GhostButton>
          </StatusLine>
        ) : list.length === 0 ? (
          <Empty>
            <EmptyTitle>등록된 민족이 없습니다</EmptyTitle>
            <EmptyText>&lsquo;새 민족&rsquo;에서 이름만 넣고 AI로 나머지를 채울 수 있어요.</EmptyText>
          </Empty>
        ) : rows.length === 0 ? (
          <StatusLine>&lsquo;{query}&rsquo;에 맞는 민족이 없어요.</StatusLine>
        ) : (
          <Table>
            <HeaderRow aria-hidden $withLanguage={showLanguage}>
              <HeaderCell>민족 계보</HeaderCell>
              {showLanguage && <HeaderCell $hideNarrow>언어</HeaderCell>}
              <HeaderCell>
                {timeAxis ? (
                  <AxisLabels>
                    {timeAxis.ticks.map((tick) => (
                      <AxisLabel key={tick} style={{ left: `${axisPercent(timeAxis, tick)}%` }}>
                        {tickLabel(tick)}
                      </AxisLabel>
                    ))}
                  </AxisLabels>
                ) : (
                  '활동 시기'
                )}
              </HeaderCell>
              <HeaderCell $alignEnd>기록 · 나라</HeaderCell>
            </HeaderRow>
            <TreeList ref={listRef} aria-label="민족 계보">
              {rows.map((row) => {
                const ethnicity = row.ethnicity
                const linkedCount = (ethnicity.countryCount ?? 0) + (ethnicity.historicalCountryCount ?? 0)
                const presenceCount = ethnicity.presenceCount ?? 0
                const span = spans.get(ethnicity.id) ?? null
                const spanLabel = span
                  ? `${formatSignedYear(span.start)}–${formatSignedYear(span.end)}${span.derived ? ' (하위 민족 합)' : ''}`
                  : null
                const languageLeaf = ethnicity.languageFamily?.split('›').pop()?.trim() || null
                return (
                  <TreeItem key={ethnicity.id} data-ethnicity-id={ethnicity.id}>
                    <RowButton type="button" onClick={() => select(ethnicity.id)} $withLanguage={showLanguage}>
                      <NameCell style={{ paddingLeft: row.depth * INDENT_PX }}>
                        {row.depth > 0 && <Branch aria-hidden>{row.isLastSibling ? '└' : '├'}</Branch>}
                        {ethnicity.thumbnailUrl ? (
                          <Thumb
                            src={getUploadImageUrl(ethnicity.thumbnailUrl)}
                            alt=""
                            onError={(event) => {
                              event.currentTarget.style.visibility = 'hidden'
                            }}
                          />
                        ) : null}
                        <RowName $root={row.depth === 0} $dim={Boolean(query) && !row.matched}>
                          {ethnicity.name}
                        </RowName>
                        {ethnicity.nameLocal && <RowLocal>{ethnicity.nameLocal}</RowLocal>}
                        {row.childCount > 0 && <ChildCount>하위 {row.childCount}</ChildCount>}
                      </NameCell>
                      {showLanguage && (
                        <LanguageCell $hideNarrow title={ethnicity.languageFamily ?? undefined}>
                          {languageLeaf ?? <Faint>—</Faint>}
                        </LanguageCell>
                      )}
                      <SpanCell>
                        {timeAxis && (
                          <SpanTrack aria-hidden>
                            {timeAxis.ticks.map((tick) => (
                              <SpanGrid key={tick} style={{ left: `${axisPercent(timeAxis, tick)}%` }} />
                            ))}
                            {span && (
                              <SpanBar
                                $mapped={presenceCount > 0}
                                $derived={span.derived}
                                title={spanLabel ?? undefined}
                                style={{
                                  left: `${axisPercent(timeAxis, span.start)}%`,
                                  width: `max(6px, ${axisPercent(timeAxis, span.end) - axisPercent(timeAxis, span.start)}%)`,
                                }}
                              />
                            )}
                          </SpanTrack>
                        )}
                        <VisuallyHidden>{spanLabel ? `활동 시기 ${spanLabel}` : '활동 시기 모름'}</VisuallyHidden>
                      </SpanCell>
                      <CountCell>
                        <CountValue $empty={presenceCount === 0}>기록 {presenceCount}</CountValue>
                        <CountValue $empty={linkedCount === 0}>나라 {linkedCount}</CountValue>
                        <FiChevronRight size={14} aria-hidden />
                      </CountCell>
                    </RowButton>
                  </TreeItem>
                )
              })}
            </TreeList>
            {timeAxis && (
              <Legend>
                <LegendSwatch $mapped /> 지도 기록 있음
                <LegendSwatch $mapped={false} /> 이어진 나라 연도만
                <LegendSwatch $mapped={false} $derived /> 하위 민족 합
                <span>· 막대 = 기록·이어진 역사 국가의 가장 이른 해부터 늦은 해까지</span>
              </Legend>
            )}
          </Table>
        )}
      </Body>

      {formModal}
    </Page>
  )
}

const Page = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 24px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Title = styled.h2`
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.015em;
`

const Count = styled.span`
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const SearchBox = styled.label`
  display: flex;
  align-items: center;
  gap: 6px;
  width: min(280px, 40vw);
  height: 30px;
  margin-left: auto;
  padding: 0 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};

  &::-webkit-search-cancel-button {
    display: none;
  }
`

const ClearSearch = styled.button`
  display: inline-flex;
  padding: 2px;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
`

const Summary = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 22px;
  padding: 14px 24px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const SummaryItem = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const SummaryValue = styled.strong`
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
`

const SummaryHint = styled.span`
  margin-left: auto;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Body = styled.div`
  flex: 1;
  width: 100%;
  padding: 8px 24px 40px;
`

const StatusLine = styled.p`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 24px 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Empty = styled.div`
  padding: 56px 0;
  text-align: center;
`

const EmptyTitle = styled.p`
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const EmptyText = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 민족 | 언어 | 활동 시기 | 기록·나라 — 줄과 머리가 같은 칸 */
const GRID_COLUMNS = 'minmax(260px, 1.3fr) minmax(110px, 0.6fr) minmax(240px, 1.7fr) 148px'
const GRID_COLUMNS_NO_LANGUAGE = 'minmax(260px, 1.2fr) minmax(280px, 2fr) 148px'
const GRID_COLUMNS_NARROW = 'minmax(200px, 1fr) minmax(160px, 1fr) 120px'
const gridColumnsOf = (withLanguage: boolean) => (withLanguage ? GRID_COLUMNS : GRID_COLUMNS_NO_LANGUAGE)

const Table = styled.div`
  width: 100%;
`

const HeaderRow = styled.div<{ $withLanguage: boolean }>`
  display: grid;
  grid-template-columns: ${({ $withLanguage }) => gridColumnsOf($withLanguage)};
  gap: 16px;
  align-items: end;
  padding: 10px 12px 8px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 960px) {
    grid-template-columns: ${GRID_COLUMNS_NARROW};
  }
`

const HeaderCell = styled.div<{ $hideNarrow?: boolean; $alignEnd?: boolean }>`
  position: relative;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-align: ${({ $alignEnd }) => ($alignEnd ? 'right' : 'left')};

  @media (max-width: 960px) {
    display: ${({ $hideNarrow }) => ($hideNarrow ? 'none' : 'block')};
  }
`

const AxisLabels = styled.div`
  position: relative;
  height: 14px;
`

const AxisLabel = styled.span`
  position: absolute;
  transform: translateX(-50%);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;

  &:first-child {
    transform: none;
  }
  &:last-child {
    transform: translateX(-100%);
  }
`

const TreeList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`

const TreeItem = styled.li`
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const RowButton = styled.button<{ $withLanguage: boolean }>`
  display: grid;
  grid-template-columns: ${({ $withLanguage }) => gridColumnsOf($withLanguage)};
  gap: 16px;
  align-items: center;
  width: 100%;
  min-height: 48px;
  padding: 6px 12px;
  border: none;
  background: transparent;
  font: inherit;
  text-align: left;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.035)' : '#f7f7f7')};
  }
  &:focus-visible {
    outline: none;
    box-shadow: inset ${({ theme }) => theme.colors.focusRing.primary};
  }

  @media (max-width: 960px) {
    grid-template-columns: ${GRID_COLUMNS_NARROW};
  }
`

const NameCell = styled.span`
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
`

const Branch = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Thumb = styled.img`
  align-self: center;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  object-fit: cover;
`

const RowName = styled.span<{ $dim: boolean; $root: boolean }>`
  font-size: ${({ $root }) => ($root ? '14.5px' : '13.5px')};
  font-weight: ${({ $root }) => ($root ? 700 : 600)};
  white-space: nowrap;
  color: ${({ theme, $dim }) => ($dim ? theme.colors.text.tertiary : theme.colors.text.primary)};
`

const RowLocal = styled.span`
  overflow: hidden;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  text-overflow: ellipsis;
`

const ChildCount = styled.span`
  flex-shrink: 0;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LanguageCell = styled.span<{ $hideNarrow?: boolean }>`
  overflow: hidden;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  text-overflow: ellipsis;

  @media (max-width: 960px) {
    display: ${({ $hideNarrow }) => ($hideNarrow ? 'none' : 'block')};
  }
`

const Faint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SpanCell = styled.span`
  position: relative;
  display: block;
`

const SpanTrack = styled.span`
  position: relative;
  display: block;
  height: 16px;
`

const SpanGrid = styled.span`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: ${({ theme }) => theme.colors.border.light};
`

const SpanBar = styled.span<{ $mapped: boolean; $derived: boolean }>`
  position: absolute;
  top: 5px;
  height: 6px;
  box-sizing: border-box;
  border-radius: 3px;
  border: ${({ theme, $derived }) =>
    $derived ? `1px dashed ${theme.mode === 'dark' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)'}` : 'none'};
  background: ${({ theme, $mapped, $derived }) =>
    $derived
      ? 'transparent'
      : $mapped
        ? theme.colors.text.primary
        : theme.mode === 'dark'
          ? 'rgba(255,255,255,0.32)'
          : 'rgba(0,0,0,0.28)'};
`

const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
`

const CountCell = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CountValue = styled.span<{ $empty: boolean }>`
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme, $empty }) => ($empty ? theme.colors.text.tertiary : theme.colors.text.secondary)};
  opacity: ${({ $empty }) => ($empty ? 0.6 : 1)};
`

const Legend = styled.p`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 0;
  padding: 0 12px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LegendSwatch = styled.span<{ $mapped: boolean; $derived?: boolean }>`
  display: inline-block;
  width: 16px;
  height: 6px;
  margin-left: 6px;
  box-sizing: border-box;
  border-radius: 3px;
  border: ${({ theme, $derived }) =>
    $derived ? `1px dashed ${theme.mode === 'dark' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)'}` : 'none'};
  background: ${({ theme, $mapped, $derived }) =>
    $derived
      ? 'transparent'
      : $mapped
        ? theme.colors.text.primary
        : theme.mode === 'dark'
          ? 'rgba(255,255,255,0.32)'
          : 'rgba(0,0,0,0.28)'};
`
