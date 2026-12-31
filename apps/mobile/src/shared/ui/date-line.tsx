import React from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import type { Era } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'

export interface HistoricalDateFieldValue {
  era: Era
  year: string
  month: string
  day: string
  isUnknown?: boolean
  isApproximate?: boolean
}

/** '1853년 10월 16일'처럼 읽히는 날짜 한 줄 */
export function DateLine({
  label,
  hideLabel = false,
  disabled = false,
  adOnly = false,
  value,
  onChange,
}: {
  label: string
  /** 묶음 제목이 이미 무엇인지 말해 줄 때 */
  hideLabel?: boolean
  disabled?: boolean
  /** 기원전을 담지 못하는 칸이면 고르는 단추를 두지 않는다 */
  adOnly?: boolean
  value: HistoricalDateFieldValue
  onChange: (next: HistoricalDateFieldValue) => void
}) {
  const { colors } = useTheme()
  const isBc = value.era === 'BC'
  const parts = [
    { key: 'year', unit: '년', max: 4, width: 62 },
    { key: 'month', unit: '월', max: 2, width: 40 },
    { key: 'day', unit: '일', max: 2, width: 40 },
  ] as const
  return (
    <View style={[styles.line, disabled && styles.disabled]}>
      {hideLabel ? null : (
        <Text style={[Typography.titleSm, styles.label, { color: colors.text.muted }]}>
          {label}
        </Text>
      )}
      {adOnly ? null : (
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          accessibilityLabel={`${label} ${isBc ? '기원전' : '서기'}, 눌러서 바꾸기`}
          onPress={() => {
            haptics.selection()
            onChange({ ...value, era: isBc ? 'AD' : 'BC' })
          }}
          style={[styles.era, { borderColor: colors.border.default }]}
        >
          <Text
            style={[
              Typography.titleSm,
              { color: isBc ? colors.text.primary : colors.text.muted },
            ]}
          >
            {isBc ? '기원전' : '서기'}
          </Text>
        </Pressable>
      )}
      {parts.map((part) => (
        <View key={part.key} style={styles.part}>
          <TextInput
            accessibilityLabel={`${label} ${part.unit}`}
            value={value[part.key]}
            editable={!disabled}
            onChangeText={(nextText) =>
              onChange({
                ...value,
                [part.key]: nextText.replace(/[^0-9]/g, '').slice(0, part.max),
              })
            }
            keyboardType="number-pad"
            placeholder={part.key === 'year' ? '····' : '··'}
            placeholderTextColor={colors.border.strong}
            style={[
              styles.number,
              {
                width: part.width,
                color: colors.text.primary,
                backgroundColor: colors.bg.subtle,
              },
            ]}
          />
          <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
            {part.unit}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { minWidth: 28 },
  era: {
    width: 52,
    height: 38,
    borderWidth: 1,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  part: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  number: {
    height: 38,
    borderRadius: Radii.sm,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
    padding: 0,
    outlineWidth: 0,
  },
  disabled: { opacity: 0.4 },
})
