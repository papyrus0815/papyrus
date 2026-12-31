import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import type { Person } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useQuickActions } from '@/src/shared/lib/quick-actions-store'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { ListRow } from '@/src/shared/ui/list-row'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { formatPersonCountry } from './person-country'

function getPrimaryRole(person: Person): string | null {
  return (
    person.regnalName ||
    person.sovereignReigns?.[0]?.regnalName ||
    person.sovereignReigns?.[0]?.title ||
    person.governmentTenures?.[0]?.title ||
    person.governmentTenures?.[0]?.positionDefinition?.title ||
    person.dynasty?.name ||
    null
  )
}

/** 목록 한 줄 — 얼굴·이름·생몰년, 그 아래 자리와 나라 */
export function PersonListRow({
  person,
  showInfluence = false,
}: {
  person: Person
  /** 영향력순일 때만 순서의 근거를 오른쪽에 적는다 */
  showInfluence?: boolean
}) {
  const isSaved = useBookmarkStore((state) => state.isBookmarked('person', person.id))
  const openActions = useQuickActions((state) => state.open)
  const displayName = formatPersonDisplayName(person)
  return (
    <ListRow
      leading={
        <AvatarThumb uri={person.profileImageUrl} name={displayName} size={44} />
      }
      title={displayName}
      meta={formatPersonLifespan(person)}
      detail={[getPrimaryRole(person), formatPersonCountry(person)]
        .filter(Boolean)
        .join(' · ')}
      trailing={
        showInfluence && typeof person.influence === 'number'
          ? String(person.influence)
          : null
      }
      saved={isSaved}
      accessibilityHint="길게 누르면 북마크·수정·공유"
      onPress={() => nav.toPersonDetail(person.id)}
      onLongPress={() => openActions({ kind: 'person', person })}
    />
  )
}

export function PersonCard({ person }: { person: Person }) {
  const { colors } = useTheme()
  const openActions = useQuickActions((state) => state.open)
  const displayName = formatPersonDisplayName(person)
  const lifespan = formatPersonLifespan(person)

  const isSaved = useBookmarkStore((state) => state.isBookmarked('person', person.id))
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)

  const countryLabel = formatPersonCountry(person)

  const isMonarch = Boolean(
    person.regnalName || (person.sovereignReigns && person.sovereignReigns.length > 0),
  )

  const primaryRole = getPrimaryRole(person)

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        nav.toPersonDetail(person.id)
      }}
      onLongPress={() => {
        haptics.medium()
        openActions({ kind: 'person', person })
      }}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated,
          borderColor: pressed ? colors.brand.primaryBorder : colors.border.default,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}
    >
      <AvatarThumb uri={person.profileImageUrl} name={displayName} size={48} />

      <View style={styles.infoCol}>
        <View style={styles.titleRow}>
          <Text
            numberOfLines={1}
            style={[styles.nameText, { color: colors.text.primary, flexShrink: 1 }]}
          >
            {displayName}
          </Text>
          {typeof person.influence === 'number' && person.influence >= 70 ? (
            <View
              style={[
                styles.influencePill,
                { backgroundColor: colors.brand.primarySoft },
              ]}
            >
              <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                {person.influence}
              </Text>
            </View>
          ) : null}
        </View>

        <Text
          numberOfLines={1}
          style={[Typography.caption, { color: colors.text.muted }]}
        >
          {lifespan}
        </Text>

        {primaryRole || countryLabel ? (
          <View style={styles.tagRow}>
            {primaryRole ? (
              <View
                style={[
                  styles.roleChip,
                  { backgroundColor: colors.brand.primarySoft },
                ]}
              >
                {isMonarch ? (
                  <Ionicons
                    name="ribbon-outline"
                    size={11}
                    color={colors.brand.primary}
                  />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[Typography.micro, { color: colors.brand.primary }]}
                >
                  {primaryRole}
                </Text>
              </View>
            ) : null}
            {countryLabel ? (
              <View
                style={[
                  styles.countryChip,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    Typography.micro,
                    { color: colors.text.secondary, fontWeight: '500' },
                  ]}
                >
                  {countryLabel}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <Pressable
        onPress={() => {
          haptics.selection()
          toggleBookmark({
            kind: 'person',
            id: person.id,
            title: displayName,
            subtitle: lifespan,
            badge: countryLabel ?? person.dynasty?.name ?? '인물',
            imageUrl: person.profileImageUrl,
          })
        }}
        hitSlop={10}
        accessibilityLabel="인물 북마크 토글"
        style={[
          styles.bookmarkCircle,
          {
            backgroundColor: isSaved ? colors.brand.primarySoft : 'transparent',
          },
        ]}
      >
        <Ionicons
          name={isSaved ? 'bookmark' : 'bookmark-outline'}
          size={16}
          color={isSaved ? colors.brand.primary : colors.text.muted}
        />
      </Pressable>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: Radii.lg,
    borderWidth: 1,
    gap: Space.md,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  infoCol: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nameText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  influencePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  roleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.xs,
    maxWidth: 150,
  },
  countryChip: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.xs,
    maxWidth: 120,
  },
  bookmarkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
