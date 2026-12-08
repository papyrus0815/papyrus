import { useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiChevronLeft, FiChevronRight, FiMap } from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { metaText } from '@/pages/events/styles/theme'
import { formatYearLabel, parseIsoDateParts } from '@/shared/lib/iso-date'
import { pathKeys } from '@/shared/router'
import {
  type TerritoryChange,
  getCountryTerritoryChanges,
  getHistoricalCountryTerritoryChanges,
  territoryMethodLabel,
  territoryTransferKeys,
} from '@/shared/api/territory-transfers'
import {
  hasRenderableTerritoryGeometry,
  type TerritoryMapShapeItem,
  TerritoryTransfersMap,
} from '@/shared/ui/territory-transfers-map'
import { EventInlineModal } from '@/widgets/event/event-inline-modal/event-inline-modal'

import * as DashboardStyles from './country-detail-dashboard.styles'
import { IconArea } from './country-detail-dashboard.icons'

/**
 * 영토 변천 — 이 나라가 사건으로 얻고 잃은 땅(사건의 '영토 이전' 줄을 나라 쪽에서 모은 것).
 * 이 앱에 처음 생기는 '국경이 움직인 이력'이다 — 폴란드-리투아니아 연방: 1772 −21만 → 1793 −30만 → 1795 소멸.
 * 쓰는 곳은 사건 상세(영토 이전), 여기는 읽기만.
 */
interface TerritoryChangesSectionProps {
  historicalCountryId?: string
  countryId?: string
}

/** 시간순 키 — 발효 시점이 있으면 그것, 없으면 사건 시작(BC는 음수) */
function signedYearOf(change: TerritoryChange): number | null {
  if (change.effectiveYear != null) return change.effectiveEra === 'BC' ? -change.effectiveYear : change.effectiveYear
  if (change.event.startYear != null) return change.event.startEra === 'BC' ? -change.event.startYear : change.event.startYear
  return parseIsoDateParts(change.event.startDate)?.year ?? null
}

const formatArea = (km2: number) =>
  km2 >= 10_000 ? `${Math.round((km2 / 10_000) * 10) / 10}만 km²` : `${km2.toLocaleString('ko-KR')} km²`

