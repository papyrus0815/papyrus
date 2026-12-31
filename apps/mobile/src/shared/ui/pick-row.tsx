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
}: {
  mark: React.ReactNode
  label: string
  value: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}, 눌러서 바꾸기`}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [styles.pick, { opacity: pressed ? 0.6 : 1 }]}
    >
      {mark}
      <View style={styles.flex}>
        <Text style={[Typography.caption, { color: colors.text.muted }]}>{label}</Text>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {keepWords(value)}
        </Text>
      </View>
      <Text style={[Typography.titleSm, { color: colors.text.muted }]}>바꾸기</Text>
      <Ionicons name="chevron-forward" size={15} color={colors.text.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
