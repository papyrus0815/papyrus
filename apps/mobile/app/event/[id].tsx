import React, { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { EventTimelineItem } from '@/src/entities/event/event-card'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import type {
  EventRelationDirection,
  EventRelationItem,
  EventRelationType,
  EventSideView,
} from '@/src/shared/api/types'
import { formatEventPeriod, formatStructuredDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EntityPickerModal,
  type PickerOption,
} from '@/src/shared/ui/entity-picker-modal'
import {
  AvatarThumb,
  DomainBadge,
  EmptyState,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import {
  AiAssistHeaderButton,
  getPreferredAiModel,
} from '@/src/widgets/ai-assist/ai-form-assist'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import {
  getDomainBarColor,
  getDomainVisual,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

type DetailTab = 'story' | 'actors' | 'timeline' | 'context'

const COUNTRY_ROLE_LABELS: Record<string, string> = {
  INITIATOR: '주도국',
  TARGET: '대상국',
  PARTICIPANT: '참여국',
  ALLY: '동맹국',
  ADVERSARY: '적대국',
  MEDIATOR: '중재국',
  OBSERVER: '참관국',
  VICTIM: '피해국',
  BENEFICIARY: '수혜국',
  FOUNDED: '신설·건국',
  DISSOLVED: '소멸·해체',
  OTHER: '관련국',
}

const SIDE_OUTCOME_LABELS: Record<string, string> = {
  VICTORY: '승리',
  DEFEAT: '패배',
  STALEMATE: '무승부·교착',
  WITHDRAWAL: '철수',
  INCONCLUSIVE: '결론 없음',
}

const TREATY_LINK_LABELS: Record<string, string> = {
  SIGNING: '조약 체결',
  RATIFICATION: '비준·발효',
  VIOLATION: '파기·위반',
  RELATED: '관련 조약',
}

const RELATION_TYPE_META: Record<
  EventRelationType,
  {
    label: string
    outgoingLabel: string
    incomingLabel: string
    directional: boolean
  }
> = {
  LED_TO: {
    label: '인과·계기',
    outgoingLabel: '계기가 됨',
    incomingLabel: '원인이 됨',
    directional: true,
  },
  INFLUENCED: {
    label: '영향',
    outgoingLabel: '영향을 줌',
    incomingLabel: '영향을 받음',
    directional: true,
  },
  RESPONSE_TO: {
    label: '대응·반작용',
    outgoingLabel: '이에 대응함',
    incomingLabel: '대응을 부름',
    directional: true,
  },
  CONCURRENT: {
    label: '동시대 사건',
    outgoingLabel: '동시대 진행',
    incomingLabel: '동시대 진행',
    directional: false,
  },
  RELATED: {
    label: '연관 사건',
    outgoingLabel: '서로 연관',
    incomingLabel: '서로 연관',
    directional: false,
  },
}

function formatRelationDate(rel: EventRelationItem['event']): string {
  if (rel.startDate) {
    return formatEventPeriod({
      startDate: rel.startDate,
      startDatePrecision: rel.startDatePrecision,
    })
  }
  const structured = formatStructuredDate({
    era: rel.startEra,
    year: rel.startYear,
    month: rel.startMonth,
    day: rel.startDay,
    precision:
      (rel.startDatePrecision as 'year' | 'month' | 'day' | null) ?? 'year',
  })
  return structured || '연대 미상'
}

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors, scheme } = useTheme()
  const { width: windowWidth } = useWindowDimensions()
  const queryClient = useQueryClient()

  const heroSlideWidth = Math.max(280, windowWidth - Space.lg * 2 - 2)

  const [activeTab, setActiveTab] = useState<DetailTab>('story')
  const [expandedSideIds, setExpandedSideIds] = useState<Record<string, boolean>>(
    {},
  )
  const [previewImgIdx, setPreviewImgIdx] = useState<number | null>(null)

  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiTarget, setAiTarget] = useState<
    'narrative' | 'background' | 'aftermath'
  >('narrative')
  const [aiFocusPrompt, setAiFocusPrompt] = useState('')

  const [relPickerOpen, setRelPickerOpen] = useState(false)
  const [relConfigTarget, setRelConfigTarget] = useState<{
    id: string
    title: string
  } | null>(null)
  const [newRelType, setNewRelType] = useState<EventRelationType>('LED_TO')
  const [newRelDir, setNewRelDir] =
    useState<EventRelationDirection>('outgoing')
  const [newRelDesc, setNewRelDesc] = useState('')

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
    enabled: Boolean(id) && hasSides && activeTab === 'actors',
  })

  const overviewQuery = useQuery({
    queryKey: qk.events.overview(id),
    queryFn: () => eventsApi.getOverview(id),
    enabled:
      Boolean(id) && isCollectionOrHasChildren && activeTab === 'timeline',
  })

  const candidateEventsQuery = useQuery({
    queryKey: qk.events.list({ limit: 'all', includeSubEvents: true }),
    queryFn: () => eventsApi.getAll({ limit: 'all', includeSubEvents: true }),
    enabled: relPickerOpen,
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('event', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)

  const deleteMutation = useMutation({
    mutationFn: (withChildren: boolean) => eventsApi.remove(id, withChildren),
    onSuccess: async () => {
      removeBookmark('event', id)
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      nav.back()
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('삭제 실패', formatErrorMessage(err))
    },
  })

  const promoteMutation = useMutation({
    mutationFn: async () => {
      if (!event) throw new Error('사건 정보가 없습니다.')
      const existingSecs = (event.eventSections ?? []).map((sec) => ({
        sectionId: sec.id,
        to: 'child' as const,
        title: sec.title || undefined,
      }))
      return eventsApi.promoteToCollection(event.id, existingSecs)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(id) })
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      Alert.alert(
        '묶음 사건 전환 완료',
        '이제 이 사건 아래에 하위 사건을 추가할 수 있습니다.',
      )
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('전환 실패', formatErrorMessage(err))
    },
  })

  const createRelationMutation = useMutation({
    mutationFn: async () => {
      if (!relConfigTarget) throw new Error('연결할 사건을 선택해 주세요.')
      return eventsApi.createRelation(id, {
        relatedEventId: relConfigTarget.id,
        relationType: newRelType,
        direction: newRelDir,
        description: newRelDesc.trim() || null,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.relations(id) })
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(id) })
      haptics.success()
      setRelConfigTarget(null)
      setNewRelDesc('')
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('연관 사건 연결 실패', formatErrorMessage(err))
    },
  })

  const removeRelationMutation = useMutation({
    mutationFn: (relationId: string) => eventsApi.removeRelation(id, relationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.relations(id) })
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(id) })
      haptics.success()
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('연결 해제 실패', formatErrorMessage(err))
    },
  })

  const aiNarrativeMutation = useMutation({
    mutationFn: async () => {
      if (!eventQuery.data) throw new Error('사건 정보가 없습니다.')
      const currentEvent = eventQuery.data
      const preferredModel = await getPreferredAiModel()
      const generated = await aiApi.assistEventNarrative({
        eventId: currentEvent.id,
        targetKind: aiTarget,
        focusPrompt: aiFocusPrompt.trim() || undefined,
        preferredModel,
      })

      const leadPlain = stripHtmlToPlain(generated.leadSummaryHtml)
      if (aiTarget === 'background') {
        const merged = [
          leadPlain,
          ...generated.sections.map(
            (sec) => `${sec.title}\n${stripHtmlToPlain(sec.contentHtml)}`,
          ),
        ]
          .filter(Boolean)
          .join('\n\n')
        return eventsApi.update(currentEvent.id, { background: merged })
      }
      if (aiTarget === 'aftermath') {
        const merged = [
          leadPlain,
          ...generated.sections.map(
            (sec) => `${sec.title}\n${stripHtmlToPlain(sec.contentHtml)}`,
          ),
        ]
          .filter(Boolean)
          .join('\n\n')
        return eventsApi.update(currentEvent.id, { aftermath: merged })
      }

      const existingSections = (currentEvent.eventSections ?? []).map(
        (sec, idx) => ({
          id: sec.id,
          title: sec.title,
          content: sec.content,
          order: idx,
        }),
      )
      const appendedSections = [
        ...existingSections,
        ...generated.sections.map((sec, idx) => ({
          title: sec.title,
          content: sec.contentHtml || stripHtmlToPlain(sec.contentHtml),
          order: existingSections.length + idx,
        })),
      ]
      return eventsApi.update(currentEvent.id, {
        description: currentEvent.description || leadPlain || undefined,
        eventSections: appendedSections,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(id) })
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      setAiModalOpen(false)
      setAiFocusPrompt('')
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('AI 서술 보강 실패', formatErrorMessage(err))
    },
  })

  const relationPickerOptions = useMemo<PickerOption[]>(() => {
    const existingIds = new Set(
      (relationsQuery.data ?? []).map((rel) => rel.event.id),
    )
    existingIds.add(id)
    return (candidateEventsQuery.data ?? [])
      .filter((cand) => !existingIds.has(cand.id))
      .map((cand) => ({
        id: cand.id,
        label: cand.title,
        subtitle: `${formatEventPeriod(cand)} · ${getDomainVisual(cand.domain).label}`,
      }))
  }, [candidateEventsQuery.data, relationsQuery.data, id])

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
      Alert.alert(
        '사건 휴지통 이동',
        `이 사건에는 하위 사건 ${childCount}건이 있습니다. 어떻게 삭제할까요?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '이 사건만 휴지통으로',
            onPress: () => deleteMutation.mutate(false),
          },
          {
            text: '하위 사건까지 함께 삭제',
            style: 'destructive',
            onPress: () => deleteMutation.mutate(true),
          },
        ],
      )
    } else {
      Alert.alert(
        '사건 휴지통 이동',
        `'${event.title}' 사건을 휴지통으로 이동하시겠습니까?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '이동',
            style: 'destructive',
            onPress: () => deleteMutation.mutate(false),
          },
        ],
      )
    }
  }

  const openExternalMap = () => {
    if (!event) return
    const lat = Number(event.locationLatitude)
    const lng = Number(event.locationLongitude)
    const hasCoords =
      Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)
    const label = encodeURIComponent(event.location || event.title)
    const url = hasCoords
      ? Platform.select({
          ios: `http://maps.apple.com/?ll=${lat},${lng}&q=${label}`,
          default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
        })
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          event.location || event.title,
        )}`
    if (url) {
      void Linking.openURL(url)
    }
  }

  if (eventQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="사건 상세" onBack={() => nav.back()} />
        <LoadingState label="사건 기록을 불러오는 중…" />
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

  const period = formatEventPeriod(event)
  const domainVisual = getDomainVisual(event.domain)
  const domainAccent = getDomainBarColor(event.domain, scheme)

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

  const allCountries = [
    ...(event.relatedCountries ?? []).map((country) => ({
      id: country.id,
      name: country.name,
      emoji: country.flagEmoji ?? null,
      role: country.role,
      roleDescription: country.roleDescription,
      sideName: country.sideName,
      joinReason: country.joinReason,
      withdrawReason: country.withdrawReason,
      existenceWarning: null as string | null,
      isHistorical: false,
    })),
    ...(event.relatedHistoricalCountries ?? []).map((histCountry) => ({
      id: histCountry.id,
      name: histCountry.name,
      emoji: null,
      role: histCountry.role,
      roleDescription: histCountry.roleDescription,
      sideName: histCountry.sideName,
      joinReason: histCountry.joinReason,
      withdrawReason: histCountry.withdrawReason,
      existenceWarning: histCountry.existenceWarning ?? null,
      isHistorical: true,
    })),
  ]

  const sections = [...(event.eventSections ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  )
  const sides = [...(event.sides ?? [])].sort(
    (left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0),
  )
  const phases = [...(event.phases ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  )
  const childEvents = event.childEvents ?? []
  const extraChildren = event.extraChildren ?? []
  const relations = relationsQuery.data ?? []

  const incomingRelations = relations.filter(
    (rel) =>
      RELATION_TYPE_META[rel.relationType]?.directional &&
      rel.direction === 'incoming',
  )
  const outgoingRelations = relations.filter(
    (rel) =>
      RELATION_TYPE_META[rel.relationType]?.directional &&
      rel.direction === 'outgoing',
  )
  const peerRelations = relations.filter(
    (rel) => !RELATION_TYPE_META[rel.relationType]?.directional,
  )

  const allWarDecls = [
    ...(event.warDeclarations ?? []),
    ...(event.warDeclarationsInWar ?? []),
  ]

  const actorsTotalCount =
    allCountries.length +
    (event.relatedPersons?.length ?? 0) +
    sides.length +
    (event.politicalParties?.length ?? 0) +
    (event.organizations?.length ?? 0)

  const timelineTotalCount =
    childEvents.length + extraChildren.length + phases.length

  const contextTotalCount =
    relations.length +
    (event.treaties?.length ?? 0) +
    allWarDecls.length +
    (event.accessions?.length ?? 0) +
    (event.politicalSystemsFounded?.length ?? 0) +
    (event.elections?.length ?? 0)

  const hasCoordsOrLocation =
    Boolean(event.location) ||
    (Number.isFinite(Number(event.locationLatitude)) &&
      Number.isFinite(Number(event.locationLongitude)) &&
      Number(event.locationLatitude) !== 0)

  const renderSideCard = (side: EventSideView) => {
    const outcomeLabel = side.outcome
      ? (SIDE_OUTCOME_LABELS[side.outcome] ?? side.outcome)
      : null
    const sideUnits = (sideUnitsQuery.data ?? []).filter(
      (unitItem) => unitItem.sideId === side.id,
    )
    const hasStrategyNotes = Boolean(
      side.objective ||
        side.strategy ||
        side.tactics ||
        side.intelligence ||
        side.logistics,
    )
    const isExpanded = Boolean(expandedSideIds[side.id])

    return (
      <View
        key={side.id}
        style={[
          styles.sideCard,
          {
            backgroundColor: colors.bg.elevated,
            borderColor: colors.border.default,
          },
        ]}
      >
        <View style={styles.sideHeader}>
          <View style={styles.sideTitleRow}>
            <View
              style={[
                styles.sideColorDot,
                { backgroundColor: side.color || colors.brand.primary },
              ]}
            />
            <Text
              style={[
                Typography.titleMd,
                { color: colors.text.primary, fontWeight: '800', flexShrink: 1 },
              ]}
            >
              {side.name}
            </Text>
          </View>

          {outcomeLabel ? (
            <View
              style={[
                styles.outcomePill,
                {
                  backgroundColor:
                    side.outcome === 'VICTORY'
                      ? colors.brand.goldSoft
                      : colors.bg.subtle,
                },
              ]}
            >
              <Text
                style={[
                  Typography.micro,
                  {
                    color:
                      side.outcome === 'VICTORY'
                        ? colors.brand.gold
                        : colors.text.secondary,
                  },
                ]}
              >
                {outcomeLabel}
              </Text>
            </View>
          ) : null}
        </View>

        {side.outcomeNote ? (
          <Text style={[Typography.caption, { color: colors.text.accent }]}>
            {side.outcomeNote}
          </Text>
        ) : null}

        {side.description ? (
          <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
            {side.description}
          </Text>
        ) : null}

        {side.participants.length > 0 ? (
          <View style={styles.sideMemberWrap}>
            {side.participants.map((member) => (
              <Pressable
                key={member.participantId}
                onPress={() => {
                  if (member.historicalCountryId) {
                    nav.toHistoricalCountryDetail(member.historicalCountryId)
                  } else if (member.countryId) {
                    nav.toCountryDetail(member.countryId)
                  }
                }}
                style={[
                  styles.sideMemberChip,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.hairline,
                  },
                ]}
              >
                <Ionicons
                  name="flag-outline"
                  size={11}
                  color={colors.text.secondary}
                />
                <Text style={[Typography.micro, { color: colors.text.primary }]}>
                  {member.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {side.persons.length > 0 ? (
          <View style={styles.sideMemberWrap}>
            {side.persons.map((personRef) => (
              <Pressable
                key={personRef.personEventId}
                onPress={() => nav.toPersonDetail(personRef.personId)}
                style={[
                  styles.sideMemberChip,
                  {
                    backgroundColor: colors.brand.primarySoft,
                    borderColor: colors.brand.primaryBorder,
                  },
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={11}
                  color={colors.brand.primary}
                />
                <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                  {[personRef.surname, personRef.name].filter(Boolean).join(' ')}
                  {personRef.role ? ` · ${personRef.role}` : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {sideUnits.length > 0 ? (
          <View
            style={[
              styles.unitsBox,
              {
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.hairline,
              },
            ]}
          >
            <View style={styles.inlineIconTitle}>
              <Ionicons
                name="shield-outline"
                size={12}
                color={colors.text.muted}
              />
              <Text style={[Typography.micro, { color: colors.text.muted }]}>
                투입 군사부대 ({sideUnits.length})
              </Text>
            </View>
            {sideUnits.map((sideUnit) => (
              <View key={sideUnit.id} style={styles.unitLine}>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.primary, fontWeight: '700' },
                  ]}
                >
                  {sideUnit.unit.name}
                  {sideUnit.commander ? ` · ${sideUnit.commander.name}` : ''}
                </Text>
                {sideUnit.metrics.length > 0 ? (
                  <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                    {sideUnit.metrics
                      .map(
                        (metric) =>
                          `${metric.metricName} ${metric.approx ? '약 ' : ''}${metric.value?.toLocaleString() ?? ''}${metric.unit ?? ''}`,
                      )
                      .join(' · ')}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {hasStrategyNotes ? (
          <View>
            <Pressable
              onPress={() => {
                haptics.selection()
                setExpandedSideIds((prev) => ({
                  ...prev,
                  [side.id]: !prev[side.id],
                }))
              }}
              style={styles.strategyToggle}
            >
              <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                {isExpanded ? '작전 · 전략 분석 접기' : '작전 · 전략 · 보급 분석 보기'}
              </Text>
              <Ionicons
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={12}
                color={colors.brand.primary}
              />
            </Pressable>

            {isExpanded ? (
              <View
                style={[
                  styles.strategyDrawer,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                {[
                  { label: '목표', text: side.objective },
                  { label: '전략', text: side.strategy },
                  { label: '전술', text: side.tactics },
                  { label: '첩보', text: side.intelligence },
                  { label: '보급', text: side.logistics },
                ]
                  .filter((row) => Boolean(row.text))
                  .map((row) => (
                    <View key={row.label} style={styles.strategyRow}>
                      <Text
                        style={[
                          Typography.micro,
                          { color: colors.brand.primary },
                        ]}
                      >
                        {row.label}
                      </Text>
                      <Text
                        style={[
                          Typography.bodySm,
                          { color: colors.text.secondary },
                        ]}
                      >
                        {row.text}
                      </Text>
                    </View>
                  ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    )
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="사건 기록"
        subtitle={period}
        onBack={() => nav.back()}
        right={
          <>
            <AiAssistHeaderButton
              active={aiModalOpen}
              loading={aiNarrativeMutation.isPending}
              label="AI 보강"
              onPress={() => setAiModalOpen(true)}
            />
            <HeaderIconButton
              icon="share-outline"
              label="공유"
              onPress={() => {
                void Share.share({
                  message: `${event.title}${period ? ` (${period})` : ''}${
                    event.subtitle ? `\n${event.subtitle}` : ''
                  }`,
                })
              }}
            />
            <HeaderIconButton
              icon={isSaved ? 'bookmark' : 'bookmark-outline'}
              active={isSaved}
              label="북마크"
              onPress={() => {
                toggleBookmark({
                  kind: 'event',
                  id: event.id,
                  title: event.title,
                  subtitle: period,
                  badge: domainVisual.label,
                  imageUrl: event.thumbnail,
                })
              }}
            />
            <HeaderIconButton
              icon="create-outline"
              label="사건 수정"
              onPress={() => nav.toEventEdit(event.id)}
            />
            <HeaderIconButton
              icon="trash-outline"
              danger
              label="사건 삭제"
              onPress={handleDeletePress}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={eventQuery.isRefetching}
            onRefresh={() => {
              void eventQuery.refetch()
              void relationsQuery.refetch()
            }}
            tintColor={colors.brand.primary}
          />
        }
      >
        {/* 상위 사건 브레드크럼 */}
        {event.parentEvent || (event.extraParents?.length ?? 0) > 0 ? (
          <View style={styles.parentStack}>
            {event.parentEvent ? (
              <Pressable
                onPress={() => nav.toEventDetail(event.parentEvent!.id)}
                style={[
                  styles.parentBanner,
                  {
                    backgroundColor: colors.brand.primarySoft,
                    borderColor: colors.brand.primaryBorder,
                  },
                ]}
              >
                <Ionicons
                  name="return-up-back-outline"
                  size={15}
                  color={colors.brand.primary}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.caption,
                    { color: colors.brand.primary, fontWeight: '700', flex: 1 },
                  ]}
                >
                  상위 사건: {event.parentEvent.title}
                  {event.parentLinkReason ? ` (${event.parentLinkReason})` : ''}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color={colors.brand.primary}
                />
              </Pressable>
            ) : null}

            {(event.extraParents ?? []).map((extraParent) => (
              <Pressable
                key={extraParent.id}
                onPress={() => nav.toEventDetail(extraParent.id)}
                style={[
                  styles.parentBanner,
                  {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                  },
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
                  소속 맥락: {extraParent.title}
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
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.default,
              },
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

        {/* 히어로 카드 */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.default,
            },
          ]}
        >
          <LinearGradient
            colors={[
              scheme === 'dark' ? domainVisual.darkBg : domainVisual.lightBg,
              'transparent',
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.heroAmbientBand}
            pointerEvents="none"
          />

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

            <Text style={[styles.heroTitle, { color: colors.text.primary }]}>
              {event.title}
            </Text>

            {event.subtitle ? (
              <Text
                style={[
                  Typography.bodyMd,
                  { color: colors.text.accent, fontWeight: '600' },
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

            {/* 시점 · 장소 메타 박스 */}
            <View
              style={[
                styles.metaBox,
                {
                  backgroundColor: colors.bg.subtle,
                  borderColor: colors.border.hairline,
                },
              ]}
            >
              <View style={styles.metaLine}>
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={domainAccent}
                />
                <Text
                  style={[
                    Typography.bodySm,
                    { color: colors.text.primary, fontWeight: '600', flex: 1 },
                  ]}
                >
                  {period}
                  {event.startDateOriginal ? ` (${event.startDateOriginal})` : ''}
                </Text>
              </View>

              {hasCoordsOrLocation ? (
                <View style={styles.metaLine}>
                  <Ionicons
                    name="location-outline"
                    size={15}
                    color={domainAccent}
                  />
                  <Text
                    style={[
                      Typography.bodySm,
                      { color: colors.text.secondary, flex: 1 },
                    ]}
                  >
                    {event.location || '위치 좌표 등록됨'}
                    {event.locationNote ? ` · ${event.locationNote}` : ''}
                  </Text>
                  <Pressable
                    onPress={openExternalMap}
                    style={[
                      styles.mapJumpPill,
                      { backgroundColor: colors.bg.elevated },
                    ]}
                  >
                    <Text style={[Typography.micro, { color: domainAccent }]}>
                      지도 보기
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            {/* 한눈에 요약 칩 */}
            <View style={styles.quickCountRow}>
              <Pressable
                onPress={() => setActiveTab('actors')}
                style={[
                  styles.quickCountPill,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                  국가 {allCountries.length}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setActiveTab('actors')}
                style={[
                  styles.quickCountPill,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                  인물 {event.relatedPersons?.length ?? 0}
                </Text>
              </Pressable>
              {childEvents.length > 0 || event.kind === 'COLLECTION' ? (
                <Pressable
                  onPress={() => setActiveTab('timeline')}
                  style={[
                    styles.quickCountPill,
                    { backgroundColor: colors.bg.subtle },
                  ]}
                >
                  <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                    하위 {childEvents.length}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setActiveTab('context')}
                style={[
                  styles.quickCountPill,
                  { backgroundColor: colors.brand.primarySoft },
                ]}
              >
                <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                  인과·조약 {contextTotalCount}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* 4탭 세그먼트 네비게이션 */}
        <View
          style={[
            styles.tabSegmentBar,
            {
              backgroundColor: colors.bg.subtle,
              borderColor: colors.border.default,
            },
          ]}
        >
          {(
            [
              { key: 'story', label: '서술', badge: sections.length },
              { key: 'actors', label: '진영·인물', badge: actorsTotalCount },
              { key: 'timeline', label: '연표·국면', badge: timelineTotalCount },
              { key: 'context', label: '인과·조약', badge: contextTotalCount },
            ] as const
          ).map((tabItem) => {
            const active = activeTab === tabItem.key
            return (
              <Pressable
                key={tabItem.key}
                onPress={() => {
                  haptics.selection()
                  setActiveTab(tabItem.key)
                }}
                style={[
                  styles.tabSegmentBtn,
                  active && {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    {
                      color: active ? colors.brand.primary : colors.text.secondary,
                      fontWeight: active ? '700' : '600',
                    },
                  ]}
                >
                  {tabItem.label}
                  {tabItem.badge > 0 ? ` ${tabItem.badge}` : ''}
                </Text>
              </Pressable>
            )
          })}
        </View>

        {/* ==================== TAB 1: 서술 ==================== */}
        {activeTab === 'story' ? (
          <View style={styles.tabBodyStack}>
            {!event.description &&
            !event.background &&
            sections.length === 0 &&
            !event.aftermath ? (
              <EmptyState
                ionicon="document-text-outline"
                title="아직 작성된 서술 본문이 없습니다"
                description="AI 서술 보강 도우미로 초안을 작성하거나 직접 편집해 보세요."
                actionLabel="AI 서술 보강"
                onAction={() => setAiModalOpen(true)}
              />
            ) : (
              <>
                {event.description ? (
                  <SectionCard title="개요">
                    <RichContent content={event.description} />
                  </SectionCard>
                ) : null}

                {event.background ? (
                  <SectionCard title="배경">
                    <RichContent content={event.background} />
                  </SectionCard>
                ) : null}

                {sections.map((sec, idx) => (
                  <SectionCard
                    key={sec.id}
                    title={sec.title || `전개 ${idx + 1}`}
                    rightAction={
                      sec.subjectEventId ? (
                        <Pressable
                          onPress={() => nav.toEventDetail(sec.subjectEventId!)}
                        >
                          <Text
                            style={[
                              Typography.micro,
                              { color: colors.brand.primary },
                            ]}
                          >
                            하위 사건 열기
                          </Text>
                        </Pressable>
                      ) : undefined
                    }
                  >
                    <RichContent content={sec.content} />
                  </SectionCard>
                ))}

                {event.aftermath ? (
                  <SectionCard title="여파 및 의의">
                    <RichContent content={event.aftermath} />
                  </SectionCard>
                ) : null}

                <Pressable
                  onPress={() => {
                    haptics.light()
                    setAiModalOpen(true)
                  }}
                  style={[
                    styles.aiPromoCard,
                    {
                      backgroundColor: colors.brand.primarySoft,
                      borderColor: colors.brand.primaryBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name="sparkles-outline"
                    size={18}
                    color={colors.brand.primary}
                  />
                  <View style={styles.flex}>
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.brand.primary, fontWeight: '700' },
                      ]}
                    >
                      AI 역사 서술 보강
                    </Text>
                    <Text
                      style={[Typography.micro, { color: colors.text.secondary }]}
                    >
                      아카이브 맥락에 맞춰 배경 · 전개 단락 · 여파를 추가합니다
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.brand.primary}
                  />
                </Pressable>
              </>
            )}

            {event.keywords && event.keywords.length > 0 ? (
              <View style={styles.keywordWrap}>
                {event.keywords.map((kw) => (
                  <Pressable
                    key={kw}
                    onPress={() => nav.toSearch(kw)}
                    style={[
                      styles.keywordChip,
                      {
                        backgroundColor: colors.bg.elevated,
                        borderColor: colors.border.default,
                      },
                    ]}
                  >
                    <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                      #{kw}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* ==================== TAB 2: 진영·인물 ==================== */}
        {activeTab === 'actors' ? (
          <View style={styles.tabBodyStack}>
            {actorsTotalCount === 0 ? (
              <EmptyState
                ionicon="people-outline"
                title="연결된 참여 국가나 인물이 없습니다"
                description="수정 화면에서 참여 국가와 관련 인물을 연결해 보세요."
                actionLabel="사건 수정"
                onAction={() => nav.toEventEdit(event.id)}
              />
            ) : null}

            {sides.length > 0 ? (
              <View style={styles.listStack}>
                <Text
                  style={[
                    Typography.titleMd,
                    {
                      color: colors.text.primary,
                      fontWeight: '800',
                      paddingHorizontal: 2,
                    },
                  ]}
                >
                  대립 진영 · 참전 부대 ({sides.length})
                </Text>
                {sides.map(renderSideCard)}
              </View>
            ) : null}

            {allCountries.length > 0 ? (
              <SectionCard title="참여 국가 · 정치체" count={allCountries.length}>
                <View style={styles.listStack}>
                  {allCountries.map((countryItem) => (
                    <Pressable
                      key={`${countryItem.isHistorical ? 'hc' : 'c'}-${countryItem.id}`}
                      onPress={() =>
                        countryItem.isHistorical
                          ? nav.toHistoricalCountryDetail(countryItem.id)
                          : nav.toCountryDetail(countryItem.id)
                      }
                      style={[
                        styles.participantRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <AvatarThumb
                        emoji={countryItem.emoji}
                        name={countryItem.name}
                        size={40}
                        rounded={false}
                      />
                      <View style={styles.flex}>
                        <View style={styles.nameBadgeLine}>
                          <Text
                            style={[
                              Typography.titleSm,
                              { color: colors.text.primary, fontWeight: '700' },
                            ]}
                          >
                            {countryItem.name}
                          </Text>
                          {countryItem.role ? (
                            <View
                              style={[
                                styles.miniPill,
                                { backgroundColor: colors.brand.primarySoft },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.brand.primary },
                                ]}
                              >
                                {COUNTRY_ROLE_LABELS[countryItem.role] ??
                                  countryItem.role}
                              </Text>
                            </View>
                          ) : null}
                          {countryItem.sideName ? (
                            <View
                              style={[
                                styles.miniPill,
                                { backgroundColor: colors.bg.elevated },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.text.secondary },
                                ]}
                              >
                                {countryItem.sideName}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {countryItem.roleDescription ? (
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.text.secondary, marginTop: 2 },
                            ]}
                          >
                            {countryItem.roleDescription}
                          </Text>
                        ) : null}
                        {countryItem.joinReason || countryItem.withdrawReason ? (
                          <Text
                            style={[
                              Typography.micro,
                              { color: colors.text.muted, marginTop: 2 },
                            ]}
                          >
                            {[
                              countryItem.joinReason
                                ? `참전: ${countryItem.joinReason}`
                                : null,
                              countryItem.withdrawReason
                                ? `이탈: ${countryItem.withdrawReason}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        ) : null}
                        {countryItem.existenceWarning ? (
                          <Text
                            style={[
                              Typography.micro,
                              { color: colors.status.warning, marginTop: 2 },
                            ]}
                          >
                            존속기간 안내: {countryItem.existenceWarning}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.text.muted}
                      />
                    </Pressable>
                  ))}

                  {(event.countrySwitches ?? []).map((sw, idx) => (
                    <View
                      key={`sw-${idx}`}
                      style={[
                        styles.participantRow,
                        {
                          backgroundColor: colors.brand.goldSoft,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <Ionicons
                        name="swap-horizontal-outline"
                        size={16}
                        color={colors.brand.gold}
                      />
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.primary, fontWeight: '700' },
                          ]}
                        >
                          {sw.flagEmoji ? `${sw.flagEmoji} ` : ''}
                          {sw.name} → {sw.sideName || '진영 전환'}
                        </Text>
                        {sw.joinReason ? (
                          <Text
                            style={[Typography.micro, { color: colors.text.secondary }]}
                          >
                            {sw.joinReason}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {event.relatedPersons && event.relatedPersons.length > 0 ? (
              <SectionCard
                title="참여 인물"
                count={event.relatedPersons.length}
              >
                <View style={styles.listStack}>
                  {event.relatedPersons.map((relPerson) => {
                    const pName = relPerson.person
                      ? formatPersonDisplayName(relPerson.person)
                      : '인물'
                    return (
                      <Pressable
                        key={relPerson.id || relPerson.personId}
                        onPress={() => nav.toPersonDetail(relPerson.personId)}
                        style={[
                          styles.participantRow,
                          {
                            backgroundColor: colors.bg.subtle,
                            borderColor: colors.border.hairline,
                          },
                        ]}
                      >
                        <AvatarThumb
                          uri={relPerson.person?.profileImageUrl}
                          name={pName}
                          size={44}
                        />
                        <View style={styles.flex}>
                          <View style={styles.nameBadgeLine}>
                            <Text
                              style={[
                                Typography.titleSm,
                                { color: colors.text.primary, fontWeight: '700' },
                              ]}
                            >
                              {pName}
                            </Text>
                            {relPerson.role ? (
                              <View
                                style={[
                                  styles.miniPill,
                                  { backgroundColor: colors.brand.primarySoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.brand.primary },
                                  ]}
                                >
                                  {relPerson.role}
                                </Text>
                              </View>
                            ) : null}
                            {relPerson.deathAtEvent ? (
                              <View
                                style={[
                                  styles.miniPill,
                                  { backgroundColor: colors.status.dangerSoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.text.danger },
                                  ]}
                                >
                                  {relPerson.deathAtEvent.label}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          {relPerson.officesAtEvent &&
                          relPerson.officesAtEvent.length > 0 ? (
                            <Text
                              style={[Typography.caption, { color: colors.text.muted }]}
                            >
                              당시 직위: {relPerson.officesAtEvent.join(', ')}
                            </Text>
                          ) : null}
                          {relPerson.note ? (
                            <Text
                              numberOfLines={3}
                              style={[
                                Typography.caption,
                                { color: colors.text.secondary, marginTop: 2 },
                              ]}
                            >
                              {relPerson.note}
                            </Text>
                          ) : null}
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={16}
                          color={colors.text.muted}
                        />
                      </Pressable>
                    )
                  })}
                </View>
              </SectionCard>
            ) : null}

            {event.politicalParties && event.politicalParties.length > 0 ? (
              <SectionCard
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
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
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
              </SectionCard>
            ) : null}

            {event.organizations && event.organizations.length > 0 ? (
              <SectionCard
                title="관련 기구 · 기업"
                count={event.organizations.length}
              >
                <View style={styles.listStack}>
                  {event.organizations.map((org) => (
                    <View
                      key={org.relationId || org.organizationId}
                      style={[
                        styles.participantRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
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
              </SectionCard>
            ) : null}
          </View>
        ) : null}

        {/* ==================== TAB 3: 연표·국면 ==================== */}
        {activeTab === 'timeline' ? (
          <View style={styles.tabBodyStack}>
            {overviewStats ? (
              <SectionCard title="묶음 전체 집계 조망">
                <View style={styles.overviewGrid}>
                  {[
                    {
                      icon: 'git-branch-outline' as const,
                      label: '총 하위 사건',
                      value: `${overviewStats.descendantCount}건`,
                    },
                    {
                      icon: 'globe-outline' as const,
                      label: '전체 관련국',
                      value: `${overviewStats.totalCountries}곳`,
                    },
                    {
                      icon: 'people-outline' as const,
                      label: '전체 등장인물',
                      value: `${overviewStats.totalPersons}명`,
                    },
                    {
                      icon: 'shield-outline' as const,
                      label: '투입 부대·장비',
                      value: `${overviewStats.unitTotal + overviewStats.weaponTotal}건`,
                    },
                  ].map((statBox) => (
                    <View
                      key={statBox.label}
                      style={[
                        styles.overviewCell,
                        { backgroundColor: colors.bg.subtle },
                      ]}
                    >
                      <Ionicons
                        name={statBox.icon}
                        size={15}
                        color={colors.brand.primary}
                      />
                      <Text
                        style={[
                          Typography.titleMd,
                          { color: colors.text.primary, fontWeight: '800' },
                        ]}
                      >
                        {statBox.value}
                      </Text>
                      <Text style={[Typography.micro, { color: colors.text.muted }]}>
                        {statBox.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {phases.length > 0 ? (
              <SectionCard title="국면 목차" count={phases.length}>
                <View style={styles.listStack}>
                  {phases.map((phase, idx) => (
                    <View
                      key={phase.id}
                      style={[
                        styles.phaseCard,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.phaseOrderBadge,
                          { backgroundColor: colors.brand.primarySoft },
                        ]}
                      >
                        <Text
                          style={[
                            Typography.micro,
                            { color: colors.brand.primary, fontWeight: '800' },
                          ]}
                        >
                          {idx + 1}장
                        </Text>
                      </View>
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary, fontWeight: '700' },
                          ]}
                        >
                          {phase.title}
                        </Text>
                        {phase.description ? (
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.text.secondary, marginTop: 2 },
                            ]}
                          >
                            {phase.description}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {isCollectionOrHasChildren ? (
              <SectionCard
                title="하위 사건 연표"
                count={childEvents.length}
                rightAction={
                  <Pressable
                    onPress={() => nav.toEventCreate(undefined, event.id)}
                    style={[
                      styles.inlineAddBtn,
                      {
                        backgroundColor: colors.brand.primarySoft,
                        borderColor: colors.brand.primaryBorder,
                      },
                    ]}
                  >
                    <Ionicons name="add" size={13} color={colors.brand.primary} />
                    <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                      하위 추가
                    </Text>
                  </Pressable>
                }
              >
                {childEvents.length > 0 ? (
                  <View style={{ paddingTop: 4 }}>
                    {childEvents.map((childItem, idx) => (
                      <EventTimelineItem
                        key={childItem.id}
                        event={childItem}
                        isLast={idx === childEvents.length - 1}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    연결된 하위 사건이 없습니다. 우측 상단 ‘하위 추가’로 하위 국면이나 전투를 등록해 보세요.
                  </Text>
                )}
              </SectionCard>
            ) : (
              <SectionCard title="묶음 사건으로 전환">
                <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                  현재 단일 사건입니다. 전쟁이나 연속된 역사 국면처럼 하위 사건을 계층으로 묶으려면 묶음 사건으로 전환할 수 있습니다.
                </Text>
                <Pressable
                  disabled={promoteMutation.isPending}
                  onPress={() => {
                    Alert.alert(
                      '묶음 사건으로 전환',
                      `'${event.title}' 사건을 하위 사건을 담을 수 있는 묶음 사건으로 전환하시겠습니까?`,
                      [
                        { text: '취소', style: 'cancel' },
                        {
                          text: '전환',
                          onPress: () => promoteMutation.mutate(),
                        },
                      ],
                    )
                  }}
                  style={[
                    styles.promoteBtn,
                    { backgroundColor: colors.brand.primarySoft },
                  ]}
                >
                  {promoteMutation.isPending ? (
                    <ActivityIndicator size="small" color={colors.brand.primary} />
                  ) : (
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.brand.primary, fontWeight: '700' },
                      ]}
                    >
                      묶음 사건으로 전환하기
                    </Text>
                  )}
                </Pressable>
              </SectionCard>
            )}

            {extraChildren.length > 0 ? (
              <SectionCard
                title="다중 소속 하위 사건"
                count={extraChildren.length}
              >
                <View style={styles.listStack}>
                  {extraChildren.map((extraChild) => (
                    <Pressable
                      key={extraChild.id}
                      onPress={() => nav.toEventDetail(extraChild.id)}
                      style={[
                        styles.subEventRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary },
                          ]}
                        >
                          {extraChild.title}
                        </Text>
                        {extraChild.reason ? (
                          <Text
                            style={[Typography.micro, { color: colors.text.muted }]}
                          >
                            {extraChild.reason}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.text.muted}
                      />
                    </Pressable>
                  ))}
                </View>
              </SectionCard>
            ) : null}
          </View>
        ) : null}

        {/* ==================== TAB 4: 인과·조약 ==================== */}
        {activeTab === 'context' ? (
          <View style={styles.tabBodyStack}>
            <SectionCard
              title="인과 · 연관 사건"
              count={relations.length}
              rightAction={
                <Pressable
                  onPress={() => {
                    haptics.light()
                    setRelPickerOpen(true)
                  }}
                  style={[
                    styles.inlineAddBtn,
                    {
                      backgroundColor: colors.brand.primarySoft,
                      borderColor: colors.brand.primaryBorder,
                    },
                  ]}
                >
                  <Ionicons name="add" size={13} color={colors.brand.primary} />
                  <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                    사건 연결
                  </Text>
                </Pressable>
              }
            >
              {relationsQuery.isLoading ? (
                <ActivityIndicator size="small" color={colors.brand.primary} />
              ) : relations.length === 0 ? (
                <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                  이 사건의 원인이 되었거나 뒤이어 일어난 사건을 연결할 수 있습니다.
                </Text>
              ) : (
                <View style={styles.listStack}>
                  {[
                    ...incomingRelations,
                    ...outgoingRelations,
                    ...peerRelations,
                  ].map((relItem) => {
                    const meta = RELATION_TYPE_META[relItem.relationType]
                    const badgeLabel =
                      relItem.direction === 'incoming'
                        ? meta.incomingLabel
                        : meta.outgoingLabel
                    const dirIcon = !meta.directional
                      ? 'git-compare-outline'
                      : relItem.direction === 'incoming'
                        ? 'arrow-back-outline'
                        : 'arrow-forward-outline'
                    return (
                      <View
                        key={relItem.id}
                        style={[
                          styles.relationCard,
                          {
                            backgroundColor: colors.bg.subtle,
                            borderColor: colors.border.hairline,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => nav.toEventDetail(relItem.event.id)}
                          style={styles.flex}
                        >
                          <View style={styles.nameBadgeLine}>
                            <View
                              style={[
                                styles.miniIconPill,
                                { backgroundColor: colors.brand.primarySoft },
                              ]}
                            >
                              <Ionicons
                                name={dirIcon}
                                size={11}
                                color={colors.brand.primary}
                              />
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.brand.primary },
                                ]}
                              >
                                {badgeLabel}
                              </Text>
                            </View>
                            <DomainBadge domain={relItem.event.domain} compact />
                            <Text
                              style={[
                                Typography.micro,
                                { color: colors.text.muted },
                              ]}
                            >
                              {formatRelationDate(relItem.event)}
                            </Text>
                          </View>
                          <Text
                            style={[
                              Typography.titleSm,
                              {
                                color: colors.text.primary,
                                fontWeight: '700',
                                marginTop: 5,
                              },
                            ]}
                          >
                            {relItem.event.title}
                          </Text>
                          {relItem.description ? (
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.text.secondary, marginTop: 2 },
                              ]}
                            >
                              {relItem.description}
                            </Text>
                          ) : null}
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            Alert.alert(
                              '연관 사건 해제',
                              `'${relItem.event.title}' 연결을 해제하시겠습니까?`,
                              [
                                { text: '취소', style: 'cancel' },
                                {
                                  text: '해제',
                                  style: 'destructive',
                                  onPress: () =>
                                    removeRelationMutation.mutate(relItem.id),
                                },
                              ],
                            )
                          }}
                          hitSlop={8}
                          style={styles.unlinkBtn}
                        >
                          <Ionicons
                            name="close-circle-outline"
                            size={18}
                            color={colors.text.muted}
                          />
                        </Pressable>
                      </View>
                    )
                  })}
                </View>
              )}
            </SectionCard>

            {event.treaties && event.treaties.length > 0 ? (
              <SectionCard title="관련 조약" count={event.treaties.length}>
                <View style={styles.listStack}>
                  {event.treaties.map((treaty) => (
                    <View
                      key={treaty.linkId || treaty.id}
                      style={[
                        styles.treatyCard,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <View style={styles.nameBadgeLine}>
                        {treaty.linkType ? (
                          <View
                            style={[
                              styles.miniPill,
                              { backgroundColor: colors.brand.primarySoft },
                            ]}
                          >
                            <Text
                              style={[
                                Typography.micro,
                                { color: colors.brand.primary },
                              ]}
                            >
                              {TREATY_LINK_LABELS[treaty.linkType] ??
                                treaty.linkType}
                            </Text>
                          </View>
                        ) : null}
                        {treaty.signDate ? (
                          <Text
                            style={[Typography.micro, { color: colors.text.muted }]}
                          >
                            {treaty.signDate.slice(0, 10)}
                          </Text>
                        ) : null}
                      </View>

                      <Text
                        style={[
                          Typography.titleSm,
                          { color: colors.text.primary, fontWeight: '800' },
                        ]}
                      >
                        {treaty.name}
                      </Text>

                      {treaty.summary ? (
                        <Text
                          style={[
                            Typography.bodySm,
                            { color: colors.text.secondary },
                          ]}
                        >
                          {treaty.summary}
                        </Text>
                      ) : null}

                      {treaty.signatories && treaty.signatories.length > 0 ? (
                        <View style={styles.sideMemberWrap}>
                          {treaty.signatories.slice(0, 6).map((sig, idx) => (
                            <View
                              key={`sig-${idx}`}
                              style={[
                                styles.sideMemberChip,
                                {
                                  backgroundColor: colors.bg.elevated,
                                  borderColor: colors.border.default,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.text.secondary },
                                ]}
                              >
                                {sig.countryName || sig.personName || '서명자'}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      {treaty.termsPreview && treaty.termsPreview.length > 0 ? (
                        <View
                          style={[
                            styles.termsBox,
                            { backgroundColor: colors.bg.elevated },
                          ]}
                        >
                          {treaty.termsPreview.map((term) => (
                            <Text
                              key={term.id}
                              numberOfLines={2}
                              style={[
                                Typography.micro,
                                {
                                  color: colors.text.secondary,
                                  fontWeight: '400',
                                  lineHeight: 16,
                                },
                              ]}
                            >
                              • 제{term.order}조{term.title ? ` (${term.title})` : ''}
                              {term.isSecret ? ' [비밀]' : ''}: {term.excerpt}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {allWarDecls.length > 0 ? (
              <SectionCard title="선전포고 · 개전 기록" count={allWarDecls.length}>
                <View style={styles.listStack}>
                  {allWarDecls.map((decl) => (
                    <View
                      key={decl.id}
                      style={[
                        styles.treatyCard,
                        {
                          backgroundColor: colors.status.dangerSoft,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          Typography.titleSm,
                          { color: colors.text.primary, fontWeight: '700' },
                        ]}
                      >
                        {decl.declaringFlagEmoji ? `${decl.declaringFlagEmoji} ` : ''}
                        {decl.declaringCountryName} →{' '}
                        {decl.targetFlagEmoji ? `${decl.targetFlagEmoji} ` : ''}
                        {decl.targetCountryName}
                      </Text>
                      <Text
                        style={[Typography.caption, { color: colors.text.secondary }]}
                      >
                        {decl.displayTitle}
                      </Text>
                      {decl.casusBelli ? (
                        <Text
                          style={[Typography.micro, { color: colors.text.muted }]}
                        >
                          명분: {decl.casusBelli}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {event.accessions && event.accessions.length > 0 ? (
              <SectionCard
                title="이 사건으로 시작된 재위 · 취임"
                count={event.accessions.length}
              >
                <View style={styles.listStack}>
                  {event.accessions.map((acc) => (
                    <Pressable
                      key={acc.recordId}
                      onPress={() => nav.toPersonDetail(acc.personId)}
                      style={[
                        styles.participantRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          acc.isMonarchical
                            ? 'ribbon-outline'
                            : 'briefcase-outline'
                        }
                        size={17}
                        color={colors.brand.primary}
                      />
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary, fontWeight: '700' },
                          ]}
                        >
                          {acc.personName}
                          {acc.regnalName ? ` (${acc.regnalName})` : ''}
                        </Text>
                        <Text
                          style={[Typography.micro, { color: colors.text.secondary }]}
                        >
                          {[acc.countryName, acc.title].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.text.muted}
                      />
                    </Pressable>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {event.politicalSystemsFounded &&
            event.politicalSystemsFounded.length > 0 ? (
              <SectionCard
                title="출범 · 전환된 헌정 체제"
                count={event.politicalSystemsFounded.length}
              >
                <View style={styles.listStack}>
                  {event.politicalSystemsFounded.map((sys) => (
                    <View
                      key={sys.id}
                      style={[
                        styles.subEventRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary },
                          ]}
                        >
                          {sys.name || sys.governmentForm || '헌정 체제'}
                        </Text>
                        <Text
                          style={[Typography.micro, { color: colors.text.muted }]}
                        >
                          {[sys.countryName, sys.constitutionLaw?.name]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {event.elections && event.elections.length > 0 ? (
              <SectionCard title="관련 선거" count={event.elections.length}>
                <View style={styles.listStack}>
                  {event.elections.map((elec) => (
                    <View
                      key={elec.id}
                      style={[
                        styles.subEventRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary },
                          ]}
                        >
                          {elec.name}
                        </Text>
                        <Text
                          style={[Typography.micro, { color: colors.text.muted }]}
                        >
                          {[
                            elec.pollDate?.slice(0, 10),
                            elec.totalSeats ? `총 ${elec.totalSeats}석` : null,
                            elec.voterTurnoutPercent
                              ? `투표율 ${elec.voterTurnoutPercent}%`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            <EntityConnectionsCard kind="event" entityId={event.id} />
          </View>
        ) : null}
      </ScrollView>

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

      {/* 연관 사건 검색 피커 */}
      <EntityPickerModal
        visible={relPickerOpen}
        title="연관 · 인과 사건 선택"
        options={relationPickerOptions}
        allowClear={false}
        onSelect={(option) => {
          if (option) {
            setRelConfigTarget({ id: option.id, title: option.label })
          }
        }}
        onClose={() => setRelPickerOpen(false)}
        placeholder="연결할 사건 이름으로 검색"
      />

      {/* 인과 유형·방향 설정 모달 */}
      <Modal
        visible={Boolean(relConfigTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setRelConfigTarget(null)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: colors.bg.overlay }]}
          onPress={() => setRelConfigTarget(null)}
        >
          <Pressable
            onPress={(evt) => evt.stopPropagation()}
            style={[
              styles.aiSheet,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.default,
              },
            ]}
          >
            <View style={styles.sheetTop}>
              <Text
                style={[
                  Typography.titleLg,
                  { color: colors.text.primary, fontWeight: '800' },
                ]}
              >
                사건 연결 설정
              </Text>
              <Pressable onPress={() => setRelConfigTarget(null)}>
                <Ionicons name="close" size={20} color={colors.text.secondary} />
              </Pressable>
            </View>

            <Text style={[Typography.caption, { color: colors.brand.primary }]}>
              상대 사건: {relConfigTarget?.title}
            </Text>

            <View style={styles.targetRow}>
              {(Object.keys(RELATION_TYPE_META) as EventRelationType[]).map(
                (typeKey) => {
                  const active = newRelType === typeKey
                  return (
                    <Pressable
                      key={typeKey}
                      onPress={() => {
                        haptics.selection()
                        setNewRelType(typeKey)
                      }}
                      style={[
                        styles.targetChip,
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
                        {RELATION_TYPE_META[typeKey].label}
                      </Text>
                    </Pressable>
                  )
                },
              )}
            </View>

            {RELATION_TYPE_META[newRelType].directional ? (
              <View style={styles.targetRow}>
                {(
                  [
                    {
                      key: 'outgoing',
                      label: `이 사건 → 상대 사건 (${RELATION_TYPE_META[newRelType].outgoingLabel})`,
                    },
                    {
                      key: 'incoming',
                      label: `상대 사건 → 이 사건 (${RELATION_TYPE_META[newRelType].incomingLabel})`,
                    },
                  ] as const
                ).map((dirOpt) => {
                  const active = newRelDir === dirOpt.key
                  return (
                    <Pressable
                      key={dirOpt.key}
                      onPress={() => {
                        haptics.selection()
                        setNewRelDir(dirOpt.key)
                      }}
                      style={[
                        styles.dirChip,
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
                          },
                        ]}
                      >
                        {dirOpt.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            ) : null}

            <TextInput
              value={newRelDesc}
              onChangeText={setNewRelDesc}
              placeholder="인과·연관 설명 한 줄 (선택)"
              placeholderTextColor={colors.text.muted}
              style={[
                styles.focusInput,
                {
                  backgroundColor: colors.bg.subtle,
                  borderColor: colors.border.default,
                  color: colors.text.primary,
                },
              ]}
            />

            <Pressable
              disabled={createRelationMutation.isPending}
              onPress={() => createRelationMutation.mutate()}
              style={[
                styles.aiSubmitBtn,
                { backgroundColor: colors.brand.primary },
              ]}
            >
              {createRelationMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    Typography.titleSm,
                    { color: '#FFFFFF', fontWeight: '700' },
                  ]}
                >
                  연결 저장
                </Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* AI 서술 보강 모달 */}
      <Modal
        visible={aiModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAiModalOpen(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: colors.bg.overlay }]}
          onPress={() => setAiModalOpen(false)}
        >
          <Pressable
            onPress={(evt) => evt.stopPropagation()}
            style={[
              styles.aiSheet,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.default,
              },
            ]}
          >
            <View style={styles.sheetTop}>
              <Text
                style={[
                  Typography.titleLg,
                  { color: colors.text.primary, fontWeight: '800' },
                ]}
              >
                AI 역사 서술 보강
              </Text>
              <Pressable onPress={() => setAiModalOpen(false)}>
                <Ionicons name="close" size={20} color={colors.text.secondary} />
              </Pressable>
            </View>

            <Text style={[Typography.caption, { color: colors.text.secondary }]}>
              아카이브 맥락을 참조해 ‘{event.title}’의 서술 단락을 작성합니다.
            </Text>

            <View style={styles.targetRow}>
              {(
                [
                  { key: 'narrative', label: '전개 단락 추가' },
                  { key: 'background', label: '배경 작성' },
                  { key: 'aftermath', label: '여파·의의 작성' },
                ] as const
              ).map((targetOpt) => {
                const active = aiTarget === targetOpt.key
                return (
                  <Pressable
                    key={targetOpt.key}
                    onPress={() => {
                      haptics.selection()
                      setAiTarget(targetOpt.key)
                    }}
                    style={[
                      styles.targetChip,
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
                      {targetOpt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <TextInput
              value={aiFocusPrompt}
              onChangeText={setAiFocusPrompt}
              placeholder="강조할 관점이나 초점 (선택)"
              placeholderTextColor={colors.text.muted}
              style={[
                styles.focusInput,
                {
                  backgroundColor: colors.bg.subtle,
                  borderColor: colors.border.default,
                  color: colors.text.primary,
                },
              ]}
            />

            <Pressable
              disabled={aiNarrativeMutation.isPending}
              onPress={() => aiNarrativeMutation.mutate()}
              style={[
                styles.aiSubmitBtn,
                {
                  backgroundColor: colors.brand.primary,
                  opacity: aiNarrativeMutation.isPending ? 0.65 : 1,
                },
              ]}
            >
              {aiNarrativeMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="sparkles-outline" size={16} color="#FFFFFF" />
                  <Text
                    style={[
                      Typography.titleSm,
                      { color: '#FFFFFF', fontWeight: '700' },
                    ]}
                  >
                    AI 서술 생성 및 반영
                  </Text>
                </>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    padding: Space.lg,
    paddingBottom: 48,
    gap: 13,
  },
  parentStack: {
    gap: 6,
  },
  parentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  seriesCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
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
  heroCard: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  heroAmbientBand: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 100,
  },
  galleryScroll: {
    width: '100%',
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
    backgroundColor: 'rgba(15, 17, 26, 0.66)',
  },
  galleryCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  heroBody: {
    padding: Space.lg + 2,
    gap: 8,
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
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  metaBox: {
    marginTop: 4,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: 7,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mapJumpPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  quickCountRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  quickCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  tabSegmentBar: {
    flexDirection: 'row',
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  tabSegmentBtn: {
    flex: 1,
    height: 35,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabBodyStack: {
    gap: 13,
  },
  aiPromoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 15,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  listStack: {
    gap: 9,
  },
  sideCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 15,
    gap: 9,
  },
  sideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sideTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  sideColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  outcomePill: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: Radii.pill,
  },
  sideMemberWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sideMemberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  unitsBox: {
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 11,
    gap: 6,
  },
  unitLine: {
    gap: 2,
  },
  strategyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  strategyDrawer: {
    marginTop: 6,
    borderRadius: Radii.md,
    padding: 12,
    gap: 8,
  },
  strategyRow: {
    gap: 2,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  nameBadgeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.xs,
  },
  miniIconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.xs,
  },
  overviewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  overviewCell: {
    width: '48%',
    flexGrow: 1,
    borderRadius: Radii.md,
    padding: 12,
    gap: 4,
  },
  phaseCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  phaseOrderBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.xs,
  },
  inlineAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  promoteBtn: {
    marginTop: 10,
    height: 42,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  relationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  unlinkBtn: {
    padding: 4,
  },
  treatyCard: {
    padding: 13,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: 7,
  },
  termsBox: {
    padding: 10,
    borderRadius: Radii.sm,
    gap: 5,
  },
  keywordWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  keywordChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 10, 18, 0.92)',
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
    color: '#B8BED4',
    fontSize: 12,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  aiSheet: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderWidth: 1,
    padding: 22,
    gap: 13,
  },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  targetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  targetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  dirChip: {
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  focusInput: {
    height: 44,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: 13,
    fontSize: 13.5,
  },
  aiSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: Radii.md,
    marginTop: 4,
  },
})
