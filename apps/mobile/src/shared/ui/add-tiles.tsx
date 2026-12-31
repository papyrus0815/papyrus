import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { DashedSlot } from './form-fields'

export interface AddTile {
  key: string
  icon: keyof typeof Ionicons.glyphMap
  label: string
  /** 하나만 남았을 때 긴 칸에 함께 보일 설명 */
  hint: string
  loading?: boolean
  onPress: () => void
}

/** 화면 맨 아래에 모아 둔 '더 채울 것' — 여럿이면 나란한 칸으로, 하나면 설명이 있는 긴 칸으로 */
export function AddTiles({ tiles }: { tiles: readonly AddTile[] }) {
  const { colors } = useTheme()
  if (tiles.length === 0) return null
  if (tiles.length === 1) {
    const { key, ...only } = tiles[0]
    return <DashedSlot key={key} card {...only} />
  }
  return (
    <View style={styles.row}>
      {tiles.map((tile) => (
        <Pressable
          key={tile.key}
          accessibilityRole="button"
          accessibilityLabel={tile.label}
          accessibilityHint={tile.hint}
          disabled={tile.loading}
          onPress={() => {
            haptics.light()
            tile.onPress()
          }}
          style={({ pressed }) => [
            styles.tile,
            {
              borderColor: colors.border.strong,
              backgroundColor: pressed ? colors.bg.subtle : 'transparent',
              opacity: tile.loading ? 0.5 : 1,
            },
          ]}
        >
          <Ionicons name={tile.icon} size={21} color={colors.text.secondary} />
          <Text
            style={[Typography.titleSm, styles.label, { color: colors.text.primary }]}
          >
            {keepWords(tile.label)}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    minHeight: 88,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 6,
    paddingVertical: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  label: { textAlign: 'center' },
})
