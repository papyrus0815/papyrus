import React, { useMemo, useRef, useState } from 'react'
import {
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useRecentStore, useRecordVisit } from '@/src/entities/recent/recent-store'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import {
  formatEventDate,
  formatEventDuration,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { showDialog } from '@/src/shared/ui/dialog'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  DomainBadge,
  EmptyState,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { CausalFinder } from '@/src/widgets/event-detail/causal-finder'
import { ChildSuggestionsSheet } from '@/src/widgets/event-detail/child-suggestions-sheet'
import {
  type ActionItem,
  ActionSheet,
} from '@/src/shared/ui/action-sheet'
import { AddTiles } from '@/src/shared/ui/add-tiles'
import { AgenciesSection } from '@/src/widgets/event-detail/agencies-section'
import {
  AgencyPicker,
  AgencySheet,
  type AgencyTarget,
} from '@/src/widgets/event-detail/agency-sheet'
import { ContextTab } from '@/src/widgets/event-detail/context-tab'
import { DoctrineFinder } from '@/src/widgets/event-detail/doctrine-finder'
import { EventLinkPicker } from '@/src/widgets/event-detail/event-link-picker'
import {
  planEventMap,
  startsWithCityNames,
} from '@/src/widgets/event-detail/event-map.lib'
import { EventMapPreview } from '@/src/widgets/event-detail/event-map-preview'
import { EventMapViewer } from '@/src/widgets/event-detail/event-map-viewer'
import { GapFiller } from '@/src/widgets/event-detail/gap-filler'
import { NarrativeAiSheet } from '@/src/widgets/event-detail/narrative-ai-sheet'
import { NumberFinder } from '@/src/widgets/event-detail/number-finder'
import { OutcomeTab } from '@/src/widgets/event-detail/outcome-tab'
import {
  type ParentLink,
  ParentLinkSheet,
} from '@/src/widgets/event-detail/parent-link-sheet'
import { describeEventSpan } from '@/src/entities/event/event-span'
import {
  collectChildOutcomes,
  collectChildRelations,
} from '@/src/widgets/event-detail/from-children.lib'
import { PhaseFinder } from '@/src/widgets/event-detail/phase-finder'
import { SideFinder } from '@/src/widgets/event-detail/side-finder'
import { SiblingNav } from '@/src/widgets/event-detail/sibling-nav'
import { isDevelopmentSection } from '@/src/widgets/event-detail/split.lib'
import { SplitSheet } from '@/src/widgets/event-detail/split-sheet'
import { StoryTab } from '@/src/widgets/event-detail/story-tab'
import { TerritoryFinder } from '@/src/widgets/event-detail/territory-finder'
import { TimelineTab } from '@/src/widgets/event-detail/timeline-tab'
import { WeaponFinder } from '@/src/widgets/event-detail/weapon-finder'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { DetailTabs } from '@/src/shared/ui/detail-tabs'
import { TabPages } from '@/src/shared/ui/tab-pages'
import { CountryRow, PersonRow } from '@/src/widgets/event-detail/participant-rows'
import {
  collectCountries,
  DOCTRINE_FIELDS,
  groupBySide,
} from '@/src/widgets/event-detail/participants.lib'
import { SideCard } from '@/src/widgets/event-detail/side-card'
import { SideMatchup } from '@/src/widgets/event-detail/side-matchup'
import { signedYearOf } from '@/src/widgets/year/year.lib'
import { getEventMarkDomain, getDomainVisual, Radii, Space, Typography } from '@/src/shared/theme/tokens'

type DetailTab = 'story' | 'actors' | 'timeline' | 'outcome' | 'context'

const TABS: readonly DetailTab[] = ['story', 'actors', 'timeline', 'outcome', 'context']

type AiTool =
  | 'narrative'
  | 'gaps'
  | 'causes'
  | 'phases'
  | 'sides'
  | 'doctrine'
  | 'numbers'
  | 'territory'
  | 'weapons'

export default function EventDetailScreen() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>()
  const { colors } = useTheme()
  const { width: windowWidth } = useWindowDimensions()
  const queryClient = useQueryClient()

  const heroSlideWidth = Math.max(280, windowWidth - Space.lg * 2 - 2)

  const [activeTab, setActiveTab] = useState<DetailTab>(
    TABS.find((item) => item === tab) ?? 'story',
  )
  /** 밀어서 넘어가는 중인 탭 — 내용은 아직이지만 탭 표시는 먼저 옮긴다 */
  const [aimedTab, setAimedTab] = useState<DetailTab | null>(null)
  const [childFinderOpen, setChildFinderOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [placeOpen, setPlaceOpen] = useState(false)
  const [titleInHeader, setTitleInHeader] = useState(false)
  const scrollRef = useRef<ScrollView>(null)
  const scrollOffsetRef = useRef(0)
  const summaryHeightRef = useRef(0)
  const [previewImgIdx, setPreviewImgIdx] = useState<number | null>(null)

  const [mapOpen, setMapOpen] = useState(false)
  const [aiMenuOpen, setAiMenuOpen] = useState(false)
  const [aiTool, setAiTool] = useState<AiTool | null>(null)
  const [sideAiOpen, setSideAiOpen] = useState(false)
  const [parentPickerOpen, setParentPickerOpen] = useState(false)
  const [parentLink, setParentLink] = useState<ParentLink | null>(null)

  const [agencyPickerOpen, setAgencyPickerOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [agencyTarget, setAgencyTarget] = useState<AgencyTarget | null>(null)

  const eventQuery = useQuery({
    queryKey: qk.events.detail(id),
    queryFn: () => eventsApi.getById(id),
    enabled: Boolean(id),
  })

  const relationsQuery = useQuery({
    queryKey: qk.events.relations(id),
    queryFn: () => eventsApi.getRelations(id),
    enabled: Boolean(id),
  })

  const event = eventQuery.data
  const hasSides = (event?.sides?.length ?? 0) > 0
  const isCollectionOrHasChildren =
    event?.kind === 'COLLECTION' || (event?.childEvents?.length ?? 0) > 0

  const sideUnitsQuery = useQuery({
    queryKey: qk.events.sideUnits(id),
    queryFn: () => eventsApi.getSideUnits(id),
    enabled:
      Boolean(id) &&
      hasSides &&
      (activeTab === 'actors' || activeTab === 'outcome'),
  })

  const overviewQuery = useQuery({
    queryKey: qk.events.overview(id),
    queryFn: () => eventsApi.getOverview(id),
    enabled:
      Boolean(id) &&
      isCollectionOrHasChildren &&
      (activeTab === 'timeline' ||
        activeTab === 'outcome' ||
        activeTab === 'context'),
  })

  const observationsQuery = useQuery({
    queryKey: qk.events.observations(id),
    queryFn: () => eventsApi.getObservations(id),
    enabled: Boolean(id),
  })
  const departmentsQuery = useQuery({
    queryKey: qk.events.departments(id),
    queryFn: () => eventsApi.getDepartments(id),
    enabled: Boolean(id),
  })
  const territoriesQuery = useQuery({
    queryKey: qk.events.territories(id),
    queryFn: () => eventsApi.getTerritories(id),
    enabled: Boolean(id),
  })
  const sideWeaponsQuery = useQuery({
    queryKey: qk.events.sideWeapons(id),
    queryFn: () => eventsApi.getSideWeapons(id),
    enabled: Boolean(id) && hasSides,
  })
  const contextLinksQuery = useQuery({
    queryKey: qk.events.contextLinks(id),
    queryFn: () => eventsApi.getContextLinks(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('event', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)

  useRecordVisit(
    event
      ? {
          kind: 'event',
          id: event.id,
          title: event.title,
          subtitle: formatEventDate(event.startDate, event.startDatePrecision),
          domain: getEventMarkDomain(event.domain, event.type),
        }
      : null,
  )
  const forgetVisit = useRecentStore((state) => state.forget)

  const deleteMutation = useMutation({
    mutationFn: (withChildren: boolean) => eventsApi.remove(id, withChildren),
    onSuccess: async () => {
      removeBookmark('event', id)
      forgetVisit('event', id)
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      nav.back()
    },
    onError: (err) => {
      haptics.error()
      showDialog('사건을 옮기지 못했어요', formatErrorMessage(err))
    },
  })

  const promoteMutation = useMutation({
    mutationFn: async () => {
      if (!event) throw new Error('사건 정보가 없습니다.')
      return eventsApi.promoteToCollection(event.id, [])
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(id) })
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      showDialog(
        '이제 묶음 사건이에요',
        '이제 이 사건 아래에 하위 사건을 추가할 수 있어요.',
      )
    },
    onError: (err) => {
      haptics.error()
      showDialog('묶음 사건으로 바꾸지 못했어요', formatErrorMessage(err))
    },
  })

  const overviewStats = useMemo(() => {
    const ov = overviewQuery.data
    if (!ov) return null
    const allNodes = [ov.root, ...ov.descendants]
    const countrySet = new Set<string>()
    const personSet = new Set<string>()
    let unitTotal = 0
    let weaponTotal = 0

    for (const node of allNodes) {
      for (const country of node.countries ?? []) countrySet.add(country.key)
      for (const person of node.persons ?? []) personSet.add(person.personId)
      for (const side of node.sides ?? []) {
        unitTotal += side.deployedUnits?.length ?? 0
        weaponTotal += side.deployedWeapons?.length ?? 0
      }
    }
    return {
      descendantCount: ov.descendants.length,
      totalCountries: countrySet.size,
      totalPersons: personSet.size,
      unitTotal,
      weaponTotal,
    }
  }, [overviewQuery.data])

  const handleDeletePress = () => {
    if (!event) return
    const childCount = event.childEvents?.length ?? 0
    if (childCount > 0) {
      showDialog(
        '딸린 사건은 어떻게 할까요?',
        `이 사건 아래에 하위 사건 ${childCount}건이 있어요.`,
        [
          { text: '그냥 둘래요', style: 'cancel' },
          {
            text: '이 사건만 휴지통으로',
            onPress: () => deleteMutation.mutate(false),
          },
          {
            text: '하위 사건까지 휴지통으로',
            style: 'destructive',
            onPress: () => deleteMutation.mutate(true),
          },
        ],
      )
    } else {
      showDialog(
        '휴지통에 넣을까요?',
        `‘${event.title}’ — 마음이 바뀌면 휴지통에서 되살릴 수 있어요.`,
        [
          { text: '그냥 둘래요', style: 'cancel' },
          {
            text: '휴지통으로',
            style: 'destructive',
            onPress: () => deleteMutation.mutate(false),
          },
        ],
      )
    }
  }

  const openExternalMap = () => {
    if (!event) return
    // 좌표가 있으면 앱 안 지도가 열린다 — 여기는 이름밖에 모를 때
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        event.location || event.title,
      )}`,
    )
  }

  if (eventQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="사건 상세" onBack={() => nav.back()} />
        <LoadingState label="사건을 펼치고 있어요" />
      </SafeAreaView>
    )
  }

  if (eventQuery.isError || !event) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="사건 상세" onBack={() => nav.back()} />
        <ErrorState
          error={eventQuery.error}
          onRetry={() => void eventQuery.refetch()}
        />
      </SafeAreaView>
    )
  }

  const { period, latest: latestChildDate } = describeEventSpan(event)
  const domainVisual = getDomainVisual(event.domain)
  const duration = formatEventDuration(event)
  const startYear = signedYearOf(event.startDate)

  const galleryImages =
    event.eventImages && event.eventImages.length > 0
      ? [...event.eventImages]
          .sort((left, right) => {
            if (left.isPrimary !== right.isPrimary)
              return left.isPrimary ? -1 : 1
            return (left.order ?? 0) - (right.order ?? 0)
          })
          .map((img) => ({
            id: img.id,
            uri: resolveImageUrl(img.imageUrl),
            caption: img.caption ?? null,
            source: img.source ?? null,
          }))
          .filter(
            (
              img,
            ): img is {
              id: string
              uri: string
              caption: string | null
              source: string | null
            } => Boolean(img.uri),
          )
      : event.thumbnail && resolveImageUrl(event.thumbnail)
        ? [
            {
              id: 'thumb',
              uri: resolveImageUrl(event.thumbnail)!,
              caption: null,
              source: null,
            },
          ]
        : []

  const allCountries = collectCountries(event)

  const sides = [...(event.sides ?? [])].sort(
    (left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0),
  )
  const { sideMembers, looseCountries, loosePersons } = groupBySide(event, sides)
  const countrySwitches = event.countrySwitches ?? []
  const childCount = event.childEvents?.length ?? 0
  const relations = relationsQuery.data ?? []
  const observations = observationsQuery.data ?? []
  const territories = territoriesQuery.data ?? []
  const contextLinks = contextLinksQuery.data ?? []
  const weapons = sideWeaponsQuery.data ?? {}
  const agencyLinks = departmentsQuery.data ?? []

  const actorsTotalCount =
    allCountries.length +
    (event.relatedPersons?.length ?? 0) +
    sides.length +
    (event.politicalParties?.length ?? 0) +
    (event.organizations?.length ?? 0) +
    (event.cabinetEvents?.length ?? 0) +
    agencyLinks.length

  // 국면은 사건을 나눠 담는 칸이라 세지 않는다
  const timelineTotalCount = childCount + (event.extraChildren?.length ?? 0)

  const outcomeTotalCount =
    observations.length +
    territories.length +
    Object.values(weapons).reduce((total, rows) => total + rows.length, 0) +
    allCountries.filter(
      (country) => country.role === 'FOUNDED' || country.role === 'DISSOLVED',
    ).length +
    (event.accessions?.length ?? 0) +
    (event.politicalSystemsFounded?.length ?? 0) +
    (event.elections?.length ?? 0)

  const contextTotalCount =
    relations.length +
    contextLinks.length +
    (event.treaties?.length ?? 0) +
    (event.warDeclarations?.length ?? 0) +
    (event.warDeclarationsInWar?.length ?? 0)

  // 장소 칸에 설명까지 적힌 기록은 두 줄만 보이고 누르면 펼친다
  const isLongPlace =
    `${event.location ?? ''}${event.locationNote ?? ''}`.length > 60
  const hasCoordsOrLocation =
    Boolean(event.location) ||
    (Number.isFinite(Number(event.locationLatitude)) &&
      Number.isFinite(Number(event.locationLongitude)) &&
      Number(event.locationLatitude) !== 0)

  // 여러 곳에서 벌어진 묶음 사건의 지도는 차례를 따라가는 전개 탭에 둔다
  const mapPlan = planEventMap(event)
  const hasMap = mapPlan.spots.length > 0
  const showsPlaceMap = hasMap && !mapPlan.isJourney
  const openPlace = () => {
    if (!hasMap) {
      openExternalMap()
      return
    }
    haptics.selection()
    setMapOpen(true)
  }

  // 탭에 이미 적힌 수는 되풀이하지 않고, 하위 사건까지 합친 규모만 한 줄로
  const scaleParts = overviewStats && childCount > 0
    ? [
        overviewStats.descendantCount > (event.childEvents?.length ?? 0)
          ? `사건 ${overviewStats.descendantCount}`
          : null,
        overviewStats.totalCountries > 0
          ? `나라 ${overviewStats.totalCountries}`
          : null,
        overviewStats.totalPersons > 0
          ? `인물 ${overviewStats.totalPersons}`
          : null,
        overviewStats.unitTotal + overviewStats.weaponTotal > 0
          ? `부대·장비 ${overviewStats.unitTotal + overviewStats.weaponTotal}`
          : null,
      ].filter((part) => part !== null)
    : []
  const scaleLine =
    scaleParts.length > 0 ? `하위 사건까지 합쳐 ${scaleParts.join(' · ')}` : null

  // 탭을 바꿔도 화면이 튀지 않도록, 탭이 위에 붙어 있을 때만 그 자리에서 새 내용을 시작한다
  const showTab = (nextTab: DetailTab) => {
    setAimedTab(null)
    setActiveTab(nextTab)
    if (scrollOffsetRef.current > summaryHeightRef.current) {
      scrollRef.current?.scrollTo({ y: summaryHeightRef.current, animated: false })
    }
  }
  const selectTab = (nextTab: DetailTab) => {
    haptics.selection()
    showTab(nextTab)
  }

  const eventActions: ActionItem[] = [
    {
      key: 'edit',
      label: '수정',
      icon: 'create-outline',
      onPress: () => nav.toEventEdit(event.id),
    },
    {
      key: 'ai',
      label: 'AI에게 맡기기',
      icon: 'sparkles-outline',
      onPress: () => setAiMenuOpen(true),
    },
    {
      key: 'parent',
      label: event.parentEvent ? '다른 묶음으로 옮기기' : '묶음 사건에 넣기',
      icon: 'git-branch-outline',
      onPress: () => setParentPickerOpen(true),
    },
    ...(event.parentEvent
      ? [
          {
            key: 'reason',
            label: '묶인 까닭 적기 · 빼기',
            icon: 'chatbox-ellipses-outline' as const,
            onPress: () =>
              setParentLink({
                child: event,
                parent: event.parentEvent!,
                reason: event.parentLinkReason ?? '',
                linked: true,
              }),
          },
        ]
      : []),
    {
      key: 'share',
      label: '공유',
      icon: 'share-outline',
      onPress: () => {
        void Share.share({
          message: `${event.title}${period ? ` (${period})` : ''}${
            event.subtitle ? `\n${event.subtitle}` : ''
          }`,
        })
      },
    },
    {
      key: 'delete',
      label: '휴지통으로 이동',
      icon: 'trash-outline',
      danger: true,
      onPress: handleDeletePress,
    },
  ]

  // 편이 덜 나뉘었거나 승패가 비었을 때, 양쪽이 무엇을 노렸는지 비었을 때만 권한다
  const sideAiActions: ActionItem[] = [
    ...(sides.length === 0 ||
    looseCountries.length + loosePersons.length > 0 ||
    sides.some((side) => !side.outcome)
      ? [
          {
            key: 'sides',
            label: '편 나누고 승패 정리하기',
            icon: 'people-outline' as const,
            onPress: () => setAiTool('sides'),
          },
        ]
      : []),
    ...(sides.some((side) => DOCTRINE_FIELDS.some(({ field }) => !side[field]))
      ? [
          {
            key: 'doctrine',
            label: '양쪽의 목표와 전략 쓰기',
            icon: 'compass-outline' as const,
            onPress: () => setAiTool('doctrine'),
          },
        ]
      : []),
  ]

  const aiActions: ActionItem[] = [
    {
      key: 'narrative',
      label: '배경과 여파 써 달라고 하기',
      icon: 'create-outline',
      onPress: () => setAiTool('narrative'),
    },
    {
      key: 'gaps',
      label: '빈 곳 채우기',
      icon: 'color-fill-outline',
      onPress: () => setAiTool('gaps'),
    },
    {
      key: 'causes',
      label: '원인과 결과 찾기',
      icon: 'git-compare-outline',
      onPress: () => setAiTool('causes'),
    },
    ...(actorsTotalCount > 0 ? sideAiActions : []),
    {
      key: 'numbers',
      label: '병력과 피해 찾기',
      icon: 'stats-chart-outline',
      onPress: () => setAiTool('numbers'),
    },
    {
      key: 'territory',
      label: '넘어간 땅 찾기',
      icon: 'map-outline',
      onPress: () => setAiTool('territory'),
    },
    ...(sides.length > 0
      ? [
          {
            key: 'weapons',
            label: '쓰인 병기 찾기',
            icon: 'construct-outline' as const,
            onPress: () => setAiTool('weapons'),
          },
        ]
      : []),
    ...(event.kind === 'COLLECTION'
      ? [
          {
            key: 'children',
            label: '하위 사건 찾기',
            icon: 'git-branch-outline' as const,
            onPress: () => setChildFinderOpen(true),
          },
          {
            key: 'phases',
            label: '국면 나누기',
            icon: 'list-outline' as const,
            onPress: () => setAiTool('phases'),
          },
        ]
      : []),
  ]

  const askPromote = () => {
    if (event.eventSections?.some(isDevelopmentSection)) {
      setSplitOpen(true)
      return
    }
    showDialog(
      '묶음 사건으로 바꿀까요?',
      `‘${event.title}’ 아래에 하위 사건을 담을 수 있게 돼요.`,
      [
        { text: '다음에요', style: 'cancel' },
        { text: '바꾸기', onPress: () => promoteMutation.mutate() },
      ],
    )
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={titleInHeader ? event.title : ''}
        onBack={() => nav.back()}
        right={
          <>
            <HeaderIconButton
              icon={isSaved ? 'bookmark' : 'bookmark-outline'}
              active={isSaved}
              label="책갈피"
              onPress={() => {
                toggleBookmark({
                  kind: 'event',
                  id: event.id,
                  title: event.title,
                  subtitle: period,
                  badge: domainVisual.label,
                  domain: getEventMarkDomain(event.domain, event.type),
                  imageUrl: event.thumbnail,
                })
              }}
            />
            <HeaderIconButton
              icon="ellipsis-horizontal"
              label="더 보기"
              onPress={() => setActionsOpen(true)}
            />
          </>
        }
      />

      <ScrollView
        ref={scrollRef}
        // 탭 안에서 뜬 창의 단추가 자판이 떠 있어도 한 번에 눌리게
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
        stickyHeaderIndices={[1]}
        scrollEventThrottle={32}
        onScroll={(scrollEvent) => {
          const offsetY = scrollEvent.nativeEvent.contentOffset.y
          scrollOffsetRef.current = offsetY
          const nextVisible = offsetY > summaryHeightRef.current - 60
          if (nextVisible !== titleInHeader) setTitleInHeader(nextVisible)
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={eventQuery.isRefetching}
            onRefresh={() => {
              void eventQuery.refetch()
              void queryClient.invalidateQueries({ queryKey: qk.events.all })
            }}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View
          style={styles.summaryBlock}
          onLayout={(layoutEvent) => {
            summaryHeightRef.current = layoutEvent.nativeEvent.layout.height
          }}
        >
          {/* 상위 사건 */}
          {event.parentEvent || (event.extraParents?.length ?? 0) > 0 ? (
            <View style={styles.parentStack}>
              {event.parentEvent ? (
                <View
                  style={[styles.parentCard, { backgroundColor: colors.bg.subtle }]}
                >
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => nav.toEventDetail(event.parentEvent!.id)}
                    style={styles.parentBanner}
                  >
                    <Ionicons
                      name="git-branch-outline"
                      size={15}
                      color={colors.text.secondary}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        Typography.titleSm,
                        { color: colors.text.primary, flex: 1 },
                      ]}
                    >
                      {event.parentEvent.title}
                      {event.parentLinkReason ? (
                        <Text style={{ color: colors.text.muted, fontWeight: '400' }}>
                          {'  '}
                          {event.parentLinkReason}
                        </Text>
                      ) : null}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={14}
                      color={colors.text.muted}
                    />
                  </Pressable>
                  <SiblingNav event={event} />
                </View>
              ) : null}

              {(event.extraParents ?? []).map((extraParent) => (
                <Pressable
                  key={extraParent.id}
                  onPress={() => nav.toEventDetail(extraParent.id)}
                  style={[
                    styles.parentBanner,
                    { backgroundColor: colors.bg.subtle },
                  ]}
                >
                  <Ionicons
                    name="git-network-outline"
                    size={14}
                    color={colors.text.muted}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      Typography.caption,
                      { color: colors.text.secondary, flex: 1 },
                    ]}
                  >
                    {extraParent.title}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={colors.text.muted}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 정기 시리즈 이전 · 다음 회차 이동 스트립 */}
          {event.seriesContext ? (
            <View
              style={[
                styles.seriesCard,
                { backgroundColor: colors.bg.subtle },
              ]}
            >
              <View style={styles.seriesTop}>
                <View style={styles.inlineIconTitle}>
                  <Ionicons
                    name="repeat-outline"
                    size={14}
                    color={colors.brand.primary}
                  />
                  <Text
                    style={[
                      Typography.caption,
                      { color: colors.brand.primary, fontWeight: '700' },
                    ]}
                  >
                    {event.seriesContext.title}
                  </Text>
                </View>
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  {event.seriesContext.position} / {event.seriesContext.editionCount}회차
                </Text>
              </View>
              <View style={styles.seriesNavRow}>
                {event.seriesContext.prevEdition ? (
                  <Pressable
                    onPress={() =>
                      nav.toEventDetail(event.seriesContext!.prevEdition!.id)
                    }
                    style={[
                      styles.seriesNavBtn,
                      { backgroundColor: colors.bg.subtle },
                    ]}
                  >
                    <Ionicons
                      name="chevron-back"
                      size={13}
                      color={colors.text.secondary}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        Typography.micro,
                        { color: colors.text.secondary, flex: 1 },
                      ]}
                    >
                      {event.seriesContext.prevEdition.editionBadge ||
                        event.seriesContext.prevEdition.title}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.flex} />
                )}

                {event.seriesContext.nextEdition ? (
                  <Pressable
                    onPress={() =>
                      nav.toEventDetail(event.seriesContext!.nextEdition!.id)
                    }
                    style={[
                      styles.seriesNavBtn,
                      { backgroundColor: colors.bg.subtle, justifyContent: 'flex-end' },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        Typography.micro,
                        {
                          color: colors.text.secondary,
                          flex: 1,
                          textAlign: 'right',
                        },
                      ]}
                    >
                      {event.seriesContext.nextEdition.editionBadge ||
                        event.seriesContext.nextEdition.title}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={13}
                      color={colors.text.secondary}
                    />
                  </Pressable>
                ) : (
                  <View style={styles.flex} />
                )}
              </View>
            </View>
          ) : null}

          {/* 사건 이름 · 때 · 곳 */}
          <View style={styles.hero}>
            {galleryImages.length > 0 ? (
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                style={styles.galleryScroll}
              >
                {galleryImages.map((imgItem, idx) => (
                  <Pressable
                    key={imgItem.id}
                    onPress={() => setPreviewImgIdx(idx)}
                    style={{ width: heroSlideWidth, position: 'relative' }}
                  >
                    <Image
                      source={{ uri: imgItem.uri }}
                      style={styles.heroBanner}
                      contentFit="cover"
                      transition={200}
                    />
                    {galleryImages.length > 1 ? (
                      <View style={styles.galleryCountPill}>
                        <Text style={styles.galleryCountText}>
                          {idx + 1} / {galleryImages.length}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.heroBody}>
              <View style={styles.badgeRow}>
                <DomainBadge domain={event.domain} type={event.type} />
                {event.kind === 'COLLECTION' ? (
                  <View
                    style={[
                      styles.kindPill,
                      { backgroundColor: colors.bg.subtle },
                    ]}
                  >
                    <Ionicons
                      name="git-branch-outline"
                      size={11}
                      color={colors.text.secondary}
                    />
                    <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                      묶음 사건
                    </Text>
                  </View>
                ) : null}
              </View>

              <View>
                <Text style={[styles.heroTitle, { color: colors.text.primary }]}>
                  {keepWords(event.title)}
                </Text>

                {event.subtitle ? (
                  <Text
                    style={[
                      Typography.bodyLg,
                      { color: colors.text.secondary, marginTop: 4 },
                    ]}
                  >
                    {event.subtitle}
                  </Text>
                ) : null}

                {event.originalTitle ? (
                  <Text style={[Typography.caption, { color: colors.text.muted }]}>
                    {event.originalTitle}
                  </Text>
                ) : null}

              </View>

              <View style={styles.metaStack}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="그해에 있었던 일을 펼쳐 봅니다"
                  disabled={startYear === null}
                  hitSlop={6}
                  onPress={() => {
                    if (startYear === null) return
                    haptics.light()
                    nav.toYear(startYear)
                  }}
                  style={({ pressed }) => [styles.metaLine, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={17}
                    color={colors.text.muted}
                  />
                  <Text
                    style={[styles.metaText, { color: colors.text.primary }]}
                  >
                    {keepWords(period)}
                    {event.startDateOriginal ? ` (${event.startDateOriginal})` : ''}
                    {duration || latestChildDate ? (
                      <Text style={{ color: colors.text.muted }}>
                        {'  '}
                        {keepWords(duration ?? `최근 기록 ${latestChildDate}`)}
                      </Text>
                    ) : null}
                  </Text>
                  {startYear === null ? null : (
                    <Ionicons name="chevron-forward" size={14} color={colors.text.muted} />
                  )}
                </Pressable>

                {hasCoordsOrLocation ? (
                  <View style={styles.metaLine}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityHint={
                        isLongPlace ? '장소 설명을 펼치거나 접습니다' : '지도에서 봅니다'
                      }
                      onPress={
                        isLongPlace
                          ? () => {
                              haptics.selection()
                              setPlaceOpen((prev) => !prev)
                            }
                          : openPlace
                      }
                      style={({ pressed }) => [
                        styles.metaLine,
                        styles.flex,
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <Ionicons
                        name="location-outline"
                        size={17}
                        color={colors.text.muted}
                      />
                      <Text
                        numberOfLines={isLongPlace && !placeOpen ? 2 : undefined}
                        style={[styles.metaText, { color: colors.text.primary }]}
                      >
                        {keepWords(event.location || '지도에 표시된 곳')}
                        {event.locationNote ? (
                          <Text style={{ color: colors.text.muted }}>
                            {'  '}
                            {keepWords(event.locationNote)}
                          </Text>
                        ) : null}
                      </Text>
                    </Pressable>
                    {showsPlaceMap ? null : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={hasMap ? '지도에서 보기' : '지도 앱에서 보기'}
                        hitSlop={12}
                        onPress={openPlace}
                      >
                        <Ionicons
                          name="map-outline"
                          size={17}
                          color={colors.brand.primary}
                        />
                      </Pressable>
                    )}
                  </View>
                ) : null}
              </View>

              {showsPlaceMap ? (
                <EventMapPreview
                  plan={mapPlan}
                  height={124}
                  cityNames={startsWithCityNames(event)}
                  onOpen={() => setMapOpen(true)}
                />
              ) : null}
            </View>
          </View>

          <SideMatchup
            sideMembers={sideMembers}
            onPress={() => selectTab('actors')}
          />
        </View>

        {/* 위에 붙는 탭 — 안드로이드·iOS는 붙는 줄의 style을 덮어써서 한 겹 감싼다 */}
        <View>
          <DetailTabs
            tabs={[
              { key: 'story', label: '개요' },
              { key: 'actors', label: '참여', count: actorsTotalCount },
              { key: 'timeline', label: '전개', count: timelineTotalCount },
              { key: 'outcome', label: '결과', count: outcomeTotalCount },
              { key: 'context', label: '연관', count: contextTotalCount },
            ]}
            active={aimedTab ?? activeTab}
            onSelect={selectTab}
          />
        </View>

        <TabPages
          tabKeys={TABS}
          active={activeTab}
          onSelect={showTab}
          onAim={setAimedTab}
          hiddenAbove={() => scrollOffsetRef.current - summaryHeightRef.current}
        >
          {(shown) => (
            <>
              {shown === 'story' ? (
                <StoryTab event={event} onOpenAi={() => setAiMenuOpen(true)} />
              ) : null}

              {shown === 'actors' ? (
                <View style={styles.tabBodyStack}>
                  {actorsTotalCount === 0 ? (
                    <EmptyState
                      title="아직 아무도 없어요"
                      description="이 일에 얽힌 나라와 인물을 불러 모아 볼까요?"
                      actionLabel="불러 모으기"
                      onAction={() => nav.toEventEdit(event.id, 'participants')}
                    />
                  ) : null}

                  {sideMembers.map((members) => (
                    <SideCard
                      key={members.side.id}
                      members={members}
                      units={(sideUnitsQuery.data ?? []).filter(
                        (unitItem) => unitItem.sideId === members.side.id,
                      )}
                    />
                  ))}

                  {looseCountries.length > 0 || countrySwitches.length > 0 ? (
                    <DetailSection
                      title={sides.length > 0 ? '그 밖의 나라' : '참여 국가'}
                      count={looseCountries.length}
                    >
                      <View>
                        {looseCountries.map((country) => (
                          <CountryRow
                            key={`${country.isHistorical ? 'hc' : 'c'}-${country.id}`}
                            country={country}
                          />
                        ))}
                        {countrySwitches.map((sw, idx) => (
                          <View
                            key={`sw-${idx}`}
                            style={[
                              styles.participantRow,
                              { borderTopColor: colors.border.hairline },
                            ]}
                          >
                            <Ionicons
                              name="swap-horizontal-outline"
                              size={18}
                              color={colors.brand.gold}
                            />
                            <View style={styles.flex}>
                              <Text
                                style={[Typography.titleMd, { color: colors.text.primary }]}
                              >
                                {sw.flagEmoji ? `${sw.flagEmoji} ` : ''}
                                {sw.name} → {sw.sideName || '진영 전환'}
                              </Text>
                              {sw.joinReason ? (
                                <Text
                                  style={[Typography.bodySm, { color: colors.text.secondary }]}
                                >
                                  {sw.joinReason}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        ))}
                      </View>
                    </DetailSection>
                  ) : null}

                  {loosePersons.length > 0 ? (
                    <DetailSection
                      title={sides.length > 0 ? '그 밖의 인물' : '참여 인물'}
                      count={loosePersons.length}
                    >
                      <View>
                        {loosePersons.map((entry) => (
                          <PersonRow key={entry.id || entry.personId} entry={entry} />
                        ))}
                      </View>
                    </DetailSection>
                  ) : null}

                  {event.politicalParties && event.politicalParties.length > 0 ? (
                    <DetailSection
                      title="관련 정당"
                      count={event.politicalParties.length}
                    >
                      <View style={styles.listStack}>
                        {event.politicalParties.map((party) => (
                          <View
                            key={party.relationId}
                            style={[
                              styles.participantRow,
                              {
                                borderTopColor: colors.border.hairline,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.sideColorDot,
                                {
                                  backgroundColor:
                                    party.brandColor || colors.brand.primary,
                                },
                              ]}
                            />
                            <View style={styles.flex}>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {party.name}
                                {party.shortName ? ` (${party.shortName})` : ''}
                              </Text>
                              <Text
                                style={[Typography.micro, { color: colors.text.muted }]}
                              >
                                {[
                                  party.country?.name || party.historicalCountry?.name,
                                  party.ideology,
                                  party.role,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    </DetailSection>
                  ) : null}

                  {event.organizations && event.organizations.length > 0 ? (
                    <DetailSection
                      title="기구와 기업"
                      count={event.organizations.length}
                    >
                      <View style={styles.listStack}>
                        {event.organizations.map((org) => (
                          <View
                            key={org.relationId || org.organizationId}
                            style={[
                              styles.participantRow,
                              {
                                borderTopColor: colors.border.hairline,
                              },
                            ]}
                          >
                            <Ionicons
                              name="business-outline"
                              size={17}
                              color={colors.text.secondary}
                            />
                            <View style={styles.flex}>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {org.name}
                              </Text>
                              <Text
                                style={[Typography.micro, { color: colors.text.muted }]}
                              >
                                {org.role}
                                {org.latestStock?.price
                                  ? ` · 주가 ${org.latestStock.price} ${org.latestStock.currency ?? ''}`
                                  : ''}
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    </DetailSection>
                  ) : null}

                  <AgenciesSection
                    event={event}
                    links={agencyLinks}
                    onAdd={() => setAgencyPickerOpen(true)}
                    onEdit={(link) => setAgencyTarget({ kind: 'saved', link })}
                  />

                  <AddTiles
                    tiles={[
                      ...(actorsTotalCount > 0
                        ? [
                            {
                              key: 'people',
                              icon: 'person-add-outline' as const,
                              label: '나라와 인물',
                              hint: '진영을 나누고 누가 함께했는지 고쳐요',
                              onPress: () => nav.toEventEdit(event.id, 'participants'),
                            },
                          ]
                        : []),
                      ...(agencyLinks.length + (event.cabinetEvents?.length ?? 0) > 0
                        ? []
                        : [
                            {
                              key: 'agency',
                              icon: 'podium-outline' as const,
                              label: '기관',
                              hint: '명령을 내리고 받은 부처나 사령부를 적어요',
                              onPress: () => setAgencyPickerOpen(true),
                            },
                          ]),
                      ...(actorsTotalCount > 0 && sideAiActions.length > 0
                        ? [
                            {
                              key: 'ai',
                              icon: 'sparkles' as const,
                              label: 'AI에게 맡기기',
                              hint: '편을 나누고 승패와 전략을 정리해 줘요',
                              onPress: () =>
                                sideAiActions.length === 1
                                  ? sideAiActions[0].onPress()
                                  : setSideAiOpen(true),
                            },
                          ]
                        : []),
                    ]}
                  />
                  <ActionSheet
                    visible={sideAiOpen}
                    title="AI에게 맡기기"
                    actions={sideAiActions}
                    onClose={() => setSideAiOpen(false)}
                  />
                  {agencyPickerOpen ? (
                    <AgencyPicker
                      countries={allCountries}
                      onPick={setAgencyTarget}
                      onClose={() => setAgencyPickerOpen(false)}
                    />
                  ) : null}
                  {agencyTarget ? (
                    <AgencySheet
                      eventId={event.id}
                      countries={allCountries}
                      target={agencyTarget}
                      onClose={() => setAgencyTarget(null)}
                    />
                  ) : null}
                </View>
              ) : null}

              {shown === 'timeline' ? (
                <TimelineTab
                  event={event}
                  scaleLine={scaleLine}
                  mapPlan={mapPlan}
                  onOpenMap={() => setMapOpen(true)}
                  promoting={promoteMutation.isPending}
                  onPromote={askPromote}
                  onFindChildren={() => setChildFinderOpen(true)}
                  onSplitPhases={() => setAiTool('phases')}
                />
              ) : null}

              {shown === 'outcome' ? (
                <OutcomeTab
                  event={event}
                  sideMembers={sideMembers}
                  observations={observations}
                  territories={territories}
                  weapons={weapons}
                  sideUnits={sideUnitsQuery.data ?? []}
                  childOutcomes={collectChildOutcomes(overviewQuery.data, sideMembers)}
                  onAskAi={setAiTool}
                />
              ) : null}

              {shown === 'context' ? (
                <ContextTab
                  event={event}
                  relations={relations}
                  relationsLoading={relationsQuery.isLoading}
                  contextLinks={contextLinks}
                  childLinks={collectChildRelations(overviewQuery.data)}
                  onFindCauses={() => setAiTool('causes')}
                />
              ) : null}
            </>
          )}
        </TabPages>
      </ScrollView>

      <ChildSuggestionsSheet
        visible={childFinderOpen}
        event={event}
        onClose={() => setChildFinderOpen(false)}
        onRegistered={() =>
          queryClient.invalidateQueries({ queryKey: qk.events.all })
        }
      />

      <ActionSheet
        visible={actionsOpen}
        title={event.title}
        actions={eventActions}
        onClose={() => setActionsOpen(false)}
      />

      {/* 이미지 확대 뷰어 */}
      <Modal
        visible={previewImgIdx !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImgIdx(null)}
      >
        <Pressable
          style={styles.lightboxBackdrop}
          onPress={() => setPreviewImgIdx(null)}
        >
          {previewImgIdx !== null && galleryImages[previewImgIdx] ? (
            <View style={styles.lightboxBody}>
              <Image
                source={{ uri: galleryImages[previewImgIdx].uri }}
                style={styles.lightboxImage}
                contentFit="contain"
              />
              {galleryImages[previewImgIdx].caption ||
              galleryImages[previewImgIdx].source ? (
                <View style={styles.lightboxCaptionBox}>
                  {galleryImages[previewImgIdx].caption ? (
                    <Text style={styles.lightboxCaption}>
                      {galleryImages[previewImgIdx].caption}
                    </Text>
                  ) : null}
                  {galleryImages[previewImgIdx].source ? (
                    <Text style={styles.lightboxSource}>
                      출처: {galleryImages[previewImgIdx].source}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      </Modal>

      {mapOpen && hasMap ? (
        <EventMapViewer
          event={event}
          plan={mapPlan}
          onClose={() => setMapOpen(false)}
        />
      ) : null}

      <ActionSheet
        visible={aiMenuOpen}
        title="AI에게 맡기기"
        actions={aiActions}
        onClose={() => setAiMenuOpen(false)}
      />
      {aiTool === 'narrative' ? (
        <NarrativeAiSheet event={event} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'gaps' ? (
        <GapFiller event={event} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'phases' ? (
        <PhaseFinder event={event} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'sides' ? (
        <SideFinder event={event} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'doctrine' ? (
        <DoctrineFinder eventId={event.id} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'numbers' ? (
        <NumberFinder eventId={event.id} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'weapons' ? (
        <WeaponFinder eventId={event.id} onClose={() => setAiTool(null)} />
      ) : null}
      {aiTool === 'territory' ? (
        <TerritoryFinder
          eventId={event.id}
          territories={territories}
          onClose={() => setAiTool(null)}
        />
      ) : null}
      {aiTool === 'causes' ? (
        <CausalFinder event={event} onClose={() => setAiTool(null)} />
      ) : null}

      {splitOpen ? (
        <SplitSheet
          event={event}
          onClose={() => setSplitOpen(false)}
          onDone={(madeCount) => {
            setSplitOpen(false)
            // iOS는 아래 창이 다 내려간 뒤에야 다음 창을 띄운다
            setTimeout(
              () =>
                showDialog(
                  '이제 묶음 사건이에요',
                  madeCount > 0
                    ? `하위 사건 ${madeCount}건이 전개에 놓였어요.`
                    : '이제 이 사건 아래에 하위 사건을 추가할 수 있어요.',
                ),
              320,
            )
          }}
        />
      ) : null}
      {parentPickerOpen ? (
        <EventLinkPicker
          title="어느 묶음에 넣을까요"
          kind="COLLECTION"
          excludeIds={
            new Set([
              event.id,
              ...(event.parentEvent ? [event.parentEvent.id] : []),
              ...(event.childEvents ?? []).map((child) => child.id),
            ])
          }
          onPick={(candidate) =>
            setParentLink({
              child: event,
              parent: candidate,
              reason: '',
              linked: false,
              movingFrom: event.parentEvent?.title,
            })
          }
          onClose={() => setParentPickerOpen(false)}
        />
      ) : null}
      {parentLink ? (
        <ParentLinkSheet
          key={parentLink.parent.id}
          link={parentLink}
          onClose={() => setParentLink(null)}
        />
      ) : null}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    paddingBottom: 48,
  },
  summaryBlock: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.sm,
    gap: 14,
  },
  parentStack: {
    gap: 6,
  },
  parentCard: { borderRadius: Radii.sm },
  parentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: Radii.sm,
  },
  seriesCard: {
    borderRadius: Radii.lg,
    padding: 13,
    gap: 8,
  },
  seriesTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inlineIconTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  seriesNavRow: {
    flexDirection: 'row',
    gap: 8,
  },
  seriesNavBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  hero: {
    gap: 14,
  },
  galleryScroll: {
    width: '100%',
    borderRadius: Radii.lg,
  },
  heroBanner: {
    width: '100%',
    height: 204,
  },
  galleryCountPill: {
    position: 'absolute',
    right: 12,
    bottom: 10,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(20, 20, 22, 0.66)',
  },
  galleryCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  heroBody: {
    gap: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  kindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: Radii.pill,
  },
  heroTitle: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  metaStack: {
    gap: 8,
  },
  metaText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  tabBodyStack: {
    gap: 12,
  },
  listStack: {
    marginTop: -2,
  },
  sideColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    borderTopWidth: 1,
    paddingVertical: 12,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 12, 13, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  lightboxBody: {
    width: '100%',
    gap: 12,
  },
  lightboxImage: {
    width: '100%',
    height: 380,
    borderRadius: Radii.lg,
  },
  lightboxCaptionBox: {
    paddingHorizontal: 8,
    gap: 4,
  },
  lightboxCaption: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  lightboxSource: {
    color: '#B8B8BE',
    fontSize: 12,
    textAlign: 'center',
  },
})
