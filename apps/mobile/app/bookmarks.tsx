import React, { useMemo, useState } from 'react'
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import {
  type BookmarkKind,
  useBookmarkStore,
} from '@/src/entities/bookmark/bookmark-store'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  AvatarThumb,
  EmptyState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export default function BookmarksScreen() {
  const { colors } = useTheme()
  const items = useBookmarkStore((state) => state.items)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)

  const [filterKind, setFilterKind] = useState<'ALL' | BookmarkKind>('ALL')

  const filtered = useMemo(() => {
    if (filterKind === 'ALL') return items
    return items.filter((entry) => entry.kind === filterKind)
  }, [items, filterKind])

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="모아 둔 기록"
        subtitle={`책갈피 ${items.length}개`}
        onBack={() => nav.back()}
      />

      <View style={styles.filterRow}>
        {(
          [
            { key: 'ALL', label: '전체' },
            { key: 'event', label: '사건' },
            { key: 'person', label: '인물' },
            { key: 'country', label: '오늘날 나라' },
            { key: 'historicalCountry', label: '옛 나라' },
            { key: 'dynasty', label: '가문' },
          ] as const
        ).map((tab) => {
          const active = filterKind === tab.key
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                haptics.selection()
                setFilterKind(tab.key)
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active
                    ? colors.brand.primary
                    : colors.bg.subtle,
                  borderColor: active
                    ? colors.brand.primary
                    : colors.border.default,
                },
              ]}
            >
              <Text
                style={[
                  Typography.caption,
                  {
                    color: active
                      ? colors.brand.onPrimary
                      : colors.text.secondary,
                  },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            ionicon="bookmark-outline"
            title="아직 꽂아 둔 책갈피가 없어요"
            description="다시 보고 싶은 기록에 책갈피를 꽂아 보세요."
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              haptics.light()
              if (item.kind === 'event') nav.toEventDetail(item.id)
              else if (item.kind === 'person') nav.toPersonDetail(item.id)
              else if (item.kind === 'country') nav.toCountryDetail(item.id)
              else if (item.kind === 'historicalCountry')
                nav.toHistoricalCountryDetail(item.id)
              else nav.toDynastyDetail(item.id)
            }}
            style={[
              styles.card,
              {
                backgroundColor: colors.bg.card,
                borderColor: colors.border.default,
              },
            ]}
          >
            <AvatarThumb
              uri={item.imageUrl}
              name={item.title}
              icon={item.kind === 'event' ? 'book-outline' : undefined}
              size={44}
            />
            <View style={styles.info}>
              <Text
                numberOfLines={1}
                style={[Typography.titleSm, { color: colors.text.primary }]}
              >
                {item.title}
              </Text>
              {item.subtitle ? (
                <Text
                  numberOfLines={1}
                  style={[Typography.caption, { color: colors.text.muted }]}
                >
                  {item.subtitle}
                </Text>
              ) : null}
            </View>
            {item.badge ? (
              <View
                style={[styles.badge, { backgroundColor: colors.bg.subtle }]}
              >
                <Text style={[Typography.micro, { color: colors.text.accent }]}>
                  {item.badge}
                </Text>
              </View>
            ) : null}
            <Pressable
              onPress={() => {
                haptics.selection()
                removeBookmark(item.kind, item.id)
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${item.title} 책갈피 빼기`}
            >
              <Ionicons name="bookmark" size={19} color={colors.brand.primary} />
            </Pressable>
          </Pressable>
        )}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  listContent: {
    paddingHorizontal: Space.lg,
    paddingBottom: 32,
    gap: Space.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.lg,
    borderWidth: 1,
    gap: Space.md,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
})
