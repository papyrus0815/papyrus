/**
 * EventBoardList — 에디토리얼 아티클/포스트 피드형 사건 게시판.
 *
 * 가독성 및 위계 원칙:
 * 1. 읽기 최적 컬럼(`max-width: 1000px` 중앙 배치)으로 대화면에서도 [제목·요약 ↔ 우측 썸네일]이 한 시야에 들어온다.
 * 2. 고정 테이블 헤더 없이, 스크롤 시 자연히 올라가는 조용한 1줄 인라인 상태·정렬 캡션만 첫 포스트 위에 둔다.
 * 3. 회색 알약 박스 남발을 걷어내고 평문 인라인 링크(`·` / `|` 구분, 호버 시 강조)로 정돈해 제목과 2줄 요약문이 주인공이 되게 한다.
 * 4. 요약이 없는 사건에 반복 안내문을 도배하지 않고 목차(`sectionTitles`) 폴백 또는 생략으로 여백을 아낀다.
 * 5. 펼쳐진 하위 사건(`depth > 0`)은 좌측 수직 가이드선 + 1단 축소된 제목·1줄 요약으로 종속 위계를 명확히 한다.
 * 6. `content-visibility: auto`로 수백 건 피드의 화면 밖 레이아웃·페인트 비용을 건너뛴다.
 */
import React, { useMemo } from 'react'

import {
  FiAlertCircle,
  FiArrowDown,
  FiArrowUp,
  FiArrowUpRight,
  FiBookmark,
  FiChevronDown,
  FiChevronRight,
  FiChevronsDown,
  FiChevronsUp,
  FiFilter,
  FiImage,
  FiInbox,
  FiMapPin,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiX,
} from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled, { css } from 'styled-components'

