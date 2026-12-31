import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space } from '@/src/shared/theme/tokens'

export interface DetailTabItem<Key extends string> {
  key: Key
  label: string
  count?: number
}

/** 상세 화면의 탭 — 사건·인물·나라·가문이 함께 쓴다 */
export function DetailTabs<Key extends string>({
  tabs,
  active,
  onSelect,
}: {
  tabs: readonly DetailTabItem<Key>[]
  active: Key
  onSelect: (key: Key) => void
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.bg.canvas,
          borderBottomColor: colors.border.default,
        },
      ]}
    >
      {tabs.map((tab) => {
        const selected = tab.key === active
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(tab.key)}
            style={styles.button}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: selected ? colors.text.primary : colors.text.muted,
                  fontWeight: selected ? '700' : '500',
                },
              ]}
            >
              {tab.label}
              {tab.count ? (
                <Text style={[styles.count, { color: colors.text.muted }]}>
                  {' '}
                  {tab.count}
                </Text>
              ) : null}
            </Text>
            <View
              style={[
                styles.underline,
                selected && { backgroundColor: colors.text.primary },
              ]}
            />
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingHorizontal: Space.sm,
    borderBottomWidth: 1,
  },
  button: {
    flex: 1,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 15 },
  count: { fontSize: 12, fontWeight: '500' },
  underline: {
    position: 'absolute',
    bottom: -1,
    width: 34,
    height: 2.5,
    borderRadius: 2,
  },
})
