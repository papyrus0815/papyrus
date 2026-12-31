import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AgencyItem,
  AgencyRole,
  EventDepartmentLink,
} from '@/src/shared/api/event-extras.types'
import {
  departmentsApi,
  eventsApi,
  militaryUnitsApi,
  qk,
} from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { AGENCY_ROLES, getAgency, getAgencyCountry } from './agencies.lib'
import type { CountryEntry } from './participants.lib'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'

type AgencyKind = 'department' | 'unit'

const AGENCY_KINDS: { key: AgencyKind; label: string }[] = [
  { key: 'department', label: '부처·관청' },
  { key: 'unit', label: '사령부·부대' },
]

export type AgencyTarget =
  | { kind: 'saved'; link: EventDepartmentLink }
  | { kind: 'catalog'; agencyKind: AgencyKind; agency: AgencyItem }
  | { kind: 'new'; name: string }

const getAgencyIcon = (kind: AgencyKind) =>
  kind === 'unit' ? 'shield-outline' : 'business-outline'

/** 부처와 사령부를 한 목록에서 찾는 창 — 참여한 나라의 기관이 앞에 온다 */
export function AgencyPicker({
  countries,
  onPick,
  onClose,
}: {
  countries: readonly CountryEntry[]
  onPick: (target: AgencyTarget) => void
  onClose: () => void
}) {
  const departmentsQuery = useQuery({
    queryKey: qk.departments,
    queryFn: () => departmentsApi.list(),
  })
  const unitsQuery = useQuery({
    queryKey: qk.militaryUnits,
    queryFn: () => militaryUnitsApi.list(),
  })
  const countryIds = new Set(countries.map((country) => country.id))
  const isOurs = (agency: AgencyItem) =>
    countryIds.has(agency.historicalCountry?.id ?? '') ||
    countryIds.has(agency.country?.id ?? '')
  const rows = [
    ...(unitsQuery.data ?? []).map((agency) => ({ agencyKind: 'unit' as const, agency })),
    ...(departmentsQuery.data ?? []).map((agency) => ({
      agencyKind: 'department' as const,
      agency,
    })),
  ].sort(
    (left, right) =>
      Number(isOurs(right.agency)) - Number(isOurs(left.agency)) ||
      left.agency.name.localeCompare(right.agency.name, 'ko'),
  )
  return (
    <EntityPickerModal
      visible
      title="어느 기관인가요"
      allowClear={false}
      placeholder="이름·약칭·나라로 찾기"
      options={rows.map(({ agencyKind, agency }) => ({
        id: `${agencyKind}:${agency.id}`,
        label: agency.name,
        subtitle: [getAgencyCountry(agency), agency.abbreviation ?? agency.nameLocal]
          .filter(Boolean)
          .join(' · '),
        leading: (
          <AvatarThumb name={agency.name} icon={getAgencyIcon(agencyKind)} size={38} />
        ),
      }))}
      onSelect={(option) => {
        const row = rows.find((item) => `${item.agencyKind}:${item.agency.id}` === option?.id)
        if (row) onPick({ kind: 'catalog', ...row })
      }}
      onCreate={(name) => onPick({ kind: 'new', name })}
      onClose={onClose}
    />
  )
}

