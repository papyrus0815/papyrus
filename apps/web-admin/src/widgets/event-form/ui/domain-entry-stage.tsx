import React, { useEffect, useMemo, useRef, useState } from 'react'

import {
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiChevronDown,
  FiSearch,
  FiX,
} from 'react-icons/fi'
import styled, { keyframes, useTheme } from 'styled-components'
import { activeInk } from '@/pages/events/create/event-create.styles'

import {
  DOMAIN_SUBTYPES,
  EVENT_TYPES,
  type EventFacetKey,
  FACET_LABEL,
  type EventTypeKey,
  defaultDomainForType,
  subtypesForDomain,
} from '@/entities/event/model/event-type-registry'
import {
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  type EventDomainKey,
  isEventDomainKey,
} from '@/entities/event/model/event-domain'

const DOMAIN_SHORT_DESC: Record<EventDomainKey, string> = {
  POLITICS: '정권 교체 · 법령 제정 · 선거 · 체제 개편',
  DIPLOMACY: '조약 체결 · 정상회담 · 동맹 · 외교 관계',
  MILITARY: '전쟁 · 전투 · 군사 작전 · 교전 진영',
  ECONOMY: '금융 위기 · 통상 · 기업 · 산업과 시장',
  SOCIETY: '시민 운동 · 봉기 · 재해 · 사회 변화',
  CULTURE: '예술 사조 · 저작 출판 · 건축 · 문화유산',
  RELIGION: '공의회 · 종교개혁 · 교리 논쟁 · 포교',
  SCIENCE: '과학 발견 · 발명 · 우주 탐사 · 기술 혁신',
  OTHER: '분류 경계를 넘는 복합 사건 · 자유 기록',
}

const DEFERRED_STAGE_FACETS: ReadonlySet<EventFacetKey> = new Set([
  'metrics',
  'military',
  'cabinets',
  'participants',
])

function compactExamples(raw: string): string {
  const parts = raw
    .split('·')
    .map((item) => item.trim())
    .filter(Boolean)
  return parts.slice(0, 3).join(' · ')
}

export interface DomainEntryStageProps {
  selectedDomain: EventDomainKey | ''
  selectedType: EventTypeKey | null
  hasExistingContent?: boolean
  aiLoading?: boolean
  /** 내부 1단계(분야) ↔ 2단계(세부 분야) 전환 통지 (모달 헤더 4단계 스테퍼 동기화용) */
  onSubStepChange?: (subStep: 1 | 2, domainKey: EventDomainKey | null) => void
  /** 외부(모달 헤더 1단계 알약 클릭 등)에서 강제로 맞출 하위 단계 */
  requestedSubStep?: { step: 1 | 2; seq: number } | null
  onSelectDomain: (domain: EventDomainKey) => void
  onSelectSubtype: (domain: EventDomainKey, subtype: EventTypeKey) => void
  onSkipToForm: () => void
  /** 검색창에 사건명을 입력했을 때 분야 자동 판정 + 3·4단계 AI 초안 채우기로 직행 */
  onAiQuickStart?: (query: string) => void
}

const INITIAL_VISIBLE_SUBTYPES = 9

type StageSearchMatch =
  | {
      kind: 'subtype'
      domainKey: EventDomainKey
      subtypeKey: EventTypeKey
      score: number
    }
  | {
      kind: 'domain'
      domainKey: EventDomainKey
      score: number
    }

