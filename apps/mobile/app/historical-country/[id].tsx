import React from 'react'
import {
  RefreshControl,
  ScrollView,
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
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export default function HistoricalCountryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()

  const hcQuery = useQuery({
    queryKey: qk.historicalCountries.detail(id),
    queryFn: () => historicalCountriesApi.getById(id),
    enabled: Boolean(id),
  })

  const eventsQuery = useQuery({
    queryKey: qk.events.list({
      historicalCountryIds: id,
      limit: 25,
      includeSubEvents: true,
    }),
    queryFn: () =>
      eventsApi.getAll({
        historicalCountryIds: id,
        limit: 25,
        includeSubEvents: true,
      }),
    enabled: Boolean(id),
  })

  const personsQuery = useQuery({
    queryKey: qk.persons.byHistoricalCountry(id),
    queryFn: () => personsApi.getByHistoricalCountry(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((s) =>
    s.isBookmarked('historicalCountry', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark)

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
        <ErrorState error={hcQuery.error} onRetry={() => void hcQuery.refetch()} />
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
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={hcQuery.isRefetching}
            onRefresh={() => {
              void hcQuery.refetch()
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
            { backgroundColor: colors.bg.card, borderColor: colors.border.default },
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
                <Text style={[Typography.bodySm, { color: colors.text.secondary, marginTop: 2 }]}>
                  {hc.enName}
                </Text>
              ) : null}
              <Text style={[Typography.caption, { color: colors.text.accent, marginTop: 4 }]}>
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

        {personsQuery.data && personsQuery.data.length > 0 ? (
          <View style={styles.group}>
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              소속 인물 ({personsQuery.data.length})
            </Text>
            <View style={styles.stack}>
              {personsQuery.data.slice(0, 15).map((p) => (
                <PersonCard key={p.id} person={p} />
              ))}
            </View>
          </View>
        ) : null}

        {eventsQuery.data && eventsQuery.data.length > 0 ? (
          <View style={styles.group}>
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              관련 사건 ({eventsQuery.data.length})
            </Text>
            <View style={styles.stack}>
              {eventsQuery.data.map((ev) => (
                <EventCard key={ev.id} event={ev} />
              ))}
            </View>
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
    gap: Space.lg,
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
  group: {
    gap: Space.md,
  },
  stack: {
    gap: Space.sm,
  },
})