import { eventDomainDef } from '@/entities/event/model/event-domain'
import {
  eventTypeShort,
  formatDomainPath,
} from '@/entities/event/model/event-type-registry'
import {
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import { getEventDescendantCount } from '@/features/event-hierarchy/model/event-kind'
import type { FlattenedHierarchyItem } from '@/features/event-hierarchy/model'
import type { ListColumnKey, SortOption } from '@/features/event-list/lib'
import { getUploadImageUrl } from '@/shared/api/upload'
import { shortenCountryName } from '@/shared/lib/country-short-name'
import { type IsoDateParts, parseIsoDateParts } from '@/shared/lib/iso-date'
import { richTextToPlainText } from '@/shared/lib/rich-text-plain'
import { pathKeys } from '@/shared/router'
import { DeathMark } from '@/shared/ui/death-mark/death-mark'
import { LoadingBar } from '@/shared/ui/loading-bar'
import type { CountryInlineModalTarget } from '@/widgets/country/country-inline-modal/country-inline-modal'

import type {
  EventHierarchyNode,
  HistoricalEvent,
} from '../../create/events.types'
import * as List from '../../styles/list.styles'
import { metaText, type ListDensity } from '../../styles/theme'

export interface EventBoardListProps {
  onCreateEvent?: () => void
  isLoading: boolean
  flattenedHierarchy: FlattenedHierarchyItem[]
  events: HistoricalEvent[]
  expandedEventIds: Set<string>
  selectedEventId: string | null
  hasActiveFilters: boolean
  activeFilterChips?: Array<{
    key: string
    label: string
    onClear: () => void
    releaseCount?: number
  }>
  showBookmarkStorageHint?: boolean
  isLoadingMore?: boolean
  displayedCount?: number
  displayedRootCount?: number
  hasMoreData?: boolean
  loadMoreFailed?: boolean
  onRetryLoadMore?: () => void
  bookmarks?: Set<string>
  density?: ListDensity
  searchQuery?: string
  recentEventIds?: string[]
  hiddenColumns?: readonly ListColumnKey[]
  sortBy?: SortOption
  sortDirection?: 'asc' | 'desc'
  onSortChange?: (next: SortOption) => void
  onSortDirectionToggle?: () => void
  headerStats?: React.ReactNode
  showFlatView?: boolean
  childrenCollapsed?: boolean
  hasCollapsibleChildren?: boolean
  onCollapseAllChildren?: () => void
  onExpandAllChildren?: () => void
  onToggleExpansion: (eventId: string) => void
  onSelectEvent: (eventId: string) => void
  onEnterAnchorScope?: (eventId: string) => void
  onFilterSeries?: (seriesId: string, seriesTitle?: string | null) => void
  onFilterCategory?: (
    domain: HistoricalEvent['domain'],
    subtype?: HistoricalEvent['type'],
  ) => void
  onFilterKeyword?: (keyword: string) => void
  onOpenPerson?: (personId: string) => void
  onOpenCountryModal?: (target: CountryInlineModalTarget) => void
  onResetFilters: () => void
  onToggleBookmark?: (eventId: string) => void
  onScroll?: (scrollEvent: React.UIEvent<HTMLDivElement>) => void
  rovingTargetId?: string | null
}

const INLINE_SORT_ITEMS: ReadonlyArray<{ key: SortOption; label: string }> = [
  { key: 'recent', label: '시기순' },
  { key: 'created', label: '등록순' },
  { key: 'duration', label: '기간순' },
  { key: 'descendants', label: '하위 많은 순' },
]

function pad2(num: number): string {
  return String(num).padStart(2, '0')
}

function formatFullIsoDate(
  parts: IsoDateParts | null,
  precision?: string | null,
): string {
  if (!parts) return '시기 미상'
  const yearLabel =
    parts.year < 0 ? `BC ${Math.abs(parts.year)}` : String(parts.year)
  if (precision === 'year') return `${yearLabel}년`
  if (precision === 'month') return `${yearLabel}.${pad2(parts.month)}`
  if (parts.month === 1 && parts.day === 1 && parts.year < 0) {
    return `${yearLabel}년`
  }
  return `${yearLabel}.${pad2(parts.month)}.${pad2(parts.day)}`
}

function formatBoardDuration(
  start: IsoDateParts | null,
  end: IsoDateParts | null,
  startPrecision?: string | null,
  endPrecision?: string | null,
): string | null {
  if (!start || !end) return null
  const dayPrecise = (precision?: string | null) =>
    precision == null || precision === 'day'
  if (!dayPrecise(startPrecision) || !dayPrecise(endPrecision)) {
    const years = end.year - start.year
    return years > 0 ? `약 ${years}년` : null
  }
  if (
    end.year === start.year &&
    end.month === start.month &&
    end.day === start.day
  ) {
    return null
  }
  let years = end.year - start.year
  let months = end.month - start.month
  let days = end.day - start.day
  if (days < 0) {
    months -= 1
    days += 30
  }
  if (months < 0) {
    years -= 1
    months += 12
  }
  if (years > 0) return months > 0 ? `${years}년 ${months}개월` : `${years}년`
  if (months > 0) return days > 0 ? `${months}개월 ${days}일` : `${months}개월`
  return `${Math.max(1, days)}일`
}

function formatBoardRegisteredDate(
  isoValue: string | null | undefined,
): { label: string; title: string } | null {
  if (!isoValue) return null
  const date = new Date(isoValue)
  if (Number.isNaN(date.getTime())) return null
  const now = new Date()
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  const label = isToday
    ? '오늘'
    : `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`
  return { label, title: `등록일시: ${date.toLocaleString('ko-KR')}` }
}

function highlightMatches(text: string, query: string | undefined) {
  if (!query) return text
  const trimmedQuery = query.trim()
  if (!trimmedQuery) return text
  const escaped = trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(${escaped})`, 'gi')
  const parts = text.split(re)
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <SearchMark key={idx}>{part}</SearchMark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  )
}

/**
 * 아티클 요약문 추출:
 * - 개요(description)가 너무 짧은 한 줄(< 40자)이고 배경(background)이 있으면 이어 붙여 2줄 정보 밀도를 확보
 * - 본문이 전혀 없으면 null 반환 (반복적인 '미작성' 문구 도배 금지)
 */
function resolveArticleExcerpt(
  node: EventHierarchyNode,
  event: HistoricalEvent,
  query: string | undefined,
): string | null {
  const summaryPlain = richTextToPlainText(node.summary || event.description || '')
    .replace(/\s+/g, ' ')
    .trim()
  const backgroundPlain = richTextToPlainText(event.background || '')
    .replace(/\s+/g, ' ')
    .trim()
  const firstSectionPlain = richTextToPlainText(
    event.eventSections?.[0]?.content || '',
  )
    .replace(/\s+/g, ' ')
    .trim()
  const aftermathPlain = richTextToPlainText(event.aftermath || '')
    .replace(/\s+/g, ' ')
    .trim()

  let baseText = summaryPlain
  if (baseText && baseText.length < 40 && backgroundPlain) {
    baseText = `${baseText} ${backgroundPlain}`
  } else if (!baseText) {
    baseText = backgroundPlain || firstSectionPlain || aftermathPlain
  }

  if (!baseText) return null

  const term = query?.trim().toLowerCase()
  if (term && !node.title.toLowerCase().includes(term)) {
    const hitIndex = baseText.toLowerCase().indexOf(term)
    if (hitIndex > 80) {
      const from = Math.max(0, hitIndex - 42)
      const to = Math.min(baseText.length, hitIndex + term.length + 90)
      return `${from > 0 ? '…' : ''}${baseText.slice(from, to).trim()}${
        to < baseText.length ? '…' : ''
      }`
    }
  }
  return baseText
}

export const EventBoardList: React.FC<EventBoardListProps> = ({
  onCreateEvent,
  isLoading,
  flattenedHierarchy,
  events,
  expandedEventIds,
  selectedEventId,
  hasActiveFilters,
  activeFilterChips = [],
  showBookmarkStorageHint = false,
  isLoadingMore = false,
  displayedCount = 0,
  displayedRootCount = 0,
  hasMoreData = false,
  loadMoreFailed = false,
  onRetryLoadMore,
  bookmarks = new Set(),
  density = 'cozy',
  searchQuery,
  recentEventIds = [],
  hiddenColumns = [],
  sortBy = 'recent',
  sortDirection = 'desc',
  onSortChange,
  onSortDirectionToggle,
  headerStats,
  showFlatView = false,
  childrenCollapsed = false,
  hasCollapsibleChildren = false,
  onCollapseAllChildren,
  onExpandAllChildren,
  onToggleExpansion,
  onSelectEvent,
  onEnterAnchorScope,
  onFilterSeries,
  onFilterCategory,
  onFilterKeyword,
  onOpenPerson,
  onOpenCountryModal,
  onResetFilters,
  onToggleBookmark,
  onScroll,
  rovingTargetId = null,
}) => {
  const canToggleChildren =
    !showFlatView &&
    hasCollapsibleChildren &&
    Boolean(onExpandAllChildren) &&
    Boolean(onCollapseAllChildren)
  const showCategoryMeta = !hiddenColumns.includes('cat')
  const showEndDate = !hiddenColumns.includes('end')
  const showDuration = !hiddenColumns.includes('dur')
  const showCountriesMeta = !hiddenColumns.includes('flags')
  const showKeywordsMeta = !hiddenColumns.includes('kw')
  const showRegMeta = !hiddenColumns.includes('reg')

  const eventById = useMemo(() => {
    const map = new Map<string, HistoricalEvent>()
    for (const ev of events) map.set(ev.id, ev)
    return map
  }, [events])

  const soleCulpritChip = useMemo(() => {
    const culprits = activeFilterChips.filter(
      (chip) => typeof chip.releaseCount === 'number' && chip.releaseCount > 0,
    )
    if (culprits.length !== 1 || activeFilterChips.length < 2) return undefined
    return culprits[0]
  }, [activeFilterChips])

  const handleSortClick = (targetKey: SortOption) => {
    if (!onSortChange) return
    if (sortBy === targetKey) {
      onSortDirectionToggle?.()
    } else {
      onSortChange(targetKey)
    }
  }

  return (
    <List.CatalogSection>
      {isLoading ? (
        <FeedScroller data-list-scroller="" $density={density}>
          <FeedColumn>
            <LoadingBar
              label="사건 피드를 불러오는 중"
              style={{ padding: '20px 0 0' }}
            />
          </FeedColumn>
        </FeedScroller>
      ) : flattenedHierarchy.length === 0 && (isLoadingMore || hasMoreData) ? (
        <List.EmptyCatalogState>
          <List.EmptyIcon>
            <List.LoadingSpinner />
          </List.EmptyIcon>
          <List.EmptyContent>
            <List.EmptyTitle>사건을 불러오는 중입니다</List.EmptyTitle>
            <List.EmptyDescription>
              전체 사건을 다 받은 뒤에 조건에 맞는 결과를 보여드립니다.
            </List.EmptyDescription>
          </List.EmptyContent>
        </List.EmptyCatalogState>
      ) : flattenedHierarchy.length === 0 ? (
        <List.EmptyCatalogState>
          <List.EmptyIcon>
            {events.length === 0 ? (
              <FiInbox size={44} />
            ) : hasActiveFilters ? (
              <FiFilter size={44} />
            ) : (
              <FiSearch size={44} />
            )}
          </List.EmptyIcon>
          <List.EmptyContent>
            <List.EmptyTitle>
              {events.length === 0
                ? '아직 등록된 사건이 없습니다'
                : hasActiveFilters
                  ? '현재 조건과 일치하는 사건이 없습니다'
                  : '사건을 찾을 수 없습니다'}
            </List.EmptyTitle>
            <List.EmptyDescription>
              {events.length === 0
                ? '새로운 사건을 등록해보세요.'
                : hasActiveFilters
                  ? '아래 활성 필터 중 하나를 해제하거나, 모두 초기화해보세요.'
                  : '다른 조건으로 검색해보세요.'}
            </List.EmptyDescription>
            {showBookmarkStorageHint && (
              <HintParagraph>
                북마크는 이 브라우저에만 저장됩니다 — 공유받은 링크의
                &lsquo;북마크만&rsquo; 조건은 상대의 북마크를 가져오지 않습니다.
              </HintParagraph>
            )}
            {hasActiveFilters && activeFilterChips.length > 0 && (
              <EmptyChipsWrap>
                {activeFilterChips.map((chip) => {
                  const showRelease =
                    typeof chip.releaseCount === 'number' &&
                    chip.releaseCount > 0
                  return (
                    <EmptyChipBtn
                      key={chip.key}
                      type="button"
                      onClick={chip.onClear}
                    >
                      <span>{chip.label}</span>
                      {showRelease && (
                        <EmptyChipCount>
                          해제 시 {chip.releaseCount}건
                        </EmptyChipCount>
                      )}
                      <FiX size={12} aria-hidden="true" />
                    </EmptyChipBtn>
                  )
                })}
              </EmptyChipsWrap>
            )}
          </List.EmptyContent>
          <List.EmptyActions>
            {hasActiveFilters && soleCulpritChip && (
              <List.EmptyResetButton onClick={soleCulpritChip.onClear}>
                <FiX size={14} />
                {soleCulpritChip.label} 해제 ({soleCulpritChip.releaseCount}건)
              </List.EmptyResetButton>
            )}
            {hasActiveFilters && (
              <List.EmptyResetButton onClick={onResetFilters}>
                <FiX size={14} />
                모든 필터 초기화
              </List.EmptyResetButton>
            )}
            {events.length === 0 && onCreateEvent && (
              <List.EmptyCreateButton onClick={onCreateEvent}>
                <FiPlus size={14} />새 사건 등록
              </List.EmptyCreateButton>
            )}
          </List.EmptyActions>
          {hasActiveFilters &&
            recentEventIds.length > 0 &&
            (() => {
              const fallbackItems = recentEventIds
                .map((id) => eventById.get(id))
                .filter((ev): ev is HistoricalEvent => Boolean(ev))
                .slice(0, 5)
              if (fallbackItems.length === 0) return null
              return (
                <RecentFallbackBox>
                  <RecentFallbackLabel>최근 본 사건</RecentFallbackLabel>
                  <RecentFallbackRow>
                    {fallbackItems.map((ev) => (
                      <RecentFallbackBtn
                        key={ev.id}
                        type="button"
                        onClick={() => onSelectEvent(ev.id)}
                      >
                        {ev.title}
                      </RecentFallbackBtn>
                    ))}
                  </RecentFallbackRow>
                </RecentFallbackBox>
              )
            })()}
        </List.EmptyCatalogState>
      ) : (
        <FeedScroller
          data-list-scroller=""
          onScroll={onScroll}
          aria-busy={isLoadingMore}
          $density={density}
        >
          <List.GroupHeading as="p" role="status" aria-live="polite">
            {isLoadingMore
              ? '사건을 계속 불러오는 중입니다.'
              : loadMoreFailed
                ? `일부 사건을 불러오지 못했습니다. 현재 표시 ${displayedCount.toLocaleString()}건`
                : hasMoreData
                  ? '사건을 계속 불러오는 중입니다.'
                  : `사건 피드 — 표시 ${displayedCount.toLocaleString()}건, 최상위 ${displayedRootCount.toLocaleString()}건`}
          </List.GroupHeading>

          <FeedColumn>
            {/* 비고정(스크롤 시 자연히 올라가는) 가벼운 1줄 건수 · 인라인 정렬 · 하위 일괄 펼치기/접기 캡션 */}
            {(headerStats || onSortChange || canToggleChildren) && (
              <FeedContextCaption>
                <CaptionStatsSlot>{headerStats}</CaptionStatsSlot>
                {(onSortChange || canToggleChildren) && (
                  <CaptionControlsRight>
                    {onSortChange && (
                      <InlineSortGroup role="group" aria-label="피드 정렬 기준">
                        {INLINE_SORT_ITEMS.map((sortItem) => {
                          const isActiveSort = sortBy === sortItem.key
                          return (
                            <React.Fragment key={sortItem.key}>
                              {/* 정렬 단추 사이 가운뎃점은 뺐다 — 켜진 것이 알약으로 보여 구분이 된다 */}
                              <InlineSortBtn
                                type="button"
                                $active={isActiveSort}
                                aria-pressed={isActiveSort}
                                onClick={() => handleSortClick(sortItem.key)}
                                title={
                                  isActiveSort
                                    ? `${sortItem.label} (${sortDirection === 'asc' ? '오름차순' : '내림차순'} — 클릭하여 방향 전환)`
                                    : `${sortItem.label}으로 정렬`
                                }
                              >
                                <span>{sortItem.label}</span>
                                {isActiveSort &&
                                  (sortDirection === 'asc' ? (
                                    <FiArrowUp size={11} aria-hidden="true" />
                                  ) : (
                                    <FiArrowDown size={11} aria-hidden="true" />
                                  ))}
                              </InlineSortBtn>
                            </React.Fragment>
                          )
                        })}
                      </InlineSortGroup>
                    )}
                    {canToggleChildren && (
                      <InlineExpandAllBtn
                        type="button"
                        onClick={() => {
                          if (childrenCollapsed) {
                            onExpandAllChildren?.()
                          } else {
                            onCollapseAllChildren?.()
                          }
                        }}
                        title={
                          childrenCollapsed
                            ? '하위 사건 모두 펼치기'
                            : '하위 사건 모두 접기'
                        }
                      >
                        {childrenCollapsed ? (
                          <FiChevronsDown size={12} aria-hidden="true" />
                        ) : (
                          <FiChevronsUp size={12} aria-hidden="true" />
                        )}
                        <span>
                          {childrenCollapsed ? '하위 펼치기' : '하위 접기'}
                        </span>
                      </InlineExpandAllBtn>
                    )}
                  </CaptionControlsRight>
                )}
              </FeedContextCaption>
            )}

            <FeedList role="list" aria-label="사건 아티클 피드">
              {flattenedHierarchy.map((item, idx) => {
                const {
                  node,
                  depth,
                  parentEvent,
                  hiddenChildCount,
                  isMatch,
                  canExpand,
                  visibleChildCount,
                  parentNodeId,
                } = item
                const event = eventById.get(node.id) ?? parentEvent
                if (!event) return null

                const isSubItem = depth > 0
                const isExpanded = expandedEventIds.has(node.id)
                const isActive = selectedEventId === node.id
                const isBookmarked = bookmarks.has(node.id)
                const isRoving = node.id === rovingTargetId

                const domain = eventDomainDef(event.domain)
                const subtypeShort = eventTypeShort(event.type)

                const startParts = parseIsoDateParts(node.period.start)
                const endParts = node.period.end
                  ? parseIsoDateParts(node.period.end)
                  : null
                const startText = formatFullIsoDate(
                  startParts,
                  event.startDatePrecision,
                )
                const isSameDayEnd =
                  !!startParts &&
                  !!endParts &&
                  startParts.year === endParts.year &&
                  startParts.month === endParts.month &&
                  startParts.day === endParts.day
                const endText =
                  showEndDate && endParts && !isSameDayEnd
                    ? formatFullIsoDate(endParts, event.endDatePrecision)
                    : null
                const durationText = showDuration
                  ? formatBoardDuration(
                      startParts,
                      endParts,
                      event.startDatePrecision,
                      event.endDatePrecision,
                    )
                  : null

                const registered = showRegMeta
                  ? formatBoardRegisteredDate(event.createdAt)
                  : null
                const excerpt = resolveArticleExcerpt(node, event, searchQuery)

                // 본문 요약이 없을 때만 목차(sectionTitles / eventSections) 폴백
                const tocTitles = !excerpt
                  ? (
                      event.eventSections?.map((sec) => sec.title) ??
                      event.sectionTitles ??
                      []
                    ).filter((secTitle) => Boolean(secTitle?.trim()))
                  : []

                const rawThumb =
                  event.visuals?.thumbnailUrl ||
                  event.eventImages?.find((img) => img.isPrimary)?.imageUrl ||
                  event.eventImages?.[0]?.imageUrl ||
                  ''
                const thumbUrl = rawThumb ? getUploadImageUrl(rawThumb) : null
                const imageCount =
                  event.eventImages?.length ??
                  event.visuals?.gallery?.length ??
                  0

                const directChildren = node.children ?? []
                const previewChildren = !isExpanded
                  ? directChildren.slice(0, 3)
                  : []
                const descendantCount = getEventDescendantCount(event)

                const parentTitle = parentNodeId
                  ? (eventById.get(parentNodeId)?.title ??
                    parentEvent?.title ??
                    null)
                  : null

                const countryItems: Array<{
                  key: string
                  id: string
                  name: string
                  shortName: string
                  flagEmoji?: string
                  kind: 'modern' | 'historical'
                }> = []
                if (showCountriesMeta) {
                  for (const modern of event.relatedCountries ?? []) {
                    countryItems.push({
                      key: `m:${modern.id}`,
                      id: modern.id,
                      name: modern.name,
                      shortName: shortenCountryName(modern.name),
                      flagEmoji: modern.flagEmoji,
                      kind: 'modern',
                    })
                  }
                  for (const hist of event.relatedHistoricalCountries ?? []) {
                    countryItems.push({
                      key: `h:${hist.id}`,
                      id: hist.id,
                      name: hist.name,
                      shortName: shortenCountryName(hist.name),
                      kind: 'historical',
                    })
                  }
                }
                const visibleCountries = countryItems.slice(0, 4)
                const extraCountryCount = Math.max(
                  0,
                  countryItems.length - visibleCountries.length,
                )

                const keyFigures = event.keyFigures ?? []
                const visibleFigures = keyFigures.slice(0, 3)
                const extraFigureCount = Math.max(
                  0,
                  keyFigures.length - visibleFigures.length,
                )

                const sectionCount =
                  event.eventSections?.length ||
                  event.sectionTitles?.length ||
                  0
                const relatedCount = event.relatedCount ?? 0
                const keywords = showKeywordsMeta ? (event.keywords ?? []) : []
                const visibleKeywords = keywords.slice(0, 3)

                const statsTokens: string[] = []
                if (sectionCount > 0) statsTokens.push(`본문 ${sectionCount}절`)
                if (relatedCount > 0) statsTokens.push(`연관 ${relatedCount}`)

                const hasFooter =
                  visibleCountries.length > 0 ||
                  visibleFigures.length > 0 ||
                  statsTokens.length > 0 ||
                  visibleKeywords.length > 0 ||
                  (event.deathsAtEvent?.length ?? 0) > 0

                return (
                  <ArticleCard
                    key={`${node.id}-${parentNodeId ?? 'root'}-${idx}`}
                    $active={isActive}
                    $depth={depth}
                    $dimmed={!isMatch}
                    tabIndex={isRoving ? 0 : -1}
                    role="listitem"
                    aria-level={depth + 1}
                    aria-current={isActive ? 'true' : undefined}
                    data-event-id={node.id}
                    data-parent-id={parentNodeId ?? undefined}
                    data-can-expand={canExpand ? 'true' : undefined}
                    data-expanded={
                      canExpand ? (isExpanded ? 'true' : 'false') : undefined
                    }
                    data-active={isActive ? 'true' : undefined}
                    onClick={() => onSelectEvent(node.id)}
                    onKeyDown={(keyEvent) => {
                      if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                        keyEvent.preventDefault()
                        onSelectEvent(node.id)
                      }
                    }}
                  >
                    <ArticleInner $sub={isSubItem}>
                      <ArticleMainCol>
                        {/* 1단: 조용한 아이브로우 메타 (분야 · 시기 · 장소 | 등록일 · 북마크 · 상세↗) */}
                        <EyebrowRow>
                          <EyebrowLeft>
                            {showCategoryMeta &&
                              (onFilterCategory ? (
                                <DomainFilterBtn
                                  type="button"
                                  tabIndex={isRoving ? 0 : -1}
                                  $lightColor={domain.soft.text}
                                  $darkColor={domain.soft.textDark}
                                  title={`${formatDomainPath(event.domain, event.type)} 분류로 필터링`}
                                  onClick={(clickEvent) => {
                                    clickEvent.stopPropagation()
                                    onFilterCategory(event.domain, event.type)
                                  }}
                                >
                                  <span>{domain.label}</span>
                                  {subtypeShort && (
                                    <SubtypeSpan>· {subtypeShort}</SubtypeSpan>
                                  )}
                                </DomainFilterBtn>
                              ) : (
                                <DomainText
                                  $lightColor={domain.soft.text}
                                  $darkColor={domain.soft.textDark}
                                  title={formatDomainPath(
                                    event.domain,
                                    event.type,
                                  )}
                                >
                                  <span>{domain.label}</span>
                                  {subtypeShort && (
                                    <SubtypeSpan>· {subtypeShort}</SubtypeSpan>
                                  )}
                                </DomainText>
                              ))}
                            {showCategoryMeta && (
                              <InlineSep aria-hidden="true">·</InlineSep>
                            )}
                            <PeriodSpan>
                              <span>{startText}</span>
                              {endText && <span> – {endText}</span>}
                              {durationText && (
                                <DurationInline>
                                  ({durationText})
                                </DurationInline>
                              )}
                            </PeriodSpan>
                            {event.location && (
                              <>
                                <InlineSep aria-hidden="true">·</InlineSep>
                                <LocationSpan title={event.location}>
                                  <FiMapPin size={10.5} aria-hidden="true" />
                                  <span>
                                    {highlightMatches(
                                      event.location,
                                      searchQuery,
                                    )}
                                  </span>
                                </LocationSpan>
                              </>
                            )}
                          </EyebrowLeft>

                          <EyebrowRight>
                            {registered && (
                              <RegisteredSpan title={registered.title}>
                                {registered.label}
                              </RegisteredSpan>
                            )}
                            {onToggleBookmark && (
                              <ActionIconBtn
                                type="button"
                                $active={isBookmarked}
                                tabIndex={isRoving ? 0 : -1}
                                aria-pressed={isBookmarked}
                                aria-label={
                                  isBookmarked ? '북마크 해제' : '북마크 추가'
                                }
                                title={
                                  isBookmarked ? '북마크 해제' : '북마크 추가'
                                }
                                onClick={(clickEvent) => {
                                  clickEvent.stopPropagation()
                                  onToggleBookmark(node.id)
                                }}
                              >
                                <FiBookmark size={13.5} aria-hidden="true" />
                              </ActionIconBtn>
                            )}
                            <DirectDetailLink
                              to={pathKeys.events.detail(node.id)}
                              tabIndex={isRoving ? 0 : -1}
                              title="사건 상세 지면으로 바로 이동 (⌘+Enter)"
                              aria-label={`${node.title} 상세 지면 열기`}
                              onClick={(clickEvent) =>
                                clickEvent.stopPropagation()
                              }
                            >
                              <span>상세</span>
                              <FiArrowUpRight size={12.5} aria-hidden="true" />
                            </DirectDetailLink>
                          </EyebrowRight>
                        </EyebrowRow>

                        {/* 2단: 제목 & 부제 (주인공) */}
                        <TitleBlock>
                          {depth === 0 && parentTitle && (
                            <ParentBreadcrumb
                              title={`상위 사건: ${parentTitle}`}
                            >
                              {parentTitle} ›
                            </ParentBreadcrumb>
                          )}
                          <ArticleTitle $sub={isSubItem} data-row-title="">
                            {highlightMatches(node.title, searchQuery)}
                          </ArticleTitle>
                          {event.subtitle && (
                            <ArticleSubtitle>
                              {highlightMatches(event.subtitle, searchQuery)}
                            </ArticleSubtitle>
                          )}
                          {event.seriesId &&
                            event.seriesTitle &&
                            onFilterSeries && (
                              <SeriesInlineBtn
                                type="button"
                                tabIndex={isRoving ? 0 : -1}
                                title={`시리즈 '${event.seriesTitle}' 전체 회차 보기`}
                                onClick={(clickEvent) => {
                                  clickEvent.stopPropagation()
                                  onFilterSeries(
                                    event.seriesId!,
                                    event.seriesTitle,
                                  )
                                }}
                              >
                                <FiRefreshCw size={10} aria-hidden="true" />
                                <span>
                                  {event.seriesTitle}
                                  {event.editionBadge
                                    ? ` · ${event.editionBadge}`
                                    : ''}
                                </span>
                              </SeriesInlineBtn>
                            )}
                        </TitleBlock>

                        {/* 3단: 핵심 요약문 (없으면 반복 문구 없이 목차 폴백 또는 생략) */}
                        {excerpt ? (
                          <ExcerptParagraph $sub={isSubItem}>
                            {highlightMatches(excerpt, searchQuery)}
                          </ExcerptParagraph>
                        ) : tocTitles.length > 0 ? (
                          <TocFallbackLine>
                            목차: {tocTitles.slice(0, 5).join(' · ')}
                            {tocTitles.length > 5 &&
                              ` 외 ${tocTitles.length - 5}절`}
                          </TocFallbackLine>
                        ) : null}

                        {/* 4단: 하위 사건 인라인 목차 줄 (회색 박스 대신 텍스트 위계) */}
                        {(canExpand || descendantCount > 0) && (
                          <SubEventsLine>
                            {canExpand && (
                              <SubToggleLink
                                type="button"
                                $expanded={isExpanded}
                                tabIndex={isRoving ? 0 : -1}
                                aria-expanded={isExpanded}
                                aria-label={`${node.title} — 하위 사건 ${visibleChildCount}개 ${
                                  isExpanded ? '접기' : '펼치기'
                                }`}
                                onClick={(clickEvent) => {
                                  clickEvent.stopPropagation()
                                  onToggleExpansion(node.id)
                                }}
                              >
                                {isExpanded ? (
                                  <FiChevronDown size={12} aria-hidden="true" />
                                ) : (
                                  <FiChevronRight
                                    size={12}
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  하위 {visibleChildCount}건
                                  {isExpanded ? ' 접기' : ''}
                                </span>
                              </SubToggleLink>
                            )}

                            {previewChildren.length > 0 && (
                              <PreviewChildrenInline>
                                <InlineSep aria-hidden="true">:</InlineSep>
                                {previewChildren.map((childNode, childIdx) => (
                                  <React.Fragment key={childNode.id}>
                                    {childIdx > 0 && (
                                      <InlineSep aria-hidden="true">
                                        ·
                                      </InlineSep>
                                    )}
                                    <InlineTextBtn
                                      type="button"
                                      tabIndex={isRoving ? 0 : -1}
                                      title={`${childNode.title} 상세 미리보기`}
                                      onClick={(clickEvent) => {
                                        clickEvent.stopPropagation()
                                        onSelectEvent(childNode.id)
                                      }}
                                    >
                                      {childNode.title}
                                    </InlineTextBtn>
                                  </React.Fragment>
                                ))}
                                {directChildren.length >
                                  previewChildren.length && (
                                  <QuietCountSpan>
                                    외{' '}
                                    {directChildren.length -
                                      previewChildren.length}
                                    건
                                  </QuietCountSpan>
                                )}
                              </PreviewChildrenInline>
                            )}

                            {hiddenChildCount > 0 && (
                              <QuietCountSpan title="현재 필터 조건 밖의 하위 사건 수">
                                (조건 밖 {hiddenChildCount})
                              </QuietCountSpan>
                            )}

                            {descendantCount > 0 && onEnterAnchorScope && (
                              <>
                                <InlineSep aria-hidden="true">·</InlineSep>
                                <ScopeDrillBtn
                                  type="button"
                                  tabIndex={isRoving ? 0 : -1}
                                  title={`'${node.title}' 하위 ${descendantCount}건으로 피드 좁히기`}
                                  onClick={(clickEvent) => {
                                    clickEvent.stopPropagation()
                                    onEnterAnchorScope(node.id)
                                  }}
                                >
                                  하위만 보기 →
                                </ScopeDrillBtn>
                              </>
                            )}
                          </SubEventsLine>
                        )}

                        {/* 5단: 참여 국가 · 주요 인물 · 기록 지표 (박스 없는 깔끔한 인라인 평문) */}
                        {hasFooter && (
                          <FooterInlineRow>
                            {visibleCountries.length > 0 && (
                              <InlineCluster>
                                {visibleCountries.map((countryItem, cIdx) => (
                                  <React.Fragment key={countryItem.key}>
                                    {cIdx > 0 && (
                                      <InlineSep aria-hidden="true">
                                        ·
                                      </InlineSep>
                                    )}
                                    {onOpenCountryModal ? (
                                      <InlineTextBtn
                                        type="button"
                                        tabIndex={isRoving ? 0 : -1}
                                        title={`${countryItem.name} 국가 정보 보기`}
                                        onClick={(clickEvent) => {
                                          clickEvent.stopPropagation()
                                          onOpenCountryModal({
                                            id: countryItem.id,
                                            name: countryItem.name,
                                            kind: countryItem.kind,
                                          })
                                        }}
                                      >
                                        {countryItem.flagEmoji && (
                                          <span>{countryItem.flagEmoji} </span>
                                        )}
                                        <span>{countryItem.shortName}</span>
                                      </InlineTextBtn>
                                    ) : (
                                      <span>
                                        {countryItem.flagEmoji
                                          ? `${countryItem.flagEmoji} `
                                          : ''}
                                        {countryItem.shortName}
                                      </span>
                                    )}
                                  </React.Fragment>
                                ))}
                                {extraCountryCount > 0 && (
                                  <QuietCountSpan>
                                    외 {extraCountryCount}개국
                                  </QuietCountSpan>
                                )}
                              </InlineCluster>
                            )}

                            {visibleCountries.length > 0 &&
                              visibleFigures.length > 0 && (
                                <ClusterDivider aria-hidden="true">
                                  |
                                </ClusterDivider>
                              )}

                            {visibleFigures.length > 0 && (
                              <InlineCluster>
                                {visibleFigures.map((figure, fIdx) => (
                                  <React.Fragment key={figure.id}>
                                    {fIdx > 0 && (
                                      <InlineSep aria-hidden="true">
                                        ·
                                      </InlineSep>
                                    )}
                                    {figure.personId && onOpenPerson ? (
                                      <InlineTextBtn
                                        type="button"
                                        tabIndex={isRoving ? 0 : -1}
                                        title={
                                          figure.role
                                            ? `${figure.name} (${figure.role})`
                                            : figure.name
                                        }
                                        onClick={(clickEvent) => {
                                          clickEvent.stopPropagation()
                                          onOpenPerson(figure.personId!)
                                        }}
                                      >
                                        {figure.name}
                                      </InlineTextBtn>
                                    ) : (
                                      <span>{figure.name}</span>
                                    )}
                                  </React.Fragment>
                                ))}
                                {extraFigureCount > 0 && (
                                  <QuietCountSpan>
                                    외 {extraFigureCount}명
                                  </QuietCountSpan>
                                )}
                              </InlineCluster>
                            )}

                            {(visibleCountries.length > 0 ||
                              visibleFigures.length > 0) &&
                              (statsTokens.length > 0 ||
                                visibleKeywords.length > 0) && (
                                <ClusterDivider aria-hidden="true">
                                  |
                                </ClusterDivider>
                              )}

                            {/* 사건 중 숨진 인물 — 조화 + 인원, 이름·사인은 툴팁 */}
                            <DeathMark deaths={event.deathsAtEvent} />

                            {statsTokens.length > 0 && (
                              <InlineCluster>
                                {statsTokens.map((token, tIdx) => (
                                  <React.Fragment key={token}>
                                    {tIdx > 0 && (
                                      <InlineSep aria-hidden="true">
                                        ·
                                      </InlineSep>
                                    )}
                                    <QuietStatText>{token}</QuietStatText>
                                  </React.Fragment>
                                ))}
                              </InlineCluster>
                            )}

                            {visibleKeywords.length > 0 && (
                              <InlineCluster>
                                {visibleKeywords.map((kw) =>
                                  onFilterKeyword ? (
                                    <KeywordFilterBtn
                                      key={kw}
                                      type="button"
                                      tabIndex={isRoving ? 0 : -1}
                                      title={`'${kw}' 키워드로 검색`}
                                      onClick={(clickEvent) => {
                                        clickEvent.stopPropagation()
                                        onFilterKeyword(kw)
                                      }}
                                    >
                                      #{kw}
                                    </KeywordFilterBtn>
                                  ) : (
                                    <KeywordText key={kw}>#{kw}</KeywordText>
                                  ),
                                )}
                              </InlineCluster>
                            )}
                          </FooterInlineRow>
                        )}
                      </ArticleMainCol>

                      {thumbUrl && (
                        <ThumbBox $sub={isSubItem} aria-hidden="true">
                          <ThumbImg
                            src={thumbUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                          {imageCount > 1 && (
                            <ThumbCountBadge>
                              <FiImage size={9.5} />
                              <span>{imageCount}</span>
                            </ThumbCountBadge>
                          )}
                        </ThumbBox>
                      )}
                    </ArticleInner>
                  </ArticleCard>
                )
              })}
            </FeedList>

            {isLoadingMore && (
              <FooterStatusRow>
                <List.LoadingSpinner />
                <span>
                  {displayedCount > 0
                    ? `${displayedCount.toLocaleString()}건 표시 · 더 불러오는 중…`
                    : '더 불러오는 중…'}
                </span>
              </FooterStatusRow>
            )}

            {loadMoreFailed && !isLoadingMore && (
              <FooterStatusRow>
                <ErrorInlineSpan>
                  <FiAlertCircle size={14} aria-hidden="true" />
                  <span>일부 사건을 불러오지 못했습니다.</span>
                </ErrorInlineSpan>
                {onRetryLoadMore && (
                  <RetryBtn type="button" onClick={onRetryLoadMore}>
                    다시 시도
                  </RetryBtn>
                )}
              </FooterStatusRow>
            )}

            {!isLoadingMore && !hasMoreData && displayedCount > 0 && (
              <FooterStatusRow>
                <span>
                  총 {displayedCount.toLocaleString()}건 표시
                  {displayedRootCount > 0 &&
                    displayedRootCount !== displayedCount &&
                    ` (최상위 ${displayedRootCount.toLocaleString()}건)`}
                </span>
              </FooterStatusRow>
            )}
          </FeedColumn>
        </FeedScroller>
      )}
    </List.CatalogSection>
  )
}

const densityTokens = (density: ListDensity) => {
  if (density === 'compact') {
    return css`
      --feed-pad-y: 12px;
      --feed-title-size: 15px;
      --feed-excerpt-lines: 1;
      --feed-gap: 5px;
    `
  }
  if (density === 'roomy') {
    return css`
      --feed-pad-y: 20px;
      --feed-title-size: 17px;
      --feed-excerpt-lines: 3;
      --feed-gap: 9px;
    `
  }
  return css`
    --feed-pad-y: 16px;
    --feed-title-size: 16px;
    --feed-excerpt-lines: 2;
    --feed-gap: 6px;
  `
}

const FeedScroller = styled.div<{ $density: ListDensity }>`
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
  background: ${({ theme }) => theme.colors.background.primary};
  ${({ $density }) => densityTokens($density)}
`

/**
 * 읽기 최적 폭 컨테이너 — 대화면에서 텍스트와 우측 썸네일이 양 끝으로 찢어지지 않도록
 * 1000px 에디토리얼 컬럼 안에 모아 시선 이동 거리를 최소화한다.
 */
const FeedColumn = styled.div`
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  padding: 0 clamp(16px, 2.4vw, 32px);
`

const FeedContextCaption = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 14px 4px 10px;
  font-size: 12px;
  color: ${metaText};
`

const CaptionStatsSlot = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
`

const InlineSortGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

const CaptionControlsRight = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex-shrink: 0;
`

const InlineExpandAllBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: transparent;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  color: ${metaText};
  cursor: pointer;
  transition: color ${MOTION.fast} ease, background ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

const InlineSortBtn = styled.button<{ $active: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: none;
  /* 켜진 정렬은 옅은 면 알약 — 글자 굵기 차이만으로는 어느 것이 켜졌는지 잘 안 보였다 */
  background: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.055)') : 'transparent'};
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 650 : 450)};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : metaText};
  cursor: pointer;
  transition:
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

