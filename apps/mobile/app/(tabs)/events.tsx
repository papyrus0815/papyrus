import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  EventTimelineItem,
  isSameEventYear,
} from '@/src/entities/event/event-card'
import {
  EventListRow,
  EventRowDivider,
} from '@/src/entities/event/event-list-row'
import {
  countriesApi,
  eventsApi,
  historicalCountriesApi,
  qk,
} from '@/src/shared/api/endpoints'
import { useEventListPrefs } from '@/src/entities/event/event-list-prefs-store'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import {
  formatEventPeriod,
  getCenturyLabel,
  parseEventIsoDate,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useHideOnScroll } from '@/src/shared/lib/use-hide-on-scroll'
import { stripHtmlToPlain } from '@/src/shared/lib/text'
import { DialogHost, showDialog } from '@/src/shared/ui/dialog'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EntityPickerModal,
  type PickerOption,
} from '@/src/shared/ui/entity-picker-modal'
import {
  DomainBadge,
  EmptyState,
  ErrorState,
  FloatingCreateButton,
  LoadingState,
  RailTriggerButton,
  SearchBar,
} from '@/src/shared/ui/primitives'
import {
  CenturySheet,
  formatCenturyLabel,
} from '@/src/widgets/events-list/century-sheet'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import {
  DOMAIN_RECOMMENDED_TYPES,
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  EVENT_TYPE_LABELS,
  getDomainBarColor,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

function eventSortTimestamp(eventItem: EventItem): number | null {
  const parsed = parseEventIsoDate(eventItem.startDate)
  if (!parsed) return null
  const signedYear =
    parsed.era === 'BC' ? -Math.abs(parsed.year) : Math.abs(parsed.year)
  const monthPart = (parsed.month ?? 1) * 100
  const dayPart = parsed.day ?? 1
  return signedYear * 10000 + monthPart + dayPart
}

function getSignedCentury(eventItem: EventItem): number | null {
  const parsed = parseEventIsoDate(eventItem.startDate)
  if (!parsed || !parsed.year) return null
  const signedYear =
    parsed.era === 'BC' ? -Math.abs(parsed.year) : Math.abs(parsed.year)
  const century =
    signedYear < 0
      ? -(Math.floor((Math.abs(signedYear) - 1) / 100) + 1)
      : Math.floor((signedYear - 1) / 100) + 1
  return Math.abs(century) <= 21 ? century : null
}

export default function EventsTabScreen() {
  const { colors, scheme } = useTheme()
  const queryClient = useQueryClient()
  const insets = useSafeAreaInsets()

  // 보기·정렬·필터는 휴대폰에 남아 다음에 들어와도 그대로다
  const prefsReady = useEventListPrefs((state) => state.ready)
  const changePrefs = useEventListPrefs((state) => state.change)
  const clearFilters = useEventListPrefs((state) => state.clearFilters)
  const {
    viewMode,
    sortOrder,
    groupByCentury,
    domain: selectedDomain,
    subtype: selectedSubtype,
    century: selectedCentury,
    polity: selectedPolity,
    kind: kindFilter,
    includeSubEvents,
    onlyMissingDesc,
    onlyMissingCountry,
  } = useEventListPrefs((state) => state.prefs)
  const [searchText, setSearchText] = useState('')

  const [centurySheetOpen, setCenturySheetOpen] = useState(false)
  const { hidden: createHidden, onScroll: handleListScroll } = useHideOnScroll()
  const listRef = useRef<SectionList<EventItem>>(null)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [polityPickerOpen, setPolityPickerOpen] = useState(false)
  const [trashModalOpen, setTrashModalOpen] = useState(false)

  const filterParams = useMemo(
    () => ({
      offset: 0,
      limit: 'all' as const,
      includeSubEvents,
      countryId:
        selectedPolity && !selectedPolity.isHistorical
          ? selectedPolity.id
          : undefined,
      historicalCountryIds:
        selectedPolity && selectedPolity.isHistorical
          ? selectedPolity.id
          : undefined,
    }),
    [includeSubEvents, selectedPolity],
  )

  const eventsQuery = useQuery({
    queryKey: qk.events.list(filterParams),
    queryFn: () => eventsApi.getEvery(filterParams),
    enabled: prefsReady,
  })

  // 이름으로 찾을 때는 묶음 아래에 든 사건까지 모두 살핀다
  const isSearching = searchText.trim().length > 0
  const searchParams = useMemo(
    () => ({ ...filterParams, includeSubEvents: true }),
    [filterParams],
  )
  const searchPoolQuery = useQuery({
    queryKey: qk.events.list(searchParams),
    queryFn: () => eventsApi.getEvery(searchParams),
    enabled: prefsReady && isSearching,
  })
  const listedEvents = useMemo(() => {
    const listed = eventsQuery.data ?? []
    if (!isSearching || includeSubEvents || !searchPoolQuery.data) return listed
    // 낱낱이 받은 목록에는 하위 사건이 딸려 오지 않으므로, 묶음은 본래 것을 쓴다
    const listedById = new Map(listed.map((item) => [item.id, item]))
    return searchPoolQuery.data.map((item) => listedById.get(item.id) ?? item)
  }, [eventsQuery.data, searchPoolQuery.data, isSearching, includeSubEvents])

  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: polityPickerOpen,
  })

  const histCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
    enabled: polityPickerOpen,
  })

  const deletedQuery = useQuery({
    queryKey: qk.events.deleted(),
    queryFn: () => eventsApi.getDeleted(),
    enabled: trashModalOpen,
  })

  const restoreMutation = useMutation({
    mutationFn: (eventId: string) => eventsApi.restore(eventId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.deleted() })
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
    },
    onError: (err) => {
      haptics.error()
      showDialog('되살리지 못했어요', formatErrorMessage(err))
    },
  })

  const permanentDeleteMutation = useMutation({
    mutationFn: (eventId: string) => eventsApi.removePermanent(eventId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.deleted() })
      haptics.success()
    },
    onError: (err) => {
      haptics.error()
      showDialog('지우지 못했어요', formatErrorMessage(err))
    },
  })

  const polityOptions = useMemo<PickerOption[]>(() => {
    const modernOpts = (countriesQuery.data ?? []).map((country) => ({
      id: `modern:${country.id}`,
      label: country.name,
      emoji: country.flagEmoji ?? null,
      subtitle: country.capital ? `현대 국가 · 수도 ${country.capital}` : '현대 주권국',
    }))
    const histOpts = (histCountriesQuery.data ?? []).map((hist) => ({
      id: `hist:${hist.id}`,
      label: hist.name,
      subtitle: hist.enName ? `역사 국가 · ${hist.enName}` : '역사 정치체',
    }))
    return [...modernOpts, ...histOpts]
  }, [countriesQuery.data, histCountriesQuery.data])

  const domainCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const item of listedEvents) {
      counts[item.domain] = (counts[item.domain] ?? 0) + 1
    }
    return counts
  }, [listedEvents])

  const centuryBuckets = useMemo(() => {
    const bucketMap = new Map<number, number>()
    for (const item of listedEvents) {
      if (selectedDomain && item.domain !== selectedDomain) continue
      if (selectedSubtype && item.type !== selectedSubtype) continue
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) continue
      const century = getSignedCentury(item)
      if (century != null) {
        bucketMap.set(century, (bucketMap.get(century) ?? 0) + 1)
      }
    }
    return Array.from(bucketMap.entries())
      .sort((left, right) =>
        sortOrder === 'chrono_asc' ? left[0] - right[0] : right[0] - left[0],
      )
      .map(([century, count]) => ({ century, count }))
  }, [listedEvents, selectedDomain, selectedSubtype, kindFilter, sortOrder])

  const filteredAndSortedList = useMemo(() => {
    const raw = listedEvents
    const trimmedQ = searchText.trim().toLowerCase()

    const filtered = raw.filter((item) => {
      if (selectedDomain && item.domain !== selectedDomain) return false
      if (selectedSubtype && item.type !== selectedSubtype) return false
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) return false
      if (selectedCentury != null && getSignedCentury(item) !== selectedCentury) {
        return false
      }
      if (onlyMissingDesc && stripHtmlToPlain(item.description).trim().length > 0) {
        return false
      }
      if (
        onlyMissingCountry &&
        ((item.relatedCountries?.length ?? 0) > 0 ||
          (item.relatedHistoricalCountries?.length ?? 0) > 0)
      ) {
        return false
      }

      if (!trimmedQ) return true
      const inTitle = item.title.toLowerCase().includes(trimmedQ)
      const inSub = item.subtitle?.toLowerCase().includes(trimmedQ)
      const inOrig = item.originalTitle?.toLowerCase().includes(trimmedQ)
      const inLoc = item.location?.toLowerCase().includes(trimmedQ)
      const inDesc = stripHtmlToPlain(item.description)
        .toLowerCase()
        .includes(trimmedQ)
      const inKeywords = item.keywords?.some((kw) =>
        kw.toLowerCase().includes(trimmedQ),
      )
      const inSeries = item.seriesTitle?.toLowerCase().includes(trimmedQ)
      return Boolean(
        inTitle || inSub || inOrig || inLoc || inDesc || inKeywords || inSeries,
      )
    })

    return [...filtered].sort((left, right) => {
      if (sortOrder === 'title') {
        return left.title.localeCompare(right.title, 'ko')
      }
      if (sortOrder === 'recent') {
        return (right.createdAt ?? '').localeCompare(left.createdAt ?? '')
      }
      const tsLeft = eventSortTimestamp(left)
      const tsRight = eventSortTimestamp(right)
      if (tsLeft == null && tsRight == null) return 0
      if (tsLeft == null) return 1
      if (tsRight == null) return -1
      return sortOrder === 'chrono_asc' ? tsLeft - tsRight : tsRight - tsLeft
    })
  }, [
    listedEvents,
    selectedDomain,
    selectedSubtype,
    kindFilter,
    selectedCentury,
    onlyMissingDesc,
    onlyMissingCountry,
    searchText,
    sortOrder,
  ])

  const sections = useMemo(() => {
    if (selectedCentury != null) {
      return [
        { title: formatCenturyLabel(selectedCentury), data: filteredAndSortedList },
      ]
    }
    if (!groupByCentury) {
      return [{ title: '', data: filteredAndSortedList }]
    }
    const sectionMap = new Map<string, EventItem[]>()
    for (const eventItem of filteredAndSortedList) {
      const parsed = parseEventIsoDate(eventItem.startDate)
      const label = parsed
        ? getCenturyLabel(parsed.era, parsed.year)
        : '연대 미상'
      const bucket = sectionMap.get(label)
      if (bucket) bucket.push(eventItem)
      else sectionMap.set(label, [eventItem])
    }
    return Array.from(sectionMap.entries()).map(([title, data]) => ({
      title,
      data,
    }))
  }, [groupByCentury, selectedCentury, filteredAndSortedList])

  const recommendedSubtypes = useMemo(() => {
    if (!selectedDomain) return []
    return DOMAIN_RECOMMENDED_TYPES[selectedDomain] ?? []
  }, [selectedDomain])

  const extraFilterCount =
    (kindFilter !== 'ALL' ? 1 : 0) +
    (includeSubEvents ? 1 : 0) +
    (selectedPolity ? 1 : 0) +
    (onlyMissingDesc ? 1 : 0) +
    (onlyMissingCountry ? 1 : 0) +
    (sortOrder !== 'chrono_desc' ? 1 : 0)

  const hasAnyFilter =
    Boolean(selectedDomain) ||
    Boolean(selectedSubtype) ||
    selectedCentury != null ||
    extraFilterCount > 0 ||
    searchText.trim().length > 0

  // 조건을 바꾸면 새 목록을 맨 위에서부터 보여 준다 (숨었던 + 단추도 함께 돌아온다)
  useEffect(() => {
    listRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false })
  }, [
    viewMode,
    sortOrder,
    searchText,
    selectedDomain,
    selectedSubtype,
    selectedCentury,
    selectedPolity,
    kindFilter,
    includeSubEvents,
    onlyMissingDesc,
    onlyMissingCountry,
  ])

  const resetAllFilters = () => {
    haptics.selection()
    clearFilters()
    setSearchText('')
  }

  const renderFilterStrip = () => {
    const activeFilters = [
      selectedPolity
        ? {
            key: 'polity',
            label: selectedPolity.label,
            clear: () => changePrefs({ polity: null }),
          }
        : null,
      includeSubEvents
        ? {
            key: 'sub',
            label: '하위 사건 포함',
            clear: () => changePrefs({ includeSubEvents: false }),
          }
        : null,
      kindFilter !== 'ALL'
        ? {
            key: 'kind',
            label: kindFilter === 'COLLECTION' ? '묶음 사건' : '단일 사건',
            clear: () => changePrefs({ kind: 'ALL' }),
          }
        : null,
      onlyMissingDesc
        ? {
            key: 'desc',
            label: '개요 없음',
            clear: () => changePrefs({ onlyMissingDesc: false }),
          }
        : null,
      onlyMissingCountry
        ? {
            key: 'country',
            label: '참여국 없음',
            clear: () => changePrefs({ onlyMissingCountry: false }),
          }
        : null,
    ].filter((entry) => entry !== null)
    if (activeFilters.length === 0) return null

    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.eraStripScroll}
      >
        <Pressable
          onPress={resetAllFilters}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="필터 초기화"
          style={[styles.eraChip, { backgroundColor: colors.bg.subtle }]}
        >
          <Ionicons name="refresh" size={14} color={colors.text.secondary} />
        </Pressable>

        {activeFilters.map((entry) => (
          <Pressable
            key={entry.key}
            onPress={() => {
              haptics.selection()
              entry.clear()
            }}
            accessibilityRole="button"
            accessibilityLabel={`${entry.label} 필터 해제`}
            style={[styles.eraChip, { backgroundColor: colors.brand.primarySoft }]}
          >
            <Text
              style={[
                Typography.caption,
                { color: colors.brand.primary, fontWeight: '600' },
              ]}
            >
              {entry.label}
            </Text>
            <Ionicons name="close" size={13} color={colors.brand.primary} />
          </Pressable>
        ))}
      </ScrollView>
    )
  }

  // 시트가 완전히 닫힌 뒤에 다음 창을 연다 (iOS는 창 두 개를 동시에 띄우지 못함)
  const openAfterSheet = (openNext: () => void) => {
    haptics.selection()
    setFilterSheetOpen(false)
    setTimeout(openNext, 320)
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.header}>
        <View style={styles.headerBar}>
          <RailTriggerButton onPress={() => setDrawerOpen(true)} />
          <View style={styles.flex}>
            <Text
              style={[
                Typography.titleLg,
                { color: colors.text.primary, fontWeight: '800' },
              ]}
            >
              사건
            </Text>
            <Text
              style={[
                Typography.micro,
                { color: colors.text.muted, fontWeight: '500' },
              ]}
            >
              {eventsQuery.data
                ? `${filteredAndSortedList.length.toLocaleString()}건`
                : '–'}
              {selectedPolity ? ` · ${selectedPolity.label}` : ''}
            </Text>
          </View>

          {/* 카드 / 연표 뷰 스위치 */}
          <View
            style={[
              styles.viewSwitch,
              { backgroundColor: colors.bg.subtle },
            ]}
          >
            {(
              [
                { key: 'card', icon: 'list-outline', label: '카드' },
                { key: 'timeline', icon: 'git-commit-outline', label: '연표' },
              ] as const
            ).map((opt) => {
              const active = viewMode === opt.key
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    haptics.selection()
                    changePrefs({ viewMode: opt.key })
                  }}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={`${opt.label} 보기`}
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.viewSwitchBtn,
                    active && { backgroundColor: colors.bg.elevated },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={17}
                    color={active ? colors.brand.primary : colors.text.muted}
                  />
                </Pressable>
              )
            })}
          </View>

        </View>
      </View>

      <View style={styles.controlsWrap}>
        <View style={styles.searchWrap}>
          <SearchBar
            value={searchText}
            onChangeText={setSearchText}
            placeholder="이름, 장소, 낱말로 찾기"
            onPressFilter={() => setFilterSheetOpen(true)}
            filterCount={extraFilterCount}
          />
        </View>

        {/* 1단: 9대 분야 칩 (컬러 도트) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          <Pressable
            onPress={() => {
              haptics.selection()
              changePrefs({ domain: null, subtype: null })
            }}
            style={[
              styles.chip,
              {
                backgroundColor: !selectedDomain
                  ? colors.brand.primary
                  : colors.bg.elevated,
                borderColor: !selectedDomain
                  ? colors.brand.primary
                  : colors.border.default,
              },
            ]}
          >
            <Text
              style={[
                Typography.caption,
                {
                  color: !selectedDomain
                    ? colors.brand.onPrimary
                    : colors.text.secondary,
                  fontWeight: !selectedDomain ? '700' : '600',
                },
              ]}
            >
              전체
            </Text>
          </Pressable>

          {EVENT_DOMAIN_ORDER.map((domKey) => {
            const def = EVENT_DOMAINS[domKey]
            const barColor = getDomainBarColor(domKey, scheme)
            const active = selectedDomain === domKey
            const count = domainCounts[domKey] ?? 0
            return (
              <Pressable
                key={domKey}
                onPress={() => {
                  haptics.selection()
                  changePrefs({ domain: active ? null : domKey, subtype: null })
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active
                      ? scheme === 'dark'
                        ? def.darkBg
                        : def.lightBg
                      : colors.bg.elevated,
                    borderColor: active ? barColor : colors.border.default,
                  },
                ]}
              >
                <View style={[styles.domainDot, { backgroundColor: barColor }]} />
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: active ? colors.text.primary : colors.text.secondary,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {def.label}
                </Text>
                {count > 0 ? (
                  <Text style={[Typography.micro, { color: colors.text.muted }]}>
                    {count}
                  </Text>
                ) : null}
              </Pressable>
            )
          })}
        </ScrollView>

        {/* 2단: 세부 유형 필터 */}
        {selectedDomain && recommendedSubtypes.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.subChipsScroll}
          >
            {recommendedSubtypes.map((subtypeKey) => {
              const active = selectedSubtype === subtypeKey
              return (
                <Pressable
                  key={subtypeKey}
                  onPress={() => {
                    haptics.selection()
                    changePrefs({ subtype: active ? null : subtypeKey })
                  }}
                  style={[
                    styles.subtypeChip,
                    {
                      backgroundColor: active
                        ? colors.brand.primarySoft
                        : colors.bg.subtle,
                      borderColor: active
                        ? colors.brand.primaryBorder
                        : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      Typography.micro,
                      {
                        color: active
                          ? colors.brand.primary
                          : colors.text.secondary,
                      },
                    ]}
                  >
                    {EVENT_TYPE_LABELS[subtypeKey] ?? subtypeKey}
                  </Text>
                </Pressable>
              )
            })}
          </ScrollView>
        ) : null}
      </View>

      {!prefsReady || eventsQuery.isLoading ? (
        <LoadingState label="사건을 펼치고 있어요" />
      ) : eventsQuery.isError ? (
        <ErrorState
          error={eventsQuery.error}
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : (
        <SectionList
          ref={listRef}
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled
          scrollEventThrottle={32}
          onScroll={handleListScroll}
          ListHeaderComponent={renderFilterStrip()}
          ItemSeparatorComponent={
            viewMode === 'card'
              ? EventRowDivider
              : null
          }
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={eventsQuery.isRefetching}
              onRefresh={() => void eventsQuery.refetch()}
              tintColor={colors.brand.primary}
            />
          }
          renderSectionHeader={({ section }) =>
            section.title ? (
              <View
                style={[
                  styles.centuryHeaderRow,
                  { backgroundColor: colors.bg.canvas },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${section.title} ${section.data.length}건, 다른 시대 고르기`}
                  hitSlop={8}
                  onPress={() => {
                    haptics.selection()
                    setCenturySheetOpen(true)
                  }}
                  style={({ pressed }) => [
                    styles.centuryTitleBtn,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      Typography.titleLg,
                      { color: colors.text.primary, fontWeight: '700' },
                    ]}
                  >
                    {section.title}
                  </Text>
                  <Text style={[Typography.caption, { color: colors.text.muted }]}>
                    {section.data.length}건
                  </Text>
                  <Ionicons
                    name="chevron-down"
                    size={14}
                    color={colors.text.muted}
                  />
                </Pressable>
                {selectedCentury != null ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => {
                      haptics.selection()
                      changePrefs({ century: null })
                    }}
                  >
                    <Text
                      style={[Typography.titleSm, { color: colors.brand.primary }]}
                    >
                      모든 시대 보기
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              title={
                isSearching && searchPoolQuery.isLoading
                  ? '하위 사건까지 찾고 있어요'
                  : '찾는 사건이 없어요'
              }
              description={
                isSearching && searchPoolQuery.isLoading
                  ? '잠시만 기다려 주세요.'
                  : '필터 조건을 바꾸거나 새로운 사건을 기록해 보세요.'
              }
              actionLabel={hasAnyFilter ? '필터 초기화' : '새 사건 등록'}
              onAction={
                hasAnyFilter ? resetAllFilters : () => nav.toEventCreate()
              }
            />
          }
          renderItem={({ item, index, section }) =>
            viewMode === 'timeline' ? (
              <View
                style={[
                  styles.timelineRow,
                  { backgroundColor: colors.bg.elevated },
                ]}
              >
                <EventTimelineItem
                  event={item}
                  isFirst={index === 0}
                  isLast={index === section.data.length - 1}
                  showYear={!isSameEventYear(section.data[index - 1], item)}
                />
              </View>
            ) : (
              <EventListRow event={item} />
            )
          }
        />
      )}

      <FloatingCreateButton
        label="새 사건"
        iconOnly
        hidden={createHidden}
        onPress={() =>
          nav.toEventCreate(
            selectedPolity && !selectedPolity.isHistorical
              ? selectedPolity.id
              : undefined,
          )
        }
      />

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="events"
        onClose={() => setDrawerOpen(false)}
      />

      <CenturySheet
        visible={centurySheetOpen}
        buckets={centuryBuckets}
        selected={selectedCentury}
        onSelect={(century) => changePrefs({ century })}
        onClose={() => setCenturySheetOpen(false)}
      />

      <EntityPickerModal
        visible={polityPickerOpen}
        title="국가 · 역사정치체별 사건 보기"
        options={polityOptions}
        selectedId={
          selectedPolity
            ? `${selectedPolity.isHistorical ? 'hist' : 'modern'}:${selectedPolity.id}`
            : null
        }
        onSelect={(option) => {
          if (!option) {
            changePrefs({ polity: null })
            return
          }
          const [prefix, rawId] = option.id.split(':')
          changePrefs({
            polity: {
              id: rawId,
              label: option.label,
              isHistorical: prefix === 'hist',
            },
          })
        }}
        onClose={() => setPolityPickerOpen(false)}
        placeholder="국가명 또는 역사국가명 검색"
      />

      {/* 정렬 · 형태 · 기록 점검 바텀 시트 */}
      <Modal
        visible={filterSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterSheetOpen(false)}
      >
        <Pressable
          style={[styles.sheetOverlay, { backgroundColor: colors.bg.overlay }]}
          onPress={() => setFilterSheetOpen(false)}
        >
          <Pressable
            onPress={(evt) => evt.stopPropagation()}
            style={[
              styles.sheetBox,
              {
                paddingBottom: Math.max(insets.bottom, 12) + 10,
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.default,
              },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text
                style={[
                  Typography.titleLg,
                  { color: colors.text.primary, fontWeight: '800' },
                ]}
              >
                정렬 및 필터
              </Text>
              <Pressable onPress={resetAllFilters}>
                <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                  초기화
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => openAfterSheet(() => setPolityPickerOpen(true))}
              accessibilityRole="button"
              style={[styles.sheetRow, { backgroundColor: colors.bg.subtle }]}
            >
              <Ionicons
                name="flag-outline"
                size={17}
                color={
                  selectedPolity ? colors.brand.primary : colors.text.secondary
                }
              />
              <Text
                numberOfLines={1}
                style={[
                  Typography.titleMd,
                  styles.flex,
                  {
                    color: selectedPolity
                      ? colors.brand.primary
                      : colors.text.primary,
                  },
                ]}
              >
                {selectedPolity ? selectedPolity.label : '나라로 골라 보기'}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.text.muted}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => openAfterSheet(() => setCenturySheetOpen(true))}
              style={[styles.sheetRow, { backgroundColor: colors.bg.subtle }]}
            >
              <Ionicons
                name="hourglass-outline"
                size={17}
                color={
                  selectedCentury != null
                    ? colors.brand.primary
                    : colors.text.secondary
                }
              />
              <Text
                style={[
                  Typography.titleMd,
                  styles.flex,
                  {
                    color:
                      selectedCentury != null
                        ? colors.brand.primary
                        : colors.text.primary,
                  },
                ]}
              >
                {selectedCentury != null
                  ? formatCenturyLabel(selectedCentury)
                  : '시대로 골라 보기'}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.text.muted}
              />
            </Pressable>

            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              정렬 순서
            </Text>
            <View style={styles.optionWrap}>
              {(
                [
                  { key: 'chrono_desc', label: '연대 최신순' },
                  { key: 'chrono_asc', label: '연대 오래된순' },
                  { key: 'recent', label: '최근 등록순' },
                  { key: 'title', label: '제목 가나다순' },
                ] as const
              ).map((opt) => {
                const active = sortOrder === opt.key
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      haptics.selection()
                      changePrefs({ sortOrder: opt.key })
                    }}
                    style={[
                      styles.sheetChip,
                      {
                        backgroundColor: active
                          ? colors.brand.primarySoft
                          : colors.bg.subtle,
                        borderColor: active
                          ? colors.brand.primary
                          : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        Typography.caption,
                        {
                          color: active
                            ? colors.brand.primary
                            : colors.text.secondary,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              사건 구조
            </Text>
            <View style={styles.optionWrap}>
              {(
                [
                  { key: 'ALL', label: '전체' },
                  { key: 'SINGLE', label: '단일 사건만' },
                  { key: 'COLLECTION', label: '묶음 사건만' },
                ] as const
              ).map((opt) => {
                const active = kindFilter === opt.key
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      haptics.selection()
                      changePrefs({ kind: opt.key })
                    }}
                    style={[
                      styles.sheetChip,
                      {
                        backgroundColor: active
                          ? colors.brand.primarySoft
                          : colors.bg.subtle,
                        borderColor: active
                          ? colors.brand.primary
                          : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        Typography.caption,
                        {
                          color: active
                            ? colors.brand.primary
                            : colors.text.secondary,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              표시 및 기록 점검
            </Text>
            <View style={styles.optionWrap}>
              <Pressable
                onPress={() => {
                  haptics.selection()
                  changePrefs({ includeSubEvents: !includeSubEvents })
                }}
                accessibilityState={{ selected: includeSubEvents }}
                style={[
                  styles.sheetChip,
                  {
                    backgroundColor: includeSubEvents
                      ? colors.brand.primarySoft
                      : colors.bg.subtle,
                    borderColor: includeSubEvents
                      ? colors.brand.primary
                      : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: includeSubEvents
                        ? colors.brand.primary
                        : colors.text.secondary,
                      fontWeight: includeSubEvents ? '700' : '500',
                    },
                  ]}
                >
                  하위 사건까지 보기
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  haptics.selection()
                  changePrefs({ groupByCentury: !groupByCentury })
                }}
                style={[
                  styles.sheetChip,
                  {
                    backgroundColor: groupByCentury
                      ? colors.brand.primarySoft
                      : colors.bg.subtle,
                    borderColor: groupByCentury
                      ? colors.brand.primary
                      : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: groupByCentury
                        ? colors.brand.primary
                        : colors.text.secondary,
                    },
                  ]}
                >
                  세기별 그룹 표시
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.selection()
                  changePrefs({ onlyMissingDesc: !onlyMissingDesc })
                }}
                style={[
                  styles.sheetChip,
                  {
                    backgroundColor: onlyMissingDesc
                      ? colors.brand.goldSoft
                      : colors.bg.subtle,
                    borderColor: onlyMissingDesc
                      ? colors.brand.gold
                      : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: onlyMissingDesc
                        ? colors.brand.gold
                        : colors.text.secondary,
                    },
                  ]}
                >
                  개요 미작성만
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.selection()
                  changePrefs({ onlyMissingCountry: !onlyMissingCountry })
                }}
                style={[
                  styles.sheetChip,
                  {
                    backgroundColor: onlyMissingCountry
                      ? colors.brand.goldSoft
                      : colors.bg.subtle,
                    borderColor: onlyMissingCountry
                      ? colors.brand.gold
                      : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: onlyMissingCountry
                        ? colors.brand.gold
                        : colors.text.secondary,
                    },
                  ]}
                >
                  참여국 미연결만
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => openAfterSheet(() => setTrashModalOpen(true))}
              accessibilityRole="button"
              hitSlop={6}
              style={styles.trashLink}
            >
              <Ionicons
                name="trash-outline"
                size={15}
                color={colors.text.muted}
              />
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                휴지통 열기
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setFilterSheetOpen(false)}
              style={[
                styles.sheetApplyBtn,
                { backgroundColor: colors.brand.primary },
              ]}
            >
              <Text
                style={[
                  Typography.titleSm,
                  { color: colors.brand.onPrimary, fontWeight: '700' },
                ]}
              >
                {filteredAndSortedList.length.toLocaleString()}건 보기
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 휴지통 모달 */}
      <Modal
        visible={trashModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setTrashModalOpen(false)}
      >
        <DialogHost />
        <SafeAreaView
          style={[styles.root, { backgroundColor: colors.bg.canvas }]}
        >
          <View
            style={[
              styles.trashHeader,
              { borderBottomColor: colors.border.default },
            ]}
          >
            <Text
              style={[
                Typography.titleLg,
                { color: colors.text.primary, fontWeight: '800' },
              ]}
            >
              사건 휴지통
            </Text>
            <Pressable
              onPress={() => setTrashModalOpen(false)}
              style={[
                styles.closeCircle,
                { backgroundColor: colors.bg.subtle },
              ]}
            >
              <Ionicons name="close" size={18} color={colors.text.primary} />
            </Pressable>
          </View>

          {deletedQuery.isLoading ? (
            <LoadingState label="휴지통을 들여다보고 있어요" />
          ) : (
            <FlatList
              data={deletedQuery.data ?? []}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.trashListContent}
              ListEmptyComponent={
                <EmptyState
                  title="휴지통이 비어 있어요"
                  description="삭제된 사건이 있으면 이곳에서 복구할 수 있어요."
                />
              }
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.trashRow,
                    {
                      backgroundColor: colors.bg.elevated,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <DomainBadge domain={item.domain} compact />
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.text.primary, fontWeight: '700', marginTop: 4 },
                      ]}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[
                        Typography.micro,
                        { color: colors.text.muted, marginTop: 2 },
                      ]}
                    >
                      {formatEventPeriod(item)}
                    </Text>
                  </View>

                  <Pressable
                    disabled={restoreMutation.isPending}
                    onPress={() => restoreMutation.mutate(item.id)}
                    style={[
                      styles.restoreBtn,
                      { backgroundColor: colors.brand.primarySoft },
                    ]}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={13}
                      color={colors.brand.primary}
                    />
                    <Text
                      style={[
                        Typography.micro,
                        { color: colors.brand.primary },
                      ]}
                    >
                      복구
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={permanentDeleteMutation.isPending}
                    onPress={() => {
                      showDialog(
                        '역사에서 완전히 지울까요?',
                        `‘${item.title}’ — 휴지통에서도 사라져 되돌릴 수 없어요.`,
                        [
                          { text: '그냥 둘래요', style: 'cancel' },
                          {
                            text: '완전히 지우기',
                            style: 'destructive',
                            onPress: () =>
                              permanentDeleteMutation.mutate(item.id),
                          },
                        ],
                      )
                    }}
                    style={[
                      styles.permDeleteBtn,
                      { backgroundColor: colors.status.dangerSoft },
                    ]}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={14}
                      color={colors.status.danger}
                    />
                  </Pressable>
                </View>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    paddingHorizontal: Space.lg,
    paddingTop: 8,
    paddingBottom: 6,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  viewSwitch: {
    flexDirection: 'row',
    borderRadius: Radii.pill,
    padding: 3,
    gap: 2,
  },
  viewSwitchBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 32,
    borderRadius: Radii.pill,
  },
  controlsWrap: {
    paddingBottom: 8,
    gap: 8,
  },
  searchWrap: {
    paddingHorizontal: Space.lg,
  },
  chipsScroll: {
    gap: 6,
    paddingHorizontal: Space.lg,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  domainDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  subChipsScroll: {
    gap: 6,
    paddingHorizontal: Space.lg,
  },
  subtypeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  eraStripScroll: {
    gap: 6,
    alignItems: 'center',
    paddingHorizontal: Space.lg,
    paddingVertical: 2,
  },
  eraChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: Radii.pill,
  },
  listContent: {
    paddingBottom: 88,
  },
  centuryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    paddingBottom: 9,
    paddingHorizontal: Space.lg,
  },
  centuryTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timelineRow: {
    paddingRight: Space.lg,
    paddingLeft: Space.sm,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: Radii.md,
  },
  trashLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 4,
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBox: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderWidth: 1,
    padding: 22,
    gap: 13,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  sheetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  sheetApplyBtn: {
    marginTop: 6,
    height: 46,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trashHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  closeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trashListContent: {
    padding: Space.lg,
    gap: 10,
  },
  trashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  permDeleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
