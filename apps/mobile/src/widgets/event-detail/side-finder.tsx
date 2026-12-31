import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type {
  SideMembershipPoint,
  SuggestedSide,
  SuggestedSideAssignment,
} from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem, UpdateEventPayload } from '@/src/shared/api/types'
import { formatStructuredDate } from '@/src/shared/lib/date'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { SIDE_COLORS } from '@/src/widgets/event-form/form-draft.types'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import { SIDE_OUTCOME_LABELS } from './participants.lib'

interface SidePick extends AiPick {
  side?: SuggestedSide
  assignment?: SuggestedSideAssignment
}

const KIND_LABELS: Record<SuggestedSideAssignment['kind'], string> = {
  COUNTRY: '나라',
  PERSON: '인물',
  ORGANIZATION: '기구·기업',
  POLITICAL_PARTY: '정당',
}

function describeSide(side: SuggestedSide): string {
  if (!side.existingSideId) return '새 진영 만들기'
  return [
    side.name ? `이름을 ‘${side.name}’으로` : null,
    side.outcome ? `결과는 ${SIDE_OUTCOME_LABELS[side.outcome]}` : null,
    !side.outcome && side.outcomeNote ? '결과 한마디' : null,
    !side.name && !side.outcome && !side.outcomeNote ? '진영 소개' : null,
  ]
    .filter(Boolean)
    .join(', ')
}

const describePoint = (
  point: SideMembershipPoint | null | undefined,
  verb: string,
  reason: string | null | undefined,
) =>
  point || reason
    ? [point ? `${formatStructuredDate(point)} ${verb}` : verb, reason]
        .filter(Boolean)
        .join(' · ')
    : null

