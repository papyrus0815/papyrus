/**
 * 인물 등록 4단계 — 인간관계. 인물을 저장한 **뒤에** 열린다(관계는 두 인물 id가 있어야 한다).
 *
 * 인물을 AI 초안으로 채웠다면 초안의 인간관계 후보(가족 제외, 최대 5명)를 먼저 보여 준다.
 * - 친밀도는 줄 안의 점(−2…+2)을 눌러 바로 조정한다. 같은 점을 다시 누르면 '기록 없음'.
 * - 상대를 인물 DB에서 찾은 후보는 [추가]로 바로 저장(찾은 후보가 둘 이상이면 [모두 추가]),
 *   신뢰·권력·격식까지 정하려면 [고쳐서]로 등록 창을 연다. 찾은 인물의 생몰을 이름 옆에 보여 동명이인을 가린다.
 * - 상대를 못 찾은 후보는 '미등록' — [인물 등록]으로 그 사람의 AI 인물 초안을 받아 인물 등록 창(모달 위 모달)에서
 *   등록하면 곧바로 이 관계까지 잇는다. 이미 다른 이름으로 있으면 [직접 고르기]로 등록 창에서 상대를 찾는다.
 *
 * 아래는 인물 상세의 인간관계 섹션을 그대로 쓴다(목록·추가·수정·삭제가 상세와 같다).
 * 목록 캐시 키는 ['person-detail', id, 'human-relationships'] — 섹션이 저장 뒤 ['person-detail', id]를
 * 무효화하므로 접두 일치로 함께 갱신된다.
 */
