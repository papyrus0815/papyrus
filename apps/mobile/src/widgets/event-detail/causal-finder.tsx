import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EventCausalSuggestion } from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem } from '@/src/shared/api/types'
import { nav } from '@/src/shared/lib/nav'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import { describeRelation } from './relation.lib'

interface CausalPick extends AiPick {
  targetId: string | null
  suggestion: EventCausalSuggestion
}

const formatYear = (year: number | null) =>
  year === null ? null : year < 0 ? `기원전 ${-year}년` : `${year}년`

/** 이 사건의 원인과 결과가 된 사건을 AI로 찾아 잇는다 */
export function CausalFinder({
  event,
  onClose,
}: {
  event: EventItem
  onClose: () => void
}) {
  const queryClient = useQueryClient()

  const toPick = (suggestion: EventCausalSuggestion): CausalPick => {
    // 이름만 조금 다른 등록 사건이 하나뿐이면 그것으로 본다
    const target = suggestion.match ?? suggestion.possibleMatches[0] ?? null
    return {
      key: suggestion.key,
      suggestion,
      targetId: target?.id ?? null,
      group: suggestion.side === 'BEFORE' ? '이 사건에 앞서' : '이 사건에 이어',
      title: target?.title ?? suggestion.title,
      detail: [
        [
          target?.dateLabel ?? formatYear(suggestion.year),
          describeRelation(suggestion.relationType, suggestion.direction),
        ]
          .filter(Boolean)
          .join(' · '),
        suggestion.reason,
      ]
        .filter(Boolean)
        .join('\n'),
      action: target
        ? undefined
        : {
            label: '등록하기',
            onPress: () => {
              onClose()
              nav.toEventCreateNamed(suggestion.title)
            },
          },
    }
  }

  return (
    <AiPicksSheet<CausalPick>
      title="원인과 결과 찾기"
      waiting="앞뒤로 이어진 사건을 찾고 있어요"
      emptyText="새로 이을 사건을 찾지 못했어요. 이미 다 이어 두었는지도 몰라요."
      confirmTitle={(count) => `사건 ${count}건과 이을까요?`}
      load={async () => {
        const answer = await aiApi.suggestCausalLinks({
          eventId: event.id,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          picks: answer.suggestions.map(toPick),
          notice: answer.errorDetail ?? answer.fallbackNotice,
        }
      }}
      apply={async (picks) => {
        const missed: string[] = []
        for (const pick of picks) {
          if (!pick.targetId) continue
          try {
            await eventsApi.createRelation(event.id, {
              relatedEventId: pick.targetId,
              relationType: pick.suggestion.relationType,
              direction: pick.suggestion.direction,
              description: pick.suggestion.reason || null,
            })
          } catch {
            missed.push(pick.title)
          }
        }
        await queryClient.invalidateQueries({
          queryKey: qk.events.relations(event.id),
        })
        await queryClient.invalidateQueries({ queryKey: qk.events.detail(event.id) })
        return missed
      }}
      onClose={onClose}
    />
  )
}