const FeedList = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
`

const DirectDetailLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 22px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 500;
  color: ${metaText};
  text-decoration: none;
  opacity: 0;
  transition:
    opacity ${MOTION.fast} ease,
    background ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  &:hover {
    opacity: 1;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  }

  &:focus-visible {
    opacity: 1;
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: -1px;
  }

  @media (max-width: 640px) {
    opacity: 0.85;
  }
`

const ArticleCard = styled.div<{
  $active: boolean
  $depth: number
  $dimmed: boolean
}>`
  content-visibility: auto;
  contain-intrinsic-size: auto 124px;
  /*
   * 줄 사이 가로선·하위 사건 왼쪽 세로선 대신 여백과 둥근 면으로 — 올리면 면이 생기고 줄끼리는 띄운다.
   * 하위 사건은 들여쓰기만(좌측 강조선 금지 규칙).
   */
  position: relative;
  margin: 0 -12px 0 ${({ $depth }) => Math.min($depth, 3) * 24 - 12}px;
  padding: ${({ $depth }) =>
    $depth > 0
      ? '10px 12px'
      : 'var(--feed-pad-y, 16px) 12px'};
  border-radius: 16px;

  /*
   * 게시글 경계 — 선을 다 걷어냈더니 글끼리 구분이 안 갔다. **최상위 글 사이에만** 옅은 구분선을 둔다.
   * 하위 글은 선 없이 부모에 붙어 한 묶음으로 읽힌다(들여쓰기 + 묶음 끝에서만 선).
   * 선은 박스 안쪽 맨 위(위·아래 글의 안쪽 여백 사이 한가운데)에 둔다 — content-visibility(페인트 봉쇄)가 박스 밖은 잘라서다.
   * 올린 글과 그 바로 아래 글의 선은 숨겨 둥근 호버 면과 겹치지 않게 한다.
   */
  &[aria-level='1']:not(:first-child)::before {
    content: '';
    position: absolute;
    top: 0;
    left: 12px;
    right: 12px;
    height: 1px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)'};
    pointer-events: none;
    transition: opacity ${MOTION.fast} ease;
  }
  &[aria-level='1']:hover::before,
  &:hover + &[aria-level='1']::before {
    opacity: 0;
  }
  background: ${({ $active, theme }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.62 : 1)};
  cursor: pointer;
  transition: background ${MOTION.fast} ease;

  &:hover {
    background: ${({ $active, theme }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};

    ${DirectDetailLink} {
      opacity: 1;
    }
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: -2px;

    ${DirectDetailLink} {
      opacity: 1;
    }
  }
`

