import React, { useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import { formatEventPeriod } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  DomainBadge,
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
import {
  getDomainBarColor,
  getDomainVisual,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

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

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors, scheme } = useTheme()
  const queryClient = useQueryClient()

  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiTarget, setAiTarget] = useState<'narrative' | 'background' | 'aftermath'>(
    'narrative',
  )
  const [aiFocusPrompt, setAiFocusPrompt] = useState('')

  const eventQuery = useQuery({
    queryKey: qk.events.detail(id),
    queryFn: () => eventsApi.getById(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((s) => s.isBookmarked('event', id ?? ''))
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark)
  const removeBookmark = useBookmarkStore((s) => s.removeBookmark)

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

  // AI 서술 보강 (POST /ai/assist/event-narrative → PUT /events/:id)
  const aiNarrativeMutation = useMutation({
    mutationFn: async () => {
      if (!eventQuery.data) throw new Error('사건 정보가 없습니다.')
      const ev = eventQuery.data
      const preferredModel = await getPreferredAiModel()
      const generated = await aiApi.assistEventNarrative({
        eventId: ev.id,
        targetKind: aiTarget,
        focusPrompt: aiFocusPrompt.trim() || undefined,
        preferredModel,
      })

      const leadPlain = stripHtmlToPlain(generated.leadSummaryHtml)
      if (aiTarget === 'background') {
        const merged = [
          leadPlain,
          ...generated.sections.map(
            (s) => `${s.title}\n${stripHtmlToPlain(s.contentHtml)}`,
          ),
        ]
          .filter(Boolean)
          .join('\n\n')
        return eventsApi.update(ev.id, { background: merged })
      }
      if (aiTarget === 'aftermath') {
        const merged = [
          leadPlain,
          ...generated.sections.map(
            (s) => `${s.title}\n${stripHtmlToPlain(s.contentHtml)}`,
          ),
        ]
          .filter(Boolean)
          .join('\n\n')
        return eventsApi.update(ev.id, { aftermath: merged })
      }

      const existingSections = (ev.eventSections ?? []).map((s, idx) => ({
        id: s.id,
        title: s.title,
        content: s.content,
        order: idx,
      }))
      const appendedSections = [
        ...existingSections,
        ...generated.sections.map((s, idx) => ({
          title: s.title,
          content: s.contentHtml || stripHtmlToPlain(s.contentHtml),
          order: existingSections.length + idx,
        })),
      ]
      return eventsApi.update(ev.id, {
        description: ev.description || leadPlain || undefined,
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

  const event = eventQuery.data

  const handleDeletePress = () => {
    if (!event) return
    const childCount = event.childEvents?.length ?? 0
    if (childCount > 0) {
      Alert.alert(
        '사건 삭제',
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
        '사건 삭제',
        `'${event.title}' 사건을 휴지통으로 이동하시겠습니까?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '삭제',
            style: 'destructive',
            onPress: () => deleteMutation.mutate(false),
          },
        ],
      )
    }
  }

  if (eventQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="사건 상세" onBack={() => nav.back()} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (eventQuery.isError || !event) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="사건 상세" onBack={() => nav.back()} />
        <ErrorState error={eventQuery.error} onRetry={() => void eventQuery.refetch()} />
      </SafeAreaView>
    )
  }

  const period = formatEventPeriod(event)
  const domainVisual = getDomainVisual(event.domain)
  const domainAccent = getDomainBarColor(event.domain, scheme)
  const heroImage = resolveImageUrl(
    event.eventImages?.find((img) => img.isPrimary)?.imageUrl ||
      event.eventImages?.[0]?.imageUrl ||
      event.thumbnail,
  )

  const allCountries = [
    ...(event.relatedCountries ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.flagEmoji,
      role: c.role,
      roleDescription: c.roleDescription,
      sideName: c.sideName,
      isHistorical: false,
    })),
    ...(event.relatedHistoricalCountries ?? []).map((hc) => ({
      id: hc.id,
      name: hc.name,
      emoji: null,
      role: hc.role,
      roleDescription: hc.roleDescription,
      sideName: hc.sideName,
      isHistorical: true,
    })),
  ]

  const sections = [...(event.eventSections ?? [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  )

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
              label="AI 서술"
              onPress={() => setAiModalOpen(true)}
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
        refreshControl={
          <RefreshControl
            refreshing={eventQuery.isRefetching}
            onRefresh={() => void eventQuery.refetch()}
            tintColor={colors.brand.primary}
          />
        }
      >
        {/* 상위 사건 브레드크럼 */}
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
            <Ionicons name="return-up-back" size={16} color={colors.brand.primary} />
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: colors.text.accent, flex: 1 }]}
            >
              상위 사건: {event.parentEvent.title}
            </Text>
            <Ionicons name="chevron-forward" size={15} color={colors.text.accent} />
          </Pressable>
        ) : null}

        {/* 분야 액센트 그라데이션 히어로 블록 */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.glass,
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

          {heroImage ? (
            <Image
              source={{ uri: heroImage }}
              style={styles.heroBanner}
              contentFit="cover"
              transition={200}
            />
          ) : null}

          <View style={styles.heroBody}>
            <View style={styles.badgeRow}>
              <DomainBadge domain={event.domain} type={event.type} />
              {event.kind === 'COLLECTION' ? (
                <View
                  style={[
                    styles.kindPill,
                    {
                      backgroundColor: colors.bg.cardHover,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  <Ionicons name="git-branch-outline" size={11} color={colors.text.secondary} />
                  <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                    묶음 사건
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={[Typography.titleXl, { color: colors.text.primary, marginTop: 10 }]}>
              {event.title}
            </Text>

            {event.subtitle ? (
              <Text style={[Typography.bodyMd, { color: colors.text.secondary, marginTop: 4 }]}>
                {event.subtitle}
              </Text>
            ) : null}

            {event.originalTitle ? (
              <Text style={[Typography.caption, { color: colors.text.muted, marginTop: 2 }]}>
                {event.originalTitle}
              </Text>
            ) : null}

            <View
              style={[
                styles.metaGrid,
                { borderTopColor: colors.border.default },
              ]}
            >
              <View style={styles.metaLine}>
                <Ionicons name="calendar-outline" size={15} color={domainAccent} />
                <Text style={[Typography.bodySm, { color: colors.text.primary, flex: 1 }]}>
                  {period}
                  {event.startDateOriginal ? ` (${event.startDateOriginal})` : ''}
                </Text>
              </View>

              {event.location ? (
                <View style={styles.metaLine}>
                  <Ionicons name="location-outline" size={15} color={domainAccent} />
                  <Text style={[Typography.bodySm, { color: colors.text.secondary, flex: 1 }]}>
                    {event.location}
                    {event.locationNote ? ` · ${event.locationNote}` : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {/* 개요 · 배경 · 단락 · 여파 */}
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

        {sections.map((sec) => (
          <SectionCard key={sec.id} title={sec.title || '전개'}>
            <RichContent content={sec.content} />
          </SectionCard>
        ))}

        {event.aftermath ? (
          <SectionCard title="여파 및 의의">
            <RichContent content={event.aftermath} />
          </SectionCard>
        ) : null}

        {/* 하위 사건 목록 */}
        {(event.childEvents && event.childEvents.length > 0) ||
        event.kind === 'COLLECTION' ? (
          <SectionCard
            title="하위 사건 연표"
            count={event.childEvents?.length ?? 0}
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
            {event.childEvents && event.childEvents.length > 0 ? (
              <View style={styles.listStack}>
                {event.childEvents.map((ch) => (
                  <Pressable
                    key={ch.id}
                    onPress={() => nav.toEventDetail(ch.id)}
                    style={[
                      styles.subEventRow,
                      {
                        backgroundColor: colors.bg.cardHover,
                        borderColor: colors.border.default,
                      },
                    ]}
                  >
                    <View style={styles.flex}>
                      <Text style={[Typography.micro, { color: colors.text.accent }]}>
                        {formatEventPeriod(ch)}
                      </Text>
                      <Text
                        style={[
                          Typography.titleSm,
                          { color: colors.text.primary, marginTop: 2 },
                        ]}
                      >
                        {ch.title}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                아직 연결된 하위 사건이 없습니다.
              </Text>
            )}
          </SectionCard>
        ) : null}

        {/* 참여 국가 */}
        {allCountries.length > 0 ? (
          <SectionCard title="참여 국가 · 정치체" count={allCountries.length}>
            <View style={styles.listStack}>
              {allCountries.map((c) => (
                <Pressable
                  key={`${c.isHistorical ? 'hc' : 'c'}-${c.id}`}
                  onPress={() =>
                    c.isHistorical
                      ? nav.toHistoricalCountryDetail(c.id)
                      : nav.toCountryDetail(c.id)
                  }
                  style={[
                    styles.participantRow,
                    {
                      backgroundColor: colors.bg.cardHover,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  <AvatarThumb
                    emoji={c.emoji}
                    name={c.name}
                    size={36}
                    rounded={false}
                  />
                  <View style={styles.flex}>
                    <View style={styles.nameBadgeLine}>
                      <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                        {c.name}
                      </Text>
                      {c.role ? (
                        <Text style={[Typography.micro, { color: colors.text.accent }]}>
                          {COUNTRY_ROLE_LABELS[c.role] ?? c.role}
                        </Text>
                      ) : null}
                      {c.sideName ? (
                        <Text style={[Typography.micro, { color: colors.text.muted }]}>
                          · {c.sideName}
                        </Text>
                      ) : null}
                    </View>
                    {c.roleDescription ? (
                      <Text
                        style={[
                          Typography.caption,
                          { color: colors.text.secondary, marginTop: 2 },
                        ]}
                      >
                        {c.roleDescription}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                </Pressable>
              ))}
            </View>
          </SectionCard>
        ) : null}

        {/* 관련 인물 */}
        {event.relatedPersons && event.relatedPersons.length > 0 ? (
          <SectionCard title="참여 인물" count={event.relatedPersons.length}>
            <View style={styles.listStack}>
              {event.relatedPersons.map((rp) => {
                const pName = rp.person
                  ? formatPersonDisplayName(rp.person)
                  : '인물'
                return (
                  <Pressable
                    key={rp.id || rp.personId}
                    onPress={() => nav.toPersonDetail(rp.personId)}
                    style={[
                      styles.participantRow,
                      {
                        backgroundColor: colors.bg.cardHover,
                        borderColor: colors.border.default,
                      },
                    ]}
                  >
                    <AvatarThumb
                      uri={rp.person?.profileImageUrl}
                      name={pName}
                      size={40}
                    />
                    <View style={styles.flex}>
                      <View style={styles.nameBadgeLine}>
                        <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                          {pName}
                        </Text>
                        {rp.role ? (
                          <Text style={[Typography.micro, { color: colors.text.accent }]}>
                            {rp.role}
                          </Text>
                        ) : null}
                        {rp.deathAtEvent ? (
                          <Text style={[Typography.micro, { color: colors.status.danger }]}>
                            [{rp.deathAtEvent.label}]
                          </Text>
                        ) : null}
                      </View>
                      {rp.officesAtEvent && rp.officesAtEvent.length > 0 ? (
                        <Text style={[Typography.caption, { color: colors.text.muted }]}>
                          당시 직위: {rp.officesAtEvent.join(', ')}
                        </Text>
                      ) : null}
                      {rp.note ? (
                        <Text
                          numberOfLines={3}
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary, marginTop: 2 },
                          ]}
                        >
                          {rp.note}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                  </Pressable>
                )
              })}
            </View>
          </SectionCard>
        ) : null}

        {/* 조약 요약 */}
        {event.treaties && event.treaties.length > 0 ? (
          <SectionCard title="관련 조약" count={event.treaties.length}>
            <View style={styles.listStack}>
              {event.treaties.map((tr) => (
                <View
                  key={tr.id}
                  style={[
                    styles.subEventRow,
                    {
                      backgroundColor: colors.bg.cardHover,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                      {tr.name}
                    </Text>
                    {tr.summary ? (
                      <Text
                        style={[
                          Typography.caption,
                          { color: colors.text.secondary, marginTop: 2 },
                        ]}
                      >
                        {tr.summary}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </SectionCard>
        ) : null}

        {/* 키워드 */}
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
                <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                  #{kw}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      {/* AI 서술 자동 보강 모달 (POST /ai/assist/event-narrative) */}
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
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.aiSheet,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.glass,
              },
            ]}
          >
            <View style={styles.sheetTop}>
              <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                AI 역사 서술 보강
              </Text>
              <Pressable onPress={() => setAiModalOpen(false)}>
                <Ionicons name="close" size={20} color={colors.text.secondary} />
              </Pressable>
            </View>

            <Text style={[Typography.caption, { color: colors.text.secondary }]}>
              아카이브 맥락을 참조해 ‘{event.title}’의 서술 단락을 작성·추가합니다.
            </Text>

            <View style={styles.targetRow}>
              {(
                [
                  { key: 'narrative', label: '전개 단락 추가' },
                  { key: 'background', label: '배경 서술 작성' },
                  { key: 'aftermath', label: '여파·의의 작성' },
                ] as const
              ).map((t) => {
                const active = aiTarget === t.key
                return (
                  <Pressable
                    key={t.key}
                    onPress={() => {
                      haptics.selection()
                      setAiTarget(t.key)
                    }}
                    style={[
                      styles.targetChip,
                      {
                        backgroundColor: active
                          ? colors.brand.primarySoft
                          : colors.bg.cardHover,
                        borderColor: active
                          ? colors.brand.primary
                          : colors.border.default,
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
                      {t.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <TextInput
              value={aiFocusPrompt}
              onChangeText={setAiFocusPrompt}
              placeholder="강조할 관점이나 초점 (선택, 예: 병참 및 해전 전술 중심)"
              placeholderTextColor={colors.text.muted}
              style={[
                styles.focusInput,
                {
                  backgroundColor: colors.bg.input,
                  borderColor: colors.border.default,
                  color: colors.text.primary,
                },
              ]}
            />

            <Pressable
              disabled={aiNarrativeMutation.isPending}
              onPress={() => aiNarrativeMutation.mutate()}
              style={[
                styles.generateBtn,
                {
                  backgroundColor: colors.brand.primary,
                  opacity: aiNarrativeMutation.isPending ? 0.6 : 1,
                },
              ]}
            >
              {aiNarrativeMutation.isPending ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.generateBtnText}>AI가 서술을 작성 중…</Text>
                </>
              ) : (
                <>
                  <Ionicons name="flash" size={15} color="#FFFFFF" />
                  <Text style={styles.generateBtnText}>서술 생성 및 반영</Text>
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
    paddingBottom: 44,
    gap: Space.md,
  },
  parentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Space.md,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  heroCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  heroAmbientBand: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 110,
  },
  heroBanner: {
    width: '100%',
    height: 196,
  },
  heroBody: {
    padding: Space.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  metaGrid: {
    marginTop: Space.md,
    paddingTop: Space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inlineAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  listStack: {
    gap: Space.sm,
  },
  subEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.sm,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  nameBadgeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  keywordWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  keywordChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  aiSheet: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    padding: Space.xl,
    paddingBottom: 36,
    gap: Space.md,
  },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  targetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  targetChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  focusInput: {
    height: 42,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13.5,
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: Radii.sm,
    marginTop: 2,
  },
  generateBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
})
