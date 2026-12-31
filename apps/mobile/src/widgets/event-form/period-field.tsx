import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { buildEventIsoString, formatEventDuration } from '@/src/shared/lib/date'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'

function toIso(value: HistoricalDateFieldValue) {
  return buildEventIsoString({
    era: value.era,
    yearText: value.year,
    monthText: value.month,
    dayText: value.day,
  })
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
})
