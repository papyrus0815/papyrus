/**
 * 등록 1단계 — 종류 카드(사건 등록 모달의 '1 / 4 분야 선택'과 같은 조판). 선거 유형 · 정당 종류가 함께 쓴다.
 *
 * 종류는 뒤 칸들의 쓰임을 정하는 첫 결정이라 폼 한가운데 색 칩 대신 카드로 먼저 묻는다.
 * 당시 헌정 체제에서 짐작되는 종류는 '추천' 표시만 하고 고르는 건 사람 몫이다.
 */
import React from 'react'

import type { IconType } from 'react-icons'
import { FiArrowRight, FiCheck } from 'react-icons/fi'
import styled, { keyframes, useTheme } from 'styled-components'

export interface RegisterKindCard {
  value: string
  label: string
  desc: string
  examples: string
  Icon: IconType
  /** 'r, g, b' · 밝은 글자 · 어두운 글자 · 진한 점 */
  rgb: string
  text: string
  textDark: string
  accent: string
}

export function RegisterKindStage({
  stepLabel,
  heading,
  cards,
  selectedValue,
  recommendedValue,
  recommendedReason,
  onSelect,
  onSkip,
  skipLabel,
}: {
  /** '1 / 3' */
  stepLabel: string
  heading: string
  cards: ReadonlyArray<RegisterKindCard>
  /** 이미 고른 종류(다시 열었을 때 표시) — 처음이면 null */
  selectedValue: string | null
  recommendedValue: string | null
  /** 추천 근거(헌정 체제 이름) — 카드 title */
  recommendedReason?: string | null
  onSelect: (value: string) => void
  onSkip: () => void
  skipLabel: string
}) {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'
  const headingId = React.useId()
  const columnCount = kindStageColumnCount(cards.length)

  return (
    <StageRoot $columns={columnCount}>
      <StageTopBar>
        <StepCounterText>{stepLabel}</StepCounterText>
        <StageHeading id={headingId}>{heading}</StageHeading>
      </StageTopBar>

      <CardsGrid role="group" aria-labelledby={headingId} $columns={columnCount}>
        {cards.map((card) => {
          const CardIcon = card.Icon
          const isSelected = card.value === selectedValue
          const isRecommended = card.value === recommendedValue
          return (
            <TypeCard
              key={card.value}
              type="button"
              $selected={isSelected}
              aria-pressed={isSelected}
              title={
                isRecommended && recommendedReason
                  ? `당시 헌정 체제(${recommendedReason})에서 짐작되는 종류`
                  : undefined
              }
              style={
                {
                  '--cat-rgb': card.rgb,
                  '--cat-text': isDark ? card.textDark : card.text,
                  '--cat-accent': card.accent,
                } as React.CSSProperties
              }
              onClick={() => onSelect(card.value)}
            >
              <span className="card-top">
                <span className="icon-wrap" aria-hidden>
                  <CardIcon size={17} />
                </span>
                <strong>{card.label}</strong>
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
              <span className="card-sub">{card.desc}</span>
              <span className="card-example">{card.examples}</span>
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

/**
 * 카드 열 수 — 4장 이하는 한 줄(행정부 방식 4장이 3+1로 떨어져 세로로 길었다), 그보다 많으면 두 줄
 * (정당 6장 = 3×2, 선거 8장 = 4×2). 4열이면 무대·모달도 그만큼 넓힌다.
 */
export function kindStageColumnCount(cardCount: number): number {
  if (cardCount <= 4) return Math.max(1, cardCount)
  return Math.min(4, Math.ceil(cardCount / 2))
}

const StageRoot = styled.div<{ $columns: number }>`
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: ${({ $columns }) => ($columns >= 4 ? 1160 : 910)}px;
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

const CardsGrid = styled.div<{ $columns: number }>`
  display: grid;
  grid-template-columns: repeat(${({ $columns }) => $columns}, minmax(0, 1fr));
  gap: 14px;
  width: 100%;

  /* 4열은 좁아지면 3+1로 떨어지지 않게 바로 2×2로 */
  @media (max-width: 1080px) {
    grid-template-columns: repeat(${({ $columns }) => ($columns >= 4 ? 2 : Math.min($columns, 3))}, minmax(0, 1fr));
  }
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
      theme.mode === 'dark' ? 'rgba(115, 115, 115, 0.14)' : 'rgba(115, 115, 115, 0.06)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`
