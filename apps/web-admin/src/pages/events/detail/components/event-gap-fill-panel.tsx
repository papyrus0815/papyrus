/**
 * 사건 상세 'AI로 빈 칸 채우기' 패널.
 *
 * 등록 AI는 사건을 만들 때만 돌아, 이미 있는 사건의 참여국·인물·키워드·연관 사건은 손으로만 채울 수
 * 있었다(수정 페이지가 상세 인라인 편집으로 흡수된 뒤). 이 패널은 같은 AI를 사건의 지금 기록으로 돌려
 * **비어 있거나 아직 안 이어진 것만** 받아, 고른 것만 반영한다.
 *
 * 저장은 상세의 기존 길을 그대로 탄다.
 *  - 부제·장소·키워드·상위 사건·참여국·인물 → `onPatch` 한 번(되돌리기 토스트 한 번)
 *    참여국·인물은 행위자 탭과 같은 직렬화(actors.lib)로 기존 줄 뒤에 붙인다.
 *  - 조직 → `addEventOrganization`, 연관 사건 → `createEventRelation`(각자 별도 API)
 *  - DB에 없는 인물 → 등록 폼의 미등록 후보 띠를 그대로 써서 만들고 바로 잇는다.
 *  - DB와 못 맞춘 참여국 → 버리지 않고 등록 폼의 참여국 띠로 보인다. 표기만 살짝 다른 기존 나라는
 *    후보나 '기존 나라에서 찾기'로 잇고, 정말 없는 나라만 역사 국가로 등록한다(`onPatch` 한 번씩).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiCheck, FiX, FiZap } from 'react-icons/fi'

import { useFormEntities } from '@/entities/event-form/model/useFormEntities'
import {
  EVENT_TYPES,
  eventCountryRoleLabel,
  isEventTypeKey,
  type EventCountryRole,
} from '@/entities/event/model'
import { participantKey as countryParticipantKey } from '@/entities/event/model/country-participant'
import type {
  EventFormAssistParticipant,
  EventFormAssistSideSlot,
  EventFormAssistSides,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedPerson,
} from '@/shared/api/ai-copilot'
import { fillEventGaps, type EventGapFillResponse } from '@/shared/api/event-gap-fill'
import { eventKeys } from '@/shared/api/event-query-keys'
import {
  createEventRelation,
  EVENT_RELATION_LABELS,
  type EventRelationType,
} from '@/shared/api/event-relations'
import {
  addEventSideUnit,
  type EventSide,
  type EventSideInput,
  syncEventSides,
} from '@/shared/api/event-sides'
import {
  addEventOrganization,
  type EventOrganizationRole,
  type UpdateEventDto,
} from '@/shared/api/events'
import { militaryUnitTypeLabelKo } from '@/shared/lib/military-unit-type-label'
import { notify } from '@/shared/ui/toast'
import { signedYearFromIsoLike } from '@/shared/lib/country-period'
import { UnmatchedEntityCandidates } from '@/widgets/event-form/ui/unmatched-entity-candidates'
import {
  type LinkedMilitaryUnitTarget,
  UnmatchedMilitaryUnitCandidates,
} from '@/widgets/event-form/ui/unmatched-military-unit-candidates'
import { UnmatchedPersonCandidates } from '@/widgets/event-form/ui/unmatched-person-candidates'

import type { EventDetail } from '../use-event-detail'
import { draftSidesFromRoles } from '../side-draft.lib'
import { eventRelationKeys } from '../use-event-relations'
import type { PatchOptions } from '../use-undoable-patch'
import { buildCountryRows, toCountryPayload, toPersonPayload } from './actors/actors.lib'
import * as S from './ai-panel.styles'

const ORGANIZATION_ROLE_LABEL: Record<EventOrganizationRole, string> = {
  PRINCIPAL: '주도·주관',
  FOUNDED: '창설',
  DISSOLVED: '해산',
  ACQUIRER: '인수',
  ACQUIRED: '피인수',
  PARTICIPANT: '참여',
  CONTRACTOR: '계약·수행',
  BENEFICIARY: '수혜',
  VICTIM: '피해',
  OTHER: '기타',
}

/** 고른 항목 — 키는 묶음:식별자 */
type SelectionKey = string

function participantKey(participant: {
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
}): string {
  return participant.matchedHistoricalCountryId
    ? `country:h:${participant.matchedHistoricalCountryId}`
    : `country:c:${participant.matchedCountryId}`
}

const GAP_FILL_SIDE_COLORS: ReadonlyArray<string> = [
  '#1d4ed8',
  '#b91c1c',
  '#047857',
  '#7c3aed',
]

