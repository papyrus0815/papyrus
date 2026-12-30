import React, { useEffect, useMemo, useRef, useState } from 'react'

import {
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiSearch,
  FiX,
} from 'react-icons/fi'
import styled, { keyframes, useTheme } from 'styled-components'

import {
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  type EventDomainKey,
  isEventDomainKey,
} from '@/entities/event/model/event-domain'
import {
  DOMAIN_SUBTYPES,
  EVENT_TYPES,
  type EventTypeKey,
  defaultDomainForType,
  subtypesForDomain,
} from '@/entities/event/model/event-type-registry'
import { activeInk } from '@/pages/events/create/event-create.styles'

const DOMAIN_SHORT_DESC: Record<EventDomainKey, string> = {
  POLITICS: '정권 교체 · 법령 · 선거 · 체제 개편',
  DIPLOMACY: '조약 체결 · 정상회담 · 동맹 · 외교',
  MILITARY: '전쟁 · 전투 · 군사 작전 · 선전포고',
  ECONOMY: '금융 위기 · 통상 · 기업 · 시장',
  SOCIETY: '시민 운동 · 봉기 · 재해 · 사회 변화',
  CULTURE: '저작 출판 · 예술 · 건축 · 문화유산',
  RELIGION: '공의회 · 종교개혁 · 교리 · 개종',
  SCIENCE: '과학 발견 · 발명 · 기술 발표',
  OTHER: '복합 사건 · 자유 분류',
}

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
  aiPanelOpen?: boolean
  onSubStepChange?: (subStep: 1 | 2, domainKey: EventDomainKey | null) => void
  requestedSubStep?: { step: 1 | 2; seq: number } | null
  onSelectDomain: (domain: EventDomainKey) => void
  onSelectSubtype: (domain: EventDomainKey, subtype: EventTypeKey) => void
  onSkipToForm: () => void
  onAiQuickStart?: (query: string) => void
}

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
  aiPanelOpen = false,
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
  const subtypePanelRef = useRef<HTMLElement | null>(null)

  const [activeDomainStep, setActiveDomainStep] =
    useState<EventDomainKey | null>(() =>
      isEventDomainKey(selectedDomain) &&
      Boolean(DOMAIN_SUBTYPES[selectedDomain]?.length)
        ? selectedDomain
        : null,
    )
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (!requestedSubStep) return
    if (requestedSubStep.step === 1) {
      setActiveDomainStep(null)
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

  const handlePickDomain = (domainKey: EventDomainKey) => {
    const hasDedicatedSubtypes = Boolean(DOMAIN_SUBTYPES[domainKey]?.length)
    setSearchQuery('')
    if (!hasDedicatedSubtypes) {
      onSelectDomain(domainKey)
      return
    }
    setActiveDomainStep((current) => {
      const next = current === domainKey ? domainKey : domainKey
      window.requestAnimationFrame(() => {
        subtypePanelRef.current?.scrollIntoView?.({
          behavior: 'smooth',
          block: 'nearest',
        })
      })
      return next
    })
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
      handlePickDomain(match.domainKey)
    }
  }

  const activeDomainDef = activeDomainStep
    ? EVENT_DOMAINS[activeDomainStep]
    : null
  const primarySubtypes = activeDomainStep
    ? subtypesForDomain(activeDomainStep).primary
    : []

  const aiLoadingBanner =
    aiLoading && !aiPanelOpen ? (
      <AiLoadingBar role="status" aria-live="polite">
        <AiLoadingSweep aria-hidden="true" />
        <strong>AI가 사건 양식을 채우는 중</strong>
        <span>
          {trimmedQuery
            ? `‘${trimmedQuery}’ 기록을 분석해 분야·기간·참여국을 채웁니다.`
            : '기존 기록과 대조해 분야·기간·참여국을 채웁니다.'}
        </span>
      </AiLoadingBar>
    ) : null

  return (
    <StageRoot data-testid="event-domain-entry-stage">
      <StagePane aria-labelledby="event-domain-stage-heading">
        {aiLoadingBanner}

        {/* 상단 헤더: 분야 선택 타이틀 + 빠른 검색창 */}
        <HeaderBar>
          <HeaderTitles>
            <StageHeading id="event-domain-stage-heading">
              분야 선택
            </StageHeading>
            <StageSubtext>
              분야를 고르면 아래에서 세부 유형을 바로 선택할 수 있습니다
            </StageSubtext>
          </HeaderTitles>

          <SearchBox>
            <SearchLeadIcon aria-hidden="true">
              <FiSearch size={14} />
            </SearchLeadIcon>
            <SearchInput
              ref={searchInputRef}
              type="search"
              data-autofocus
              aria-label="분야 및 세부 분야 검색"
              placeholder="분야·세부 검색 (전투, 조약, 건국, 선거…)"
              value={searchQuery}
              onChange={(changeEvent) =>
                setSearchQuery(changeEvent.target.value)
              }
              onKeyDown={(keyEvent) => {
                if (keyEvent.key === 'Escape' && searchQuery) {
                  keyEvent.preventDefault()
                  keyEvent.stopPropagation()
                  setSearchQuery('')
                  return
                }
                if (
                  (keyEvent.metaKey || keyEvent.ctrlKey) &&
                  keyEvent.key === 'Enter' &&
                  trimmedQuery.length >= 2 &&
                  onAiQuickStart &&
                  !aiLoading
                ) {
                  keyEvent.preventDefault()
                  keyEvent.stopPropagation()
                  onAiQuickStart(trimmedQuery)
                  return
                }
                if (keyEvent.key === 'Enter') {
                  if (searchMatches.length > 0) {
                    keyEvent.preventDefault()
                    triggerSearchMatch(searchMatches[0])
                    return
                  }
                  if (
                    trimmedQuery.length >= 2 &&
                    onAiQuickStart &&
                    !aiLoading
                  ) {
                    keyEvent.preventDefault()
                    onAiQuickStart(trimmedQuery)
                  }
                }
              }}
            />
            {searchQuery && (
              <SearchClearBtn
                type="button"
                aria-label="검색어 지우기"
                onClick={() => {
                  setSearchQuery('')
                  searchInputRef.current?.focus()
                }}
              >
                <FiX size={13} aria-hidden="true" />
              </SearchClearBtn>
            )}
          </SearchBox>
        </HeaderBar>

        {normalizedQuery ? (
          <SearchResultsSection role="region" aria-label="분야 검색 결과">
            <SearchMetaRow>
              <span>
                ‘<strong>{trimmedQuery}</strong>’ 검색 결과 {searchMatches.length}
                건
              </span>
              <TextLinkBtn
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  searchInputRef.current?.focus()
                }}
              >
                전체 목록 보기
              </TextLinkBtn>
            </SearchMetaRow>

            {searchMatches.length > 0 ? (
              <SubtypeGrid role="group" aria-label="검색된 분야 및 세부 분야 목록">
                {searchMatches.map((match) => {
                  if (match.kind === 'subtype') {
                    const typeDef = EVENT_TYPES[match.subtypeKey]
                    const parentDef = EVENT_DOMAINS[match.domainKey]
                    const isSelected =
                      selectedDomain === match.domainKey &&
                      selectedType === match.subtypeKey

                    return (
                      <SubtypeCard
                        key={`sub-${match.domainKey}-${match.subtypeKey}`}
                        type="button"
                        data-testid={`search-stage-subtype-${match.subtypeKey}`}
                        aria-label={`${parentDef.label} ${typeDef.label} 선택`}
                        aria-pressed={isSelected}
                        $selected={isSelected}
                        onClick={() => triggerSearchMatch(match)}
                        style={
                          {
                            '--cat-rgb': parentDef.soft.rgb,
                            '--cat-text': isDark
                              ? parentDef.soft.textDark
                              : parentDef.soft.text,
                          } as React.CSSProperties
                        }
                      >
                        <SubtypeTopRow>
                          <SearchDomainTag>{parentDef.label}</SearchDomainTag>
                          <SubtypeName>{typeDef.label}</SubtypeName>
                        </SubtypeTopRow>
                        <SubtypeExamples>
                          {compactExamples(typeDef.examples)}
                        </SubtypeExamples>
                      </SubtypeCard>
                    )
                  }

                  const def = EVENT_DOMAINS[match.domainKey]
                  const Icon = def.Icon
                  const isSelected = selectedDomain === match.domainKey
                  return (
                    <SubtypeCard
                      key={`dom-${match.domainKey}`}
                      type="button"
                      data-testid={`search-stage-domain-${match.domainKey}`}
                      aria-label={`${def.label} 1차 분야 선택`}
                      aria-pressed={isSelected}
                      $selected={isSelected}
                      onClick={() => triggerSearchMatch(match)}
                      style={
                        {
                          '--cat-rgb': def.soft.rgb,
                          '--cat-text': isDark
                            ? def.soft.textDark
                            : def.soft.text,
                        } as React.CSSProperties
                      }
                    >
                      <SubtypeTopRow>
                        <DomainIconBadge $active={isSelected}>
                          <Icon size={14} aria-hidden="true" />
                        </DomainIconBadge>
                        <SubtypeName>{def.label}</SubtypeName>
                      </SubtypeTopRow>
                      <SubtypeExamples>
                        {DOMAIN_SHORT_DESC[match.domainKey]}
                      </SubtypeExamples>
                    </SubtypeCard>
                  )
                })}
              </SubtypeGrid>
            ) : (
              <SearchEmptyState>
                <p>‘{trimmedQuery}’에 해당하는 분야를 찾지 못했습니다.</p>
                <SearchEmptyActions>
                  <GhostPillBtn
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      searchInputRef.current?.focus()
                    }}
                  >
                    검색어 지우기
                  </GhostPillBtn>
                  {onAiQuickStart && trimmedQuery.length >= 2 && (
                    <PrimaryPillBtn
                      type="button"
                      data-testid="domain-stage-ai-quick-start"
                      disabled={aiLoading}
                      onClick={() => onAiQuickStart(trimmedQuery)}
                    >
                      <span>{`‘${trimmedQuery}’ AI 초안으로 바로 채우기`}</span>
                      <FiArrowRight size={14} aria-hidden="true" />
                    </PrimaryPillBtn>
                  )}
                </SearchEmptyActions>
              </SearchEmptyState>
            )}
          </SearchResultsSection>
        ) : (
          <>
            {/* 1차 분야 9개 — 항상 한눈에 보여 다른 분야로 즉시 전환 가능 */}
            <DomainGrid role="group" aria-label="1차 사건 분야 카드 선택">
              {EVENT_DOMAIN_ORDER.map((domainKey) => {
                const def = EVENT_DOMAINS[domainKey]
                const Icon = def.Icon
                const isActive =
                  activeDomainStep === domainKey ||
                  (!activeDomainStep && selectedDomain === domainKey)

                return (
                  <DomainCard
                    key={domainKey}
                    type="button"
                    data-testid={`domain-stage-card-${domainKey}`}
                    aria-label={`${def.label} 분야 선택`}
                    aria-pressed={isActive}
                    $active={isActive}
                    onClick={() => handlePickDomain(domainKey)}
                    style={
                      {
                        '--cat-rgb': def.soft.rgb,
                        '--cat-text': isDark ? def.soft.textDark : def.soft.text,
                      } as React.CSSProperties
                    }
                  >
                    <DomainIconBadge $active={isActive} aria-hidden="true">
                      <Icon size={16} />
                    </DomainIconBadge>
                    <DomainTextCol>
                      <DomainNameRow>
                        <DomainName $active={isActive}>{def.label}</DomainName>
                        {isActive && (
                          <ActiveDot aria-hidden="true">
                            <FiCheck size={11} />
                          </ActiveDot>
                        )}
                      </DomainNameRow>
                      <DomainDesc>{DOMAIN_SHORT_DESC[domainKey]}</DomainDesc>
                    </DomainTextCol>
                  </DomainCard>
                )
              })}
            </DomainGrid>

            {/* 2차 세부 분야 — 선택한 분야 바로 아래 같은 화면에 깔끔하게 펼쳐짐 */}
            {activeDomainStep && activeDomainDef && (
              <SubtypeSection
                ref={subtypePanelRef}
                aria-labelledby="event-subtype-stage-heading"
                style={
                  {
                    '--cat-rgb': activeDomainDef.soft.rgb,
                    '--cat-text': isDark
                      ? activeDomainDef.soft.textDark
                      : activeDomainDef.soft.text,
                  } as React.CSSProperties
                }
              >
                <SubtypeHeader>
                  <SubtypeHeaderLeft>
                    <SubtypeHeading
                      id="event-subtype-stage-heading"
                      aria-label={`${activeDomainDef.label} 세부 분야 선택`}
                    >
                      {activeDomainDef.label} 세부 분야
                    </SubtypeHeading>
                    <SubtypeOptionalHint>
                      하나를 고르면 바로 입력으로 넘어갑니다
                    </SubtypeOptionalHint>
                  </SubtypeHeaderLeft>

                  <SubtypeHeaderActions>
                    <DirectDomainBtn
                      type="button"
                      onClick={() => onSelectDomain(activeDomainStep)}
                    >
                      <span>
                        세부 분야 지정 없이 ‘{activeDomainDef.label}’로 바로 작성
                      </span>
                      <FiArrowRight size={13.5} aria-hidden="true" />
                    </DirectDomainBtn>
                    <CollapseSubtypeBtn
                      type="button"
                      aria-label="1차 분야 다시 선택"
                      title="세부 분야 접기"
                      onClick={() => setActiveDomainStep(null)}
                    >
                      <FiX size={14} aria-hidden="true" />
                    </CollapseSubtypeBtn>
                  </SubtypeHeaderActions>
                </SubtypeHeader>

                <SubtypeGrid
                  role="group"
                  aria-label={`${activeDomainDef.label} 세부 분야 카드 선택`}
                >
                  {primarySubtypes.map((subtypeKey) => {
                    const typeDef = EVENT_TYPES[subtypeKey]
                    const isSelected =
                      selectedDomain === activeDomainStep &&
                      selectedType === subtypeKey

                    return (
                      <SubtypeCard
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
                        <SubtypeTopRow>
                          <SubtypeName $selected={isSelected}>
                            {typeDef.label}
                          </SubtypeName>
                          {isSelected && (
                            <ActiveDot aria-hidden="true">
                              <FiCheck size={11} />
                            </ActiveDot>
                          )}
                        </SubtypeTopRow>
                        <SubtypeExamples>
                          {compactExamples(typeDef.examples)}
                        </SubtypeExamples>
                      </SubtypeCard>
                    )
                  })}
                </SubtypeGrid>
              </SubtypeSection>
            )}

            <FooterBar>
              <SkipLinkBtn type="button" onClick={onSkipToForm}>
                {hasExistingContent ? (
                  <>
                    <FiArrowLeft size={14} aria-hidden="true" />
                    <span>작성 화면으로 돌아가기</span>
                  </>
                ) : (
                  <>
                    <span>분야를 나중에 고르고 바로 작성하기</span>
                    <FiArrowRight size={14} aria-hidden="true" />
                  </>
                )}
              </SkipLinkBtn>
            </FooterBar>
          </>
        )}
      </StagePane>
    </StageRoot>
  )
}

