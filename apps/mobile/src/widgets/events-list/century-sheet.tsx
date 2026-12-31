import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/widgets/event-form/bottom-sheet'

export function formatCenturyLabel(century: number): string {
  return century < 0 ? `기원전 ${Math.abs(century)}세기` : `${century}세기`
}

/** 세기를 골라 그 시대 사건만 본다 — 막대 길이가 기록의 양 */
export function CenturySheet({
  visible,
  buckets,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean
  buckets: { century: number; count: number }[]
  selected: number | null
  onSelect: (century: number | null) => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const maxCount = Math.max(1, ...buckets.map((bucket) => bucket.count))
  const totalCount = buckets.reduce((sum, bucket) => sum + bucket.count, 0)

  const renderRow = (key: number | null, label: string, count: number) => {
    const active = selected === key
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`${label} ${count}건`}
        onPress={() => {
          haptics.selection()
          onSelect(key)
          onClose()
        }}
        style={({ pressed }) => [
          styles.row,
          (active || pressed) && { backgroundColor: colors.bg.subtle },
        ]}
      >
        <Text
          style={[
            Typography.titleMd,
            styles.label,
            {
              color: active ? colors.brand.primary : colors.text.primary,
              fontWeight: active ? '700' : '600',
            },
          ]}
        >
          {label}
        </Text>
        <View style={styles.track}>
          {key !== null ? (
            <View
              style={[
                styles.bar,
                {
                  // 제곱근 — 한 세기에 몰려도 적은 쪽이 보이게
                  width: `${Math.max(4, Math.sqrt(count / maxCount) * 100)}%`,
                  backgroundColor: active
                    ? colors.brand.primary
                    : colors.brand.primaryBorder,
                },
              ]}
            />
          ) : null}
        </View>
        <Text style={[Typography.caption, styles.count, { color: colors.text.muted }]}>
          {count}
        </Text>
      </Pressable>
    )
  }

  return (
    <BottomSheet visible={visible} title="어느 시대를 볼까요?" onClose={onClose}>
      <View>
        {renderRow(null, '모든 시대', totalCount)}
        {buckets.map((bucket) =>
          renderRow(
            bucket.century,
            formatCenturyLabel(bucket.century),
            bucket.count,
          ),
        )}
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 44,
    marginHorizontal: -10,
    paddingHorizontal: 10,
    borderRadius: Radii.sm,
  },
  label: { width: 104 },
  track: { flex: 1 },
  bar: { height: 8, borderRadius: 4 },
  count: { width: 34, textAlign: 'right', fontVariant: ['tabular-nums'] },
})
