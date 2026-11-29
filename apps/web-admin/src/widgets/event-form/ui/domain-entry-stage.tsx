import React, { useEffect, useState } from 'react'

import { FiArrowLeft, FiArrowRight, FiCheck, FiChevronDown } from 'react-icons/fi'
import styled, { keyframes, useTheme } from 'styled-components'

import {
  DOMAIN_SUBTYPES,
  EVENT_TYPES,
  FACET_LABEL,
  type EventTypeKey,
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
  MILITARY: '전쟁 · 전투 · 군사 작전 · 교전 진영 기록',
  ECONOMY: '금융 위기 · 통상 · 기업 · 산업과 시장 지표',
  SOCIETY: '시민 운동 · 봉기 · 재해 · 인구와 사회 변화',
  CULTURE: '예술 사조 · 저작 출판 · 건축 · 문화유산',
  RELIGION: '공의회 · 종교개혁 · 교리 논쟁 · 포교',
  SCIENCE: '과학 발견 · 발명 · 우주 탐사 · 기술 혁신',
  OTHER: '분류 경계를 넘는 복합 사건 · 자유 기록',
}

/** 카드 안 예시 문구가 길어지지 않도록 앞 2개 예시만 깔끔하게 추린다 */
function compactExamples(raw: string): string {
  const parts = raw
    .split('·')
    .map((item) => item.trim())
    .filter(Boolean)
  return parts.slice(0, 2).join(' · ')
}

export interface DomainEntryStageProps {
  selectedDomain: EventDomainKey | ''
  selectedType: EventTypeKey | null
  /** 이미 제목이나 다른 필드를 입력 중이거나 분야를 고른 뒤 '분야 변경'으로 다시 연 경우 */
  hasExistingContent?: boolean
  /** 분야만 확정하고 본문으로 진입 (세부 분야 미지정 또는 '기타') */
  onSelectDomain: (domain: EventDomainKey) => void
  /** 1차 분야 + 2차 세부 분야를 확정하고 본문으로 진입 */
  onSelectSubtype: (domain: EventDomainKey, subtype: EventTypeKey) => void
  /** 분야·세부 선택을 건너뛰거나 기존 작성 화면으로 복귀 */
  onSkipToForm: () => void
}

const INITIAL_VISIBLE_SUBTYPES = 9