export function TerritoryChangesSection({ historicalCountryId, countryId }: TerritoryChangesSectionProps) {
  const navigate = useNavigate()
  const kind = historicalCountryId ? 'historical' : 'country'
  const id = historicalCountryId ?? countryId ?? ''
  const { data: changes = [], isLoading } = useQuery({
    queryKey: territoryTransferKeys.party(kind, id),
    queryFn: () => (historicalCountryId ? getHistoricalCountryTerritoryChanges(id) : getCountryTerritoryChanges(id)),
    enabled: Boolean(id),
    staleTime: 60_000,
  })
  const [hoveredItemKey, setHoveredItemKey] = useState<string | null>(null)
  const [selectedStepIndex, setSelectedStepIndex] = useState<number | null>(null)
  const [previewEventId, setPreviewEventId] = useState<string | null>(null)

  const sorted = useMemo(
    () =>
      changes
        .map((change) => ({ change, year: signedYearOf(change) }))
        .sort((left, right) => (left.year ?? Infinity) - (right.year ?? Infinity)),
    [changes],
  )

  const distinctYears = useMemo(() => {
    const years: number[] = []
    for (const entry of sorted) {
      if (entry.year != null && !years.includes(entry.year)) {
        years.push(entry.year)
      }
    }
    return years
  }, [sorted])

  const activeCutoffYear =
    selectedStepIndex != null &&
    selectedStepIndex >= 0 &&
    selectedStepIndex < distinctYears.length
      ? distinctYears[selectedStepIndex]!
      : null

  const filteredSorted = useMemo(() => {
    if (activeCutoffYear == null) return sorted
    return sorted.filter(
      (entry) => entry.year != null && entry.year <= activeCutoffYear,
    )
  }, [sorted, activeCutoffYear])

  const gained = filteredSorted
    .map((entry) => entry.change)
    .filter((change) => change.direction === 'gained')
  const lost = filteredSorted
    .map((entry) => entry.change)
    .filter((change) => change.direction === 'lost')
  const sum = (rows: TerritoryChange[]) => rows.reduce((total, row) => total + (row.areaKm2 ?? 0), 0)

  const mapShapeItems = useMemo<TerritoryMapShapeItem[]>(() => {
    const items: TerritoryMapShapeItem[] = []
    for (const { change, year } of filteredSorted) {
      if (!hasRenderableTerritoryGeometry(change.geometry)) continue
      const isGained = change.direction === 'gained'
      const otherParty = isGained ? change.from : change.to
      const itemKey = `${change.id}:${change.direction}`
      const yearText = year != null ? formatYearLabel(year) : '연도 미상'
      items.push({
        id: itemKey,
        regionName: change.regionName,
        geometry: {
          type: change.geometry.type,
          coordinates: change.geometry.coordinates.map(
            (coord): [number, number] => [coord[0], coord[1]],
          ),
        },
        color: isGained ? '#16a34a' : '#dc2626',
        groupKey: change.direction,
        groupLabel: isGained ? '얻은 영토' : '잃은 영토',
        headline: `${isGained ? '+' : '−'} ${change.regionName} (${territoryMethodLabel(change.method)})`,
        subline: `${yearText} · ${isGained ? '←' : '→'} ${otherParty.name ?? '미상'} · ${change.event.title}`,
        meta: change.areaKm2 != null ? formatArea(change.areaKm2) : null,
      })
    }
    return items
  }, [filteredSorted])

  return (
    <DashboardStyles.Section id="section-territory" aria-labelledby="territory-changes-heading">
      <DashboardStyles.SectionTitleRow>
        <DashboardStyles.SectionTitleIcon>
          <IconArea />
        </DashboardStyles.SectionTitleIcon>
        <DashboardStyles.SectionTitleText id="territory-changes-heading">영토 변천</DashboardStyles.SectionTitleText>
        {changes.length > 0 && (
          <DashboardStyles.SectionCountChip>
            {[
              gained.length > 0 ? `얻음 ${gained.length}${sum(gained) > 0 ? ` · ${formatArea(sum(gained))}` : ''}` : null,
              lost.length > 0 ? `잃음 ${lost.length}${sum(lost) > 0 ? ` · ${formatArea(sum(lost))}` : ''}` : null,
            ]
              .filter(Boolean)
              .join(' / ')}
          </DashboardStyles.SectionCountChip>
        )}
      </DashboardStyles.SectionTitleRow>

      {isLoading ? (
        <Empty>영토 변천을 불러오는 중…</Empty>
      ) : changes.length === 0 ? (
        <Empty>
          이 나라가 사건으로 얻거나 잃은 땅이 아직 없습니다. 분할·할양·병합 사건의 ‘영토 이전’ 줄에 이 나라를 적으면 여기
          시간순으로 모입니다.
        </Empty>
      ) : (
        <>
          {distinctYears.length >= 2 && (
            <ScrubberBar role="group" aria-label="영토 변천 시점 단계 선택">
              <ScrubberHead>
                <ScrubberLabel>
                  시점 단계:{' '}
                  <strong>
                    {activeCutoffYear != null
                      ? `~ ${formatYearLabel(activeCutoffYear)}까지 누적 (${filteredSorted.length}/${sorted.length}건)`
                      : `전체 시점 (${sorted.length}건)`}
                  </strong>
                </ScrubberLabel>
                <ScrubberBtns>
                  <StepChip
                    type="button"
                    $active={activeCutoffYear == null}
                    onClick={() => setSelectedStepIndex(null)}
                  >
                    전체
                  </StepChip>
                  <StepNavBtn
                    type="button"
                    aria-label="이전 시점"
                    disabled={selectedStepIndex === 0}
                    onClick={() =>
                      setSelectedStepIndex((prev) =>
                        prev == null
                          ? distinctYears.length - 1
                          : Math.max(0, prev - 1),
                      )
                    }
                  >
                    <FiChevronLeft size={13} />
                  </StepNavBtn>
                  <StepNavBtn
                    type="button"
                    aria-label="다음 시점"
                    disabled={activeCutoffYear == null}
                    onClick={() =>
                      setSelectedStepIndex((prev) => {
                        if (prev == null) return null
                        if (prev >= distinctYears.length - 1) return null
                        return prev + 1
                      })
                    }
                  >
                    <FiChevronRight size={13} />
                  </StepNavBtn>
                </ScrubberBtns>
              </ScrubberHead>
              <YearChipsRow>
                {distinctYears.map((yr, stepIdx) => (
                  <StepChip
                    key={yr}
                    type="button"
                    $active={selectedStepIndex === stepIdx}
                    onClick={() =>
                      setSelectedStepIndex((prev) =>
                        prev === stepIdx ? null : stepIdx,
                      )
                    }
                  >
                    {formatYearLabel(yr)}
                  </StepChip>
                ))}
              </YearChipsRow>
            </ScrubberBar>
          )}

          {mapShapeItems.length > 0 && (
            <TerritoryTransfersMap
              title={
                activeCutoffYear != null
                  ? `영토 변천 지도 (~ ${formatYearLabel(activeCutoffYear)})`
                  : '영토 변천 지도'
              }
              items={mapShapeItems}
              highlightedItemId={hoveredItemKey}
              onSelectItem={(selectedKey) => {
                const matched = filteredSorted.find(
                  ({ change }) => `${change.id}:${change.direction}` === selectedKey,
                )
                if (matched) setPreviewEventId(matched.change.event.id)
              }}
            />
          )}
          <Timeline>
            {filteredSorted.map(({ change, year }) => {
              const other = change.direction === 'gained' ? change.from : change.to
              const itemKey = `${change.id}:${change.direction}`
              const hasMapShape = hasRenderableTerritoryGeometry(change.geometry)
              const isCurrentCutoff =
                activeCutoffYear != null && year === activeCutoffYear
              return (
                <Item
                  key={itemKey}
                  data-direction={change.direction}
                  $highlighted={isCurrentCutoff}
                  onMouseEnter={() => setHoveredItemKey(itemKey)}
                  onMouseLeave={() =>
                    setHoveredItemKey((current) =>
                      current === itemKey ? null : current,
                    )
                  }
                >
                  <Year>{year != null ? formatYearLabel(year) : '연도 미상'}</Year>
                  <Body>
                    <Headline>
                      <Sign aria-label={change.direction === 'gained' ? '얻음' : '잃음'}>
                        {change.direction === 'gained' ? '+' : '−'}
                        {change.areaKm2 != null ? formatArea(change.areaKm2) : ''}
                      </Sign>
                      <strong>{change.regionName}</strong>
                      <Method>{territoryMethodLabel(change.method)}</Method>
                      {hasMapShape && (
                        <MapBadge title="지도에 영역이 지정됨">
                          <FiMap size={10} aria-hidden />
                          <span>지도</span>
                        </MapBadge>
                      )}
                    </Headline>
                    <Meta>
                      {change.direction === 'gained' ? '← ' : '→ '}
                      {other.name ?? '미상'} ·{' '}
                      <EventPreviewBtn
                        type="button"
                        onClick={() => setPreviewEventId(change.event.id)}
                      >
                        {change.event.title}
                      </EventPreviewBtn>{' '}
                      <DirectEventLink
                        to={pathKeys.events.detail(change.event.id)}
                        title="사건 상세로 이동"
                      >
                        ↗
                      </DirectEventLink>
                    </Meta>
                  </Body>
                </Item>
              )
            })}
          </Timeline>
        </>
      )}

      <EventInlineModal
        eventId={previewEventId}
        onClose={() => setPreviewEventId(null)}
        onNavigate={(targetEventId) => navigate(pathKeys.events.detail(targetEventId))}
      />
    </DashboardStyles.Section>
  )
}

