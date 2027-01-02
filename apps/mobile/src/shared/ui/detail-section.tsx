import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/src/shared/theme/theme-provider'

/** 화면의 한 묶음 — 상자도 그림도 없이, 큰 제목과 위아래 여백으로만 나눈다 */
export function DetailSection({
  title,
  count,
  rightAction,
  children,
}: {
  title: string
  count?: number
  rightAction?: React.ReactNode
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text.primary }]}
        >
          {title}
          {count ? (
            <Text style={[styles.count, { color: colors.text.muted }]}>
              {'  '}
              {count.toLocaleString()}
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
  section: { paddingVertical: 14, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 },
  title: {
    flex: 1,
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  count: { fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
})
