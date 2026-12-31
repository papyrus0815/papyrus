import React, { useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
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
  EmptyState,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { NativeFamilyTree } from '@/src/widgets/family-tree/native-family-tree'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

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
        <ErrorState
          error={detailQuery.error}
          onRetry={() => void detailQuery.refetch()}
        />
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

  const spouses = (person.spouseRelations ?? []).filter((rel) =>
    Boolean(rel.spouse),
  )
  const familyCount =
    (person.father ? 1 : 0) +
    (person.mother ? 1 : 0) +
    spouses.length +
    (person.children?.length ?? 0) +
    (person.siblings?.length ?? 0)

  const tenureCount =
    (person.sovereignReigns?.length ?? 0) +
    (person.governmentPositions?.length ?? 0) +
    (person.careers?.length ?? 0)

  const eventCount = person.events?.length ?? 0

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
              icon="share-outline"
              label="공유"
              onPress={() => {
                void Share.share({
                  message: `${displayName}${lifespan ? ` (${lifespan})` : ''}${
                    person.country?.name ? ` · ${person.country.name}` : ''
                  }`,
                })
              }}
            />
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
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={detailQuery.isRefetching}
            onRefresh={() => void detailQuery.refetch()}
            tintColor={colors.brand.primary}
          />
        }
      >
        {/* 인물 프로필 히어로 카드 */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.bg.elevated,
              borderColor: colors.border.default,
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
            <AvatarThumb
              uri={person.profileImageUrl}
              name={displayName}
              size={78}
            />
            <View style={styles.heroTitleCol}>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                {displayName}
              </Text>
              {person.originalName ? (
                <Text
                  style={[
                    Typography.bodySm,
                    { color: colors.text.secondary, marginTop: 2 },
                  ]}
                >
                  {person.originalName}
                </Text>
              ) : null}
              {person.regnalName ? (
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.brand.primary, marginTop: 3 },
                  ]}
                >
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
                    style={[
                      styles.affChip,
                      { backgroundColor: colors.bg.subtle },
                    ]}
                  >
                    <Text style={[Typography.micro, { color: colors.text.primary }]}>
                      {person.country.flagEmoji
                        ? `${person.country.flagEmoji} `
                        : ''}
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
                    <Text
                      style={[Typography.micro, { color: colors.brand.primary }]}
                    >
                      {person.dynasty.name}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          {typeof person.influence === 'number' ? (
            <View style={styles.influenceWrap}>
              <View style={styles.influenceLabels}>
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  역사적 영향력 지수
                </Text>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.brand.primary, fontWeight: '700' },
                  ]}
                >
                  {person.influence} / 100
                </Text>
              </View>
              <View
                style={[styles.meterTrack, { backgroundColor: colors.bg.subtle }]}
              >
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

          <View
            style={[
              styles.lifeTable,
              { borderTopColor: colors.border.hairline },
            ]}
          >
            {birthFull ? (
              <View style={styles.lifeRow}>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.muted, width: 48 },
                  ]}
                >
                  출생
                </Text>
                <Text
                  style={[
                    Typography.bodySm,
                    { color: colors.text.primary, flex: 1 },
                  ]}
                >
                  {birthFull}
                  {person.birthPlaceHistoricalLabel || person.birthPlaceText
                    ? ` · ${person.birthPlaceHistoricalLabel || person.birthPlaceText}`
                    : ''}
                </Text>
              </View>
            ) : null}

            {deathFull ? (
              <View style={styles.lifeRow}>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.muted, width: 48 },
                  ]}
                >
                  {person.isAlive ? '상태' : '사망'}
                </Text>
                <Text
                  style={[
                    Typography.bodySm,
                    { color: colors.text.primary, flex: 1 },
                  ]}
                >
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

        {/* 4탭 네비게이션 */}
        <View
          style={[
            styles.tabSegmentBar,
            {
              backgroundColor: colors.bg.subtle,
              borderColor: colors.border.default,
            },
          ]}
        >
          {(
            [
              { key: 'bio', label: '생애·열전', badge: bioSections.length },
              { key: 'family', label: '가계·가족', badge: familyCount },
              { key: 'tenure', label: '재위·공직', badge: tenureCount },
              { key: 'events', label: '참여 사건', badge: eventCount },
            ] as const
          ).map((tabItem) => {
            const active = activeTab === tabItem.key
            return (
              <Pressable
                key={tabItem.key}
                onPress={() => {
                  haptics.selection()
                  setActiveTab(tabItem.key)
                }}
                style={[
                  styles.tabSegmentBtn,
                  active && {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    {
                      color: active ? colors.brand.primary : colors.text.secondary,
                      fontWeight: active ? '700' : '600',
                    },
                  ]}
                >
                  {tabItem.label}
                  {tabItem.badge > 0 ? ` ${tabItem.badge}` : ''}
                </Text>
              </Pressable>
            )
          })}
        </View>

        {/* TAB 1: 생애 · 열전 */}
        {activeTab === 'bio' ? (
          <View style={styles.stack}>
            {person.nicknames && person.nicknames.length > 0 ? (
              <SectionCard
                title="호칭 · 시호 · 별칭"
                count={person.nicknames.length}
              >
                <View style={styles.nickGrid}>
                  {person.nicknames.map((nickItem) => (
                    <View
                      key={nickItem.id}
                      style={[
                        styles.nickItem,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <Text
                        style={[Typography.micro, { color: colors.brand.primary }]}
                      >
                        {nickItem.type
                          ? (NICKNAME_TYPE_LABELS[nickItem.type] ?? nickItem.type)
                          : '별칭'}
                      </Text>
                      <Text
                        style={[Typography.titleSm, { color: colors.text.primary }]}
                      >
                        {nickItem.nickname}
                      </Text>
                      {nickItem.reason ? (
                        <Text
                          style={[Typography.caption, { color: colors.text.muted }]}
                        >
                          {nickItem.reason}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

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

            {!person.biography &&
            bioSections.length === 0 &&
            (!person.nicknames || person.nicknames.length === 0) ? (
              <EmptyState
                ionicon="document-text-outline"
                title="아직 작성된 생애 열전이 없습니다"
                actionLabel="인물 수정"
                onAction={() => nav.toPersonEdit(person.id)}
              />
            ) : null}
          </View>
        ) : null}

        {/* TAB 2: 가계 · 가족 */}
        {activeTab === 'family' ? (
          <View style={styles.stack}>
            {familyCount === 0 ? (
              <EmptyState
                ionicon="git-network-outline"
                title="등록된 가족 관계가 없습니다"
                description="부모, 배우자, 자녀가 연결되면 가계도가 자동으로 그려집니다."
                actionLabel="인물 수정"
                onAction={() => nav.toPersonEdit(person.id)}
              />
            ) : (
              <>
                <SectionCard
                  title="다세대 가계도 (터치하여 이동)"
                  rightAction={
                    <Pressable
                      onPress={() => {
                        haptics.selection()
                        setIncludeCollaterals((prev) => !prev)
                      }}
                    >
                      <Text
                        style={[
                          Typography.micro,
                          {
                            color: includeCollaterals
                              ? colors.brand.primary
                              : colors.text.muted,
                          },
                        ]}
                      >
                        {includeCollaterals ? '방계 포함됨' : '+ 방계 포함'}
                      </Text>
                    </Pressable>
                  }
                >
                  <NativeFamilyTree
                    person={person}
                    familyTreeData={familyTreeQuery.data}
                    onSelectPerson={(targetId) => nav.toPersonDetail(targetId)}
                  />
                </SectionCard>

                {person.father || person.mother ? (
                  <SectionCard title="부모">
                    <View style={styles.innerStack}>
                      {[
                        { role: '부친', ref: person.father },
                        { role: '모친', ref: person.mother },
                      ]
                        .filter((entry) => Boolean(entry.ref))
                        .map((entry) => {
                          const pName = formatPersonDisplayName(entry.ref!)
                          return (
                            <Pressable
                              key={entry.ref!.id}
                              onPress={() => nav.toPersonDetail(entry.ref!.id)}
                              style={[
                                styles.personLinkRow,
                                {
                                  backgroundColor: colors.bg.subtle,
                                  borderColor: colors.border.hairline,
                                },
                              ]}
                            >
                              <AvatarThumb
                                uri={entry.ref!.profileImageUrl}
                                name={pName}
                                size={38}
                              />
                              <View style={styles.flex}>
                                <Text
                                  style={[
                                    Typography.titleSm,
                                    { color: colors.text.primary },
                                  ]}
                                >
                                  {pName}
                                </Text>
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.text.muted },
                                  ]}
                                >
                                  {entry.role}
                                </Text>
                              </View>
                              <Ionicons
                                name="chevron-forward"
                                size={16}
                                color={colors.text.muted}
                              />
                            </Pressable>
                          )
                        })}
                    </View>
                  </SectionCard>
                ) : null}

                {spouses.length > 0 ? (
                  <SectionCard title="배우자" count={spouses.length}>
                    <View style={styles.innerStack}>
                      {spouses.map((spRel, idx) => {
                        const sp = spRel.spouse!
                        const pName = formatPersonDisplayName(sp)
                        return (
                          <Pressable
                            key={spRel.id || `${sp.id}-${idx}`}
                            onPress={() => nav.toPersonDetail(sp.id)}
                            style={[
                              styles.personLinkRow,
                              {
                                backgroundColor: colors.bg.subtle,
                                borderColor: colors.border.hairline,
                              },
                            ]}
                          >
                            <AvatarThumb
                              uri={sp.profileImageUrl}
                              name={pName}
                              size={38}
                            />
                            <View style={styles.flex}>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {pName}
                              </Text>
                              {spRel.note ? (
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.text.muted },
                                  ]}
                                >
                                  {spRel.note}
                                </Text>
                              ) : null}
                            </View>
                            <Ionicons
                              name="chevron-forward"
                              size={16}
                              color={colors.text.muted}
                            />
                          </Pressable>
                        )
                      })}
                    </View>
                  </SectionCard>
                ) : null}

                {person.children && person.children.length > 0 ? (
                  <SectionCard title="자녀" count={person.children.length}>
                    <View style={styles.innerStack}>
                      {person.children.map((childRef) => {
                        const pName = formatPersonDisplayName(childRef)
                        return (
                          <Pressable
                            key={childRef.id}
                            onPress={() => nav.toPersonDetail(childRef.id)}
                            style={[
                              styles.personLinkRow,
                              {
                                backgroundColor: colors.bg.subtle,
                                borderColor: colors.border.hairline,
                              },
                            ]}
                          >
                            <AvatarThumb
                              uri={childRef.profileImageUrl}
                              name={pName}
                              size={38}
                            />
                            <Text
                              style={[
                                Typography.titleSm,
                                { color: colors.text.primary, flex: 1 },
                              ]}
                            >
                              {pName}
                            </Text>
                            <Ionicons
                              name="chevron-forward"
                              size={16}
                              color={colors.text.muted}
                            />
                          </Pressable>
                        )
                      })}
                    </View>
                  </SectionCard>
                ) : null}

                {person.siblings && person.siblings.length > 0 ? (
                  <SectionCard title="형제 · 자매" count={person.siblings.length}>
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
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.text.primary },
                            ]}
                          >
                            {formatPersonDisplayName(sib)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </SectionCard>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {/* TAB 3: 재위 · 공직 · 동시대 통치자 */}
        {activeTab === 'tenure' ? (
          <View style={styles.stack}>
            {(person.sovereignReigns && person.sovereignReigns.length > 0) ||
            (person.governmentPositions &&
              person.governmentPositions.length > 0) ? (
              <SectionCard title="재위 · 공직 이력">
                <View style={styles.innerStack}>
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
                        <Ionicons
                          name="ribbon-outline"
                          size={18}
                          color={colors.brand.primary}
                        />
                        <View style={styles.flex}>
                          <Text
                            style={[
                              Typography.titleSm,
                              { color: colors.text.primary },
                            ]}
                          >
                            {[
                              realm,
                              sr.ordinal ? `제${sr.ordinal}대` : null,
                              sr.regnalName ||
                                sr.title ||
                                sr.positionDefinition?.title ||
                                '군주',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          </Text>
                          <Text
                            style={[Typography.caption, { color: colors.text.accent }]}
                          >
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
                      <Ionicons
                        name="briefcase-outline"
                        size={17}
                        color={colors.text.secondary}
                      />
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary },
                          ]}
                        >
                          {gp.title || gp.positionDefinition?.title || '직위'}
                        </Text>
                        <Text
                          style={[Typography.caption, { color: colors.text.muted }]}
                        >
                          {[
                            gp.historicalCountry?.name || gp.country?.name,
                            gp.startYear || gp.endYear
                              ? `${gp.startYear ?? '?'} ~ ${gp.endYear ?? ''}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {person.countryAffiliations &&
            person.countryAffiliations.length > 0 ? (
              <SectionCard
                title="소속 · 국적 이력"
                count={person.countryAffiliations.length}
              >
                <View style={styles.innerStack}>
                  {person.countryAffiliations.map((aff, idx) => {
                    const targetName =
                      aff.historicalCountry?.name || aff.country?.name || '국가'
                    return (
                      <Pressable
                        key={aff.id || `aff-${idx}`}
                        onPress={() => {
                          if (aff.historicalCountryId) {
                            nav.toHistoricalCountryDetail(aff.historicalCountryId)
                          } else if (aff.countryId) {
                            nav.toCountryDetail(aff.countryId)
                          }
                        }}
                        style={[
                          styles.tenureRow,
                          {
                            backgroundColor: colors.bg.subtle,
                            borderColor: colors.border.hairline,
                          },
                        ]}
                      >
                        <Ionicons
                          name="flag-outline"
                          size={16}
                          color={colors.text.secondary}
                        />
                        <View style={styles.flex}>
                          <Text
                            style={[
                              Typography.titleSm,
                              { color: colors.text.primary },
                            ]}
                          >
                            {targetName}
                          </Text>
                          <Text
                            style={[Typography.micro, { color: colors.text.muted }]}
                          >
                            {AFFILIATION_LABELS[aff.affiliationType] ??
                              aff.affiliationType}
                          </Text>
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={16}
                          color={colors.text.muted}
                        />
                      </Pressable>
                    )
                  })}
                </View>
              </SectionCard>
            ) : null}

            {/* 선대 · 후대 통치 승계 */}
            {reignAdjacencyQuery.data &&
            reignAdjacencyQuery.data.entries.some(
              (entry) =>
                entry.predecessors.length > 0 || entry.successors.length > 0,
            ) ? (
              <SectionCard title="선대 · 후대 통치 승계">
                <View style={styles.innerStack}>
                  {reignAdjacencyQuery.data.entries.map((entry) => {
                    const neighbors = [
                      ...entry.predecessors,
                      ...entry.successors,
                    ]
                    if (neighbors.length === 0) return null
                    return (
                      <View key={entry.subjectRecordId} style={styles.innerStack}>
                        {neighbors.map((neighbor, neighborIdx) => {
                          const neighborName = formatPersonDisplayName({
                            name: neighbor.person.name ?? '',
                            surname: neighbor.person.surname,
                            middleName: neighbor.person.middleName,
                            nameDisplayOrder: neighbor.person.nameDisplayOrder,
                            country: neighbor.person.country ?? undefined,
                          })
                          const realmName =
                            neighbor.record.historicalCountry?.name ||
                            neighbor.record.country?.name ||
                            ''
                          const canTap =
                            neighbor.person.isOwned && !neighbor.isSelf
                          return (
                            <Pressable
                              key={`${neighbor.relation}-${neighbor.person.id}-${neighborIdx}`}
                              disabled={!canTap}
                              onPress={() =>
                                nav.toPersonDetail(neighbor.person.id)
                              }
                              style={[
                                styles.personLinkRow,
                                {
                                  backgroundColor: colors.bg.subtle,
                                  borderColor: colors.border.hairline,
                                  opacity: canTap ? 1 : 0.72,
                                },
                              ]}
                            >
                              <AvatarThumb
                                uri={neighbor.person.profileImageUrl}
                                name={neighborName}
                                size={36}
                              />
                              <View style={styles.flex}>
                                <Text
                                  style={[
                                    Typography.micro,
                                    {
                                      color:
                                        neighbor.relation === 'PREDECESSOR'
                                          ? colors.text.muted
                                          : colors.brand.primary,
                                    },
                                  ]}
                                >
                                  {neighbor.relation === 'PREDECESSOR'
                                    ? '선대'
                                    : '후대'}
                                  {neighbor.overlapsAnchor
                                    ? ' (공동·중첩)'
                                    : ''}
                                  {realmName ? ` · ${realmName}` : ''}
                                </Text>
                                <Text
                                  style={[
                                    Typography.titleSm,
                                    { color: colors.text.primary },
                                  ]}
                                >
                                  {neighborName}
                                </Text>
                              </View>
                              {canTap ? (
                                <Ionicons
                                  name="chevron-forward"
                                  size={16}
                                  color={colors.text.muted}
                                />
                              ) : null}
                            </Pressable>
                          )
                        })}
                      </View>
                    )
                  })}
                </View>
              </SectionCard>
            ) : null}

            {/* 동시대 각국 수장·통치자 비교 */}
            <SectionCard
              title="동시대 각국 통치자 · 수장"
              count={contemporariesQuery.data?.rulers.length}
            >
              {contemporariesQuery.isLoading ? (
                <ActivityIndicator size="small" color={colors.brand.primary} />
              ) : !contemporariesQuery.data ||
                contemporariesQuery.data.rulers.length === 0 ? (
                <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                  재위·수장 재임 기간과 겹치는 타국 통치자 기록이 없습니다.
                </Text>
              ) : (
                <View style={styles.innerStack}>
                  <Text style={[Typography.micro, { color: colors.text.muted }]}>
                    기준 기간: {contemporariesQuery.data.meta.window.fromYear}년 ~{' '}
                    {contemporariesQuery.data.meta.window.toYear}년
                  </Text>
                  {contemporariesQuery.data.rulers.slice(0, 15).map((ruler) => {
                    const rulerName = formatPersonDisplayName({
                      name: ruler.person.name ?? '',
                      surname: ruler.person.surname,
                      middleName: ruler.person.middleName,
                      nameDisplayOrder: ruler.person.nameDisplayOrder,
                      country: ruler.person.country ?? undefined,
                    })
                    const primaryRec = ruler.records[0]
                    const realmName =
                      primaryRec?.historicalCountry?.name ||
                      primaryRec?.country?.name ||
                      ''
                    return (
                      <Pressable
                        key={ruler.person.id}
                        disabled={!ruler.person.isOwned}
                        onPress={() => nav.toPersonDetail(ruler.person.id)}
                        style={[
                          styles.personLinkRow,
                          {
                            backgroundColor: colors.bg.subtle,
                            borderColor: colors.border.hairline,
                            opacity: ruler.person.isOwned ? 1 : 0.72,
                          },
                        ]}
                      >
                        <AvatarThumb
                          uri={ruler.person.profileImageUrl}
                          name={rulerName}
                          size={38}
                        />
                        <View style={styles.flex}>
                          <Text
                            style={[
                              Typography.titleSm,
                              { color: colors.text.primary },
                            ]}
                          >
                            {rulerName}
                          </Text>
                          <Text
                            style={[Typography.micro, { color: colors.text.muted }]}
                          >
                            {[
                              realmName,
                              primaryRec?.regnalName || primaryRec?.title,
                              `${ruler.overlapYears}년 동시대`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>
                        {ruler.person.isOwned ? (
                          <Ionicons
                            name="chevron-forward"
                            size={16}
                            color={colors.text.muted}
                          />
                        ) : null}
                      </Pressable>
                    )
                  })}
                </View>
              )}
            </SectionCard>
          </View>
        ) : null}

        {/* TAB 4: 참여 사건 */}
        {activeTab === 'events' ? (
          <View style={styles.stack}>
            {!person.events || person.events.length === 0 ? (
              <EmptyState
                ionicon="book-outline"
                title="연결된 참여 사건이 없습니다"
                description="사건 등록·수정 화면에서 이 인물을 참여자로 연결할 수 있습니다."
              />
            ) : (
              <SectionCard title="참여 역사 사건" count={person.events.length}>
                <View style={styles.innerStack}>
                  {person.events.map((evEntry) => {
                    const evId =
                      evEntry.event?.id || evEntry.eventId || evEntry.id
                    const evTitle =
                      evEntry.event?.title || evEntry.title || '사건'
                    const evDate = formatEventDate(
                      evEntry.event?.startDate ?? evEntry.startDate,
                      evEntry.event?.startDatePrecision ??
                        evEntry.startDatePrecision,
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
                            {evDomain ? (
                              <DomainBadge domain={evDomain} compact />
                            ) : null}
                            {evDate ? (
                              <Text
                                style={[
                                  Typography.caption,
                                  { color: colors.text.accent },
                                ]}
                              >
                                {evDate}
                              </Text>
                            ) : null}
                            {evEntry.role ? (
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.brand.primary },
                                ]}
                              >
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
                        <Ionicons
                          name="chevron-forward"
                          size={16}
                          color={colors.text.muted}
                        />
                      </Pressable>
                    )
                  })}
                </View>
              </SectionCard>
            )}

            <EntityConnectionsCard kind="person" entityId={person.id} />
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
    paddingBottom: 44,
    gap: 13,
  },
  heroCard: {
    borderRadius: Radii.xl,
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
    height: 92,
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
  tabSegmentBar: {
    flexDirection: 'row',
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  tabSegmentBtn: {
    flex: 1,
    height: 35,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  stack: {
    gap: 13,
  },
  innerStack: {
    gap: 8,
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
  tenureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  personLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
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