const ArticleInner = styled.div<{ $sub: boolean }>`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ $sub }) => ($sub ? '14px' : '20px')};
  width: 100%;
`

const ArticleMainCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--feed-gap, 6px);
  flex: 1 1 auto;
  min-width: 0;
`

const EyebrowRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
`

const EyebrowLeft = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
  font-size: 12px;
  color: ${metaText};
`

const EyebrowRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
`

const DomainText = styled.span<{ $lightColor: string; $darkColor: string }>`
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme, $lightColor, $darkColor }) =>
    theme.mode === 'dark' ? $darkColor : $lightColor};
`

const DomainFilterBtn = styled.button<{
  $lightColor: string
  $darkColor: string
}>`
  appearance: none;
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme, $lightColor, $darkColor }) =>
    theme.mode === 'dark' ? $darkColor : $lightColor};
  cursor: pointer;
  transition: opacity ${MOTION.fast} ease;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 3px;
  }
`

const SubtypeSpan = styled.span`
  font-weight: 500;
  color: ${metaText};
`

const InlineSep = styled.span`
  color: ${metaText};
  opacity: 0.45;
  user-select: none;
`

const ClusterDivider = styled.span`
  color: ${metaText};
  opacity: 0.28;
  user-select: none;
`

/* 사건 날짜 — 코드 글꼴(모노) 대신 본문 글꼴의 고른 숫자 */
const PeriodSpan = styled.span`
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const DurationInline = styled.span`
  font-size: 11.5px;
  color: ${metaText};
