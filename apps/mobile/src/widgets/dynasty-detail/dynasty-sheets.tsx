import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  countriesApi,
  dynastiesApi,
  historicalCountriesApi,
  qk,
} from '@/src/shared/api/endpoints'
import type { Dynasty, DynastyDetail, Person } from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import {
  datePayload,
  dateProblem,
  numberOf,
  toDateField,
} from '@/src/shared/lib/date-field'
import { nav } from '@/src/shared/lib/nav'
import {
  formatPersonDisplayName,
  preserveRichHtmlIfUnchanged,
  stripHtmlToPlain,
} from '@/src/shared/lib/text'
import { DateLine } from '@/src/shared/ui/date-line'
import { DashedSlot, LineField } from '@/src/shared/ui/form-fields'
import { PickRow } from '@/src/shared/ui/pick-row'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SheetSubject } from '@/src/shared/ui/sheet-group'
import { PersonFinder } from '@/src/widgets/country-detail/person-finder'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import { NationPicker, type PickedNation } from '@/src/widgets/event-form/nation-picker'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'

type DateField = ReturnType<typeof toDateField>

interface Span {
  startEra: string | null
  startYear: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra: string | null
  endYear: number | null
  endMonth?: number | null
  endDay?: number | null
}

const eraOf = (era: string | null | undefined) => (era === 'BC' ? 'BC' : 'AD')

/** 시작과 끝 두 칸 — 손댄 쪽만 보낸다 */
function useSpan(saved: Span | null) {
  const [firstStart] = useState(() =>
    toDateField(
      saved && {
        era: eraOf(saved.startEra),
        year: saved.startYear,
        month: saved.startMonth,
        day: saved.startDay,
      },
    ),
  )
  const [firstEnd] = useState(() =>
    toDateField(
      saved && {
        era: eraOf(saved.endEra),
        year: saved.endYear,
        month: saved.endMonth,
        day: saved.endDay,
      },
    ),
  )
  const [start, setStart] = useState<DateField>(firstStart)
  const [end, setEnd] = useState<DateField>(firstEnd)
  const startYear = toSignedYear(start.era, numberOf(start.year))
  const endYear = toSignedYear(end.era, numberOf(end.year))
  return {
    start,
    setStart,
    end,
    setEnd,
    startYear,
    problem: (startLabel: string, endLabel: string) =>
      (start === firstStart ? null : dateProblem(start, startLabel)) ??
      (end === firstEnd ? null : dateProblem(end, endLabel)) ??
      (startYear !== null && endYear !== null && endYear < startYear
        ? '끝난 때가 시작한 때보다 앞서요.'
        : null),
    body: {
      ...(start === firstStart ? {} : { startDateInfo: datePayload(start) }),
      ...(end === firstEnd ? {} : { endDateInfo: datePayload(end) }),
    },
  }
}

