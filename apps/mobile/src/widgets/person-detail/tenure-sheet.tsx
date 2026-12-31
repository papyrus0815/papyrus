import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  countriesApi,
  historicalCountriesApi,
  qk,
  tenuresApi,
} from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type {
  PersonDetail,
  PersonTenure,
  PersonTenureInput,
} from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import {
  datePayload,
  dateProblem,
  numberOf,
  toDateField,
} from '@/src/shared/lib/date-field'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { showDialog } from '@/src/shared/ui/dialog'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import {
  ChoiceChip,
  DashedSlot,
  LineField,
  SheetButton,
} from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import { NationPicker, type PickedNation } from '@/src/widgets/event-form/nation-picker'
import { writeWithNewPosition } from './person-records.actions'
import {
  endChoices,
  POSITION_KINDS,
  positionKindLabel,
  startChoices,
  tenureTitle,
} from './tenure.lib'

interface PickedPosition {
  /** 없으면 저장할 때 새로 올린다 */
  id: string | null
  title: string
  isMonarchical: boolean
}

/** AI가 찾았지만 나라나 해가 모자라 사람이 마저 적을 자리 */
export interface TenureDraft {
  nation: PickedNation | null
  position: PickedPosition
  /** 새 직책일 때의 갈래 */
  positionKind: string
  specificTitle: string | null
  start: HistoricalDateFieldValue
  end: HistoricalDateFieldValue
  regnalName: string | null
  appointmentMethod: string | null
  endReason: string | null
  notes: string | null
}

function nationOf(person: PersonDetail, saved: PersonTenure | null): PickedNation | null {
  const old = saved?.historicalCountry
  if (old) return { id: old.id, isHistorical: true, name: old.name ?? '옛 나라' }
  if (saved?.country)
    return {
      id: saved.country.id,
      isHistorical: false,
      name: saved.country.name ?? '나라',
    }
  if (saved || !person.country) return null
  const { id, name, isHistorical, flagEmoji } = person.country
  return {
    id,
    name,
    isHistorical: Boolean(isHistorical),
    emoji: isHistorical ? null : flagEmoji,
  }
}

