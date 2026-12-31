import React from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { buildEventIsoString, formatEventDuration } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import type { HistoricalDateFieldValue } from '@/src/shared/ui/historical-date-input'

function toIso(value: HistoricalDateFieldValue) {
  return buildEventIsoString({
    era: value.era,
    yearText: value.year,
    monthText: value.month,
    dayText: value.day,
  })
}

/** '1853년 10월 16일'처럼 읽히는 날짜 한 줄 */
function DateLine({
  label,
  value,
  onChange,
}: {
  label: string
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
    <View style={styles.line}>
      <Text style={[Typography.titleSm, styles.label, { color: colors.text.muted }]}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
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
      {parts.map((part) => (
        <View key={part.key} style={styles.part}>
          <TextInput
            accessibilityLabel={`${label} ${part.unit}`}
            value={value[part.key]}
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

export function PeriodField({
  start,
  end,
  onStart,
  onEnd,
}: {
  start: HistoricalDateFieldValue
  end: HistoricalDateFieldValue
  onStart: (next: HistoricalDateFieldValue) => void
  onEnd: (next: HistoricalDateFieldValue) => void
}) {
  const { colors } = useTheme()
  const startIso = toIso(start)
  const endIso = toIso(end)
  const duration = formatEventDuration({
    startDate: startIso.iso,
    startDatePrecision: startIso.precision,
    endDate: endIso.iso,
    endDatePrecision: endIso.precision,
  })
  return (
    <View style={styles.root}>
      <DateLine label="시작" value={start} onChange={onStart} />
      <DateLine label="끝" value={end} onChange={onEnd} />
      <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
        {duration
          ? `${duration} 동안 이어졌어요`
          : '아는 데까지만 적으세요. 하루 만에 끝났다면 끝은 비워 둡니다.'}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { width: 28 },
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
})