/** 가문의 이름과 내력을 적거나 고친다 */
export function DynastySheet({
  saved,
  persons,
  onClose,
}: {
  saved: Dynasty | null
  /** 시조를 찾기 전에 보여 줄 사람들 */
  persons: readonly Person[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [first] = useState(() => ({
    name: saved?.name ?? '',
    originPlace: saved?.originPlace ?? '',
    founderText: saved?.founderText ?? '',
    motto: saved?.motto ?? '',
    startReason: saved?.startReason ?? '',
    endReason: saved?.endReason ?? '',
    description: stripHtmlToPlain(saved?.description),
  }))
  const [form, setForm] = useState(first)
  const [founder, setFounder] = useState<{ id: string; name: string } | null>(
    saved?.founder
      ? { id: saved.founder.id, name: formatPersonDisplayName(saved.founder) }
      : null,
  )
  const [finding, setFinding] = useState(false)
  const span = useSpan(saved)
  const write = (key: keyof typeof first) => (next: string) =>
    setForm((previous) => ({ ...previous, [key]: next }))

  const save = async () => {
    const changed = Object.fromEntries(
      (Object.keys(first) as (keyof typeof first)[])
        .filter((key) => form[key].trim() !== first[key])
        .map((key) => [
          key,
          key === 'description'
            ? preserveRichHtmlIfUnchanged(saved?.description, form.description)
            : form[key].trim() || null,
        ]),
    )
    const row = await dynastiesApi.write(saved?.id ?? null, {
      ...changed,
      ...(founder && founder.id !== saved?.founder?.id ? { founderId: founder.id } : {}),
      ...span.body,
    })
    await queryClient.invalidateQueries({ queryKey: qk.dynasties.all })
    if (!saved) nav.toDynastyDetail(row.id)
  }

  return (
    <RecordSheet
      title={saved ? '가문 고치기' : '가문 적기'}
      savedName={saved?.name ?? null}
      incomplete={!form.name.trim()}
      problem={span.problem('시작한 때', '끊긴 때')}
      onSave={save}
      onClose={onClose}
    >
      <LineField
        first
        label="가문 이름"
        value={form.name}
        onChangeText={write('name')}
        maxLength={100}
        placeholder="예: 메디치 가문"
      />
      <View style={styles.dates}>
        <DateLine label="시작" value={span.start} onChange={span.setStart} />
        <DateLine label="끊김" value={span.end} onChange={span.setEnd} />
      </View>
      <LineField
        first
        label="어디서 나왔나"
        value={form.originPlace}
        onChangeText={write('originPlace')}
        placeholder="예: 이탈리아 피렌체"
      />
      {founder ? (
        <PickRow
          mark={<AvatarThumb name={founder.name} size={44} />}
          label="맨 처음 사람"
          value={founder.name}
          onPress={() => setFinding(true)}
        />
      ) : (
        <>
          <DashedSlot
            icon="person-outline"
            label="맨 처음 사람 고르기"
            hint="인물로 올라 있으면 골라 이어 주세요"
            onPress={() => setFinding(true)}
          />
          <LineField
            first
            label="인물에 없으면 이름만"
            value={form.founderText}
            onChangeText={write('founderText')}
            placeholder="예: 메로베우스"
          />
        </>
      )}
      <LineField
        first
        label="어떻게 시작했나"
        value={form.startReason}
        onChangeText={write('startReason')}
        placeholder="왕위에 오르거나 갈라져 나온 일"
      />
      <LineField
        first
        label="어떻게 끊겼나"
        value={form.endReason}
        onChangeText={write('endReason')}
        placeholder="대가 끊기거나 쫓겨난 일"
      />
      <LineField
        first
        label="집안의 말(가훈)"
        value={form.motto}
        onChangeText={write('motto')}
        placeholder="대대로 내세운 말"
      />
      <LineField
        first
        label="이야기"
        value={form.description}
        onChangeText={write('description')}
        placeholder="어떤 집안이었는지"
      />
      <PersonFinder
        visible={finding}
        title="맨 처음 사람은 누구인가요?"
        heading="이 가문 사람"
        persons={persons}
        onPick={(person) => {
          setFounder({ id: person.id, name: formatPersonDisplayName(person) })
          setFinding(false)
        }}
        onClose={() => setFinding(false)}
      />
    </RecordSheet>
  )
}

export interface SavedRule extends Span {
  id: string
  nation: PickedNation
  startReason?: string | null
  endReason?: string | null
  notes?: string | null
}

export const rulesOf = (dynasty: DynastyDetail): SavedRule[] =>
  [
    ...dynasty.historicalRules.map((rule) => ({
      ...rule,
      nation: {
        id: rule.historicalCountryId,
        isHistorical: true,
        name: rule.historicalCountryName,
      },
    })),
    ...dynasty.modernRules.map((rule) => ({
      ...rule,
      nation: { id: rule.countryId, isHistorical: false, name: rule.countryName },
    })),
  ].sort(
    (left, right) =>
      (toSignedYear(left.startEra, left.startYear) ?? Infinity) -
      (toSignedYear(right.startEra, right.startYear) ?? Infinity),
  )

/** 가문이 어느 나라를 언제 다스렸는지 적거나 고친다 */
export function RuleSheet({
  dynasty,
  saved,
  onClose,
}: {
  dynasty: DynastyDetail
  saved: SavedRule | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [nation, setNation] = useState<PickedNation | null>(saved?.nation ?? null)
  const [picking, setPicking] = useState(false)
  const [first] = useState(() => ({
    startReason: saved?.startReason ?? '',
    endReason: saved?.endReason ?? '',
    notes: saved?.notes ?? '',
  }))
  const [form, setForm] = useState(first)
  const span = useSpan(saved)
  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: !saved,
  })
  const oldCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
    enabled: !saved,
  })
  const write = (key: keyof typeof first) => (next: string) =>
    setForm((previous) => ({ ...previous, [key]: next }))
  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.dynasties.all })

  const save = async () => {
    await dynastiesApi.writeRule(dynasty.id, nation!.isHistorical, saved?.id ?? null, {
      ...(saved
        ? {}
        : nation!.isHistorical
          ? { historicalCountryId: nation!.id }
          : { countryId: nation!.id }),
      ...span.body,
      ...Object.fromEntries(
        (Object.keys(first) as (keyof typeof first)[])
          .filter((key) => form[key].trim() !== first[key])
          .map((key) => [key, form[key].trim() || null]),
      ),
    })
    await refresh()
  }

  return (
    <RecordSheet
      title={saved ? '다스린 때 고치기' : '다스린 나라 적기'}
      savedName={saved ? `${saved.nation.name} 통치 기록` : null}
      incomplete={!nation}
      problem={span.problem('시작한 때', '끝난 때')}
      onSave={save}
      onRemove={async () => {
        if (!saved) return
        await dynastiesApi.removeRule(dynasty.id, saved.nation.isHistorical, saved.id)
        await refresh()
      }}
      onClose={onClose}
    >
      {nation && saved ? (
        <SheetSubject
          mark={<CountryMark country={{ name: nation.name, emoji: null }} size={44} />}
          title={nation.name}
          detail={dynasty.name}
        />
      ) : nation ? (
        <PickRow
          mark={
            <CountryMark
              country={{ name: nation.name, emoji: nation.emoji ?? null }}
              size={44}
            />
          }
          label="다스린 나라"
          value={nation.name}
          onPress={() => setPicking(true)}
        />
      ) : (
        <DashedSlot
          icon="flag-outline"
          label="어느 나라를 다스렸나요"
          onPress={() => setPicking(true)}
        />
      )}
      <View style={styles.dates}>
        <DateLine label="시작" value={span.start} onChange={span.setStart} />
        <DateLine label="끝" value={span.end} onChange={span.setEnd} />
      </View>
      <LineField
        first
        label="어떻게 다스리게 됐나"
        value={form.startReason}
        onChangeText={write('startReason')}
        placeholder="물려받거나 뽑히거나 정복한 일"
      />
      <LineField
        first
        label="어떻게 물러났나"
        value={form.endReason}
        onChangeText={write('endReason')}
        placeholder="대가 끊기거나 쫓겨난 일"
      />
      <LineField
        first
        label="덧붙일 말"
        value={form.notes}
        onChangeText={write('notes')}
        placeholder="더 남기고 싶은 것"
      />
      <NationPicker
        single
        visible={picking}
        title="어느 나라를 다스렸나요?"
        modernCountries={countriesQuery.data ?? []}
        historicalCountries={oldCountriesQuery.data ?? []}
        pickedUids={new Set(nation ? [`${nation.isHistorical ? 'hc' : 'c'}-${nation.id}`] : [])}
        eventYear={span.startYear ?? toSignedYear(dynasty.startEra, dynasty.startYear)}
        onToggle={setNation}
        onClose={() => setPicking(false)}
      />
    </RecordSheet>
  )
}

const styles = StyleSheet.create({ dates: { gap: 10 } })
