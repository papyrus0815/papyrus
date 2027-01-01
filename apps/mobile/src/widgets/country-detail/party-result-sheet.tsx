import React, { useState } from 'react'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  ElectionDetail,
  NationElection,
  NationParty,
} from '@/src/shared/api/nation-records.types'
import { DashedSlot, LineField } from '@/src/shared/ui/form-fields'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { RowIcon } from '@/src/shared/ui/list-row'
import { PickRow } from '@/src/shared/ui/pick-row'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { numberProblem, readNumber } from './figure-sheets'
import { spanText } from './nation.lib'
import { partyDissolved, partyFounded } from './nation-records'

export type PartyResult = ElectionDetail['partyResults'][number]

const textOf = (value: string | number | null | undefined) =>
  value == null ? '' : String(Number(value))

/** 선거에서 한 정당이 얻은 자리와 표 */
export function PartyResultSheet({
  election,
  parties,
  takenIds,
  saved,
  onClose,
}: {
  election: NationElection
  parties: readonly NationParty[]
  /** 이미 결과를 적은 정당 */
  takenIds: ReadonlySet<string>
  saved: PartyResult | null
  onClose: () => void
}) {
  const [party, setParty] = useState<{ id: string; name: string } | null>(
    saved?.party ? { id: saved.party.id, name: saved.party.name } : null,
  )
  const [firstSeats] = useState(() => textOf(saved?.seatsWon))
  const [firstShare] = useState(() => textOf(saved?.voteSharePercent))
  const [seats, setSeats] = useState(firstSeats)
  const [share, setShare] = useState(firstShare)
  const [picking, setPicking] = useState(false)
  const left = parties.filter((item) => !takenIds.has(item.id))
  const problem =
    numberProblem('얻은 자리', seats, {
      whole: true,
      max: election.totalSeats ?? undefined,
    }) ?? numberProblem('득표율', share, { max: 100 })

  return (
    <RecordSheet
      title={saved ? `${party?.name ?? '정당'} 결과 고치기` : '정당 결과 적기'}
      savedName={saved ? `${party?.name ?? '정당'}의 결과` : null}
      incomplete={!party || (!seats.trim() && !share.trim())}
      problem={problem}
      onSave={() =>
        nationRecordsApi.writePartyResult(election.id, party!.id, {
          ...(seats === firstSeats ? {} : { seatsWon: readNumber(seats) }),
          ...(share === firstShare
            ? {}
            : { voteSharePercent: readNumber(share)?.toString() ?? null }),
        })
      }
      onRemove={async () =>
        party && nationRecordsApi.removePartyResult(election.id, party.id)
      }
      onClose={onClose}
    >
      {saved ? null : party ? (
        <PickRow
          mark={<RowIcon name="megaphone-outline" />}
          label="정당"
          value={party.name}
          onPress={() => setPicking(true)}
        />
      ) : (
        <DashedSlot
          icon="megaphone-outline"
          label="정당"
          hint={
            left.length > 0
              ? '어느 정당이 얻은 결과인가요'
              : '고를 정당이 없어요. 정치 탭에서 정당부터 적어 주세요'
          }
          disabled={left.length === 0}
          onPress={() => setPicking(true)}
        />
      )}
      <LineField
        first
        label={election.totalSeats ? `얻은 자리(모두 ${election.totalSeats}석)` : '얻은 자리'}
        value={seats}
        onChangeText={setSeats}
        keyboardType="number-pad"
        placeholder="예: 105"
      />
      <LineField
        first
        label="득표율(%)"
        value={share}
        onChangeText={setShare}
        keyboardType="decimal-pad"
        placeholder="예: 19.4"
      />
      <EntityPickerModal
        visible={picking}
        title="어느 정당인가요?"
        allowClear={false}
        placeholder="정당 이름으로 찾기"
        selectedId={party?.id}
        options={left.map((item) => ({
          id: item.id,
          label: item.name,
          subtitle: spanText(partyFounded(item), partyDissolved(item)) ?? undefined,
          leading: <RowIcon name="megaphone-outline" />,
        }))}
        onSelect={(option) => option && setParty({ id: option.id, name: option.label })}
        onClose={() => setPicking(false)}
      />
    </RecordSheet>
  )
}
