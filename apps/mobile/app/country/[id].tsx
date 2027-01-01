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
import type { Country } from '@/src/shared/api/types'
import { formatEraSpan } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  DetailHeading,
  DetailMetaLine,
  DetailMetaStack,
  DetailScreen,
} from '@/src/shared/ui/detail-screen'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup } from '@/src/shared/ui/list-row'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { DefenseTab } from '@/src/widgets/country-detail/defense-tab'
import { GlanceSection } from '@/src/widgets/country-detail/glance-section'
import { LivingTab } from '@/src/widgets/country-detail/living-tab'
import { countText } from '@/src/widgets/country-detail/nation.lib'
import { CountryBasicsSheet } from '@/src/widgets/country-detail/nation-basics-sheet'
import { PoliticsTab } from '@/src/widgets/country-detail/politics-tab'
import {
  RelatedEventsSection,
  RelatedPersonsSection,
  StatehoodSection,
} from '@/src/widgets/entity-detail/record-sections'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'

type CountryTab = 'overview' | 'politics' | 'events' | 'persons' | 'defense' | 'living'
type LinkedCountry = NonNullable<Country['historicalCountries']>[number]

/** 웹 나라 상세와 같은 세 갈래(직계 전신·역사 유산·구성 정치체)를 쉬운 말로 */
const LINK_GROUPS = [
  { kind: 'PREDECESSOR', title: '바로 앞 나라', icon: 'git-commit-outline' },
  { kind: 'HERITAGE', title: '지나온 나라', icon: 'hourglass-outline' },
  { kind: 'CONSTITUENT', title: '이 땅에 있던 나라', icon: 'grid-outline' },
] as const

const LINKED_FIRST_VISIBLE = 12

/** 국적·자리·기구로 이어진 것은 다른 탭에 모두 있다 */
const SHOWN_IN_TABS: ReadonlySet<string> = new Set([
  'person.nationality',
  'person.tenure',
  'person.reign',
  'organization.countryMembership',
])

function groupLinkedCountries(linked: LinkedCountry[]) {
  const known = LINK_GROUPS.map((group) => ({
    ...group,
    items: linked.filter((item) => item.linkKind === group.kind),
  })).filter((group) => group.items.length > 0)
  const groupedCount = known.reduce((total, group) => total + group.items.length, 0)
  if (groupedCount === linked.length && known.length > 0) return known
  return linked.length > 0
    ? [
        {
          kind: 'ALL',
          title: '옛 나라',
          icon: 'hourglass-outline' as const,
          items: linked,
        },
      ]
    : []
}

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
  const linkedGroups = groupLinkedCountries(country.historicalCountries ?? [])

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
          { key: 'overview', label: '개요' },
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
                {linkedGroups.map((group) => (
                  <DetailSection
                    key={group.kind}
                    icon={group.icon}
                    title={group.title}
                    count={group.items.length}
                  >
                    <RowGroup
                      items={group.items}
                      keyOf={(item) => item.id}
                      firstVisible={LINKED_FIRST_VISIBLE}
                      renderRow={(item) => (
                        <ListRow
                          leading={
                            <AvatarThumb
                              uri={item.thumbnailUrl}
                              name={item.name}
                              size={44}
                              rounded={false}
                            />
                          }
                          title={item.name}
                          meta={formatEraSpan(item) ?? '존속 연대 미상'}
                          onPress={() => nav.toHistoricalCountryDetail(item.id)}
                        />
                      )}
                    />
                  </DetailSection>
                ))}
                {linkedGroups.length === 0 ? (
                  <EmptyState
                    title="아직 이어진 옛 나라가 없어요"
                  />
                ) : null}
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
              <LivingTab scope={scope} nationName={country.name} />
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
