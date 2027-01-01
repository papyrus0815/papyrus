import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useRecentStore } from '@/src/entities/recent/recent-store'
import { RecordThumb } from '@/src/entities/recent/record-thumb'
import { haptics } from '@/src/shared/lib/haptics'
import { nav, type RecordKind } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const SHOWN = 8

/** 보다가 만 기록으로 바로 돌아가는 줄 */
export function RecentStrip({
  title = '방금 본 기록',
  kinds,
}: {
  title?: string
  /** 이 종류만. 없으면 모두 */
  kinds?: readonly RecordKind[]
}) {
  const { colors } = useTheme()
  const visited = useRecentStore((state) => state.items)
  const items = kinds ? visited.filter((item) => kinds.includes(item.kind)) : visited
  if (items.length === 0) return null
  return (
    <View style={styles.stack}>
      <Text style={[Typography.titleLg, styles.title, { color: colors.text.primary }]}>
        {title}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {items.slice(0, SHOWN).map((item) => (
          <Pressable
            key={`${item.kind}:${item.id}`}
            accessibilityRole="button"
            onPress={() => {
              haptics.light()
              nav.toRecord(item.kind, item.id)
            }}
            style={({ pressed }) => [
              styles.card,
              {
                borderColor: colors.border.default,
                backgroundColor: pressed ? colors.bg.subtle : colors.bg.elevated,
              },
            ]}
          >
            <RecordThumb {...item} size={38} />
            <View style={styles.text}>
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
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  title: { paddingHorizontal: Space.lg },
  row: { gap: 8, paddingHorizontal: Space.lg },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: 208,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  text: { flex: 1, gap: 1 },
})