/* ─────────────────── Minimal Flat Styles ─────────────────── */

const revealAnim = keyframes`
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

const stageSweep = keyframes`
  0% { transform: translateX(-100%); }
  100% { transform: translateX(260%); }
`

const AiLoadingBar = styled.div`
  position: relative;
  overflow: hidden;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const AiLoadingSweep = styled.div`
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
      ${({ theme }) => theme.colors.text.secondary},
      transparent
    );
    animation: ${stageSweep} 1.15s ease-in-out infinite;
  }
`

const StageRoot = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  min-width: 0;
  padding: 4px 0 12px;
`

const StagePane = styled.section`
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
`

const HeaderBar = styled.header`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
`

const HeaderTitles = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`

const StageHeading = styled.h2`
  margin: 0;
  font-size: 18px;
  font-weight: 750;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const StageSubtext = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SearchBox = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  flex: 0 1 320px;
  min-width: 220px;

  @media (max-width: 680px) {
    flex: 1 1 100%;
  }
`

const SearchLeadIcon = styled.span`
  position: absolute;
  left: 11px;
  display: inline-flex;
  color: ${({ theme }) => theme.colors.text.tertiary};
  pointer-events: none;
`

const SearchInput = styled.input`
  width: 100%;
  height: 38px;
  padding: 0 34px 0 35px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  transition:
    border-color 140ms ease,
    background 140ms ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  &::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }

  &:hover:not(:focus) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.09)'
        : 'rgba(15, 23, 42, 0.07)'};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) => theme.colors.background.primary};
  }
`

