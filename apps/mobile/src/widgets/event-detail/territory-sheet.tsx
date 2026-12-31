import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type {
  TerritoryMethod,
  TerritoryParty,
  TerritoryTransfer,
  TerritoryTransferInput,
} from '@/src/shared/api/event-extras.types'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { showDialog } from '@/src/shared/ui/dialog'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { TERRITORY_METHODS, toTerritoryInput } from './outcome.lib'
import type { CountryEntry } from './participants.lib'

const partyKey = (party: TerritoryParty | null) =>
  party ? (party.historicalCountryId ?? party.countryId ?? '') : ''
const digits = (text: string) => text.replace(/[^0-9.]/g, '')
const toNumber = (text: string) =>
  text.trim() && Number.isFinite(Number(text)) ? Number(text) : null
const toWhole = (text: string) => (Number(text) > 0 ? Number(text) : null)

/** 어느 땅이 누구에게서 누구에게로 넘어갔는지 적는 아래 창 */
export function TerritorySheet({
  eventId,
  countries,
  editing,
  onClose,
}: {
  eventId: string
  countries: readonly CountryEntry[]
  editing: TerritoryTransfer | null
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [region, setRegion] = useState(editing?.regionName ?? '')
  const [method, setMethod] = useState<TerritoryMethod>(
    editing?.method ?? 'CESSION',
  )
  const [from, setFrom] = useState<TerritoryParty | null>(editing?.from ?? null)
  const [to, setTo] = useState<TerritoryParty | null>(editing?.to ?? null)
  const [area, setArea] = useState(editing?.areaKm2?.toString() ?? '')
  const [population, setPopulation] = useState(
    editing?.population?.toString() ?? '',
  )
  const [note, setNote] = useState(editing?.note ?? '')
  const [when, setWhen] = useState<HistoricalDateFieldValue>({
    era: editing?.effectiveEra ?? 'AD',
    year: editing?.effectiveYear?.toString() ?? '',
    month: editing?.effectiveMonth?.toString() ?? '',
    day: editing?.effectiveDay?.toString() ?? '',
  })

  // 사건의 참여국에, 이미 적혀 있던 다른 나라도 고를 수 있게 더한다
  const parties: TerritoryParty[] = countries.map((country) => ({
    countryId: country.isHistorical ? null : country.id,
    historicalCountryId: country.isHistorical ? country.id : null,
    name: country.name,
  }))
  for (const saved of [editing?.from, editing?.to]) {
    if (saved && partyKey(saved) && !parties.some((item) => partyKey(item) === partyKey(saved)))
      parties.push(saved)
  }

  const syncMutation = useMutation({
    mutationFn: async (removing: boolean) => {
      // 목록을 통째로 보내므로, 그사이 다른 곳에서 고친 줄을 지우지 않게 새로 읽는다
      const saved = (await eventsApi.getTerritories(eventId)).map(toTerritoryInput)
      if (removing) {
        return eventsApi.syncTerritories(
          eventId,
          saved.filter((row) => row.id !== editing?.id),
        )
      }
      const year = toWhole(when.year)
      const month = year ? toWhole(when.month) : null
      const toNamed = (party: TerritoryParty | null) =>
        party && !partyKey(party) ? party.name?.trim() || null : null
      const input: TerritoryTransferInput = {
        ...(editing ? toTerritoryInput(editing) : { treatyId: null, geometry: null }),
        fromCountryId: from?.countryId ?? null,
        fromHistoricalCountryId: from?.historicalCountryId ?? null,
        fromName: toNamed(from),
        toCountryId: to?.countryId ?? null,
        toHistoricalCountryId: to?.historicalCountryId ?? null,
        toName: toNamed(to),
        regionName: region.trim(),
        method,
        areaKm2: toNumber(area),
        population: toNumber(population),
        effectiveEra: year ? when.era : null,
        effectiveYear: year,
        effectiveMonth: month,
        effectiveDay: month ? toWhole(when.day) : null,
        note: note.trim() || null,
      }
      return eventsApi.syncTerritories(
        eventId,
        editing
          ? saved.map((row) => (row.id === editing.id ? input : row))
          : [...saved, input],
      )
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: qk.events.territories(eventId),
      })
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(eventId) })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('땅의 기록을 남기지 못했어요', formatErrorMessage(err))
    },
  })

  const hasParty = (party: TerritoryParty | null) =>
    Boolean(partyKey(party) || party?.name?.trim())
  const isSameParty =
    partyKey(from) !== '' && partyKey(from) === partyKey(to)
  const canSave =
    region.trim().length > 0 && (hasParty(from) || hasParty(to)) && !isSameParty
  const busy = syncMutation.isPending

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={editing ? '땅의 기록 고치기' : '넘어간 땅 적기'}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {editing ? (
            <View style={styles.flex}>
              <SheetButton
                label="지우기"
                tone="quiet"
                disabled={busy}
                onPress={() =>
                  showDialog(
                    '이 땅의 기록을 지울까요?',
                    `‘${editing.regionName}’ — 지우면 되돌릴 수 없어요.`,
                    [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '지우기',
                        style: 'destructive',
                        onPress: () => syncMutation.mutate(true),
                      },
                    ],
                  )
                }
              />
            </View>
          ) : null}
          <View style={styles.flex}>
            <SheetButton
              label={editing ? '고치기' : '적어 두기'}
              loading={busy}
              disabled={!canSave}
              onPress={() => syncMutation.mutate(false)}
            />
          </View>
        </View>
      }
    >
      <LineField
        first
        label="어느 땅"
        value={region}
        onChangeText={setRegion}
        placeholder="예: 알자스와 로렌 북부"
      />
      <PartyField label="누가 내주었나요" value={from} options={parties} onChange={setFrom} />
      <PartyField label="누가 받았나요" value={to} options={parties} onChange={setTo} />
      {isSameParty ? (
        <Text style={[Typography.bodySm, { color: colors.text.danger }]}>
          내준 나라와 받은 나라가 같아요
        </Text>
      ) : null}
      <View style={styles.group}>
        <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
          어떻게 넘어갔나요
          <Text style={{ fontWeight: '400' }}>
            {'  '}
            {TERRITORY_METHODS.find((item) => item.value === method)?.hint}
          </Text>
        </Text>
        <View style={styles.chips}>
          {TERRITORY_METHODS.map((item) => (
            <ChoiceChip
              key={item.value}
              label={item.label}
              selected={item.value === method}
              onPress={() => setMethod(item.value)}
            />
          ))}
        </View>
      </View>
      <DateLine label="언제" value={when} onChange={setWhen} />
      <View>
        <LineField
          first
          label="넓이 (km²)"
          value={area}
          onChangeText={(text) => setArea(digits(text))}
          keyboardType="decimal-pad"
          placeholder="모르면 비워 두세요"
        />
        <LineField
          label="살던 사람 (명)"
          value={population}
          onChangeText={(text) => setPopulation(digits(text).replace(/\./g, ''))}
          keyboardType="number-pad"
          placeholder="모르면 비워 두세요"
        />
        <LineField
          label="덧붙일 말"
          value={note}
          onChangeText={setNote}
          placeholder="예: 주민투표를 거쳐 넘어감"
        />
      </View>
    </BottomSheet>
  )
}

function PartyField({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: TerritoryParty | null
  options: readonly TerritoryParty[]
  onChange: (next: TerritoryParty | null) => void
}) {
  const { colors } = useTheme()
  const selectedKey = partyKey(value)
  // 등록되지 않은 나라는 이름만 적는다
  const isWriting = value !== null && !selectedKey
  return (
    <View style={styles.group}>
      <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
        {label}
      </Text>
      <View style={styles.chips}>
        {options.map((option) => (
          <ChoiceChip
            key={partyKey(option)}
            label={option.name ?? '이름 없음'}
            selected={partyKey(option) === selectedKey}
            onPress={() =>
              onChange(partyKey(option) === selectedKey ? null : option)
            }
          />
        ))}
        <ChoiceChip
          label="직접 적기"
          selected={isWriting}
          onPress={() =>
            onChange(
              isWriting
                ? null
                : { countryId: null, historicalCountryId: null, name: '' },
            )
          }
        />
      </View>
      {isWriting ? (
        <LineField
          first
          label="나라 이름"
          value={value.name ?? ''}
          onChangeText={(name) => onChange({ ...value, name })}
          placeholder="예: 메클렌부르크 공국"
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  group: { gap: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
})
