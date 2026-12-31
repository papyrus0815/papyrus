import React, { useState } from 'react'
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { EventDomainMark } from '@/src/entities/event/event-card'
import { formatPersonCountry } from '@/src/entities/person/person-country'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import {
  formatEraSpan,
  formatEventDate,
  formatPersonLifespan,
  formatStructuredDate,
  sortByStart,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  DetailHeading,
  DetailMetaLine,
  DetailMetaStack,
  DetailScreen,
} from '@/src/shared/ui/detail-screen'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { StorySheet } from '@/src/widgets/event-detail/story-part'
import { NativeFamilyTree } from '@/src/widgets/family-tree/native-family-tree'
import { Typography } from '@/src/shared/theme/tokens'

type PersonTab = 'bio' | 'family' | 'tenure' | 'events'

const DEATH_TYPE_LABELS: Record<string, string> = {
  NATURAL: '자연사',
  ILLNESS: '병사',
  ASSASSINATION: '암살·피살',
  EXECUTION: '처형·사형',
  BATTLE: '전사',
  ACCIDENT: '사고사',
  SUICIDE: '자결·자살',
  UNKNOWN: '사망유형 미상',
  OTHER: '기타',
}

const NICKNAME_TYPE_LABELS: Record<string, string> = {
  EPITHET: '이칭·별호',
  TEMPLE_NAME: '묘호',
  POSTHUMOUS_NAME: '시호',
  COURTESY_NAME: '자(字)',
  ART_NAME: '호(號)',
  PEN_NAME: '필명',
  HONORIFIC: '존칭',
  COURT_TITLE: '궁호·관칭',
  BIRTH_NAME: '아명·본명',
  CHILDHOOD_NAME: '아명',
  PSEUDONYM: '가명',
  PET_NAME: '애칭',
  PEJORATIVE: '멸칭',
  OTHER: '별칭',
}

const AFFILIATION_LABELS: Record<string, string> = {
  CITIZENSHIP: '국적·신민',
  ALLEGIANCE: '충성·봉사',
  PRIMARY_RESIDENCE: '주요 거주',
  EXILE: '망명지',
  ORIGIN: '출신',
}

/** 부호 있는 연도(기원전은 음수)를 읽기 쉬운 말로 */
function formatSignedYear(signedYear: number): string {
  return signedYear < 0 ? `기원전 ${-signedYear}년` : `${signedYear}년`
}

/** '아카이아 공국' + '공국 군주'처럼 맞닿은 말이 같으면 한 번만 쓴다 */
function joinRealmTitle(realm: string | null | undefined, title: string): string {
  if (!realm) return title
  const lastRealmWord = realm.split(' ').at(-1)
  const [firstTitleWord, ...restWords] = title.split(' ')
  return restWords.length > 0 && firstTitleWord === lastRealmWord
    ? `${realm} ${restWords.join(' ')}`
    : `${realm} ${title}`
}

