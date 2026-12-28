/**
 * 참여 탭 'AI로 진영 정리' 패널.
 *
 * 이미 이어진 참여국·인물·조직·정당을 바탕으로 AI가 진영 구성(이름·결과·소개)과 아직 진영이 없는
 * 참여자의 배정을 제안하고, 체크한 것만 반영한다. 이미 정한 진영 이름·결과·배정은 서버가 걸러
 * 아예 오지 않는다. 카드 없이 위아래 hairline만 쓰는 상세 AI 패널(ai-panel.styles) 결을 따른다.
 *
 * 반영 순서 — 새 진영이 있어야 배정할 id가 생긴다.
 *  1. 진영: `syncEventSides` 한 번(새 진영 추가·빈 칸 채우기)
 *  2. 국가·인물 배정: `onPatch` 한 번(되돌리기 토스트 한 번). 인물은 소속국이 같은 진영이면 따로 적지 않는다
 *  3. 조직·정당 배정: 관계별 PATCH
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiBriefcase, FiCheck, FiFlag, FiUser, FiUsers, FiX } from 'react-icons/fi'

import {
  assistEventSides,
  type EventSidesAssistActorKind,
  type EventSidesAssistResponse,
  type EventSidesAssistSide,
} from '@/shared/api/event-sides-assist'
import { syncEventSides, toSideInputs } from '@/shared/api/event-sides'
import {
  updateEventOrganization,
  updateEventPoliticalParty,
  type UpdateEventDto,
} from '@/shared/api/events'
import { notify } from '@/shared/ui/toast'

import { type EventDetail, eventKeys } from '../../use-event-detail'
import { type PatchOptions } from '../../use-undoable-patch'
import * as S from '../ai-panel.styles'
import { SIDE_PALETTE, withSideColors } from '../side-colors'
import { SIDE_OUTCOME_LABEL } from '../side-outcome'
import {
  countrySideMapOf,
  delegationKeyOf,
  membershipPeriodLabel,
} from './actors.lib'
import { SideOutcomeTag } from './actors.styles'
import * as SP from './sides-ai-panel.styles'

const KIND_LABEL: Record<EventSidesAssistActorKind, string> = {
  COUNTRY: '국가',
  PERSON: '인물',
  ORGANIZATION: '조직',
  POLITICAL_PARTY: '정당',
}

const KIND_ICON: Record<EventSidesAssistActorKind, typeof FiFlag> = {
  COUNTRY: FiFlag,
  PERSON: FiUser,
  ORGANIZATION: FiBriefcase,
  POLITICAL_PARTY: FiUsers,
}

/** 칩 순서 — 판과 같이 국가 → 인물 → 조직 → 정당 */
const KIND_ORDER: Record<EventSidesAssistActorKind, number> = {
  COUNTRY: 0,
  PERSON: 1,
  ORGANIZATION: 2,
  POLITICAL_PARTY: 3,
}

const sideSelectionKey = (side: EventSidesAssistSide) => `side:${side.sideKey}`
const assignmentSelectionKey = (assignment: { kind: string; targetId: string }) =>
  `assign:${assignment.kind}:${assignment.targetId}`

/** 진영 자체에 반영할 것이 있나 — 새 진영이거나, 이름·결과·설명 중 하나라도 채우면 */
function hasSideChanges(side: EventSidesAssistSide): boolean {
  return Boolean(
    !side.existingSideId || side.name || side.outcome || side.outcomeNote || side.description,
  )
}

function allKeysOf(response: EventSidesAssistResponse): Set<string> {
  return new Set([
    ...response.sides.filter(hasSideChanges).map(sideSelectionKey),
    ...response.assignments.map(assignmentSelectionKey),
  ])
}

/** 진영 머리 아래 작은 줄 — 이름이 바뀌면 옛 이름, 그리고 소개 */
function sideMetaLine(side: EventSidesAssistSide): string {
  return [
    side.existingSideId && side.name ? `‘${side.currentName}’에서 이름 바꿈` : null,
    side.description,
  ]
    .filter(Boolean)
    .join(' · ')
}

export interface SidesAiPanelProps {
  event: EventDetail
  onPatch: (patch: UpdateEventDto, opts?: PatchOptions) => void
  onClose: () => void
}

