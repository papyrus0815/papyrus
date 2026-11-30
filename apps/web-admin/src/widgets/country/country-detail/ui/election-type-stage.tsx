/**
 * 선거 등록 1단계 — 선거 유형 카드(사건 등록 모달의 '1 / 4 분야 선택'과 같은 조판).
 *
 * 예전엔 유형이 폼 한가운데 색 칩 여덟 개였다. 유형은 뒤 칸들(원 · 임기 · 의회 종료)의 쓰임을 정하는
 * 첫 결정이라 카드로 먼저 묻는다. 당시 헌정 체제에서 짐작되는 유형(입법부 없음 → 대선, 비례대표제 →
 * 비례)은 '추천' 표시만 하고 고르는 건 사람 몫이다.
 */
import React from 'react'

import { FiArrowRight, FiCheck } from 'react-icons/fi'
import styled, { keyframes, useTheme } from 'styled-components'

import { ELECTION_TYPE_OPTIONS } from '@/shared/api/election'

import { ELECTION_TYPE_TONE } from './politics-form/politics-form-parts'

/** 유형 카드 문구 — 한 줄 설명 · 예시 */
export const ELECTION_TYPE_CARD_COPY: Record<string, { desc: string; examples: string }> = {
  PRESIDENTIAL_OR_HEAD: {
    desc: '국가원수·정부수반을 뽑는 선거',
    examples: '대통령 선거 · 총통 선거 · 간선 대선',
  },
  PARLIAMENTARY_CONSTITUENCY: {
    desc: '의회 의원을 지역구로 뽑는 총선',
    examples: '국회의원 총선거 · 하원 총선 · 제헌의회 선거',
  },
  PARLIAMENTARY_PROPORTIONAL: {
    desc: '정당 명부 득표로 의석을 나누는 선거',
    examples: '전국구 · 정당명부 비례대표 · 연동형 비례',
  },
  LOCAL: {
    desc: '시·도지사와 지방의회를 뽑는 선거',
    examples: '전국동시지방선거 · 주지사 선거 · 시의회 선거',
  },
  BY_ELECTION: {
    desc: '임기 중 빈자리를 채우거나 임기 중간에 치르는 선거',
    examples: '재·보궐선거 · 미국 중간선거',
  },
  PRIMARY: {
    desc: '정당이 후보를 정하는 당내 선거',
    examples: '대통령 후보 경선 · 프라이머리 · 코커스',
  },
  REFERENDUM_OR_PLEBISCITE: {
    desc: '헌법 개정·주요 정책을 직접 묻는 투표',
    examples: '개헌 국민투표 · 브렉시트 투표 · 신임 투표',
  },
  OTHER: {
    desc: '위 분류에 맞지 않는 선거',
    examples: '선거인단 선거 · 교황 선출 · 왕 선출',
  },
}

export function ElectionTypeStage({
  stepLabel,
  selectedType,
  recommendedType,
  recommendedReason,
  onSelect,
  onSkip,
  skipLabel,
}: {
  /** '1 / 3' */
  stepLabel: string
  /** 이미 고른 유형(다시 열었을 때 표시) — 처음이면 null */
  selectedType: string | null
  recommendedType: string | null
  /** 추천 근거(헌정 체제 이름) — 카드 title */
  recommendedReason?: string | null
  onSelect: (electionType: string) => void
  onSkip: () => void
  skipLabel: string
}) {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  return (
    <StageRoot>
      <StageTopBar>
        <StepCounterText>{stepLabel}</StepCounterText>
        <StageHeading id="election-type-stage-heading">선거 유형</StageHeading>
      </StageTopBar>

      <CardsGrid role="group" aria-labelledby="election-type-stage-heading">
        {ELECTION_TYPE_OPTIONS.map((option) => {
          const tone = ELECTION_TYPE_TONE[option.value]
          const copy = ELECTION_TYPE_CARD_COPY[option.value]
          const TypeIcon = tone?.Icon
          const isSelected = option.value === selectedType
          const isRecommended = option.value === recommendedType
          return (
            <TypeCard
              key={option.value}
              type="button"
              $selected={isSelected}
              aria-pressed={isSelected}
              title={
                isRecommended && recommendedReason
                  ? `당시 헌정 체제(${recommendedReason})에서 짐작되는 유형`
                  : undefined
              }
              style={
                tone
                  ? ({
                      '--cat-rgb': tone.rgb,
                      '--cat-text': isDark ? tone.textDark : tone.text,
                      '--cat-accent': tone.accent,
                    } as React.CSSProperties)
                  : undefined
              }
              onClick={() => onSelect(option.value)}
            >
              <span className="card-top">
                {TypeIcon ? (
                  <span className="icon-wrap" aria-hidden>
                    <TypeIcon size={17} />
                  </span>
                ) : null}
                <strong>{option.label}</strong>
                {isSelected ? (
                  <span className="selected-check" aria-hidden>
                    <FiCheck size={13} />
                  </span>
                ) : isRecommended ? (
                  <span className="recommend-tag">추천</span>
                ) : (
                  <span className="enter-arrow" aria-hidden>
                    <FiArrowRight size={15} />
                  </span>
                )}
              </span>
              {copy ? <span className="card-sub">{copy.desc}</span> : null}
              {copy ? <span className="card-example">{copy.examples}</span> : null}
            </TypeCard>
          )
        })}
      </CardsGrid>

      <StageBottomBar>
        <StageSkipButton type="button" onClick={onSkip}>
          {skipLabel}
          <FiArrowRight size={14} aria-hidden />
        </StageSkipButton>
      </StageBottomBar>
    </StageRoot>
  )
}

