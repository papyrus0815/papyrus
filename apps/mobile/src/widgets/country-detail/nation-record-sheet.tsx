import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import {
  countriesApi,
  historicalCountriesApi,
  nationRecordsApi,
  qk,
} from '@/src/shared/api/endpoints'
import type { NationScope } from '@/src/shared/api/nation-records.types'
import { toSignedYear } from '@/src/shared/lib/date'
import {
  datePayload,
  dateProblem,
  isoDateProblem,
  isoPayload,
  numberOf,
  toDateField,
} from '@/src/shared/lib/date-field'
import { preserveRichHtmlIfUnchanged, stripHtmlToPlain } from '@/src/shared/lib/text'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { ChoiceChip, DashedSlot, LineField } from '@/src/shared/ui/form-fields'
import { PickRow } from '@/src/shared/ui/pick-row'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import { NationPicker, type PickedNation } from '@/src/widgets/event-form/nation-picker'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import {
  type NationRecordDraft,
  type NationRecordKind,
  ownerOf,
  RECORD_FORMS,
} from './nation-records'

/** 처음에는 흔한 것만 늘어놓는다 */
const FIRST_CHOICES = 11

const uidOf = (nation: PickedNation) =>
  `${nation.isHistorical ? 'hc' : 'c'}-${nation.id}`

const isoTexts = (field: HistoricalDateFieldValue, side: 'start' | 'end') => {
  const { iso, known } = isoPayload(field)
  return { [`${side}Iso`]: iso, [`${side}Known`]: iso?.slice(0, known) ?? null }
}

