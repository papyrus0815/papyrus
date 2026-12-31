/**
 * 사건 등록 전용 스튜디오 페이지(`/events/create`)의 우측 AI 전담 사이드바.
 *
 * 5스텝 분할 화면과 1:1로 연동되어, 한꺼번에 모든 종류의 후보를 쏟아내지 않고
 * **지금 보고 있는 스텝에 해당하는 미등록 후보·근거만** 걸러서 보여 준다:
 * - Step 2 (기본 정보): 시기(기간) 아카이브 근거 + 다른 단계 미등록 후보 바로가기
 * - Step 3 (참여 국가): 미등록 참여국 + 참여국 아카이브 근거
 * - Step 4 (진영 · 인물): 미등록 인물 · 군부대 · 조직/기업 + 인물 아카이브 근거
 * - Step 5 (맥락 · 위치): 선행·후속 연관 사건 후보
 * (상단 '이 단계 / 전체' 토글로 언제든 전체 큐를 한눈에 볼 수도 있다.)
 *
 * UI 규격: 모든 카드·배너는 4면 균일 1px solid 플랫 테두리(border-left 강조선 금지).
 */
import { useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiCheck, FiChevronRight, FiX } from 'react-icons/fi'
import { LuSparkles } from 'react-icons/lu'
import styled from 'styled-components'

import { militaryUnitQueryKeys } from '@/entities/military-unit'
import type {
  EventFormAssistParticipant,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedOrganization,
  EventFormAssistUnmatchedPerson,
  EventFormAssistUnmatchedRelatedEvent,
} from '@/shared/api/ai-copilot'
import type { EventFormGroundingCheck } from '@/shared/api/event-form-grounding'
import type { CountryPickerProps } from '@/shared/ui/country-picker'

import type { AiFilledKey, AiFilledValues } from '../lib/ai-filled'
import {
  listBatchReadyAiCandidates,
  runBatchCreateAiCandidates,
} from '../lib/batch-create-ai-candidates'
import { AI_FOUND_LABEL, type AiFoundKind } from './ai-found'
import { type AiBatchReady, AiBatchRegisterModal } from './ai-batch-register-modal'
import { EventAiComposer } from './event-ai-composer'
import {
  type EventFormGrounding,
  EventFormGroundingChecks,
  personGroundingOf,
} from './event-form-grounding-strip'
import {
  UnmatchedEntityCandidates,
  type UnmatchedOrganizationMatch,
  type UnmatchedRelatedEventMatch,
} from './unmatched-entity-candidates'
import {
  type LinkedMilitaryUnitTarget,
  UnmatchedMilitaryUnitCandidates,
} from './unmatched-military-unit-candidates'
import {
  type LinkedPersonSummary,
  UnmatchedPersonCandidates,
} from './unmatched-person-candidates'

export type EventAiFillScope = 'full' | 'basic'
export type StudioStepNumber = 1 | 2 | 3 | 4 | 5

type CountryRef = {
  countryId?: string | null
  historicalCountryId?: string | null
}

