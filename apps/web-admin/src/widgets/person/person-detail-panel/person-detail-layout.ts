/**
 * 인물 상세 지면 골격 — 사건 상세(pages/events/detail/styles.ts)와 같은 두 단:
 * 왼쪽은 읽는 글(이름·요약·탭·본문), 오른쪽은 한눈에 보는 정보 칸(사진·생몰·국적·가족·전기 목차).
 * 폭이 모자라거나 정보 칸을 접으면 사진·정보가 머리로 돌아가는 한 단이 된다.
 */
import { useCallback, useLayoutEffect, useState } from 'react'

import styled, { css } from 'styled-components'

import {
  AvatarButton,
  DetailCountryRow,
  FamilyBadge,
  FamilyBadgeRow,
  KpiIcon,
  KpiItem,
  KpiLabel,
  KpiStrip,
  KpiValue,
} from './person-detail-panel.styles'

/** 두 단이 서는 최소 폭 — 사건 상세(eventdetail 920px)와 같은 값 */
export const TWO_COLUMN_MIN_WIDTH = 920

const FACTS_OPEN_KEY = 'papyrus.persons.detailFactsOpen'

function readFactsOpen(): boolean {
  try {
    return window.localStorage.getItem(FACTS_OPEN_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * 지면 폭을 재서 두 단이 설 수 있는지 판단한다. 화면 폭이 아니라 자기 폭(왼쪽 내비가 접힐 수 있다)이고,
 * 컨테이너 쿼리는 안쪽 전체 화면 창(fixed)의 기준을 바꿔 버려 쓰지 않는다.
 */
export function usePersonDetailColumns(enabled: boolean) {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [fits, setFits] = useState(false)
  const [factsOpen, setFactsOpen] = useState(readFactsOpen)

  useLayoutEffect(() => {
    if (!enabled || !element) return undefined
    const measure = () => setFits(element.offsetWidth >= TWO_COLUMN_MIN_WIDTH)
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [enabled, element])

  const toggleFacts = useCallback(() => {
    setFactsOpen((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(FACTS_OPEN_KEY, next ? '1' : '0')
      } catch {
        /* 저장하지 못해도 이번 화면에서는 접힌다 */
      }
      return next
    })
  }, [])

  const canSplit = enabled && fits
  return { setElement, canSplit, factsOpen, twoColumn: canSplit && factsOpen, toggleFacts }
}

const hairline = css`
  ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')}
`

export const DetailBody = styled.div<{ $twoColumn: boolean }>`
  min-width: 0;
  ${({ $twoColumn }) =>
    $twoColumn &&
    css`
      display: grid;
      grid-template-columns: minmax(0, 1fr) clamp(296px, 24%, 340px);
      width: 100%;
      max-width: 1360px;
      margin-inline: auto;
      min-height: calc(var(--canvas-height, 100vh) - var(--person-topbar-h, 43px));
    `}
`

export const DetailMain = styled.div`
  min-width: 0;
`

export const DetailAside = styled.aside`
  min-width: 0;
  border-left: 1px solid ${hairline};
`

export const DetailAsideSticky = styled.div`
  position: sticky;
  top: var(--person-topbar-h, 43px);
  max-height: calc(var(--canvas-height, 100vh) - var(--person-topbar-h, 43px));
  overflow-y: auto;
  scrollbar-width: thin;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 24px 22px 48px;

  /* 사진 — 정보 칸 폭을 채우는 대표 그림. 사진이 없으면 작은 자리만 */
  ${AvatarButton} {
    width: 100%;
    height: auto;
    aspect-ratio: 1 / 1.08;
    border-radius: 16px;
    box-shadow: none;
  }
  ${AvatarButton}[data-empty] {
    width: 76px;
    aspect-ratio: 1;
    border-radius: 50%;
    > svg {
      width: 32px;
      height: 32px;
    }
  }

  /* 머리의 알약들을 '라벨 | 값' 줄로 — 사건 상세 정보 칸과 같은 모양 */
  ${KpiStrip} {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    margin: 0;
  }
  ${KpiStrip}:empty {
    display: none;
  }
  ${KpiItem}, ${FamilyBadgeRow} {
    display: grid;
    grid-template-columns: 64px minmax(0, 1fr);
    align-items: baseline;
    gap: 10px;
    height: auto;
    padding: 0;
    border-radius: 0;
    background: none;
    backdrop-filter: none;
  }
  ${KpiIcon} {
    display: none;
  }
  ${KpiLabel} {
    position: static;
    width: auto;
    height: auto;
    margin: 0;
    overflow: visible;
    clip: auto;
    clip-path: none;
    white-space: normal;
    word-break: keep-all;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  ${KpiValue} {
    overflow: visible;
    white-space: normal;
    overflow-wrap: anywhere;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.5;
  }
  ${DetailCountryRow} {
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    &:hover {
      background: none;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }
  ${FamilyBadge} {
    height: auto;
    padding: 0;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.5;
    &:is(button):hover {
      background: none;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }
`

/** 정보 칸 첫 줄 — 생몰 */
export const AsideLifespan = styled.p`
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.45;
  letter-spacing: -0.01em;
  word-break: keep-all;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};
`

/** '(향년 78세)'가 '(향년 / 78세)'로 쪼개지지 않게 */
export const AsideAge = styled.span`
  display: inline-block;
`

/** 가족 항목 묶음 — 머리의 알약 안에서는 그대로 이어지고, 정보 칸에서는 값 칸 하나가 된다 */
export const FamilyBadges = styled.span`
  display: contents;
  ${DetailAsideSticky} & {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
  }
`

export const Lede = styled.p<{ $clamped: boolean }>`
  max-width: 840px;
  margin: 16px 0 0;
  font-size: 15.5px;
  line-height: 1.75;
  word-break: keep-all;
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.text.secondary};
  ${({ $clamped }) =>
    $clamped &&
    css`
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    `}
  @media (max-width: 640px) {
    font-size: 14.5px;
  }
`

export const LedeToggle = styled.button`
  margin-top: 6px;
  padding: 2px 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
    border-radius: 4px;
  }
`

/** 정보 칸 접기 — 사건 상세 상단 바의 것과 같은 단추 */
export const FactsToggle = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? (theme.mode === 'dark' ? '#323232' : '#dcdcdc') : 'transparent'};
  background: ${({ theme, $active }) =>
    $active ? (theme.mode === 'dark' ? '#242424' : '#f2f2f2') : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  cursor: pointer;
  svg {
    width: 14px;
    height: 14px;
    transform: scaleX(-1);
  }
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`
