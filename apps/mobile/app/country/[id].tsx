import React from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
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
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export default function CountryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()

  const countryQuery = useQuery({
    queryKey: qk.countries.detail(id),
    queryFn: () => countriesApi.getById(id),
    enabled: Boolean(id),
  })

  const eventsQuery = useQuery({
    queryKey: qk.events.list({ countryIds: id, limit: 25, includeSubEvents: true }),
    queryFn: () =>
      eventsApi.getAll({ countryIds: id, limit: 25, includeSubEvents: true }),
    enabled: Boolean(id),
  })

  const personsQuery = useQuery({
    queryKey: qk.persons.byCountry(id),
    queryFn: () => personsApi.getByCountry(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((s) => s.isBookmarked('country', id ?? ''))
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark)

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
        <ErrorState error={countryQuery.error} onRetry={() => void countryQuery.refetch()} />
      </SafeAreaView>
    )
  }

  const country = countryQuery.data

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
          <HeaderIconButton
            icon={isSaved ? 'bookmark' : 'bookmark-outline'}
            active={isSaved}
            label="북마크"
            onPress={() => {
              toggleBookmark({
                kind: 'country',
                id: country.id,
                title: `${country.flagEmoji ? `${country.flagEmoji} ` : ''}${country.name}`,
                subtitle: country.capital ? `수도 ${country.capital}` : country.fullName,
                badge: '현대국가',
                imageUrl: country.thumbnailUrl,
              })
            }}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={countryQuery.isRefetching}
            onRefresh={() => {
              void countryQuery.refetch()
              void eventsQuery.refetch()
              void personsQuery.refetch()
            }}
            tintColor={colors.brand.primary}
          />
        }
      >
        {/* 국가 요약 카드 */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.bg.card, borderColor: colors.border.default },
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
                <Text style={[Typography.bodySm, { color: colors.text.secondary, marginTop: 2 }]}>
                  {country.fullName}
                </Text>
              ) : null}
              <Text style={[Typography.caption, { color: colors.text.muted, marginTop: 4 }]}>
                {[
                  country.capital ? `수도: ${country.capital}` : null,
                  country.isoCode ? `ISO: ${country.isoCode}` : null,
                  country.areaSqKm ? `${country.areaSqKm.toLocaleString()} km²` : null,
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
              style={[styles.quickBtn, { backgroundColor: colors.brand.primary }]}
            >
              <Ionicons name="add" size={16} color={colors.brand.onPrimary} />
              <Text style={[Typography.caption, { color: colors.brand.onPrimary, fontWeight: '700' }]}>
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
              <Ionicons name="person-add-outline" size={15} color={colors.text.primary} />
              <Text style={[Typography.caption, { color: colors.text.primary, fontWeight: '700' }]}>
                인물 등록
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 연결된 역사 국가 계보 */}
        {country.historicalCountries && country.historicalCountries.length > 0 ? (
          <SectionCard
            title="역사적 선행 국가 · 체제"
            count={country.historicalCountries.length}
          >
            <View style={styles.stack}>
              {country.historicalCountries.map((hc) => {
                const s = formatStructuredDate({
                  era: hc.startEra,
                  year: hc.startYear,
                  precision: 'year',
                })
                const e = formatStructuredDate({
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
                      <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                        {hc.name}
                      </Text>
                      {s || e ? (
                        <Text style={[Typography.caption, { color: colors.text.accent }]}>
                          {s ?? '?'} — {e ?? '?'}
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

        {/* 소속 인물 */}
        {personsQuery.data && personsQuery.data.length > 0 ? (
          <View style={styles.sectionGroup}>
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              인물 ({personsQuery.data.length})
            </Text>
            <View style={styles.stack}>
              {personsQuery.data.slice(0, 15).map((p) => (
                <PersonCard key={p.id} person={p} />
              ))}
            </View>
          </View>
        ) : null}

        {/* 관련 사건 */}
        {eventsQuery.data && eventsQuery.data.length > 0 ? (
          <View style={styles.sectionGroup}>
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              관련 사건 ({eventsQuery.data.length})
            </Text>
            <View style={styles.stack}>
              {eventsQuery.data.map((ev) => (
                <EventCard key={ev.id} event={ev} />
              ))}
            </View>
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
    gap: Space.lg,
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
  sectionGroup: {
    gap: Space.md,
  },
})
