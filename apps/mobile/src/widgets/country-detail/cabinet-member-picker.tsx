import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { nationRecordsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { NationCabinet, NationTenure } from '@/src/shared/api/nation-records.types'
import { haptics } from '@/src/shared/lib/haptics'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { showDialog } from '@/src/shared/ui/dialog'
import { PersonPickModal } from '@/src/shared/ui/person-pick-modal'
import { tenureTitle } from '@/src/widgets/person-detail/tenure.lib'
import { joinDots, spanText, tenureEnd, tenureStart } from './nation.lib'

const nameOf = (tenure: NationTenure) =>
  tenure.person ? formatPersonDisplayName(tenure.person) : '이름 모를 사람'

/** 그때 자리에 있던 사람 가운데 내각에 든 사람을 고른다. 다시 누르면 명단에서만 빠진다 */
export function CabinetMemberPicker({
  cabinet,
  onClose,
}: {
  cabinet: NationCabinet
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const overview = useQuery({
    queryKey: qk.nationRecords.of(cabinet.id, 'cabinet'),
    queryFn: () => nationRecordsApi.cabinet(cabinet.id),
  })
  const suggested = useQuery({
    queryKey: qk.nationRecords.of(cabinet.id, 'cabinet-suggested'),
    queryFn: () => nationRecordsApi.suggestedMembers(cabinet.id),
  })
  // 고를 때마다 줄이 움직이지 않게 처음 받은 차례를 지킨다
  const [order, setOrder] = useState<NationTenure[] | null>(null)
  if (!order && overview.data && suggested.data) {
    const seen = new Set<string>([cabinet.headTenure?.id ?? ''])
    setOrder(
      [...overview.data.memberTenures, ...suggested.data].filter((tenure) => {
        if (!tenure.person || seen.has(tenure.id)) return false
        seen.add(tenure.id)
        return true
      }),
    )
  }
  const memberIds = new Set((overview.data?.memberTenures ?? []).map((tenure) => tenure.id))

  const mutation = useMutation({
    mutationFn: (tenureId: string) =>
      memberIds.has(tenureId)
        ? nationRecordsApi.removeCabinetMember(cabinet.id, tenureId)
        : nationRecordsApi.addCabinetMember(cabinet.id, tenureId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.nationRecords.all })
      haptics.success()
    },
    onError: (err) => {
      haptics.error()
      showDialog('명단을 바꾸지 못했어요', formatErrorMessage(err))
    },
  })

  const wanted = query.trim().toLowerCase()
  const shown = (order ?? []).filter(
    (tenure) =>
      !wanted ||
      nameOf(tenure).toLowerCase().includes(wanted) ||
      tenureTitle(tenure).toLowerCase().includes(wanted),
  )
  const failed = overview.error ?? suggested.error
  return (
    <PersonPickModal
      visible
      title="누가 함께 일했나요?"
      query={query}
      onQuery={setQuery}
      heading={shown.length > 0 ? '그때 자리에 있던 사람' : ''}
      options={shown.map((tenure) => ({
        key: tenure.id,
        // 한 사람이 두 자리를 지냈을 수 있어 자리로 가린다
        personId: tenure.id,
        name: nameOf(tenure),
        imageUrl: tenure.person?.profileImageUrl,
        caption: joinDots(
          tenureTitle(tenure),
          spanText(tenureStart(tenure), tenureEnd(tenure)),
        ),
      }))}
      pickedIds={memberIds}
      loading={!order && !failed}
      emptyHint={
        failed
          ? formatErrorMessage(failed)
          : '이때 자리에 있던 사람이 아직 없어요. ‘나랏일을 맡은 사람’에 먼저 적으면 여기에 나와요.'
      }
      doneLabel={memberIds.size > 0 ? `${memberIds.size}명과 함께했어요` : undefined}
      onPick={(option) => {
        if (!mutation.isPending) mutation.mutate(option.personId)
      }}
      onClose={onClose}
    />
  )
}