`

const LocationSpan = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${metaText};
`

/* 등록일 — 읽을 때는 소음이라 줄에 올렸을 때만(사건 날짜와 나란히 서서 어느 것이 사건 날짜인지 헷갈렸다) */
const RegisteredSpan = styled.span`
  font-variant-numeric: tabular-nums;
  font-size: 11.5px;
  color: ${metaText};
  margin-right: 2px;
  opacity: 0;
  transition: opacity ${MOTION.fast} ease;

  ${ArticleCard}:hover &,
  ${ArticleCard}:focus-visible & {
    opacity: 1;
  }

  @media (max-width: 640px) {
    display: none;
  }
`

const ActionIconBtn = styled.button<{ $active: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ $active, theme }) =>
    $active ? ledgerAccent(theme.mode) : metaText};
  opacity: ${({ $active }) => ($active ? 1 : 0.48)};
  cursor: pointer;
  transition:
    opacity ${MOTION.fast} ease,
    background ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  svg {
    fill: ${({ $active }) => ($active ? 'currentColor' : 'none')};
  }

  ${ArticleCard}:hover & {
    opacity: 1;
  }

  &:hover {
    opacity: 1;
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
    color: ${({ $active, theme }) =>
      $active ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  }
`

const TitleBlock = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 8px;
  row-gap: 3px;
  min-width: 0;
`

const ParentBreadcrumb = styled.span`
  font-size: 12.5px;
  font-weight: 500;
  color: ${metaText};
`

const ArticleTitle = styled.h3<{ $sub: boolean }>`
  margin: 0;
  font-size: ${({ $sub }) =>
    $sub ? '14px' : 'var(--feed-title-size, 16px)'};
  font-weight: ${({ $sub }) => ($sub ? 600 : 700)};
  line-height: 1.4;
  letter-spacing: -0.018em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ArticleSubtitle = styled.span`
  font-size: 13px;
  font-weight: 400;
  color: ${metaText};
`

const SeriesInlineBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 6px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const ExcerptParagraph = styled.p<{ $sub: boolean }>`
  margin: 0;
  font-size: ${({ $sub }) => ($sub ? '12.5px' : '13.5px')};
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: ${({ $sub }) =>
    $sub ? 1 : 'var(--feed-excerpt-lines, 2)'};
  overflow: hidden;
`

const TocFallbackLine = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${metaText};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const SearchMark = styled.mark`
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(250, 204, 21, 0.28)'
      : 'rgba(250, 204, 21, 0.42)'};
  color: inherit;
  padding: 0 2px;
  border-radius: 3px;