const SearchClearBtn = styled.button`
  position: absolute;
  right: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(0, 0, 0, 0.06)'};
  }
`

/* ── 1차 분야 3x3 그리드 ── */

const DomainGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  width: 100%;

  @media (max-width: 760px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 480px) {
    grid-template-columns: 1fr;
  }
`

const DomainCard = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 13px 15px;
  border-radius: 16px;
  border: 1.5px solid
    ${({ $active }) =>
      $active ? 'rgba(var(--cat-rgb), 0.5)' : 'transparent'};
  background: ${({ $active, theme }) =>
    $active
      ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.18 : 0.1})`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.045)'
        : 'rgba(15, 23, 42, 0.035)'};
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background 140ms ease;

  &:hover {
    background: ${({ $active, theme }) =>
      $active
        ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.13})`
        : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.1 : 0.06})`};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const DomainIconBadge = styled.span<{ $active: boolean }>`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: ${({ $active, theme }) =>
    `rgba(var(--cat-rgb), ${
      $active
        ? theme.mode === 'dark'
          ? 0.3
          : 0.2
        : theme.mode === 'dark'
          ? 0.18
          : 0.12
    })`};
  color: var(--cat-text);
  transition:
    background 140ms ease,
    color 140ms ease;
`

const DomainTextCol = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
`

const DomainNameRow = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
`

