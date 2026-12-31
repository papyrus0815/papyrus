import React, { useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

/** 글이 늘어나면 칸도 같이 늘어나는 입력칸 — 상자 없이 종이에 쓰듯 */
export function GrowingInput({
  minHeight = 24,
  style,
  ...inputProps
}: TextInputProps & { minHeight?: number }) {
  const { colors } = useTheme()
  const [contentHeight, setContentHeight] = useState(minHeight)
  return (
    <TextInput
      {...inputProps}
      multiline
      // 웹은 기본이 두 줄이라 빈 줄이 남는다
      {...(Platform.OS === 'web' ? { rows: 1 } : {})}
      scrollEnabled={false}
      textAlignVertical="top"
      placeholderTextColor={colors.text.muted}
      onContentSizeChange={(sizeEvent) =>
        setContentHeight(sizeEvent.nativeEvent.contentSize.height)
      }
      style={[
        styles.growing,
        { color: colors.text.primary },
        style,
        { height: Math.max(minHeight, Math.ceil(contentHeight)) },
      ]}
    />
  )
}

/** 앞에 이름이 붙은 한 줄 입력 — 줄끼리는 가는 선으로만 나눈다 */
export function LineField({
  label,
  aiFilled = false,
  first = false,
  ...inputProps
}: Omit<TextInputProps, 'style'> & {
  label: string
  aiFilled?: boolean
  first?: boolean
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.line,
        first
          ? styles.lineFirst
          : { borderTopWidth: 1, borderTopColor: colors.border.hairline },
      ]}
    >
      <FieldLabel label={label} aiFilled={aiFilled} />
      <GrowingInput
        accessibilityLabel={label}
        {...inputProps}
        minHeight={22}
        style={styles.lineInput}
      />
    </View>
  )
}

export function FieldLabel({
  label,
  aiFilled = false,
}: {
  label: string
  aiFilled?: boolean
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.labelRow}>
      <Text style={[Typography.caption, { color: colors.text.muted }]}>
        {label}
      </Text>
      {aiFilled ? (
        <Ionicons
          name="sparkles"
          size={11}
          color={colors.brand.primary}
          accessibilityLabel="AI가 채움"
        />
      ) : null}
    </View>
  )
}

