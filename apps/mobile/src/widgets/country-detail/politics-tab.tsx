import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  NationCabinet,
  NationElection,
  NationLaw,
  NationParty,
  NationScope,
  PoliticalSystem,
} from '@/src/shared/api/nation-records.types'
import type { Person } from '@/src/shared/api/types'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { type AddTile, AddTiles } from '@/src/shared/ui/add-tiles'
import { AvatarThumb, EmptyState, ErrorState, LoadingState } from '@/src/shared/ui/primitives'
import {
  dateText,
  DEPARTMENT_KINDS,
  ELECTION_TYPES,
  GOVERNMENT_FORMS,
  isoParts,
  joinDots,
  LEGISLATURES,
  PARTY_POSITIONS,
  PARTY_SYSTEMS,
  sortByDate,
  spanText,
  STATE_STRUCTURES,
  tenureEnd,
  tenureGroup,
  tenureStart,
  WAR_POWERS,
} from './nation.lib'
import { CabinetMemberPicker } from './cabinet-member-picker'
import { type CabinetParty, CabinetPartySheet, CabinetSheet } from './cabinet-sheets'
import { NationRecordSheet } from './nation-record-sheet'
import {
  departmentDraft,
  electionDraft,
  lawDraft,
  type NationRecordDraft,
  type NationRecordKind,
  partyDissolved,
  partyDraft,
  partyFounded,
  systemDraft,
  systemEnd,
  systemStart,
} from './nation-records'
import {
  CabinetMembers,
  ElectionResults,
  PartyElections,
  RecordEvents,
  type VoteEdit,
} from './peek-more'
import { eraNation, NationSection, tenureRow } from './nation-rows'
import { AllianceSheet } from './alliance-sheet'
import { PartyResultSheet } from './party-result-sheet'
import { TenureAdder } from './tenure-adder'
import { type Peek, RecordPeek } from './record-peek'
import { summarizeLists, useNationList } from './use-nation-list'
import { BallotSheet, CandidateSheet } from './vote-sheets'

const seatsText = (name?: string | null, seats?: number | null) =>
  name || seats ? [name, seats ? `${seats.toLocaleString()}석` : null].filter(Boolean).join(' ') : null

const systemSpan = (system: PoliticalSystem) =>
  spanText(systemStart(system), systemEnd(system))