export default function PersonDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<PersonTab>('bio')
  const [includeCollaterals, setIncludeCollaterals] = useState(false)

  const detailQuery = useQuery({
    queryKey: qk.persons.detail(id),
    queryFn: () => personsApi.getDetail(id),
    enabled: Boolean(id),
  })

  const familyTreeQuery = useQuery({
    queryKey: [...qk.persons.familyTree(id), includeCollaterals] as const,
    queryFn: () => personsApi.getFamilyTree(id, includeCollaterals),
    enabled: Boolean(id) && activeTab === 'family',
  })

  const reignAdjacencyQuery = useQuery({
    queryKey: qk.persons.reignAdjacency(id),
    queryFn: () => personsApi.getReignAdjacency(id, 'succession'),
    enabled: Boolean(id) && activeTab === 'tenure',
  })

  const contemporariesQuery = useQuery({
    queryKey: qk.persons.contemporaries(id),
    queryFn: () => personsApi.getContemporaries(id, 25),
    enabled: Boolean(id) && activeTab === 'tenure',
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('person', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)

  const deleteMutation = useMutation({
    mutationFn: () => personsApi.remove(id),
    onSuccess: async () => {
      removeBookmark('person', id)
      await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      haptics.success()
      nav.back()
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('인물 삭제 실패', formatErrorMessage(err))
    },
  })

  const person = detailQuery.data

  const handleDelete = () => {
    if (!person) return
    const disp = formatPersonDisplayName(person)
    Alert.alert(
      '인물 삭제',
      `'${disp}' 인물을 영구 삭제하시겠습니까?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(),
        },
      ],
    )
  }

  if (detailQuery.isLoading || detailQuery.isError || !person) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg.canvas }}>
        <ScreenHeader title="인물" onBack={() => nav.back()} />
        {detailQuery.isLoading ? (
          <LoadingState />
        ) : (
          <ErrorState
            error={detailQuery.error}
            onRetry={() => void detailQuery.refetch()}
          />
        )}
      </SafeAreaView>
    )
  }

  const displayName = formatPersonDisplayName(person)
  const lifespan = formatPersonLifespan(person)
  const birthFull = person.isBirthDateUnknown
    ? '출생일 미상'
    : formatStructuredDate({
        era: person.birthEra,
        year: person.birthYear,
        month: person.birthMonth,
        day: person.birthDay,
        precision: person.birthDatePrecision,
        approximate: person.isBirthDateApproximate,
      })

  const deathFull = person.isAlive
    ? '생존'
    : person.isDeathDateUnknown
      ? '사망일 미상'
      : formatStructuredDate({
          era: person.deathEra,
          year: person.deathYear,
          month: person.deathMonth,
          day: person.deathDay,
          precision: person.deathDatePrecision,
          approximate: person.isDeathDateApproximate,
        })

  const bioSections = [...(person.biographySections ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  )

  const familyRows = [
    { role: '아버지', ref: person.father },
    { role: '어머니', ref: person.mother },
    { role: '양아버지', ref: person.adoptiveFather },
    { role: '양어머니', ref: person.adoptiveMother },
    ...(person.spouseRelations ?? []).map((relation) => ({
      role: '배우자',
      ref: relation.spouse,
      note: relation.note,
    })),
    ...(person.children ?? []).map((child) => ({ role: '자녀', ref: child })),
    ...(person.siblings ?? []).map((sibling) => ({ role: '형제자매', ref: sibling })),
  ].flatMap((entry) =>
    entry.ref ? [{ note: null as string | null | undefined, ...entry, ref: entry.ref }] : [],
  )

  const officeRows = [
    ...(person.sovereignReigns ?? []).map((reign) => ({
      key: reign.id,
      icon: 'ribbon-outline' as const,
      // 여러 나라를 함께 다스린 왕은 왕호가 모두 같으므로 나라와 자리를 앞세운다
      title: joinRealmTitle(
        reign.historicalCountry?.name || reign.country?.name,
        reign.title || reign.positionDefinition?.title || '군주',
      ),
      meta: ['재위', formatEraSpan(reign)].filter(Boolean).join(' '),
      detail: [
        reign.regnalName,
        reign.ordinal ? `제${reign.ordinal}대` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    ...(person.governmentPositions ?? []).map((position) => ({
      key: position.id,
      icon: 'briefcase-outline' as const,
      title: position.title || position.positionDefinition?.title || '직위',
      meta: formatEraSpan(position),
      detail: position.historicalCountry?.name || position.country?.name || null,
    })),
    ...(person.careers ?? []).map((career) => ({
      key: career.id,
      icon: 'briefcase-outline' as const,
      title: career.title || career.organizationName || '경력',
      meta: formatEraSpan(career),
      detail: career.title ? (career.organizationName ?? null) : null,
    })),
  ]

  const eventRows = sortByStart(
    (person.events ?? []).map((entry) => ({
      key: entry.id,
      eventId: entry.event?.id || entry.eventId || entry.id,
      title: entry.event?.title || entry.title || '사건',
      startDate: entry.event?.startDate ?? entry.startDate,
      precision: entry.event?.startDatePrecision ?? entry.startDatePrecision,
      domain: entry.event?.domain ?? entry.domain,
      role: entry.role,
      note: entry.note,
    })),
  )

  const successionRows = (reignAdjacencyQuery.data?.entries ?? []).flatMap(
    (entry) =>
      [...entry.predecessors, ...entry.successors].map((neighbor, index) => ({
        key: `${entry.subjectRecordId}-${neighbor.relation}-${neighbor.person.id}-${index}`,
        neighbor,
      })),
  )
  const rulers = contemporariesQuery.data?.rulers ?? []
  const rulerWindow = contemporariesQuery.data?.meta.window

  const storyParts = [
    { key: 'biography', title: '생애', content: person.biography },
    ...bioSections.map((section) => ({
      key: section.id,
      title: section.title || '이야기',
      content: section.content,
    })),
  ].filter((part) => Boolean(part.content))

  const birthPlace = person.birthPlaceHistoricalLabel || person.birthPlaceText
  const deathDetail = [
    person.deathType
      ? (DEATH_TYPE_LABELS[person.deathType] ?? person.deathType)
      : null,
    person.deathCause,
  ]
    .filter(Boolean)
    .join(' · ')
  const { country, dynasty } = person

  return (
    <DetailScreen
      title={displayName}
      saved={isSaved}
      onToggleSaved={() =>
        toggleBookmark({
          kind: 'person',
          id: person.id,
          title: displayName,
          subtitle: lifespan,
          badge: country?.name ?? dynasty?.name ?? '인물',
          imageUrl: person.profileImageUrl,
        })
      }
      actions={[
        {
          key: 'edit',
          label: '수정',
          icon: 'create-outline',
          onPress: () => nav.toPersonEdit(person.id),
        },
        {
          key: 'share',
          label: '공유',
          icon: 'share-outline',
          onPress: () => {
            void Share.share({
              message: `${displayName}${lifespan ? ` (${lifespan})` : ''}${
                country?.name ? ` · ${country.name}` : ''
              }`,
            })
          },
        },
        {
          key: 'delete',
          label: '삭제',
          icon: 'trash-outline',
          danger: true,
          onPress: handleDelete,
        },
      ]}
      summary={
        <>
          <DetailHeading
            leading={
              <AvatarThumb
                uri={person.profileImageUrl}
                name={displayName}
                size={76}
              />
            }
            title={displayName}
            subtitles={[
              person.originalName,
              person.regnalName && person.regnalName !== displayName
                ? `왕호 ${person.regnalName}`
                : null,
            ]}
          />
          <DetailMetaStack>
            {birthFull ? (
              <DetailMetaLine
                icon="sunny-outline"
                label="출생"
                value={`${birthFull} 출생`}
                note={birthPlace}
              />
            ) : null}
            {deathFull ? (
              <DetailMetaLine
                icon={person.isAlive ? 'pulse-outline' : 'moon-outline'}
                label={person.isAlive ? '상태' : '사망'}
                value={person.isAlive ? deathFull : `${deathFull} 사망`}
                note={deathDetail}
              />
            ) : null}
            {country ? (
              <DetailMetaLine
                icon="flag-outline"
                label="나라"
                value={formatPersonCountry(person) ?? country.name}
                onPress={() =>
                  country.isHistorical
                    ? nav.toHistoricalCountryDetail(country.id)
                    : nav.toCountryDetail(country.id)
                }
              />
            ) : null}
            {dynasty ? (
              <DetailMetaLine
                icon="shield-half-outline"
                label="가문"
                value={dynasty.name}
                onPress={() => nav.toDynastyDetail(dynasty.id)}
              />
            ) : null}
            {typeof person.influence === 'number' ? (
              <DetailMetaLine
                icon="trending-up-outline"
                label="영향력"
                value={`영향력 ${person.influence}`}
                note="100점 만점"
              />
            ) : null}
          </DetailMetaStack>
        </>
      }
      tabs={[
        { key: 'bio', label: '생애' },
        { key: 'family', label: '가족', count: familyRows.length },
        { key: 'tenure', label: '경력', count: officeRows.length },
        { key: 'events', label: '사건', count: eventRows.length },
      ]}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      refreshing={detailQuery.isRefetching}
      onRefresh={() => void detailQuery.refetch()}
    >
      {activeTab === 'bio' ? (
        <>
          {storyParts.length > 0 ? (
            <StorySheet parts={storyParts} />
          ) : (
            <EmptyState
              ionicon="document-text-outline"
              title="아직 적힌 생애가 없습니다"
              actionLabel="인물 수정"
              onAction={() => nav.toPersonEdit(person.id)}
            />
          )}
          {person.nicknames && person.nicknames.length > 0 ? (
            <DetailSection
              icon="pricetag-outline"
              title="다른 이름"
              count={person.nicknames.length}
            >
              <View style={styles.nameStack}>
                {person.nicknames.map((nickItem) => (
                  <View key={nickItem.id}>
                    <Text style={[styles.nameText, { color: colors.text.primary }]}>
                      {nickItem.nickname}
                      <Text style={[Typography.caption, { color: colors.text.muted }]}>
                        {'  '}
                        {nickItem.type
                          ? (NICKNAME_TYPE_LABELS[nickItem.type] ?? nickItem.type)
                          : '별칭'}
                      </Text>
                    </Text>
                    {nickItem.reason ? (
                      <Text
                        style={[Typography.caption, { color: colors.text.secondary }]}
                      >
                        {keepWords(nickItem.reason)}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            </DetailSection>
          ) : null}
        </>
      ) : null}

      {activeTab === 'family' ? (
        familyRows.length === 0 ? (
          <EmptyState
            ionicon="git-network-outline"
            title="아직 이어진 가족이 없습니다"
            description="부모, 배우자, 자녀를 이으면 가계도가 그려집니다."
            actionLabel="인물 수정"
            onAction={() => nav.toPersonEdit(person.id)}
          />
        ) : (
          <>
            <DetailSection
              icon="git-network-outline"
              title="가계도"
              rightAction={
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: includeCollaterals }}
                  hitSlop={10}
                  onPress={() => {
                    haptics.selection()
                    setIncludeCollaterals((prev) => !prev)
                  }}
                  style={styles.collateralToggle}
                >
                  <Ionicons
                    name={includeCollaterals ? 'checkbox' : 'square-outline'}
                    size={17}
                    color={
                      includeCollaterals ? colors.brand.primary : colors.text.muted
                    }
                  />
                  <Text
                    style={[Typography.caption, { color: colors.text.secondary }]}
                  >
                    친척까지
                  </Text>
                </Pressable>
              }
            >
              <NativeFamilyTree
                person={person}
                familyTreeData={familyTreeQuery.data}
                onSelectPerson={(targetId) => nav.toPersonDetail(targetId)}
              />
            </DetailSection>
            <DetailSection
              icon="people-outline"
              title="가족"
              count={familyRows.length}
            >
              <RowGroup
                items={familyRows}
                keyOf={(entry, index) => `${entry.role}-${entry.ref.id}-${index}`}
                renderRow={(entry) => {
                  const relativeName = formatPersonDisplayName(entry.ref)
                  return (
                    <ListRow
                      leading={
                        <AvatarThumb
                          uri={entry.ref.profileImageUrl}
                          name={relativeName}
                          size={44}
                        />
                      }
                      title={relativeName}
                      meta={entry.role}
                      detail={entry.note}
                      detailLines={2}
                      onPress={() => nav.toPersonDetail(entry.ref.id)}
                    />
                  )
                }}
              />
            </DetailSection>
          </>
        )
      ) : null}

      {activeTab === 'tenure' ? (
        <>
          {officeRows.length > 0 ? (
            <DetailSection
              icon="ribbon-outline"
              title="지낸 자리"
              count={officeRows.length}
            >
              <RowGroup
                items={officeRows}
                keyOf={(office) => office.key}
                renderRow={(office) => (
                  <ListRow
                    leading={<RowIcon name={office.icon} />}
                    title={office.title}
                    titleLines={2}
                    meta={office.meta}
                    detail={office.detail}
                  />
                )}
              />
            </DetailSection>
          ) : (
            <EmptyState
              ionicon="ribbon-outline"
              title="아직 적힌 경력이 없습니다"
              actionLabel="인물 수정"
              onAction={() => nav.toPersonEdit(person.id)}
            />
          )}

          {successionRows.length > 0 ? (
            <DetailSection
              icon="swap-vertical-outline"
              title="앞사람과 뒷사람"
              count={successionRows.length}
            >
              <RowGroup
                items={successionRows}
                keyOf={(row) => row.key}
                renderRow={({ neighbor }) => {
                  const neighborName = formatPersonDisplayName({
                    name: neighbor.person.name ?? '',
                    surname: neighbor.person.surname,
                    middleName: neighbor.person.middleName,
                    nameDisplayOrder: neighbor.person.nameDisplayOrder,
                    country: neighbor.person.country ?? undefined,
                  })
                  return (
                    <ListRow
                      leading={
                        <AvatarThumb
                          uri={neighbor.person.profileImageUrl}
                          name={neighborName}
                          size={44}
                        />
                      }
                      title={neighborName}
                      meta={[
                        `${neighbor.relation === 'PREDECESSOR' ? '앞사람' : '뒷사람'}${
                          neighbor.overlapsAnchor ? '(기간 겹침)' : ''
                        }`,
                        neighbor.record.historicalCountry?.name ||
                          neighbor.record.country?.name,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      onPress={
                        neighbor.person.isOwned && !neighbor.isSelf
                          ? () => nav.toPersonDetail(neighbor.person.id)
                          : undefined
                      }
                    />
                  )
                }}
              />
            </DetailSection>
          ) : null}

          {person.countryAffiliations && person.countryAffiliations.length > 0 ? (
            <DetailSection
              icon="flag-outline"
              title="속한 나라"
              count={person.countryAffiliations.length}
            >
              <RowGroup
                items={person.countryAffiliations}
                keyOf={(affiliation, index) => affiliation.id || `aff-${index}`}
                renderRow={(affiliation) => {
                  const targetName =
                    affiliation.historicalCountry?.name ||
                    affiliation.country?.name ||
                    '나라'
                  return (
                    <ListRow
                      leading={
                        <AvatarThumb name={targetName} size={44} rounded={false} />
                      }
                      title={targetName}
                      meta={
                        AFFILIATION_LABELS[affiliation.affiliationType] ??
                        affiliation.affiliationType
                      }
                      onPress={() => {
                        if (affiliation.historicalCountryId) {
                          nav.toHistoricalCountryDetail(
                            affiliation.historicalCountryId,
                          )
                        } else if (affiliation.countryId) {
                          nav.toCountryDetail(affiliation.countryId)
                        }
                      }}
                    />
                  )
                }}
              />
            </DetailSection>
          ) : null}

          {contemporariesQuery.isLoading ? (
            <LoadingState label="같은 때의 통치자를 찾는 중…" />
          ) : rulers.length > 0 ? (
            <DetailSection
              icon="earth-outline"
              title="같은 때 다른 나라의 통치자"
              count={rulers.length}
            >
              {rulerWindow ? (
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  {formatSignedYear(rulerWindow.fromYear)} –{' '}
                  {formatSignedYear(rulerWindow.toYear)} 사이에 자리에 있던 사람들
                </Text>
              ) : null}
              <RowGroup
                items={rulers}
                keyOf={(ruler) => ruler.person.id}
                firstVisible={10}
                renderRow={(ruler) => {
                  const rulerName = formatPersonDisplayName({
                    name: ruler.person.name ?? '',
                    surname: ruler.person.surname,
                    middleName: ruler.person.middleName,
                    nameDisplayOrder: ruler.person.nameDisplayOrder,
                    country: ruler.person.country ?? undefined,
                  })
                  const [primaryRecord] = ruler.records
                  return (
                    <ListRow
                      leading={
                        <AvatarThumb
                          uri={ruler.person.profileImageUrl}
                          name={rulerName}
                          size={44}
                        />
                      }
                      title={rulerName}
                      meta={[
                        primaryRecord?.historicalCountry?.name ||
                          primaryRecord?.country?.name,
                        primaryRecord?.regnalName || primaryRecord?.title,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      detail={`${ruler.overlapYears}년 겹침`}
                      onPress={
                        ruler.person.isOwned
                          ? () => nav.toPersonDetail(ruler.person.id)
                          : undefined
                      }
                    />
                  )
                }}
              />
            </DetailSection>
          ) : null}
        </>
      ) : null}

      {activeTab === 'events' ? (
        <>
          {eventRows.length > 0 ? (
            <DetailSection icon="book-outline" title="사건" count={eventRows.length}>
              <RowGroup
                items={eventRows}
                keyOf={(row) => row.key}
                renderRow={(row) => (
                  <ListRow
                    leading={<EventDomainMark domain={row.domain} size={44} />}
                    title={row.title}
                    titleLines={2}
                    meta={[formatEventDate(row.startDate, row.precision), row.role]
                      .filter(Boolean)
                      .join(' · ')}
                    detail={row.note}
                    detailLines={2}
                    onPress={() => nav.toEventDetail(row.eventId)}
                  />
                )}
              />
            </DetailSection>
          ) : (
            <EmptyState
              ionicon="book-outline"
              title="아직 이어진 사건이 없습니다"
              description="사건을 등록하거나 고칠 때 이 인물을 참여 인물로 넣을 수 있습니다."
            />
          )}
          <EntityConnectionsCard kind="person" entityId={person.id} />
        </>
      ) : null}
    </DetailScreen>
  )
}

const styles = StyleSheet.create({
  nameStack: { gap: 11 },
  nameText: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  collateralToggle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
})
