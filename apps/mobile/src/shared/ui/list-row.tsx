import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'

const LEADING_SIZE = 44
const GAP = 12

/** 상자 없이 이어지는 목록 한 줄 — 인물·국가·가문이 함께 쓴다 */
export function ListRow({
  leading,
  title,
  meta,
  detail,
  trailing,
  saved = false,
  accessibilityHint,
  onPress,
  onLongPress,
}: {
  leading: React.ReactNode
  title: string
  meta?: string | null
  detail?: string | null
  trailing?: string | null
  saved?: boolean
  accessibilityHint?: string
  onPress: () => void
  onLongPress?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      onPress={() => {
        haptics.light()
        onPress()
      }}
      onLongPress={
        onLongPress
          ? () => {
              haptics.medium()
              onLongPress()
            }
          : undefined
      }
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? colors.bg.cardHover : colors.bg.elevated },
      ]}
    >
      {leading}
      <View style={styles.body}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: colors.text.primary }]}
        >
          {keepWords(title)}
        </Text>
        {meta || saved ? (
          <Text
            numberOfLines={1}
            style={[Typography.caption, styles.meta, { color: colors.text.muted }]}
          >
            {saved ? (
              <>
                <Ionicons name="bookmark" size={11} color={colors.brand.primary} />
                {'  '}
              </>
            ) : null}
            {meta}
          </Text>
        ) : null}
        {detail ? (
          <Text
            numberOfLines={1}
            style={[Typography.caption, { color: colors.text.secondary }]}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing ? (
        <Text style={[Typography.caption, styles.meta, { color: colors.text.muted }]}>
          {trailing}
        </Text>
      ) : null}
    </Pressable>
  )
}

/** 줄 사이 가는 선 — 그림을 지나 글자 자리에서 시작한다 */
export function RowDivider({ indent = LEADING_SIZE + GAP }: { indent?: number }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.divider,
        { backgroundColor: colors.bg.elevated, paddingLeft: Space.lg + indent },
      ]}
    >
      <View style={[styles.dividerLine, { backgroundColor: colors.border.hairline }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    paddingHorizontal: Space.lg,
    paddingVertical: 11,
  },
  body: { flex: 1, gap: 2 },
  title: {
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  meta: { fontVariant: ['tabular-nums'] },
  divider: { paddingRight: Space.lg },
  dividerLine: { height: 1 },
})