function buildSideInputsFromDraft(
  draftSides: EventFormAssistSides | null | undefined,
  fallbackPair: [string, string],
): EventSideInput[] {
  const rawList: Array<{
    name: string | null | undefined
    outcome: EventSideInput['outcome']
  }> = [
    {
      name: draftSides?.sideAName?.trim() || fallbackPair[0],
      outcome: draftSides?.sideAOutcome ?? null,
    },
    {
      name: draftSides?.sideBName?.trim() || fallbackPair[1],
      outcome: draftSides?.sideBOutcome ?? null,
    },
    {
      name: draftSides?.sideCName?.trim(),
      outcome: draftSides?.sideCOutcome ?? null,
    },
    {
      name: draftSides?.sideDName?.trim(),
      outcome: draftSides?.sideDOutcome ?? null,
    },
  ]
  return rawList
    .filter((entry, idx) => idx < 2 || Boolean(entry.name))
    .map((entry, idx) => ({
      name: entry.name || `진영 ${idx + 1}`,
      level: 'COALITION' as const,
      color: GAP_FILL_SIDE_COLORS[idx] ?? GAP_FILL_SIDE_COLORS[0],
      ...(entry.outcome ? { outcome: entry.outcome } : {}),
    }))
}

/** 처음엔 전부 고른 상태 — 사용자는 빼고 싶은 것만 끈다 */
function allKeysOf(result: EventGapFillResponse): Set<SelectionKey> {
  const keys = new Set<SelectionKey>()
  if (result.suggestedEventType) keys.add('eventType')
  if (result.subtitle) keys.add('subtitle')
  if (result.sides) keys.add('sides')
  if (result.location) keys.add('location')
  for (const keyword of result.keywords) keys.add(`keyword:${keyword}`)
  for (const participant of result.participants) keys.add(participantKey(participant))
  for (const person of result.persons) keys.add(`person:${person.personId}`)
  for (const organization of result.organizations) keys.add(`org:${organization.id}`)
  for (const unitItem of result.militaryUnits ?? []) {
    keys.add(`unit:${unitItem.militaryUnitId}`)
  }
  if (result.parentEvent) keys.add('parent')
  for (const related of result.relatedEvents) keys.add(`related:${related.relatedEventId}`)
  return keys
}

function relationLabel(related: EventGapFillResponse['relatedEvents'][number]): string {
  const labels = EVENT_RELATION_LABELS[related.relationType as EventRelationType]
  if (!labels) return '연관'
  return related.direction === 'incoming' ? labels.incoming : labels.outgoing
}

export interface EventGapFillPanelProps {
  event: EventDetail
  onPatch: (patch: UpdateEventDto, opts?: PatchOptions) => void
  onClose: () => void
}

