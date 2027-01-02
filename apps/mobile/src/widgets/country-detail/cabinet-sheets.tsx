import React, { useState } from 'react'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  CabinetOverview,
  NationCabinet,
  NationParty,
} from '@/src/shared/api/nation-records.types'
import { preserveRichHtmlIfUnchanged, stripHtmlToPlain } from '@/src/shared/lib/text'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, DashedSlot, LineField } from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { PickRow } from '@/src/shared/ui/pick-row'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { CABINET_PARTY_ROLES } from './nation.lib'

export type CabinetParty = CabinetOverview['politicalParties'][number]

/** 내각의 이름과 이야기 */
export function CabinetSheet({
  cabinet,
  title,
  onClose,
}: {
  cabinet: NationCabinet
  /** 이름이 없을 때 대신 보여 주던 이름 */
  title: string
  onClose: () => void
}) {
  const firstName = cabinet.name ?? ''
  const firstStory = stripHtmlToPlain(cabinet.description)
  const [name, setName] = useState(firstName)
  const [story, setStory] = useState(firstStory)
  return (
    <RecordSheet
      title="내각 고치기"
      savedName={title}
      incomplete={false}
      problem={null}
      onSave={() =>
        nationRecordsApi.writeCabinet(cabinet.id, {
          ...(name.trim() === firstName ? {} : { name: name.trim() || null }),
          ...(story.trim() === firstStory
            ? {}
            : { description: preserveRichHtmlIfUnchanged(cabinet.description, story) }),
        })
      }
      onClose={onClose}
    >
      <LineField
        first
        label="내각 이름"
        value={name}
        onChangeText={setName}
        maxLength={100}
        placeholder={title}
      />
      <LineField
        first
        label="이야기"
        value={story}
        onChangeText={setStory}
        placeholder="어떻게 꾸려져 무엇을 했는지"
      />
    </RecordSheet>
  )
}

/** 내각을 함께 꾸린 정당 하나 */
export function CabinetPartySheet({
  cabinetId,
  parties,
  taken,
  saved,
  onClose,
}: {
  cabinetId: string
  parties: readonly NationParty[]
  /** 이미 적힌 정당들 */
  taken: readonly CabinetParty[]
  saved: CabinetParty | null
  onClose: () => void
}) {
  const [party, setParty] = useState<{ id: string; name: string } | null>(
    saved?.party ?? null,
  )
  const [role, setRole] = useState(
    saved?.role ?? (taken.some((item) => item.role === 'LEADING') ? 'COALITION_PARTNER' : 'LEADING'),
  )
  const [picking, setPicking] = useState(false)
  const takenIds = new Set(taken.map((item) => item.party?.id))
  const left = parties.filter((item) => !takenIds.has(item.id))
  return (
    <RecordSheet
      title={saved ? '정당 고치기' : '함께한 정당 적기'}
      savedName={saved ? (party?.name ?? '이 정당') : null}
      incomplete={!party}
      problem={null}
      onSave={() =>
        nationRecordsApi.writeCabinetParty(cabinetId, saved?.id ?? null, {
          ...(saved ? {} : { partyId: party!.id }),
          role,
        })
      }
      onRemove={async () => saved && nationRecordsApi.removeCabinetParty(cabinetId, saved.id)}
      onClose={onClose}
    >
      {party && saved ? (
        <SheetSubject mark={<RowIcon name="megaphone-outline" />} title={party.name} />
      ) : party ? (
        <PickRow
          mark={<RowIcon name="megaphone-outline" />}
          label="정당"
          value={party.name}
          onPress={() => setPicking(true)}
        />
      ) : (
        <DashedSlot
          icon="megaphone-outline"
          label="어느 정당인가요"
          hint={
            left.length > 0
              ? undefined
              : '고를 정당이 없어요. 정치 탭에서 정당부터 적어 주세요'
          }
          disabled={left.length === 0}
          onPress={() => setPicking(true)}
        />
      )}
      <SheetGroup label="무슨 몫을 했나요">
        {CABINET_PARTY_ROLES.map((item) => (
          <ChoiceChip
            key={item.key}
            label={item.label}
            selected={role === item.key}
            onPress={() => setRole(item.key)}
          />
        ))}
      </SheetGroup>
      <EntityPickerModal
        visible={picking}
        title="어느 정당인가요?"
        allowClear={false}
        placeholder="정당 이름으로 찾기"
        selectedId={party?.id}
        options={left.map((item) => ({
          id: item.id,
          label: item.name,
          leading: <RowIcon name="megaphone-outline" />,
        }))}
        onSelect={(option) => option && setParty({ id: option.id, name: option.label })}
        onClose={() => setPicking(false)}
      />
    </RecordSheet>
  )
}