export const DomainEntryStage: React.FC<DomainEntryStageProps> = ({
  selectedDomain,
  selectedType,
  hasExistingContent = false,
  aiLoading = false,
  onSubStepChange,
  requestedSubStep = null,
  onSelectDomain,
  onSelectSubtype,
  onSkipToForm,
  onAiQuickStart,
}) => {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const [activeDomainStep, setActiveDomainStep] = useState<EventDomainKey | null>(
    () =>
      isEventDomainKey(selectedDomain) && Boolean(DOMAIN_SUBTYPES[selectedDomain]?.length)
        ? selectedDomain
        : null,
  )
  const [showAllSubtypes, setShowAllSubtypes] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (!requestedSubStep) return
    if (requestedSubStep.step === 1) {
      setActiveDomainStep(null)
      setShowAllSubtypes(false)
    } else if (
      requestedSubStep.step === 2 &&
      isEventDomainKey(selectedDomain) &&
      Boolean(DOMAIN_SUBTYPES[selectedDomain]?.length)
    ) {
      setActiveDomainStep(selectedDomain)
    }
  }, [requestedSubStep, selectedDomain])

  useEffect(() => {
    onSubStepChange?.(activeDomainStep ? 2 : 1, activeDomainStep)
  }, [activeDomainStep, onSubStepChange])

  const trimmedQuery = searchQuery.trim()
  const normalizedQuery = trimmedQuery.toLowerCase()

  const handlePickFirstStepDomain = (domainKey: EventDomainKey) => {
    const hasDedicatedSubtypes = Boolean(DOMAIN_SUBTYPES[domainKey]?.length)
    setSearchQuery('')
    if (!hasDedicatedSubtypes) {
      onSelectDomain(domainKey)
      return
    }
    setShowAllSubtypes(false)
    setActiveDomainStep(domainKey)
  }

  const searchMatches = useMemo<StageSearchMatch[]>(() => {
    if (!normalizedQuery) return []
    const results: StageSearchMatch[] = []

    const allSubtypeKeys = Object.keys(EVENT_TYPES) as EventTypeKey[]
    for (const subtypeKey of allSubtypeKeys) {
      const typeDef = EVENT_TYPES[subtypeKey]
      const preferredDomain =
        activeDomainStep &&
        subtypesForDomain(activeDomainStep).primary.includes(subtypeKey)
          ? activeDomainStep
          : (defaultDomainForType(subtypeKey) ?? typeDef.defaultDomain)
      const domainDef = EVENT_DOMAINS[preferredDomain]
      const labelLower = typeDef.label.toLowerCase()
      const shortLower = typeDef.short.toLowerCase()
      const examplesLower = typeDef.examples.toLowerCase()
      const domainLabelLower = domainDef.label.toLowerCase()
      const keyLower = subtypeKey.toLowerCase()

      let score = 0
      if (labelLower === normalizedQuery || shortLower === normalizedQuery) {
        score = 100
      } else if (
        labelLower.startsWith(normalizedQuery) ||
        shortLower.startsWith(normalizedQuery)
      ) {
        score = 88
      } else if (
        labelLower.includes(normalizedQuery) ||
        shortLower.includes(normalizedQuery)
      ) {
        score = 76
      } else if (examplesLower.includes(normalizedQuery)) {
        score = 62
      } else if (domainLabelLower.includes(normalizedQuery)) {
        score = 44
      } else if (keyLower.includes(normalizedQuery)) {
        score = 36
      }

      if (score > 0) {
        if (activeDomainStep && preferredDomain === activeDomainStep) {
          score += 5
        }
        results.push({
          kind: 'subtype',
          domainKey: preferredDomain,
          subtypeKey,
          score,
        })
      }
    }

    for (const domainKey of EVENT_DOMAIN_ORDER) {
      const def = EVENT_DOMAINS[domainKey]
      const labelLower = def.label.toLowerCase()
      const descLower = DOMAIN_SHORT_DESC[domainKey].toLowerCase()
      const taglineLower = def.tagline.toLowerCase()
      const keyLower = domainKey.toLowerCase()

      let score = 0
      if (labelLower === normalizedQuery) {
        score = 94
      } else if (labelLower.startsWith(normalizedQuery)) {
        score = 82
      } else if (labelLower.includes(normalizedQuery)) {
        score = 70
      } else if (
        descLower.includes(normalizedQuery) ||
        taglineLower.includes(normalizedQuery)
      ) {
        score = 54
      } else if (keyLower.includes(normalizedQuery)) {
        score = 32
      }

      if (score > 0) {
        results.push({
          kind: 'domain',
          domainKey,
          score,
        })
      }
    }

    return results
      .sort((leftItem, rightItem) => rightItem.score - leftItem.score)
      .slice(0, 12)
  }, [normalizedQuery, activeDomainStep])

  const triggerSearchMatch = (match: StageSearchMatch) => {
    if (match.kind === 'subtype') {
      setSearchQuery('')
      onSelectSubtype(match.domainKey, match.subtypeKey)
    } else {
      handlePickFirstStepDomain(match.domainKey)
    }
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (activeDomainStep && event.key === 'Backspace') {
        event.preventDefault()
        setActiveDomainStep(null)
        setShowAllSubtypes(false)
        return
      }
      const num = Number.parseInt(event.key, 10)
      if (Number.isNaN(num) || num < 1 || num > 9) return

      if (!activeDomainStep) {
        const pickedDomain = EVENT_DOMAIN_ORDER[num - 1]
        if (pickedDomain) {
          event.preventDefault()
          handlePickFirstStepDomain(pickedDomain)
        }
      } else {
        const domainSubtypes = subtypesForDomain(activeDomainStep).primary
        const pickedSubtype = domainSubtypes[num - 1]
        if (pickedSubtype) {
          event.preventDefault()
          onSelectSubtype(activeDomainStep, pickedSubtype)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeDomainStep, onSelectDomain, onSelectSubtype])

  const activeDomainDef = activeDomainStep ? EVENT_DOMAINS[activeDomainStep] : null
  const ActiveDomainIcon = activeDomainDef?.Icon ?? null
  const primarySubtypes = activeDomainStep
    ? subtypesForDomain(activeDomainStep).primary
    : []
  const visibleSubtypes = showAllSubtypes
    ? primarySubtypes
    : primarySubtypes.slice(0, INITIAL_VISIBLE_SUBTYPES)
  const hiddenSubtypeCount = Math.max(
    0,
    primarySubtypes.length - visibleSubtypes.length,
  )

  const renderSearchBar = () => {
    const canRunAiQuick = Boolean(onAiQuickStart && trimmedQuery.length >= 2)
    return (
      <StageSearchBar $hasAiBtn={canRunAiQuick}>
        <StageSearchIcon aria-hidden="true">
          <FiSearch size={15} />
        </StageSearchIcon>
        <StageSearchInput
          ref={searchInputRef}
          type="search"
          data-autofocus
          aria-label="분야 및 세부 분야 검색"
          placeholder={
            onAiQuickStart
              ? '분야 검색 또는 사건명 입력 후 AI 초안 시작'
              : '전투, 조약, 혁명, 선거 등 검색'
          }
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && searchQuery) {
              event.preventDefault()
              event.stopPropagation()
              setSearchQuery('')
              return
            }
            if (
              (event.metaKey || event.ctrlKey) &&
              event.key === 'Enter' &&
              trimmedQuery.length >= 2 &&
              onAiQuickStart &&
              !aiLoading
            ) {
              event.preventDefault()
              event.stopPropagation()
              onAiQuickStart(trimmedQuery)
              return
            }
            if (event.key === 'Enter') {
              if (searchMatches.length > 0) {
                event.preventDefault()
                triggerSearchMatch(searchMatches[0])
                return
              }
              if (trimmedQuery.length >= 2 && onAiQuickStart && !aiLoading) {
                event.preventDefault()
                onAiQuickStart(trimmedQuery)
              }
            }
          }}
        />
        <StageSearchRightCluster>
          {!searchQuery && onAiQuickStart && (
            <StageSearchHintKbd aria-hidden="true">⌘↵ AI 초안</StageSearchHintKbd>
          )}
          {canRunAiQuick && onAiQuickStart && (
            <StageSearchAiBtn
              type="button"
              disabled={aiLoading}
              title="입력한 사건명·문장으로 분야 자동 선택 및 AI 초안 채우기 (⌘/Ctrl + Enter)"
              onClick={() => onAiQuickStart(trimmedQuery)}
            >
              {aiLoading ? '작성 중…' : '✨ AI 초안'}
            </StageSearchAiBtn>
          )}
          {searchQuery && (
            <StageSearchClearBtn
              type="button"
              aria-label="검색어 지우기"
              onClick={() => {
                setSearchQuery('')
                searchInputRef.current?.focus()
              }}
            >
              <FiX size={13} aria-hidden="true" />
            </StageSearchClearBtn>
          )}
        </StageSearchRightCluster>
      </StageSearchBar>
    )
  }

  const renderSearchResults = () => (
    <SearchResultsSection role="region" aria-label="분야 검색 결과">
      <SearchResultsMetaRow>
        <span>
          ‘<strong>{trimmedQuery}</strong>’ 검색 결과 {searchMatches.length}건
          {searchMatches.length > 0 ? ' · Enter 키로 첫 항목 바로 선택' : ''}
        </span>
        <SearchResetTextBtn
          type="button"
          onClick={() => {
            setSearchQuery('')
            searchInputRef.current?.focus()
          }}
        >
          전체 카드 목록으로 돌아가기
        </SearchResetTextBtn>
      </SearchResultsMetaRow>

      {onAiQuickStart && trimmedQuery.length >= 2 && searchMatches.length > 0 && (
        <AiQuickStartStrip
          type="button"
          data-testid="domain-stage-ai-quick-start"
          disabled={aiLoading}
          onClick={() => onAiQuickStart(trimmedQuery)}
        >
          <span className="ai-lead">✨ AI 초안 직행</span>
          <strong>
            {aiLoading
              ? `‘${trimmedQuery}’ 사건 초안을 작성하는 중…`
              : `‘${trimmedQuery}’ AI로 분야 자동 선택 + 양식 전체 채우기`}
          </strong>
          {!aiLoading && <kbd>⌘↵</kbd>}
        </AiQuickStartStrip>
      )}

      {searchMatches.length > 0 ? (
        <CardsGrid role="group" aria-label="검색된 분야 및 세부 분야 목록">
          {searchMatches.map((match) => {
            if (match.kind === 'subtype') {
              const typeDef = EVENT_TYPES[match.subtypeKey]
              const parentDef = EVENT_DOMAINS[match.domainKey]
              const ParentIcon = parentDef.Icon
              const isSelected =
                selectedDomain === match.domainKey &&
                selectedType === match.subtypeKey
              const facetSummary = [
                ...(typeDef.usuallyCollection ? ['시대·묶음 사건'] : []),
                ...typeDef.core
                  .filter((facetKey) => !DEFERRED_STAGE_FACETS.has(facetKey))
                  .slice(0, 2)
                  .map((facetKey) => FACET_LABEL[facetKey]),
              ].join(' · ')

              return (
                <ScenarioDomainCard
                  key={`sub-${match.domainKey}-${match.subtypeKey}`}
                  type="button"
                  data-testid={`search-stage-subtype-${match.subtypeKey}`}
                  aria-label={`${parentDef.label} ${typeDef.label} 선택`}
                  aria-pressed={isSelected}
                  $selected={isSelected}
                  onClick={() => triggerSearchMatch(match)}
                  style={{
                    '--cat-rgb': parentDef.soft.rgb,
                    '--cat-text': isDark
                      ? parentDef.soft.textDark
                      : parentDef.soft.text,
                    '--cat-accent': isDark ? parentDef.dark : parentDef.badge,
                  }}
                >
                  <div className="card-top">
                    <span className="domain-tag">
                      <ParentIcon size={12} aria-hidden="true" />
                      {parentDef.label}
                    </span>
                    <strong>{typeDef.label}</strong>
                    <span className="card-trail" aria-hidden="true">
                      <span className="enter-arrow">
                        <FiArrowRight size={15} />
                      </span>
                    </span>
                  </div>
                  <span className="card-sub">
                    {compactExamples(typeDef.examples)}
                  </span>
                  {facetSummary && (
                    <span className="card-example">{facetSummary}</span>
                  )}
                </ScenarioDomainCard>
              )
            }

            const def = EVENT_DOMAINS[match.domainKey]
            const Icon = def.Icon
            const isSelected = selectedDomain === match.domainKey
            return (
              <ScenarioDomainCard
                key={`dom-${match.domainKey}`}
                type="button"
                data-testid={`search-stage-domain-${match.domainKey}`}
                aria-label={`${def.label} 1차 분야 선택`}
                aria-pressed={isSelected}
                $selected={isSelected}
                onClick={() => triggerSearchMatch(match)}
                style={{
                  '--cat-rgb': def.soft.rgb,
                  '--cat-text': isDark ? def.soft.textDark : def.soft.text,
                  '--cat-accent': isDark ? def.dark : def.badge,
                }}
              >
                <div className="card-top">
                  <span className="icon-wrap" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <strong>{def.label}</strong>
                  <span className="domain-kind-pill">1차 분야</span>
                </div>
                <span className="card-sub">
                  {DOMAIN_SHORT_DESC[match.domainKey]}
                </span>
                <span className="card-example">{def.tagline}</span>
              </ScenarioDomainCard>
            )
          })}
        </CardsGrid>
      ) : (
        <SearchEmptyBox>
          <p>‘{trimmedQuery}’에 해당하는 분야나 세부 성격을 찾지 못했어요.</p>
          <SearchEmptyActions>
            <StagePrevStepBtn
              type="button"
              onClick={() => {
                setSearchQuery('')
                searchInputRef.current?.focus()
              }}
            >
              검색어 지우기
            </StagePrevStepBtn>
            {onAiQuickStart && trimmedQuery.length >= 2 && (
              <AiQuickStartPrimaryBtn
                type="button"
                data-testid="domain-stage-ai-quick-start"
                disabled={aiLoading}
                onClick={() => onAiQuickStart(trimmedQuery)}
              >
                <span>
                  {aiLoading
                    ? `‘${trimmedQuery}’ AI 초안 작성 중…`
                    : `✨ ‘${trimmedQuery}’ AI로 분야 선택 + 초안 바로 채우기`}
                </span>
                {!aiLoading && <FiArrowRight size={15} aria-hidden="true" />}
              </AiQuickStartPrimaryBtn>
            )}
            <StageSkipButton
              type="button"
              onClick={() => {
                onSkipToForm()
              }}
            >
              <span>분야를 나중에 고르고 바로 작성하기</span>
              <FiArrowRight size={15} aria-hidden="true" />
            </StageSkipButton>
          </SearchEmptyActions>
        </SearchEmptyBox>
      )}
    </SearchResultsSection>
  )

  return (
    <StageRoot data-testid="event-domain-entry-stage">
      {aiLoading && (
        <StageAiLoadingBanner role="status" aria-live="polite">
          <StageAiLoadingSweep aria-hidden="true" />
          <StageAiLoadingTop>
            <StageAiLoadingLead>✨ AI 초안 구성 중</StageAiLoadingLead>
            <StageAiLoadingCopy>
              {trimmedQuery
                ? `‘${trimmedQuery}’ 정본 DB 대조 · 분야 자동 선택 · 기간 · 참여국 · 인물 · 맥락 채우는 중…`
                : '정본 DB 대조 및 1~4단계 사건 양식 초안을 채우는 중…'}
            </StageAiLoadingCopy>
          </StageAiLoadingTop>
          <StageAiLoadingBars aria-hidden="true">
            <StageAiLoadingBar $width="34%" />
            <StageAiLoadingBar $width="58%" />
          </StageAiLoadingBars>
        </StageAiLoadingBanner>
      )}
      {!activeDomainStep ? (
        <StageStepPane
          key="step-1-domain"
          aria-labelledby="event-domain-stage-heading"
        >
          <StageTopBar>
            <StageTitleRow>
              <StepCounterText>1 / 4</StepCounterText>
              <StageHeading id="event-domain-stage-heading">
                분야 선택
              </StageHeading>
            </StageTitleRow>
            {renderSearchBar()}
          </StageTopBar>

          {normalizedQuery ? (
            renderSearchResults()
          ) : (
            <>
              <CardsGrid
                $fill
                role="group"
                aria-label="1차 사건 분야 카드 선택"
              >
                {EVENT_DOMAIN_ORDER.map((domainKey, domainIdx) => {
                  const def = EVENT_DOMAINS[domainKey]
                  const Icon = def.Icon
                  const isSelected = selectedDomain === domainKey

                  return (
                    <ScenarioDomainCard
                      key={domainKey}
                      type="button"
                      data-testid={`domain-stage-card-${domainKey}`}
                      aria-label={`${def.label} 분야 선택`}
                      aria-pressed={isSelected}
                      $selected={isSelected}
                      onClick={() => handlePickFirstStepDomain(domainKey)}
                      style={{
                        '--cat-rgb': def.soft.rgb,
                        '--cat-text': isDark ? def.soft.textDark : def.soft.text,
                        '--cat-accent': isDark ? def.dark : def.badge,
                      }}
                    >
                      <div className="card-top">
                        <span className="icon-wrap" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <strong>{def.label}</strong>
                        {isSelected ? (
                          <span className="selected-check" aria-hidden="true">
                            <FiCheck size={12} />
                          </span>
                        ) : (
                          <span className="card-trail" aria-hidden="true">
                            {domainIdx < 9 && (
                              <kbd className="shortcut-key">{domainIdx + 1}</kbd>
                            )}
                            <span className="enter-arrow">
                              <FiArrowRight size={15} />
                            </span>
                          </span>
                        )}
                      </div>
                      <span className="card-sub">
                        {DOMAIN_SHORT_DESC[domainKey]}
                      </span>
                      <span className="card-example">{def.tagline}</span>
                    </ScenarioDomainCard>
                  )
                })}
              </CardsGrid>

              <StageBottomBar>
                <StageSkipButton type="button" onClick={onSkipToForm}>
                  {hasExistingContent ? (
                    <>
                      <FiArrowLeft size={15} aria-hidden="true" />
                      <span>작성 화면으로 돌아가기</span>
                    </>
                  ) : (
                    <>
                      <span>분야를 나중에 고르고 바로 작성하기</span>
                      <FiArrowRight size={15} aria-hidden="true" />
                    </>
                  )}
                </StageSkipButton>
              </StageBottomBar>
            </>
          )}
        </StageStepPane>
      ) : (
        <StageStepPane
          key={`step-2-subtype-${activeDomainStep}`}
          aria-labelledby="event-subtype-stage-heading"
          style={
            activeDomainDef
              ? {
                  '--cat-rgb': activeDomainDef.soft.rgb,
                  '--cat-text': isDark
                    ? activeDomainDef.soft.textDark
                    : activeDomainDef.soft.text,
                  '--cat-accent': isDark
                    ? activeDomainDef.dark
                    : activeDomainDef.badge,
                }
              : undefined
          }
        >
          <StageTopBar>
            <StageTitleRow>
              <StepCounterText>2 / 4</StepCounterText>
              {activeDomainDef && (
                <>
                  <ParentDomainCrumbBtn
                    type="button"
                    aria-label="1차 분야 다시 선택"
                    title="클릭하여 1차 분야 다시 선택"
                    onClick={() => {
                      setSearchQuery('')
                      setActiveDomainStep(null)
                      setShowAllSubtypes(false)
                    }}
                  >
                    {ActiveDomainIcon && (
                      <ActiveDomainIcon size={14} aria-hidden="true" />
                    )}
                    <span>{activeDomainDef.label}</span>
                  </ParentDomainCrumbBtn>
                  <CrumbChevron aria-hidden="true">›</CrumbChevron>
                </>
              )}
              <StageHeading
                id="event-subtype-stage-heading"
                aria-label={
                  activeDomainDef
                    ? `${activeDomainDef.label} 세부 분야 선택`
                    : '세부 분야 선택'
                }
              >
                세부 분야 선택
              </StageHeading>
            </StageTitleRow>
            {renderSearchBar()}
          </StageTopBar>

          {normalizedQuery ? (
            renderSearchResults()
          ) : (
            <>
              <CardsGrid
                $subtypeGrid
                role="group"
                aria-label={`${activeDomainDef?.label ?? ''} 세부 분야 카드 선택`}
              >
                {visibleSubtypes.map((subtypeKey, subtypeIdx) => {
                  const typeDef = EVENT_TYPES[subtypeKey]
                  const isSelected =
                    selectedDomain === activeDomainStep &&
                    selectedType === subtypeKey
                  const facetSummary = [
                    ...(typeDef.usuallyCollection ? ['시대·묶음 사건'] : []),
                    ...typeDef.core
                      .filter((facetKey) => !DEFERRED_STAGE_FACETS.has(facetKey))
                      .slice(0, 2)
                      .map((facetKey) => FACET_LABEL[facetKey]),
                  ].join(' · ')

                  return (
                    <ScenarioDomainCard
                      key={subtypeKey}
                      type="button"
                      data-testid={`subtype-stage-card-${subtypeKey}`}
                      aria-label={`${typeDef.label} 선택`}
                      aria-pressed={isSelected}
                      $selected={isSelected}
                      onClick={() =>
                        onSelectSubtype(activeDomainStep, subtypeKey)
                      }
                    >
                      <div className="card-top">
                        <strong>{typeDef.label}</strong>
                        {isSelected ? (
                          <span className="selected-check" aria-hidden="true">
                            <FiCheck size={12} />
                          </span>
                        ) : (
                          <span className="card-trail" aria-hidden="true">
                            {subtypeIdx < 9 && (
                              <kbd className="shortcut-key">{subtypeIdx + 1}</kbd>
                            )}
                            <span className="enter-arrow">
                              <FiArrowRight size={15} />
                            </span>
                          </span>
                        )}
                      </div>
                      <span className="card-sub">
                        {compactExamples(typeDef.examples)}
                      </span>
                      {facetSummary && (
                        <span className="card-example">{facetSummary}</span>
                      )}
                    </ScenarioDomainCard>
                  )
                })}
              </CardsGrid>

              {hiddenSubtypeCount > 0 && (
                <MoreSubtypesRow>
                  <MoreSubtypesBtn
                    type="button"
                    onClick={() => setShowAllSubtypes(true)}
                  >
                    <FiChevronDown size={14} aria-hidden="true" />
                    다른 세부 분야 {hiddenSubtypeCount}개 더 보기
                  </MoreSubtypesBtn>
                </MoreSubtypesRow>
              )}

              <StageBottomBar $split>
                <StagePrevStepBtn
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setActiveDomainStep(null)
                    setShowAllSubtypes(false)
                  }}
                >
                  <FiArrowLeft
                    size={15}
                    aria-hidden="true"
                    className="dir-arrow-left"
                  />
                  <span>이전 단계</span>
                </StagePrevStepBtn>

                <StageSkipButton
                  type="button"
                  onClick={() => onSelectDomain(activeDomainStep)}
                >
                  <span>
                    세부 분야 지정 없이 ‘{activeDomainDef?.label}’로 바로 작성
                  </span>
                  <FiArrowRight
                    size={15}
                    aria-hidden="true"
                    className="dir-arrow-right"
                  />
                </StageSkipButton>
              </StageBottomBar>
            </>
          )}
        </StageStepPane>
      )}
    </StageRoot>
  )
}

