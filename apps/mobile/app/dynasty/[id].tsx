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
import { dynastiesApi, qk } from '@/src/shared/api/endpoints'
import { formatStructuredDate } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  ErrorState,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export default function DynastyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()

  const dynastyQuery = useQuery({
    queryKey: qk.dynasties.detail(id),
    queryFn: () => dynastiesApi.getDetail(id),
    enabled: Boolean(id),
  })

  if (dynastyQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="왕조 · 가문" onBack={() => nav.back()} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (dynastyQuery.isError || !dynastyQuery.data) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="왕조 · 가문" onBack={() => nav.back()} />
        <ErrorState error={dynastyQuery.error} onRetry={() => void dynastyQuery.refetch()} />
      </SafeAreaView>
    )
  }

  const d = dynastyQuery.data
  const start = formatStructuredDate({
    era: d.startEra,
    year: d.startYear,
    precision: 'year',
  })
  const end = formatStructuredDate({
    era: d.endEra,
    year: d.endYear,
    precision: 'year',
  })

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={d.name}
        subtitle={`구성원 ${d.memberCount}명`}
        onBack={() => nav.back()}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={dynastyQuery.isRefetching}
            onRefresh={() => void dynastyQuery.refetch()}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.bg.card, borderColor: colors.border.default },
          ]}
        >
          <View style={styles.heroRow}>
            <AvatarThumb
              uri={d.crestImageUrl || d.thumbnailUrl}
              name={d.name}
              size={64}
            />
            <View style={styles.flex}>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                {d.name}
              </Text>
              {start || end ? (
                <Text style={[Typography.caption, { color: colors.text.accent, marginTop: 2 }]}>
                  {start ?? '?'} — {end ?? '현재'}
                </Text>
              ) : null}
              {d.originPlace ? (
                <Text style={[Typography.caption, { color: colors.text.muted, marginTop: 2 }]}>
                  본관·발상지: {d.originPlace}
                </Text>
              ) : null}
            </View>
          </View>

          {d.motto ? (
            <Text style={[Typography.bodySm, { color: colors.brand.primary }]}>
              “{d.motto}”
            </Text>
          ) : null}

          {d.founder ? (
            <Pressable
              onPress={() => nav.toPersonDetail(d.founder!.id)}
              style={[styles.founderChip, { backgroundColor: colors.bg.subtle }]}
            >
              <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                시조: {formatPersonDisplayName(d.founder)}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.text.muted} />
            </Pressable>
          ) : d.founderText ? (
            <Text style={[Typography.caption, { color: colors.text.secondary }]}>
              시조: {d.founderText}
            </Text>
          ) : null}
        </View>

        {d.description ? (
          <SectionCard title="가문 설명">
            <RichContent content={d.description} />
          </SectionCard>
        ) : null}

        {(d.historicalRules.length > 0 || d.modernRules.length > 0) ? (
          <SectionCard title="통치 국가 기록">
            <View style={styles.stack}>
              {d.historicalRules.map((hr) => (
                <Pressable
                  key={hr.id}
                  onPress={() => nav.toHistoricalCountryDetail(hr.historicalCountryId)}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.hairline,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                      {hr.historicalCountryName}
                    </Text>
                    {hr.startYear || hr.endYear ? (
                      <Text style={[Typography.caption, { color: colors.text.accent }]}>
                        {hr.startYear ?? '?'} — {hr.endYear ?? '?'}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                </Pressable>
              ))}

              {d.modernRules.map((mr) => (
                <Pressable
                  key={mr.id}
                  onPress={() => nav.toCountryDetail(mr.countryId)}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.hairline,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                      {mr.countryName}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                </Pressable>
              ))}
            </View>
          </SectionCard>
        ) : null}

        {d.members && d.members.length > 0 ? (
          <SectionCard title="가문 구성원" count={d.memberCount}>
            <View style={styles.stack}>
              {d.members.map((m) => {
                const name = formatPersonDisplayName(m)
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => nav.toPersonDetail(m.id)}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor: colors.border.hairline,
                      },
                    ]}
                  >
                    <AvatarThumb uri={m.profileImageUrl} name={name} size={36} />
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.text.primary, flex: 1 },
                      ]}
                    >
                      {name}
                    </Text>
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
  founderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  stack: {
    gap: Space.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
})
