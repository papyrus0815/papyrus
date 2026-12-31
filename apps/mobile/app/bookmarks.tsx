import React, { useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import {
  type BookmarkKind,
  useBookmarkStore,
} from '@/src/entities/bookmark/bookmark-store'
import { RecordThumb } from '@/src/entities/recent/record-thumb'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space } from '@/src/shared/theme/tokens'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { ListRow, RowDivider } from '@/src/shared/ui/list-row'
import { EmptyState, ScreenHeader } from '@/src/shared/ui/primitives'

const KINDS: { key: BookmarkKind; label: string }[] = [
  { key: 'event', label: '사건' },
  { key: 'person', label: '인물' },
  { key: 'country', label: '오늘날 나라' },
  { key: 'historicalCountry', label: '옛 나라' },
  { key: 'dynasty', label: '가문' },
]

export default function BookmarksScreen() {
  const { colors } = useTheme()
  const items = useBookmarkStore((state) => state.items)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)
  const [picked, setPicked] = useState<BookmarkKind | null>(null)

  // 꽂아 둔 종류만 거르기로 보인다
  const kinds = KINDS.map((kind) => ({
    ...kind,
    count: items.filter((item) => item.kind === kind.key).length,
  })).filter((kind) => kind.count > 0)
  const active = kinds.some((kind) => kind.key === picked) ? picked : null
  const shown = active ? items.filter((item) => item.kind === active) : items

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="모아 둔 기록"
        subtitle={items.length > 0 ? `책갈피 ${items.length}개` : undefined}
        onBack={() => nav.back()}
      />
      {kinds.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filters}
          contentContainerStyle={styles.filterRow}
        >
          <ChoiceChip
            label={`전체 ${items.length}`}
            selected={active === null}
            onPress={() => setPicked(null)}
          />
          {kinds.map((kind) => (
            <ChoiceChip
              key={kind.key}
              label={`${kind.label} ${kind.count}`}
              selected={active === kind.key}
              onPress={() => setPicked(kind.key)}
            />
          ))}
        </ScrollView>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={RowDivider}
        ListEmptyComponent={
          <EmptyState
            title="아직 꽂아 둔 책갈피가 없어요"
            description="다시 보고 싶은 기록에 책갈피를 꽂아 보세요."
          />
        }
        renderItem={({ item }) => (
          <ListRow
            leading={
              <RecordThumb
                kind={item.kind}
                title={item.title}
                imageUrl={item.imageUrl}
                emoji={item.emoji}
                domain={item.domain}
              />
            }
            title={item.title}
            titleLines={2}
            meta={item.subtitle}
            detail={item.badge}
            onPress={() => nav.toRecord(item.kind, item.id)}
            action={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.title} 책갈피 빼기`}
                hitSlop={12}
                onPress={() => {
                  haptics.selection()
                  removeBookmark(item.kind, item.id)
                }}
              >
                <Ionicons name="bookmark" size={19} color={colors.brand.primary} />
              </Pressable>
            }
          />
        )}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  filters: { flexGrow: 0 },
  filterRow: { gap: 7, paddingHorizontal: Space.lg, paddingVertical: Space.md },
  list: { paddingBottom: 32 },
})