const DomainName = styled.strong<{ $active?: boolean }>`
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ $active, theme }) =>
    $active ? 'var(--cat-text)' : theme.colors.text.primary};
`

const DomainDesc = styled.span`
  font-size: 11.5px;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const ActiveDot = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(var(--cat-rgb), 0.18);
  color: var(--cat-text);
`

/* ── 2차 세부 분야 인라인 섹션 (외곽 카드 없음 — 오픈 캔버스) ── */

const SubtypeSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 0 4px;
  border: none;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${revealAnim} 0.15s ease-out both;
  }
`

const SubtypeHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
`

const SubtypeHeaderLeft = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
`

const SubtypeHeading = styled.h3`
  margin: 0;
  font-size: 14.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: var(--cat-text);
`

const SubtypeOptionalHint = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SubtypeHeaderActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const DirectDomainBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 31px;
  padding: 0 13px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition:
    color 120ms ease,
    background 120ms ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.08)'};
  }
`

const CollapseSubtypeBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
  }
`

const SubtypeGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;

  @media (max-width: 760px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 480px) {
    grid-template-columns: 1fr;
  }
`

const SubtypeCard = styled.button<{ $selected: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 4px;
  padding: 11px 14px;
  border-radius: 14px;
  border: 1.5px solid
    ${({ $selected }) =>
      $selected ? 'rgba(var(--cat-rgb), 0.5)' : 'transparent'};
  background: ${({ $selected, theme }) =>
    $selected
      ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.18 : 0.1})`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.045)'
        : 'rgba(15, 23, 42, 0.035)'};
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition:
    border-color 120ms ease,
    background 120ms ease;

  &:hover {
    background: ${({ $selected, theme }) =>
      $selected
        ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.13})`
        : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.1 : 0.065})`};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const SubtypeTopRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
`

const SubtypeName = styled.strong<{ $selected?: boolean }>`
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: ${({ $selected, theme }) =>
    $selected ? 'var(--cat-text)' : theme.colors.text.primary};
`

const SubtypeExamples = styled.span`
  width: 100%;
  font-size: 11.5px;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const SearchDomainTag = styled.span`
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  color: var(--cat-text);
  background: ${({ theme }) =>
    `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.11})`};
`

/* ── 검색 결과 / 하단 ── */

const SearchResultsSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const SearchMetaRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const TextLinkBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => activeInk(theme)};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const SearchEmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 28px 16px;
  border-radius: 11px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  text-align: center;

  p {
    margin: 0;
    font-size: 13.5px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const SearchEmptyActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
`

const GhostPillBtn = styled.button`
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.text.primary};
  }
`

const PrimaryPillBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 15px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.text.primary};
  color: ${({ theme }) => theme.colors.background.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
`

const FooterBar = styled.div`
  display: flex;
  justify-content: flex-end;
  padding-top: 2px;
`

const SkipLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 120ms ease,
    background 120ms ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.045)'};
  }
`