export const DomainEntryStage: React.FC<DomainEntryStageProps> = ({
  selectedDomain,
  selectedType,
  hasExistingContent = false,
  onSelectDomain,
  onSelectSubtype,
  onSkipToForm,
}) => {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  /**
   * 1차 분야가 이미 선택된 상태에서 '변경'으로 다시 열렸고 해당 분야에 2차 목록이 있으면
   * 바로 그 분야의 2차 선택 화면부터 보여준다(상단 '1차 분야 다시 선택'으로 언제든 뒤로 이동 가능).
   */
  const [activeDomainStep, setActiveDomainStep] = useState<EventDomainKey | null>(
    () =>
      isEventDomainKey(selectedDomain) && Boolean(DOMAIN_SUBTYPES[selectedDomain]?.length)
        ? selectedDomain
        : null,
  )
  const [showAllSubtypes, setShowAllSubtypes] = useState(false)

  const handlePickFirstStepDomain = (domainKey: EventDomainKey) => {
    const hasDedicatedSubtypes = Boolean(DOMAIN_SUBTYPES[domainKey]?.length)
    if (!hasDedicatedSubtypes) {
      onSelectDomain(domainKey)
      return
    }
    setShowAllSubtypes(false)
    setActiveDomainStep(domainKey)
  }

  /** 키보드 지원: 1~9 빠른 선택 및 2차 단계에서 Backspace로 1차 복귀 */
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  return (
    <StageRoot data-testid="event-domain-entry-stage">
      {!activeDomainStep ? (
        <StageStepPane
          key="step-1-domain"
          aria-labelledby="event-domain-stage-heading"
        >
          <StageHeader>
            <StepIndicatorRow>
              <StepBadge $active>1. 분야 선택</StepBadge>
              <StepDivider aria-hidden="true">→</StepDivider>
              <StepBadge>2. 세부 성격 선택</StepBadge>
            </StepIndicatorRow>
            <StageHeading id="event-domain-stage-heading">
              등록하려는 사건의 분야를 선택해 주십시오
            </StageHeading>
            <StageSubcopy>
              {hasExistingContent
                ? '바꾸실 1차 분야를 고르면 이어서 세부 성격을 선택할 수 있습니다. 작성 중인 내용은 그대로 유지됩니다.'
                : '1차 분야를 선택하면 해당 분야의 세부 성격을 고르는 다음 단계로 넘어갑니다.'}
            </StageSubcopy>
          </StageHeader>

          <CardsGrid role="group" aria-label="1차 사건 분야 카드 선택">
            {EVENT_DOMAIN_ORDER.map((domainKey) => {
              const def = EVENT_DOMAINS[domainKey]
              const Icon = def.Icon
              const isSelected = selectedDomain === domainKey

              return (
                <DomainStageCard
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
                  <CardWatermark aria-hidden="true">
                    <Icon />
                  </CardWatermark>

                  <CardTopRow>
                    <CardIconBadge $selected={isSelected} aria-hidden="true">
                      <Icon size={24} />
                    </CardIconBadge>
                    {isSelected ? (
                      <CardActiveBadge aria-hidden="true">
                        <FiCheck size={13} />
                        선택됨
                      </CardActiveBadge>
                    ) : (
                      <CardEnterArrow aria-hidden="true">
                        <FiArrowRight size={19} />
                      </CardEnterArrow>
                    )}
                  </CardTopRow>

                  <CardTextGroup>
                    <CardTitle>{def.label}</CardTitle>
                    <CardSummary>{DOMAIN_SHORT_DESC[domainKey]}</CardSummary>
                  </CardTextGroup>
                </DomainStageCard>
              )
            })}
          </CardsGrid>

          <StageBottomBar>
            <StageSkipButton type="button" onClick={onSkipToForm}>
              {hasExistingContent ? (
                <>
                  <FiArrowLeft size={15} aria-hidden="true" />
                  작성 화면으로 돌아가기
                </>
              ) : (
                <>
                  분야를 나중에 고르고 제목부터 쓰기
                  <FiArrowRight size={15} aria-hidden="true" />
                </>
              )}
            </StageSkipButton>
          </StageBottomBar>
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
          <StageHeader>
            <StepIndicatorRow>
              <StepBackBtn
                type="button"
                onClick={() => {
                  setActiveDomainStep(null)
                  setShowAllSubtypes(false)
                }}
              >
                <FiArrowLeft size={14} aria-hidden="true" />
                1차 분야 다시 선택
              </StepBackBtn>
              {activeDomainDef && (
                <SelectedDomainCrumb>
                  {ActiveDomainIcon && (
                    <ActiveDomainIcon size={13} aria-hidden="true" />
                  )}
                  {activeDomainDef.label}
                </SelectedDomainCrumb>
              )}
              <StepDivider aria-hidden="true">›</StepDivider>
              <StepBadge $active>2. 세부 성격 선택</StepBadge>
            </StepIndicatorRow>

            <StageHeading id="event-subtype-stage-heading">
              ‘{activeDomainDef?.label}’의 세부 분야를 선택해 주십시오
            </StageHeading>
            <StageSubcopy>
              가장 가까운 성격을 고르면 그에 맞는 전용 기록 보드와 입력 화면이 바로 열립니다.
            </StageSubcopy>
          </StageHeader>

          <CardsGrid
            role="group"
            aria-label={`${activeDomainDef?.label ?? ''} 세부 분야 카드 선택`}
          >
            {visibleSubtypes.map((subtypeKey) => {
              const typeDef = EVENT_TYPES[subtypeKey]
              const isSelected =
                selectedDomain === activeDomainStep &&
                selectedType === subtypeKey
              const coreBadges = typeDef.core
                .slice(0, 3)
                .map((facetKey) => FACET_LABEL[facetKey])

              return (
                <SubtypeStageCard
                  key={subtypeKey}
                  type="button"
                  data-testid={`subtype-stage-card-${subtypeKey}`}
                  aria-label={`${typeDef.label} 선택`}
                  aria-pressed={isSelected}
                  $selected={isSelected}
                  onClick={() => onSelectSubtype(activeDomainStep, subtypeKey)}
                >
                  <SubtypeTopArea>
                    <SubtypeTitleRow>
                      <CardTitle>{typeDef.label}</CardTitle>
                      {isSelected ? (
                        <CardActiveBadge aria-hidden="true">
                          <FiCheck size={13} />
                          선택됨
                        </CardActiveBadge>
                      ) : (
                        <CardEnterArrow aria-hidden="true">
                          <FiArrowRight size={18} />
                        </CardEnterArrow>
                      )}
                    </SubtypeTitleRow>
                    <CardSummary>{compactExamples(typeDef.examples)}</CardSummary>
                  </SubtypeTopArea>

                  <SubtypeMetaRow>
                    {typeDef.usuallyCollection && (
                      <SubtypeUnitTag>묶음 사건</SubtypeUnitTag>
                    )}
                    {coreBadges.map((badgeLabel) => (
                      <SubtypeFacetTag key={badgeLabel}>
                        {badgeLabel}
                      </SubtypeFacetTag>
                    ))}
                  </SubtypeMetaRow>
                </SubtypeStageCard>
              )
            })}
          </CardsGrid>

          {hiddenSubtypeCount > 0 && (
            <MoreSubtypesRow>
              <MoreSubtypesBtn
                type="button"
                onClick={() => setShowAllSubtypes(true)}
              >
                <FiChevronDown size={15} aria-hidden="true" />
                다른 세부 분야 {hiddenSubtypeCount}개 더 보기
              </MoreSubtypesBtn>
            </MoreSubtypesRow>
          )}

          <StageBottomBar $split>
            <StageBackGhostBtn
              type="button"
              onClick={() => {
                setActiveDomainStep(null)
                setShowAllSubtypes(false)
              }}
            >
              <FiArrowLeft size={15} aria-hidden="true" />
              이전 (1차 분야 선택)
            </StageBackGhostBtn>

            <StageSkipButton
              type="button"
              onClick={() => onSelectDomain(activeDomainStep)}
            >
              세부 분야 지정 없이 ‘{activeDomainDef?.label}’로 바로 작성
              <FiArrowRight size={15} aria-hidden="true" />
            </StageSkipButton>
          </StageBottomBar>
        </StageStepPane>
      )}
    </StageRoot>
  )
}