/** 나라를 누가 어떻게 이끌었는지 — 지도자·정체·내각·정당·선거·법령·기관 */
export function PoliticsTab({
  scope,
  nationName,
  persons,
}: {
  scope: NationScope
  nationName: string
  /** 지도자를 적을 때 먼저 보여 줄 이 나라 사람들 */
  persons: readonly Person[]
}) {
  const { colors } = useTheme()
  const [peek, setPeek] = useState<Peek | null>(null)
  const [editing, setEditing] = useState<{
    kind: NationRecordKind
    saved: NationRecordDraft | null
  } | null>(null)
  const [addingLeader, setAddingLeader] = useState(false)
  const [staffing, setStaffing] = useState<NationCabinet | null>(null)
  const [renaming, setRenaming] = useState<{ cabinet: NationCabinet; title: string } | null>(
    null,
  )
  const [ally, setAlly] = useState<{
    cabinetId: string
    saved: CabinetParty | null
    taken: readonly CabinetParty[]
  } | null>(null)
  const [vote, setVote] = useState<{ election: NationElection; edit: VoteEdit } | null>(
    null,
  )
  const closeVote = () => setVote(null)

  const tenures = useNationList(scope.id, 'tenures', () => nationRecordsApi.tenures(scope))
  const systems = useNationList(scope.id, 'systems', () =>
    nationRecordsApi.politicalSystems(scope),
  )
  const cabinets = useNationList(scope.id, 'cabinets', () => nationRecordsApi.cabinets(scope))
  const parties = useNationList(scope.id, 'parties', () => nationRecordsApi.parties(scope))
  const elections = useNationList(scope.id, 'elections', () =>
    nationRecordsApi.elections(scope),
  )
  const laws = useNationList(scope.id, 'laws', () => nationRecordsApi.laws(scope))
  const departments = useNationList(scope.id, 'departments', () =>
    nationRecordsApi.departments(scope),
  )
  const state = summarizeLists([
    tenures,
    systems,
    cabinets,
    parties,
    elections,
    laws,
    departments,
  ])
  if (state.isLoading) return <LoadingState label="나라 살림을 들여다보고 있어요" />

  const isModern = !scope.isHistorical
  const sortedTenures = sortByDate(tenures.items, tenureStart, isModern)
  const leaders = sortedTenures.filter((tenure) => tenureGroup(tenure) === 'leader')
  const officers = sortedTenures.filter((tenure) => tenureGroup(tenure) === 'office')
  const edit = (kind: NationRecordKind, saved: NationRecordDraft | null) => () =>
    setEditing({ kind, saved })

  const systemPeek = (system: PoliticalSystem): Peek => ({
    title: system.name,
    facts: [
      { label: '언제', value: systemSpan(system) },
      { label: '나라', value: eraNation(system, isModern) },
      { label: '다스리는 법', value: GOVERNMENT_FORMS[system.governmentForm ?? ''] },
      { label: '나라의 짜임', value: STATE_STRUCTURES[system.stateStructure ?? ''] },
      { label: '국가 원수', value: system.headOfStatePosition?.title },
      { label: '정부 수반', value: system.headOfGovernmentPosition?.title },
      { label: '의회', value: LEGISLATURES[system.legislatureType ?? ''] },
      {
        label: system.legislatureType === 'BICAMERAL' ? '하원' : '의회 이름',
        value: seatsText(system.lowerHouseName, system.lowerHouseSeats),
      },
      { label: '상원', value: seatsText(system.upperHouseName, system.upperHouseSeats) },
      { label: '정당', value: PARTY_SYSTEMS[system.partySystem ?? ''] },
      { label: '전쟁을 정함', value: WAR_POWERS[system.warPowerAuthority ?? ''] },
    ],
    stories: [
      { title: '이야기', content: system.notes },
      { title: '전쟁과 군대', content: system.warPowerNotes },
    ],
    onEdit: edit('system', systemDraft(system)),
  })
  const partyPeek = (party: NationParty): Peek => ({
    title: party.name,
    facts: [
      { label: '원어 이름', value: joinDots(party.localName, party.shortName) },
      { label: '언제', value: spanText(partyFounded(party), partyDissolved(party)) },
      { label: '나라', value: eraNation(party, isModern) },
      { label: '어느 쪽', value: PARTY_POSITIONS[party.position ?? ''] },
      { label: '내세운 것', value: party.ideology },
    ],
    stories: [{ title: '이야기', content: party.description }],
    more: (leave) => (
      <>
        <PartyElections partyId={party.id} />
        <RecordEvents path="/political-parties" id={party.id} leave={leave} />
      </>
    ),
    onEdit: edit('party', partyDraft(party)),
  })
  const electionPeek = (election: NationElection): Peek => ({
    title: election.name,
    facts: [
      { label: '투표한 날', value: dateText(isoParts(election.pollDate)) },
      { label: '나라', value: eraNation(election, isModern) },
      { label: '갈래', value: ELECTION_TYPES[election.electionType] },
      {
        label: '투표율',
        value: election.voterTurnoutPercent ? `${election.voterTurnoutPercent}%` : null,
      },
      {
        label: '뽑은 자리',
        value: election.totalSeats ? `${election.totalSeats.toLocaleString()}석` : null,
      },
    ],
    stories: [{ title: '이야기', content: election.description }],
    more: (leave) => (
      <ElectionResults
        electionId={election.id}
        electionType={election.electionType}
        onWrite={(edit) => leave(() => setVote({ election, edit }))()}
      />
    ),
    onEdit: edit('election', electionDraft(election)),
    links: election.eventId
      ? [
          {
            key: election.eventId,
            icon: 'book-outline',
            title: '사건으로 보기',
            meta: '앞뒤로 무슨 일이 있었는지',
            onPress: () => nav.toEventDetail(election.eventId!),
          },
        ]
      : [],
  })
  const cabinetPeek = (cabinet: NationCabinet, title: string): Peek => ({
    title,
    facts: [{ label: '나라', value: eraNation(cabinet, isModern) }],
    stories: [{ title: '이야기', content: cabinet.description }],
    more: (leave) => (
      <CabinetMembers
        cabinetId={cabinet.id}
        head={cabinet.headTenure}
        leave={leave}
        onParty={(saved, taken) =>
          leave(() => setAlly({ cabinetId: cabinet.id, saved, taken }))()
        }
        onPick={leave(() => setStaffing(cabinet))}
      />
    ),
    onEdit: () => setRenaming({ cabinet, title }),
  })
  const lawPeek = (law: NationLaw): Peek => ({
    title: law.name,
    facts: [
      { label: '갈래', value: law.lawType?.name },
      { label: '시행', value: dateText(isoParts(law.startDate)) },
      { label: '폐지', value: dateText(isoParts(law.endDate)) },
      { label: '나라', value: eraNation(law, isModern) },
      { label: '조항', value: law.articleNumber ? `제${law.articleNumber}조` : null },
    ],
    stories: [
      { title: '무엇을 정했나', content: law.summary },
      { title: '덧붙임', content: law.note },
    ],
    onEdit: edit('law', lawDraft(law)),
  })

  const isBlank =
    !state.isError &&
    [tenures, systems, cabinets, parties, elections, laws, departments].every(
      (list) => list.items.length === 0,
    )
  const tiles: AddTile[] = [
    ...(leaders.length === 0 && !isBlank && !tenures.isError
      ? [
          {
            key: 'leader',
            icon: 'ribbon-outline' as const,
            label: '지도자 적기',
            hint: '임금이나 대통령, 총리',
            onPress: () => setAddingLeader(true),
          },
        ]
      : []),
    ...(systems.items.length === 0 && !systems.isError
      ? [
          {
            key: 'system',
            icon: 'library-outline' as const,
            label: '나라의 틀 적기',
            hint: '대통령제나 입헌군주제',
            onPress: edit('system', null),
          },
        ]
      : []),
    ...(elections.items.length === 0 && !elections.isError
      ? [
          {
            key: 'election',
            icon: 'checkbox-outline' as const,
            label: '선거 적기',
            hint: '언제 무엇을 뽑았는지',
            onPress: edit('election', null),
          },
        ]
      : []),
    ...(parties.items.length === 0 && !parties.isError
      ? [
          {
            key: 'party',
            icon: 'megaphone-outline' as const,
            label: '정당 적기',
            hint: '누가 모여 무엇을 내세웠는지',
            onPress: edit('party', null),
          },
        ]
      : []),
    ...(laws.items.length === 0 && !laws.isError
      ? [
          {
            key: 'law',
            icon: 'reader-outline' as const,
            label: '법령 적기',
            hint: '헌법이나 법전, 칙령',
            onPress: edit('law', null),
          },
        ]
      : []),
    ...(departments.items.length === 0 && !departments.isError
      ? [
          {
            key: 'department',
            icon: 'business-outline' as const,
            label: '기관 적기',
            hint: '부처나 관청',
            onPress: edit('department', null),
          },
        ]
      : []),
  ]

  return (
    <>
      {state.isError ? <ErrorState error={state.error} onRetry={state.retry} /> : null}
      {isBlank ? (
        <EmptyState
          title={`${nationName}, 누가 이끌었을까요?`}
          description="임금이나 대통령, 총리를 적으면 차례로 늘어놓아 드려요."
          actionLabel="지도자 적기"
          onAction={() => setAddingLeader(true)}
        />
      ) : null}
      <NationSection
        icon="ribbon-outline"
        title="이끈 사람"
        rows={leaders.map((tenure) => tenureRow(tenure, isModern))}
        addLabel="지도자 추가"
        onAdd={() => setAddingLeader(true)}
      />
      <NationSection
        icon="library-outline"
        title="나라의 틀"
        addLabel="나라의 틀 추가"
        onAdd={edit('system', null)}
        rows={sortByDate(
          systems.items,
          systemStart,
          isModern,
        ).map((system) => ({
          key: system.id,
          title: system.name,
          meta: joinDots(
            systemSpan(system),
            GOVERNMENT_FORMS[system.governmentForm ?? ''],
            LEGISLATURES[system.legislatureType ?? ''],
          ),
          detail: system.notes,
          onPress: () => setPeek(systemPeek(system)),
        }))}
      />
      <NationSection
        icon="people-circle-outline"
        title="내각"
        rows={sortByDate(
          cabinets.items,
          (cabinet) => cabinet.headTenure && tenureStart(cabinet.headTenure),
          isModern,
        ).map((cabinet) => {
          const head = cabinet.headTenure
          const personName = head?.person ? formatPersonDisplayName(head.person) : null
          const title = cabinet.name ?? `${personName ?? '이름 없는'} 내각`
          return {
            key: cabinet.id,
            title,
            meta: joinDots(personName, head && spanText(tenureStart(head), tenureEnd(head))),
            detail: eraNation(cabinet, isModern),
            leading: (
              <AvatarThumb
                uri={head?.person?.profileImageUrl}
                name={personName ?? '내각'}
                size={44}
              />
            ),
            onPress: () => setPeek(cabinetPeek(cabinet, title)),
          }
        })}
      />
      <NationSection
        icon="megaphone-outline"
        title="정당"
        addLabel="정당 추가"
        onAdd={edit('party', null)}
        rows={sortByDate(parties.items, partyFounded, isModern).map((party) => ({
          key: party.id,
          title: party.name,
          meta: joinDots(
            spanText(partyFounded(party), partyDissolved(party)),
            PARTY_POSITIONS[party.position ?? ''],
          ),
          detail: joinDots(party.ideology, eraNation(party, isModern)),
          leading: party.brandColor ? (
            <View style={[styles.partyMark, { backgroundColor: colors.bg.subtle }]}>
              <View style={[styles.partyDot, { backgroundColor: party.brandColor }]} />
            </View>
          ) : undefined,
          onPress: () => setPeek(partyPeek(party)),
        }))}
      />
      <NationSection
        icon="checkbox-outline"
        title="선거"
        addLabel="선거 추가"
        onAdd={edit('election', null)}
        rows={sortByDate(
          elections.items,
          (election) => isoParts(election.pollDate),
          isModern,
        ).map((election) => ({
          key: election.id,
          title: election.name,
          meta: joinDots(
            dateText(isoParts(election.pollDate)),
            election.voterTurnoutPercent ? `투표율 ${election.voterTurnoutPercent}%` : null,
          ),
          detail: election.description,
          onPress: () => setPeek(electionPeek(election)),
        }))}
      />
      <NationSection
        icon="reader-outline"
        title="법령"
        addLabel="법령 추가"
        onAdd={edit('law', null)}
        rows={sortByDate(laws.items, (law) => isoParts(law.startDate), isModern).map(
          (law) => ({
            key: law.id,
            title: law.name,
            meta: joinDots(
              law.lawType?.name,
              spanText(isoParts(law.startDate), isoParts(law.endDate)),
            ),
            detail: law.summary,
            onPress: () => setPeek(lawPeek(law)),
          }),
        )}
      />
      <NationSection
        icon="business-outline"
        title="기관"
        addLabel="기관 추가"
        onAdd={edit('department', null)}
        rows={departments.items.map((department) => ({
          key: department.id,
          title: department.name,
          meta: joinDots(
            department.category?.name ?? DEPARTMENT_KINDS[department.kind],
            spanText(department.established, department.abolished),
          ),
          detail: joinDots(department.nameLocal, eraNation(department, isModern)),
          onPress: () =>
            setPeek({
              title: department.name,
              facts: [
                { label: '원어 이름', value: department.nameLocal },
                { label: '갈래', value: DEPARTMENT_KINDS[department.kind] },
                { label: '맡은 일', value: department.category?.name },
                {
                  label: '언제',
                  value: spanText(department.established, department.abolished),
                },
                { label: '나라', value: eraNation(department, isModern) },
              ],
              stories: [{ title: '이야기', content: department.description }],
              more: (leave) => (
                <RecordEvents
                  path="/administration-departments"
                  id={department.id}
                  leave={leave}
                />
              ),
              links: tenures.items
                .filter(
                  (tenure) =>
                    tenure.person && tenure.administrationDepartment?.id === department.id,
                )
                .map((tenure) => {
                  const row = tenureRow(tenure, false)
                  return {
                    key: row.key,
                    icon: 'person-outline',
                    title: row.title,
                    meta: row.meta ?? '',
                    onPress: row.onPress,
                  }
                }),
              onEdit: edit('department', departmentDraft(department)),
            }),
        }))}
      />
      <NationSection
        icon="briefcase-outline"
        title="나랏일을 맡은 사람"
        addLabel="맡은 사람 추가"
        onAdd={() => setAddingLeader(true)}
        rows={officers.map((tenure) => tenureRow(tenure, isModern))}
      />
      <AddTiles tiles={tiles.slice(0, 3)} />
      <AddTiles tiles={tiles.slice(3)} />

      {peek ? <RecordPeek peek={peek} onClose={() => setPeek(null)} /> : null}
      {editing ? (
        <NationRecordSheet scope={scope} {...editing} onClose={() => setEditing(null)} />
      ) : null}
      {staffing ? (
        <CabinetMemberPicker cabinet={staffing} onClose={() => setStaffing(null)} />
      ) : null}
      {renaming ? <CabinetSheet {...renaming} onClose={() => setRenaming(null)} /> : null}
      {ally ? (
        <CabinetPartySheet
          {...ally}
          parties={parties.items}
          onClose={() => setAlly(null)}
        />
      ) : null}
      {vote?.edit.what === 'party' ? (
        <PartyResultSheet
          election={vote.election}
          takenIds={vote.edit.takenIds}
          saved={vote.edit.saved}
          parties={parties.items}
          onClose={closeVote}
        />
      ) : null}
      {vote?.edit.what === 'person' ? (
        <CandidateSheet
          election={vote.election}
          takenIds={vote.edit.takenIds}
          saved={vote.edit.saved}
          parties={parties.items}
          persons={persons}
          onClose={closeVote}
        />
      ) : null}
      {vote?.edit.what === 'ballot' ? (
        <BallotSheet
          election={vote.election}
          order={vote.edit.order}
          saved={vote.edit.saved}
          onClose={closeVote}
        />
      ) : null}
      {vote?.edit.what === 'alliance' ? (
        <AllianceSheet
          election={vote.election}
          results={vote.edit.results}
          alliances={vote.edit.alliances}
          saved={vote.edit.saved}
          onClose={closeVote}
        />
      ) : null}
      {addingLeader ? (
        <TenureAdder
          nation={{ id: scope.id, isHistorical: scope.isHistorical, name: nationName }}
          persons={persons}
          onClose={() => setAddingLeader(false)}
        />
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  partyMark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partyDot: { width: 18, height: 18, borderRadius: 9 },
})
