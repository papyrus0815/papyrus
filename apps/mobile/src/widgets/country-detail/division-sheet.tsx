import React, { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { nationRecordsApi, qk } from '@/src/shared/api/endpoints'
import type { NationDivision, NationScope } from '@/src/shared/api/nation-records.types'
import { isoDateProblem, isoPayload, toDateField } from '@/src/shared/lib/date-field'
import { preserveRichHtmlIfUnchanged, stripHtmlToPlain } from '@/src/shared/lib/text'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { ChoiceChip, EmptySlot, LineField, TextAddButton } from '@/src/shared/ui/form-fields'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import { ErrorState, LoadingState } from '@/src/shared/ui/primitives'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { isoParts, joinDots, spanText } from './nation.lib'
import { PartTitle, partStyle } from './peek-more'
import { type Leave } from './record-peek'
import { ownerOf } from './nation-records'

const PATH = '/cities/administrative-divisions'

export const divisionSpan = (division: NationDivision) =>
  spanText(isoParts(division.establishedDate), isoParts(division.abolishedDate))

/** 딸린 곳의 수 — 손자까지 센다 */
export const countInside = (division: NationDivision): number =>
  (division.children ?? []).reduce((sum, child) => sum + 1 + countInside(child), 0)

/** 지방 안에 있는 곳들. 눌러서 더 들어가고 그 자리에서 더 적는다 */
export function DivisionInside({
  division,
  leave,
  onOpen,
  onAdd,
}: {
  division: NationDivision
  leave: Leave
  onOpen: (child: NationDivision) => void
  onAdd: () => void
}) {
  const children = division.children ?? []
  if (children.length === 0) {
    return (
      <EmptySlot
        icon="location-outline"
        label="이 안의 곳 적기"
        hint={`${division.name}에 딸린 고을이나 구역`}
        onPress={leave(onAdd)}
      />
    )
  }
  return (
    <View style={partStyle}>
      <PartTitle>{`이 안에 ${children.length}곳`}</PartTitle>
      <RowGroup
        items={children}
        keyOf={(child) => child.id}
        renderRow={(child) => (
          <ListRow
            leading={<RowIcon name="location-outline" />}
            title={child.name}
            meta={joinDots(
              child.localName,
              child.children?.length ? `안에 ${child.children.length}곳` : null,
            )}
            onPress={leave(() => onOpen(child))}
          />
        )}
      />
      <TextAddButton label="이 안에 더 적기" onPress={leave(onAdd)} />
    </View>
  )
}

/** 나라를 나눈 지방 하나를 적거나 고친다 */
export function DivisionSheet({
  scope,
  parent,
  saved,
  onClose,
}: {
  scope: NationScope
  /** 어느 곳에 딸렸는지. 나라 바로 아래면 null */
  parent: NationDivision | null
  saved: NationDivision | null
  onClose: () => void
}) {
  const unitsQuery = useQuery({
    queryKey: qk.nationRecords.of(scope.id, 'division-units'),
    queryFn: () => nationRecordsApi.divisionUnits(scope),
  })
  const [first] = useState(() => ({
    name: saved?.name ?? '',
    localName: saved?.localName ?? '',
    meaning: stripHtmlToPlain(saved?.nameMeaning),
  }))
  const [words, setWords] = useState(first)
  const [unitChoice, setUnitChoice] = useState<string | null>(null)
  const [newLabel, setNewLabel] = useState('')
  const [isNaming, setIsNaming] = useState(false)
  const [firstStart] = useState(() => toDateField(isoParts(saved?.establishedDate)))
  const [firstEnd] = useState(() => toDateField(isoParts(saved?.abolishedDate)))
  const [start, setStart] = useState(firstStart)
  const [end, setEnd] = useState(firstEnd)
  // 부르는 말을 먼저 올린 뒤 지방을 올리다 막히면, 다시 누를 때 또 만들지 않는다
  const createdUnit = useRef<{ label: string; id: string } | null>(null)

  const units = unitsQuery.data ?? []
  const levelOf = (division: NationDivision) =>
    units.find((unit) => unit.id === division.adminDivisionId)?.divisionLevel
  const level = saved ? levelOf(saved) : parent ? (levelOf(parent) ?? 0) + 1 : 1
  const schemeId = saved?.schemeId ?? parent?.schemeId ?? null
  const choices = units.filter(
    (unit) =>
      unit.divisionLevel === level &&
      (unit.schemeId === null ||
        unit.schemeId === schemeId ||
        // 나라 바로 아래에 새로 적을 때는 고른 말이 편제를 정한다
        (!saved && !parent)),
  )
  const asksLabel = isNaming || choices.length === 0
  const label = newLabel.trim()
  const unitId = asksLabel
    ? null
    : (unitChoice ?? saved?.adminDivisionId ?? (choices.length === 1 ? choices[0].id : null))

  const write = (key: keyof typeof first) => (next: string) =>
    setWords((previous) => ({ ...previous, [key]: next }))
  const startIso = isoPayload(start).iso
  const endIso = isoPayload(end).iso
  const checkDate = (field: HistoricalDateFieldValue, was: typeof field, what: string) =>
    field === was ? null : isoDateProblem(field, what)
  const problem =
    checkDate(start, firstStart, '생긴 때') ??
    checkDate(end, firstEnd, '없어진 때') ??
    (startIso && endIso && endIso < startIso ? '없어진 때가 생긴 때보다 앞서요.' : null)

  const findUnit = async () => {
    if (!asksLabel) return units.find((unit) => unit.id === unitId)!
    const same = choices.find((unit) => unit.divisionLabel === label)
    if (same) return same
    if (createdUnit.current?.label !== label) {
      const { id } = await nationRecordsApi.addDivisionUnit({
        ...ownerOf(scope),
        ...(schemeId ? { schemeId } : {}),
        divisionLevel: level ?? 1,
        divisionLabel: label,
      })
      createdUnit.current = { label, id }
    }
    return { id: createdUnit.current.id, schemeId }
  }

  const save = async () => {
    const unit = await findUnit()
    return nationRecordsApi.write(PATH, saved?.id ?? null, {
      ...(saved
        ? {}
        : {
            ...ownerOf(scope),
            ...(parent ? { parentId: parent.id } : {}),
            ...(unit.schemeId ? { schemeId: unit.schemeId } : {}),
          }),
      ...(unit.id === saved?.adminDivisionId ? {} : { adminDivisionId: unit.id }),
      ...(words.name === first.name ? {} : { name: words.name.trim() }),
      ...(words.localName === first.localName
        ? {}
        : { localName: words.localName.trim() || null }),
      ...(words.meaning === first.meaning
        ? {}
        : { nameMeaning: preserveRichHtmlIfUnchanged(saved?.nameMeaning, words.meaning) }),
      ...(start === firstStart ? {} : { establishedDate: startIso }),
      ...(end === firstEnd ? {} : { abolishedDate: endIso }),
    })
  }

  const inside = saved ? countInside(saved) : 0
  return (
    <RecordSheet
      title={
        saved ? `${saved.name} 고치기` : parent ? `${parent.name} 안의 곳 적기` : '지방 적기'
      }
      savedName={saved?.name ?? null}
      removeNote={inside > 0 ? `안에 적어 둔 ${inside}곳도 함께 사라져요.` : undefined}
      incomplete={!words.name.trim() || !unitsQuery.data || (asksLabel ? !label : !unitId)}
      problem={problem}
      onSave={save}
      onRemove={async () => saved && nationRecordsApi.remove(PATH, saved.id)}
      onClose={onClose}
    >
      {unitsQuery.isLoading ? <LoadingState label="이 나라가 쓰는 말을 찾고 있어요" /> : null}
      {unitsQuery.isError ? (
        <ErrorState error={unitsQuery.error} onRetry={() => void unitsQuery.refetch()} />
      ) : null}
      {choices.length > 0 ? (
        <SheetGroup label="무엇이라 부르나요">
          {choices.map((unit) => (
            <ChoiceChip
              key={unit.id}
              label={unit.divisionLabel}
              selected={!isNaming && unitId === unit.id}
              onPress={() => {
                setIsNaming(false)
                setUnitChoice(unit.id)
              }}
            />
          ))}
          <ChoiceChip
            label="다른 말"
            selected={isNaming}
            onPress={() => setIsNaming(true)}
          />
        </SheetGroup>
      ) : null}
      {asksLabel && unitsQuery.data ? (
        <LineField
          first
          label={isNaming ? '새로 적을 말' : '무엇이라 부르나요'}
          value={newLabel}
          onChangeText={setNewLabel}
          maxLength={50}
          placeholder={parent ? '예: 시, 군, 카운티' : '예: 도, 주, 현'}
        />
      ) : null}
      <LineField
        first
        label="이름"
        value={words.name}
        onChangeText={write('name')}
        maxLength={100}
        placeholder={parent ? '예: 뮌헨' : '예: 바이에른'}
      />
      <LineField
        first
        label="원어 이름"
        value={words.localName}
        onChangeText={write('localName')}
        maxLength={100}
        placeholder="그 나라 말로 적은 이름"
      />
      <View style={styles.dates}>
        <DateLine adOnly label="생김" value={start} onChange={setStart} />
        <DateLine adOnly label="없어짐" value={end} onChange={setEnd} />
      </View>
      <LineField
        first
        label="이름의 뜻"
        value={words.meaning}
        onChangeText={write('meaning')}
        placeholder="왜 그렇게 부르게 됐는지"
      />
    </RecordSheet>
  )
}

const styles = StyleSheet.create({ dates: { gap: 10 } })
