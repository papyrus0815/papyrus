import React, { useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { EventCard } from '@/src/entities/event/event-card'
import { PersonCard } from '@/src/entities/person/person-card'
import {
  countriesApi,
  eventsApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import { formatStructuredDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  EmptyState,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type CountryTab = 'overview' | 'events' | 'persons'

export default function CountryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const [activeTab, setActiveTab] = useState<CountryTab>('overview')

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

  const eventsQuery = useQuery({
    queryKey: qk.events.list({
      countryIds: id,
      limit: 'all',
      includeSubEvents: true,
    }),
    queryFn: () =>
      eventsApi.getAll({
        countryIds: id,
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

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('country', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)

  if (countryQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="국가 상세" onBack={() => nav.back()} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (countryQuery.isError || !countryQuery.data) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="국가 상세" onBack={() => nav.back()} />
        <ErrorState
          error={countryQuery.error}
          onRetry={() => void countryQuery.refetch()}
        />
      </SafeAreaView>
    )
  }

  const country = countryQuery.data
  const eventsList = eventsQuery.data ?? []
  const personsList = personsQuery.data ?? []
  const foundedEvents = statehoodQuery.data?.founded ?? []
  const dissolvedEvents = statehoodQuery.data?.dissolved ?? []

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={country.name}
        subtitle={country.fullName || country.isoCode}
        onBack={() => nav.back()}
        right={
          <>
            <HeaderIconButton
              icon="share-outline"
              label="공유"
              onPress={() => {
                void Share.share({
                  message: `${country.flagEmoji ? `${country.flagEmoji} ` : ''}${country.name}${
                    country.capital ? ` · 수도 ${country.capital}` : ''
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
                  kind: 'country',
                  id: country.id,
                  title: `${country.flagEmoji ? `${country.flagEmoji} ` : ''}${country.name}`,
                  subtitle: country.capital
                    ? `수도 ${country.capital}`
                    : country.fullName,
                  badge: '현대국가',
                  imageUrl: country.thumbnailUrl,
                })
              }}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={countryQuery.isRefetching}
            onRefresh={() => {
              void countryQuery.refetch()
              void statehoodQuery.refetch()
              void eventsQuery.refetch()
              void personsQuery.refetch()
            }}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.bg.card,
              borderColor: colors.border.default,
            },
          ]}
        >
          <View style={styles.heroRow}>
            <AvatarThumb
              uri={country.thumbnailUrl}
              emoji={country.flagEmoji}
              name={country.name}
              size={64}
              rounded={false}
            />
            <View style={styles.flex}>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                {country.name}
              </Text>
              {country.fullName ? (
                <Text
                  style={[
                    Typography.bodySm,
                    { color: colors.text.secondary, marginTop: 2 },
                  ]}
                >
                  {country.fullName}
                </Text>
              ) : null}
              <Text
                style={[
                  Typography.caption,
                  { color: colors.text.muted, marginTop: 4 },
                ]}
              >
                {[
                  country.capital ? `수도 ${country.capital}` : null,
                  country.isoCode ? `ISO ${country.isoCode}` : null,
                  country.areaSqKm
                    ? `${country.areaSqKm.toLocaleString()} km²`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>

          <View style={styles.quickBtnRow}>
            <Pressable
              onPress={() => {
                haptics.light()
                nav.toEventCreate(country.id)
              }}
              style={[
                styles.quickBtn,
                { backgroundColor: colors.brand.primary },
              ]}
            >
              <Ionicons name="add" size={16} color={colors.brand.onPrimary} />
              <Text
                style={[
                  Typography.caption,
                  { color: colors.brand.onPrimary, fontWeight: '700' },
                ]}
              >
                사건 등록
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.light()
                nav.toPersonCreate(country.id)
              }}
              style={[
                styles.quickBtn,
                {
                  backgroundColor: colors.bg.subtle,
                  borderWidth: 1,
                  borderColor: colors.border.default,
                },
              ]}
            >
              <Ionicons
                name="person-add-outline"
                size={15}
                color={colors.text.primary}
              />
              <Text
                style={[
                  Typography.caption,
                  { color: colors.text.primary, fontWeight: '700' },
                ]}
              >
                인물 등록
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 3탭 세그먼트 */}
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
              {
                key: 'overview',
                label: '역사 계보',
                badge: country.historicalCountries?.length ?? 0,
              },
              { key: 'events', label: '관련 사건', badge: eventsList.length },
              { key: 'persons', label: '인물', badge: personsList.length },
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
                  style={[
                    Typography.caption,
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

        {activeTab === 'overview' ? (
          <View style={styles.stack}>
            {foundedEvents.length > 0 || dissolvedEvents.length > 0 ? (
              <SectionCard title="건국 · 체제 전환 사건">
                <View style={styles.stack}>
                  {foundedEvents.map((ev) => (
                    <Pressable
                      key={`f-${ev.id}`}
                      onPress={() => nav.toEventDetail(ev.id)}
                      style={[
                        styles.hcRow,
                        {
                          backgroundColor: colors.brand.primarySoft,
                          borderColor: colors.brand.primaryBorder,
                        },
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text
                          style={[
                            Typography.micro,
                            { color: colors.brand.primary },
                          ]}
                        >
                          성립 · 출범
                        </Text>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary },
                          ]}
                        >
                          {ev.title}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.brand.primary}
                      />
                    </Pressable>
                  ))}
                  {dissolvedEvents.map((ev) => (
                    <Pressable
                      key={`d-${ev.id}`}
                      onPress={() => nav.toEventDetail(ev.id)}
                      style={[
                        styles.hcRow,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text
                          style={[Typography.micro, { color: colors.text.muted }]}
                        >
                          소멸 · 해체
                        </Text>
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.primary },
                          ]}
                        >
                          {ev.title}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={colors.text.muted}
                      />
                    </Pressable>
                  ))}
                </View>
              </SectionCard>
            ) : null}

            {country.historicalCountries &&
            country.historicalCountries.length > 0 ? (
              <SectionCard
                title="역사적 선행 국가 · 정치체"
                count={country.historicalCountries.length}
              >
                <View style={styles.stack}>
                  {country.historicalCountries.map((hc) => {
                    const startText = formatStructuredDate({
                      era: hc.startEra,
                      year: hc.startYear,
                      precision: 'year',
                    })
                    const endText = formatStructuredDate({
                      era: hc.endEra,
                      year: hc.endYear,
                      precision: 'year',
                    })
                    return (
                      <Pressable
                        key={hc.id}
                        onPress={() => nav.toHistoricalCountryDetail(hc.id)}
                        style={[
                          styles.hcRow,
                          {
                            backgroundColor: colors.bg.subtle,
                            borderColor: colors.border.hairline,
                          },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text
                            style={[
                              Typography.titleSm,
                              { color: colors.text.primary },
                            ]}
                          >
                            {hc.name}
                          </Text>
                          {startText || endText ? (
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.text.accent },
                              ]}
                            >
                              {startText ?? '?'} — {endText ?? '?'}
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
            ) : (
              <EmptyState
                ionicon="compass-outline"
                title="연결된 역사 정치체가 없습니다"
              />
            )}

            <EntityConnectionsCard kind="country" entityId={country.id} />
          </View>
        ) : null}

        {activeTab === 'events' ? (
          <View style={styles.stack}>
            {eventsList.length === 0 ? (
              <EmptyState
                ionicon="book-outline"
                title="등록된 관련 사건이 없습니다"
                actionLabel="사건 등록"
                onAction={() => nav.toEventCreate(country.id)}
              />
            ) : (
              eventsList.map((ev) => <EventCard key={ev.id} event={ev} />)
            )}
          </View>
        ) : null}

        {activeTab === 'persons' ? (
          <View style={styles.stack}>
            {personsList.length === 0 ? (
              <EmptyState
                ionicon="people-outline"
                title="등록된 소속 인물이 없습니다"
                actionLabel="인물 등록"
                onAction={() => nav.toPersonCreate(country.id)}
              />
            ) : (
              personsList.map((personItem) => (
                <PersonCard key={personItem.id} person={personItem} />
              ))
            )}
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
    paddingBottom: 40,
    gap: 13,
  },
  heroCard: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Space.lg,
    gap: Space.md,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  quickBtnRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: Radii.md,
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
  },
  stack: {
    gap: Space.sm,
  },
  hcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
})
