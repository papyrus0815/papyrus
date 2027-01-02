import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'

/** 고른 것을 보여 주고 누르면 다시 고르는 줄 */
export function PickRow({
  mark,
  label,
  value,
  onPress,
  onClear,
}: {
  mark: React.ReactNode
  label: string
  value: string
  /** 없으면 보여 주기만 한다 */
  onPress?: () => void
  /** 고른 것을 비운다 */
  onClear?: () => void
}) {
  const { colors } = useTheme()
  const row = (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `${label} ${value}, 눌러서 바꾸기` : undefined}
      onPress={() => {
        haptics.selection()
        onPress?.()
      }}
      style={({ pressed }) => [styles.pick, styles.flex, { opacity: pressed ? 0.6 : 1 }]}
    >
      {mark}
      <View style={styles.flex}>
        <Text style={[Typography.caption, { color: colors.text.muted }]}>{label}</Text>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {keepWords(value)}
        </Text>
      </View>
      {onPress ? (
        <Text style={[Typography.titleSm, { color: colors.text.muted }]}>바꾸기</Text>
      ) : null}
      {onPress && !onClear ? (
        <Ionicons name="chevron-forward" size={15} color={colors.text.muted} />
      ) : null}
    </Pressable>
  )
  if (!onClear) return <View style={styles.line}>{row}</View>
  return (
    <View style={styles.line}>
      {row}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} 비우기`}
        hitSlop={10}
        onPress={() => {
          haptics.selection()
          onClear()
        }}
      >
        <Ionicons name="close" size={18} color={colors.text.muted} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
