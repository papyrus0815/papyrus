import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  BondYield,
  DemographicRow,
  NationScope,
  TradeRecord,
} from '@/src/shared/api/nation-records.types'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { ChoiceChip, LineField } from '@/src/shared/ui/form-fields'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import {
  countText,
  CURRENCIES,
  MATURITY_ORDER,
  maturityLabel,
  moneyText,
  toChoices,
} from './nation.lib'

/** 쉼표를 섞어 적어도 읽는다. 비었으면 null, 수가 아니면 NaN */
export function readNumber(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '')
  return clean ? Number(clean) : null
}

const textOf = (value: string | number | null | undefined) =>
  value == null ? '' : String(Number(value))

/** 잘못 적은 수의 까닭. 괜찮으면 null */
export function numberProblem(
  label: string,
  text: string,
  { max, whole }: { max?: number; whole?: boolean } = {},
): string | null {
  const value = readNumber(text)
  if (value === null) return null
  if (!Number.isFinite(value) || value < 0) return `‘${label}’은 숫자로만 적어 주세요.`
  if (whole && !Number.isSafeInteger(value)) return `‘${label}’은 소수점 없이 적어 주세요.`
  return max !== undefined && value > max ? `‘${label}’은 ${max}까지만 적을 수 있어요.` : null
}

const yearProblem = (text: string, taken: boolean, what: string) => {
  const year = readNumber(text)
  if (year === null) return null
  if (!Number.isInteger(year) || year < 1 || year > new Date().getFullYear() + 50)
    return '몇 년인지 다시 봐 주세요.'
  return taken ? `${year}년 ${what} 이미 적혀 있어요. 그 기록을 눌러 고쳐 주세요.` : null
}

function Readout({ children }: { children: string | null }) {
  const { colors } = useTheme()
  return children ? (
    <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
      {keepWords(children)}
    </Text>
  ) : null
}

function YearLine({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <LineField
      first
      label="몇 년"
      value={value}
      onChangeText={onChange}
      keyboardType="number-pad"
      maxLength={4}
      placeholder="예: 1950"
    />
  )
}

const POPULATION_FIELDS = [
  { key: 'lifeExpectancy', label: '기대수명(세)', placeholder: '예: 72.5', max: 150 },
  { key: 'fertilityRate', label: '출산율(한 사람이 낳는 아이)', placeholder: '예: 2.1', max: 20 },
  { key: 'urbanizationRate', label: '도시에 사는 비율(%)', placeholder: '예: 61.4', max: 100 },
  { key: 'populationAge0To14', label: '14세까지(%)', placeholder: '예: 24', max: 100 },
  { key: 'populationAge65Plus', label: '65세부터(%)', placeholder: '예: 11.3', max: 100 },
] as const

/** 어느 해의 인구를 적거나 고친다 */
export function PopulationSheet({
  countryId,
  rows,
  saved,
  onClose,
}: {
  countryId: string
  rows: readonly DemographicRow[]
  saved: DemographicRow | null
  onClose: () => void
}) {
  const [year, setYear] = useState(saved ? String(saved.year) : '')
  const firstPeople = textOf(saved?.population)
  const [people, setPeople] = useState(firstPeople)
  const [first] = useState<Record<string, string>>(() =>
    Object.fromEntries(POPULATION_FIELDS.map(({ key }) => [key, textOf(saved?.[key])])),
  )
  const [rest, setRest] = useState(first)
  const count = readNumber(people)
  const problem =
    yearProblem(
      year,
      !saved && rows.some((row) => row.year === readNumber(year)),
      '인구가',
    ) ??
    numberProblem('사람 수', people, { whole: true }) ??
    POPULATION_FIELDS.map(({ key, label, max }) =>
      numberProblem(label, rest[key], { max }),
    ).find(Boolean) ??
    null
  return (
    <RecordSheet
      title={saved ? `${saved.year}년 인구 고치기` : '인구 적기'}
      savedName={saved ? `${saved.year}년 인구` : null}
      incomplete={!year || !count}
      problem={problem}
      onSave={() =>
        nationRecordsApi.writeFigure(countryId, 'demographic-indicators', {
          year: readNumber(year),
          // 손대지 않은 칸은 보내지 않아 적힌 그대로 둔다
          ...(people === firstPeople ? {} : { population: String(count) }),
          ...Object.fromEntries(
            POPULATION_FIELDS.filter(({ key }) => rest[key] !== first[key]).map(({ key }) => [
              key,
              readNumber(rest[key]),
            ]),
          ),
        })
      }
      onRemove={async () =>
        saved &&
        nationRecordsApi.removeFigure(countryId, 'demographic-indicators', String(saved.year))
      }
      onClose={onClose}
    >
      {saved ? null : <YearLine value={year} onChange={setYear} />}
      <View style={styles.pair}>
        <LineField
          first
          label="사람 수"
          value={people}
          onChangeText={setPeople}
          keyboardType="number-pad"
          placeholder="예: 20188641"
        />
        <Readout>{count && count >= 1e4 && !problem ? `${countText(count)}명` : null}</Readout>
      </View>
      {POPULATION_FIELDS.map(({ key, label, placeholder }) => (
        <LineField
          key={key}
          first
          label={label}
          value={rest[key]}
          onChangeText={(next) => setRest((previous) => ({ ...previous, [key]: next }))}
          keyboardType="decimal-pad"
          placeholder={placeholder}
        />
      ))}
    </RecordSheet>
  )
}