/* ─────────────────── 선전포고 모달(ScenarioKindCard) 톤앤매너 계승 스타일 ─────────────────── */

const paneFadeIn = keyframes`
  from {
    opacity: 0;
    transform: translate3d(0, 5px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
`

const stageSweep = keyframes`
  0% { transform: translateX(-100%); }
  100% { transform: translateX(260%); }
`

const stagePulse = keyframes`
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.95; }
`

const StageAiLoadingBanner = styled.div`
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 11px 15px 12px;
  margin-bottom: 14px;
  border-radius: 11px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.26)'
        : 'rgba(128, 128, 128, 0.28)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.1)'
      : 'rgba(128, 128, 128, 0.04)'};
`

const StageAiLoadingSweep = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    width: 40%;
    background: linear-gradient(
      90deg,
      transparent,
      ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')},
      ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')},
      transparent
    );
    animation: ${stageSweep} 1.15s ease-in-out infinite;
  }
`

const StageAiLoadingTop = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12.5px;
`

const StageAiLoadingLead = styled.strong`
  font-weight: 750;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const StageAiLoadingCopy = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
`

const StageAiLoadingBars = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
`

const StageAiLoadingBar = styled.span<{ $width: string }>`
  display: block;
  width: ${({ $width }) => $width};
  height: 6px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.156)'
      : 'rgba(128, 128, 128, 0.16)'};
  animation: ${stagePulse} 1.3s ease-in-out infinite;
