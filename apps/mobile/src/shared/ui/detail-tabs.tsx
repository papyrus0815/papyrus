import React, { useEffect, useRef } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space } from '@/src/shared/theme/tokens'

export interface DetailTabItem<Key extends string> {
  key: Key
  label: string
  count?: number
}

/** 이보다 많으면 한 줄에 나눠 담지 않고 옆으로 훑는다 */
const FIT_COUNT = 5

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
  const scrolls = tabs.length > FIT_COUNT
  const scrollRef = useRef<ScrollView>(null)
  const frameWidthRef = useRef(0)
  const placesRef = useRef(new Map<Key, { x: number; width: number }>())

  // 옆으로 밀어 넘겨도 고른 탭의 이름이 늘 보이게
  useEffect(() => {
    const place = placesRef.current.get(active)
    if (!place) return
    scrollRef.current?.scrollTo({
      x: Math.max(0, place.x - (frameWidthRef.current - place.width) / 2),
      animated: true,
    })
  }, [active])

  const buttons = tabs.map((tab) => {
    const selected = tab.key === active
    return (
      <Pressable
        key={tab.key}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => onSelect(tab.key)}
        onLayout={({ nativeEvent: { layout } }) =>
          placesRef.current.set(tab.key, { x: layout.x, width: layout.width })
        }
        style={[styles.button, scrolls ? styles.wide : styles.flex]}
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
  })
  const barStyle = {
    backgroundColor: colors.bg.canvas,
    borderBottomColor: colors.border.hairline,
  }
  return scrolls ? (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={({ nativeEvent: { layout } }) => {
        frameWidthRef.current = layout.width
      }}
      style={[styles.line, barStyle]}
      contentContainerStyle={styles.row}
    >
      {buttons}
    </ScrollView>
  ) : (
    <View style={[styles.line, styles.row, barStyle]}>{buttons}</View>
  )
}

const styles = StyleSheet.create({
  line: { borderBottomWidth: 1 },
  row: { flexDirection: 'row', paddingHorizontal: Space.sm },
  flex: { flex: 1 },
  wide: { paddingHorizontal: 13 },
  button: {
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
