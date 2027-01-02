import React, { useMemo, useState } from 'react'
import { Share } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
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
import { ActionSheet } from '@/src/shared/ui/action-sheet'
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
import { WritingPad } from '@/src/shared/ui/writing-pad'
import { DefenseTab } from '@/src/widgets/country-detail/defense-tab'
import { LineageSections } from '@/src/widgets/country-detail/lineage-sections'
import { GlanceSection } from '@/src/widgets/country-detail/glance-section'
import { LivingTab } from '@/src/widgets/country-detail/living-tab'
import { STATE_TYPES } from '@/src/widgets/country-detail/nation.lib'
import { OldCountryBasicsSheet } from '@/src/widgets/country-detail/nation-basics-sheet'
import { PoliticsTab } from '@/src/widgets/country-detail/politics-tab'
import {
  RelatedEventsSection,
  RelatedPersonsSection,
  StatehoodSection,
} from '@/src/widgets/entity-detail/record-sections'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { StorySheet } from '@/src/widgets/event-detail/story-part'

type HistCountryTab =
  | 'overview'
  | 'politics'
  | 'events'
  | 'persons'
  | 'defense'
  | 'living'

/** 나라 이야기를 이루는 글 */
const STORIES = [
  {
    key: 'description',
    title: '개요',
    icon: 'book-outline',
    placeholder: '어떤 나라였는지 한두 문단으로',
  },
  {
    key: 'foundingNote',
    title: '세워진 배경',
    icon: 'flag-outline',
    placeholder: '누가 어떤 사정으로 세웠는지',
  },
  {
    key: 'history',
    title: '역사',
    icon: 'time-outline',
    placeholder: '세워지고 사라지기까지 무슨 일이 있었는지',
  },
  {
    key: 'dissolutionNote',
    title: '무너진 까닭',
    icon: 'hourglass-outline',
    placeholder: '언제 왜 사라졌는지',
  },
] as const

type Story = (typeof STORIES)[number]

/** 국적·자리·기구로 이어진 것은 다른 탭에 모두 있다 */
const SHOWN_IN_TABS: ReadonlySet<string> = new Set([
  'person.nationality',
  'person.tenure',
  'person.reign',
  'organization.countryMembership',
])

export default function HistoricalCountryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const [activeTab, setActiveTab] = useState<HistCountryTab>('overview')
  const [century, setCentury] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [storyMenuOpen, setStoryMenuOpen] = useState(false)
  const [writing, setWriting] = useState<Story | null>(null)
  const queryClient = useQueryClient()
  const scope = useMemo(() => ({ id, isHistorical: true }), [id])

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

  // 사건·인물 탭에 있는 것은 '이어진 기록'에서 되풀이하지 않는다
  const shownIds = useMemo(
    () =>
      new Set(
        [...(eventsQuery.data ?? []), ...(personsQuery.data ?? [])].map(
          (record) => record.id,
        ),
      ),
    [eventsQuery.data, personsQuery.data],
  )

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

  const storyParts = STORIES.filter((story) => hc[story.key]).map((story) => ({
    key: story.key,
    title: story.title,
    content: hc[story.key],
    onEdit: () => setWriting(story),
  }))
  const unwritten = STORIES.filter((story) => !hc[story.key])
  const writeStory = async (story: Story, content: string | null) => {
    await historicalCountriesApi.update(hc.id, { [story.key]: content })
    await queryClient.invalidateQueries({ queryKey: qk.historicalCountries.detail(hc.id) })
  }

  return (
    <>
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
            key: 'edit',
            label: '나라 정보 고치기',
            icon: 'create-outline',
            onPress: () => setEditing(true),
          },
          ...(unwritten.length > 0
            ? [
                {
                  key: 'story',
                  label: '이야기 쓰기',
                  icon: 'book-outline' as const,
                  onPress: () => setStoryMenuOpen(true),
                },
              ]
            : []),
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
              <DetailMetaLine
                icon="calendar-outline"
                label="존속 기간"
                value={span}
                note={hc.stateType === 'OTHER' ? null : STATE_TYPES[hc.stateType]}
              />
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
          { key: 'overview', label: '대시보드' },
          { key: 'politics', label: '정치' },
          { key: 'events', label: '사건', count: eventsQuery.data?.length },
          { key: 'persons', label: '인물', count: personsQuery.data?.length },
          { key: 'defense', label: '군사·외교' },
          { key: 'living', label: '땅·살림' },
        ]}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        refreshing={hcQuery.isRefetching}
        onRefresh={() => {
          void hcQuery.refetch()
          void statehoodQuery.refetch()
          void eventsQuery.refetch()
          void personsQuery.refetch()
          void queryClient.invalidateQueries({ queryKey: qk.nationRecords.all })
        }}
      >
        {(shown) => (
          <>
            {shown === 'overview' ? (
              <>
                <GlanceSection
                  scope={scope}
                  events={eventsQuery.data ?? []}
                  personCount={personsQuery.data?.length ?? 0}
                  onOpenTab={setActiveTab}
                  onOpenCentury={(picked) => {
                    setCentury(picked)
                    setActiveTab('events')
                  }}
                />
                {storyParts.length > 0 ? (
                  <StorySheet parts={storyParts} />
                ) : (
                  <EmptyState
                    title="아직 적힌 역사가 없어요"
                    actionLabel="이야기 쓰기"
                    onAction={() => setStoryMenuOpen(true)}
                  />
                )}
                <StatehoodSection
                  founded={statehoodQuery.data?.founded ?? []}
                  dissolved={statehoodQuery.data?.dissolved ?? []}
                />
                <LineageSections country={hc} />
                <EntityConnectionsCard
                  kind="historicalCountry"
                  entityId={hc.id}
                  skipRelations={SHOWN_IN_TABS}
                  shownIds={shownIds}
                />
              </>
            ) : null}

            {shown === 'politics' ? (
              <PoliticsTab
                scope={scope}
                nationName={hc.name}
                persons={personsQuery.data ?? []}
              />
            ) : null}
            {shown === 'defense' ? <DefenseTab scope={scope} nationName={hc.name} /> : null}
            {shown === 'living' ? (
              <LivingTab
                scope={scope}
                nationName={hc.name}
                persons={personsQuery.data ?? []}
              />
            ) : null}
            {shown === 'events' ? (
              <RelatedEventsSection
                query={eventsQuery}
                century={century}
                onPickCentury={setCentury}
              />
            ) : null}
            {shown === 'persons' ? (
              <RelatedPersonsSection query={personsQuery} nationName={hc.name} />
            ) : null}
          </>
        )}
      </DetailScreen>
      {editing ? (
        <OldCountryBasicsSheet country={hc} onClose={() => setEditing(false)} />
      ) : null}
      <ActionSheet
        visible={storyMenuOpen}
        title="무슨 이야기를 쓸까요?"
        actions={unwritten.map((story) => ({
          key: story.key,
          label: story.title,
          icon: story.icon,
          onPress: () => setWriting(story),
        }))}
        onClose={() => setStoryMenuOpen(false)}
      />
      {writing ? (
        <WritingPad
          heading={writing.title}
          initialTitle={null}
          original={hc[writing.key] ?? ''}
          placeholder={writing.placeholder}
          onSave={({ content }) => writeStory(writing, content)}
          onRemove={() => writeStory(writing, null)}
          onClose={() => setWriting(null)}
        />
      ) : null}
    </>
  )
}
