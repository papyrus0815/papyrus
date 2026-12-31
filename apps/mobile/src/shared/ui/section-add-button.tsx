import React from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'

/** 묶음 머리 오른쪽의 '+ 추가' */
export function SectionAddButton({
  label,
  onPress,
}: {
  /** 화면을 읽어 주는 기능이 읽을 이름 (예: 사건 등록) */
  label: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={() => {
        haptics.light()
        onPress()
      }}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: colors.brand.primarySoft,
          borderColor: colors.brand.primaryBorder,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Ionicons name="add" size={13} color={colors.brand.primary} />
      <Text style={[Typography.micro, { color: colors.brand.primary }]}>추가</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
})