/** 나라의 법령·정당·기관·조약·부대를 적거나 고치는 아래 창 */
export function NationRecordSheet({
  scope,
  kind,
  saved,
  onClose,
}: {
  scope: NationScope
  kind: NationRecordKind
  saved: NationRecordDraft | null
  onClose: () => void
}) {
  const form = RECORD_FORMS[kind]
  const firstStory = stripHtmlToPlain(saved?.story)
  const [name, setName] = useState(saved?.name ?? '')
  const [choice, setChoice] = useState(saved?.choice ?? null)
  const [firstStart] = useState(() => toDateField(saved?.start ?? null))
  const [firstEnd] = useState(() => toDateField(saved?.end ?? null))
  const [start, setStart] = useState(firstStart)
  const [end, setEnd] = useState(firstEnd)
  const [story, setStory] = useState(firstStory)
  const [partners, setPartners] = useState<PickedNation[]>([])
  const [pickingPartners, setPickingPartners] = useState(false)
  const [showsAll, setShowsAll] = useState(false)

  const lawTypesQuery = useQuery({
    queryKey: qk.lawTypes,
    queryFn: () => nationRecordsApi.lawTypes(),
    enabled: kind === 'law',
  })
  const picksPartners = kind === 'treaty' && !saved
  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: picksPartners,
  })
  const oldCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
    enabled: picksPartners,
  })

  const choices =
    kind === 'law'
      ? (lawTypesQuery.data ?? []).map((type) => ({ key: type.id, label: type.name }))
      : form.choices
  // 고른 것이 뒤쪽에 있으면 처음부터 다 펴서 사라져 보이지 않게 한다
  const isFolded =
    !showsAll &&
    choices.length > FIRST_CHOICES + 2 &&
    choices.findIndex((item) => item.key === saved?.choice) < FIRST_CHOICES
  const shownChoices = isFolded ? choices.slice(0, FIRST_CHOICES) : choices

  const findProblem = form.isoDates ? isoDateProblem : dateProblem
  const startChanged = start !== firstStart
  const endChanged = end !== firstEnd
  const signedKey = (field: typeof start) => {
    const year = toSignedYear(field.era, numberOf(field.year))
    return year === null
      ? null
      : year * 10000 + (numberOf(field.month) ?? 0) * 100 + (numberOf(field.day) ?? 0)
  }
  const startKey = signedKey(start)
  const endKey = signedKey(end)
  // 한쪽만 더 자세하면 해만 견준다
  const isReversed =
    startKey !== null &&
    endKey !== null &&
    (start.month && end.month
      ? endKey < startKey
      : toSignedYear(end.era, numberOf(end.year))! <
        toSignedYear(start.era, numberOf(start.year))!)
  const problem =
    (startChanged ? findProblem(start, form.startLabel) : null) ??
    (endChanged && form.endLabel ? findProblem(end, form.endLabel) : null) ??
    (isReversed ? '끝난 때가 시작한 때보다 앞서요.' : null)

  const save = () =>
    nationRecordsApi.write(form.path, saved?.id ?? null, {
      ...form.toBody({
        name: name.trim(),
        // 손대지 않은 칸은 보내지 않아 적힌 그대로 둔다
        ...(saved && choice === saved.choice ? {} : { choice }),
        ...(startChanged
          ? { start: datePayload(start), ...isoTexts(start, 'start') }
          : {}),
        ...(endChanged ? { end: datePayload(end), ...isoTexts(end, 'end') } : {}),
        ...(story.trim() === firstStory
          ? {}
          : { story: preserveRichHtmlIfUnchanged(saved?.story, story) }),
      }),
      ...(saved
        ? {}
        : picksPartners
          ? // 조약에는 주인 나라가 없고 서명한 나라로만 이어진다
            { signatories: [scope, ...partners].map(ownerOf) }
          : ownerOf(scope)),
    })

  return (
    <RecordSheet
      title={`${form.noun} ${saved ? '고치기' : '적기'}`}
      savedName={saved?.name ?? null}
      incomplete={
        !name.trim() ||
        (form.choiceRequired && !choice) ||
        (form.startRequired && !start.year)
      }
      problem={problem}
      onSave={save}
      onRemove={async () => saved && nationRecordsApi.remove(form.path, saved.id)}
      onClose={onClose}
    >
      <LineField
        first
        label={form.nameLabel}
        value={name}
        onChangeText={setName}
        maxLength={100}
        placeholder={form.namePlaceholder}
      />
      {shownChoices.length > 0 ? (
        <SheetGroup label={form.choiceLabel}>
          {shownChoices.map((item) => (
            <ChoiceChip
              key={item.key}
              label={item.label}
              selected={choice === item.key}
              onPress={() =>
                setChoice((previous) =>
                  previous === item.key && !form.choiceRequired ? null : item.key,
                )
              }
            />
          ))}
          {isFolded ? (
            <ChoiceChip
              label={`${choices.length - FIRST_CHOICES}개 더`}
              selected={false}
              onPress={() => setShowsAll(true)}
            />
          ) : null}
        </SheetGroup>
      ) : null}
      {picksPartners ? (
        <View style={styles.partners}>
          {partners.map((nation) => (
            <PickRow
              key={uidOf(nation)}
              mark={<CountryMark country={{ name: nation.name, emoji: nation.emoji ?? null }} />}
              label="함께 서명한 나라"
              value={nation.name}
              onPress={() => setPickingPartners(true)}
            />
          ))}
          {partners.length === 0 ? (
            <DashedSlot
              icon="flag-outline"
              label="함께 서명한 나라"
              hint="이 나라는 이미 들어가 있어요. 상대 나라를 골라 주세요"
              onPress={() => setPickingPartners(true)}
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.dates}>
        <DateLine
          adOnly={form.isoDates}
          label={form.startLabel}
          value={start}
          onChange={setStart}
        />
        {form.endLabel ? (
          <DateLine
            adOnly={form.isoDates}
            label={form.endLabel}
            value={end}
            onChange={setEnd}
          />
        ) : null}
      </View>
      <LineField
        first
        label={form.storyLabel}
        value={story}
        onChangeText={setStory}
        placeholder={form.storyPlaceholder}
      />
      {picksPartners ? (
        <NationPicker
          visible={pickingPartners}
          title="어느 나라와 맺었나요?"
          modernCountries={(countriesQuery.data ?? []).filter(
            (country) => country.id !== scope.id,
          )}
          historicalCountries={(oldCountriesQuery.data ?? []).filter(
            (country) => country.id !== scope.id,
          )}
          pickedUids={new Set(partners.map(uidOf))}
          eventYear={toSignedYear(start.era, numberOf(start.year))}
          onToggle={(nation) =>
            setPartners((previous) =>
              previous.some((item) => uidOf(item) === uidOf(nation))
                ? previous.filter((item) => uidOf(item) !== uidOf(nation))
                : [...previous, nation],
            )
          }
          onClose={() => setPickingPartners(false)}
        />
      ) : null}
    </RecordSheet>
  )
}

const styles = StyleSheet.create({
  dates: { gap: 10 },
  partners: { gap: 12 },
})
