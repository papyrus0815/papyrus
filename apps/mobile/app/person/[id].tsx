import React, { useState } from 'react'
import { Share, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useRecentStore, useRecordVisit } from '@/src/entities/recent/recent-store'
import { EventDomainMark } from '@/src/entities/event/event-card'
import { formatPersonCountry } from '@/src/entities/person/person-country'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import {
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
import { showDialog } from '@/src/shared/ui/dialog'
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
import { PersonCareerTab } from '@/src/widgets/person-detail/person-career-tab'
import {
  familyRowsOf,
  PersonFamilyTab,
} from '@/src/widgets/person-detail/person-family-tab'
import { PersonStoryTab } from '@/src/widgets/person-detail/person-story-tab'
import { tenuresOf } from '@/src/widgets/person-detail/tenure.lib'
import { DEATH_TYPE_LABELS, NICKNAME_TYPE_LABELS } from '@/src/shared/lib/person-labels'
import { Typography } from '@/src/shared/theme/tokens'

type PersonTab = 'bio' | 'family' | 'tenure' | 'events'

export default function PersonDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<PersonTab>('bio')

  const detailQuery = useQuery({
    queryKey: qk.persons.detail(id),
    queryFn: () => personsApi.getDetail(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('person', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)

  const visited = detailQuery.data
  useRecordVisit(
    visited
      ? {
          kind: 'person',
          id: visited.id,
          title: formatPersonDisplayName(visited),
          subtitle: formatPersonLifespan(visited),
          imageUrl: visited.profileImageUrl,
        }
      : null,
  )
  const forgetVisit = useRecentStore((state) => state.forget)

  const deleteMutation = useMutation({
    mutationFn: () => personsApi.remove(id),
    onSuccess: async () => {
      removeBookmark('person', id)
      forgetVisit('person', id)
      await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      haptics.success()
      nav.back()
    },
    onError: (err) => {
      haptics.error()
      showDialog('인물을 지우지 못했어요', formatErrorMessage(err))
    },
  })

  const person = detailQuery.data

  const handleDelete = () => {
    if (!person) return
    const disp = formatPersonDisplayName(person)
    showDialog(
      '이 인물을 떠나보낼까요?',
      `‘${disp}’의 기록이 완전히 지워지고 되돌릴 수 없어요.`,
      [
        { text: '그냥 둘래요', style: 'cancel' },
        {
          text: '지우기',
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
        { key: 'family', label: '가족', count: familyRowsOf(person).length },
        {
          key: 'tenure',
          label: '경력',
          count:
            tenuresOf(person).length +
            (person.careers ?? []).length +
            (person.educations ?? []).length +
            (person.awards ?? []).length,
        },
        { key: 'events', label: '사건', count: eventRows.length },
      ]}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      refreshing={detailQuery.isRefetching}
      onRefresh={() => void detailQuery.refetch()}
    >
      {(shown) => (
        <>
          {shown === 'bio' ? (
            <>
              <PersonStoryTab person={person}>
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
              </PersonStoryTab>
            </>
          ) : null}

          {shown === 'family' ? <PersonFamilyTab person={person} /> : null}

          {shown === 'tenure' ? <PersonCareerTab person={person} /> : null}

          {shown === 'events' ? (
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
                  title="아직 이어진 사건이 없어요"
                  description="사건을 등록하거나 고칠 때 이 인물을 참여 인물로 넣을 수 있어요."
                />
              )}
              <EntityConnectionsCard kind="person" entityId={person.id} />
            </>
          ) : null}
        </>
      )}
    </DetailScreen>
  )
}

const styles = StyleSheet.create({
  nameStack: { gap: 11 },
  nameText: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
})
