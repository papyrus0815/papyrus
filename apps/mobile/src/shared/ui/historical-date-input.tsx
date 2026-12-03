import React from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import type { Era } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export interface HistoricalDateFieldValue {
  era: Era
  year: string
  month: string
  day: string
  isUnknown?: boolean
  isApproximate?: boolean
}

export function HistoricalDateInput({
  label,
  value,
  onChange,
  showUnknownToggle = false,
  showApproximateToggle = false,
  disabled = false,
}: {
  label: string
  value: HistoricalDateFieldValue
  onChange: (next: HistoricalDateFieldValue) => void
  showUnknownToggle?: boolean
  showApproximateToggle?: boolean
  disabled?: boolean
}) {
  const { colors } = useTheme()

  const precisionHint = value.isUnknown
    ? '미상'
    : !value.year.trim()
      ? '미입력'
      : value.day.trim()
        ? '년·월·일'
        : value.month.trim()
          ? '년·월 정밀도'
          : '연도 정밀도'

  return (
    <View style={[styles.wrap, disabled && { opacity: 0.45 }]} pointerEvents={disabled ? 'none' : 'auto'}>
      <View style={styles.topRow}>
        <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
          {label}
        </Text>
        <Text style={[Typography.micro, { color: colors.text.accent }]}>
          {precisionHint}
        </Text>
      </View>

      {(showUnknownToggle || showApproximateToggle) && (
        <View style={styles.flagRow}>
          {showUnknownToggle ? (
            <Pressable
              onPress={() => {
                haptics.selection()
                const nextUnknown = !value.isUnknown
                onChange({
                  ...value,
                  isUnknown: nextUnknown,
                  isApproximate: nextUnknown ? false : value.isApproximate,
                })
              }}
              style={[
                styles.flagChip,
                {
                  backgroundColor: value.isUnknown
                    ? colors.brand.primarySoft
                    : colors.bg.subtle,
                  borderColor: value.isUnknown
                    ? colors.brand.primaryBorder
                    : colors.border.default,
                },
              ]}
            >
              <Text
                style={[
                  Typography.caption,
                  {
                    color: value.isUnknown
                      ? colors.brand.primary
                      : colors.text.secondary,
                  },
                ]}
              >
                연대 미상
              </Text>
            </Pressable>
          ) : null}

          {showApproximateToggle && !value.isUnknown ? (
            <Pressable
              onPress={() => {
                haptics.selection()
                onChange({
                  ...value,
                  isApproximate: !value.isApproximate,
                })
              }}
              style={[
                styles.flagChip,
                {
                  backgroundColor: value.isApproximate
                    ? colors.brand.primarySoft
                    : colors.bg.subtle,
                  borderColor: value.isApproximate
                    ? colors.brand.primaryBorder
                    : colors.border.default,
                },
              ]}
            >
              <Text
                style={[
                  Typography.caption,
                  {
                    color: value.isApproximate
                      ? colors.brand.primary
                      : colors.text.secondary,
                  },
                ]}
              >
                약(c.) 추정
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {!value.isUnknown ? (
        <View style={styles.inputsRow}>
          <View
            style={[
              styles.eraSegment,
              {
                backgroundColor: colors.bg.input,
                borderColor: colors.border.default,
              },
            ]}
          >
            {(['AD', 'BC'] as const).map((eraItem) => {
              const active = value.era === eraItem
              return (
                <Pressable
                  key={eraItem}
                  onPress={() => {
                    haptics.selection()
                    onChange({ ...value, era: eraItem })
                  }}
                  style={[
                    styles.eraBtn,
                    active && { backgroundColor: colors.brand.primary },
                  ]}
                >
                  <Text
                    style={[
                      Typography.micro,
                      {
                        color: active ? colors.brand.onPrimary : colors.text.secondary,
                      },
                    ]}
                  >
                    {eraItem}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <TextInput
            value={value.year}
            onChangeText={(t) =>
              onChange({ ...value, year: t.replace(/[^0-9]/g, '').slice(0, 4) })
            }
            placeholder="연도"
            placeholderTextColor={colors.text.muted}
            keyboardType="number-pad"
            style={[
              styles.numInput,
              styles.yearInput,
              {
                backgroundColor: colors.bg.input,
                borderColor: colors.border.default,
                color: colors.text.primary,
              },
            ]}
          />

          <TextInput
            value={value.month}
            onChangeText={(t) =>
              onChange({ ...value, month: t.replace(/[^0-9]/g, '').slice(0, 2) })
            }
            placeholder="월"
            placeholderTextColor={colors.text.muted}
            keyboardType="number-pad"
            style={[
              styles.numInput,
              {
                backgroundColor: colors.bg.input,
                borderColor: colors.border.default,
                color: colors.text.primary,
              },
            ]}
          />

          <TextInput
            value={value.day}
            onChangeText={(t) =>
              onChange({ ...value, day: t.replace(/[^0-9]/g, '').slice(0, 2) })
            }
            placeholder="일"
            placeholderTextColor={colors.text.muted}
            keyboardType="number-pad"
            style={[
              styles.numInput,
              {
                backgroundColor: colors.bg.input,
                borderColor: colors.border.default,
                color: colors.text.primary,
              },
            ]}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    gap: Space.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flagRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  flagChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  inputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
  },
  eraSegment: {
    flexDirection: 'row',
    borderRadius: Radii.sm,
    borderWidth: 1,
    padding: 2,
    height: 42,
    alignItems: 'center',
  },
  eraBtn: {
    paddingHorizontal: 9,
    height: 36,
    borderRadius: Radii.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numInput: {
    flex: 1,
    height: 42,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 14,
    textAlign: 'center',
  },
  yearInput: {
    flex: 1.5,
  },
})