import { type ComponentType, useMemo, useRef, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { FiCheck, FiPlus, FiZap } from 'react-icons/fi'
import styled from 'styled-components'

import {
  type PersonFormAssistFamilyMember,
  type PersonFormAssistRelationship,
  type PersonFormAssistResponse,
  assistPersonForm,
} from '@/shared/api/ai-copilot'
import {
  AFFINITY_LEVELS,
  AFFINITY_SPECTRUM,
  AFFINITY_UNKNOWN_META,
  type PersonHumanRelationshipItem,
  createHumanRelationship,
  detectAffinityTagConflict,
  getHumanRelationships,
} from '@/shared/api/person-human-relationships'
import {
  type RelationshipCreatePreset,
  aiRelationshipMatchesRow,
  aiRelationshipPersonName,
  aiRelationshipPersonRequest,
  aiRelationshipRoleLabel,
  aiRelationshipTagLabels,
  buildRelationshipCreateFromAiSuggestion,
  formatAiMatchedLifespan,
  formatAiRelationshipPeriod,
  matchedPersonFromAiDraft,
  toRelationshipCreatePreset,
} from '@/shared/lib/person-ai-relationship'
import { notify } from '@/shared/ui/toast'
import {
  PersonHumanRelationshipsSection,
  formatRelationshipApiError,
} from '@/widgets/person/person-human-relationships-section/person-human-relationships-section'

export const personRelationshipsQueryKey = (personId: string) =>
  ['person-detail', personId, 'human-relationships'] as const

export interface PersonRelationshipStepPerson {
  id: string
  displayName: string
  /** 마지막으로 적용한 AI 초안의 인간관계 후보 */
  aiRelationships?: PersonFormAssistRelationship[]
}

/**
 * 미등록 상대를 등록할 인물 등록 창 — 인물 등록 모달이 자기 자신을 넘긴다
 * (이 단계가 그 모달 안에 있어서 직접 import하면 순환이 된다).
 */
export type PersonRegisterModalComponent = ComponentType<{
  isOpen: boolean
  onClose: () => void
  onViewDetail?: false
  initialAiDraft?: { prompt: string; response: PersonFormAssistResponse } | null
  onPersonCreated?: (personId: string) => void
}>

/** 아무것도 하지 않는 인물 클릭 — 등록 창 안에서 인물 링크가 다른 페이지로 넘어가지 않게(⌘클릭 새 탭은 그대로) */
const keepInModal = () => {}

export function PersonRelationshipStep({
  person,
  variant = 'created',
  PersonRegisterModal,
}: {
  person: PersonRelationshipStepPerson
  /** 있으면 미등록 상대에 [인물 등록]이 생긴다 */
  PersonRegisterModal?: PersonRegisterModalComponent
  /** created = 신규 등록 직후, edit = 인물 수정 모달(안내 문구만 다르다 — AI 후보는 넘어오면 둘 다 보인다) */
  variant?: 'created' | 'edit'
}) {
  const queryClient = useQueryClient()
  /** 이 단계에서 새로 등록한 상대 — 후보 번호 → 연결할 인물(미등록이 '찾음'으로 바뀐다) */
  const [registeredPeople, setRegisteredPeople] = useState<
    Record<number, PersonFormAssistFamilyMember>
  >({})
  // 수정 모달에서도 1단계에 AI 초안을 적용했으면 그 후보를 보여 준다(이미 있는 관계는 '추가됨')
  const aiSuggestions = useMemo(
    () =>
      (person.aiRelationships ?? []).map((suggestion, index) =>
        registeredPeople[index]
          ? { ...suggestion, matchedPerson: registeredPeople[index] }
          : suggestion,
      ),
    [person.aiRelationships, registeredPeople],
  )
  /** [인물 등록] — 초안을 받는 중인 후보, 초안을 채워 연 등록 창 */
  const [draftLoadingIndex, setDraftLoadingIndex] = useState<number | null>(null)
  const [registerTarget, setRegisterTarget] = useState<{
    index: number
    prompt: string
    response: PersonFormAssistResponse
  } | null>(null)
  /** 등록 창 하나에서 첫 저장만 잇는다(같은 창에서 '다른 인물 등록'으로 만든 사람은 이 관계와 무관) */
  const registerLinkedRef = useRef(false)
  /** 후보별 친밀도 조정값 — 키가 없으면 AI 값 */
  const [affinityOverrides, setAffinityOverrides] = useState<
    Record<number, number | null>
  >({})
  const [addingIndex, setAddingIndex] = useState<number | null>(null)
  const [bulkAdding, setBulkAdding] = useState(false)
  const [createPreset, setCreatePreset] =
    useState<RelationshipCreatePreset | null>(null)

  const { data: relationships, isLoading } = useQuery({
    queryKey: personRelationshipsQueryKey(person.id),
    queryFn: () => getHumanRelationships(person.id),
  })
  const rows: PersonHumanRelationshipItem[] = relationships ?? []

  const affinityOf = (index: number, suggestion: PersonFormAssistRelationship) =>
    index in affinityOverrides
      ? affinityOverrides[index]
      : suggestion.affinityLevel

  const setAffinity = (index: number, level: number | null) =>
    setAffinityOverrides((prev) => ({ ...prev, [index]: level }))

  const isAdded = (suggestion: PersonFormAssistRelationship) =>
    rows.some((row) => aiRelationshipMatchesRow(suggestion, row))

  /** 저장만 — 성공하면 true. 목록 갱신·알림은 부르는 쪽이 한다 */
  const createFromSuggestion = async (
    suggestion: PersonFormAssistRelationship,
    index: number,
  ): Promise<boolean> => {
    const body = buildRelationshipCreateFromAiSuggestion(
      suggestion,
      affinityOf(index, suggestion),
    )
    if (!body) return false
    await createHumanRelationship(person.id, body)
    if (suggestion.matchedPerson) {
      void queryClient.invalidateQueries({
        queryKey: ['person-detail', suggestion.matchedPerson.personId],
      })
    }
    return true
  }

  const refreshList = () =>
    queryClient.invalidateQueries({ queryKey: ['person-detail', person.id] })

  const addSuggestion = async (
    suggestion: PersonFormAssistRelationship,
    index: number,
  ) => {
    if (addingIndex !== null || bulkAdding) return
    setAddingIndex(index)
    try {
      if (await createFromSuggestion(suggestion, index)) {
        await refreshList()
        notify.success(
          `‘${aiRelationshipPersonName(suggestion)}’와(과)의 관계를 추가했습니다.`,
        )
      }
    } catch (error) {
      notify.error(formatRelationshipApiError(error))
    } finally {
      setAddingIndex(null)
    }
  }

  /** 상대를 찾았고 아직 없는 후보 — '모두 추가' 대상 */
  const addableIndexes = aiSuggestions
    .map((suggestion, index) => ({ suggestion, index }))
    .filter(({ suggestion }) => suggestion.matchedPerson && !isAdded(suggestion))

  /** 차례로 저장 — 하나가 실패해도(중복 등) 나머지는 계속하고, 끝에 한 번 알린다 */
  const addAllSuggestions = async () => {
    if (addingIndex !== null || bulkAdding || addableIndexes.length === 0) return
    setBulkAdding(true)
    let addedCount = 0
    const failures: string[] = []
    for (const { suggestion, index } of addableIndexes) {
      setAddingIndex(index)
      try {
        if (await createFromSuggestion(suggestion, index)) addedCount += 1
      } catch (error) {
        failures.push(
          `${aiRelationshipPersonName(suggestion)}: ${formatRelationshipApiError(error)}`,
        )
      }
    }
    setAddingIndex(null)
    await refreshList()
    setBulkAdding(false)
    if (addedCount > 0) notify.success(`관계 ${addedCount}건을 추가했습니다.`)
    if (failures.length > 0) notify.error(failures.join('\n'))
  }

  const startRegisterPerson = async (
    suggestion: PersonFormAssistRelationship,
    index: number,
  ) => {
    if (draftLoadingIndex !== null) return
    setDraftLoadingIndex(index)
    const request = aiRelationshipPersonRequest(suggestion, person.displayName)
    const prompt = request.promptOrText
    try {
      const response = await assistPersonForm(request)
      registerLinkedRef.current = false
      setRegisterTarget({ index, prompt, response })
    } catch (error) {
      notify.error(
        error instanceof Error && error.message
          ? `AI 인물 초안을 받지 못했습니다: ${error.message}`
          : 'AI 인물 초안을 받지 못했습니다.',
      )
    } finally {
      setDraftLoadingIndex(null)
    }
  }

  /** 등록 창에서 인물이 저장되면 — 후보를 그 인물로 바꾸고 관계까지 바로 잇는다 */
  const handleRegisteredPerson = async (personId: string) => {
    const target = registerTarget
    if (!target || !personId || registerLinkedRef.current) return
    registerLinkedRef.current = true
    const matchedPerson = matchedPersonFromAiDraft(personId, target.response)
    setRegisteredPeople((prev) => ({ ...prev, [target.index]: matchedPerson }))
    const source = person.aiRelationships?.[target.index]
    if (!source) return
    const suggestion = { ...source, matchedPerson }
    setAddingIndex(target.index)
    try {
      await createFromSuggestion(suggestion, target.index)
      await refreshList()
      notify.success(
        `‘${matchedPerson.name}’을(를) 등록하고 관계까지 이었습니다.`,
      )
    } catch (error) {
      notify.error(
        `인물은 등록했지만 관계를 잇지 못했습니다: ${formatRelationshipApiError(error)}`,
      )
    } finally {
      setAddingIndex(null)
    }
  }

  const openWithSuggestion = (
    suggestion: PersonFormAssistRelationship,
    index: number,
  ) => {
    // 새 객체라 섹션이 같은 후보를 두 번 눌러도 다시 연다
    setCreatePreset(
      toRelationshipCreatePreset(suggestion, affinityOf(index, suggestion)),
    )
  }

  return (
    <StepRoot
      data-testid="person-relationship-step"
      aria-labelledby="person-relationship-step-heading"
    >
      <StepTopBar>
        <StepTitleRow>
          <StepCounterText>4 / 4</StepCounterText>
          <StepHeading id="person-relationship-step-heading">
            인간관계
          </StepHeading>
          {variant === 'created' && <OptionalPill>선택 사항</OptionalPill>}
        </StepTitleRow>
      </StepTopBar>

      <StepNote>
        {variant === 'created' ? (
          <>
            <strong>{person.displayName}</strong>과(와) 관계가 분명한 사람 —
            스승·제자, 맹우, 후원자, 정적, 라이벌 — 을 기록합니다. 가족은
            2단계에서 이미 다뤘습니다. 없으면 <strong>완료</strong>를 누르면
            됩니다.
          </>
        ) : (
          <>
            인간관계는 추가하거나 고칠 때마다 <strong>바로 저장</strong>됩니다.
          </>
        )}
      </StepNote>

      {aiSuggestions.length > 0 && (
        <ListSection aria-label="AI가 찾은 인간관계 후보">
          <ListHeading>
            <AiMark aria-hidden="true">
              <FiZap size={13} />
            </AiMark>
            AI가 찾은 후보
            <ListCount>{aiSuggestions.length}</ListCount>
            {addableIndexes.length >= 2 && (
              <AddAllBtn
                type="button"
                onClick={() => void addAllSuggestions()}
                disabled={addingIndex !== null || bulkAdding}
                title="인물 DB에서 찾은 후보를 지금 친밀도 그대로 모두 추가합니다"
              >
                <FiPlus size={13} aria-hidden="true" />
                {bulkAdding
                  ? '추가 중…'
                  : `찾은 후보 모두 추가 (${addableIndexes.length})`}
              </AddAllBtn>
            )}
          </ListHeading>
          <AiHint>
            친밀도 점을 눌러 조정한 뒤 추가하세요. 신뢰·권력·격식은{' '}
            <strong>고쳐서</strong>에서 정합니다. 인물 DB에 없는 상대는{' '}
            <strong>직접 고르기</strong>로 등록 창에서 찾습니다.
          </AiHint>
          <SuggestionList>
            {aiSuggestions.map((suggestion, index) => {
              const displayName = aiRelationshipPersonName(suggestion)
              const roleLabel = aiRelationshipRoleLabel(suggestion)
              const affinity = affinityOf(index, suggestion)
              const conflict = detectAffinityTagConflict(
                affinity,
                suggestion.tags,
              )
              const added = isAdded(suggestion)
              const unmatched = !suggestion.matchedPerson
              const lifespan = formatAiMatchedLifespan(suggestion.matchedPerson)
              const adding = addingIndex === index
              const period = formatAiRelationshipPeriod(suggestion)
              const meta = [
                ...aiRelationshipTagLabels(suggestion.tags),
                period,
              ].filter(Boolean)
              return (
                <SuggestionItem
                  key={`${suggestion.personName}-${index}`}
                  data-testid="relationship-suggestion"
                >
                  <KindTag $mentor={suggestion.relationshipType === 'MENTOR'}>
                    {roleLabel ?? '일반'}
                  </KindTag>
                  <SuggestionMain>
                    <SuggestionTitleRow>
                      <SuggestionName>{displayName}</SuggestionName>
                      {lifespan && (
                        <SuggestionLifespan
                          title={`인물 DB에서 찾은 ‘${displayName}’의 생몰 — 다른 사람이면 고쳐서에서 바꾸세요`}
                        >
                          {lifespan}
                        </SuggestionLifespan>
                      )}
                      {unmatched && (
                        <UnmatchedPill title="인물 DB에서 찾지 못했습니다">
                          미등록
                        </UnmatchedPill>
                      )}
                    </SuggestionTitleRow>
                    {meta.length > 0 && (
                      <SuggestionMeta>{meta.join(' · ')}</SuggestionMeta>
                    )}
                    {suggestion.note && (
                      <SuggestionNote title={suggestion.note}>
                        {suggestion.note}
                      </SuggestionNote>
                    )}
                    {conflict && !added && (
                      <ConflictText role="note">{conflict}</ConflictText>
                    )}
                  </SuggestionMain>
                  <AffinityDots
                    value={affinity}
                    disabled={added || adding || bulkAdding}
                    onChange={(level) => setAffinity(index, level)}
                    personLabel={displayName}
                  />
                  {added ? (
                    <AddedMark>
                      <FiCheck size={13} aria-hidden="true" />
                      추가됨
                    </AddedMark>
                  ) : (
                    <SuggestionActions>
                      <TextActionBtn
                        type="button"
                        onClick={() => openWithSuggestion(suggestion, index)}
                        disabled={adding || bulkAdding}
                      >
                        {unmatched ? '직접 고르기' : '고쳐서'}
                      </TextActionBtn>
                      {unmatched && PersonRegisterModal && (
                        <AddSuggestionBtn
                          type="button"
                          onClick={() => void startRegisterPerson(suggestion, index)}
                          disabled={draftLoadingIndex !== null || bulkAdding}
                          aria-label={`${displayName} 인물 등록`}
                          title="이 사람의 AI 인물 초안을 받아 등록 창을 엽니다. 저장하면 관계까지 잇습니다"
                        >
                          <FiPlus size={13} aria-hidden="true" />
                          {draftLoadingIndex === index ? '초안 받는 중…' : '인물 등록'}
                        </AddSuggestionBtn>
                      )}
                      {!unmatched && (
                        <AddSuggestionBtn
                          type="button"
                          onClick={() => void addSuggestion(suggestion, index)}
                          disabled={addingIndex !== null || bulkAdding}
                          aria-label={`${displayName} 관계 추가`}
                        >
                          <FiPlus size={13} aria-hidden="true" />
                          {adding ? '추가 중…' : '추가'}
                        </AddSuggestionBtn>
                      )}
                    </SuggestionActions>
                  )}
                </SuggestionItem>
              )
            })}
          </SuggestionList>
        </ListSection>
      )}

      {isLoading ? (
        <LoadingText>관계를 불러오는 중…</LoadingText>
      ) : (
        <PersonHumanRelationshipsSection
          personId={person.id}
          relationships={rows}
          createPreset={createPreset}
          onPersonClick={keepInModal}
          embedded
        />
      )}

      {PersonRegisterModal && registerTarget && (
        <PersonRegisterModal
          isOpen
          onClose={() => setRegisterTarget(null)}
          onViewDetail={false}
          initialAiDraft={{
            prompt: registerTarget.prompt,
            response: registerTarget.response,
          }}
          onPersonCreated={(personId) => void handleRegisteredPerson(personId)}
        />
      )}
    </StepRoot>
  )
}

/** 친밀도 −2…+2 다섯 점 — 같은 점을 다시 누르면 '기록 없음'(null) */
function AffinityDots({
  value,
  onChange,
  disabled,
  personLabel,
}: {
  value: number | null
  onChange: (level: number | null) => void
  disabled?: boolean
  personLabel: string
}) {
  const current =
    value == null ? AFFINITY_UNKNOWN_META.label : AFFINITY_SPECTRUM[value]?.label
  return (
    <AffinityGroup
      role="radiogroup"
      aria-label={`${personLabel} 친밀도 (현재: ${current})`}
      title={`친밀도: ${current} — 같은 점을 다시 누르면 기록 없음`}
    >
      {AFFINITY_LEVELS.map((level) => {
        const selected = value === level
        return (
          <AffinityDot
            key={level}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={AFFINITY_SPECTRUM[level].label}
            $level={level}
            $selected={selected}
            disabled={disabled}
            onClick={() => onChange(selected ? null : level)}
          >
            {AFFINITY_SPECTRUM[level].short}
          </AffinityDot>
        )
      })}
    </AffinityGroup>
  )
}

const StepRoot = styled.section`
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  max-width: 910px;
  margin: 0 auto;
  padding: 4px 0 24px;
`

const StepTopBar = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const StepTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
  min-width: 0;
`

/** 재위·재임 단계 머리의 '3 / 4'와 같은 칩 */
const StepCounterText = styled.span`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#fafafa'};
  font-size: 11.5px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const StepHeading = styled.h2`
  margin: 0;
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
`

const OptionalPill = styled.span`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(0, 0, 0, 0.05)'};
`

/** 안내 — 상자 없이 본문 한 단락(카드 안 카드를 만들지 않는다) */
const StepNote = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const ListSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const ListHeading = styled.h3`
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 14px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ListCount = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.24)'
      : 'rgba(128, 128, 128, 0.12)'};
`

const AiMark = styled.span`
  display: inline-flex;
  color: ${({ theme }) => theme.colors.primary};
`

const AiHint = styled.p`
  margin: -4px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
  word-break: keep-all;

  strong {
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

/** 후보 목록 — 줄 사이 선만(재위·재임 단계 목록과 같은 모양) */
const SuggestionList = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const SuggestionItem = styled.li`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 2px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  @media (max-width: 720px) {
    flex-wrap: wrap;
  }
`

const KindTag = styled.span<{ $mentor: boolean }>`
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  height: 22px;
  margin-top: 1px;
  padding: 0 8px;
  border-radius: 6px;
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ $mentor, theme }) =>
    $mentor
      ? theme.mode === 'dark'
        ? '#e8e8e8' : '#171717'
      : theme.colors.text.secondary};
  background: ${({ $mentor, theme }) =>
    $mentor
      ? `rgba(26, 115, 232, ${theme.mode === 'dark' ? 0.22 : 0.1})`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.05)'};
