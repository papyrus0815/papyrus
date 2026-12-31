import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { EventAssistSideSlot } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { ChoiceChip, FieldLabel, GrowingInput, SheetButton } from '@/src/shared/ui/form-fields'
import {
  COUNTRY_ROLES,
  type CountryParticipantDraft,
  type DeployedUnitDraft,
  type PersonParticipantDraft,
  type SideSlotDraft,
  sideColorOf,
} from './form-draft.types'

function DraftRow({
  mark,
  name,
  tag,
  lines,
  onPress,
  onRemove,
}: {
  mark: React.ReactNode
  name: string
  tag?: string | null
  lines: (string | null | undefined)[]
  onPress?: () => void
  onRemove?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `${name} 고치기` : undefined}
      disabled={!onPress}
      onPress={() => {
        haptics.light()
        onPress?.()
      }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {mark}
      <View style={styles.rowBody}>
        <Text style={[styles.name, { color: colors.text.primary }]}>
          {name}
          {tag ? (
            <Text style={[styles.tag, { color: colors.text.muted }]}>
              {'  '}
              {tag}
            </Text>
          ) : null}
        </Text>
        {lines
          .filter((line): line is string => Boolean(line?.trim()))
          .map((line, lineIndex) => (
            <Text
              key={line}
              numberOfLines={2}
              style={[
                Typography.bodySm,
                {
                  color:
                    lineIndex === 0 ? colors.text.secondary : colors.text.muted,
                },
              ]}
            >
              {keepWords(line)}
            </Text>
          ))}
      </View>
      {onRemove ? (
        <Pressable
          onPress={onRemove}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`${name} 빼기`}
          style={styles.rowIcon}
        >
          <Ionicons name="close" size={17} color={colors.text.muted} />
        </Pressable>
      ) : (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={colors.border.strong}
          style={styles.rowIcon}
        />
      )}
    </Pressable>
  )
}

/** 편 고르기 — 색 동그라미가 곧 그 편 */
function SidePicker({
  sides,
  value,
  onChange,
}: {
  sides: SideSlotDraft[]
  value?: EventAssistSideSlot | null
  onChange: (next: EventAssistSideSlot | null) => void
}) {
  if (sides.length < 2) return null
  return (
    <View style={styles.group}>
      <FieldLabel label="어느 편" />
      <View style={styles.chips}>
        {sides.map((side, sideIndex) => (
          <ChoiceChip
            key={side.slot}
            label={side.name.trim() || `${sideIndex + 1}번째 편`}
            color={sideColorOf(sides, side.slot)}
            selected={value === side.slot}
            onPress={() => onChange(value === side.slot ? null : side.slot)}
          />
        ))}
      </View>
    </View>
  )
}

export function CountryDraftList({
  countries,
  sides,
  onChange,
}: {
  countries: CountryParticipantDraft[]
  sides: SideSlotDraft[]
  onChange: (next: CountryParticipantDraft[]) => void
}) {
  const { colors } = useTheme()
  const [editingUid, setEditingUid] = useState<string | null>(null)
  const editing = countries.find((country) => country.uid === editingUid)
  const patchEditing = (patch: Partial<CountryParticipantDraft>) =>
    onChange(
      countries.map((country) =>
        country.uid === editingUid ? { ...country, ...patch } : country,
      ),
    )
  if (countries.length === 0) return null
  return (
    <View>
      {countries.map((country) => (
        <DraftRow
          key={country.uid}
          mark={
            <CountryDraftMark
              country={country}
              color={sideColorOf(sides, country.sideSlot)}
            />
          }
          name={country.name}
          tag={
            country.role === 'PARTICIPANT'
              ? null
              : COUNTRY_ROLES.find((role) => role.key === country.role)?.label
          }
          lines={[country.roleDescription]}
          onPress={() => setEditingUid(country.uid)}
        />
      ))}
      <BottomSheet
        visible={Boolean(editing)}
        title={editing?.name ?? ''}
        leading={
          editing ? (
            <CountryDraftMark
              country={editing}
              color={sideColorOf(sides, editing.sideSlot)}
            />
          ) : null
        }
        onClose={() => setEditingUid(null)}
        footer={
          <SheetActions
            onRemove={() => {
              onChange(countries.filter((country) => country.uid !== editingUid))
              setEditingUid(null)
            }}
            onDone={() => setEditingUid(null)}
          />
        }
      >
        <SidePicker
          sides={sides}
          value={editing?.sideSlot}
          onChange={(sideSlot) => patchEditing({ sideSlot, keptSideId: null })}
        />
        <View style={styles.group}>
          <FieldLabel label="맡은 자리" />
          <View style={styles.chips}>
            {COUNTRY_ROLES.map((role) => (
              <ChoiceChip
                key={role.key}
                label={role.label}
                selected={editing?.role === role.key}
                onPress={() => patchEditing({ role: role.key })}
              />
            ))}
          </View>
        </View>
        <View style={styles.group}>
          <FieldLabel label="한 일" />
          <View style={[styles.note, { backgroundColor: colors.bg.subtle }]}>
            <GrowingInput
              accessibilityLabel="이 나라가 한 일"
              value={editing?.roleDescription ?? ''}
              onChangeText={(roleDescription) => patchEditing({ roleDescription })}
              placeholder="예: 세바스토폴 포위를 이끈 주력국"
              minHeight={66}
            />
          </View>
        </View>
      </BottomSheet>
    </View>
  )
}