/** 고르는 알약 — 평소엔 무채색, 고르면 진하게. 테두리 두께가 그대로라 줄이 밀리지 않는다 */
export function ChoiceChip({
  label,
  selected,
  color,
  onPress,
}: {
  label: string
  selected: boolean
  /** 진영처럼 색이 곧 뜻인 경우에만 */
  color?: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.text.primary : colors.bg.elevated,
          borderColor: selected ? colors.text.primary : colors.border.default,
        },
      ]}
    >
      {color ? (
        <View style={[styles.chipDot, { backgroundColor: color }]} />
      ) : null}
      <Text
        style={[
          styles.chipText,
          { color: selected ? colors.bg.elevated : colors.text.secondary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

/** 비어 있는 자리 — 점선 칸을 눌러 채운다 */
export function DashedSlot({
  icon,
  label,
  hint,
  loading = false,
  disabled = false,
  card = false,
  accessibilityLabel,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  hint?: string
  /** 아직 빈 묶음을 통째로 대신하는 칸 — 카드 안에 또 상자를 넣지 않는다 */
  card?: boolean
  accessibilityLabel?: string
  loading?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled || loading}
      onPress={() => {
        haptics.light()
        onPress()
      }}
      style={({ pressed }) => [
        styles.dashed,
        card && styles.dashedCard,
        {
          borderColor: colors.border.strong,
          opacity: disabled ? 0.5 : 1,
          backgroundColor: pressed ? colors.bg.subtle : 'transparent',
        },
      ]}
    >
      <View
        style={[
          styles.dashedIcon,
          {
            backgroundColor: card ? colors.brand.primarySoft : colors.bg.subtle,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={colors.brand.primary} />
        ) : (
          <Ionicons
            name={icon}
            size={18}
            color={card ? colors.brand.primary : colors.text.secondary}
          />
        )}
      </View>
      <View style={styles.dashedBody}>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {label}
        </Text>
        {hint ? (
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords(hint)}
          </Text>
        ) : null}
      </View>
      {card ? (
        <Ionicons name="add" size={20} color={colors.text.muted} />
      ) : null}
    </Pressable>
  )
}

/** 묶음 제목 오른쪽의 작은 더하기 — 이미 채워진 묶음에 더 넣을 때 */
export function AddMoreButton({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string
  accessibilityLabel: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      onPress={() => {
        haptics.light()
        onPress()
      }}
      style={({ pressed }) => [
        styles.addMore,
        {
          backgroundColor: colors.brand.primarySoft,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Ionicons name="add" size={14} color={colors.brand.primary} />
      <Text style={[styles.chipText, { color: colors.brand.primary }]}>{label}</Text>
    </Pressable>
  )
}

/** 글 사이에 끼우는 가벼운 더하기 */
export function TextAddButton({
  label,
  onPress,
}: {
  label: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={styles.textAdd}
    >
      <Ionicons name="add" size={15} color={colors.text.secondary} />
      <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
        {label}
      </Text>
    </Pressable>
  )
}

/** 적고 더하기를 누르면 목록에 쌓이는 한 줄 */
export function AddTextRow({
  label,
  placeholder,
  value,
  onChangeText,
  onAdd,
}: {
  label: string
  placeholder: string
  value: string
  onChangeText: (next: string) => void
  onAdd: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={[styles.addRow, { backgroundColor: colors.bg.subtle }]}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.text.muted}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={onAdd}
        style={[styles.addInput, { color: colors.text.primary }]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} 넣기`}
        onPress={onAdd}
        hitSlop={8}
      >
        <Ionicons
          name="add-circle"
          size={26}
          color={value.trim() ? colors.brand.primary : colors.border.strong}
        />
      </Pressable>
    </View>
  )
}

export function SheetButton({
  label,
  tone = 'primary',
  loading = false,
  disabled = false,
  onPress,
}: {
  label: string
  /** danger 되돌리기 어려운 일 */
  tone?: 'primary' | 'quiet' | 'danger'
  loading?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  const isFilled = tone !== 'quiet'
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.sheetButton,
        {
          backgroundColor: tone === 'danger'
            ? colors.status.danger
            : isFilled
              ? colors.brand.primary
              : colors.bg.subtle,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={isFilled ? colors.brand.onPrimary : colors.text.secondary}
        />
      ) : null}
      <Text
        style={[
          styles.sheetButtonText,
          {
            color: isFilled ? colors.brand.onPrimary : colors.text.secondary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  growing: {
    fontSize: 15,
    lineHeight: 22,
    padding: 0,
    borderWidth: 0,
    // 웹 미리보기의 파란 초점 테두리를 없앤다
    outlineWidth: 0,
  },
  line: { paddingVertical: 11, gap: 3 },
  lineFirst: { paddingTop: 0 },
  lineInput: { fontSize: 15, lineHeight: 22 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontSize: 13, fontWeight: '600' },
  dashed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  dashedCard: {
    padding: Space.lg,
    borderRadius: Radii.lg,
  },
  addMore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 30,
    paddingLeft: 8,
    paddingRight: 11,
    borderRadius: Radii.pill,
  },
  textAdd: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
  },
  dashedIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dashedBody: { flex: 1, gap: 1 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.md,
    paddingLeft: 14,
    paddingRight: 10,
    height: 46,
  },
  addInput: { flex: 1, height: 46, fontSize: 15, outlineWidth: 0 },
  sheetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: Radii.md,
  },
  sheetButtonText: { fontSize: 15, fontWeight: '700' },
})
