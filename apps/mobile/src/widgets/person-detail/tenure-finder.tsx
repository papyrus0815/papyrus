import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { aiApi, qk, tenuresApi } from '@/src/shared/api/endpoints'
import type { TenureSuggestion } from '@/src/shared/api/person-assist.types'
import type { PersonDetail, PersonTenureInput } from '@/src/shared/api/types'
import { formatEraSpan } from '@/src/shared/lib/date'
import { datePayload, toDateField } from '@/src/shared/lib/date-field'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from '@/src/widgets/event-detail/ai-picks-sheet'
import type { PickedNation } from '@/src/widgets/event-form/nation-picker'
import { writeWithNewPosition } from './person-records.actions'
import { endChoices, POSITION_KINDS, startChoices } from './tenure.lib'
import type { TenureDraft } from './tenure-sheet'

interface TenurePick extends AiPick {
  row: TenureSuggestion
  nation: PickedNation | null
}

function nationOf(row: TenureSuggestion): PickedNation | null {
  const id = row.historicalCountryId ?? row.countryId
  return id
    ? { id, isHistorical: row.historicalCountryId !== null, name: row.countryName ?? '나라' }
    : null
}

function toDraft(row: TenureSuggestion): TenureDraft {
  return {
    nation: nationOf(row),
    position: {
      id: row.positionDefinitionId,
      title: row.positionTitle,
      isMonarchical: row.isMonarchical,
    },
    positionKind: row.isMonarchical
      ? 'MONARCH'
      : (POSITION_KINDS.find((kind) => kind.key === row.positionType)?.key ?? 'OTHER'),
    specificTitle: row.specificTitle,
    start: toDateField(row.start),
    end: toDateField(row.end),
    regnalName: row.regnalName,
    appointmentMethod: row.appointmentMethod,
    endReason: row.endReason,
    notes: row.note,
  }
}

const yearsOf = (row: TenureSuggestion) =>
  formatEraSpan({
    startEra: row.start.era,
    startYear: row.start.year,
    endEra: row.end.era,
    endYear: row.end.year,
  })

const labelIn = (choices: { key: string; label: string }[], key: string | null) =>
  key && key !== 'OTHER' ? choices.find((choice) => choice.key === key)?.label : null

const describeTenure = (row: TenureSuggestion, nation: PickedNation | null) =>
  [
    [
      yearsOf(row),
      row.regnalName,
      labelIn(
        startChoices(row.isMonarchical, row.appointmentMethod),
        row.appointmentMethod,
      ),
      labelIn(endChoices(row.isMonarchical, row.endReason), row.endReason),
    ]
      .filter(Boolean)
      .join(' · '),
    row.note,
    nation === null
      ? '그때 있던 나라를 목록에서 찾지 못했어요. 나라만 골라 주면 돼요.'
      : row.start.year === null
        ? '시작한 해를 찾지 못했어요. 해만 적어 주면 돼요.'
        : row.positionDefinitionId === null
          ? `‘${row.positionTitle}’ 직책이 목록에 없어서 새로 올려요.`
          : null,
    row.similarTitle
      ? `같은 무렵에 적어 둔 ‘${row.similarTitle}’ 자리와 같은 것인지 봐 주세요.`
      : null,
  ]
    .filter(Boolean)
    .join('\n')

/** 왕위·벼슬·군직을 AI가 찾아 주고, 고른 것만 적는다 */
export function TenureFinder({
  person,
  onWrite,
  onClose,
}: {
  person: PersonDetail
  /** 나라나 시작한 해가 모자란 자리를 직접 마저 적는다 */
  onWrite: (draft: TenureDraft) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()

  const toPick = (row: TenureSuggestion): TenurePick => {
    const nation = nationOf(row)
    const title = row.specificTitle ?? row.positionTitle
    return {
      key: row.suggestionKey,
      group: nation?.name ?? row.countryName ?? '나라를 못 찾은 자리',
      title,
      confirmLabel: [title, yearsOf(row)].filter(Boolean).join(' · '),
      unpicked: row.similarTitle !== null,
      detail: describeTenure(row, nation),
      action:
        nation && row.start.year !== null
          ? undefined
          : {
              label: '마저 적기',
              onPress: () => {
                onClose()
                onWrite(toDraft(row))
              },
            },
      row,
      nation,
    }
  }

  const apply = async (picks: readonly TenurePick[]): Promise<string[]> => {
    const missed: string[] = []
    // 같은 새 직책을 두 번 지냈으면 한 번만 올린다
    const createdIds = new Map<string, string>()
    for (const { row, nation, title, confirmLabel } of picks) {
      try {
        const startDateInfo = datePayload(toDateField(row.start))
        if (!nation || !startDateInfo) throw new Error('나라나 시작한 해가 없음')
        const write = async (positionDefinitionId: string) => {
          const input: PersonTenureInput = {
            positionDefinitionId,
            title: row.specificTitle,
            ...(nation.isHistorical
              ? { historicalCountryId: nation.id }
              : { countryId: nation.id }),
            startDateInfo,
            endDateInfo: datePayload(toDateField(row.end)),
            regnalName: row.regnalName,
            appointmentMethod: row.appointmentMethod,
            endReason: row.endReason,
            notes: row.note,
          }
          await tenuresApi.create(person.id, input)
          return positionDefinitionId
        }
        const positionKey = `${nation.id}:${row.positionTitle}`
        const knownId = row.positionDefinitionId ?? createdIds.get(positionKey)
        if (knownId) await write(knownId)
        else
          createdIds.set(
            positionKey,
            await writeWithNewPosition(
              nation,
              {
                title: row.positionTitle,
                positionType: row.isMonarchical ? 'HEAD_OF_STATE' : row.positionType,
                isMonarchical: row.isMonarchical,
              },
              write,
            ),
          )
      } catch {
        missed.push(confirmLabel ?? title)
      }
    }
    return missed
  }

  return (
    <AiPicksSheet<TenurePick>
      title="AI가 찾은 자리"
      waiting="임명장을 뒤적이고 있어요"
      emptyText="더 적을 만한 자리를 찾지 못했어요."
      confirmTitle={(count) => `지낸 자리 ${count}개를 적을까요?`}
      hint="날짜나 한 일이 틀릴 수 있으니 살펴보고 골라 주세요."
      load={async () => {
        const answer = await aiApi.findTenures({
          personId: person.id,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          notice: answer.errorDetail,
          picks: answer.suggestions.map(toPick),
        }
      }}
      apply={async (picks) => {
        try {
          return await apply(picks)
        } finally {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: qk.persons.all }),
            ...picks.map(({ nation }) =>
              queryClient.invalidateQueries({ queryKey: qk.positions(nation?.id ?? '') }),
            ),
          ])
        }
      }}
      onClose={onClose}
    />
  )
}