`

const SubEventsLine = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 12px;
  color: ${metaText};
`

const SubToggleLink = styled.button<{ $expanded: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 4px;
  margin-left: -4px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: ${({ $expanded, theme }) =>
    $expanded ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  ${DIGIT_DISPLAY}
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  }
`

const PreviewChildrenInline = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
`

const InlineTextBtn = styled.button`
  appearance: none;
  display: inline;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12px;
  font-weight: 400;
  cursor: pointer;
  transition: color ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 3px;
  }
`

const ScopeDrillBtn = styled(InlineTextBtn)`
  color: ${metaText};
  font-weight: 500;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const FooterInlineRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  column-gap: 9px;
  row-gap: 4px;
  margin-top: 1px;
  font-size: 12px;
  color: ${metaText};
`

const InlineCluster = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
`

const QuietCountSpan = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11.5px;
  color: ${metaText};
`

const QuietStatText = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11.5px;
  color: ${metaText};
`

const KeywordText = styled.span`
  font-size: 11.5px;
  color: ${metaText};
`

const KeywordFilterBtn = styled.button`
  appearance: none;
  display: inline;
  padding: 0;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 11.5px;
  color: ${metaText};
  cursor: pointer;
  transition: color ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 3px;
  }
`

const ThumbBox = styled.div<{ $sub: boolean }>`
  position: relative;
  width: ${({ $sub }) => ($sub ? '88px' : '116px')};
  height: ${({ $sub }) => ($sub ? '62px' : '82px')};
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};

  @media (max-width: 640px) {
    width: 84px;
    height: 60px;
  }
`

const ThumbImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
`

const ThumbCountBadge = styled.span`
  ${DIGIT_DISPLAY}
  position: absolute;
  right: 5px;
  bottom: 5px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.66);
  color: #ffffff;
  font-size: 10.5px;
  font-weight: 600;
`

const FooterStatusRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px 0 36px;
  font-size: 12px;
  color: ${metaText};
`

const ErrorInlineSpan = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme }) => theme.colors.error};
`

const RetryBtn = styled.button`
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
`

const HintParagraph = styled.p`
  margin: 8px 0 0;
  font-size: 12px;
  color: ${metaText};
`

const EmptyChipsWrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 12px;
`

const EmptyChipBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const EmptyChipCount = styled.span`
  font-size: 11px;
  color: ${metaText};
`

const RecentFallbackBox = styled.div`
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
`

const RecentFallbackLabel = styled.div`
  font-size: 11.5px;
  font-weight: 600;
  color: ${metaText};
`

const RecentFallbackRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
`

const RecentFallbackBtn = styled.button`
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`
