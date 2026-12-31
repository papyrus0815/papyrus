import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { SuggestedEventPhase } from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem } from '@/src/shared/api/types'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import {
  findOverlap,
  formatPhasePeriod,
  insertPhase,
  sortPhases,
  toPhaseInput,
} from './phase.lib'

interface PhasePick extends AiPick {
  phase: SuggestedEventPhase
}

/** 긴 사건을 AI가 몇 국면으로 나눠 보여 주고, 고른 것만 담는다 */
export function PhaseFinder({
  event,
  onClose,
}: {
  event: EventItem
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const current = sortPhases(event.phases ?? [])
  const hasPhases = current.length > 0

  return (
    <AiPicksSheet<PhasePick>
      title="AI가 나눠 본 국면"
      waiting="흐름을 읽고 장을 나누고 있어요"
      emptyText={
        hasPhases
          ? '더 나눌 곳을 찾지 못했어요. 지금 나눈 그대로 좋아 보여요.'
          : '나눌 만한 흐름을 찾지 못했어요. 개요나 하위 사건을 조금 더 적고 다시 해 보세요.'
      }
      confirmTitle={(count) => `국면 ${count}개를 담을까요?`}
      load={async () => {
        const answer = await aiApi.suggestPhases({
          eventId: event.id,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice,
          picks: answer.suggestedPhases.map((phase, index): PhasePick => {
            const overlap = findOverlap(current, phase)
            return {
              key: `${index}-${phase.title}`,
              group: hasPhases
                ? '겹치는 것은 빼 두었어요. 지금 있는 국면은 그대로 남아요'
                : '날짜와 이름은 담은 뒤에도 고칠 수 있어요',
              title: phase.title,
              unpicked: overlap !== null,
              detail: [
                formatPhasePeriod(phase),
                overlap ? `지금 있는 ‘${overlap.title}’와 때가 겹쳐요` : null,
                phase.description,
              ]
                .filter(Boolean)
                .join('\n'),
              phase,
            }
          }),
        }
      }}
      apply={async (picks) => {
        // 목록째 보내므로 그사이 바뀐 국면을 지우지 않게 새로 읽는다
        const latest = await eventsApi.getById(event.id)
        const phases = picks.reduce(
          (list, pick) => insertPhase(list, pick.phase),
          sortPhases(latest.phases ?? []).map(toPhaseInput),
        )
        await eventsApi.syncPhases(event.id, phases)
        await queryClient.invalidateQueries({ queryKey: qk.events.detail(event.id) })
        return []
      }}
      onClose={onClose}
    />
  )
}
