import React, { useMemo, useState } from 'react'
import { Share } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useRecordVisit } from '@/src/entities/recent/recent-store'
import {
  countriesApi,
  eventsApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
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
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { DefenseTab } from '@/src/widgets/country-detail/defense-tab'
import { GlanceSection } from '@/src/widgets/country-detail/glance-section'
import { LivingTab } from '@/src/widgets/country-detail/living-tab'
import { countText } from '@/src/widgets/country-detail/nation.lib'
import { CountryBasicsSheet } from '@/src/widgets/country-detail/nation-basics-sheet'
import { PastNations } from '@/src/widgets/country-detail/past-nations'
import { PoliticsTab } from '@/src/widgets/country-detail/politics-tab'
import {
  RelatedEventsSection,
  RelatedPersonsSection,
  StatehoodSection,
} from '@/src/widgets/entity-detail/record-sections'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'

type CountryTab = 'overview' | 'politics' | 'events' | 'persons' | 'defense' | 'living'

/** 국적·자리·기구로 이어진 것은 다른 탭에 모두 있다 */
const SHOWN_IN_TABS: ReadonlySet<string> = new Set([
  'person.nationality',
  'person.tenure',
  'person.reign',
  'organization.countryMembership',
])

export default function CountryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const [activeTab, setActiveTab] = useState<CountryTab>('overview')
  const [century, setCentury] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const queryClient = useQueryClient()
  const scope = useMemo(() => ({ id, isHistorical: false }), [id])

  const countryQuery = useQuery({
    queryKey: qk.countries.detail(id),
    queryFn: () => countriesApi.getById(id),
    enabled: Boolean(id),
  })

  const statehoodQuery = useQuery({
    queryKey: qk.events.statehood(`country:${id}`),
    queryFn: () => eventsApi.getStatehood({ countryId: id }),
    enabled: Boolean(id),
  })

  // countryIds가 아니라 countryId로 물어야 서버가 이어진 옛 나라의 사건까지 합쳐 준다
  const eventsQuery = useQuery({
    queryKey: qk.events.list({
      countryId: id,
      limit: 'all',
      includeSubEvents: true,
    }),
    queryFn: () =>
      eventsApi.getAll({
        countryId: id,
        limit: 'all',
        includeSubEvents: true,
      }),
    enabled: Boolean(id),
  })

  const personsQuery = useQuery({
    queryKey: qk.persons.byCountry(id),
    queryFn: () => personsApi.getByCountry(id),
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
    state.isBookmarked('country', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)

  const visited = countryQuery.data
  useRecordVisit(
    visited
      ? {
          kind: 'country',
          id: visited.id,
          title: visited.name,
          subtitle: '오늘날 나라',
          imageUrl: visited.thumbnailUrl,
          emoji: visited.flagEmoji,
        }
      : null,
  )

  if (countryQuery.isLoading || countryQuery.isError || !countryQuery.data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg.canvas }}>
        <ScreenHeader title="나라" onBack={() => nav.back()} />
        {countryQuery.isLoading ? (
          <LoadingState />
        ) : (
          <ErrorState
            error={countryQuery.error}
            onRetry={() => void countryQuery.refetch()}
          />
        )}
      </SafeAreaView>
    )
  }

  const country = countryQuery.data
  const nameWithFlag = `${country.flagEmoji ? `${country.flagEmoji} ` : ''}${country.name}`

  return (
    <>
      <DetailScreen
        title={country.name}
        saved={isSaved}
        onToggleSaved={() =>
          toggleBookmark({
            kind: 'country',
            id: country.id,
            title: country.name,
            emoji: country.flagEmoji,
            subtitle: country.capital ? `수도 ${country.capital}` : country.fullName,
            badge: '오늘날 나라',
            imageUrl: country.thumbnailUrl,
          })
        }
        actions={[
          {
            key: 'edit',
            label: '나라 정보 고치기',
            icon: 'create-outline',
            onPress: () => setEditing(true),
          },
          {
            key: 'event',
            label: '이 나라의 사건 등록',
            icon: 'add-circle-outline',
            onPress: () => nav.toEventCreate(country.id),
          },
          {
            key: 'person',
            label: '이 나라의 인물 등록',
            icon: 'person-add-outline',
            onPress: () => nav.toPersonCreate(country.id),
          },
          {
            key: 'share',
            label: '공유',
            icon: 'share-outline',
            onPress: () => {
              void Share.share({
                message: `${nameWithFlag}${
                  country.capital ? ` · 수도 ${country.capital}` : ''
                }`,
              })
            },
          },
        ]}
        summary={
          <>
            <DetailHeading
              leading={
                <AvatarThumb
                  uri={country.thumbnailUrl}
                  emoji={country.flagEmoji}
                  name={country.name}
                  size={64}
                  rounded={false}
                />
              }
              title={country.name}
              subtitles={[
                country.fullName,
                // 이름과 똑같은 말을 두 번 적지 않는다
                country.localName === country.name ? null : country.localName,
              ]}
            />
            <DetailMetaStack>
              {country.capital ? (
                <DetailMetaLine
                  icon="business-outline"
                  label="수도"
                  value={country.capital}
                  note="수도"
                />
              ) : null}
              {country.population ? (
                <DetailMetaLine
                  icon="people-outline"
                  label="인구"
                  value={`${countText(Number(country.population))}명`}
                  note="인구"
                />
              ) : null}
              {country.areaSqKm ? (
                <DetailMetaLine
                  icon="map-outline"
                  label="면적"
                  value={`${country.areaSqKm.toLocaleString()} km²`}
                  note="면적"
                />
              ) : null}
              {country.isoCode ? (
                <DetailMetaLine
                  icon="flag-outline"
                  label="국가 코드"
                  value={country.isoCode}
                  note="국가 코드"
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
        refreshing={countryQuery.isRefetching}
        onRefresh={() => {
          void countryQuery.refetch()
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
                <StatehoodSection
                  founded={statehoodQuery.data?.founded ?? []}
                  dissolved={statehoodQuery.data?.dissolved ?? []}
                />
                <PastNations linked={country.historicalCountries ?? []} />
                <EntityConnectionsCard
                  kind="country"
                  entityId={country.id}
                  skipRelations={SHOWN_IN_TABS}
                  shownIds={shownIds}
                />
              </>
            ) : null}

            {shown === 'politics' ? (
              <PoliticsTab
                scope={scope}
                nationName={country.name}
                persons={personsQuery.data ?? []}
              />
            ) : null}
            {shown === 'defense' ? (
              <DefenseTab scope={scope} nationName={country.name} />
            ) : null}
            {shown === 'living' ? (
              <LivingTab
                scope={scope}
                nationName={country.name}
                persons={personsQuery.data ?? []}
              />
            ) : null}
            {shown === 'events' ? (
              <RelatedEventsSection
                query={eventsQuery}
                century={century}
                onPickCentury={setCentury}
                onAdd={() => nav.toEventCreate(country.id)}
              />
            ) : null}
            {shown === 'persons' ? (
              <RelatedPersonsSection
                query={personsQuery}
                onAdd={() => nav.toPersonCreate(country.id)}
              />
            ) : null}
          </>
        )}
      </DetailScreen>
      {editing ? (
        <CountryBasicsSheet country={country} onClose={() => setEditing(false)} />
      ) : null}
    </>
  )
}
