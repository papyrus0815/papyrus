import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { BondYield, DemographicRow } from '@/src/shared/api/nation-records.types'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { byMaturity, countText, maturityLabel } from './nation.lib'
import { FactLines } from './record-peek'

const AGE_BANDS = [
  { key: '80Plus', label: '80세부터' },
  { key: '70To79', label: '70대' },
  { key: '60To69', label: '60대' },
  { key: '50To59', label: '50대' },
  { key: '40To49', label: '40대' },
  { key: '30To39', label: '30대' },
  { key: '20To29', label: '20대' },
  { key: '10To19', label: '10대' },
  { key: '0To9', label: '9세까지' },
] as const

/** 한 줄에 들어가는 만큼만 */
const YEAR_CHIPS = 4

/** 처음과 끝을 넣고 그 사이를 고르게 집는다 */
function spreadYears(years: readonly number[]): number[] {
  if (years.length <= YEAR_CHIPS) return [...years]
  const step = (years.length - 1) / (YEAR_CHIPS - 1)
  return Array.from({ length: YEAR_CHIPS }, (_unused, index) => years[Math.round(index * step)])
}

function YearChips({
  years,
  selected,
  onSelect,
}: {
  years: readonly number[]
  selected: number
  onSelect: (year: number) => void
}) {
  if (years.length < 2) return null
  return (
    <View style={styles.chips}>
      {years.map((year) => (
        <ChoiceChip
          key={year}
          label={String(year)}
          selected={year === selected}
          onPress={() => onSelect(year)}
        />
      ))}
    </View>
  )
}

function EditLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.edit, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>{label}</Text>
    </Pressable>
  )
}

const percent = (value?: number | null) => (value == null ? null : `${value}%`)

/** 인구 — 해를 고르면 사람 수와 나이별 모양이 바뀐다 */
export function PopulationSection({
  rows,
  onWrite,
}: {
  rows: readonly DemographicRow[]
  /** 새 해를 적거나(null) 보고 있는 해를 고친다 */
  onWrite: (saved: DemographicRow | null) => void
}) {
  const { colors } = useTheme()
  const known = rows
    .filter((row) => row.population)
    .sort((left, right) => left.year - right.year)
  const [picked, setPicked] = useState<number | null>(null)
  const shown = known.find((row) => row.year === picked) ?? known[known.length - 1]
  if (!shown) return null

  const peopleIn = (row: DemographicRow, sex: 'male' | 'female', band: string) =>
    Number(row[`${sex}Age${band}`] ?? 0)
  // 해를 바꿔도 막대를 견줄 수 있게 모든 해에서 가장 많은 수를 끝으로 삼는다
  const most = Math.max(
    0,
    ...known.flatMap((row) =>
      AGE_BANDS.flatMap(({ key }) => [peopleIn(row, 'male', key), peopleIn(row, 'female', key)]),
    ),
  )
  const hasBands = AGE_BANDS.some(({ key }) => peopleIn(shown, 'male', key) > 0)
  const width = (count: number) => `${most ? (count / most) * 100 : 0}%` as const

  return (
    <DetailSection
      icon="people-outline"
      title="인구"
      rightAction={<SectionAddButton label="다른 해 인구 추가" onPress={() => onWrite(null)} />}
    >
      <YearChips
        years={spreadYears(known.map((row) => row.year))}
        selected={shown.year}
        onSelect={setPicked}
      />
      <FactLines
        facts={[
          { label: `${shown.year}년`, value: `${countText(Number(shown.population))}명` },
          {
            label: '기대수명',
            value: shown.lifeExpectancy ? `${shown.lifeExpectancy}세` : null,
          },
          {
            label: '출산율',
            value: shown.fertilityRate ? `한 사람이 ${shown.fertilityRate}명` : null,
          },
          { label: '도시에 삶', value: percent(shown.urbanizationRate) },
          { label: '14세까지', value: percent(shown.populationAge0To14) },
          { label: '65세부터', value: percent(shown.populationAge65Plus) },
        ]}
      />
      {hasBands ? (
        <View style={styles.pyramid}>
          <View style={styles.band}>
            <Text style={[Typography.caption, styles.male, { color: colors.text.muted }]}>
              남자
            </Text>
            <View style={styles.bandName} />
            <Text style={[Typography.caption, styles.half, { color: colors.text.muted }]}>
              여자
            </Text>
          </View>
          {AGE_BANDS.map(({ key, label }) => {
            const male = peopleIn(shown, 'male', key)
            const female = peopleIn(shown, 'female', key)
            return (
              <View
                key={key}
                accessible
                accessibilityLabel={`${label} 남자 ${countText(male)}명, 여자 ${countText(female)}명`}
                style={styles.band}
              >
                <View style={[styles.half, styles.maleHalf]}>
                  <View
                    style={[
                      styles.bandBar,
                      { width: width(male), backgroundColor: colors.brand.primary },
                    ]}
                  />
                </View>
                <Text
                  style={[Typography.caption, styles.bandName, { color: colors.text.secondary }]}
                >
                  {label}
                </Text>
                <View style={styles.half}>
                  <View
                    style={[
                      styles.bandBar,
                      { width: width(female), backgroundColor: colors.text.muted },
                    ]}
                  />
                </View>
              </View>
            )
          })}
        </View>
      ) : null}
      <EditLink label={`${shown.year}년 고치기`} onPress={() => onWrite(shown)} />
    </DetailSection>
  )
}