/* ───────────────────────────── 스타일 (고정 외곽 + GPU 가속 무끊김 전환) ───────────────────────────── */

const paneSlideIn = keyframes`
  from {
    opacity: 0;
    transform: translate3d(0, 8px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
`

const StageRoot = styled.div`
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  min-width: 0;
  padding: 14px 8px 20px;
`

const StageStepPane = styled.section`
  display: flex;
  flex-direction: column;
  gap: 28px;
  min-width: 0;
  will-change: transform, opacity;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${paneSlideIn} 0.2s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const StageHeader = styled.header`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
`

const StepIndicatorRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`

const StepBadge = styled.span<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: ${({ $active }) => ($active ? 800 : 650)};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary : theme.colors.text.tertiary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(99, 102, 241, 0.2)'
        : 'rgba(99, 102, 241, 0.1)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.05)'
        : 'rgba(15, 23, 42, 0.04)'};
`

const StepDivider = styled.span`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const StepBackBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.055)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease,
    transform 0.16s ease;

  &:hover {
    transform: translate3d(-2px, 0, 0);
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.09)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const SelectedDomainCrumb = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--cat-text);
  background: ${({ theme }) =>
    `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.12})`};
`

const StageHeading = styled.h2`
  margin: 2px 0 0;
  font-size: 30px;
  font-weight: 850;
  letter-spacing: -0.032em;
  line-height: 1.25;
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 640px) {
    font-size: 23px;
  }
`

const StageSubcopy = styled.p`
  margin: 0;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CardsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;

  @media (max-width: 980px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  @media (max-width: 600px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const CardWatermark = styled.span`
  position: absolute;
  right: 16px;
  bottom: 12px;
  pointer-events: none;
  display: inline-flex;
  color: ${({ theme }) =>
    `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.09 : 0.06})`};
  transform: rotate(-10deg) scale(1);
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    color 0.2s ease;

  svg {
    width: 82px;
    height: 82px;
    stroke-width: 1.25;
  }
`

