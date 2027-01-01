import React, { useState } from 'react'
import type { Ionicons } from '@expo/vector-icons'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type { GroundItem } from '@/src/shared/api/nation-records.types'
import { ChoiceChip, LineField } from '@/src/shared/ui/form-fields'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { numberProblem, readNumber } from './figure-sheets'
import { GROUND_TYPES } from './nation.lib'

export type GroundKind = 'nature' | 'facility'

type Measure = 'heightM' | 'lengthKm' | 'areaSqKm' | 'openedYear'

const GROUND: Record<
  string,
  {
    kind: GroundKind
    icon: keyof typeof Ionicons.glyphMap
    measures: readonly Measure[]
    example: string
  }
> = {
  mountain: { kind: 'nature', icon: 'triangle-outline', measures: ['heightM'], example: '예: 백두산' },
  river: { kind: 'nature', icon: 'water-outline', measures: ['lengthKm'], example: '예: 라인강' },
  lake: { kind: 'nature', icon: 'fish-outline', measures: ['areaSqKm'], example: '예: 바이칼호' },
  coast: { kind: 'nature', icon: 'boat-outline', measures: ['lengthKm'], example: '예: 아말피 해안' },
  railway: { kind: 'facility', icon: 'train-outline', measures: ['lengthKm', 'openedYear'], example: '예: 시베리아 횡단철도' },
  highway: { kind: 'facility', icon: 'car-outline', measures: ['lengthKm', 'openedYear'], example: '예: 경부고속도로' },
  port: { kind: 'facility', icon: 'boat-outline', measures: ['openedYear'], example: '예: 함부르크항' },
  airport: { kind: 'facility', icon: 'airplane-outline', measures: ['openedYear'], example: '예: 템펠호프 공항' },
}

const MEASURES: Record<Measure, { label: string; placeholder: string; whole?: boolean }> = {
  heightM: { label: '높이(m)', placeholder: '예: 2744', whole: true },
  lengthKm: { label: '길이(km)', placeholder: '예: 1230' },
  areaSqKm: { label: '넓이(km²)', placeholder: '예: 536' },
  openedYear: { label: '언제 열었나(년)', placeholder: '예: 1905', whole: true },
}
const MEASURE_KEYS = Object.keys(MEASURES) as Measure[]

export const groundIcon = (type: string, fallback: keyof typeof Ionicons.glyphMap) =>
  GROUND[type]?.icon ?? fallback

const textOf = (value: number | null | undefined) => (value == null ? '' : String(value))

/** 산과 강, 길과 항구를 적거나 고친다 */
export function GroundSheet({
  countryId,
  kind,
  saved,
  onClose,
}: {
  countryId: string
  kind: GroundKind
  saved: GroundItem | null
  onClose: () => void
}) {
  const types = Object.keys(GROUND).filter((key) => GROUND[key].kind === kind)
  const [type, setType] = useState(saved?.type ?? types[0])
  const [first] = useState(() => ({
    name: saved?.name ?? '',
    localName: saved?.localName ?? '',
    region: saved?.region ?? '',
  }))
  const [words, setWords] = useState(first)
  const [firstSizes] = useState(
    () =>
      Object.fromEntries(MEASURE_KEYS.map((key) => [key, textOf(saved?.[key])])) as Record<
        Measure,
        string
      >,
  )
  const [sizes, setSizes] = useState(firstSizes)
  const path = kind === 'nature' ? '/natural-features' : '/infrastructures'
  const example = GROUND[type]?.example
  // 갈래에 맞는 칸만 묻되, 이미 적힌 것은 숨기지 않는다
  const shown = MEASURE_KEYS.filter(
    (key) => GROUND[type]?.measures.includes(key) || firstSizes[key],
  )
  const problem =
    shown
      .map((key) =>
        numberProblem(MEASURES[key].label, sizes[key], {
          whole: MEASURES[key].whole,
          max: key === 'openedYear' ? new Date().getFullYear() + 50 : undefined,
        }),
      )
      .find(Boolean) ?? null
  const write = (key: keyof typeof first) => (next: string) =>
    setWords((previous) => ({ ...previous, [key]: next }))

  const save = () =>
    nationRecordsApi.write(path, saved?.id ?? null, {
      ...(saved ? {} : { countryId }),
      ...(type === saved?.type ? {} : { type }),
      ...(words.name === first.name ? {} : { name: words.name.trim() }),
      ...(words.localName === first.localName
        ? {}
        : { localName: words.localName.trim() || null }),
      ...(words.region === first.region ? {} : { region: words.region.trim() || null }),
      ...Object.fromEntries(
        shown
          .filter((key) => sizes[key] !== firstSizes[key])
          .map((key) => [key, readNumber(sizes[key])]),
      ),
    })

  return (
    <RecordSheet
      title={
        saved
          ? `${saved.name} 고치기`
          : kind === 'nature'
            ? '산과 강 적기'
            : '길과 항구 적기'
      }
      savedName={saved?.name ?? null}
      incomplete={!words.name.trim()}
      problem={problem}
      onSave={save}
      onRemove={async () => saved && nationRecordsApi.remove(path, saved.id)}
      onClose={onClose}
    >
      <SheetGroup label="무엇인가요">
        {types.map((key) => (
          <ChoiceChip
            key={key}
            label={GROUND_TYPES[key]}
            selected={type === key}
            onPress={() => setType(key)}
          />
        ))}
      </SheetGroup>
      <LineField
        first
        label="이름"
        value={words.name}
        onChangeText={write('name')}
        placeholder={example}
      />
      <LineField
        first
        label="원어 이름"
        value={words.localName}
        onChangeText={write('localName')}
        placeholder="그 나라 말로 적은 이름"
      />
      <LineField
        first
        label={kind === 'nature' ? '어디에 있나' : '어디에 있나, 어디를 잇나'}
        value={words.region}
        onChangeText={write('region')}
        placeholder={kind === 'nature' ? '예: 바이에른주' : '예: 서울 ↔ 부산'}
      />
      {shown.map((key) => (
        <LineField
          key={key}
          first
          label={MEASURES[key].label}
          value={sizes[key]}
          onChangeText={(next) => setSizes((previous) => ({ ...previous, [key]: next }))}
          keyboardType={MEASURES[key].whole ? 'number-pad' : 'decimal-pad'}
          placeholder={MEASURES[key].placeholder}
        />
      ))}
    </RecordSheet>
  )
}