/* ─── 조판 — 사건 등록 1단계(domain-entry-stage)와 같은 값 ─── */

const paneFadeIn = keyframes`
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
`

const StageRoot = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 910px;
  margin: 0 auto;
  padding: 4px 0;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${paneFadeIn} 0.16s ease-out both;
  }
`

const StageTopBar = styled.header`
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
`

const StepCounterText = styled.span`
  font-size: 12px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const StageHeading = styled.h2`
  margin: 0;
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CardsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  width: 100%;

  @media (max-width: 840px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

const TypeCard = styled.button<{ $selected: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  min-height: 128px;
  padding: 15px 18px;
  border-radius: 14px;
  border: 1.5px solid
    ${({ theme, $selected }) =>
      $selected ? 'rgba(var(--cat-rgb), 0.65)' : theme.colors.border.light};
  background: ${({ theme, $selected }) =>
    $selected
      ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.22 : 0.085})`
      : theme.colors.background.secondary};
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background 140ms ease;

  .card-top {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-width: 0;

    strong {
      flex: 1;
      font-size: 16.5px;
      font-weight: 800;
      letter-spacing: -0.015em;
      line-height: 1.3;
      color: ${({ theme, $selected }) => ($selected ? 'var(--cat-text)' : theme.colors.text.primary)};
    }
  }
  .icon-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    flex-shrink: 0;
    background: ${({ theme }) => `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.24 : 0.13})`};
    color: var(--cat-text);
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
  .recommend-tag {
    flex-shrink: 0;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    line-height: 22px;
    color: var(--cat-text);
    background: ${({ theme }) => `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.24 : 0.12})`};
  }
  .enter-arrow {
    display: inline-flex;
    color: var(--cat-accent);
    opacity: 0;
    transform: translateX(-4px);
    transition:
      opacity 140ms ease,
      transform 140ms ease;
  }
  .card-sub {
    margin-top: auto;
    font-size: 13.5px;
    line-height: 1.45;
    color: ${({ theme }) => theme.colors.text.secondary};
    word-break: keep-all;
  }
  .card-example {
    font-size: 12px;
    line-height: 1.4;
    color: ${({ theme }) => theme.colors.text.tertiary};
    word-break: keep-all;
  }

  &:hover {
    border-color: rgba(var(--cat-rgb), 0.55);
    background: ${({ theme, $selected }) =>
      $selected
        ? `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.25 : 0.11})`
        : `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.12 : 0.05})`};

    .enter-arrow {
      opacity: 1;
      transform: none;
    }
  }
  &:focus-visible {
    outline: none;
    border-color: var(--cat-accent);
  }
`

const StageBottomBar = styled.div`
  display: flex;
  justify-content: flex-end;
  padding-top: 8px;
`

const StageSkipButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 40px;
  padding: 0 18px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.primary};
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background 140ms ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(99, 102, 241, 0.14)' : 'rgba(99, 102, 241, 0.06)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`
