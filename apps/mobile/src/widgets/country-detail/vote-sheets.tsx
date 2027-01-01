import React, { useRef, useState } from 'react'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  ElectionDetail,
  NationElection,
  NationParty,
} from '@/src/shared/api/nation-records.types'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, DashedSlot, LineField } from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { PickRow } from '@/src/shared/ui/pick-row'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { numberProblem, readNumber } from './figure-sheets'
import { type NationPerson, PersonFinder } from './person-finder'

export type Candidacy = ElectionDetail['candidacies'][number]
export type BallotOption = ElectionDetail['ballotOptions'][number]

const textOf = (value: string | number | null | undefined) =>
  value == null ? '' : String(Number(value))

function ShareLine({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <LineField
      first
      label="득표율(%)"
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      placeholder="예: 48.3"
    />
  )
}

/** 선거에 나온 사람과 그 사람이 얻은 표 */
export function CandidateSheet({
  election,
  parties,
  persons,
  takenIds,
  saved,
  onClose,
}: {
  election: NationElection
  parties: readonly NationParty[]
  /** 찾기 전에 보여 줄 이 나라 사람들 */
  persons: readonly NationPerson[]
  /** 이미 후보로 적은 사람 */
  takenIds: ReadonlySet<string>
  saved: Candidacy | null
  onClose: () => void
}) {
  const [person, setPerson] = useState<Candidacy['person'] | NationPerson>(
    saved?.person ?? null,
  )
  const [party, setParty] = useState(saved?.party ?? null)
  const [firstShare] = useState(() => textOf(saved?.result?.voteSharePercent))
  const [share, setShare] = useState(firstShare)
  const firstWon = saved?.result ? Boolean(saved.result.elected) : null
  const [won, setWon] = useState<boolean | null>(firstWon)
  const [picking, setPicking] = useState<'person' | 'party' | null>(null)
  // 후보는 올라갔는데 표를 적다 끊겼을 때, 다시 눌러도 후보가 둘이 되지 않게 한다
  const createdRef = useRef<string | null>(null)
  const name = person ? formatPersonDisplayName(person) : '이름 모를 후보'

  const save = async () => {
    const isPartySame = (party?.id ?? null) === (saved?.party?.id ?? null)
    const body = {
      ...(saved ? {} : { personId: person!.id }),
      ...(saved && isPartySame
        ? {}
        : {
            partyId: party?.id ?? null,
            nominationType: party ? 'PARTY_NOMINATION' : 'INDEPENDENT',
          }),
    }
    const knownId = saved?.id ?? createdRef.current
    if (!saved || !isPartySame) {
      const row = await nationRecordsApi.writeVote(election.id, 'candidacies', knownId, body)
      createdRef.current = knownId ?? row.id
    }
    const result = {
      ...(share === firstShare
        ? {}
        : { voteSharePercent: readNumber(share)?.toString() ?? null }),
      ...(won === firstWon || won === null ? {} : { elected: won }),
    }
    if (Object.keys(result).length > 0)
      await nationRecordsApi.writeVoteResult(
        election.id,
        'candidacies',
        (knownId ?? createdRef.current)!,
        result,
      )
  }

  return (
    <RecordSheet
      title={saved ? '후보 고치기' : '후보 적기'}
      savedName={saved ? name : null}
      incomplete={!saved && !person}
      problem={
        (!saved && person && takenIds.has(person.id)
          ? '이미 후보로 적은 사람이에요. 그 줄을 눌러 고쳐 주세요.'
          : null) ?? numberProblem('득표율', share, { max: 100 })
      }
      onSave={save}
      onRemove={async () =>
        saved && nationRecordsApi.removeVote(election.id, 'candidacies', saved.id)
      }
      onClose={onClose}
    >
      {saved ? (
        <SheetSubject
          mark={<AvatarThumb uri={person?.profileImageUrl} name={name} size={44} />}
          title={name}
          detail={election.name}
        />
      ) : person ? (
        <PickRow
          mark={<AvatarThumb uri={person.profileImageUrl} name={name} size={44} />}
          label="후보"
          value={name}
          onPress={() => setPicking('person')}
        />
      ) : (
        <DashedSlot
          icon="person-add-outline"
          label="누가 나왔나요"
          hint="후보로 나온 사람을 골라요"
          onPress={() => setPicking('person')}
        />
      )}
      {party ? (
        <PickRow
          mark={<RowIcon name="megaphone-outline" />}
          label="정당"
          value={party.name}
          onPress={() => setPicking('party')}
        />
      ) : parties.length > 0 ? (
        <DashedSlot
          icon="megaphone-outline"
          label="어느 정당인가요"
          hint="정당 없이 나왔다면 비워 두세요"
          onPress={() => setPicking('party')}
        />
      ) : null}
      <ShareLine value={share} onChange={setShare} />
      <SheetGroup label="뽑혔나요">
        <ChoiceChip label="당선" selected={won === true} onPress={() => setWon(true)} />
        <ChoiceChip label="낙선" selected={won === false} onPress={() => setWon(false)} />
      </SheetGroup>
      <PersonFinder
        visible={picking === 'person'}
        title="누가 나왔나요?"
        heading="이 나라 사람"
        persons={persons}
        onPick={(next) => {
          setPerson(next)
          setPicking(null)
        }}
        onClose={() => setPicking(null)}
      />
      <EntityPickerModal
        visible={picking === 'party'}
        title="어느 정당인가요?"
        placeholder="정당 이름으로 찾기"
        selectedId={party?.id}
        options={parties.map((item) => ({
          id: item.id,
          label: item.name,
          leading: <RowIcon name="megaphone-outline" />,
        }))}
        onSelect={(option) => setParty(option && { id: option.id, name: option.label })}
        onClose={() => setPicking(null)}
      />
    </RecordSheet>
  )
}

/** 국민투표에서 고를 수 있던 답과 그 답이 얻은 표 */
export function BallotSheet({
  election,
  order,
  saved,
  onClose,
}: {
  election: NationElection
  /** 새 답이 놓일 차례 */
  order: number
  saved: BallotOption | null
  onClose: () => void
}) {
  const [label, setLabel] = useState(saved?.label ?? '')
  const [firstShare] = useState(() => textOf(saved?.result?.voteSharePercent))
  const [share, setShare] = useState(firstShare)
  const createdRef = useRef<string | null>(null)
  const name = label.trim()

  const save = async () => {
    const knownId = saved?.id ?? createdRef.current
    if (name !== saved?.label) {
      const row = await nationRecordsApi.writeVote(election.id, 'ballot-options', knownId, {
        label: name,
        ...(knownId ? {} : { sortOrder: order }),
      })
      createdRef.current = knownId ?? row.id
    }
    if (share !== firstShare)
      await nationRecordsApi.writeVoteResult(
        election.id,
        'ballot-options',
        (knownId ?? createdRef.current)!,
        { voteSharePercent: readNumber(share)?.toString() ?? null },
      )
  }

  return (
    <RecordSheet
      title={saved ? '답 고치기' : '답 적기'}
      savedName={saved ? saved.label : null}
      incomplete={!name}
      problem={numberProblem('득표율', share, { max: 100 })}
      onSave={save}
      onRemove={async () =>
        saved && nationRecordsApi.removeVote(election.id, 'ballot-options', saved.id)
      }
      onClose={onClose}
    >
      <LineField
        first
        label="고를 수 있던 답"
        value={label}
        onChangeText={setLabel}
        placeholder="예: 찬성"
      />
      <ShareLine value={share} onChange={setShare} />
    </RecordSheet>
  )
}
