import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EventGapFillResponse } from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem, UpdateEventPayload } from '@/src/shared/api/types'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import { COUNTRY_ROLE_LABELS } from './participants.lib'
import { describeRelation } from './relation.lib'

interface GapPick extends AiPick {
  /** 사건 본문에 한 번에 담을 것 */
  toPatch?: (draft: UpdateEventPayload) => UpdateEventPayload
  /** 따로 이어야 하는 것 */
  link?: () => Promise<unknown>
}

function listPicks(event: EventItem, answer: EventGapFillResponse): GapPick[] {
  const sides = [...(event.sides ?? [])].sort(
    (left, right) => left.sortOrder - right.sortOrder,
  )
  const sideIdOf = (slot: string | null | undefined) =>
    slot ? sides['ABCD'.indexOf(slot)]?.id : undefined

  return [
    ...(answer.subtitle
      ? [
          {
            key: 'subtitle',
            group: '기본',
            title: answer.subtitle,
            detail: '부제',
            toPatch: (draft: UpdateEventPayload) => ({
              ...draft,
              subtitle: answer.subtitle,
            }),
          },
        ]
      : []),
    ...(answer.description
      ? [
          {
            key: 'description',
            group: '기본',
            title: '개요',
            detail: answer.description,
            toPatch: (draft: UpdateEventPayload) => ({
              ...draft,
              description: answer.description ?? undefined,
            }),
          },
        ]
      : []),
    ...(answer.location
      ? [
          {
            key: 'location',
            group: '기본',
            title: answer.location.location,
            detail: ['장소', answer.location.locationNote].filter(Boolean).join(' · '),
            toPatch: (draft: UpdateEventPayload) => ({
              ...draft,
              location: answer.location?.location,
              locationNote: answer.location?.locationNote ?? undefined,
              ...(answer.location?.latitude != null &&
              answer.location.longitude != null
                ? {
                    locationLatitude: answer.location.latitude,
                    locationLongitude: answer.location.longitude,
                  }
                : {}),
            }),
          },
        ]
      : []),
    ...(answer.parentEvent
      ? [
          {
            key: 'parent',
            group: '기본',
            title: answer.parentEvent.title,
            detail: '이 사건을 품은 묶음 사건',
            toPatch: (draft: UpdateEventPayload) => ({
              ...draft,
              parentEventId: answer.parentEvent?.id,
            }),
          },
        ]
      : []),
    ...answer.participants.map((country) => ({
      key: `country-${country.matchedHistoricalCountryId ?? country.matchedCountryId}`,
      group: '참여 국가',
      title: country.name,
      detail: [COUNTRY_ROLE_LABELS[country.role], country.roleDescription]
        .filter(Boolean)
        .join(' · '),
      toPatch: (draft: UpdateEventPayload) => ({
        ...draft,
        relatedCountries: [
          // 이미 있는 나라는 번호만 보내면 역할과 진영이 그대로 남는다
          ...(draft.relatedCountries ?? [
            ...(event.relatedCountries ?? []).map((row) => ({ countryId: row.id })),
            ...(event.relatedHistoricalCountries ?? []).map((row) => ({
              historicalCountryId: row.id,
            })),
          ]),
          {
            ...(country.matchedHistoricalCountryId
              ? { historicalCountryId: country.matchedHistoricalCountryId }
              : { countryId: country.matchedCountryId }),
            role: country.role,
            roleDescription: country.roleDescription,
            sideId: sideIdOf(country.side),
          },
        ],
      }),
    })),
    ...answer.persons.map((person) => ({
      key: `person-${person.personId}`,
      group: '참여 인물',
      title: person.name,
      detail: person.role,
      toPatch: (draft: UpdateEventPayload) => ({
        ...draft,
        relatedPersons: [
          ...(draft.relatedPersons ??
            (event.relatedPersons ?? []).map((row) => ({
              personId: row.personId,
              role: row.role ?? undefined,
              note: row.note ?? undefined,
            }))),
          {
            personId: person.personId,
            role: person.role ?? undefined,
            note: person.note ?? undefined,
            sideId: sideIdOf(person.side),
          },
        ],
      }),
    })),
    ...answer.organizations.map((organization) => ({
      key: `organization-${organization.id}`,
      group: '기구와 정당',
      title: organization.name,
      link: () => {
        const sideId = sideIdOf(organization.side)
        const { role } = organization
        return organization.isPoliticalParty
          ? eventsApi.addPoliticalParty(event.id, {
              partyId: organization.id,
              role,
              sideId,
            })
          : eventsApi.addOrganization(event.id, {
              organizationId: organization.id,
              role,
              sideId,
            })
      },
    })),
    ...(answer.militaryUnits ?? []).flatMap((unit) => {
      const sideId = sideIdOf(unit.side)
      // 어느 편인지 모르면 넣을 자리가 없다
      if (!sideId) return []
      return [
        {
          key: `unit-${unit.militaryUnitId}`,
          group: '부대',
          title: unit.name,
          detail: unit.note ?? unit.countryName,
          link: () =>
            eventsApi.addSideUnit(event.id, sideId, {
              militaryUnitId: unit.militaryUnitId,
              role: unit.role,
              note: unit.note,
            }),
        },
      ]
    }),
    ...answer.relatedEvents.map((related) => ({
      key: `related-${related.relatedEventId}`,
      group: '이어진 사건',
      title: related.title,
      detail: [
        describeRelation(related.relationType, related.direction),
        related.description,
      ]
        .filter(Boolean)
        .join('\n'),
      link: () =>
        eventsApi.createRelation(event.id, {
          relatedEventId: related.relatedEventId,
          relationType: related.relationType,
          direction: related.direction,
          description: related.description || null,
        }),
    })),
    ...(answer.keywords.length > 0
      ? answer.keywords.map((keyword) => ({
          key: `keyword-${keyword}`,
          group: '키워드',
          title: `#${keyword}`,
          toPatch: (draft: UpdateEventPayload) => ({
            ...draft,
            keywords: [...(draft.keywords ?? event.keywords ?? []), keyword],
          }),
        }))
      : []),
  ]
}

/** 비어 있는 장소·참여국·인물 따위를 AI로 찾아 채운다 */
export function GapFiller({
  event,
  onClose,
}: {
  event: EventItem
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  return (
    <AiPicksSheet<GapPick>
      title="빈 곳 채우기"
      waiting="비어 있는 곳을 살피고 있어요"
      emptyText="더 채울 곳이 없어요. 이미 꼼꼼히 적어 두셨네요."
      confirmTitle={(count) => `${count}개를 이 사건에 담을까요?`}
      load={async () => {
        const answer = await aiApi.fillEventGaps({
          eventId: event.id,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          picks: listPicks(event, answer),
          notice: answer.errorDetail ?? answer.fallbackNotice,
        }
      }}
      apply={async (picks) => {
        const patch = picks.reduce<UpdateEventPayload>(
          (draft, pick) => pick.toPatch?.(draft) ?? draft,
          {},
        )
        if (Object.keys(patch).length > 0) await eventsApi.update(event.id, patch)
        const missed: string[] = []
        for (const pick of picks) {
          if (!pick.link) continue
          try {
            await pick.link()
          } catch {
            missed.push(pick.title)
          }
        }
        await queryClient.invalidateQueries({ queryKey: qk.events.all })
        return missed
      }}
      onClose={onClose}
    />
  )
}
