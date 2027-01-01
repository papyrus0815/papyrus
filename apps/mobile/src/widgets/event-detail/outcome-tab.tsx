import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type {
  EventObservation,
  SideWeapon,
  TerritoryTransfer,
} from '@/src/shared/api/event-extras.types'
import type { EventItem, EventSideUnitView } from '@/src/shared/api/types'
import { formatEraSpan, formatStructuredDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { type ActionItem, ActionSheet } from '@/src/shared/ui/action-sheet'
import { type AddTile, AddTiles } from '@/src/shared/ui/add-tiles'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { showDialog } from '@/src/shared/ui/dialog'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { ChildOutcomesSection } from './from-children'
import type { ChildOutcomes } from './from-children.lib'
import { NumberSheet } from './number-sheet'
import {
  buildSideMetricRows,
  formatBigNumber,
  getTerritoryMethodLabel,
  listMetricSubjects,
} from './outcome.lib'
import { collectCountries, type SideMembers } from './participants.lib'
import { CountryRow } from './participant-rows'
import { describeNumberSources, OtherNumbers, SideNumbers } from './side-numbers'
import { TerritorySheet } from './territory-sheet'
import { WeaponPicker, WeaponSheet, type WeaponTarget } from './weapon-sheet'
import { WeaponsSection } from './weapons-section'

type OutcomeKind = 'numbers' | 'territory' | 'weapons'

const OUTCOME_TITLES: Record<OutcomeKind, string> = {
  numbers: '병력과 피해',
  territory: '넘어간 땅',
  weapons: '쓰인 병기',
}

/** 결과 — 얼마나 잃었고, 어느 땅이 넘어갔고, 무엇이 새로 생겼나 */
export function OutcomeTab({
  event,
  sideMembers,
  observations,
  territories,
  weapons,
  sideUnits,
  childOutcomes,
  onAskAi,
}: {
  event: EventItem
  sideMembers: readonly SideMembers[]
  observations: readonly EventObservation[]
  territories: readonly TerritoryTransfer[]
  weapons: Record<string, SideWeapon[]>
  sideUnits: readonly EventSideUnitView[]
  childOutcomes: ChildOutcomes | null
  onAskAi: (kind: OutcomeKind) => void
}) {
  const { colors } = useTheme()
  const [numberSheet, setNumberSheet] = useState<{
    editing: EventObservation | null
  } | null>(null)
  const [territorySheet, setTerritorySheet] = useState<{
    editing: TerritoryTransfer | null
  } | null>(null)
  const [adding, setAdding] = useState<OutcomeKind | null>(null)
  const [weaponPickerOpen, setWeaponPickerOpen] = useState(false)
  const [weaponTarget, setWeaponTarget] = useState<WeaponTarget | null>(null)

  const subjects = listMetricSubjects(event, sideMembers)
  const sideRows = buildSideMetricRows(observations, sideMembers)
  const otherNumbers = observations.filter(
    (observation) => observation.subjectType !== 'EVENT_SIDE',
  )
  const labelOf = (observation: EventObservation) =>
    subjects.find((subject) => subject.subjectId === observation.subjectId)
      ?.label ??
    sideUnits.find((unit) => unit.id === observation.subjectId)?.unit.name ??
    '참여 부대'
  const sourceLine = describeNumberSources(observations)

  const countries = collectCountries(event)
  const statehood = countries.filter(
    (country) => country.role === 'FOUNDED' || country.role === 'DISSOLVED',
  )
  const hasWeapons = sideMembers.some(
    (members) => (weapons[members.side.id]?.length ?? 0) > 0,
  )
  const hasNumbers = observations.length > 0 || Boolean(event.warCost)
  const addWeapon = () => {
    if (sideMembers.length > 0) {
      setAdding('weapons')
      return
    }
    showDialog(
      '진영부터 나눠 볼까요?',
      '병기는 어느 편이 썼는지와 함께 적어요. 아직 이 사건에는 나뉜 진영이 없어요.',
      [
        { text: '다음에요', style: 'cancel' },
        {
          text: '진영 나누기',
          onPress: () => nav.toEventEdit(event.id, 'participants'),
        },
      ],
    )
  }
  const emptyTiles: AddTile[] = [
    ...(hasNumbers
      ? []
      : [
          {
            key: 'numbers',
            icon: 'stats-chart-outline' as const,
            label: '병력과 피해',
            hint: '얼마나 모였고 얼마나 다쳤는지 숫자로 남겨요',
            onPress: () => setAdding('numbers'),
          },
        ]),
    ...(territories.length > 0
      ? []
      : [
          {
            key: 'territory',
            icon: 'map-outline' as const,
            label: '넘어간 땅',
            hint: '할양·병합·반환으로 주인이 바뀐 곳을 남겨요',
            onPress: () => setAdding('territory'),
          },
        ]),
    ...(!hasWeapons && (sideMembers.length > 0 || event.domain === 'MILITARY')
      ? [
          {
            key: 'weapons',
            icon: 'construct-outline' as const,
            label: '쓰인 병기',
            hint: '누가 무엇을 얼마나 끌고 왔는지 남겨요',
            onPress: addWeapon,
          },
        ]
      : []),
  ]
  const addActions: ActionItem[] =
    adding === null
      ? []
      : [
          {
            key: 'ai',
            label: 'AI로 찾기',
            icon: 'sparkles-outline',
            onPress: () => onAskAi(adding),
          },
          {
            key: 'write',
            label: '직접 적기',
            icon: 'create-outline',
            onPress: () => {
              if (adding === 'numbers') setNumberSheet({ editing: null })
              else if (adding === 'territory') setTerritorySheet({ editing: null })
              else setWeaponPickerOpen(true)
            },
          },
        ]
  const divider = { borderTopColor: colors.border.hairline }

  return (
    <View style={styles.stack}>
      {childOutcomes ? <ChildOutcomesSection outcomes={childOutcomes} /> : null}

      {hasNumbers ? (
        <DetailSection
          icon="stats-chart-outline"
          title="병력과 피해"
          rightAction={
            <SectionAddButton
              label="수치 추가"
              onPress={() => setAdding('numbers')}
            />
          }
        >
          {sideRows.length > 0 ? (
            <SideNumbers
              rows={sideRows}
              onPressObservation={(editing) => setNumberSheet({ editing })}
            />
          ) : null}
          {otherNumbers.length > 0 ? (
            <View style={sideRows.length > 0 ? [styles.divided, divider] : null}>
              <OtherNumbers
                observations={otherNumbers}
                labelOf={labelOf}
                onPressObservation={(editing) => setNumberSheet({ editing })}
              />
            </View>
          ) : null}
          {event.warCost ? (
            <View style={styles.cost}>
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                전쟁 비용
              </Text>
              <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                {keepWords(event.warCost)}
              </Text>
            </View>
          ) : null}
          {sourceLine ? (
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              {keepWords(sourceLine)}
            </Text>
          ) : null}
        </DetailSection>
      ) : null}

      {territories.length > 0 ? (
        <DetailSection
          icon="map-outline"
          title="넘어간 땅"
          count={territories.length}
          rightAction={
            <SectionAddButton
              label="넘어간 땅 추가"
              onPress={() => setAdding('territory')}
            />
          }
        >
          <View>
            {territories.map((row, rowIndex) => (
              <TerritoryRow
                key={row.id}
                row={row}
                first={rowIndex === 0}
                onPress={() => setTerritorySheet({ editing: row })}
              />
            ))}
          </View>
        </DetailSection>
      ) : null}

      {statehood.length > 0 ? (
        <DetailSection icon="flag-outline" title="생기거나 사라진 나라">
          <View>
            {statehood.map((country) => (
              <CountryRow
                key={`${country.isHistorical}-${country.id}`}
                country={country}
              />
            ))}
          </View>
        </DetailSection>
      ) : null}

      {event.accessions && event.accessions.length > 0 ? (
        <DetailSection
          icon="ribbon-outline"
          title="이때 시작된 자리"
          count={event.accessions.length}
        >
          <View>
            {event.accessions.map((accession, index) => (
              <Pressable
                key={accession.recordId}
                accessibilityRole="button"
                onPress={() => {
                  haptics.light()
                  nav.toPersonDetail(accession.personId)
                }}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && [styles.rowDivider, divider],
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <View style={styles.flex}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {accession.personName}
                    {accession.regnalName ? ` (${accession.regnalName})` : ''}
                  </Text>
                  <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                    {[accession.countryName, accession.title]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.text.muted}
                />
              </Pressable>
            ))}
          </View>
        </DetailSection>
      ) : null}

      {event.politicalSystemsFounded && event.politicalSystemsFounded.length > 0 ? (
        <DetailSection
          icon="library-outline"
          title="새로 선 정치 체제"
          count={event.politicalSystemsFounded.length}
        >
          <View>
            {event.politicalSystemsFounded.map((system, index) => (
              <View
                key={system.id}
                style={[styles.row, index > 0 && [styles.rowDivider, divider]]}
              >
                <View style={styles.flex}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {system.name || system.governmentForm || '헌정 체제'}
                  </Text>
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    {[
                      system.countryName,
                      formatEraSpan(system),
                      system.constitutionLaw?.name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </DetailSection>
      ) : null}

      {event.elections && event.elections.length > 0 ? (
        <DetailSection
          icon="checkbox-outline"
          title="관련 선거"
          count={event.elections.length}
        >
          <View>
            {event.elections.map((election, index) => (
              <View
                key={election.id}
                style={[styles.row, index > 0 && [styles.rowDivider, divider]]}
              >
                <View style={styles.flex}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {election.name}
                  </Text>
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    {[
                      election.pollDate?.slice(0, 10),
                      election.totalSeats ? `총 ${election.totalSeats}석` : null,
                      election.voterTurnoutPercent
                        ? `투표율 ${election.voterTurnoutPercent}%`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </DetailSection>
      ) : null}

      {hasWeapons ? (
        <WeaponsSection
          sideMembers={sideMembers}
          weapons={weapons}
          onAdd={addWeapon}
          onEdit={(weapon) => setWeaponTarget({ kind: 'saved', weapon })}
        />
      ) : null}

      <AddTiles tiles={emptyTiles} />
      <ActionSheet
        visible={adding !== null}
        title={adding ? OUTCOME_TITLES[adding] : ''}
        actions={addActions}
        onClose={() => setAdding(null)}
      />

      {weaponPickerOpen ? (
        <WeaponPicker
          event={event}
          sideMembers={sideMembers}
          onPick={setWeaponTarget}
          onClose={() => setWeaponPickerOpen(false)}
        />
      ) : null}
      {weaponTarget ? (
        <WeaponSheet
          eventId={event.id}
          countries={countries}
          sideMembers={sideMembers}
          sideUnits={sideUnits}
          target={weaponTarget}
          onClose={() => setWeaponTarget(null)}
        />
      ) : null}
      {numberSheet ? (
        <NumberSheet
          eventId={event.id}
          subjects={subjects}
          editing={numberSheet.editing}
          onClose={() => setNumberSheet(null)}
        />
      ) : null}
      {territorySheet ? (
        <TerritorySheet
          eventId={event.id}
          countries={countries}
          editing={territorySheet.editing}
          onClose={() => setTerritorySheet(null)}
        />
      ) : null}
    </View>
  )
}

function TerritoryRow({
  row,
  first,
  onPress,
}: {
  row: TerritoryTransfer
  first: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  const facts = [
    formatStructuredDate({
      era: row.effectiveEra,
      year: row.effectiveYear,
      month: row.effectiveMonth,
      day: row.effectiveDay,
    }),
    row.areaKm2 ? `${formatBigNumber(row.areaKm2)}km²` : null,
    row.population ? `${formatBigNumber(row.population)}명` : null,
    row.treaty?.name,
  ].filter(Boolean)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="눌러서 고칩니다"
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [
        styles.territory,
        !first && [styles.rowDivider, { borderTopColor: colors.border.hairline }],
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={styles.parties}>
        <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
          {row.from.name ?? '주인 없는 땅'}
        </Text>
        <Ionicons name="arrow-forward" size={13} color={colors.text.muted} />
        <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
          {row.to.name ?? '알 수 없음'}
        </Text>
        <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
          {getTerritoryMethodLabel(row.method)}
        </Text>
      </View>
      <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
        {keepWords(row.regionName)}
      </Text>
      {facts.length > 0 ? (
        <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
          {keepWords(facts.join(' · '))}
        </Text>
      ) : null}
      {row.note ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords(row.note)}
        </Text>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 12 },
  divided: { borderTopWidth: 1, paddingTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowDivider: { borderTopWidth: 1 },
  territory: { gap: 3, paddingVertical: 11 },
  parties: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  cost: { gap: 3 },
})
