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
import { FiArrowRight, FiCheck, FiX, FiZap } from 'react-icons/fi'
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
import { AiFormAssistPanel } from '@/shared/ui/ai-form-assist-bar'
import type { CountryPickerProps } from '@/shared/ui/country-picker'

import {
  countBatchReadyAiCandidates,
  runBatchCreateAiCandidates,
} from '../lib/batch-create-ai-candidates'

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

const STEP_TITLE_KO: Record<2 | 3 | 4 | 5, string> = {
  2: '2. 기본 정보',
  3: '3. 참여 국가',
  4: '4. 진영 · 인물',
  5: '5. 맥락 · 위치',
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
}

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
}: EventAiStudioSidebarProps) {
  const queryClient = useQueryClient()
  const [batchCreating, setBatchCreating] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{
    completed: number
    total: number
  } | null>(null)
  const [queueViewMode, setQueueViewMode] = useState<'step' | 'all'>('step')

  const step3PendingCount = unmatchedParticipants.length
  const step4PendingCount =
    unmatchedPersons.length +
    unmatchedOrganizations.length +
    unmatchedMilitaryUnits.length
  const step5PendingCount = unmatchedRelatedEvents.length
  const totalPendingCount =
    step3PendingCount + step4PendingCount + step5PendingCount

  const isStepFiltered =
    queueViewMode === 'step' && activeStudioStep >= 2 && activeStudioStep <= 5

  const currentStepPendingCount =
    activeStudioStep === 3
      ? step3PendingCount
      : activeStudioStep === 4
        ? step4PendingCount
        : activeStudioStep === 5
          ? step5PendingCount
          : 0

  const showParticipantsSection =
    unmatchedParticipants.length > 0 &&
    (!isStepFiltered || activeStudioStep === 3)
  const showPersonsSection =
    unmatchedPersons.length > 0 && (!isStepFiltered || activeStudioStep === 4)
  const showMilitaryUnitsSection =
    unmatchedMilitaryUnits.length > 0 &&
    (!isStepFiltered || activeStudioStep === 4)
  const showOrganizationsSection =
    unmatchedOrganizations.length > 0 &&
    (!isStepFiltered || activeStudioStep === 4)
  const showRelatedEventsSection =
    unmatchedRelatedEvents.length > 0 &&
    (!isStepFiltered || activeStudioStep === 5)

  const visiblePendingCount = isStepFiltered
    ? currentStepPendingCount
    : totalPendingCount

  const otherStepJumps: Array<{
    step: 3 | 4 | 5
    label: string
    count: number
  }> = []
  if (isStepFiltered) {
    if (activeStudioStep !== 3 && step3PendingCount > 0) {
      otherStepJumps.push({
        step: 3,
        label: '3. 참여 국가',
        count: step3PendingCount,
      })
    }
    if (activeStudioStep !== 4 && step4PendingCount > 0 && hasActorsStep) {
      otherStepJumps.push({
        step: 4,
        label: `4. ${actorsStepLabel}`,
        count: step4PendingCount,
      })
    }
    if (activeStudioStep !== 5 && step5PendingCount > 0) {
      otherStepJumps.push({
        step: 5,
        label: hasActorsStep ? '5. 맥락 · 위치' : '4. 맥락 · 위치',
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

  const batchCandidateCount = countBatchReadyAiCandidates({
    unmatchedParticipants,
    unmatchedMilitaryUnits,
    unmatchedPersons,
    unmatchedOrganizations,
    primaryParticipantModernId,
    primaryParticipantHistId,
  })

  const handleBatchCreateReady = async () => {
    if (batchCreating || batchCandidateCount === 0) return
    setBatchCreating(true)
    setBatchProgress({ completed: 0, total: batchCandidateCount })
    try {
      await runBatchCreateAiCandidates({
        eventTitle,
        unmatchedParticipants,
        unmatchedMilitaryUnits,
        unmatchedPersons,
        unmatchedOrganizations,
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

  const stepHeaderLabel =
    activeStudioStep === 4
      ? `4. ${actorsStepLabel}`
      : activeStudioStep === 5 && !hasActorsStep
        ? '4. 맥락 · 위치'
        : activeStudioStep >= 2
          ? STEP_TITLE_KO[activeStudioStep as 2 | 3 | 4 | 5]
          : '전체'

  return (
    <SidebarShell aria-label="AI 초안 및 미등록 항목 확인 사이드바">
      <ScopeBar role="radiogroup" aria-label="AI 채우기 범위">
        <ScopeLabel>채우기 범위</ScopeLabel>
        <ScopeRightControls>
          <ScopeSegment>
            <ScopePill
              type="button"
              role="radio"
              aria-checked={aiFillScope === 'full'}
              $active={aiFillScope === 'full'}
              onClick={() => onAiFillScopeChange('full')}
              title="제목·기간·참여국은 물론 진영·핵심 인물·군부대·조약·연관 사건까지 한 번에 채웁니다"
            >
              전체 구성
            </ScopePill>
            <ScopePill
              type="button"
              role="radio"
              aria-checked={aiFillScope === 'basic'}
              $active={aiFillScope === 'basic'}
              onClick={() => onAiFillScopeChange('basic')}
              title="제목·기간·분야·참여국·위치 등 기본 골격만 채우고 인물·부대·조직 후보는 생략합니다"
            >
              기본 골격만
            </ScopePill>
          </ScopeSegment>
          {onClose && (
            <CollapseSidebarBtn
              type="button"
              onClick={onClose}
              aria-label="우측 AI 사이드바 접기"
              title="AI 사이드바 접기 (상단 AI 도우미 버튼으로 언제든 다시 열 수 있습니다)"
            >
              <FiX size={14} aria-hidden="true" />
            </CollapseSidebarBtn>
          )}
        </ScopeRightControls>
      </ScopeBar>

      <AiFormAssistPanel
        isOpen
        hideCloseButton
        loading={aiLoading}
        title="AI 사건 초안 스튜디오"
        subtitle={
          aiFillScope === 'basic'
            ? '제목·기간·분야·참여국·위치 등 핵심 골격만 빠르게 채웁니다.'
            : '사건명·설명·사료 원문을 넣으면 각 단계 양식을 채우고, 지금 보고 있는 단계의 미등록 후보만 아래에 보여 줍니다.'
        }
        placeholder="사건명이나 설명·사료 원문을 붙여넣으세요..."
        initialSeedText={initialPromptSeed || eventTitle}
        overwriteExisting={aiOverwrite}
        onOverwriteChange={onAiOverwriteChange}
        onRun={onRunAi}
        onClose={() => undefined}
        lastSummaryNote={aiLastSummary}
        errorMessage={aiErrorMessage}
        diagnosticNotes={aiDiagnostics}
        onUndo={onUndoAi}
      />

      <QueueCard aria-label="확인이 필요한 항목 큐">
        <QueueHeader>
          <QueueTitleGroup>
            <QueueTitle>
              {isStepFiltered
                ? `${stepHeaderLabel} 확인 항목`
                : '전체 확인 항목'}
            </QueueTitle>
            <QueueCountBadge $active={visiblePendingCount > 0}>
              {visiblePendingCount}
            </QueueCountBadge>
          </QueueTitleGroup>

          {activeStudioStep >= 2 && totalPendingCount > 0 && (
            <FilterToggleGroup role="group" aria-label="확인 항목 표시 범위">
              <FilterToggleBtn
                type="button"
                $active={queueViewMode === 'step'}
                onClick={() => setQueueViewMode('step')}
              >
                이 단계 ({currentStepPendingCount})
              </FilterToggleBtn>
              <FilterToggleBtn
                type="button"
                $active={queueViewMode === 'all'}
                onClick={() => setQueueViewMode('all')}
              >
                전체 ({totalPendingCount})
              </FilterToggleBtn>
            </FilterToggleGroup>
          )}
        </QueueHeader>

        {batchCandidateCount > 0 &&
          (!isStepFiltered ||
            activeStudioStep === 2 ||
            activeStudioStep === 3 ||
            activeStudioStep === 4) && (
            <BatchCreateBtn
              type="button"
              disabled={batchCreating || aiLoading}
              onClick={() => {
                void handleBatchCreateReady()
              }}
              title="기존 중복 의심 후보가 없는 신규 국가·인물·군부대·기업·조직·정당을 AI 초안으로 한 번에 생성하고 양식에 연결합니다"
            >
              <FiZap size={12} aria-hidden="true" />
              {batchCreating
                ? batchProgress && batchProgress.total > 0
                  ? `일괄 생성·연결 중 (${batchProgress.completed}/${batchProgress.total})…`
                  : '일괄 생성·연결 중…'
                : `확실한 후보 ${batchCandidateCount}건 한 번에 생성`}
            </BatchCreateBtn>
          )}

        {visiblePendingCount === 0 ? (
          <EmptyQueueState>
            {totalPendingCount === 0 ? (
              aiLastSummary || hasGroundingInput ? (
                <>
                  <DoneBadge>
                    <FiCheck size={12.5} aria-hidden="true" />
                    모든 단계의 미등록 후보가 정리되었습니다
                  </DoneBadge>
                  <span>상단 사건 등록 버튼으로 바로 저장할 수 있습니다.</span>
                </>
              ) : (
                <span>
                  위 입력칸에서 AI 채우기를 실행하면 각 단계 양식이 자동으로 채워지고, 현재 보고 있는 단계의 미등록 후보만 이곳에 나타납니다.
                </span>
              )
            ) : (
              <>
                <DoneBadge>
                  <FiCheck size={12.5} aria-hidden="true" />이 단계에는 미등록 후보가 없습니다
                </DoneBadge>
                <span>
                  지금 바로 사건을 등록하거나, 아래 다른 단계의 후보만 골라 확인할 수 있습니다.
                </span>
              </>
            )}
          </EmptyQueueState>
        ) : (
          <QueueSections>
            {showParticipantsSection && (
              <QueueSection>
                <SectionHead>
                  <strong>미등록 참여국 ({unmatchedParticipants.length})</strong>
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
                  <strong>미등록 인물 ({unmatchedPersons.length})</strong>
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
                    미등록 군부대·사령부 ({unmatchedMilitaryUnits.length})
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
                    미등록 조직·정당·기업 ({unmatchedOrganizations.length})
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
                    선행·후속 연관 사건 후보 ({unmatchedRelatedEvents.length})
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
          <OtherStepsBar aria-label="다른 단계 미등록 항목 바로가기">
            <OtherStepsLabel>다른 단계 확인 대기</OtherStepsLabel>
            <OtherStepsChips>
              {otherStepJumps.map((jumpItem) => (
                <OtherStepJumpBtn
                  key={jumpItem.step}
                  type="button"
                  onClick={() => onJumpToStudioStep(jumpItem.step)}
                >
                  <span>{jumpItem.label}</span>
                  <b>{jumpItem.count}</b>
                  <FiArrowRight size={11.5} aria-hidden="true" />
                </OtherStepJumpBtn>
              ))}
            </OtherStepsChips>
          </OtherStepsBar>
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
    </SidebarShell>
  )
}

const SidebarShell = styled.aside`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`

const ScopeBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
  border: none;
  background: transparent;
`

const ScopeLabel = styled.span`
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ScopeRightControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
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

const ScopeSegment = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.06)'};
`

const ScopePill = styled.button<{ $active: boolean }>`
  height: 25px;
  padding: 0 11px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 650 : 500)};
  cursor: pointer;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#262932'
        : '#ffffff'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
`

const QueueCard = styled.section`
  border-radius: 16px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.045)'
      : 'rgba(15, 23, 42, 0.032)'};
  padding: 14px 15px;
  display: flex;
  flex-direction: column;
  gap: 11px;
`

const QueueHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
`

const QueueTitleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
`

const QueueTitle = styled.h3`
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const QueueCountBadge = styled.span<{ $active: boolean }>`
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#e5e7eb'
        : '#111827'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#111827'
        : '#ffffff'
      : theme.colors.text.tertiary};
`

const FilterToggleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.055)'};
`

const FilterToggleBtn = styled.button<{ $active: boolean }>`
  height: 22px;
  padding: 0 9px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 11px;
  font-weight: ${({ $active }) => ($active ? 700 : 500)};
  cursor: pointer;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#262932'
        : '#ffffff'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
`

const BatchCreateBtn = styled.button`
  width: 100%;
  height: 30px;
  padding: 0 12px;
  border-radius: 9px;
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
  font-size: 11.5px;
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

const EmptyQueueState = styled.div`
  padding: 8px 2px 2px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DoneBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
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

const OtherStepsBar = styled.div`
  padding-top: 10px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.07)'};
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const OtherStepsLabel = styled.span`
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const OtherStepsChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const OtherStepJumpBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.12)'};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;

  b {
    font-weight: 700;
  }

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.045)'};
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