export function PersonDraftList({
  persons,
  sides,
  onChange,
}: {
  persons: PersonParticipantDraft[]
  sides: SideSlotDraft[]
  onChange: (next: PersonParticipantDraft[]) => void
}) {
  const { colors } = useTheme()
  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = persons.find((person) => person.personId === editingId)
  const patchEditing = (patch: Partial<PersonParticipantDraft>) =>
    onChange(
      persons.map((person) =>
        person.personId === editingId ? { ...person, ...patch } : person,
      ),
    )
  if (persons.length === 0) return null
  return (
    <View>
      {persons.map((person) => (
        <DraftRow
          key={person.personId}
          mark={
            <PersonMark person={person} color={sideColorOf(sides, person.sideSlot)} />
          }
          name={person.name}
          lines={[person.role, person.note]}
          onPress={() => setEditingId(person.personId)}
        />
      ))}
      <BottomSheet
        visible={Boolean(editing)}
        title={editing?.name ?? ''}
        leading={
          editing ? (
            <PersonMark
              person={editing}
              color={sideColorOf(sides, editing.sideSlot)}
            />
          ) : null
        }
        onClose={() => setEditingId(null)}
        footer={
          <SheetActions
            onRemove={() => {
              onChange(persons.filter((person) => person.personId !== editingId))
              setEditingId(null)
            }}
            onDone={() => setEditingId(null)}
          />
        }
      >
        <SidePicker
          sides={sides}
          value={editing?.sideSlot}
          onChange={(sideSlot) => patchEditing({ sideSlot, keptSideId: null })}
        />
        <View style={styles.group}>
          <FieldLabel label="그때 맡은 일" />
          <View style={[styles.note, { backgroundColor: colors.bg.subtle }]}>
            <GrowingInput
              accessibilityLabel="그때 맡은 일"
              value={editing?.role ?? ''}
              onChangeText={(role) => patchEditing({ role })}
              placeholder="예: 삼도수군통제사"
            />
          </View>
        </View>
        <View style={styles.group}>
          <FieldLabel label="한 일" />
          <View style={[styles.note, { backgroundColor: colors.bg.subtle }]}>
            <GrowingInput
              accessibilityLabel="이 인물이 한 일"
              value={editing?.note ?? ''}
              onChangeText={(note) => patchEditing({ note })}
              placeholder="사건에서 무엇을 했나요"
              minHeight={88}
            />
          </View>
        </View>
      </BottomSheet>
    </View>
  )
}

export function UnitDraftList({
  units,
  sides,
  onChange,
}: {
  units: DeployedUnitDraft[]
  sides: SideSlotDraft[]
  onChange: (next: DeployedUnitDraft[]) => void
}) {
  const { colors } = useTheme()
  return (
    <View>
      {units.map((unit) => (
        <DraftRow
          key={unit.militaryUnitId}
          mark={
            <View
              style={[
                styles.unitMark,
                {
                  backgroundColor:
                    sideColorOf(sides, unit.sideSlot) ?? colors.text.muted,
                },
              ]}
            >
              <Ionicons name="shield" size={17} color={colors.brand.onPrimary} />
            </View>
          }
          name={unit.name}
          tag={unit.countryName}
          lines={[unit.note]}
          onRemove={() =>
            onChange(
              units.filter((row) => row.militaryUnitId !== unit.militaryUnitId),
            )
          }
        />
      ))}
    </View>
  )
}

/** 국기가 있으면 편 색이 가려져서 점으로 따로 단다 */
function CountryDraftMark({
  country,
  color,
}: {
  country: CountryParticipantDraft
  color?: string
}) {
  const emoji = country.emoji ?? null
  return (
    <View>
      <CountryMark country={{ name: country.name, emoji }} color={color} />
      {emoji && color ? <SideDot color={color} /> : null}
    </View>
  )
}

function SideDot({ color }: { color: string }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.sideDot,
        { backgroundColor: color, borderColor: colors.bg.elevated },
      ]}
    />
  )
}

function PersonMark({
  person,
  color,
}: {
  person: PersonParticipantDraft
  color?: string
}) {
  return (
    <View>
      <AvatarThumb uri={person.imageUrl} name={person.name} size={36} />
      {color ? <SideDot color={color} /> : null}
    </View>
  )
}

function SheetActions({
  onRemove,
  onDone,
}: {
  onRemove: () => void
  onDone: () => void
}) {
  return (
    <View style={styles.actions}>
      <View style={styles.removeWrap}>
        <SheetButton tone="quiet" label="빼기" onPress={onRemove} />
      </View>
      <View style={styles.doneWrap}>
        <SheetButton label="다 됐어요" onPress={onDone} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 8,
  },
  rowBody: { flex: 1, minHeight: 36, justifyContent: 'center', gap: 1 },
  rowIcon: { marginTop: 10 },
  name: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  tag: { fontSize: 12, fontWeight: '500' },
  group: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { borderRadius: Radii.md, padding: 12 },
  unitMark: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideDot: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
  },
  actions: { flexDirection: 'row', gap: 10 },
  removeWrap: { flex: 1 },
  doneWrap: { flex: 2 },
})
