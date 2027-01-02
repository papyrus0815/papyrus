import React, { useState } from 'react'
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
  action,
  saved = false,
  titleLines = 1,
  detailLines = 1,
  accessibilityHint,
  onPress,
  onLongPress,
}: {
  leading: React.ReactNode
  title: string
  meta?: string | null
  detail?: string | null
  trailing?: string | null
  /** 줄 끝에 따로 누르는 단추 */
  action?: React.ReactNode
  saved?: boolean
  titleLines?: number
  detailLines?: number
  accessibilityHint?: string
  /** 없으면 읽기만 하는 줄 */
  onPress?: () => void
  onLongPress?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      disabled={!onPress && !onLongPress}
      onPress={() => {
        if (!onPress) return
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
        detail ? styles.tall : null,
        pressed && { backgroundColor: colors.bg.cardHover },
      ]}
    >
      {leading}
      <View style={styles.body}>
        <Text
          numberOfLines={titleLines}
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
            numberOfLines={detailLines}
            style={[Typography.caption, { color: colors.text.secondary }]}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing ? (
        <Text
          style={[Typography.caption, styles.meta, styles.end, { color: colors.text.muted }]}
        >
          {trailing}
        </Text>
      ) : null}
      {action ? <View style={styles.end}>{action}</View> : null}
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
        { paddingLeft: Space.lg + indent },
      ]}
    >
      <View style={[styles.dividerLine, { backgroundColor: colors.border.hairline }]} />
    </View>
  )
}

/** 얼굴 대신 그림이 앞에 서는 줄의 앞머리 */
export function RowIcon({ name }: { name: keyof typeof Ionicons.glyphMap }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.rowIcon, { backgroundColor: colors.bg.subtle }]}>
      <Ionicons name={name} size={19} color={colors.text.secondary} />
    </View>
  )
}

const FIRST_VISIBLE = 30

/**
 * 묶음 카드 안의 줄들 — 상자 없이 가는 선으로만 나눈다.
 * 수백 줄이 한꺼번에 그려져 멈칫하지 않게 처음에는 앞부분만 보이고, 누르면 이어서 보인다.
 */
export function RowGroup<Item>({
  items,
  keyOf,
  renderRow,
  dividerIndent,
  firstVisible = FIRST_VISIBLE,
}: {
  items: readonly Item[]
  keyOf: (item: Item, index: number) => string
  renderRow: (item: Item) => React.ReactNode
  dividerIndent?: number
  firstVisible?: number
}) {
  const { colors } = useTheme()
  const [visibleCount, setVisibleCount] = useState(firstVisible)
  const restCount = items.length - visibleCount
  return (
    <View style={styles.group}>
      {items.slice(0, visibleCount).map((item, index) => (
        <React.Fragment key={keyOf(item, index)}>
          {index > 0 ? <RowDivider indent={dividerIndent} /> : null}
          {renderRow(item)}
        </React.Fragment>
      ))}
      {restCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.selection()
            setVisibleCount((prev) => prev + FIRST_VISIBLE)
          }}
          style={({ pressed }) => [styles.more, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.moreText, { color: colors.text.secondary }]}>
            {restCount}개 더 있어요
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.text.muted} />
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { marginHorizontal: -Space.lg, marginBottom: -Space.sm, marginTop: -4 },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 46,
  },
  moreText: { fontSize: 14, fontWeight: '600' },
  rowIcon: {
    width: LEADING_SIZE,
    height: LEADING_SIZE,
    borderRadius: LEADING_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    paddingHorizontal: Space.lg,
    paddingVertical: 12,
  },
  tall: { alignItems: 'flex-start' },
  end: { alignSelf: 'center' },
  body: { flex: 1, gap: 2 },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  meta: { fontVariant: ['tabular-nums'] },
  divider: { paddingRight: Space.lg },
  dividerLine: { height: 1 },
})
