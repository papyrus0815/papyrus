import React, { useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type { DemographicRow } from '@/src/shared/api/nation-records.types'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { numberProblem, readNumber } from './figure-sheets'
import { AGE_BANDS, countText } from './nation.lib'

const SEXES = [
  { key: 'male', label: '남자' },
  { key: 'female', label: '여자' },
] as const

const grouped = (text: string) => (text ? Number(text).toLocaleString() : '')

/** 그해 사람 수를 나이와 남녀로 나눠 적는다 */
export function AgeBandsSheet({
  countryId,
  saved,
  onClose,
}: {
  countryId: string
  saved: DemographicRow
  onClose: () => void
}) {
  const { colors } = useTheme()
  const cells = AGE_BANDS.flatMap((band) =>
    SEXES.map((sex) => ({
      key: `${sex.key}Age${band.key}` as const,
      name: `${band.label} ${sex.label}`,
    })),
  )
  const [first] = useState<Record<string, string>>(() =>
    Object.fromEntries(cells.map(({ key }) => [key, saved[key] ?? ''])),
  )
  const [counts, setCounts] = useState(first)
  const sum = cells.reduce((total, { key }) => total + (readNumber(counts[key]) ?? 0), 0)
  const all = Number(saved.population ?? 0)
  const changed = cells.filter(({ key }) => counts[key] !== first[key])
  return (
    <RecordSheet
      title={`${saved.year}년 나이별 인구`}
      savedName={`${saved.year}년 나이별 인구`}
      incomplete={changed.length === 0}
      problem={
        cells
          .map(({ key, name }) => numberProblem(name, counts[key], { whole: true }))
          .find(Boolean) ?? null
      }
      onSave={() =>
        nationRecordsApi.writeFigure(countryId, 'demographic-indicators', {
          year: saved.year,
          ...Object.fromEntries(changed.map(({ key }) => [key, counts[key] || null])),
        })
      }
      onClose={onClose}
    >
      <View style={styles.table}>
        <View style={styles.row}>
          <View style={styles.name} />
          {SEXES.map((sex) => (
            <Text
              key={sex.key}
              style={[Typography.caption, styles.head, { color: colors.text.muted }]}
            >
              {sex.label}
            </Text>
          ))}
        </View>
        {AGE_BANDS.map((band) => (
          <View key={band.key} style={styles.row}>
            <Text style={[Typography.bodyMd, styles.name, { color: colors.text.secondary }]}>
              {band.label}
            </Text>
            {SEXES.map((sex) => {
              const key = `${sex.key}Age${band.key}`
              return (
                <TextInput
                  key={key}
                  accessibilityLabel={`${band.label} ${sex.label}`}
                  value={grouped(counts[key])}
                  onChangeText={(next) =>
                    setCounts((previous) => ({
                      ...previous,
                      [key]: next.replace(/[^0-9]/g, '').slice(0, 11),
                    }))
                  }
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={colors.border.strong}
                  style={[
                    styles.cell,
                    { color: colors.text.primary, backgroundColor: colors.bg.subtle },
                  ]}
                />
              )
            })}
          </View>
        ))}
      </View>
      <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
        {keepWords(
          [
            sum > 0 ? `더하면 ${countText(sum)}명` : '아는 칸만 적어도 돼요',
            all > 0 ? `그해 모두 ${countText(all)}명` : null,
          ]
            .filter(Boolean)
            .join(' · '),
        )}
      </Text>
    </RecordSheet>
  )
}

const styles = StyleSheet.create({
  table: { gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { width: 64, flexShrink: 0 },
  head: { flex: 1, textAlign: 'right', paddingRight: 12 },
  cell: {
    flex: 1,
    // 웹 입력칸은 제 너비를 고집해 줄 밖으로 나간다
    minWidth: 0,
    height: 38,
    paddingHorizontal: 12,
    paddingVertical: 0,
    borderRadius: Radii.sm,
    fontSize: 14,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    outlineWidth: 0,
  },
})
