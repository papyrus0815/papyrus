import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

/** 상세 화면의 한 묶음 — 제목 앞 그림이 묶음을 알려 주고, 안쪽은 상자 없이 줄로만 나눈다 */
export function DetailSection({
  title,
  icon,
  count,
  rightAction,
  children,
}: {
  title: string
  icon: keyof typeof Ionicons.glyphMap
  count?: number
  rightAction?: React.ReactNode
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconCircle, { backgroundColor: colors.brand.primarySoft }]}>
          <Ionicons name={icon} size={15} color={colors.brand.primary} />
        </View>
        <Text
          style={[
            Typography.titleLg,
            styles.title,
            { color: colors.text.primary },
          ]}
        >
          {title}
          {count ? (
            <Text style={{ color: colors.text.muted, fontWeight: '500' }}>
              {'  '}
              {count}
            </Text>
          ) : null}
        </Text>
        {rightAction}
      </View>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    // 끝까지 닿는 줄이 둥근 모서리를 덮지 않게
    overflow: 'hidden',
    padding: Space.lg,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontWeight: '700',
  },
})
