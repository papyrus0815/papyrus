import React, { useState } from 'react'
import { Share } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useRecordVisit } from '@/src/entities/recent/recent-store'
import {
  eventsApi,
  historicalCountriesApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import { formatEraSpan, formatStructuredDate } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  DetailHeading,
  DetailMetaLine,
  DetailMetaStack,
  DetailScreen,
} from '@/src/shared/ui/detail-screen'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import {
  RelatedEventsSection,
  RelatedPersonsSection,
  StatehoodSection,
} from '@/src/widgets/entity-detail/record-sections'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { StorySheet } from '@/src/widgets/event-detail/story-part'

type HistCountryTab = 'overview' | 'events' | 'persons'

/** 국적만으로 이어진 사람은 인물 탭에 모두 있다 */
const SHOWN_IN_TABS: ReadonlySet<string> = new Set(['person.nationality'])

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

  const visited = hcQuery.data
  useRecordVisit(
    visited
      ? {
          kind: 'historicalCountry',
          id: visited.id,
          title: visited.name,
          subtitle: formatEraSpan(visited) ?? '옛 나라',
          imageUrl: visited.thumbnailUrl,
        }
      : null,
  )

  if (hcQuery.isLoading || hcQuery.isError || !hcQuery.data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg.canvas }}>
        <ScreenHeader title="옛 나라" onBack={() => nav.back()} />
        {hcQuery.isLoading ? (
          <LoadingState />
        ) : (
          <ErrorState
            error={hcQuery.error}
            onRetry={() => void hcQuery.refetch()}
          />
        )}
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
  const span =
    start && !end
      ? `${start}부터`
      : start || end
        ? `${start ?? '?'} – ${end}`
        : '존속 연대 미상'

  const storyParts = [
    { key: 'description', title: '개요', content: hc.description },
    { key: 'founding', title: '세워진 배경', content: hc.foundingNote },
    { key: 'history', title: '역사', content: hc.history },
    { key: 'dissolution', title: '무너진 까닭', content: hc.dissolutionNote },
  ].filter((part) => Boolean(part.content))

  return (
    <DetailScreen
      title={hc.name}
      saved={isSaved}
      onToggleSaved={() =>
        toggleBookmark({
          kind: 'historicalCountry',
          id: hc.id,
          title: hc.name,
          subtitle: span,
          badge: '옛 나라',
          imageUrl: hc.thumbnailUrl,
        })
      }
      actions={[
        {
          key: 'share',
          label: '공유',
          icon: 'share-outline',
          onPress: () => {
            void Share.share({
              message: `${hc.name}${hc.enName ? ` (${hc.enName})` : ''} · ${span}`,
            })
          },
        },
      ]}
      summary={
        <>
          <DetailHeading
            leading={
              <AvatarThumb
                uri={hc.thumbnailUrl}
                name={hc.name}
                size={64}
                rounded={false}
              />
            }
            title={hc.name}
            subtitles={[hc.enName]}
          />
          <DetailMetaStack>
            <DetailMetaLine icon="calendar-outline" label="존속 기간" value={span} />
            {hc.nameOrigin ? (
              <DetailMetaLine
                icon="text-outline"
                label="나라 이름의 유래"
                value={hc.nameOrigin}
              />
            ) : null}
          </DetailMetaStack>
        </>
      }
      tabs={[
        { key: 'overview', label: '개요' },
        { key: 'events', label: '사건', count: eventsQuery.data?.length },
        { key: 'persons', label: '인물', count: personsQuery.data?.length },
      ]}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      refreshing={hcQuery.isRefetching}
      onRefresh={() => {
        void hcQuery.refetch()
        void statehoodQuery.refetch()
        void eventsQuery.refetch()
        void personsQuery.refetch()
      }}
    >
      {(shown) => (
        <>
          {shown === 'overview' ? (
            <>
              {storyParts.length > 0 ? (
                <StorySheet parts={storyParts} />
              ) : (
                <EmptyState
                  title="아직 적힌 역사가 없어요"
                />
              )}
              <StatehoodSection
                founded={statehoodQuery.data?.founded ?? []}
                dissolved={statehoodQuery.data?.dissolved ?? []}
              />
              <EntityConnectionsCard
                kind="historicalCountry"
                entityId={hc.id}
                skipRelations={SHOWN_IN_TABS}
              />
            </>
          ) : null}
          {shown === 'events' ? <RelatedEventsSection query={eventsQuery} /> : null}
          {shown === 'persons' ? (
            <RelatedPersonsSection query={personsQuery} />
          ) : null}
        </>
      )}
    </DetailScreen>
  )
}
