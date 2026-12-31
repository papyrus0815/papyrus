import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EventMetricsAssistResponse } from '@/src/shared/api/event-extras.types'
import { aiApi, observationsApi, qk } from '@/src/shared/api/endpoints'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import { formatObservation, formatObservationRange } from './outcome.lib'

interface NumberPick extends AiPick {
  row: EventMetricsAssistResponse['suggestions'][number]
}

/** 병력과 피해를 AI가 찾아 주고, 고른 것만 담는다 */
export function NumberFinder({
  eventId,
  onClose,
}: {
  eventId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  return (
    <AiPicksSheet<NumberPick>
      title="AI가 찾은 병력과 피해"
      waiting="얼마나 모였고 얼마나 다쳤는지 헤아리고 있어요"
      emptyText="더 적을 만한 수치를 찾지 못했어요."
      confirmTitle={(count) => `수치 ${count}개를 담을까요?`}
      hint="AI가 어림한 값이에요. 믿을 만한 책이나 자료와 견줘 보고 담아 주세요."
      load={async () => {
        const answer = await aiApi.suggestNumbers({
          eventId,
          preferredModel: await getPreferredAiModel(),
        })
        // 같은 지표끼리 모아야 양쪽을 견줄 수 있다
        const metricKeys = [...new Set(answer.suggestions.map((row) => row.metricKey))]
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice,
          picks: metricKeys.flatMap((metricKey) =>
            answer.suggestions
              .filter((row) => row.metricKey === metricKey)
              .map((row): NumberPick => {
                const shown = { ...row, currency: null, metric: { unit: row.unit } }
                const amount = formatObservation(shown)
                return {
                  key: row.suggestionKey,
                  group: row.metricName,
                  title: `${row.subjectLabel} ${amount}`,
                  confirmLabel: `${row.subjectLabel} · ${row.metricName} ${amount}`,
                  detail: [formatObservationRange(shown), row.qualifier]
                    .filter(Boolean)
                    .join('\n'),
                  row,
                }
              }),
          ),
        }
      }}
      apply={async (picks) => {
        const missed: string[] = []
        for (const { row, confirmLabel, title } of picks) {
          try {
            await observationsApi.create({
              subjectType: row.subjectType,
              subjectId: row.subjectId,
              metricKey: row.metricKey,
              value: row.value,
              low: row.low,
              high: row.high,
              approx: row.approx,
              atLeast: row.atLeast,
              qualifier: row.qualifier,
              method: 'ESTIMATED',
              ...(row.startYear !== null
                ? { start: { era: row.startEra, year: row.startYear } }
                : {}),
            })
          } catch {
            missed.push(confirmLabel ?? title)
          }
        }
        await queryClient.invalidateQueries({ queryKey: qk.events.observations(eventId) })
        return missed
      }}
      onClose={onClose}
    />
  )
}
