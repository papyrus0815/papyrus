import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import type { Person } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export function PersonCard({ person }: { person: Person }) {
  const { colors } = useTheme()
  const displayName = formatPersonDisplayName(person)
  const lifespan = formatPersonLifespan(person)

  const isSaved = useBookmarkStore((s) => s.isBookmarked('person', person.id))
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark)

  const countryLabel = person.country
    ? `${person.country.flagEmoji ? `${person.country.flagEmoji} ` : ''}${person.country.name}`
    : null

  const primaryRole =
    person.regnalName ||
    person.sovereignReigns?.[0]?.regnalName ||
    person.sovereignReigns?.[0]?.title ||
    person.governmentTenures?.[0]?.title ||
    person.governmentTenures?.[0]?.positionDefinition?.title ||
    person.dynasty?.name ||
    null

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        nav.toPersonDetail(person.id)
      }}
      onLongPress={() => {
        haptics.medium()
        nav.toPersonEdit(person.id)
      }}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated,
          borderColor: pressed ? colors.border.strong : colors.border.default,
        },
      ]}
    >
      <AvatarThumb uri={person.profileImageUrl} name={displayName} size={46} />

      <View style={styles.infoCol}>
        <View style={styles.titleRow}>
          <Text
            numberOfLines={1}
            style={[Typography.titleMd, { color: colors.text.primary, flexShrink: 1 }]}
          >
            {displayName}
          </Text>
          {typeof person.influence === 'number' && person.influence >= 70 ? (
            <View
              style={[
                styles.influencePill,
                {
                  backgroundColor: colors.brand.primarySoft,
                  borderColor: colors.brand.primaryBorder,
                },
              ]}
            >
              <Text style={[Typography.micro, { color: colors.text.accent }]}>
                {person.influence}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.metaRow}>
          <Text
            numberOfLines={1}
            style={[Typography.caption, { color: colors.text.secondary }]}
          >
            {lifespan}
          </Text>
          {primaryRole ? (
            <>
              <View style={[styles.dot, { backgroundColor: colors.text.muted }]} />
              <Text
                numberOfLines={1}
                style={[Typography.caption, { color: colors.text.accent, flexShrink: 1 }]}
              >
                {primaryRole}
              </Text>
            </>
          ) : null}
        </View>

        {countryLabel || (person.dynasty?.name && primaryRole !== person.dynasty.name) ? (
          <View style={styles.metaRow}>
            {countryLabel ? (
              <Text
                numberOfLines={1}
                style={[Typography.micro, { color: colors.text.muted }]}
              >
                {countryLabel}
              </Text>
            ) : null}
            {person.dynasty?.name && primaryRole !== person.dynasty.name ? (
              <Text
                numberOfLines={1}
                style={[Typography.micro, { color: colors.text.muted }]}
              >
                · {person.dynasty.name}
              </Text>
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
      >
        <Ionicons
          name={isSaved ? 'bookmark' : 'bookmark-outline'}
          size={17}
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
    paddingVertical: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  influencePill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    opacity: 0.65,
  },
})
