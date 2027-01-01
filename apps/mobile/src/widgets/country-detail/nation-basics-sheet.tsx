import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { countriesApi, historicalCountriesApi, qk } from '@/src/shared/api/endpoints'
import type {
  UpdateCountryPayload,
  UpdateHistoricalCountryPayload,
} from '@/src/shared/api/nation-records.types'
import type { Country, HistoricalCountry } from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import {
  datePayload,
  dateProblem,
  numberOf,
  toDateField,
} from '@/src/shared/lib/date-field'
import { DateLine } from '@/src/shared/ui/date-line'
import { ChoiceChip, LineField } from '@/src/shared/ui/form-fields'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { STATE_TYPES, toChoices } from './nation.lib'

const digits = (text: string) => text.replace(/[^0-9]/g, '')

/** 오늘날 나라의 이름·수도·인구·면적을 고치는 아래 창 */
export function CountryBasicsSheet({
  country,
  onClose,
}: {
  country: Country
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const first = {
    name: country.name,
    fullName: country.fullName ?? '',
    localName: country.localName ?? '',
    capital: country.capital ?? '',
    population: country.population ?? '',
    area: country.areaSqKm?.toString() ?? '',
  }
  const [form, setForm] = useState(first)
  const write = (key: keyof typeof first) => (next: string) =>
    setForm((previous) => ({ ...previous, [key]: next }))
  const grouped = (text: string) => (text ? Number(text).toLocaleString() : '')
  // 서버가 인구와 면적은 비우지 못한다 — 지운 척하지 않는다
  const emptied =
    (first.population && !form.population) || (first.area && !form.area)

  const save = async () => {
    const changed: UpdateCountryPayload = {
      ...(form.name.trim() === first.name ? {} : { name: form.name.trim() }),
      ...(form.fullName.trim() === first.fullName ? {} : { fullName: form.fullName.trim() }),
      ...(form.localName.trim() === first.localName
        ? {}
        : { localName: form.localName.trim() }),
      ...(form.capital.trim() === first.capital ? {} : { capital: form.capital.trim() }),
      ...(form.population === first.population ? {} : { population: form.population }),
      ...(form.area === first.area ? {} : { areaSqKm: Number(form.area) }),
    }
    await countriesApi.update(country.id, changed)
    await queryClient.invalidateQueries({ queryKey: qk.countries.all })
  }

  return (
    <RecordSheet
      title="나라 정보 고치기"
      savedName={country.name}
      incomplete={!form.name.trim()}
      problem={emptied ? '인구와 면적은 비워 둘 수 없어요. 숫자로 고쳐 주세요.' : null}
      onSave={save}
      onClose={onClose}
    >
      <LineField first label="이름" value={form.name} onChangeText={write('name')} maxLength={100} />
      <LineField
        first
        label="온 이름"
        value={form.fullName}
        onChangeText={write('fullName')}
        placeholder="예: 프랑스 공화국"
      />
      <LineField
        first
        label="그 나라 말로"
        value={form.localName}
        onChangeText={write('localName')}
        placeholder="예: France"
      />
      <LineField
        first
        label="수도"
        value={form.capital}
        onChangeText={write('capital')}
        placeholder="예: 파리"
      />
      <LineField
        first
        label="인구 (명)"
        value={grouped(form.population)}
        onChangeText={(next) => write('population')(digits(next).slice(0, 11))}
        keyboardType="number-pad"
        placeholder="숫자만"
      />
      <LineField
        first
        label="면적 (km²)"
        value={form.area.includes('.') ? form.area : grouped(form.area)}
        onChangeText={(next) => write('area')(digits(next).slice(0, 9))}
        keyboardType="number-pad"
        placeholder="숫자만"
      />
    </RecordSheet>
  )
}

/** 옛 나라의 이름·갈래·이어진 때를 고치는 아래 창 */
export function OldCountryBasicsSheet({
  country,
  onClose,
}: {
  country: HistoricalCountry
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(country.name)
  const [enName, setEnName] = useState(country.enName ?? '')
  const [nameOrigin, setNameOrigin] = useState(country.nameOrigin ?? '')
  const [stateType, setStateType] = useState(country.stateType)
  const [firstStart] = useState(() =>
    toDateField({
      era: country.startEra,
      year: country.startYear,
      month: country.startMonth,
      day: country.startDay,
    }),
  )
  const [firstEnd] = useState(() =>
    toDateField({
      era: country.endEra,
      year: country.endYear,
      month: country.endMonth,
      day: country.endDay,
    }),
  )
  const [start, setStart] = useState(firstStart)
  const [end, setEnd] = useState(firstEnd)
  const startYear = toSignedYear(start.era, numberOf(start.year))
  const endYear = toSignedYear(end.era, numberOf(end.year))
  const problem =
    dateProblem(start, '세워진') ??
    dateProblem(end, '사라진') ??
    (startYear !== null && endYear !== null && endYear < startYear
      ? '사라진 때가 세워진 때보다 앞서요.'
      : null)

  const save = async () => {
    const startDate = datePayload(start)
    const endDate = datePayload(end)
    const changed: UpdateHistoricalCountryPayload = {
      ...(name.trim() === country.name ? {} : { name: name.trim() }),
      ...(enName.trim() === (country.enName ?? '') ? {} : { enName: enName.trim() || null }),
      ...(nameOrigin.trim() === (country.nameOrigin ?? '')
        ? {}
        : { nameOrigin: nameOrigin.trim() || null }),
      ...(stateType === country.stateType ? {} : { stateType }),
      ...(start === firstStart
        ? {}
        : {
            startEra: startDate?.era ?? null,
            startYear: startDate?.year ?? null,
            startMonth: startDate?.month ?? null,
            startDay: startDate?.day ?? null,
          }),
      ...(end === firstEnd
        ? {}
        : {
            endEra: endDate?.era ?? null,
            endYear: endDate?.year ?? null,
            endMonth: endDate?.month ?? null,
            endDay: endDate?.day ?? null,
          }),
    }
    await historicalCountriesApi.update(country.id, changed)
    await queryClient.invalidateQueries({ queryKey: qk.historicalCountries.all })
  }

  return (
    <RecordSheet
      title="나라 정보 고치기"
      savedName={country.name}
      incomplete={!name.trim()}
      problem={problem}
      onSave={save}
      onClose={onClose}
    >
      <LineField first label="이름" value={name} onChangeText={setName} maxLength={100} />
      <LineField
        first
        label="영어 이름"
        value={enName}
        onChangeText={setEnName}
        placeholder="예: German Empire"
      />
      <View style={styles.dates}>
        <DateLine label="세워짐" value={start} onChange={setStart} />
        <DateLine label="사라짐" value={end} onChange={setEnd} />
      </View>
      <SheetGroup label="어떤 나라인가요">
        {toChoices(STATE_TYPES).map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={stateType === item.key}
            onPress={() => setStateType(item.key)}
          />
        ))}
      </SheetGroup>
      <LineField
        first
        label="이름은 어디서 왔나요"
        value={nameOrigin}
        onChangeText={setNameOrigin}
        placeholder="나라 이름의 뜻과 내력"
      />
    </RecordSheet>
  )
}

const styles = StyleSheet.create({ dates: { gap: 10 } })
