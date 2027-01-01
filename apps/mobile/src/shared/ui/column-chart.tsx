import React, { useRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'

const BAR_MAX = 84
const COLUMN_MIN = 42

export interface ChartColumn {
  key: string
  label: string
  value: number
  /** 막대 위에 적는 글 */
  text: string
  accessibilityLabel: string
}

/** 세워 둔 막대들 — 넘치면 옆으로 밀고, 가까운 시대부터 보인다 */
export function ColumnChart({
  columns,
  selectedKey,
  onPress,
}: {
  columns: readonly ChartColumn[]
  /** 고른 막대. 없으면 가장 큰 것이 짙다 */
  selectedKey?: string | null
  onPress?: (key: string) => void
}) {
  const { colors } = useTheme()
  const scrollRef = useRef<ScrollView>(null)
  const [frame, setFrame] = React.useState(0)
  const most = Math.max(1, ...columns.map((column) => column.value))
  const fits = frame >= columns.length * COLUMN_MIN
  const strongKey =
    selectedKey ?? columns.find((column) => column.value === most)?.key ?? null
  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      scrollEnabled={!fits}
      showsHorizontalScrollIndicator={false}
      onLayout={({ nativeEvent }) => setFrame(nativeEvent.layout.width)}
      onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      contentContainerStyle={[styles.row, fits && { width: frame }]}
    >
      {columns.map((column) => (
        <Pressable
          key={column.key}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityLabel={column.accessibilityLabel}
          accessibilityState={selectedKey ? { selected: column.key === selectedKey } : undefined}
          onPress={() => {
            haptics.selection()
            onPress?.(column.key)
          }}
          style={({ pressed }) => [
            styles.column,
            fits && styles.stretch,
            { opacity: pressed ? 0.5 : 1 },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[Typography.micro, styles.number, { color: colors.text.secondary }]}
          >
            {column.text}
          </Text>
          <View
            style={[
              styles.bar,
              {
                // 적어도 보이게만 — 높이는 수 그대로 견줄 수 있어야 한다
                height: Math.max(3, (column.value / most) * BAR_MAX),
                backgroundColor:
                  column.key === strongKey ? colors.brand.primary : colors.brand.primaryBorder,
              },
            ]}
          />
          <Text
            numberOfLines={1}
            style={[
              Typography.micro,
              styles.number,
              { color: column.key === strongKey ? colors.text.primary : colors.text.muted },
            ]}
          >
            {column.label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  row: { alignItems: 'flex-end' },
  column: { width: COLUMN_MIN, alignItems: 'center', gap: 5 },
  stretch: { flex: 1, width: undefined },
  bar: { width: 20, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  number: { fontVariant: ['tabular-nums'] },
})
