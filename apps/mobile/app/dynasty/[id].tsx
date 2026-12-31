import React from 'react'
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
import { dynastiesApi, qk } from '@/src/shared/api/endpoints'
import { formatStructuredDate } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  ErrorState,
  HeaderIconButton,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export default function DynastyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()

  const dynastyQuery = useQuery({
    queryKey: qk.dynasties.detail(id),
    queryFn: () => dynastiesApi.getDetail(id),
    enabled: Boolean(id),
  })

  const isSaved = useBookmarkStore((state) =>
    state.isBookmarked('dynasty', id ?? ''),
  )
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)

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
        <ErrorState
          error={dynastyQuery.error}
          onRetry={() => void dynastyQuery.refetch()}
        />
      </SafeAreaView>
    )
  }

  const dynasty = dynastyQuery.data
  const start = formatStructuredDate({
    era: dynasty.startEra,
    year: dynasty.startYear,
    precision: 'year',
  })
  const end = formatStructuredDate({
    era: dynasty.endEra,
    year: dynasty.endYear,
    precision: 'year',
  })
  const spanLabel =
    start || end ? `${start ?? '?'} — ${end ?? '현재'}` : undefined

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={dynasty.name}
        subtitle={`구성원 ${dynasty.memberCount}명`}
        onBack={() => nav.back()}
        right={
          <>
            <HeaderIconButton
              icon="share-outline"
              label="공유"
              onPress={() => {
                void Share.share({
                  message: `${dynasty.name}${spanLabel ? ` (${spanLabel})` : ''} · 구성원 ${dynasty.memberCount}명`,
                })
              }}
            />
            <HeaderIconButton
              icon={isSaved ? 'bookmark' : 'bookmark-outline'}
              active={isSaved}
              label="북마크"
              onPress={() => {
                toggleBookmark({
                  kind: 'dynasty',
                  id: dynasty.id,
                  title: dynasty.name,
                  subtitle: spanLabel ?? `구성원 ${dynasty.memberCount}명`,
                  badge: '왕조·가문',
                  imageUrl: dynasty.crestImageUrl || dynasty.thumbnailUrl,
                })
              }}
            />
          </>
        }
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
            {
              backgroundColor: colors.bg.card,
              borderColor: colors.border.default,
            },
          ]}
        >
          <View style={styles.heroRow}>
            <AvatarThumb
              uri={dynasty.crestImageUrl || dynasty.thumbnailUrl}
              name={dynasty.name}
              size={64}
            />
            <View style={styles.flex}>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                {dynasty.name}
              </Text>
              {spanLabel ? (
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.accent, marginTop: 2 },
                  ]}
                >
                  {spanLabel}
                </Text>
              ) : null}
              {dynasty.originPlace ? (
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.muted, marginTop: 2 },
                  ]}
                >
                  본관·발상지: {dynasty.originPlace}
                </Text>
              ) : null}
            </View>
          </View>

          {dynasty.motto ? (
            <Text style={[Typography.bodySm, { color: colors.brand.primary }]}>
              “{dynasty.motto}”
            </Text>
          ) : null}

          {dynasty.founder ? (
            <Pressable
              onPress={() => nav.toPersonDetail(dynasty.founder!.id)}
              style={[styles.founderChip, { backgroundColor: colors.bg.subtle }]}
            >
              <Text
                style={[Typography.caption, { color: colors.text.secondary }]}
              >
                시조: {formatPersonDisplayName(dynasty.founder)}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={14}
                color={colors.text.muted}
              />
            </Pressable>
          ) : dynasty.founderText ? (
            <Text
              style={[Typography.caption, { color: colors.text.secondary }]}
            >
              시조: {dynasty.founderText}
            </Text>
          ) : null}
        </View>

        {dynasty.description ? (
          <SectionCard title="가문 설명">
            <RichContent content={dynasty.description} />
          </SectionCard>
        ) : null}

        {dynasty.historicalRules.length > 0 ||
        dynasty.modernRules.length > 0 ? (
          <SectionCard title="통치 국가 기록">
            <View style={styles.stack}>
              {dynasty.historicalRules.map((histRule) => (
                <Pressable
                  key={histRule.id}
                  onPress={() =>
                    nav.toHistoricalCountryDetail(histRule.historicalCountryId)
                  }
                  style={[
                    styles.itemRow,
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
                      {histRule.historicalCountryName}
                    </Text>
                    {histRule.startYear || histRule.endYear ? (
                      <Text
                        style={[Typography.caption, { color: colors.text.accent }]}
                      >
                        {histRule.startYear ?? '?'} — {histRule.endYear ?? '?'}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.text.muted}
                  />
                </Pressable>
              ))}

              {dynasty.modernRules.map((modRule) => (
                <Pressable
                  key={modRule.id}
                  onPress={() => nav.toCountryDetail(modRule.countryId)}
                  style={[
                    styles.itemRow,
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
                      {modRule.countryName}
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

        {dynasty.members && dynasty.members.length > 0 ? (
          <SectionCard title="가문 구성원" count={dynasty.memberCount}>
            <View style={styles.stack}>
              {dynasty.members.map((memberItem) => {
                const memberName = formatPersonDisplayName(memberItem)
                return (
                  <Pressable
                    key={memberItem.id}
                    onPress={() => nav.toPersonDetail(memberItem.id)}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor: colors.border.hairline,
                      },
                    ]}
                  >
                    <AvatarThumb
                      uri={memberItem.profileImageUrl}
                      name={memberName}
                      size={36}
                    />
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.text.primary, flex: 1 },
                      ]}
                    >
                      {memberName}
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

        <EntityConnectionsCard kind="dynasty" entityId={dynasty.id} />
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