export function SidesAiPanel({ event, onPatch, onClose }: SidesAiPanelProps) {
  const queryClient = useQueryClient()
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<EventSidesAssistResponse | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const startedRef = useRef(false)

  const run = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await assistEventSides({ eventId: event.id })
      setResult(response)
      setSelected(allKeysOf(response))
      if (response.fallbackNotice) notify.info(response.fallbackNotice)
      if (response.errorDetail) setError(response.errorDetail)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'AI가 진영을 정리하지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [event.id])

  // 열리자마자 한 번 — 누른 것이 곧 '정리해 달라'는 뜻이다
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void run()
  }, [run])

  const sideByKey = useMemo(
    () => new Map((result?.sides ?? []).map((side) => [side.sideKey, side])),
    [result],
  )

  /** 새 진영을 빼면 그 진영으로 가는 배정은 반영할 수 없다 */
  const isAssignmentBlocked = useCallback(
    (sideKey: string) => {
      const side = sideByKey.get(sideKey)
      return Boolean(side && !side.existingSideId && !selected.has(sideSelectionKey(side)))
    },
    [sideByKey, selected],
  )

  const toggle = (key: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  /**
   * 반영 뒤 진영 색 — 기존 진영은 판과 같은 색(저장색 또는 순번 팔레트), 새 진영은 기존 진영이
   * 아직 안 쓴 팔레트 색부터. 반영할 때도 이 색을 그대로 저장한다(미리 본 색 = 저장될 색).
   */
  const sideColorByKey = useMemo(() => {
    const colors = new Map<string, string>()
    const existingColors = new Map(withSideColors(event.sides ?? []).map((side) => [side.id, side.color]))
    const taken = new Set(existingColors.values())
    const freePalette: string[] = SIDE_PALETTE.filter((color) => !taken.has(color))
    let newIndex = 0
    for (const side of result?.sides ?? []) {
      if (side.existingSideId) {
        colors.set(side.sideKey, existingColors.get(side.existingSideId) ?? SIDE_PALETTE[0])
        continue
      }
      const pool = freePalette.length > 0 ? freePalette : [...SIDE_PALETTE]
      colors.set(side.sideKey, pool[newIndex % pool.length])
      newIndex += 1
    }
    return colors
  }, [event.sides, result])

  const chosenSides = (result?.sides ?? []).filter(
    (side) => hasSideChanges(side) && selected.has(sideSelectionKey(side)),
  )
  const chosenAssignments = (result?.assignments ?? []).filter(
    (assignment) =>
      selected.has(assignmentSelectionKey(assignment)) && !isAssignmentBlocked(assignment.sideKey),
  )

  /**
   * 소속국을 따라 저절로 그 진영에 서는 인물 — 소속국이 (이번 배정까지 포함해) 같은 진영이면
   * 인물 진영을 따로 적지 않는다(반영 단계와 같은 규칙). 화면엔 '소속국 따라감'으로 두고 개수에서 뺀다.
   */
  const inheritedPersonIds = (() => {
    const sideKeyBySideId = new Map<string, string>()
    for (const side of result?.sides ?? []) {
      if (side.existingSideId) sideKeyBySideId.set(side.existingSideId, side.sideKey)
    }
    const countrySideKey = new Map<string, string>()
    for (const [rowKey, sideId] of countrySideMapOf(
      event.relatedCountries,
      event.relatedHistoricalCountries,
    )) {
      if (sideId) countrySideKey.set(rowKey, sideKeyBySideId.get(sideId) ?? `id:${sideId}`)
    }
    for (const assignment of chosenAssignments) {
      if (assignment.kind === 'COUNTRY') countrySideKey.set(assignment.targetId, assignment.sideKey)
    }
    const inherited = new Set<string>()
    for (const assignment of result?.assignments ?? []) {
      if (assignment.kind !== 'PERSON') continue
      const person = (event.relatedPersons ?? []).find(
        (candidate) => candidate.personId === assignment.targetId,
      )
      const delegationKey = person ? delegationKeyOf(person) : null
      if (delegationKey && countrySideKey.get(delegationKey) === assignment.sideKey) {
        inherited.add(assignment.targetId)
      }
    }
    return inherited
  })()

  const countedAssignments = chosenAssignments.filter(
    (assignment) => !(assignment.kind === 'PERSON' && inheritedPersonIds.has(assignment.targetId)),
  )
  const selectedCount = chosenSides.length + countedAssignments.length
  const hasSuggestions = Boolean(result && !result.isEmpty)
  const nothingFound = Boolean(result && result.isEmpty && !loading && !error)

  const apply = async () => {
    if (!result || selectedCount === 0) return
    setApplying(true)
    try {
      const currentSides = event.sides ?? []
      const existingIds = new Set(currentSides.map((side) => side.id))
      const sideIdByKey = new Map<string, string>()
      for (const side of result.sides) {
        if (side.existingSideId) sideIdByKey.set(side.sideKey, side.existingSideId)
      }

      // 1) 진영 — 빈 칸만 채우고(그사이 사람이 채웠으면 그대로), 새 진영은 뒤에 붙인다
      const inputs = toSideInputs(currentSides)
      let sidesChanged = false
      for (const side of chosenSides) {
        if (side.existingSideId) {
          const input = inputs.find((candidate) => candidate.id === side.existingSideId)
          if (!input) continue
          if (side.name) {
            input.name = side.name
            sidesChanged = true
          }
          if (side.outcome && !input.outcome) {
            input.outcome = side.outcome
            sidesChanged = true
          }
          if (side.outcomeNote && !input.outcomeNote?.trim()) {
            input.outcomeNote = side.outcomeNote
            sidesChanged = true
          }
          if (side.description && !input.description?.trim()) {
            input.description = side.description
            sidesChanged = true
          }
          continue
        }
        if (!side.name) continue
        inputs.push({
          name: side.name,
          level: 'COALITION',
          color: sideColorByKey.get(side.sideKey) ?? SIDE_PALETTE[0],
          outcome: side.outcome,
          outcomeNote: side.outcomeNote,
          description: side.description,
        })
        sidesChanged = true
      }
      if (sidesChanged) {
        const saved = await syncEventSides(event.id, inputs)
        for (const side of chosenSides) {
          if (side.existingSideId || !side.name) continue
          const created = saved.find(
            (candidate) => !existingIds.has(candidate.id) && candidate.name === side.name,
          )
          if (created) sideIdByKey.set(side.sideKey, created.id)
        }
        await queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
      }

      // 2) 국가·인물 — 한 번의 patch. 인물은 소속국이 (이번 배정까지 포함해) 같은 진영이면 따른다
      const countrySideByKey = countrySideMapOf(
        event.relatedCountries,
        event.relatedHistoricalCountries,
      )
      const relatedCountriesPatch: NonNullable<UpdateEventDto['relatedCountriesPatch']> = []
      for (const assignment of chosenAssignments) {
        if (assignment.kind !== 'COUNTRY') continue
        const sideId = sideIdByKey.get(assignment.sideKey)
        if (!sideId) continue
        const [prefix, id] = [assignment.targetId.slice(0, 1), assignment.targetId.slice(2)]
        const periodPatch = {
          ...(assignment.join ? { join: assignment.join } : {}),
          ...(assignment.joinReason ? { joinReason: assignment.joinReason } : {}),
          ...(assignment.withdraw ? { withdraw: assignment.withdraw } : {}),
          ...(assignment.withdrawReason ? { withdrawReason: assignment.withdrawReason } : {}),
        }
        relatedCountriesPatch.push(
          prefix === 'h'
            ? {
                historicalCountryId: id,
                ...(!assignment.sideAlreadyAssigned ? { sideId } : {}),
                ...periodPatch,
              }
            : {
                countryId: id,
                ...(!assignment.sideAlreadyAssigned ? { sideId } : {}),
                ...periodPatch,
              },
        )
        countrySideByKey.set(assignment.targetId, sideId)
      }
      const relatedPersonsPatch: NonNullable<UpdateEventDto['relatedPersonsPatch']> = []
      for (const assignment of chosenAssignments) {
        if (assignment.kind !== 'PERSON') continue
        const sideId = sideIdByKey.get(assignment.sideKey)
        const person = (event.relatedPersons ?? []).find(
          (candidate) => candidate.personId === assignment.targetId,
        )
        if (!sideId || !person) continue
        const delegationKey = delegationKeyOf(person)
        if (delegationKey && countrySideByKey.get(delegationKey) === sideId) continue
        relatedPersonsPatch.push({ personId: person.personId, sideId })
      }
      if (relatedCountriesPatch.length > 0 || relatedPersonsPatch.length > 0) {
        onPatch(
          {
            ...(relatedCountriesPatch.length > 0 ? { relatedCountriesPatch } : {}),
            ...(relatedPersonsPatch.length > 0 ? { relatedPersonsPatch } : {}),
          },
          { savedLabel: 'AI 진영 배정' },
        )
      }

      // 3) 조직·정당 — 관계별 PATCH
      const relationUpdates = chosenAssignments
        .filter(
          (assignment) =>
            assignment.kind === 'ORGANIZATION' || assignment.kind === 'POLITICAL_PARTY',
        )
        .map((assignment) => {
          const sideId = sideIdByKey.get(assignment.sideKey)
          if (!sideId) return null
          return assignment.kind === 'ORGANIZATION'
            ? updateEventOrganization(event.id, assignment.targetId, { sideId })
            : updateEventPoliticalParty(event.id, assignment.targetId, { sideId })
        })
        .filter((request): request is NonNullable<typeof request> => request !== null)
      if (relationUpdates.length > 0) {
        const settled = await Promise.allSettled(relationUpdates)
        const failed = settled.filter((outcome) => outcome.status === 'rejected').length
        if (failed > 0) notify.error(`조직·정당 ${failed}곳의 진영을 저장하지 못했습니다`)
        await queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
      }
      await queryClient.invalidateQueries({ queryKey: eventKeys.sideUnits(event.id) })

      notify.success(
        [
          chosenSides.length > 0 ? `진영 ${chosenSides.length}개` : null,
          countedAssignments.length > 0 ? `배정 ${countedAssignments.length}건` : null,
        ]
          .filter(Boolean)
          .join(' · ') + '을 반영했습니다',
      )
      onClose()
    } catch (caught) {
      notify.error(caught instanceof Error ? caught.message : '진영을 반영하지 못했습니다')
    } finally {
      setApplying(false)
    }
  }

  const membersOf = (sideKey: string) =>
    (result?.assignments ?? [])
      .filter((assignment) => assignment.sideKey === sideKey)
      .sort((left, right) => KIND_ORDER[left.kind] - KIND_ORDER[right.kind])

  return (
    <S.Panel aria-label="AI로 진영 정리" aria-busy={loading || applying}>
      <S.ProgressLine $loading={loading || applying} aria-hidden="true" />
      <S.HeaderRow>
        <S.TitleLine>
          <S.AccentIcon aria-hidden="true">
            {loading ? <S.SpinIcon size={13} /> : <FiUsers size={13.5} />}
          </S.AccentIcon>
          <S.TitleText>AI로 진영 정리</S.TitleText>
          {result && !loading && (
            <S.Meta>
              {hasSuggestions && `진영 ${result.sides.length}개 · 배정 ${result.assignments.length}건 · `}
              {(result.latencyMs / 1000).toFixed(1)}초
            </S.Meta>
          )}
        </S.TitleLine>
        <S.Controls>
          <S.CloseIconBtn
            type="button"
            onClick={onClose}
            disabled={applying}
            aria-label="AI로 진영 정리 닫기"
            title="닫기"
          >
            <FiX size={15} />
          </S.CloseIconBtn>
        </S.Controls>
      </S.HeaderRow>
      <S.Hint>
        이어진 참여국·인물·조직을 바탕으로 진영 이름·결과, 미배정 참여자의 진영 배정, 후발 참전·중도
        이탈 시점을 제안합니다. 체크한 것만 반영되고 이미 정한 값은 바꾸지 않습니다.
      </S.Hint>

      {loading && (
        <S.SkeletonBlock aria-live="polite">
          <S.SkeletonCaption>
            &lsquo;{event.title}&rsquo;의 진영을 정리하는 중입니다 · 보통 5~15초 걸립니다
          </S.SkeletonCaption>
          <S.SkeletonLine $width="58%" />
          <S.SkeletonLine $width="76%" />
        </S.SkeletonBlock>
      )}

      {!loading && error && (
        <S.Notice $tone="error" role="alert">
          {error}
        </S.Notice>
      )}

      {nothingFound && (
        <S.Notice $tone="muted">
          제안할 진영이 없습니다 — 편이 갈리지 않는 사건이거나 진영과 배정이 이미 다 정해져 있습니다.
        </S.Notice>
      )}

      {!loading && result && hasSuggestions && (
        <SP.SideList>
          {result.sides.map((side) => {
            const color = sideColorByKey.get(side.sideKey) ?? SIDE_PALETTE[0]
            const changes = hasSideChanges(side)
            const sideKey = sideSelectionKey(side)
            const sideOn = !changes || selected.has(sideKey)
            const blocked = isAssignmentBlocked(side.sideKey)
            const meta = sideMetaLine(side)
            const members = membersOf(side.sideKey)
            const displayName = side.name ?? side.currentName ?? ''
            return (
              <SP.SideBlock
                key={side.sideKey}
                $color={color}
                $dimmed={blocked}
                role="group"
                aria-label={`진영 ${displayName}`}
              >
                <SP.SideHead as={changes ? 'label' : 'div'} $interactive={changes}>
                  {changes && (
                    <input
                      type="checkbox"
                      checked={sideOn}
                      onChange={() => toggle(sideKey)}
                      aria-label={`${displayName} 진영 반영`}
                    />
                  )}
                  <SP.ColorDot $color={color} aria-hidden="true" />
                  <SP.SideName $dimmed={!sideOn}>{displayName}</SP.SideName>
                  {!side.existingSideId && <SP.NewBadge $color={color}>새 진영</SP.NewBadge>}
                  {side.outcome && (
                    <SideOutcomeTag $outcome={side.outcome}>
                      {SIDE_OUTCOME_LABEL[side.outcome]}
                    </SideOutcomeTag>
                  )}
                  {side.outcomeNote && <SP.OutcomeNote>{side.outcomeNote}</SP.OutcomeNote>}
                </SP.SideHead>
                {(meta || members.length > 0) && (
                  <SP.SideBody $dimmed={blocked}>
                    {meta && <SP.SideMeta>{meta}</SP.SideMeta>}
                    {members.length > 0 && (
                      <SP.MemberWrap>
                        {members.map((assignment) => {
                          const key = assignmentSelectionKey(assignment)
                          const Icon = KIND_ICON[assignment.kind]
                          const inherited =
                            assignment.kind === 'PERSON' && inheritedPersonIds.has(assignment.targetId)
                          const on = selected.has(key) && !blocked
                          const periodNote =
                            assignment.kind === 'COUNTRY'
                              ? membershipPeriodLabel({
                                  join: assignment.join ?? null,
                                  withdraw: assignment.withdraw ?? null,
                                })
                              : null
                          const reasonTooltip = [
                            assignment.joinReason,
                            assignment.withdrawReason,
                          ]
                            .filter(Boolean)
                            .join(' / ')
                          return (
                            <SP.MemberChip
                              key={key}
                              type="button"
                              $color={color}
                              $on={on}
                              $static={inherited && on}
                              aria-pressed={on}
                              disabled={blocked || applying}
                              onClick={() => toggle(key)}
                              title={
                                blocked
                                  ? '새 진영을 골라야 반영됩니다'
                                  : inherited
                                    ? '소속국이 이 진영이라 따로 적지 않아도 이 진영에 섭니다'
                                    : [
                                        KIND_LABEL[assignment.kind],
                                        assignment.sideAlreadyAssigned ? '시점 보강' : null,
                                        reasonTooltip || null,
                                        '눌러서 빼기/넣기',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')
                              }
                            >
                              <Icon size={11} aria-label={KIND_LABEL[assignment.kind]} />
                              {assignment.name}
                              {periodNote && <SP.ChipNote>{periodNote}</SP.ChipNote>}
                              {inherited && on && <SP.ChipNote>소속국 따라감</SP.ChipNote>}
                            </SP.MemberChip>
                          )
                        })}
                      </SP.MemberWrap>
                    )}
                  </SP.SideBody>
                )}
              </SP.SideBlock>
            )
          })}
        </SP.SideList>
      )}

      {!loading && (
        <S.Footer>
          <S.TextLinkBtn type="button" disabled={applying} onClick={() => void run()}>
            다시 정리하기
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
