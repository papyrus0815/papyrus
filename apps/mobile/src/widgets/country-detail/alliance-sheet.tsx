import React, { useState } from 'react'
import { Text } from 'react-native'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type { ElectionDetail, NationElection } from '@/src/shared/api/nation-records.types'
import { keepWords, preserveRichHtmlIfUnchanged, stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { ChoiceChip, LineField } from '@/src/shared/ui/form-fields'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'

export type Alliance = ElectionDetail['alliances'][number]

/** 선거에서 여러 정당이 손잡은 연합 */
export function AllianceSheet({
  election,
  results,
  alliances,
  saved,
  onClose,
}: {
  election: NationElection
  results: ElectionDetail['partyResults']
  alliances: readonly Alliance[]
  saved: Alliance | null
  onClose: () => void
}) {
  const { colors } = useTheme()
  const [name, setName] = useState(saved?.name ?? '')
  const firstNotes = stripHtmlToPlain(saved?.notes)
  const [notes, setNotes] = useState(firstNotes)
  const [firstIds] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        saved
          ? results.flatMap((row) =>
              row.party && row.allianceId === saved.id ? [row.party.id] : [],
            )
          : [],
      ),
  )
  const [ids, setIds] = useState(firstIds)
  const typed = name.trim()
  const isTaken = alliances.some((item) => item.id !== saved?.id && item.name === typed)
  // 한 정당은 한 연합에만 든다 — 다른 곳에 있던 정당을 고르면 옮겨 온다고 미리 알린다
  const moving = results.flatMap((row) => {
    const from = alliances.find((item) => item.id === row.allianceId)
    return row.party && ids.has(row.party.id) && from && from.id !== saved?.id
      ? [`${row.party.name}은(는) ‘${from.name}’에서 옮겨 와요.`]
      : []
  })
  const toggle = (id: string) =>
    setIds((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <RecordSheet
      title={saved ? `${saved.name} 고치기` : '연합 적기'}
      savedName={saved?.name ?? null}
      removeNote="정당이 얻은 자리와 표는 그대로 남아요."
      incomplete={!typed || ids.size === 0}
      problem={isTaken ? '이 선거에 같은 이름의 연합이 이미 있어요.' : null}
      onSave={() =>
        nationRecordsApi.writeAlliance(election.id, saved?.id ?? null, {
          ...(typed === saved?.name ? {} : { name: typed }),
          ...(ids === firstIds ? {} : { memberPartyIds: [...ids] }),
          ...(notes.trim() === firstNotes
            ? {}
            : { notes: preserveRichHtmlIfUnchanged(saved?.notes, notes) }),
        })
      }
      onRemove={async () => saved && nationRecordsApi.removeAlliance(election.id, saved.id)}
      onClose={onClose}
    >
      <LineField
        first
        label="연합 이름"
        value={name}
        onChangeText={setName}
        maxLength={200}
        placeholder="예: 뷜로 블록"
      />
      <SheetGroup label="누가 손잡았나요">
        {results.map(({ party }) =>
          party ? (
            <ChoiceChip
              key={party.id}
              label={party.name}
              selected={ids.has(party.id)}
              onPress={() => toggle(party.id)}
            />
          ) : null,
        )}
      </SheetGroup>
      {moving.map((line) => (
        <Text key={line} style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords(line)}
        </Text>
      ))}
      <LineField
        first
        label="왜 손잡았나요"
        value={notes}
        onChangeText={setNotes}
        placeholder="무엇을 이루려고 뭉쳤는지"
      />
    </RecordSheet>
  )
}