`

const StageRoot = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1040px;
  margin: 0 auto;
  min-width: 0;
  padding: 6px 0;
`

/*
 * 모달 높이는 단계 사이 출렁임을 막으려 고정이라, 카드 3줄 아래로 약 290px가 비고 '나중에 고르기' 줄만
 * 맨 아래에 떨어져 있었다 — 제목·카드·하단 줄을 한 덩어리로 붙여 세로 가운데에 둔다.
 * 자동 여백(margin auto)으로 가운데를 잡아, 내용이 넘치면 위가 잘리지 않고 그대로 위에서부터 흐른다.
 */
const StageStepPane = styled.section`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;

  @media (min-width: 769px) {
    > :first-child {
      margin-top: auto;
    }

    > :last-child {
      margin-bottom: auto;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    animation: ${paneFadeIn} 0.16s ease-out both;
  }
`

const StageTopBar = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const StageTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
  min-width: 0;
`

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

const ParentDomainCrumbBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.16 : 0.08})`};
  color: var(--cat-text);
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 120ms ease, opacity 120ms ease;

  &:hover {
    border-color: rgba(var(--cat-rgb), 0.55);
  }
`

const CrumbChevron = styled.span`
  font-size: 15px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const StageHeading = styled.h2`
  margin: 0;
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 640px) {
    font-size: 17px;
  }
`