/** 함께한 나라와 인물을 편으로 나누고 승패를 정리해 주고, 고른 것만 담는다 */
export function SideFinder({
  event,
  onClose,
}: {
  event: EventItem
  onClose: () => void
}) {
  const queryClient = useQueryClient()

  const listPicks = (
    sides: readonly SuggestedSide[],
    assignments: readonly SuggestedSideAssignment[],
  ): SidePick[] =>
    sides.flatMap((side) => {
      const sideName = side.currentName ?? side.name ?? '새 진영'
      const isNew = !side.existingSideId
      const sideKey = `side-${side.sideKey}`
      const hasChange =
        isNew || side.name || side.outcome || side.outcomeNote || side.description
      return [
        ...(hasChange
          ? [
              {
                key: sideKey,
                group: sideName,
                title: describeSide(side),
                confirmLabel: `${sideName} — ${describeSide(side)}`,
                detail: [
                  isNew && side.outcome ? SIDE_OUTCOME_LABELS[side.outcome] : null,
                  side.outcomeNote,
                  side.description,
                ]
                  .filter(Boolean)
                  .join('\n'),
                side,
              },
            ]
          : []),
        ...assignments
          .filter((assignment) => assignment.sideKey === side.sideKey)
          .map((assignment) => ({
            key: `${assignment.kind}-${assignment.targetId}`,
            group: sideName,
            title: assignment.name,
            confirmLabel: `${assignment.name} — ${sideName}`,
            requires: isNew ? sideKey : undefined,
            detail: [
              assignment.sideAlreadyAssigned
                ? '이 진영에 들고 난 때를 적어요'
                : `${KIND_LABELS[assignment.kind]} · 이 진영에 넣어요`,
              describePoint(assignment.join, '합류', assignment.joinReason),
              describePoint(assignment.withdraw, '이탈', assignment.withdrawReason),
            ]
              .filter(Boolean)
              .join('\n'),
            assignment,
          })),
      ]
    })

  const apply = async (
    suggested: readonly SuggestedSide[],
    picks: readonly SidePick[],
  ): Promise<string[]> => {
    const latest = await eventsApi.getById(event.id)
    const savedSides = [...(latest.sides ?? [])].sort(
      (left, right) => left.sortOrder - right.sortOrder,
    )
    const savedIds = new Set(savedSides.map((side) => side.id))
    const sideIds = new Map(
      suggested.flatMap((side) =>
        side.existingSideId && savedIds.has(side.existingSideId)
          ? [[side.sideKey, side.existingSideId] as const]
          : [],
      ),
    )

    // 1. 새 진영이 있어야 나라를 넣을 자리가 생긴다
    const pickedSides = picks.flatMap((pick) => pick.side ?? [])
    const newSides = pickedSides.filter((side) => !side.existingSideId && side.name)
    if (pickedSides.length > 0) {
      const usedColors = new Set(savedSides.map((side) => side.color))
      const freeColors = SIDE_COLORS.filter((color) => !usedColors.has(color))
      const synced = await eventsApi.syncSides(event.id, [
        ...savedSides.map((side) => {
          const change = pickedSides.find((picked) => picked.existingSideId === side.id)
          // 그사이 직접 적은 칸은 덮지 않는다
          return {
            id: side.id,
            name: change?.name ?? side.name,
            ...(change?.outcome && !side.outcome ? { outcome: change.outcome } : {}),
            ...(change?.outcomeNote && !side.outcomeNote
              ? { outcomeNote: change.outcomeNote }
              : {}),
            ...(change?.description && !side.description
              ? { description: change.description }
              : {}),
          }
        }),
        ...newSides.map((side, sideIndex) => ({
          name: side.name ?? '',
          level: 'COALITION' as const,
          color:
            freeColors[sideIndex] ??
            SIDE_COLORS[(savedSides.length + sideIndex) % SIDE_COLORS.length],
          outcome: side.outcome,
          outcomeNote: side.outcomeNote,
          description: side.description,
        })),
      ])
      for (const side of newSides) {
        const created = synced.find(
          (row) => !savedIds.has(row.id) && row.name === side.name,
        )
        if (created) sideIds.set(side.sideKey, created.id)
      }
    }

    // 2. 나라와 인물은 한 번에
    const missed: string[] = []
    const countrySides = new Map<string, string | null | undefined>([
      ...(latest.relatedCountries ?? []).map(
        (country) => [`m:${country.id}`, country.sideId] as const,
      ),
      ...(latest.relatedHistoricalCountries ?? []).map(
        (country) => [`h:${country.id}`, country.sideId] as const,
      ),
    ])
    const placed = picks.flatMap(({ assignment }) => {
      if (!assignment) return []
      const sideId = sideIds.get(assignment.sideKey)
      if (sideId) return [{ assignment, sideId }]
      missed.push(assignment.name)
      return []
    })
    const countries = placed.filter(({ assignment }) => assignment.kind === 'COUNTRY')
    for (const { assignment, sideId } of countries)
      countrySides.set(assignment.targetId, sideId)

    const patch: UpdateEventPayload = {
      relatedCountriesPatch: countries.map(({ assignment, sideId }) => {
        const countryId = assignment.targetId.slice(2)
        return {
          ...(assignment.targetId.startsWith('h:')
            ? { historicalCountryId: countryId }
            : { countryId }),
          ...(assignment.sideAlreadyAssigned ? {} : { sideId }),
          ...(assignment.join ? { join: assignment.join } : {}),
          ...(assignment.joinReason ? { joinReason: assignment.joinReason } : {}),
          ...(assignment.withdraw ? { withdraw: assignment.withdraw } : {}),
          ...(assignment.withdrawReason
            ? { withdrawReason: assignment.withdrawReason }
            : {}),
        }
      }),
      relatedPersonsPatch: placed.flatMap(({ assignment, sideId }) => {
        if (assignment.kind !== 'PERSON') return []
        const person = latest.relatedPersons?.find(
          (row) => row.personId === assignment.targetId,
        )
        const homeKey = person?.historicalCountryId
          ? `h:${person.historicalCountryId}`
          : `m:${person?.countryId}`
        // 소속 나라가 같은 편이면 나라를 따라간다
        return countrySides.get(homeKey) === sideId
          ? []
          : [{ personId: assignment.targetId, sideId }]
      }),
    }
    if (patch.relatedCountriesPatch?.length || patch.relatedPersonsPatch?.length)
      await eventsApi.update(event.id, patch)

    // 3. 기구와 정당은 하나씩
    for (const { assignment, sideId } of placed) {
      if (assignment.kind !== 'ORGANIZATION' && assignment.kind !== 'POLITICAL_PARTY')
        continue
      try {
        await (assignment.kind === 'ORGANIZATION'
          ? eventsApi.setOrganizationSide(event.id, assignment.targetId, sideId)
          : eventsApi.setPoliticalPartySide(event.id, assignment.targetId, sideId))
      } catch {
        missed.push(assignment.name)
      }
    }
    return missed
  }

  const suggestedRef = React.useRef<SuggestedSide[]>([])
  return (
    <AiPicksSheet<SidePick>
      title="AI가 나눠 본 진영"
      waiting="누가 누구 편이었는지 가려 보고 있어요"
      emptyText="더 나눌 편이 없어요. 맞선 편이 없는 일이거나, 이미 잘 나뉘어 있어요."
      confirmTitle={(count) => `${count}개를 진영에 담을까요?`}
      hint="이미 정해 둔 이름과 승패, 소속은 바꾸지 않아요."
      load={async () => {
        const answer = await aiApi.suggestSides({
          eventId: event.id,
          preferredModel: await getPreferredAiModel(),
        })
        suggestedRef.current = answer.sides
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice,
          picks: listPicks(answer.sides, answer.assignments),
        }
      }}
      apply={async (picks) => {
        try {
          return await apply(suggestedRef.current, picks)
        } finally {
          await queryClient.invalidateQueries({ queryKey: qk.events.all })
        }
      }}
      onClose={onClose}
    />
  )
}