const Empty = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${metaText};
`

const Timeline = styled.ol`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
`

const Item = styled.li<{ $highlighted?: boolean }>`
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  gap: 12px;
  padding: 8px 6px;
  margin: 0 -6px;
  border-radius: 6px;
  background: ${({ $highlighted, theme }) =>
    $highlighted
      ? theme.mode === 'dark'
        ? 'rgba(59, 130, 246, 0.12)'
        : 'rgba(37, 99, 235, 0.06)'
      : 'transparent'};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.default};

  &:last-child {
    border-bottom: none;
  }
`

const ScrubberBar = styled.div`
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 10px;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#f8fafc'};
`

const ScrubberHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
`

const ScrubberLabel = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const ScrubberBtns = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
`

const YearChipsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`

const StepChip = styled.button<{ $active: boolean }>`
  height: 23px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.primary : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(59, 130, 246, 0.22)'
        : 'rgba(37, 99, 235, 0.1)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
`

const StepNavBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 23px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }
`

const EventPreviewBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const DirectEventLink = styled(Link)`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-decoration: none;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Year = styled.span`
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const Headline = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};
`

/** 얻음 초록 · 잃음 빨강 — 부호(+/−)와 aria 라벨이 함께라 색만으로 말하지 않는다 */
const Sign = styled.span`
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#86efac' : '#15803d')};

  ${Item}[data-direction='lost'] & {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
  }
`

const Method = styled.span`
  padding: 0 6px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  color: ${metaText};
`

const MapBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  border-radius: 4px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(59, 130, 246, 0.16)'
      : 'rgba(37, 99, 235, 0.08)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#93c5fd' : '#2563eb')};
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
`

const Meta = styled.span`
  font-size: 12.5px;
  color: ${metaText};

  a {
    color: ${({ theme }) => theme.colors.text.secondary};
    text-decoration: none;
  }
  a:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