/** 그 기관이 이 일에서 무엇을 했는지 적는 아래 창 */
export function AgencySheet({
  eventId,
  countries,
  target,
  onClose,
}: {
  eventId: string
  countries: readonly CountryEntry[]
  target: AgencyTarget
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const saved = target.kind === 'saved' ? target.link : null
  const owners = countries.filter((country) => Boolean(country.id))
  const [role, setRole] = useState<AgencyRole | null>(saved?.role ?? null)
  const [description, setDescription] = useState(saved?.roleDescription ?? '')
  const [newKind, setNewKind] = useState<AgencyKind>('department')
  const [ownerId, setOwnerId] = useState(owners.length === 1 ? owners[0].id : '')

  const agency =
    target.kind === 'catalog' ? target.agency : saved ? getAgency(saved) : null
  const agencyKind: AgencyKind =
    target.kind === 'catalog'
      ? target.agencyKind
      : saved
        ? saved.militaryUnit
          ? 'unit'
          : 'department'
        : newKind
  const name = target.kind === 'new' ? target.name : (agency?.name ?? '이름 없는 기관')

  const createAgency = async () => {
    const owner = owners.find((country) => country.id === ownerId)
    if (!owner) throw new Error('어느 나라 기관인지 골라 주세요.')
    const input = {
      name,
      ...(owner.isHistorical ? { historicalCountryId: owner.id } : { countryId: owner.id }),
    }
    const created =
      agencyKind === 'unit'
        ? await militaryUnitsApi.create(input)
        : await departmentsApi.create(input)
    await queryClient.invalidateQueries({
      queryKey: agencyKind === 'unit' ? qk.militaryUnits : qk.departments,
    })
    return created.id
  }

  const mutation = useMutation({
    mutationFn: async (removing: boolean) => {
      if (saved && removing) return eventsApi.removeDepartment(eventId, saved.id)
      if (!role) throw new Error('무엇을 한 곳인지 골라 주세요.')
      const input = { role, roleDescription: description.trim() || null }
      if (saved) return eventsApi.updateDepartment(eventId, saved.id, input)
      const agencyId = agency?.id ?? (await createAgency())
      return eventsApi.addDepartment(eventId, {
        ...(agencyKind === 'unit'
          ? { militaryUnitId: agencyId }
          : { departmentId: agencyId }),
        ...input,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.departments(eventId) })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('기관을 적지 못했어요', formatErrorMessage(err))
    },
  })

  const busy = mutation.isPending
  const needsOwner = target.kind === 'new' && !ownerId
  return (
    <BottomSheet
      visible
      closable={!busy}
      title={saved ? '기관이 한 일 고치기' : '기관 적기'}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {saved ? (
            <View style={styles.flex}>
              <SheetButton
                label="빼기"
                tone="quiet"
                disabled={busy}
                onPress={() =>
                  showDialog(
                    '이 기관을 뺄까요?',
                    `‘${name}’이(가) 한 일로 적어 둔 글이 이 사건에서 사라져요. 기관 자체는 그대로 있어요.`,
                    [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '빼기',
                        style: 'destructive',
                        onPress: () => mutation.mutate(true),
                      },
                    ],
                  )
                }
              />
            </View>
          ) : null}
          <View style={styles.flex}>
            <SheetButton
              label={saved ? '고치기' : '적어 두기'}
              loading={busy}
              disabled={!role || needsOwner || busy}
              onPress={() => mutation.mutate(false)}
            />
          </View>
        </View>
      }
    >
      <SheetSubject
        mark={<AvatarThumb name={name} icon={getAgencyIcon(agencyKind)} size={46} />}
        title={name}
        detail={
          target.kind === 'new' ? '기관 목록에도 새로 올라가요' : getAgencyCountry(agency)
        }
      />
      {target.kind === 'new' ? (
        <>
          <SheetGroup label="어떤 곳인가요">
            {AGENCY_KINDS.map((item) => (
              <ChoiceChip
                key={item.key}
                label={item.label}
                selected={item.key === newKind}
                onPress={() => setNewKind(item.key)}
              />
            ))}
          </SheetGroup>
          <SheetGroup
            label="어느 나라 기관인가요"
            hint={
              owners.length === 0
                ? '참여한 나라가 아직 없어요. 나라를 먼저 더하면 여기서 고를 수 있어요.'
                : null
            }
          >
            {owners.map((country) => (
              <ChoiceChip
                key={country.id}
                label={country.name}
                selected={country.id === ownerId}
                onPress={() => setOwnerId(country.id)}
              />
            ))}
          </SheetGroup>
        </>
      ) : null}
      <SheetGroup
        label="무엇을 한 곳인가요"
        hint={
          AGENCY_ROLES.find((item) => item.key === role)?.hint ??
          '하나를 고르면 뜻을 알려 드려요'
        }
      >
        {AGENCY_ROLES.map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={item.key === role}
            onPress={() => setRole(item.key)}
          />
        ))}
      </SheetGroup>
      <LineField
        first
        label="한 일"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={2000}
        placeholder="예: 지령을 써서 세 군에 내려보냈다"
      />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
})
