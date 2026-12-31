import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { FieldLabel, GrowingInput } from './form-fields'

/** 이름표 아래 바로 이어 쓰는 긴 글 */
export function StoryBlock({
  label,
  aiFilled,
  first = false,
  value,
  onChangeText,
  placeholder,
}: {
  label: string
  aiFilled?: boolean
  first?: boolean
  value: string
  onChangeText: (next: string) => void
  placeholder: string
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.story,
        !first && [styles.divider, { borderTopColor: colors.border.hairline }],
      ]}
    >
      <FieldLabel label={label} aiFilled={aiFilled} />
      <GrowingInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        minHeight={48}
        style={styles.storyText}
      />
    </View>
  )
}

/** 제목을 붙인 단락 하나 */
export function StorySection({
  order,
  title,
  content,
  contentPlaceholder,
  onTitle,
  onContent,
  onRemove,
}: {
  /** 화면을 읽어 주는 기능이 쓰는 차례 — 1부터 */
  order: number
  title: string
  content: string
  contentPlaceholder: string
  onTitle: (next: string) => void
  onContent: (next: string) => void
  onRemove: () => void
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.story,
        styles.divider,
        { borderTopColor: colors.border.hairline },
      ]}
    >
      <View style={styles.head}>
        <View style={styles.flex}>
          <GrowingInput
            accessibilityLabel={`${order}번째 단락 제목`}
            value={title}
            onChangeText={onTitle}
            placeholder="단락 제목"
            style={styles.title}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title || '이 단락'} 빼기`}
          hitSlop={10}
          onPress={onRemove}
        >
          <Ionicons name="close" size={18} color={colors.text.muted} />
        </Pressable>
      </View>
      <GrowingInput
        accessibilityLabel={`${order}번째 단락 내용`}
        value={content}
        onChangeText={onContent}
        placeholder={contentPlaceholder}
        minHeight={72}
        style={styles.storyText}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  story: { gap: 6 },
  divider: { borderTopWidth: 1, paddingTop: 14 },
  storyText: { fontSize: 15, lineHeight: 25 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
})
