import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type {
  TerritoryParty,
  TerritoryTransfer,
  TerritoryTransferInput,
} from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import {
  formatBigNumber,
  getTerritoryMethodLabel,
  toTerritoryInput,
} from './outcome.lib'

interface TerritoryPick extends AiPick {
  input: TerritoryTransferInput
}

const partyKey = (party: TerritoryParty) =>
  party.historicalCountryId ?? party.countryId ?? party.name ?? ''
/** 등록된 나라가 아니면 이름만 남긴다 */
const freeName = (party: TerritoryParty) =>
  party.historicalCountryId || party.countryId ? null : party.name

/** 이 일로 주인이 바뀐 땅을 AI가 찾아 주고, 고른 것만 담는다 */
export function TerritoryFinder({
  eventId,
  territories,
  onClose,
}: {
  eventId: string
  territories: readonly TerritoryTransfer[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  return (
    <AiPicksSheet<TerritoryPick>
      title="AI가 찾은 넘어간 땅"
      waiting="국경이 어떻게 바뀌었는지 짚어 보고 있어요"
      emptyText={
        territories.length > 0
          ? '더 넘어간 땅을 찾지 못했어요. 지금 적힌 그대로 좋아 보여요.'
          : '이 일로 주인이 바뀐 땅을 찾지 못했어요.'
      }
      confirmTitle={(count) => `땅의 기록 ${count}개를 담을까요?`}
      hint="넓이와 사람 수는 어림값이에요. 담은 뒤에 눌러서 고칠 수 있어요."
      load={async () => {
        const answer = await aiApi.suggestTerritories({
          eventId,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice,
          picks: answer.suggestions.map((row): TerritoryPick => {
            const alike = territories.find(
              (saved) =>
                partyKey(saved.from) === partyKey(row.from) &&
                partyKey(saved.to) === partyKey(row.to),
            )
            return {
              key: row.suggestionKey,
              group: `${row.from.name ?? '주인 없는 땅'} → ${row.to.name ?? '알 수 없음'}`,
              title: row.regionName,
              // 이름만 다르게 적힌 같은 땅일 수 있다
              unpicked: alike !== undefined,
              detail: [
                [
                  getTerritoryMethodLabel(row.method),
                  row.areaKm2 ? `${formatBigNumber(row.areaKm2)}km²` : null,
                  row.population ? `${formatBigNumber(row.population)}명` : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
                row.note,
                alike ? `이미 적힌 ‘${alike.regionName}’와 겹치는지 봐 주세요` : null,
              ]
                .filter(Boolean)
                .join('\n'),
              input: {
                fromCountryId: row.from.countryId,
                fromHistoricalCountryId: row.from.historicalCountryId,
                fromName: freeName(row.from),
                toCountryId: row.to.countryId,
                toHistoricalCountryId: row.to.historicalCountryId,
                toName: freeName(row.to),
                regionName: row.regionName,
                method: row.method,
                areaKm2: row.areaKm2,
                population: row.population,
                treatyId: row.treatyId,
                effectiveEra: null,
                effectiveYear: null,
                effectiveMonth: null,
                effectiveDay: null,
                geometry: null,
                note: row.note,
              },
            }
          }),
        }
      }}
      apply={async (picks) => {
        // 목록째 보내므로 그사이 바뀐 줄을 지우지 않게 새로 읽는다
        const saved = await eventsApi.getTerritories(eventId)
        await eventsApi.syncTerritories(eventId, [
          ...saved.map(toTerritoryInput),
          ...picks.map((pick) => pick.input),
        ])
        await queryClient.invalidateQueries({ queryKey: qk.events.territories(eventId) })
        await queryClient.invalidateQueries({ queryKey: qk.events.detail(eventId) })
        return []
      }}
      onClose={onClose}
    />
  )
}