export interface EventAiStudioSidebarProps {
  eventTitle: string
  activeStudioStep?: StudioStepNumber
  actorsStepLabel?: string
  hasActorsStep?: boolean
  onJumpToStudioStep?: (step: 2 | 3 | 4 | 5) => void
  aiLoading: boolean
  aiFillScope: EventAiFillScope
  onAiFillScopeChange: (nextScope: EventAiFillScope) => void
  aiOverwrite: boolean
  onAiOverwriteChange: (next: boolean) => void
  aiLastSummary: string | null
  aiFilled: AiFilledValues
  onJumpToFilled: (key: AiFilledKey, step: 2 | 3 | 4 | 5) => void
  aiErrorMessage: string | null
  aiDiagnostics: ReadonlyArray<string>
  onRunAi: (promptText: string, modelId: string) => void
  onUndoAi?: () => void
  initialPromptSeed?: string
  grounding: EventFormGrounding
  hasGroundingInput: boolean
  eventYear: number | null
  modernCountries: CountryPickerProps['modernCountries']
  historicalCountries: CountryPickerProps['historicalCountries']
  primaryParticipantModernId?: string
  primaryParticipantHistId?: string
  participantCountryIds: ReadonlyArray<string>
  participantHistoricalCountryIds: ReadonlyArray<string>
  unmatchedParticipants: EventFormAssistParticipant[]
  unmatchedPersons: EventFormAssistUnmatchedPerson[]
  unmatchedOrganizations: EventFormAssistUnmatchedOrganization[]
  unmatchedMilitaryUnits: EventFormAssistUnmatchedMilitaryUnit[]
  unmatchedRelatedEvents: EventFormAssistUnmatchedRelatedEvent[]
  queuedNextRelatedTitle: string | null
  fallbackCountryForPerson: (
    candidate: EventFormAssistUnmatchedPerson,
  ) => CountryRef | null
  countryNameOf: (ref: CountryRef) => string | null
  onLinkParticipant: (
    participant: EventFormAssistParticipant,
    country: { id: string; isHistorical: boolean; name?: string },
  ) => void
  onSkipParticipant: (participant: EventFormAssistParticipant) => void
  onClearParticipants: () => void
  onLinkedPerson: (
    person: LinkedPersonSummary,
    candidate: EventFormAssistUnmatchedPerson,
  ) => void
  onClearPersons: () => void
  onLinkOrganization: (
    organization: EventFormAssistUnmatchedOrganization,
    match: UnmatchedOrganizationMatch,
  ) => void
  onSkipOrganization: (
    organization: EventFormAssistUnmatchedOrganization,
  ) => void
  onClearOrganizations: () => void
  onLinkMilitaryUnit: (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
    unit: LinkedMilitaryUnitTarget,
  ) => void
  onSkipMilitaryUnit: (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
  ) => void
  onClearMilitaryUnits: () => void
  onLinkRelatedEvent: (
    related: EventFormAssistUnmatchedRelatedEvent,
    match: UnmatchedRelatedEventMatch,
  ) => void
  onQueueNextRelatedEvent: (
    related: EventFormAssistUnmatchedRelatedEvent | null,
  ) => void
  onSkipRelatedEvent: (related: EventFormAssistUnmatchedRelatedEvent) => void
  onClearRelatedEvents: () => void
  onClose?: () => void
  /** 왼쪽 고르는 자리에 점선 카드로 이미 서 있는 종류 — 여기서는 목록을 되풀이하지 않는다 */
  foundOnStage?: ReadonlySet<AiFoundKind>
  onShowFound?: (kind: AiFoundKind) => void
}

const NOTHING_ON_STAGE: ReadonlySet<AiFoundKind> = new Set()

