import React, { useState } from 'react'
import { Share } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useRecordVisit } from '@/src/entities/recent/recent-store'
import { dynastiesApi, entityGraphApi, qk } from '@/src/shared/api/endpoints'
import { formatEraSpan } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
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
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { StorySheet } from '@/src/widgets/event-detail/story-part'

/** 구성원은 인물 탭에 모두 있다 */
const SHOWN_IN_TABS: ReadonlySet<string> = new Set(['person.dynasty'])

type DynastyTab = 'overview' | 'rules' | 'members'

export default function DynastyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const [activeTab, setActiveTab] = useState<DynastyTab>('overview')

  const dynastyQuery = useQuery({
    queryKey: qk.dynasties.detail(id),
    queryFn: () => dynastiesApi.getDetail(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('dynasty', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)

  // 구성원의 생몰은 이어진 기록에만 실려 온다
  const connectionsQuery = useQuery({
    queryKey: qk.entityGraph.connections('dynasty', id),
    queryFn: () => entityGraphApi.getConnections('dynasty', id),
    enabled: Boolean(id),
  })
  const memberSpans = new Map(
    (connectionsQuery.data?.edges ?? []).map(({ target }) => [
      target.id,
      target.subtitle,
    ]),
  )

  const visited = dynastyQuery.data
  useRecordVisit(
    visited
      ? {
          kind: 'dynasty',
          id: visited.id,
          title: visited.name,
          subtitle: formatEraSpan(visited) ?? '가문',
          imageUrl: visited.crestImageUrl || visited.thumbnailUrl,
        }
      : null,
  )

  if (dynastyQuery.isLoading || dynastyQuery.isError || !dynastyQuery.data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg.canvas }}>
        <ScreenHeader title="왕조 · 가문" onBack={() => nav.back()} />
        {dynastyQuery.isLoading ? (
          <LoadingState />
        ) : (
          <ErrorState
            error={dynastyQuery.error}
            onRetry={() => void dynastyQuery.refetch()}
          />
        )}
      </SafeAreaView>
    )
  }

  const dynasty = dynastyQuery.data
  const span = formatEraSpan(dynasty)
  const { founder } = dynasty
  const founderName = founder
    ? formatPersonDisplayName(founder)
    : dynasty.founderText
  const rules = [
    ...dynasty.historicalRules.map((rule) => ({
      key: rule.id,
      name: rule.historicalCountryName,
      span: formatEraSpan(rule),
      open: () => nav.toHistoricalCountryDetail(rule.historicalCountryId),
    })),
    ...dynasty.modernRules.map((rule) => ({
      key: rule.id,
      name: rule.countryName,
      span: formatEraSpan(rule),
      open: () => nav.toCountryDetail(rule.countryId),
    })),
  ]
  const members = dynasty.members ?? []

  return (
    <DetailScreen
      title={dynasty.name}
      saved={isSaved}
      onToggleSaved={() =>
        toggleBookmark({
          kind: 'dynasty',
          id: dynasty.id,
          title: dynasty.name,
          subtitle: span ?? `인물 ${dynasty.memberCount}명`,
          badge: '가문',
          imageUrl: dynasty.crestImageUrl || dynasty.thumbnailUrl,
        })
      }
      actions={[
        {
          key: 'share',
          label: '공유',
          icon: 'share-outline',
          onPress: () => {
            void Share.share({
              message: `${dynasty.name}${span ? ` (${span})` : ''} · 인물 ${dynasty.memberCount}명`,
            })
          },
        },
      ]}
      summary={
        <>
          <DetailHeading
            leading={
              <AvatarThumb
                uri={dynasty.crestImageUrl || dynasty.thumbnailUrl}
                name={dynasty.name}
                size={64}
              />
            }
            title={dynasty.name}
            subtitles={[dynasty.motto ? `“${dynasty.motto}”` : null]}
          />
          {span || dynasty.originPlace || founderName ? (
            <DetailMetaStack>
              {span ? (
                <DetailMetaLine icon="calendar-outline" label="이어진 기간" value={span} />
              ) : null}
              {dynasty.originPlace ? (
                <DetailMetaLine
                  icon="location-outline"
                  label="발상지"
                  value={dynasty.originPlace}
                  note="발상지"
                />
              ) : null}
              {founderName ? (
                <DetailMetaLine
                  icon="person-outline"
                  label="시조"
                  value={founderName}
                  note="시조"
                  onPress={
                    founder ? () => nav.toPersonDetail(founder.id) : undefined
                  }
                />
              ) : null}
            </DetailMetaStack>
          ) : null}
        </>
      }
      tabs={[
        { key: 'overview', label: '개요' },
        { key: 'rules', label: '다스린 나라', count: rules.length },
        { key: 'members', label: '인물', count: dynasty.memberCount },
      ]}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      refreshing={dynastyQuery.isRefetching}
      onRefresh={() => void dynastyQuery.refetch()}
    >
      {(shown) => (
        <>
          {shown === 'overview' ? (
            <>
              {dynasty.description ? (
                <StorySheet
                  parts={[
                    { key: 'description', title: '개요', content: dynasty.description },
                  ]}
                />
              ) : (
                <EmptyState
                  title="아직 적힌 이야기가 없어요"
                />
              )}
              <EntityConnectionsCard
                kind="dynasty"
                entityId={dynasty.id}
                skipRelations={SHOWN_IN_TABS}
              />
            </>
          ) : null}

          {shown === 'rules' ? (
            rules.length > 0 ? (
              <DetailSection
                icon="flag-outline"
                title="다스린 나라"
                count={rules.length}
              >
                <RowGroup
                  items={rules}
                  keyOf={(rule) => rule.key}
                  renderRow={(rule) => (
                    <ListRow
                      leading={
                        <AvatarThumb name={rule.name} size={44} rounded={false} />
                      }
                      title={rule.name}
                      meta={rule.span}
                      onPress={rule.open}
                    />
                  )}
                />
              </DetailSection>
            ) : (
              <EmptyState
                title="아직 다스린 나라 기록이 없어요"
              />
            )
          ) : null}

          {shown === 'members' ? (
            members.length > 0 ? (
              <DetailSection
                icon="people-outline"
                title="인물"
                count={dynasty.memberCount}
              >
                <RowGroup
                  items={members}
                  keyOf={(member) => member.id}
                  renderRow={(member) => {
                    const memberName = formatPersonDisplayName(member)
                    return (
                      <ListRow
                        leading={
                          <AvatarThumb
                            uri={member.profileImageUrl}
                            name={memberName}
                            size={44}
                          />
                        }
                        title={memberName}
                        meta={memberSpans.get(member.id)}
                        onPress={() => nav.toPersonDetail(member.id)}
                      />
                    )
                  }}
                />
              </DetailSection>
            ) : (
              <EmptyState
                title="아직 이어진 인물이 없어요"
              />
            )
          ) : null}
        </>
      )}
    </DetailScreen>
  )
}