/** 어느 해, 어느 만기의 국채 금리를 적거나 고친다 */
export function BondSheet({
  countryId,
  rows,
  saved,
  onClose,
}: {
  countryId: string
  rows: readonly BondYield[]
  saved: BondYield | null
  onClose: () => void
}) {
  const [year, setYear] = useState(saved ? String(saved.year) : '')
  const [maturity, setMaturity] = useState(saved?.maturity ?? 'Y10')
  const [rate, setRate] = useState(textOf(saved?.yieldRate))
  const isTaken =
    !saved &&
    rows.some((row) => row.year === readNumber(year) && row.maturity === maturity)
  const name = saved ? `${saved.year}년 ${maturityLabel(saved.maturity)} 금리` : null
  return (
    <RecordSheet
      title={name ? `${name} 고치기` : '국채 금리 적기'}
      savedName={name}
      incomplete={!year || !rate.trim()}
      problem={
        yearProblem(year, isTaken, `${maturityLabel(maturity)} 금리가`) ??
        (Number.isFinite(Number(rate)) ? null : '금리는 숫자로만 적어 주세요.')
      }
      onSave={() =>
        nationRecordsApi.writeFigure(countryId, 'bond-yields', {
          year: readNumber(year),
          maturity,
          yieldRate: Number(rate),
        })
      }
      onRemove={async () =>
        saved &&
        nationRecordsApi.removeFigure(
          countryId,
          'bond-yields',
          `${saved.year}/${saved.maturity}`,
        )
      }
      onClose={onClose}
    >
      {saved ? null : (
        <>
          <YearLine value={year} onChange={setYear} />
          <SheetGroup label="얼마 동안 빌렸나요">
            {MATURITY_ORDER.map((key) => (
              <ChoiceChip
                key={key}
                label={maturityLabel(key)}
                selected={maturity === key}
                onPress={() => setMaturity(key)}
              />
            ))}
          </SheetGroup>
        </>
      )}
      <LineField
        first
        label="금리(%)"
        value={rate}
        onChangeText={setRate}
        // 금리는 0보다 낮을 수도 있다
        keyboardType="numbers-and-punctuation"
        placeholder="예: 4.25"
      />
    </RecordSheet>
  )
}

const SCALES = [
  { key: 'ONE', label: '그대로', times: 1 },
  { key: 'THOUSAND', label: '천', times: 1e3 },
  { key: 'MILLION', label: '백만', times: 1e6 },
  { key: 'BILLION', label: '십억', times: 1e9 },
  { key: 'TRILLION', label: '조', times: 1e12 },
]

/** 어느 해에 얼마를 팔고 샀는지. 물건 목록은 건드리지 않는다 */
export function TradeSheet({
  scope,
  rows,
  saved,
  onClose,
}: {
  scope: NationScope
  rows: readonly TradeRecord[]
  saved: TradeRecord | null
  onClose: () => void
}) {
  const [year, setYear] = useState(saved ? String(saved.year) : '')
  const [sold, setSold] = useState(textOf(saved?.exportValue))
  const [bought, setBought] = useState(textOf(saved?.importValue))
  const [currency, setCurrency] = useState(saved ? (saved.currencyCode ?? null) : 'USD')
  const [scale, setScale] = useState(saved?.valueScale ?? 'MILLION')
  const [source, setSource] = useState(saved?.sourceName ?? '')
  const problem =
    yearProblem(
      year,
      !saved && rows.some((row) => row.signedYear === readNumber(year)),
      '교역이',
    ) ??
    numberProblem('판 돈', sold) ??
    numberProblem('산 돈', bought)
  const times = SCALES.find((item) => item.key === scale)?.times ?? 1
  const spell = (text: string) => {
    const value = readNumber(text)
    return value && !problem ? moneyText(value * times, currency) : null
  }
  const currencies = toChoices(CURRENCIES)
  return (
    <RecordSheet
      title={saved ? `${saved.year}년 교역 고치기` : '교역 적기'}
      savedName={saved ? `${saved.year}년 교역` : null}
      incomplete={!year || (!sold.trim() && !bought.trim())}
      problem={problem}
      onSave={() =>
        nationRecordsApi.writeTrade(scope, saved, {
          year: readNumber(year)!,
          exportValue: readNumber(sold),
          importValue: readNumber(bought),
          currencyCode: currency,
          valueScale: scale,
          sourceName: source.trim() || null,
        })
      }
      onRemove={async () => saved && nationRecordsApi.remove('/trade/records', saved.id)}
      onClose={onClose}
    >
      {saved ? null : <YearLine value={year} onChange={setYear} />}
      <SheetGroup label="어느 돈으로 셌나요">
        {currencies.map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={currency === item.key}
            onPress={() => setCurrency(item.key)}
          />
        ))}
        {currency && !CURRENCIES[currency] ? (
          <ChoiceChip label={currency} selected onPress={() => undefined} />
        ) : null}
      </SheetGroup>
      <SheetGroup label="어떤 단위로 적을까요">
        {SCALES.map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={scale === item.key}
            onPress={() => setScale(item.key)}
          />
        ))}
      </SheetGroup>
      <View style={styles.pair}>
        <LineField
          first
          label="판 돈(수출)"
          value={sold}
          onChangeText={setSold}
          keyboardType="decimal-pad"
          placeholder="예: 1250"
        />
        <Readout>{spell(sold)}</Readout>
      </View>
      <View style={styles.pair}>
        <LineField
          first
          label="산 돈(수입)"
          value={bought}
          onChangeText={setBought}
          keyboardType="decimal-pad"
          placeholder="예: 980"
        />
        <Readout>{spell(bought)}</Readout>
      </View>
      <LineField
        first
        label="어디서 본 수인가요"
        value={source}
        onChangeText={setSource}
        placeholder="책이나 통계 이름"
      />
    </RecordSheet>
  )
}

const styles = StyleSheet.create({ pair: { gap: 4 } })