export function EventGapFillPanel({ event, onPatch, onClose }: EventGapFillPanelProps) {
  const queryClient = useQueryClient()
  const { availableCountries, availableHistoricalCountries } = useFormEntities({
    only: ['countries', 'historicalCountries'],
  })
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<EventGapFillResponse | null>(null)
  const [selected, setSelected] = useState<Set<SelectionKey>>(new Set())
  const [unmatched, setUnmatched] = useState<EventFormAssistUnmatchedPerson[]>([])
  const [unmatchedCountries, setUnmatchedCountries] = useState<EventFormAssistParticipant[]>([])
  const [unmatchedUnits, setUnmatchedUnits] = useState<EventFormAssistUnmatchedMilitaryUnit[]>([])
  const [createdSidesCache, setCreatedSidesCache] = useState<EventSide[] | null>(null)
  const [extraOpen, setExtraOpen] = useState(false)
  const [extraText, setExtraText] = useState('')
  const startedRef = useRef(false)

  const sortedSides = useMemo(() => {
    const baseSides =
      (event.sides ?? []).length > 0 ? (event.sides ?? []) : (createdSidesCache ?? [])
    return [...baseSides].sort(
      (left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0),
    )
  }, [createdSidesCache, event.sides])

  const resolveSideFromList = useCallback(
    (
      sidesList: ReadonlyArray<EventSide>,
      unitRef: {
        side?: EventFormAssistSideSlot | null
        countryId?: string | null
        historicalCountryId?: string | null
      },
    ) => {
      if (sidesList.length === 0) return null
      const matchedByCountry = sidesList.find((sideEntry) =>
        (sideEntry.participants ?? []).some(
          (member) =>
            (unitRef.historicalCountryId &&
              member.historicalCountryId === unitRef.historicalCountryId) ||
            (unitRef.countryId && member.countryId === unitRef.countryId),
        ),
      )
      if (matchedByCountry) return matchedByCountry
      const slotIndex =
        unitRef.side === 'B'
          ? 1
          : unitRef.side === 'C'
            ? 2
            : unitRef.side === 'D'
              ? 3
              : 0
      return sidesList[slotIndex] ?? sidesList[0] ?? null
    },
    [],
  )

  /** 사건에 아직 진영이 없을 때 진영을 먼저 만들고 기존 참여국(주도/대상)까지 배정해 돌려준다 */
  const ensureSidesReady = useCallback(async (): Promise<EventSide[]> => {
    if (sortedSides.length > 0) return sortedSides
    const roleDraft = draftSidesFromRoles(
      event.relatedCountries ?? [],
      event.relatedHistoricalCountries ?? [],
    )
    const fallbackNames: [string, string] = roleDraft
      ? [roleDraft.sides[0].name, roleDraft.sides[1].name]
      : ['진영 1', '진영 2']
    const sideInputs = buildSideInputsFromDraft(result?.sides, fallbackNames)
    const created = await syncEventSides(event.id, sideInputs)
    setCreatedSidesCache(created)

    // 기존 참여국이 있고 아직 sideId가 안 걸려 있으면 역할(INITIATOR/ALLY vs TARGET/ADVERSARY/VICTIM)로 편을 함께 잇는다
    if (roleDraft && created.length >= 2) {
      const sideAKeys = new Set(roleDraft.sides[0].memberKeys)
      const sideBKeys = new Set(roleDraft.sides[1].memberKeys)
      const existingRows = buildCountryRows(
        event.relatedCountries ?? [],
        event.relatedHistoricalCountries ?? [],
      )
      const needsAssign = existingRows.some((row) => {
        const key = countryParticipantKey(
          row.isHistorical ? { historicalCountryId: row.id } : { countryId: row.id },
        )
        return !row.sideId && (sideAKeys.has(key) || sideBKeys.has(key))
      })
      if (needsAssign) {
        onPatch(
          {
            relatedCountries: existingRows.map((row) => {
              const base = toCountryPayload(row)
              const key = countryParticipantKey(
                row.isHistorical ? { historicalCountryId: row.id } : { countryId: row.id },
              )
              if (row.sideId) return base
              if (sideAKeys.has(key)) return { ...base, sideId: created[0].id }
              if (sideBKeys.has(key)) return { ...base, sideId: created[1].id }
              return base
            }),
          },
          { savedLabel: '진영 참여국 자동 배정' },
        )
      }
    }
    return created
  }, [
    event.id,
    event.relatedCountries,
    event.relatedHistoricalCountries,
    onPatch,
    result?.sides,
    sortedSides,
  ])

  const run = useCallback(
    async (extra?: string) => {
      setLoading(true)
      setError(null)
      try {
        const response = await fillEventGaps({
          eventId: event.id,
          extraText: extra?.trim() || undefined,
        })
        setResult(response)
        setSelected(allKeysOf(response))
        setUnmatched(response.unmatchedPersons)
        setUnmatchedCountries(response.unmatchedParticipants ?? [])
        setUnmatchedUnits(response.unmatchedMilitaryUnits ?? [])
        if (response.fallbackNotice) notify.info(response.fallbackNotice)
        if (response.errorDetail) setError(response.errorDetail)
      } catch (caught) {
        setError(
          caught instanceof Error ? caught.message : 'AI가 빈 칸을 찾지 못했습니다.',
        )
      } finally {
        setLoading(false)
      }
    },
    [event.id],
  )

  // 열리자마자 한 번 — 누른 것이 곧 '찾아 달라'는 뜻이다
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void run()
  }, [run])

  const toggle = (key: SelectionKey) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const selectableCount = result ? allKeysOf(result).size : 0
  const selectedCount = selected.size

  const countryNameOf = useCallback(
    (ref: { countryId?: string | null; historicalCountryId?: string | null }) =>
      (ref.historicalCountryId
        ? availableHistoricalCountries.find((country) => country.id === ref.historicalCountryId)
            ?.name
        : availableCountries.find((country) => country.id === ref.countryId)?.name) ?? null,
    [availableCountries, availableHistoricalCountries],
  )

  /** 미등록 인물의 대체 국적 — 사건의 첫 참여국(역사국 우선) */
  const fallbackCountry = useMemo(() => {
    const historical = event.relatedHistoricalCountries?.[0]
    if (historical) return { historicalCountryId: historical.id }
    const modern = event.relatedCountries?.[0]
    return modern ? { countryId: modern.id } : null
  }, [event.relatedCountries, event.relatedHistoricalCountries])

  const apply = async () => {
    if (!result || applying) return
    setApplying(true)
    const patch: UpdateEventDto = {}
    let applied = 0

    if (
      result.suggestedEventType &&
      isEventTypeKey(result.suggestedEventType) &&
      selected.has('eventType')
    ) {
      patch.type = result.suggestedEventType
      applied += 1
    }
    if (result.subtitle && selected.has('subtitle')) {
      patch.subtitle = result.subtitle
      applied += 1
    }
    if (result.location && selected.has('location')) {
      patch.location = result.location.location
      if (result.location.locationNote) patch.locationNote = result.location.locationNote
      if (result.location.latitude != null && result.location.longitude != null) {
        patch.locationLatitude = result.location.latitude
        patch.locationLongitude = result.location.longitude
      }
      applied += 1
    }
    const pickedKeywords = result.keywords.filter((keyword) => selected.has(`keyword:${keyword}`))
    if (pickedKeywords.length > 0) {
      patch.keywords = [...(event.keywords ?? []), ...pickedKeywords]
      applied += pickedKeywords.length
    }
    if (result.parentEvent && selected.has('parent')) {
      patch.parentEventId = result.parentEvent.id
      applied += 1
    }
    const pickedCountries = result.participants.filter((participant) =>
      selected.has(participantKey(participant)),
    )
    if (pickedCountries.length > 0) {
      const existing = buildCountryRows(
        event.relatedCountries ?? [],
        event.relatedHistoricalCountries ?? [],
      ).map(toCountryPayload)
      patch.relatedCountries = [
        ...existing,
        ...pickedCountries.map((participant) => ({
          ...(participant.matchedHistoricalCountryId
            ? { historicalCountryId: participant.matchedHistoricalCountryId }
            : { countryId: participant.matchedCountryId as string }),
          role: participant.role as EventCountryRole,
          roleDescription: participant.roleDescription?.trim() || null,
        })),
      ] as UpdateEventDto['relatedCountries']
      applied += pickedCountries.length
    }
    const pickedPersons = result.persons.filter((person) =>
      selected.has(`person:${person.personId}`),
    )
    if (pickedPersons.length > 0) {
      patch.relatedPersons = [
        ...(event.relatedPersons ?? []).map(toPersonPayload),
        ...pickedPersons.map((person) => ({
          personId: person.personId,
          ...(person.role?.trim() ? { role: person.role.trim() } : {}),
          ...(person.note?.trim() ? { note: person.note.trim() } : {}),
        })),
      ]
      applied += pickedPersons.length
    }
    if (Object.keys(patch).length > 0) {
      onPatch(patch, { savedLabel: 'AI 빈 칸 채우기' })
    }

    const pickedOrgs = result.organizations.filter((organization) =>
      selected.has(`org:${organization.id}`),
    )
    const pickedUnits = (result.militaryUnits ?? []).filter((unitItem) =>
      selected.has(`unit:${unitItem.militaryUnitId}`),
    )
    const shouldInitSides =
      (Boolean(result.sides) && selected.has('sides')) ||
      (pickedUnits.length > 0 && sortedSides.length === 0)
    const pickedRelated = result.relatedEvents.filter((related) =>
      selected.has(`related:${related.relatedEventId}`),
    )
    const failures: string[] = []
    let activeSides = sortedSides
    if (shouldInitSides && activeSides.length === 0) {
      try {
        activeSides = await ensureSidesReady()
        if (result.sides && selected.has('sides')) {
          applied += 1
        }
      } catch {
        failures.push('대립 진영')
      }
    }
    for (const organization of pickedOrgs) {
      try {
        await addEventOrganization(event.id, {
          organizationId: organization.id,
          role: organization.role,
        })
        applied += 1
      } catch {
        failures.push(organization.name)
      }
    }
    for (const unitItem of pickedUnits) {
      const targetSide = resolveSideFromList(activeSides, unitItem)
      if (!targetSide) continue
      try {
        await addEventSideUnit(event.id, targetSide.id, {
          militaryUnitId: unitItem.militaryUnitId,
          role: unitItem.role ?? null,
          note: unitItem.note?.trim() || null,
        })
        applied += 1
      } catch {
        failures.push(unitItem.name)
      }
    }
    for (const related of pickedRelated) {
      try {
        await createEventRelation(event.id, {
          relatedEventId: related.relatedEventId,
          relationType: related.relationType as EventRelationType,
          direction: related.direction,
          description: related.description?.trim() || null,
        })
        applied += 1
      } catch {
        failures.push(related.title)
      }
    }
    if (shouldInitSides || pickedOrgs.length > 0 || pickedUnits.length > 0) {
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
    }
    if (shouldInitSides || pickedUnits.length > 0) {
      void queryClient.invalidateQueries({ queryKey: eventKeys.sideUnits(event.id) })
    }
    if (pickedRelated.length > 0) {
      void queryClient.invalidateQueries({ queryKey: eventRelationKeys.all })
    }

    setApplying(false)
    if (failures.length > 0) {
      notify.error(`${failures.join(', ')} — 잇지 못했습니다. 다시 시도해 주세요.`)
    }
    if (applied > 0) notify.success(`${applied}개를 반영했습니다.`)
    // 미등록 인물·참여국·군부대가 남아 있으면 패널을 남겨 둔다 — 그 띠에서 마저 잇거나 등록할 수 있게
    if (
      unmatched.length === 0 &&
      unmatchedCountries.length === 0 &&
      unmatchedUnits.length === 0
    ) {
      onClose()
    } else {
      setResult({
        ...result,
        suggestedEventType: null,
        subtitle: null,
        sides: null,
        location: null,
        keywords: [],
        participants: [],
        persons: [],
        organizations: [],
        militaryUnits: [],
        parentEvent: null,
        relatedEvents: [],
      })
      setSelected(new Set())
    }
  }

  const linkCreatedPerson = (
    person: { id: string; displayName: string },
    candidate: EventFormAssistUnmatchedPerson,
  ) => {
    onPatch(
      {
        relatedPersons: [
          ...(event.relatedPersons ?? []).map(toPersonPayload),
          {
            personId: person.id,
            ...(candidate.role?.trim() ? { role: candidate.role.trim() } : {}),
            ...(candidate.note?.trim() ? { note: candidate.note.trim() } : {}),
          },
        ],
      },
      { savedLabel: `행위자에 추가 · ${person.displayName}` },
    )
    setUnmatched((prev) => prev.filter((item) => item.name !== candidate.name))
  }

  /** 못 맞춘 참여국을 기존(또는 방금 등록한) 나라에 잇는다 — 이미 참여국이면 줄만 지운다 */
  const linkUnmatchedCountry = (
    participant: EventFormAssistParticipant,
    country: { id: string; isHistorical: boolean; name?: string },
  ) => {
    setUnmatchedCountries((prev) => prev.filter((item) => item.name !== participant.name))
    const alreadyLinked = country.isHistorical
      ? (event.relatedHistoricalCountries ?? []).some((linked) => linked.id === country.id)
      : (event.relatedCountries ?? []).some((linked) => linked.id === country.id)
    const countryName = country.name ?? countryNameOf(
      country.isHistorical ? { historicalCountryId: country.id } : { countryId: country.id },
    )
    if (alreadyLinked) {
      notify.info(`${countryName ?? participant.name}은(는) 이미 참여국입니다.`)
      return
    }
    onPatch(
      {
        relatedCountries: [
          ...buildCountryRows(
            event.relatedCountries ?? [],
            event.relatedHistoricalCountries ?? [],
          ).map(toCountryPayload),
          {
            ...(country.isHistorical
              ? { historicalCountryId: country.id }
              : { countryId: country.id }),
            role: participant.role as EventCountryRole,
            roleDescription: participant.roleDescription?.trim() || null,
          },
        ] as UpdateEventDto['relatedCountries'],
      },
      { savedLabel: `참여국에 추가 · ${countryName ?? participant.name}` },
    )
  }

  const deployLinkedMilitaryUnit = async (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
    linkedUnit: LinkedMilitaryUnitTarget,
  ) => {
    try {
      const readySides = await ensureSidesReady()
      const targetSide = resolveSideFromList(readySides, {
        side: candidate.side,
        countryId: linkedUnit.countryId ?? candidate.matchedCountryId,
        historicalCountryId:
          linkedUnit.historicalCountryId ?? candidate.matchedHistoricalCountryId,
      })
      if (!targetSide) return
      await addEventSideUnit(event.id, targetSide.id, {
        militaryUnitId: linkedUnit.militaryUnitId,
        role: candidate.role ?? null,
        note: candidate.note?.trim() || null,
      })
      setUnmatchedUnits((prev) =>
        prev.filter((item) => item.name !== candidate.name),
      )
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
      void queryClient.invalidateQueries({ queryKey: eventKeys.sideUnits(event.id) })
      notify.success(`'${linkedUnit.name}'을(를) '${targetSide.name}' 전투서열에 투입했습니다.`)
    } catch (deployError) {
      notify.error(
        deployError instanceof Error
          ? deployError.message
          : '투입 부대 연결에 실패했습니다.',
      )
    }
  }

  const eventYear = signedYearFromIsoLike(event.startDate ?? null)
  const hasSuggestions = Boolean(result) && selectableCount > 0
  const nothingFound =
    Boolean(result) &&
    !loading &&
    !error &&
    selectableCount === 0 &&
    unmatched.length === 0 &&
    unmatchedCountries.length === 0 &&
    unmatchedUnits.length === 0

  return (
    <S.Panel aria-label="AI 빈 칸 채우기" aria-busy={loading || applying}>
      <S.ProgressLine $loading={loading || applying} aria-hidden="true" />
      <S.HeaderRow>
        <S.TitleLine>
          <S.AccentIcon aria-hidden="true">
            {loading ? <S.SpinIcon size={13} /> : <FiZap size={13.5} />}
          </S.AccentIcon>
          <S.TitleText>AI로 빈 칸 채우기</S.TitleText>
          {result && !loading && (
            <S.Meta>
              {hasSuggestions && `제안 ${selectableCount}개 · `}
              {(result.latencyMs / 1000).toFixed(1)}초
            </S.Meta>
          )}
        </S.TitleLine>
        <S.Controls>
          <S.CloseIconBtn
            type="button"
            onClick={onClose}
            disabled={applying}
            aria-label="AI 빈 칸 채우기 닫기"
            title="닫기"
          >
            <FiX size={15} />
          </S.CloseIconBtn>
        </S.Controls>
      </S.HeaderRow>
      <S.Hint>
        지금 기록(시기·요약·서술·이어진 나라와 인물)을 바탕으로, 비어 있거나 아직 안 이어진 것만
        제안합니다. 체크한 것만 반영되고, 이미 있는 내용은 바꾸지 않습니다.
      </S.Hint>

      {loading && (
        <S.SkeletonBlock aria-live="polite">
          <S.SkeletonCaption>
            &lsquo;{event.title}&rsquo;의 빈 칸을 찾는 중입니다 · 보통 10~20초 걸립니다
          </S.SkeletonCaption>
          <S.SkeletonLine $width="64%" />
          <S.SkeletonLine $width="82%" />
          <S.SkeletonLine $width="48%" />
        </S.SkeletonBlock>
      )}

      {!loading && error && (
        <S.Notice $tone="error" role="alert">
          {error}
        </S.Notice>
      )}

      {nothingFound && (
        <S.Notice $tone="muted">
          더 채울 것을 찾지 못했습니다 — 기록이 이미 잘 채워져 있습니다. 참고할 원문을 더하면 더 찾을 수
          있습니다.
        </S.Notice>
      )}

      {!loading && result && hasSuggestions && (
        <>
          {result.suggestedEventType && isEventTypeKey(result.suggestedEventType) && (
            <S.Group>
              <S.GroupLabel>세부 분류</S.GroupLabel>
              <S.GroupBody>
                <S.CheckRow $dimmed={!selected.has('eventType')}>
                  <input
                    type="checkbox"
                    checked={selected.has('eventType')}
                    onChange={() => toggle('eventType')}
                  />
                  <RowText
                    main={EVENT_TYPES[result.suggestedEventType].label}
                    sub={
                      event.type && isEventTypeKey(event.type)
                        ? `현재 '${EVENT_TYPES[event.type].label}' → 정본 군사 작전 분류로 교정`
                        : '비어 있는 세부 유형을 채웁니다'
                    }
                  />
                </S.CheckRow>
              </S.GroupBody>
            </S.Group>
          )}
          {result.subtitle && (
            <S.Group>
              <S.GroupLabel>부제</S.GroupLabel>
              <S.GroupBody>
                <S.CheckRow $dimmed={!selected.has('subtitle')}>
                  <input
                    type="checkbox"
                    checked={selected.has('subtitle')}
                    onChange={() => toggle('subtitle')}
                  />
                  <RowText main={result.subtitle} />
                </S.CheckRow>
              </S.GroupBody>
            </S.Group>
          )}
          {result.sides && (
            <S.Group>
              <S.GroupLabel>대립 진영</S.GroupLabel>
              <S.GroupBody>
                <S.CheckRow $dimmed={!selected.has('sides')}>
                  <input
                    type="checkbox"
                    checked={selected.has('sides')}
                    onChange={() => toggle('sides')}
                  />
                  <RowText
                    main={[
                      result.sides.sideAName || '진영 1',
                      result.sides.sideBName || '진영 2',
                      result.sides.sideCName,
                      result.sides.sideDName,
                    ]
                      .filter(Boolean)
                      .join(' 대 ')}
                    sub="교전 진영을 생성하고 전투서열(ORBAT)을 엽니다"
                  />
                </S.CheckRow>
              </S.GroupBody>
            </S.Group>
          )}
          {result.location && (
            <S.Group>
              <S.GroupLabel>장소</S.GroupLabel>
              <S.GroupBody>
                <S.CheckRow $dimmed={!selected.has('location')}>
                  <input
                    type="checkbox"
                    checked={selected.has('location')}
                    onChange={() => toggle('location')}
                  />
                  <RowText
                    main={result.location.location}
                    sub={[
                      result.location.locationNote,
                      result.location.latitude != null && result.location.longitude != null
                        ? '지도 좌표 포함'
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                </S.CheckRow>
              </S.GroupBody>
            </S.Group>
          )}
          {result.keywords.length > 0 && (
            <S.Group>
              <S.GroupLabel>키워드</S.GroupLabel>
              <S.GroupBody>
                <S.ChipWrap role="group" aria-label="제안 키워드">
                  {result.keywords.map((keyword) => {
                    const isOn = selected.has(`keyword:${keyword}`)
                    return (
                      <S.ToggleChip
                        key={keyword}
                        type="button"
                        $on={isOn}
                        aria-pressed={isOn}
                        onClick={() => toggle(`keyword:${keyword}`)}
                      >
                        {keyword}
                      </S.ToggleChip>
                    )
                  })}
                </S.ChipWrap>
              </S.GroupBody>
            </S.Group>
          )}
          {result.participants.length > 0 && (
            <S.Group>
              <S.GroupLabel>참여 국가</S.GroupLabel>
              <S.GroupBody>
                {result.participants.map((participant) => {
                  const key = participantKey(participant)
                  return (
                    <S.CheckRow key={key} $dimmed={!selected.has(key)}>
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={() => toggle(key)}
                      />
                      <RowText
                        main={participant.name}
                        sub={[
                          eventCountryRoleLabel(participant.role, event.type),
                          participant.roleDescription,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                    </S.CheckRow>
                  )
                })}
              </S.GroupBody>
            </S.Group>
          )}
          {result.persons.length > 0 && (
            <S.Group>
              <S.GroupLabel>인물</S.GroupLabel>
              <S.GroupBody>
                {result.persons.map((person) => {
                  const key = `person:${person.personId}`
                  return (
                    <S.CheckRow key={key} $dimmed={!selected.has(key)}>
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={() => toggle(key)}
                      />
                      <RowText main={person.name} sub={person.role} />
                    </S.CheckRow>
                  )
                })}
              </S.GroupBody>
            </S.Group>
          )}
          {result.organizations.length > 0 && (
            <S.Group>
              <S.GroupLabel>조직·정당</S.GroupLabel>
              <S.GroupBody>
                {result.organizations.map((organization) => {
                  const key = `org:${organization.id}`
                  return (
                    <S.CheckRow key={key} $dimmed={!selected.has(key)}>
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={() => toggle(key)}
                      />
                      <RowText
                        main={organization.name}
                        sub={ORGANIZATION_ROLE_LABEL[organization.role]}
                      />
                    </S.CheckRow>
                  )
                })}
              </S.GroupBody>
            </S.Group>
          )}
          {(result.militaryUnits?.length ?? 0) > 0 && (
            <S.Group>
              <S.GroupLabel>투입 군부대·사령부</S.GroupLabel>
              <S.GroupBody>
                {(result.militaryUnits ?? []).map((unitItem) => {
                  const key = `unit:${unitItem.militaryUnitId}`
                  const targetSide = resolveSideFromList(sortedSides, unitItem)
                  const plannedSideLabel = targetSide
                    ? `${targetSide.name} 투입`
                    : unitItem.side === 'B'
                      ? `${result.sides?.sideBName ?? '진영 2'} 투입`
                      : `${result.sides?.sideAName ?? '진영 1'} 투입`
                  const unitMeta = [
                    unitItem.countryName,
                    unitItem.unitType
                      ? militaryUnitTypeLabelKo(unitItem.unitType)
                      : null,
                    plannedSideLabel,
                    unitItem.note,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  return (
                    <S.CheckRow key={key} $dimmed={!selected.has(key)}>
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={() => toggle(key)}
                      />
                      <RowText main={unitItem.name} sub={unitMeta} />
                    </S.CheckRow>
                  )
                })}
              </S.GroupBody>
            </S.Group>
          )}
          {result.parentEvent && (
            <S.Group>
              <S.GroupLabel>상위 사건</S.GroupLabel>
              <S.GroupBody>
                <S.CheckRow $dimmed={!selected.has('parent')}>
                  <input
                    type="checkbox"
                    checked={selected.has('parent')}
                    onChange={() => toggle('parent')}
                  />
                  <RowText main={result.parentEvent.title} sub="이 사건을 하위로 둡니다" />
                </S.CheckRow>
              </S.GroupBody>
            </S.Group>
          )}
          {result.relatedEvents.length > 0 && (
            <S.Group>
              <S.GroupLabel>연관 사건</S.GroupLabel>
              <S.GroupBody>
                {result.relatedEvents.map((related) => {
                  const key = `related:${related.relatedEventId}`
                  return (
                    <S.CheckRow key={key} $dimmed={!selected.has(key)}>
                      <input
                        type="checkbox"
                        checked={selected.has(key)}
                        onChange={() => toggle(key)}
                      />
                      <RowText
                        main={`${related.title}${related.startYear != null ? ` (${related.startYear})` : ''}`}
                        sub={[relationLabel(related), related.description].filter(Boolean).join(' · ')}
                      />
                    </S.CheckRow>
                  )
                })}
              </S.GroupBody>
            </S.Group>
          )}
        </>
      )}

      {!loading && unmatchedCountries.length > 0 && (
        <S.Group>
          <S.GroupLabel>못 맞춘 참여국</S.GroupLabel>
          <S.GroupBody>
            <UnmatchedEntityCandidates
              embedded
              eventTitle={event.title}
              eventYear={eventYear}
              participants={unmatchedCountries}
              organizations={[]}
              modernCountries={availableCountries}
              historicalCountries={availableHistoricalCountries}
              onLinkParticipant={linkUnmatchedCountry}
              onLinkOrganization={() => undefined}
              onSkipParticipant={(participant) =>
                setUnmatchedCountries((prev) =>
                  prev.filter((item) => item.name !== participant.name),
                )
              }
              onSkipOrganization={() => undefined}
              onDismiss={() => setUnmatchedCountries([])}
            />
          </S.GroupBody>
        </S.Group>
      )}

      {!loading && unmatchedUnits.length > 0 && (
        <S.Group>
          <S.GroupLabel>미등록 군부대·사령부</S.GroupLabel>
          <S.GroupBody>
            <UnmatchedMilitaryUnitCandidates
              embedded
              candidates={unmatchedUnits}
              defaultCountryId={event.relatedCountries?.[0]?.id}
              defaultHistoricalCountryId={event.relatedHistoricalCountries?.[0]?.id}
              participantCountryIds={(event.relatedCountries ?? []).map((row) => row.id)}
              participantHistoricalCountryIds={(
                event.relatedHistoricalCountries ?? []
              ).map((row) => row.id)}
              onLinkUnit={(candidate, linkedUnit) => {
                void deployLinkedMilitaryUnit(candidate, linkedUnit)
              }}
              onSkipUnit={(candidate) =>
                setUnmatchedUnits((prev) =>
                  prev.filter((item) => item.name !== candidate.name),
                )
              }
            />
          </S.GroupBody>
        </S.Group>
      )}

      {!loading && unmatched.length > 0 && (
        <UnmatchedPersonCandidates
          candidates={unmatched}
          eventTitle={event.title}
          fallbackCountryFor={() => fallbackCountry}
          countryNameOf={countryNameOf}
          modernCountries={availableCountries}
          historicalCountries={availableHistoricalCountries}
          onLinked={linkCreatedPerson}
          onDismiss={() => setUnmatched([])}
        />
      )}

      {!loading && extraOpen && (
        <S.ExtraTextArea
          value={extraText}
          onChange={(changeEvent) => setExtraText(changeEvent.target.value)}
          placeholder="참고할 원문·백과 문단·메모를 붙여 넣으면 그 내용까지 보고 다시 찾습니다"
          aria-label="참고 원문"
        />
      )}

      {!loading && (
        <S.Footer>
          <S.TextLinkBtn
            type="button"
            disabled={applying}
            onClick={() => {
              if (!extraOpen) {
                setExtraOpen(true)
                return
              }
              void run(extraText)
            }}
          >
            {extraOpen ? '이 원문까지 보고 다시 찾기' : '참고 원문 더해 다시 찾기'}
          </S.TextLinkBtn>
          <S.FooterActions>
            <S.GhostBtn type="button" onClick={onClose} disabled={applying}>
              닫기
            </S.GhostBtn>
            {hasSuggestions && (
              <S.PrimaryBtn
                type="button"
                disabled={selectedCount === 0 || applying}
                onClick={() => void apply()}
              >
                {applying ? <S.SpinIcon size={12.5} aria-hidden="true" /> : <FiCheck size={13} />}
                {applying ? '반영 중…' : `고른 ${selectedCount}개 반영`}
              </S.PrimaryBtn>
            )}
          </S.FooterActions>
        </S.Footer>
      )}
    </S.Panel>
  )
}

function RowText({ main, sub }: { main: string; sub?: string | null }) {
  return (
    <span>
      <S.RowMain>{main}</S.RowMain>
      {sub ? <S.RowSub> · {sub}</S.RowSub> : null}
    </span>
  )
}
