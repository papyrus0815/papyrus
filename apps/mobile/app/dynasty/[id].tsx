import React, { useMemo, useState } from 'react'
import { Share } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useRecordVisit } from '@/src/entities/recent/recent-store'
import { dynastiesApi, personsApi, qk } from '@/src/shared/api/endpoints'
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
import {
  AvatarThumb,
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { type Peek, RecordPeek } from '@/src/widgets/country-detail/record-peek'
import { DynastyDashboard, RuleSection } from '@/src/widgets/dynasty-detail/dynasty-dashboard'
import {
  DynastySheet,
  rulesOf,
  RuleSheet,
  type SavedRule,
} from '@/src/widgets/dynasty-detail/dynasty-sheets'
import { RelatedPersonsSection } from '@/src/widgets/entity-detail/record-sections'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'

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

  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
  })
  const members = useMemo(
    () => personsQuery.data?.filter((person) => person.dynastyId === id),
    [personsQuery.data, id],
  )
  const [editing, setEditing] = useState(false)
  const [rule, setRule] = useState<{ saved: SavedRule | null } | null>(null)
  const [peeked, setPeeked] = useState<SavedRule | null>(null)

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
  const rules = rulesOf(dynasty)
  const addRule = () => setRule({ saved: null })
  const rulePeek = (picked: SavedRule): Peek => ({
    title: picked.nation.name,
    facts: [{ label: '다스린 때', value: formatEraSpan(picked) }],
    stories: [
      { title: '어떻게 다스리게 됐나', content: picked.startReason },
      { title: '어떻게 물러났나', content: picked.endReason },
      { title: '덧붙임', content: picked.notes },
    ],
    links: [
      {
        key: picked.nation.id,
        icon: 'flag-outline',
        title: picked.nation.name,
        meta: '나라 보기',
        onPress: () =>
          picked.nation.isHistorical
            ? nav.toHistoricalCountryDetail(picked.nation.id)
            : nav.toCountryDetail(picked.nation.id),
      },
    ],
    onEdit: () => setRule({ saved: picked }),
  })

  return (
    <>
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
            key: 'edit',
            label: '가문 정보 고치기',
            icon: 'create-outline',
            onPress: () => setEditing(true),
          },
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
          { key: 'overview', label: '대시보드' },
          { key: 'rules', label: '다스린 나라', count: rules.length },
          { key: 'members', label: '인물', count: dynasty.memberCount },
        ]}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        refreshing={dynastyQuery.isRefetching}
        onRefresh={() => {
          void dynastyQuery.refetch()
          void personsQuery.refetch()
        }}
      >
        {(shown) => (
          <>
            {shown === 'overview' ? (
              <>
                <DynastyDashboard
                  dynasty={dynasty}
                  rules={rules}
                  persons={members ?? []}
                  onOpenTab={setActiveTab}
                  onEdit={() => setEditing(true)}
                  onAddRule={addRule}
                  onPickRule={setPeeked}
                />
                <EntityConnectionsCard
                  kind="dynasty"
                  entityId={dynasty.id}
                  skipRelations={SHOWN_IN_TABS}
                />
              </>
            ) : null}

            {shown === 'rules' ? (
              <RuleSection rules={rules} onAdd={addRule} onPick={setPeeked} />
            ) : null}

            {shown === 'members' ? (
              <RelatedPersonsSection
                query={{ ...personsQuery, data: members }}
                searchHint="이 가문의 인물 찾기"
                startsByBirth
                inDynasty
              />
            ) : null}
          </>
        )}
      </DetailScreen>
      {peeked ? <RecordPeek peek={rulePeek(peeked)} onClose={() => setPeeked(null)} /> : null}
      {rule ? (
        <RuleSheet dynasty={dynasty} saved={rule.saved} onClose={() => setRule(null)} />
      ) : null}
      {editing ? (
        <DynastySheet
          saved={dynasty}
          persons={members ?? []}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  )
}