const StageSearchBar = styled.div<{ $hasAiBtn?: boolean }>`
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 360px;
  max-width: 480px;
  min-width: 260px;

  @media (max-width: 720px) {
    flex: 1 1 100%;
    max-width: 100%;
    width: 100%;
  }
`

const StageSearchIcon = styled.span`
  position: absolute;
  left: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  pointer-events: none;
`

const StageSearchInput = styled.input`
  width: 100%;
  height: 38px;
  padding: 0 124px 0 36px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.text.primary};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  transition: border-color 140ms ease, background 140ms ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.background.primary};
  }
`

const StageSearchRightCluster = styled.div`
  position: absolute;
  right: 6px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

const StageSearchHintKbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.035)'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  pointer-events: none;

  @media (max-width: 560px) {
    display: none;
  }
`

const StageSearchAiBtn = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.293)'
        : 'rgba(128, 128, 128, 0.3)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.22)'
      : 'rgba(128, 128, 128, 0.09)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.32)'
        : 'rgba(128, 128, 128, 0.15)'};
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
`

const StageSearchClearBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 50%;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.07)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  outline: none;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(0, 0, 0, 0.12)'};
  }
`

const SearchResultsSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const SearchResultsMetaRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const SearchResetTextBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => activeInk(theme)};
  outline: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const SearchEmptyBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 36px 20px;
  border-radius: 14px;
  border: 1px dashed ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  text-align: center;

  p {
    margin: 0;
    font-size: 14px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const SearchEmptyActions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
`

const CardsGrid = styled.div<{ $fill?: boolean; $subtypeGrid?: boolean }>`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  ${({ $fill, $subtypeGrid }) =>
    $fill
      ? `
    grid-auto-rows: minmax(118px, auto);
    align-content: start;
  `
      : $subtypeGrid
        ? `
    grid-auto-rows: minmax(126px, auto);
    align-content: start;
  `
        : ''}
  gap: 12px;
  width: 100%;

  @media (max-width: 840px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

const ScenarioDomainCard = styled.button<{ $selected: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 6px;
  min-height: 118px;
  padding: 15px 17px;
  border-radius: 12px;
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? 'rgba(var(--cat-rgb), 0.65)' : theme.colors.border.default};
  background: ${({ theme, $selected }) =>
    $selected
      ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.2 : 0.075})`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.025)'
        : '#ffffff'};
  box-shadow: none;
  outline: none;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease;

  .card-top {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    min-width: 0;

    strong {
      flex: 1;
      font-size: 15px;
      font-weight: 800;
      letter-spacing: -0.015em;
      line-height: 1.3;
      color: ${({ theme, $selected }) =>
        $selected ? 'var(--cat-text)' : theme.colors.text.primary};
    }
  }

  .icon-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    flex-shrink: 0;
    background: ${({ theme }) =>
      `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.11})`};
    color: var(--cat-text);
    transition: background 140ms ease, color 140ms ease;
  }

  .card-trail {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 20px;
    height: 20px;
    flex-shrink: 0;
  }

  .shortcut-key {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 19px;
    height: 19px;
    padding: 0 5px;
    border-radius: 5px;
    border: 1px solid ${({ theme }) => theme.colors.border.light};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.03)'};
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-family: inherit;
    font-size: 10.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    transition: opacity 120ms ease;
  }

  .domain-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px;
    border-radius: 999px;
    flex-shrink: 0;
    font-size: 11.5px;
    font-weight: 700;
    color: var(--cat-text);
    background: ${({ theme }) =>
      `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.24 : 0.12})`};
  }

  .domain-kind-pill {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    flex-shrink: 0;
    font-size: 11px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.tertiary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(0, 0, 0, 0.06)'};
  }

  .selected-check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--cat-accent);
    color: #ffffff;
  }

  .enter-arrow {
    position: absolute;
    right: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--cat-accent);
    opacity: 0;
    transform: translateX(-4px);
    transition: opacity 140ms ease, transform 140ms ease;
  }

  .card-sub {
    font-size: 12.5px;
    line-height: 1.48;
    color: ${({ theme }) => theme.colors.text.secondary};
    word-break: keep-all;
  }

  .card-example {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
    width: 100%;
    font-size: 11.5px;
    line-height: 1.38;
    color: ${({ theme }) => theme.colors.text.tertiary};
    word-break: keep-all;
  }

  &:hover {
    border-color: rgba(var(--cat-rgb), 0.58);
    background: ${({ theme, $selected }) =>
      $selected
        ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.24 : 0.1})`
        : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.09 : 0.035})`};

    .shortcut-key {
      opacity: 0;
    }

    .enter-arrow {
      opacity: 1;
      transform: translateX(0);
    }
  }

  &:focus {
    outline: none;
  }

  &:focus-visible {
    outline: none;
    border-color: var(--cat-accent);
    background: ${({ theme }) =>
      `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.16 : 0.06})`};
  }
`