/** 언제 어느 나라에서 무슨 자리를 지냈는지 적거나 고치는 아래 창 */
export function TenureSheet({
  person,
  saved,
  draft,
  onClose,
}: {
  person: PersonDetail
  saved: PersonTenure | null
  /** 새로 적을 때 미리 채워 둘 것 */
  draft?: TenureDraft
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [firstNation] = useState(() => nationOf(person, saved))
  const [nation, setNation] = useState(draft ? draft.nation : firstNation)
  const [position, setPosition] = useState<PickedPosition | null>(
    saved
      ? {
          id: saved.positionDefinition?.id ?? null,
          title: tenureTitle(saved),
          isMonarchical: saved.isMonarchical,
        }
      : (draft?.position ?? null),
  )
  const [newKind, setNewKind] = useState<string | null>(draft?.positionKind ?? null)
  const [firstStart] = useState(() =>
    toDateField(
      saved && {
        era: saved.startEra,
        year: saved.startYear,
        month: saved.startMonth,
        day: saved.startDay,
      },
      saved?.startDate,
    ),
  )
  const [firstEnd] = useState(() =>
    toDateField(
      saved && {
        era: saved.endEra,
        year: saved.endYear,
        month: saved.endMonth,
        day: saved.endDay,
      },
      saved?.endDate,
    ),
  )
  const [start, setStart] = useState(draft?.start ?? firstStart)
  const [end, setEnd] = useState(draft?.end ?? firstEnd)
  const [ordinal, setOrdinal] = useState(saved?.ordinal?.toString() ?? '')
  const [regnalName, setRegnalName] = useState(
    saved?.regnalName ?? draft?.regnalName ?? '',
  )
  const [method, setMethod] = useState(
    saved?.appointmentMethod ?? draft?.appointmentMethod ?? null,
  )
  const [endReason, setEndReason] = useState(saved?.endReason ?? draft?.endReason ?? null)
  const [notes, setNotes] = useState(saved?.notes ?? draft?.notes ?? '')
  const [picking, setPicking] = useState<'nation' | 'position' | null>(null)

  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
  })
  const oldCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
  })
  const positionsQuery = useQuery({
    queryKey: qk.positions(nation?.id ?? ''),
    queryFn: () => tenuresApi.positions(nation!),
    enabled: nation !== null,
  })

  const isNewPosition = position !== null && !position.id
  const kind = POSITION_KINDS.find((item) => item.key === newKind)
  const isMonarchical = isNewPosition
    ? Boolean(kind?.isMonarchical)
    : Boolean(position?.isMonarchical)
  const positionChanged =
    position !== null && position.id !== (saved?.positionDefinition?.id ?? null)
  const nationChanged =
    nation?.id !== firstNation?.id || nation?.isHistorical !== firstNation?.isHistorical

  /** 고칠 때는 손댄 칸만 보낸다 */
  const input = (positionId: string): PersonTenureInput => {
    const startInfo = datePayload(start)
    const nextOrdinal = numberOf(ordinal)
    const nextRegnal = isMonarchical ? regnalName.trim() || null : (saved?.regnalName ?? null)
    const nextNotes = notes.trim() || null
    return {
      ...(!saved || positionChanged
        ? {
            positionDefinitionId: positionId,
            title: position === draft?.position ? (draft?.specificTitle ?? null) : null,
          }
        : {}),
      ...(nation && (!saved || nationChanged)
        ? nation.isHistorical
          ? { historicalCountryId: nation.id }
          : {
              countryId: nation.id,
              ...(saved ? { historicalCountryId: null } : {}),
            }
        : {}),
      ...(startInfo && start !== firstStart ? { startDateInfo: startInfo } : {}),
      ...(end !== firstEnd ? { endDateInfo: datePayload(end) } : {}),
      ...(nextOrdinal !== (saved?.ordinal ?? null) ? { ordinal: nextOrdinal } : {}),
      ...(nextRegnal !== (saved?.regnalName ?? null) ? { regnalName: nextRegnal } : {}),
      ...(method !== (saved?.appointmentMethod ?? null)
        ? { appointmentMethod: method }
        : {}),
      ...(endReason !== (saved?.endReason ?? null) ? { endReason } : {}),
      ...(nextNotes !== (saved?.notes?.trim() || null) ? { notes: nextNotes } : {}),
    }
  }

  const save = async () => {
    if (!nation || !position) throw new Error('나라와 자리를 골라 주세요.')
    const write = (positionId: string) =>
      saved
        ? tenuresApi.update(saved.id, input(positionId))
        : tenuresApi.create(person.id, input(positionId))
    if (position.id) return write(position.id)
    if (!kind) throw new Error('어떤 자리인지 골라 주세요.')
    return writeWithNewPosition(
      nation,
      {
        title: position.title,
        positionType: kind.isMonarchical ? 'HEAD_OF_STATE' : kind.key,
        isMonarchical: Boolean(kind.isMonarchical),
      },
      write,
    )
  }

  const mutation = useMutation({
    mutationFn: async (removing: boolean) => {
      if (saved && removing) await tenuresApi.remove(saved.id)
      else await save()
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.persons.all }),
        queryClient.invalidateQueries({ queryKey: qk.positions(nation?.id ?? '') }),
      ])
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('자리를 적지 못했어요', formatErrorMessage(err))
    },
  })

  const startSigned = toSignedYear(start.era, numberOf(start.year))
  const endSigned = toSignedYear(end.era, numberOf(end.year))
  // 비어 있는 것은 단추만 잠그고, 잘못 적은 것만 까닭을 말한다
  const isIncomplete =
    !nation || !position || (isNewPosition && !kind) || startSigned === null
  const problem =
    dateProblem(start, '시작한') ??
    dateProblem(end, '끝난') ??
    (startSigned !== null && endSigned !== null && endSigned < startSigned
      ? '끝난 해가 시작한 해보다 앞서요.'
      : null)
  const busy = mutation.isPending
  const cabinets = saved?.headedCabinets ?? []
  const positions = (positionsQuery.data?.definitions ?? [])
    .filter((item) => !item.isGeneric)
    .sort(
      (left, right) =>
        right.usedCount - left.usedCount || left.title.localeCompare(right.title, 'ko'),
    )

  const askRemove = () => {
    if (!saved) return
    const cabinetNames = cabinets.map((cabinet) => cabinet.name ?? '이름 없는 내각')
    showDialog(
      '이 자리를 지울까요?',
      cabinetNames.length > 0
        ? `‘${tenureTitle(saved)}’ 자리와 함께 이끌던 ${cabinetNames.join(', ')}도 사라져요. 되돌릴 수 없어요.`
        : `‘${tenureTitle(saved)}’ 자리에 적어 둔 것이 모두 사라지고 되돌릴 수 없어요.`,
      [
        { text: '그냥 둘래요', style: 'cancel' },
        { text: '지우기', style: 'destructive', onPress: () => mutation.mutate(true) },
      ],
    )
  }

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={saved ? '지낸 자리 고치기' : '지낸 자리 적기'}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {problem ? (
            <Text style={[Typography.bodySm, { color: colors.status.danger }]}>
              {keepWords(problem)}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {saved ? (
              <View style={styles.flex}>
                <SheetButton
                  label="지우기"
                  tone="quiet"
                  disabled={busy}
                  onPress={askRemove}
                />
              </View>
            ) : null}
            <View style={styles.flex}>
              <SheetButton
                label={saved ? '고치기' : '적어 두기'}
                loading={busy}
                disabled={isIncomplete || Boolean(problem)}
                onPress={() => mutation.mutate(false)}
              />
            </View>
          </View>
        </View>
      }
    >
      {nation ? (
        <PickRow
          mark={<CountryMark country={{ name: nation.name, emoji: nation.emoji ?? null }} size={44} />}
          label="나라"
          value={nation.name}
          onPress={() => setPicking('nation')}
        />
      ) : (
        <DashedSlot
          icon="flag-outline"
          label="나라"
          hint="그 자리가 있던 나라"
          onPress={() => setPicking('nation')}
        />
      )}
      {position ? (
        <PickRow
          mark={<RowIcon name={isMonarchical ? 'ribbon-outline' : 'briefcase-outline'} />}
          label="자리"
          value={position.title}
          onPress={() => setPicking('position')}
        />
      ) : (
        <DashedSlot
          icon="briefcase-outline"
          label="자리"
          hint={nation ? '왕, 총리, 대사, 사령관…' : '나라를 먼저 골라 주세요'}
          disabled={!nation}
          loading={positionsQuery.isLoading}
          onPress={() => setPicking('position')}
        />
      )}
      {isNewPosition ? (
        <SheetGroup
          label="어떤 자리인가요"
          hint={`${nation?.name ?? '이 나라'}의 자리 목록에도 새로 올라가요`}
        >
          {POSITION_KINDS.map((item) => (
            <ChoiceChip
              key={item.key}
              label={item.label}
              selected={newKind === item.key}
              onPress={() => setNewKind(item.key)}
            />
          ))}
        </SheetGroup>
      ) : null}

      <View style={styles.dates}>
        <DateLine label="시작" value={start} onChange={setStart} />
        <DateLine label="끝" value={end} onChange={setEnd} />
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords('시작한 해는 꼭 필요해요. 끝은 모르면 비워 두세요.')}
        </Text>
      </View>

      {isMonarchical ? (
        <LineField
          first
          label="왕호"
          value={regnalName}
          onChangeText={setRegnalName}
          placeholder="예: 샤를 1세"
        />
      ) : null}
      <LineField
        first
        label="몇 대째였나요"
        value={ordinal}
        onChangeText={(next) => setOrdinal(next.replace(/[^0-9]/g, '').slice(0, 3))}
        keyboardType="number-pad"
        placeholder="널리 알려진 대수가 있을 때만"
      />
      <SheetGroup label={isMonarchical ? '어떻게 올랐나요' : '어떻게 맡았나요'}>
        {startChoices(isMonarchical, saved?.appointmentMethod).map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={method === item.key}
            onPress={() =>
              setMethod((previous) => (previous === item.key ? null : item.key))
            }
          />
        ))}
      </SheetGroup>
      <SheetGroup label="어떻게 떠났나요">
        {endChoices(isMonarchical, saved?.endReason).map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={endReason === item.key}
            onPress={() =>
              setEndReason((previous) => (previous === item.key ? null : item.key))
            }
          />
        ))}
      </SheetGroup>
      <LineField
        first
        label="이 자리에서 한 일"
        value={notes}
        onChangeText={setNotes}
        placeholder="한두 문장이면 넉넉해요"
      />

      <NationPicker
        single
        title="어느 나라의 자리인가요?"
        visible={picking === 'nation'}
        modernCountries={countriesQuery.data ?? []}
        historicalCountries={oldCountriesQuery.data ?? []}
        pickedUids={
          new Set(nation ? [`${nation.isHistorical ? 'hc' : 'c'}-${nation.id}`] : [])
        }
        eventYear={startSigned ?? toSignedYear(person.birthEra, person.birthYear)}
        onToggle={(next) => {
          setNation(next)
          // 직책은 나라마다 다르니 나라를 바꾸면 다시 고른다
          if (next.id !== nation?.id) setPosition(null)
        }}
        onClose={() => setPicking(null)}
      />
      <EntityPickerModal
        visible={picking === 'position'}
        title="무슨 자리였나요?"
        allowClear={false}
        placeholder="자리 이름으로 찾기"
        selectedId={position?.id}
        options={positions.map((item) => ({
          id: item.id,
          label: item.title,
          subtitle: [
            positionKindLabel(item.positionType, item.isMonarchical),
            item.administrationDepartment?.name ??
              item.militaryUnit?.name ??
              item.organization?.name,
            item.usedCount > 0 ? `이 나라에서 ${item.usedCount}번 쓰였어요` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          leading: (
            <RowIcon name={item.isMonarchical ? 'ribbon-outline' : 'briefcase-outline'} />
          ),
        }))}
        onSelect={(option) => {
          const picked = positions.find((item) => item.id === option?.id)
          if (picked)
            setPosition({
              id: picked.id,
              title: picked.title,
              isMonarchical: picked.isMonarchical,
            })
        }}
        onCreate={(title) => {
          setNewKind(null)
          setPosition({ id: null, title, isMonarchical: false })
        }}
        onClose={() => setPicking(null)}
      />
    </BottomSheet>
  )
}

/** 고른 것을 보여 주고 누르면 다시 고르는 줄 */
function PickRow({
  mark,
  label,
  value,
  onPress,
}: {
  mark: React.ReactNode
  label: string
  value: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}, 눌러서 바꾸기`}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [styles.pick, { opacity: pressed ? 0.6 : 1 }]}
    >
      {mark}
      <View style={styles.flex}>
        <Text style={[Typography.caption, { color: colors.text.muted }]}>{label}</Text>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {keepWords(value)}
        </Text>
      </View>
      <Text style={[Typography.titleSm, { color: colors.text.muted }]}>바꾸기</Text>
      <Ionicons name="chevron-forward" size={15} color={colors.text.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: 10 },
  buttons: { flexDirection: 'row', gap: 10 },
  dates: { gap: 10 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
