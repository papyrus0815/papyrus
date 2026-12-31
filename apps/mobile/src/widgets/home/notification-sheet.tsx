import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { NotificationItem } from '@/src/shared/api/types'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { SheetButton } from '@/src/shared/ui/form-fields'
import { EmptyState } from '@/src/shared/ui/primitives'

export function NotificationSheet({
  visible,
  items,
  onOpen,
  onReadAll,
  onClose,
}: {
  visible: boolean
  items: NotificationItem[]
  onOpen: (item: NotificationItem) => void
  onReadAll: () => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const unreadCount = items.filter((item) => item.unread).length
  return (
    <BottomSheet
      visible={visible}
      title={unreadCount > 0 ? `새 소식 ${unreadCount}` : '소식'}
      onClose={onClose}
      footer={
        unreadCount > 0 ? (
          <SheetButton tone="quiet" label="모두 읽음" onPress={onReadAll} />
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <EmptyState title="아직 소식이 없어요" />
      ) : (
        <View>
          {items.map((item, itemIndex) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => onOpen(item)}
              style={({ pressed }) => [
                styles.row,
                itemIndex > 0 && {
                  borderTopWidth: 1,
                  borderTopColor: colors.border.hairline,
                },
                pressed && styles.pressed,
              ]}
            >
              <View
                accessibilityLabel={item.unread ? '안 읽음' : undefined}
                style={[
                  styles.dot,
                  item.unread && { backgroundColor: colors.brand.primary },
                ]}
              />
              <View style={styles.text}>
                <Text
                  numberOfLines={2}
                  style={[
                    Typography.titleMd,
                    {
                      color: item.unread
                        ? colors.text.primary
                        : colors.text.secondary,
                    },
                  ]}
                >
                  {keepWords(item.title)}
                </Text>
                {item.preview ? (
                  <Text
                    numberOfLines={2}
                    style={[Typography.bodySm, { color: colors.text.secondary }]}
                  >
                    {keepWords(item.preview)}
                  </Text>
                ) : null}
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  {[item.time, item.actorName].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, paddingVertical: 12 },
  pressed: { opacity: 0.6 },
  // 읽은 것도 자리를 비워 글줄이 어긋나지 않게
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 8 },
  text: { flex: 1, gap: 2 },
})