const MoreSubtypesRow = styled.div`
  display: flex;
  justify-content: center;
`

const MoreSubtypesBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 36px;
  padding: 0 15px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.text.secondary};
  outline: none;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: color 120ms ease, border-color 120ms ease;

  &:hover {
    color: var(--cat-text);
    border-color: rgba(var(--cat-rgb), 0.55);
  }
`

const StageBottomBar = styled.div<{ $split?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: ${({ $split }) => ($split ? 'space-between' : 'flex-end')};
  width: 100%;
  margin-top: 4px;
  padding-top: 14px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-wrap: wrap;
  gap: 10px 16px;
`

const StagePrevStepBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.secondary};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease, background 140ms ease;

  .dir-arrow-left {
    flex-shrink: 0;
    transition: transform 140ms ease;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.default};
    background: ${({ theme }) => theme.colors.background.secondary};

    .dir-arrow-left {
      transform: translateX(-2px);
    }
  }

  &:focus-visible {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const StageSkipButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => activeInk(theme)};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease;

  .dir-arrow-right {
    flex-shrink: 0;
    transition: transform 140ms ease;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.14)'
        : 'rgba(128, 128, 128, 0.05)'};

    .dir-arrow-right {
      transform: translateX(2px);
    }
  }

  &:focus-visible {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const AiQuickStartStrip = styled.button`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 14px;
  margin-bottom: 12px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.227)'
        : 'rgba(128, 128, 128, 0.24)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.11)'
      : 'rgba(128, 128, 128, 0.045)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease;

  .ai-lead {
    flex-shrink: 0;
    font-size: 12px;
    font-weight: 700;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  }

  strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 650;
  }

  kbd {
    flex-shrink: 0;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid ${({ theme }) => theme.colors.border.default};
    background: ${({ theme }) => theme.colors.background.primary};
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11px;
    font-family: inherit;
  }

  &:hover:not(:disabled) {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.08)'};
  }

  &:disabled {
    opacity: 0.7;
    cursor: wait;
  }
`

const AiQuickStartPrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#3a3a3a' : theme.colors.button.primary};
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 140ms ease, background 140ms ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }

  &:disabled {
    opacity: 0.7;
    cursor: wait;
  }
`
