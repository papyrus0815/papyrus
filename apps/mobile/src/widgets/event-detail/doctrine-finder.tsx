import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { DoctrineField } from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import { DOCTRINE_FIELDS } from './participants.lib'

interface DoctrinePick extends AiPick {
  sideId: string
  field: DoctrineField
  text: string
}

/** 진영마다 무엇을 노리고 어떻게 싸웠는지 AI가 쓰고, 고른 것만 담는다 */
export function DoctrineFinder({
  eventId,
  onClose,
}: {
  eventId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  return (
    <AiPicksSheet<DoctrinePick>
      title="AI가 쓴 목표와 전략"
      waiting="양쪽 작전실을 들여다보고 있어요"
      emptyText="더 쓸 것이 없어요. 이미 꼼꼼히 적어 두셨네요."
      confirmTitle={(count) => `${count}개를 진영에 담을까요?`}
      load={async () => {
        const answer = await aiApi.suggestDoctrine({
          eventId,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice,
          picks: answer.sides.flatMap((side) =>
            DOCTRINE_FIELDS.flatMap(({ field, label }): DoctrinePick[] => {
              const text = side[field]
              if (!text || side.alreadyFilledFields.includes(field)) return []
              return [
                {
                  key: `${side.sideId}-${field}`,
                  group: side.sideName,
                  title: label,
                  confirmLabel: `${side.sideName} · ${label}`,
                  detail: text,
                  sideId: side.sideId,
                  field,
                  text,
                },
              ]
            }),
          ),
        }
      }}
      apply={async (picks) => {
        const latest = await eventsApi.getById(eventId)
        const sides = [...(latest.sides ?? [])].sort(
          (left, right) => left.sortOrder - right.sortOrder,
        )
        const missed = picks
          .filter((pick) => !sides.some((side) => side.id === pick.sideId))
          .map((pick) => pick.confirmLabel ?? pick.title)
        // 보내지 않은 칸은 그대로 남고, 그사이 직접 적은 칸은 덮지 않는다
        await eventsApi.syncSides(
          eventId,
          sides.map((side) => ({
            id: side.id,
            name: side.name,
            ...Object.fromEntries(
              picks
                .filter((pick) => pick.sideId === side.id && !side[pick.field]?.trim())
                .map((pick) => [pick.field, pick.text]),
            ),
          })),
        )
        await queryClient.invalidateQueries({ queryKey: qk.events.detail(eventId) })
        return missed
      }}
      onClose={onClose}
    />
  )
}