`

const SuggestionMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
`

const SuggestionTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
`

const SuggestionName = styled.span`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const SuggestionLifespan = styled.span`
  flex-shrink: 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 목록 제목 줄 오른쪽 끝 — 작은 테두리 단추(채운 [추가]보다 한 단계 약하게) */
const AddAllBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  margin-left: auto;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: ${({ theme }) => theme.colors.primary};
    outline: none;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const UnmatchedPill = styled.span`
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
`

const SuggestionMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const SuggestionNote = styled.span`
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: keep-all;
`

const ConflictText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
`

const AffinityGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
`

const affinityRgb = (level: number) =>
  level < 0 ? '220, 38, 38' : level > 0 ? '5, 150, 105' : '100, 116, 139'

const AffinityDot = styled.button<{ $level: number; $selected: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 24px;
  padding: 0 4px;
  border-radius: 6px;
  border: 1px solid
    ${({ $level, $selected, theme }) =>
      $selected ? `rgba(${affinityRgb($level)}, 0.6)` : theme.colors.border.light};
  background: ${({ $level, $selected, theme }) =>
    $selected
      ? `rgba(${affinityRgb($level)}, ${theme.mode === 'dark' ? 0.24 : 0.12})`
      : 'transparent'};
  color: ${({ $level, $selected, theme }) =>
    $selected ? `rgb(${affinityRgb($level)})` : theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background-color 0.12s ease,
    color 0.12s ease;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: ${({ $level }) => `rgba(${affinityRgb($level)}, 0.6)`};
    color: ${({ $level }) => `rgb(${affinityRgb($level)})`};
    outline: none;
  }

  &:disabled {
    cursor: default;
    opacity: ${({ $selected }) => ($selected ? 1 : 0.45)};
  }
`

const SuggestionActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

const TextActionBtn = styled.button`
  height: 30px;
  padding: 0 8px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    color: ${({ theme }) => theme.colors.primary};
    outline: none;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const AddSuggestionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 11px;
  border: none;
  border-radius: 7px;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const AddedMark = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
`

const LoadingText = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