export function EventAiStudioSidebar({
  eventTitle,
  activeStudioStep = 2,
  actorsStepLabel = '진영 · 인물',
  hasActorsStep = true,
  onJumpToStudioStep,
  aiLoading,
  aiFillScope,
  onAiFillScopeChange,
  aiOverwrite,
  onAiOverwriteChange,
  aiLastSummary,
  aiFilled,
  onJumpToFilled,
  aiErrorMessage,
  aiDiagnostics,
  onRunAi,
  onUndoAi,
  initialPromptSeed,
  grounding,
  hasGroundingInput,
  eventYear,
  modernCountries,
  historicalCountries,
  primaryParticipantModernId,
  primaryParticipantHistId,
  participantCountryIds,
  participantHistoricalCountryIds,
  unmatchedParticipants,
  unmatchedPersons,
  unmatchedOrganizations,
  unmatchedMilitaryUnits,
  unmatchedRelatedEvents,
  queuedNextRelatedTitle,
  fallbackCountryForPerson,
  countryNameOf,
  onLinkParticipant,
  onSkipParticipant,
  onClearParticipants,
  onLinkedPerson,
  onClearPersons,
  onLinkOrganization,
  onSkipOrganization,
  onClearOrganizations,
  onLinkMilitaryUnit,
  onSkipMilitaryUnit,
  onClearMilitaryUnits,
  onLinkRelatedEvent,
  onQueueNextRelatedEvent,
  onSkipRelatedEvent,
  onClearRelatedEvents,
  onClose,
  foundOnStage = NOTHING_ON_STAGE,
  onShowFound,
}: EventAiStudioSidebarProps) {
  const queryClient = useQueryClient()
  const [batchCreating, setBatchCreating] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{
    completed: number
    total: number
  } | null>(null)
  const [batchListOpen, setBatchListOpen] = useState(false)

  const step3PendingCount = unmatchedParticipants.length
  const step4PendingCount =
    unmatchedPersons.length +
    unmatchedOrganizations.length +
    unmatchedMilitaryUnits.length
  const step5PendingCount = unmatchedRelatedEvents.length
  const totalPendingCount =
    step3PendingCount + step4PendingCount + step5PendingCount

  const isStepFiltered = activeStudioStep >= 2 && activeStudioStep <= 5

  const stagedRows = (
    [
      ['nations', unmatchedParticipants.length],
      ['persons', unmatchedPersons.length],
      ['organizations', unmatchedOrganizations.length],
    ] as const
  ).filter(([kind, count]) => count > 0 && foundOnStage.has(kind))

  const showParticipantsSection =
    unmatchedParticipants.length > 0 &&
    !foundOnStage.has('nations') &&
    (!isStepFiltered || activeStudioStep === 3)
  const showPersonsSection =
    unmatchedPersons.length > 0 &&
    !foundOnStage.has('persons') &&
    (!isStepFiltered || activeStudioStep === 4)
  const showMilitaryUnitsSection =
    unmatchedMilitaryUnits.length > 0 &&
    (!isStepFiltered || activeStudioStep === 4)
  const showOrganizationsSection =
    unmatchedOrganizations.length > 0 &&
    !foundOnStage.has('organizations') &&
    (!isStepFiltered || activeStudioStep === 4)
  const showRelatedEventsSection =
    unmatchedRelatedEvents.length > 0 &&
    (!isStepFiltered || activeStudioStep === 5)

  const otherStepJumps: Array<{
    step: 3 | 4 | 5
    label: string
    count: number
  }> = []
  if (isStepFiltered) {
    if (activeStudioStep !== 3 && step3PendingCount > 0) {
      otherStepJumps.push({
        step: 3,
        label: '참여 국가',
        count: step3PendingCount,
      })
    }
    if (activeStudioStep !== 4 && step4PendingCount > 0 && hasActorsStep) {
      otherStepJumps.push({
        step: 4,
        label: actorsStepLabel,
        count: step4PendingCount,
      })
    }
    if (activeStudioStep !== 5 && step5PendingCount > 0) {
      otherStepJumps.push({
        step: 5,
        label: '맥락 · 위치',
        count: step5PendingCount,
      })
    }
  }

  const groundingKinds: ReadonlyArray<EventFormGroundingCheck['kind']> =
    !isStepFiltered
      ? ['date', 'country', 'person']
      : activeStudioStep === 2
        ? ['date']
        : activeStudioStep === 3
          ? ['country']
          : activeStudioStep === 4
            ? ['person']
            : []

  const batchReady = listBatchReadyAiCandidates({
    unmatchedParticipants,
    unmatchedMilitaryUnits,
    unmatchedPersons,
    unmatchedOrganizations,
    primaryParticipantModernId,
    primaryParticipantHistId,
  })
  const batchCandidateCount = Object.values(batchReady).reduce(
    (sum, items) => sum + items.length,
    0,
  )

  const handleBatchCreate = async (selected: AiBatchReady) => {
    if (batchCreating) return
    setBatchListOpen(false)
    setBatchCreating(true)
    setBatchProgress(null)
    try {
      await runBatchCreateAiCandidates({
        eventTitle,
        unmatchedParticipants: selected.countries,
        unmatchedMilitaryUnits: selected.units,
        unmatchedPersons: selected.persons,
        unmatchedOrganizations: selected.organizations,
        primaryParticipantModernId,
        primaryParticipantHistId,
        fallbackCountryForPerson,
        onLinkParticipant,
        onLinkMilitaryUnit,
        onLinkedPerson,
        onLinkOrganization,
        onProgress: (completed, total) => {
          setBatchProgress({ completed, total })
        },
        onInvalidateCountries: () => {
          void queryClient.invalidateQueries({
            queryKey: ['historical-countries'],
          })
          void queryClient.invalidateQueries({
            queryKey: ['historicalCountries'],
          })
          void queryClient.invalidateQueries({ queryKey: ['countries'] })
        },
        onInvalidateMilitaryUnits: () => {
          void queryClient.invalidateQueries({
            queryKey: militaryUnitQueryKeys.all,
          })
          void queryClient.invalidateQueries({ queryKey: ['military-units'] })
        },
        onInvalidateOrganizations: () => {
          void queryClient.invalidateQueries({ queryKey: ['organizations'] })
          void queryClient.invalidateQueries({ queryKey: ['companies'] })
          void queryClient.invalidateQueries({ queryKey: ['political-parties'] })
        },
      })
    } finally {
      setBatchCreating(false)
      setBatchProgress(null)
    }
  }

  const unmatchedPersonNames = unmatchedPersons.map(
    (personItem) => personItem.name,
  )
  const matchingGroundingChecks =
    !grounding.failed && groundingKinds.length > 0
      ? (grounding.result?.checks ?? []).filter((checkItem) =>
          groundingKinds.includes(checkItem.kind),
        )
      : []

  return (
    <SidebarShell aria-label="AI 도우미">
      <SidebarHead data-ai-assist-head>
        <LuSparkles size={16} aria-hidden />
        <h2>AI 도우미</h2>
        {onClose && (
          <CollapseSidebarBtn type="button" onClick={onClose} aria-label="AI 도우미 닫기" title="닫기">
            <FiX size={16} aria-hidden="true" />
          </CollapseSidebarBtn>
        )}
      </SidebarHead>

      <EventAiComposer
        seedText={initialPromptSeed || eventTitle}
        loading={aiLoading}
        scope={aiFillScope}
        onScopeChange={onAiFillScopeChange}
        overwrite={aiOverwrite}
        onOverwriteChange={onAiOverwriteChange}
        summary={aiLastSummary}
        filled={aiFilled}
        onJumpToFilled={onJumpToFilled}
        errorMessage={aiErrorMessage}
        diagnostics={aiDiagnostics}
        onRun={onRunAi}
        onUndo={onUndoAi}
      />

      {totalPendingCount === 0 && (aiLastSummary || hasGroundingInput) && !aiLoading && (
        <DoneLine>
          <FiCheck size={14} aria-hidden="true" />더 확인할 것이 없습니다
        </DoneLine>
      )}

      {(totalPendingCount > 0 || grounding.loading || matchingGroundingChecks.length > 0) && (
      <QueueCard aria-label="남은 확인">
        {totalPendingCount > 0 && (
          <QueueHeader>
            <QueueTitle>남은 확인 {totalPendingCount}</QueueTitle>
            <QueueHint>AI가 찾았지만 아직 등록되지 않은 자료입니다</QueueHint>
          </QueueHeader>
        )}

        {stagedRows.length > 0 && onShowFound && (
          <OtherSteps aria-label="이 단계에서 찾은 자료">
            {stagedRows.map(([kind, count]) => (
              <button key={kind} type="button" onClick={() => onShowFound(kind)}>
                <span>새 {AI_FOUND_LABEL[kind]}</span>
                <b>{count}</b>
                <FiChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </OtherSteps>
        )}

        {(showParticipantsSection ||
          showPersonsSection ||
          showMilitaryUnitsSection ||
          showOrganizationsSection ||
          showRelatedEventsSection) && (
          <QueueSections>
            {showParticipantsSection && (
              <QueueSection>
                <SectionHead>
                  <strong>새 나라 {unmatchedParticipants.length}</strong>
                  <ClearTextBtn type="button" onClick={onClearParticipants}>
                    모두 비우기
                  </ClearTextBtn>
                </SectionHead>
                <UnmatchedEntityCandidates
                  embedded
                  inlineMode
                  eventTitle={eventTitle}
                  participants={unmatchedParticipants}
                  organizations={[]}
                  eventYear={eventYear}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  onLinkParticipant={onLinkParticipant}
                  onLinkOrganization={onLinkOrganization}
                  onSkipParticipant={onSkipParticipant}
                  onSkipOrganization={() => undefined}
                  onDismiss={onClearParticipants}
                />
              </QueueSection>
            )}

            {showPersonsSection && (
              <QueueSection>
                <SectionHead>
                  <strong>새 인물 {unmatchedPersons.length}</strong>
                  <ClearTextBtn type="button" onClick={onClearPersons}>
                    모두 비우기
                  </ClearTextBtn>
                </SectionHead>
                <UnmatchedPersonCandidates
                  embedded
                  inlineMode
                  eventYear={eventYear}
                  candidates={unmatchedPersons}
                  eventTitle={eventTitle}
                  fallbackCountryFor={fallbackCountryForPerson}
                  countryNameOf={countryNameOf}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  onLinked={onLinkedPerson}
                  onDismiss={onClearPersons}
                  groundingFor={
                    grounding.result
                      ? (personName) =>
                          personGroundingOf(grounding, personName) ?? []
                      : undefined
                  }
                />
              </QueueSection>
            )}

            {showMilitaryUnitsSection && (
              <QueueSection>
                <SectionHead>
                  <strong>
                    새 부대 {unmatchedMilitaryUnits.length}
                  </strong>
                  <ClearTextBtn type="button" onClick={onClearMilitaryUnits}>
                    모두 비우기
                  </ClearTextBtn>
                </SectionHead>
                <UnmatchedMilitaryUnitCandidates
                  embedded
                  inlineMode
                  eventYear={eventYear}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  candidates={unmatchedMilitaryUnits}
                  defaultCountryId={primaryParticipantModernId}
                  defaultHistoricalCountryId={primaryParticipantHistId}
                  participantCountryIds={participantCountryIds}
                  participantHistoricalCountryIds={
                    participantHistoricalCountryIds
                  }
                  onLinkUnit={onLinkMilitaryUnit}
                  onSkipUnit={onSkipMilitaryUnit}
                />
              </QueueSection>
            )}

            {showOrganizationsSection && (
              <QueueSection>
                <SectionHead>
                  <strong>
                    새 기구·조직 {unmatchedOrganizations.length}
                  </strong>
                  <ClearTextBtn type="button" onClick={onClearOrganizations}>
                    모두 비우기
                  </ClearTextBtn>
                </SectionHead>
                <UnmatchedEntityCandidates
                  embedded
                  inlineMode
                  eventTitle={eventTitle}
                  defaultCountryId={primaryParticipantModernId}
                  defaultHistoricalCountryId={primaryParticipantHistId}
                  participants={[]}
                  organizations={unmatchedOrganizations}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  onLinkParticipant={onLinkParticipant}
                  onLinkOrganization={onLinkOrganization}
                  onSkipParticipant={() => undefined}
                  onSkipOrganization={onSkipOrganization}
                  onDismiss={onClearOrganizations}
                />
              </QueueSection>
            )}

            {showRelatedEventsSection && (
              <QueueSection>
                <SectionHead>
                  <strong>
                    앞뒤 사건 {unmatchedRelatedEvents.length}
                  </strong>
                  <ClearTextBtn type="button" onClick={onClearRelatedEvents}>
                    모두 비우기
                  </ClearTextBtn>
                </SectionHead>
                <UnmatchedEntityCandidates
                  embedded
                  inlineMode
                  eventTitle={eventTitle}
                  participants={[]}
                  organizations={[]}
                  relatedEvents={unmatchedRelatedEvents}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  onLinkParticipant={onLinkParticipant}
                  onLinkOrganization={onLinkOrganization}
                  onLinkRelatedEvent={onLinkRelatedEvent}
                  onQueueNextRelatedEvent={onQueueNextRelatedEvent}
                  queuedNextRelatedTitle={queuedNextRelatedTitle}
                  onSkipParticipant={() => undefined}
                  onSkipOrganization={() => undefined}
                  onSkipRelatedEvent={onSkipRelatedEvent}
                  onDismiss={onClearRelatedEvents}
                />
              </QueueSection>
            )}
          </QueueSections>
        )}

        {otherStepJumps.length > 0 && onJumpToStudioStep && (
          <OtherSteps aria-label="다른 단계에 남은 확인">
            {otherStepJumps.map((jumpItem) => (
              <button
                key={jumpItem.step}
                type="button"
                onClick={() => onJumpToStudioStep(jumpItem.step)}
              >
                <span>{jumpItem.label}</span>
                <b>{jumpItem.count}</b>
                <FiChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </OtherSteps>
        )}

        {batchCandidateCount > 0 && (
          <BatchCreateBtn
            type="button"
            disabled={batchCreating || aiLoading}
            onClick={() => setBatchListOpen(true)}
          >
            {batchCreating
              ? batchProgress && batchProgress.total > 0
                ? `등록하는 중 ${batchProgress.completed}/${batchProgress.total}`
                : '등록하는 중'
              : `새로 등록할 ${batchCandidateCount}건 보기`}
          </BatchCreateBtn>
        )}

        {(grounding.loading || matchingGroundingChecks.length > 0) && (
          <GroundingFooter>
            {grounding.loading ? (
              <GroundingLoadingText>
                아카이브 기록에서 근거를 대조하는 중…
              </GroundingLoadingText>
            ) : (
              <EventFormGroundingChecks
                grounding={grounding}
                kinds={groundingKinds}
                excludeLabels={unmatchedPersonNames}
              />
            )}
          </GroundingFooter>
        )}
      </QueueCard>
      )}
      {batchListOpen && (
        <AiBatchRegisterModal
          ready={batchReady}
          onClose={() => setBatchListOpen(false)}
          onRegister={(selected) => void handleBatchCreate(selected)}
        />
      )}
    </SidebarShell>
  )
}

const SidebarShell = styled.aside`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`

const SidebarHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#7c3aed')};

  h2 {
    flex: 1;
    margin: 0;
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 15px;
    font-weight: 700;
  }
`

const DoneLine = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
`

const CollapseSidebarBtn = styled.button`
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const QueueCard = styled.section`
  border-radius: 16px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff')};
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 11px;
`

const QueueHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const QueueTitle = styled.h3`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 14.5px;
  font-weight: 700;
`

const QueueHint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12px;
`

const BatchCreateBtn = styled.button`
  width: 100%;
  flex: none;
  height: 38px;
  padding: 0 12px;
  border-radius: 11px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.18)'
        : 'rgba(15, 23, 42, 0.15)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.035)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.07)'};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const QueueSections = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const QueueSection = styled.div`
  padding-top: 10px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.07)'};
  display: flex;
  flex-direction: column;
  gap: 6px;

  &:first-child {
    padding-top: 2px;
    border-top: none;
  }
`

const SectionHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  strong {
    font-size: 12px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const ClearTextBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
  }
`

const OtherSteps = styled.nav`
  display: flex;
  flex-direction: column;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 40px;
    padding: 0;
    border: none;
    background: none;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  span {
    flex: 1;
    color: ${({ theme }) => theme.colors.text.secondary};
    font-weight: 600;
    text-align: left;
  }
  b {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
  button:hover span {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const GroundingFooter = styled.div`
  padding-top: 10px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.07)'};
`

const GroundingLoadingText = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
