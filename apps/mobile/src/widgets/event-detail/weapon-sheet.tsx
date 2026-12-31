import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  SideWeapon,
  SideWeaponInput,
  WeaponCatalogItem,
  WeaponKind,
} from '@/src/shared/api/event-extras.types'
import { eventsApi, qk, weaponsApi } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem, EventSideUnitView } from '@/src/shared/api/types'
import { parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import type { CountryEntry, SideMembers } from './participants.lib'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'
import { WeaponMark } from './weapon-mark'
import {
  describeCatalogWeapon,
  findWeaponSide,
  getWeaponCategoryLabel,
  rankWeapons,
  toWeaponInput,
  WEAPON_KIND_ORDER,
  WEAPON_KINDS,
  weaponKey,
} from './weapons.lib'

/** 고치기·목록에서 고르기·없는 병기를 새로 올리기 */
export type WeaponTarget =
  | { kind: 'saved'; weapon: SideWeapon }
  | { kind: 'catalog'; item: WeaponCatalogItem }
  | { kind: 'new'; name: string }

/** 어떤 병기였는지 먼저 고르는 창 — 참여한 나라가 그때 쓰던 것이 앞에 온다 */
export function WeaponPicker({
  event,
  sideMembers,
  onPick,
  onClose,
}: {
  event: EventItem
  sideMembers: readonly SideMembers[]
  onPick: (target: WeaponTarget) => void
  onClose: () => void
}) {
  const catalogQuery = useQuery({
    queryKey: qk.weapons,
    queryFn: () => weaponsApi.list(),
  })
  const started = parseEventIsoDate(event.startDate)
  const ranked = rankWeapons(
    catalogQuery.data ?? [],
    sideMembers,
    started ? toSignedYear(started.era, started.year) : null,
  )
  return (
    <EntityPickerModal
      visible
      title="어떤 병기였나요"
      allowClear={false}
      placeholder="이름·나라·종류로 찾기"
      options={ranked.map((item) => ({
        id: `${item.kind}:${item.id}`,
        label: item.name,
        subtitle: describeCatalogWeapon(item),
        leading: <WeaponMark kind={item.kind} size={38} />,
      }))}
      onSelect={(option) => {
        const item = ranked.find((row) => `${row.kind}:${row.id}` === option?.id)
        if (item) onPick({ kind: 'catalog', item })
      }}
      onCreate={(name) => onPick({ kind: 'new', name })}
      onClose={onClose}
    />
  )
}

const onlyDigits = (text: string) => text.replace(/\D/g, '')
const withCommas = (text: string) => (text ? Number(text).toLocaleString('ko-KR') : '')
const toCount = (text: string) => (text ? Number(text) : null)

/** 누가 얼마나 끌고 와서 얼마나 잃었는지 적는 아래 창 */
export function WeaponSheet({
  eventId,
  countries,
  sideMembers,
  sideUnits,
  target,
  onClose,
}: {
  eventId: string
  countries: readonly CountryEntry[]
  sideMembers: readonly SideMembers[]
  sideUnits: readonly EventSideUnitView[]
  target: WeaponTarget
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const saved = target.kind === 'saved' ? target.weapon : null
  const [sideId, setSideId] = useState(
    saved?.sideId ??
      (target.kind === 'catalog'
        ? findWeaponSide(target.item, sideMembers)?.side.id
        : undefined) ??
      sideMembers[0]?.side.id ??
      '',
  )
  const [newKind, setNewKind] = useState<WeaponKind | null>(null)
  const [makerId, setMakerId] = useState<string | null>(null)
  const [unitId, setUnitId] = useState(saved?.deployedUnitId ?? null)
  const [quantity, setQuantity] = useState(saved?.quantity?.toString() ?? '')
  const [lost, setLost] = useState(saved?.lost?.toString() ?? '')
  const [role, setRole] = useState(saved?.role ?? '')
  const [note, setNote] = useState(saved?.note ?? '')

  const kind =
    target.kind === 'saved'
      ? target.weapon.kind
      : target.kind === 'catalog'
        ? target.item.kind
        : newKind
  const name =
    target.kind === 'saved'
      ? target.weapon.name
      : target.kind === 'catalog'
        ? target.item.name
        : target.name
  const makers = countries.filter((country) => Boolean(country.id))

  const units = sideUnits.filter((unit) => unit.sideId === sideId)

  const assertNew = (rows: SideWeaponInput[], input: SideWeaponInput) => {
    if (rows.some((row) => weaponKey(row) === weaponKey(input)))
      throw new Error(`‘${name}’은(는) 같은 자리에 이미 적혀 있어요. 그 줄을 눌러 고쳐 주세요.`)
  }

  const mutation = useMutation({
    mutationFn: async (removing: boolean) => {
      // 목록째 보내므로 그사이 바뀐 것을 지우지 않게 새로 읽는다
      const latest = (await eventsApi.getSideWeapons(eventId))[sideId] ?? []
      const rows = latest.map(toWeaponInput)
      const values = {
        deployedUnitId: unitId,
        quantity: toCount(quantity),
        lost: toCount(lost),
        role: role.trim() || null,
        note: note.trim() || null,
      }
      if (saved) {
        const savedKey = weaponKey(saved)
        const others = rows.filter((row) => weaponKey(row) !== savedKey)
        if (removing) return eventsApi.syncSideWeapons(eventId, sideId, others)
        assertNew(others, { ...toWeaponInput(saved), ...values })
        return eventsApi.syncSideWeapons(
          eventId,
          sideId,
          rows.map((row) => (weaponKey(row) === savedKey ? { ...row, ...values } : row)),
        )
      }
      if (!kind) throw new Error('어떤 종류인지 골라 주세요.')
      let itemId = target.kind === 'catalog' ? target.item.id : ''
      if (target.kind === 'new') {
        const maker = makers.find((country) => country.id === makerId)
        const created = await weaponsApi.create({
          kind,
          name: target.name,
          ...(maker
            ? maker.isHistorical
              ? { historicalCountryId: maker.id }
              : { countryId: maker.id }
            : {}),
        })
        itemId = created.id
        await queryClient.invalidateQueries({ queryKey: qk.weapons })
      }
      const input: SideWeaponInput = { kind, itemId, ...values }
      assertNew(rows, input)
      return eventsApi.syncSideWeapons(eventId, sideId, [...rows, input])
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.sideWeapons(eventId) })
      await queryClient.invalidateQueries({ queryKey: qk.events.overview(eventId) })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('병기를 적지 못했어요', formatErrorMessage(err))
    },
  })

  const unit = kind ? WEAPON_KINDS[kind].unit : ''
  const busy = mutation.isPending
  const sideName = sideMembers.find((members) => members.side.id === sideId)?.side.name
  return (
    <BottomSheet
      visible
      closable={!busy}
      title={saved ? '병기 고치기' : '쓰인 병기 적기'}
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
                    '이 병기를 뺄까요?',
                    `‘${saved.name}’에 적어 둔 수와 메모가 이 사건에서 사라져요. 병기 자체는 목록에 남아요.`,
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
              disabled={!kind || !sideId || busy}
              onPress={() => mutation.mutate(false)}
            />
          </View>
        </View>
      }
    >
      <SheetSubject
        mark={<WeaponMark kind={kind ?? 'WEAPON'} size={46} />}
        title={name}
        detail={
          target.kind === 'catalog'
            ? describeCatalogWeapon(target.item)
            : saved
              ? [
                  sideName,
                  getWeaponCategoryLabel(saved.kind, saved.categoryLabel),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : '병기 목록에도 새로 올라가요'
        }
      />
      {target.kind === 'new' ? (
        <>
          <SheetGroup label="어떤 종류인가요">
            {WEAPON_KIND_ORDER.map((item) => (
              <ChoiceChip
                key={item}
                label={WEAPON_KINDS[item].label}
                selected={item === newKind}
                onPress={() => setNewKind(item)}
              />
            ))}
          </SheetGroup>
          {makers.length > 0 ? (
            <SheetGroup label="어느 나라 것인가요 (몰라도 돼요)">
              {makers.map((country) => (
                <ChoiceChip
                  key={country.id}
                  label={country.name}
                  selected={country.id === makerId}
                  onPress={() =>
                    setMakerId((prev) => (prev === country.id ? null : country.id))
                  }
                />
              ))}
            </SheetGroup>
          ) : null}
        </>
      ) : null}
      {saved || sideMembers.length < 2 ? null : (
        <SheetGroup label="누가 썼나요">
          {sideMembers.map((members) => (
            <ChoiceChip
              key={members.side.id}
              label={members.side.name}
              color={members.color}
              selected={members.side.id === sideId}
              onPress={() => {
                setSideId(members.side.id)
                setUnitId(null)
              }}
            />
          ))}
        </SheetGroup>
      )}
      {units.length > 0 ? (
        <SheetGroup label="어느 부대가 썼나요 (몰라도 돼요)">
          {units.map((unit) => (
            <ChoiceChip
              key={unit.id}
              label={unit.unit.name}
              selected={unit.id === unitId}
              onPress={() => setUnitId((prev) => (prev === unit.id ? null : unit.id))}
            />
          ))}
        </SheetGroup>
      ) : null}
      <View>
        <View style={styles.pair}>
          <View style={styles.flex}>
            <LineField
              first
              label={unit ? `얼마나 (${unit})` : '얼마나'}
              value={withCommas(quantity)}
              onChangeText={(text) => setQuantity(onlyDigits(text).slice(0, 9))}
              keyboardType="number-pad"
              placeholder="몰라도 돼요"
            />
          </View>
          <View style={styles.flex}>
            <LineField
              first
              label={unit ? `잃은 수 (${unit})` : '잃은 수'}
              value={withCommas(lost)}
              onChangeText={(text) => setLost(onlyDigits(text).slice(0, 9))}
              keyboardType="number-pad"
              placeholder="몰라도 돼요"
            />
          </View>
        </View>
        <LineField
          label="맡은 일"
          value={role}
          onChangeText={setRole}
          maxLength={100}
          placeholder="예: 돌파를 맡은 주력 전차"
        />
        <LineField
          label="덧붙일 말"
          value={note}
          onChangeText={setNote}
          maxLength={500}
          placeholder="비워 두어도 돼요"
        />
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  pair: { flexDirection: 'row', gap: 20 },
})