const CardEnterArrow = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  color: var(--cat-accent);
  opacity: 0;
  transform: translate3d(-6px, 0, 0);
  transition:
    opacity 0.18s ease,
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
`

const DomainStageCard = styled.button<{ $selected: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: stretch;
  gap: 20px;
  min-height: 162px;
  padding: 26px 28px;
  border-radius: 24px;
  border: none;
  overflow: hidden;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transform: translate3d(0, 0, 0);
  backface-visibility: hidden;
  background: ${({ $selected, theme }) =>
    $selected
      ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.12})`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.032)'};
  box-shadow: ${({ $selected }) =>
    $selected ? '0 14px 32px -14px rgba(var(--cat-rgb), 0.42)' : 'none'};
  transition:
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.18s ease,
    box-shadow 0.22s ease;

  &:hover {
    transform: translate3d(0, -4px, 0);
    background: ${({ $selected, theme }) =>
      $selected
        ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.26 : 0.15})`
        : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.15 : 0.085})`};
    box-shadow: 0 18px 36px -16px rgba(var(--cat-rgb), 0.32);

    ${CardWatermark} {
      transform: rotate(-3deg) scale(1.08);
      color: ${({ theme }) =>
        `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.16 : 0.11})`};
    }

    ${CardEnterArrow} {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  &:active {
    transform: scale(0.985);
  }

  &:focus-visible {
    outline: 2.5px solid var(--cat-accent);
    outline-offset: -2px;
  }
`

const SubtypeStageCard = styled.button<{ $selected: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: stretch;
  gap: 16px;
  min-height: 146px;
  padding: 22px 24px 20px;
  border-radius: 22px;
  border: none;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transform: translate3d(0, 0, 0);
  backface-visibility: hidden;
  background: ${({ $selected, theme }) =>
    $selected
      ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.12})`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.032)'};
  box-shadow: ${({ $selected }) =>
    $selected ? '0 14px 30px -14px rgba(var(--cat-rgb), 0.4)' : 'none'};
  transition:
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.18s ease,
    box-shadow 0.22s ease;

  &:hover {
    transform: translate3d(0, -4px, 0);
    background: ${({ $selected, theme }) =>
      $selected
        ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.26 : 0.15})`
        : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.14 : 0.08})`};
    box-shadow: 0 16px 34px -16px rgba(var(--cat-rgb), 0.3);

    ${CardEnterArrow} {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  &:active {
    transform: scale(0.985);
  }

  &:focus-visible {
    outline: 2.5px solid var(--cat-accent);
    outline-offset: -2px;
  }
`

const CardTopRow = styled.div`
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
`

const CardIconBadge = styled.span<{ $selected: boolean }>`
  flex: none;
  width: 50px;
  height: 50px;
  border-radius: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ $selected, theme }) =>
    $selected
      ? 'var(--cat-accent)'
      : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.12})`};
  color: ${({ $selected }) => ($selected ? '#ffffff' : 'var(--cat-accent)')};
  transition:
    transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.18s ease,
    color 0.18s ease;

  ${DomainStageCard}:hover & {
    transform: scale(1.06) rotate(-4deg);
    background: var(--cat-accent);
    color: #ffffff;
  }
`

const CardActiveBadge = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
  color: #ffffff;
  background: var(--cat-accent);
`

const CardTextGroup = styled.div`
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const CardTitle = styled.span`
  font-size: 21px;
  font-weight: 850;
  letter-spacing: -0.025em;
  line-height: 1.25;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CardSummary = styled.p`
  margin: 0;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

const SubtypeTopArea = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const SubtypeTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  ${CardTitle} {
    font-size: 19px;
  }
`

const SubtypeMetaRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const SubtypeUnitTag = styled.span`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 750;
  color: var(--cat-text);
  background: ${({ theme }) =>
    `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.12})`};
`

const SubtypeFacetTag = styled.span`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(255, 255, 255, 0.85)'};
`

const MoreSubtypesRow = styled.div`
  display: flex;
  justify-content: center;
  margin-top: -6px;
`

const MoreSubtypesBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition:
    color 0.16s ease,
    background-color 0.16s ease,
    transform 0.16s ease;

  &:hover {
    transform: translate3d(0, -1px, 0);
    color: var(--cat-text);
    background: ${({ theme }) =>
      `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.18 : 0.1})`};
  }
`

const StageBottomBar = styled.div<{ $split?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: ${({ $split }) => ($split ? 'space-between' : 'flex-end')};
  flex-wrap: wrap;
  gap: 10px 16px;
  padding-top: 2px;
`

const StageBackGhostBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 16px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: color 0.15s ease, background-color 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.045)'};
  }
`

const StageSkipButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 18px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.05)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition:
    color 0.16s ease,
    background-color 0.16s ease,
    transform 0.18s ease;

  &:hover {
    transform: translate3d(0, -1px, 0);
    color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(99, 102, 241, 0.16)'
        : 'rgba(99, 102, 241, 0.09)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`
