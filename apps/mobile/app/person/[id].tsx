import React from 'react'
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import {
  formatEventDate,
  formatPersonLifespan,
  formatStructuredDate,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  DomainBadge,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { NativeFamilyTree } from '@/src/widgets/family-tree/native-family-tree'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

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

export default function PersonDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const queryClient = useQueryClient()

  const detailQuery = useQuery({
    queryKey: qk.persons.detail(id),
    queryFn: () => personsApi.getDetail(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((s) => s.isBookmarked('person', id ?? ''))
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark)
  const removeBookmark = useBookmarkStore((s) => s.removeBookmark)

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
      `'${disp}' 인물을 영구 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`,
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

  if (detailQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="인물 열전" onBack={() => nav.back()} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (detailQuery.isError || !person) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="인물 열전" onBack={() => nav.back()} />
        <ErrorState error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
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
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  )

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={displayName}
        subtitle={lifespan}
        onBack={() => nav.back()}
        right={
          <>
            <HeaderIconButton
              icon={isSaved ? 'bookmark' : 'bookmark-outline'}
              active={isSaved}
              label="북마크"
              onPress={() => {
                toggleBookmark({
                  kind: 'person',
                  id: person.id,
                  title: displayName,
                  subtitle: lifespan,
                  badge: person.country?.name ?? person.dynasty?.name ?? '인물',
                  imageUrl: person.profileImageUrl,
                })
              }}
            />
            <HeaderIconButton
              icon="create-outline"
              label="인물 수정"
              onPress={() => nav.toPersonEdit(person.id)}
            />
            <HeaderIconButton
              icon="trash-outline"
              danger
              label="인물 삭제"
              onPress={handleDelete}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={detailQuery.isRefetching}
            onRefresh={() => void detailQuery.refetch()}
            tintColor={colors.brand.primary}
          />
        }
      >
        {/* 인물 프로필 히어로 */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.glass,
            },
          ]}
        >
          <LinearGradient
            colors={[colors.brand.primarySoft, 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.heroAmbientBand}
            pointerEvents="none"
          />
          <View style={styles.heroTopRow}>
            <AvatarThumb uri={person.profileImageUrl} name={displayName} size={84} />
            <View style={styles.heroTitleCol}>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                {displayName}
              </Text>
              {person.originalName ? (
                <Text style={[Typography.bodySm, { color: colors.text.secondary, marginTop: 2 }]}>
                  {person.originalName}
                </Text>
              ) : null}
              {person.regnalName ? (
                <Text style={[Typography.caption, { color: colors.brand.primary, marginTop: 4 }]}>
                  왕호 · {person.regnalName}
                </Text>
              ) : null}

              <View style={styles.affiliationPills}>
                {person.country ? (
                  <Pressable
                    onPress={() => {
                      if (person.country?.isHistorical) {
                        nav.toHistoricalCountryDetail(person.country.id)
                      } else {
                        nav.toCountryDetail(person.country!.id)
                      }
                    }}
                    style={[styles.affChip, { backgroundColor: colors.bg.subtle }]}
                  >
                    <Text style={[Typography.caption, { color: colors.text.primary }]}>
                      {person.country.flagEmoji ? `${person.country.flagEmoji} ` : ''}
                      {person.country.name}
                    </Text>
                  </Pressable>
                ) : null}

                {person.dynasty ? (
                  <Pressable
                    onPress={() => nav.toDynastyDetail(person.dynasty!.id)}
                    style={[
                      styles.affChip,
                      { backgroundColor: colors.brand.primarySoft },
                    ]}
                  >
                    <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                      {person.dynasty.name}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          {/* 영향력 바 */}
          {typeof person.influence === 'number' ? (
            <View style={styles.influenceWrap}>
              <View style={styles.influenceLabels}>
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  역사적 영향력 지수
                </Text>
                <Text style={[Typography.caption, { color: colors.brand.gold, fontWeight: '700' }]}>
                  {person.influence} / 100
                </Text>
              </View>
              <View style={[styles.meterTrack, { backgroundColor: colors.bg.subtle }]}>
                <View
                  style={[
                    styles.meterFill,
                    {
                      width: `${Math.min(100, Math.max(0, person.influence))}%`,
                      backgroundColor: colors.brand.primary,
                    },
                  ]}
                />
              </View>
            </View>
          ) : null}

          {/* 생몰 상세 행 */}
          <View
            style={[
              styles.lifeTable,
              { borderTopColor: colors.border.hairline },
            ]}
          >
            {birthFull ? (
              <View style={styles.lifeRow}>
                <Text style={[Typography.caption, { color: colors.text.muted, width: 52 }]}>
                  출생
                </Text>
                <Text style={[Typography.bodySm, { color: colors.text.primary, flex: 1 }]}>
                  {birthFull}
                  {person.birthPlaceHistoricalLabel || person.birthPlaceText
                    ? ` · ${person.birthPlaceHistoricalLabel || person.birthPlaceText}`
                    : ''}
                </Text>
              </View>
            ) : null}

            {deathFull ? (
              <View style={styles.lifeRow}>
                <Text style={[Typography.caption, { color: colors.text.muted, width: 52 }]}>
                  {person.isAlive ? '상태' : '사망'}
                </Text>
                <Text style={[Typography.bodySm, { color: colors.text.primary, flex: 1 }]}>
                  {deathFull}
                  {person.deathType
                    ? ` (${DEATH_TYPE_LABELS[person.deathType] ?? person.deathType})`
                    : ''}
                  {person.deathCause ? ` · ${person.deathCause}` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* 이칭 · 시호 · 묘호 · 자호 */}
        {person.nicknames && person.nicknames.length > 0 ? (
          <SectionCard title="호칭 · 시호 · 별칭" count={person.nicknames.length}>
            <View style={styles.nickGrid}>
              {person.nicknames.map((n) => (
                <View
                  key={n.id}
                  style={[
                    styles.nickItem,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.hairline,
                    },
                  ]}
                >
                  <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                    {n.type ? NICKNAME_TYPE_LABELS[n.type] ?? n.type : '별칭'}
                  </Text>
                  <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                    {n.nickname}
                  </Text>
                  {n.reason ? (
                    <Text style={[Typography.caption, { color: colors.text.muted }]}>
                      {n.reason}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </SectionCard>
        ) : null}

        {/* 재위 및 관직 이력 */}
        {(person.sovereignReigns && person.sovereignReigns.length > 0) ||
        (person.governmentPositions && person.governmentPositions.length > 0) ? (
          <SectionCard title="재위 · 공직 이력">
            <View style={styles.stack}>
              {(person.sovereignReigns ?? []).map((sr) => {
                const start = formatStructuredDate({
                  era: sr.startEra,
                  year: sr.startYear,
                  precision: 'year',
                })
                const end = formatStructuredDate({
                  era: sr.endEra,
                  year: sr.endYear,
                  precision: 'year',
                })
                const realm =
                  sr.historicalCountry?.name || sr.country?.name || ''
                return (
                  <View
                    key={sr.id}
                    style={[
                      styles.tenureRow,
                      {
                        backgroundColor: colors.brand.primarySoft,
                        borderColor: colors.brand.primaryBorder,
                      },
                    ]}
                  >
                    <Ionicons name="ribbon" size={18} color={colors.brand.primary} />
                    <View style={styles.flex}>
                      <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                        {[
                          realm,
                          sr.ordinal ? `제${sr.ordinal}대` : null,
                          sr.regnalName || sr.title || sr.positionDefinition?.title || '군주',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      </Text>
                      <Text style={[Typography.caption, { color: colors.text.accent }]}>
                        재위 {start ?? '?'} — {end ?? '재위중'}
                      </Text>
                    </View>
                  </View>
                )
              })}

              {(person.governmentPositions ?? []).map((gp) => (
                <View
                  key={gp.id}
                  style={[
                    styles.tenureRow,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.hairline,
                    },
                  ]}
                >
                  <Ionicons name="briefcase-outline" size={17} color={colors.text.secondary} />
                  <View style={styles.flex}>
                    <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                      {gp.title || gp.positionDefinition?.title || '직위'}
                    </Text>
                    <Text style={[Typography.caption, { color: colors.text.muted }]}>
                      {gp.historicalCountry?.name || gp.country?.name || ''}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </SectionCard>
        ) : null}

        {/* 네이티브 가계도 */}
        {(person.father ||
          person.mother ||
          (person.spouseRelations && person.spouseRelations.length > 0) ||
          (person.children && person.children.length > 0)) ? (
          <SectionCard title="가계도 (터치하여 이동)">
            <NativeFamilyTree
              person={person}
              onSelectPerson={(targetId) => nav.toPersonDetail(targetId)}
            />
            {person.siblings && person.siblings.length > 0 ? (
              <View style={styles.siblingsWrap}>
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  형제·자매 ({person.siblings.length})
                </Text>
                <View style={styles.siblingChips}>
                  {person.siblings.map((sib) => (
                    <Pressable
                      key={sib.id}
                      onPress={() => nav.toPersonDetail(sib.id)}
                      style={[
                        styles.affChip,
                        { backgroundColor: colors.bg.subtle },
                      ]}
                    >
                      <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                        {formatPersonDisplayName(sib)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </SectionCard>
        ) : null}

        {/* 생애 전기 */}
        {person.biography ? (
          <SectionCard title="생애 요약">
            <RichContent content={person.biography} />
          </SectionCard>
        ) : null}

        {bioSections.map((sec) => (
          <SectionCard key={sec.id} title={sec.title || '열전'}>
            <RichContent content={sec.content} />
          </SectionCard>
        ))}

        {/* 참여 사건 연보 */}
        {person.events && person.events.length > 0 ? (
          <SectionCard title="관련 역사 사건" count={person.events.length}>
            <View style={styles.stack}>
              {person.events.map((evEntry) => {
                const evId = evEntry.event?.id || evEntry.eventId || evEntry.id
                const evTitle = evEntry.event?.title || evEntry.title || '사건'
                const evDate = formatEventDate(
                  evEntry.event?.startDate ?? evEntry.startDate,
                  evEntry.event?.startDatePrecision ?? evEntry.startDatePrecision,
                )
                const evDomain = evEntry.event?.domain ?? evEntry.domain

                return (
                  <Pressable
                    key={evEntry.id}
                    onPress={() => nav.toEventDetail(evId)}
                    style={[
                      styles.eventRow,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor: colors.border.hairline,
                      },
                    ]}
                  >
                    <View style={styles.flex}>
                      <View style={styles.eventMetaLine}>
                        {evDomain ? <DomainBadge domain={evDomain} compact /> : null}
                        {evDate ? (
                          <Text style={[Typography.caption, { color: colors.text.accent }]}>
                            {evDate}
                          </Text>
                        ) : null}
                        {evEntry.role ? (
                          <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                            · {evEntry.role}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          Typography.titleSm,
                          { color: colors.text.primary, marginTop: 4 },
                        ]}
                      >
                        {evTitle}
                      </Text>
                      {evEntry.note ? (
                        <Text
                          numberOfLines={2}
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary, marginTop: 2 },
                          ]}
                        >
                          {evEntry.note}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                  </Pressable>
                )
              })}
            </View>
          </SectionCard>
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
    paddingBottom: 44,
    gap: Space.lg,
  },
  heroCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Space.lg,
    gap: Space.md,
    overflow: 'hidden',
    position: 'relative',
  },
  heroAmbientBand: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 96,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.lg,
  },
  heroTitleCol: {
    flex: 1,
  },
  affiliationPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  affChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  influenceWrap: {
    gap: 5,
  },
  influenceLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  meterTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: 3,
  },
  lifeTable: {
    paddingTop: Space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  lifeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  nickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  nickItem: {
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
    minWidth: '46%',
    gap: 2,
  },
  stack: {
    gap: Space.sm,
  },
  tenureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  siblingsWrap: {
    marginTop: Space.md,
    gap: 6,
  },
  siblingChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.sm,
  },
  eventMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
})
