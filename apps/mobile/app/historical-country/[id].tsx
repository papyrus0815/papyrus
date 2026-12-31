import React, { useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { EventCard } from '@/src/entities/event/event-card'
import { PersonCard } from '@/src/entities/person/person-card'
import {
  eventsApi,
  historicalCountriesApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import { formatStructuredDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type HistCountryTab = 'overview' | 'events' | 'persons'

export default function HistoricalCountryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const [activeTab, setActiveTab] = useState<HistCountryTab>('overview')

  const hcQuery = useQuery({
    queryKey: qk.historicalCountries.detail(id),
    queryFn: () => historicalCountriesApi.getById(id),
    enabled: Boolean(id),
  })

  const statehoodQuery = useQuery({
    queryKey: qk.events.statehood(`hc:${id}`),
    queryFn: () => eventsApi.getStatehood({ historicalCountryId: id }),
    enabled: Boolean(id),
  })

  const eventsQuery = useQuery({
    queryKey: qk.events.list({
      historicalCountryIds: id,
      limit: 'all',
      includeSubEvents: true,
    }),
    queryFn: () =>
      eventsApi.getAll({
        historicalCountryIds: id,
        limit: 'all',
        includeSubEvents: true,
      }),
    enabled: Boolean(id),
  })

  const personsQuery = useQuery({
    queryKey: qk.persons.byHistoricalCountry(id),
    queryFn: () => personsApi.getByHistoricalCountry(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('historicalCountry', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)

  if (hcQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="역사 국가" onBack={() => nav.back()} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (hcQuery.isError || !hcQuery.data) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="역사 국가" onBack={() => nav.back()} />
        <ErrorState
          error={hcQuery.error}
          onRetry={() => void hcQuery.refetch()}
        />
      </SafeAreaView>
    )
  }

  const hc = hcQuery.data
  const start = formatStructuredDate({
    era: hc.startEra,
    year: hc.startYear,
    month: hc.startMonth,
    day: hc.startDay,
  })
  const end = formatStructuredDate({
    era: hc.endEra,
    year: hc.endYear,
    month: hc.endMonth,
    day: hc.endDay,
  })
  const span = start || end ? `${start ?? '?'} — ${end ?? '?'}` : '존속 연대 미상'

  const eventsList = eventsQuery.data ?? []
  const personsList = personsQuery.data ?? []
  const foundedEvents = statehoodQuery.data?.founded ?? []
  const dissolvedEvents = statehoodQuery.data?.dissolved ?? []

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={hc.name}
        subtitle={span}
        onBack={() => nav.back()}
        right={
          <>
            <HeaderIconButton
              icon="share-outline"
              label="공유"
              onPress={() => {
                void Share.share({
                  message: `${hc.name}${hc.enName ? ` (${hc.enName})` : ''} · ${span}`,
                })
              }}
            />
            <HeaderIconButton
              icon={isSaved ? 'bookmark' : 'bookmark-outline'}
              active={isSaved}
              label="북마크"
              onPress={() => {
                toggleBookmark({
                  kind: 'historicalCountry',
                  id: hc.id,
                  title: hc.name,
                  subtitle: span,
                  badge: '역사국가',
                  imageUrl: hc.thumbnailUrl,
                })
              }}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={hcQuery.isRefetching}
            onRefresh={() => {
              void hcQuery.refetch()
              void statehoodQuery.refetch()
              void eventsQuery.refetch()
              void personsQuery.refetch()
            }}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.bg.card,
              borderColor: colors.border.default,
            },
          ]}
        >
          <View style={styles.heroRow}>
            <AvatarThumb
              uri={hc.thumbnailUrl}
              name={hc.name}
              size={64}
              rounded={false}
            />
            <View style={styles.flex}>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                {hc.name}
              </Text>
              {hc.enName ? (
                <Text
                  style={[
                    Typography.bodySm,
                    { color: colors.text.secondary, marginTop: 2 },
                  ]}
                >
                  {hc.enName}
                </Text>
              ) : null}
              <Text
                style={[
                  Typography.caption,
                  { color: colors.text.accent, marginTop: 4 },
                ]}
              >
                {span}
              </Text>
            </View>
          </View>
          {hc.nameOrigin ? (
            <Text style={[Typography.caption, { color: colors.text.muted }]}>
              국호 유래: {hc.nameOrigin}
            </Text>
          ) : null}
        </View>

        {/* 건국 · 멸망 사건 배너 */}
        {foundedEvents.length > 0 || dissolvedEvents.length > 0 ? (
          <View style={styles.statehoodRow}>
            {foundedEvents.map((ev) => (
              <Pressable
                key={`f-${ev.id}`}
                onPress={() => nav.toEventDetail(ev.id)}
                style={[
                  styles.statehoodCard,
                  {
                    backgroundColor: colors.brand.primarySoft,
                    borderColor: colors.brand.primaryBorder,
                  },
                ]}
              >
                <Text
                  style={[Typography.micro, { color: colors.brand.primary }]}
                >
                  성립 · 건국 사건
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.titleSm,
                    { color: colors.text.primary, marginTop: 2 },
                  ]}
                >
                  {ev.title}
                </Text>
              </Pressable>
            ))}
            {dissolvedEvents.map((ev) => (
              <Pressable
                key={`d-${ev.id}`}
                onPress={() => nav.toEventDetail(ev.id)}
                style={[
                  styles.statehoodCard,
                  {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  멸망 · 해체 사건
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.titleSm,
                    { color: colors.text.primary, marginTop: 2 },
                  ]}
                >
                  {ev.title}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* 3탭 세그먼트 */}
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
              { key: 'overview', label: '역사 서술', badge: 0 },
              { key: 'events', label: '관련 사건', badge: eventsList.length },
              { key: 'persons', label: '소속 인물', badge: personsList.length },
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
                  style={[
                    Typography.caption,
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

        {activeTab === 'overview' ? (
          <View style={styles.stack}>
            {hc.description ? (
              <SectionCard title="개요">
                <RichContent content={hc.description} />
              </SectionCard>
            ) : null}

            {hc.foundingNote ? (
              <SectionCard title="성립 배경">
                <RichContent content={hc.foundingNote} />
              </SectionCard>
            ) : null}

            {hc.history ? (
              <SectionCard title="역사 서술">
                <RichContent content={hc.history} />
              </SectionCard>
            ) : null}

            {hc.dissolutionNote ? (
              <SectionCard title="멸망 · 전환">
                <RichContent content={hc.dissolutionNote} />
              </SectionCard>
            ) : null}

            {!hc.description &&
            !hc.foundingNote &&
            !hc.history &&
            !hc.dissolutionNote ? (
              <EmptyState
                ionicon="document-text-outline"
                title="작성된 역사 서술이 없습니다"
              />
            ) : null}

            <EntityConnectionsCard kind="historicalCountry" entityId={hc.id} />
          </View>
        ) : null}

        {activeTab === 'events' ? (
          <View style={styles.stack}>
            {eventsList.length === 0 ? (
              <EmptyState
                ionicon="book-outline"
                title="연결된 관련 사건이 없습니다"
              />
            ) : (
              eventsList.map((ev) => <EventCard key={ev.id} event={ev} />)
            )}
          </View>
        ) : null}

        {activeTab === 'persons' ? (
          <View style={styles.stack}>
            {personsList.length === 0 ? (
              <EmptyState
                ionicon="people-outline"
                title="연결된 소속 인물이 없습니다"
              />
            ) : (
              personsList.map((personItem) => (
                <PersonCard key={personItem.id} person={personItem} />
              ))
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    padding: Space.lg,
    paddingBottom: 40,
    gap: 13,
  },
  heroCard: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Space.lg,
    gap: Space.sm,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  statehoodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statehoodCard: {
    flex: 1,
    minWidth: '46%',
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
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
  },
  stack: {
    gap: Space.sm,
  },
})