/** 국채 금리 — 해를 고르면 만기별로 견준다 */
export function BondSection({
  bonds,
  onWrite,
}: {
  bonds: readonly BondYield[]
  onWrite: (saved: BondYield | null) => void
}) {
  const { colors } = useTheme()
  const [picked, setPicked] = useState<number | null>(null)
  const known = bonds.filter((bond) => bond.yieldRate !== null)
  const years = [...new Set(known.map((bond) => bond.year))].sort((left, right) => left - right)
  const year = years.includes(picked ?? NaN) ? picked! : years[years.length - 1]
  if (!year) return null
  const shown = known.filter((bond) => bond.year === year).sort(byMaturity)
  const most = Math.max(0.01, ...known.map((bond) => bond.yieldRate!))
  return (
    <DetailSection
      icon="trending-up-outline"
      title="국채 금리"
      rightAction={<SectionAddButton label="금리 추가" onPress={() => onWrite(null)} />}
    >
      <YearChips years={spreadYears(years)} selected={year} onSelect={setPicked} />
      <View style={styles.bonds}>
        {shown.map((bond) => (
          <Pressable
            key={bond.id}
            accessibilityRole="button"
            accessibilityLabel={`${maturityLabel(bond.maturity)} ${bond.yieldRate}% 고치기`}
            onPress={() => onWrite(bond)}
            style={({ pressed }) => [styles.bond, { opacity: pressed ? 0.5 : 1 }]}
          >
            <Text style={[Typography.bodyMd, styles.bondName, { color: colors.text.muted }]}>
              {maturityLabel(bond.maturity)}
            </Text>
            <View style={styles.half}>
              <View
                style={[
                  styles.bondBar,
                  {
                    width: `${Math.max(0, bond.yieldRate! / most) * 100}%`,
                    backgroundColor: colors.brand.primary,
                  },
                ]}
              />
            </View>
            <Text style={[Typography.bodyMd, styles.rate, { color: colors.text.primary }]}>
              {bond.yieldRate}%
            </Text>
          </Pressable>
        ))}
      </View>
      {shown[0]?.source ? (
        <Text style={[Typography.caption, { color: colors.text.muted }]}>
          {keepWords(shown[0].source)}
        </Text>
      ) : null}
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pyramid: { gap: 5, paddingTop: 4 },
  band: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  half: { flex: 1 },
  male: { flex: 1, textAlign: 'right' },
  maleHalf: { alignItems: 'flex-end' },
  bandName: { width: 56, textAlign: 'center' },
  bandBar: { height: 12, borderRadius: 3 },
  edit: { alignSelf: 'flex-end' },
  bonds: { gap: 1 },
  bond: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 32 },
  bondName: { width: 76, fontVariant: ['tabular-nums'] },
  bondBar: { height: 8, borderRadius: 4 },
  rate: { width: 52, textAlign: 'right', fontVariant: ['tabular-nums'] },
})
