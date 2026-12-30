/**
 * 생애 막대 — 태어난 해에서 세상을 떠난 해까지. 날짜를 적는 대로 그려진다.
 * 모르는 쪽은 점선으로 흐려지고, 살아 있으면 '현재'까지 이어진다. 입력은 아래 칸에서 하고 여기선 보여 주기만 한다.
 */
import React from 'react'

import styled from 'styled-components'

import type { Era } from '@/shared/api/persons'

import { calcLifespan } from '../person-register-view.helpers'

export interface LifespanPoint {
  era: Era
  year: string
  month: string
  day: string
  isUnknown: boolean
  isApproximate: boolean
}

interface LifespanBarProps {
  birth: LifespanPoint
  death: LifespanPoint
  isAlive: boolean
}

const toNumber = (text: string) => {
  const parsed = Number.parseInt(text, 10)
  return Number.isNaN(parsed) ? undefined : parsed
}
const isKnown = (point: LifespanPoint) => !point.isUnknown && toNumber(point.year) !== undefined

export function formatLifespanPoint(point: LifespanPoint, emptyText: string): string {
  if (point.isUnknown) return '미상'
  if (!isKnown(point)) return emptyText
  const year = `${point.isApproximate ? '약 ' : ''}${point.era === 'BC' ? '기원전 ' : ''}${toNumber(point.year)}년`
  const month = toNumber(point.month)
  if (!month) return year
  const day = toNumber(point.day)
  return day ? `${year} ${month}월 ${day}일` : `${year} ${month}월`
}

export function lifespanAgeText(birth: LifespanPoint, death: LifespanPoint, isAlive: boolean): string | null {
  if (!isKnown(birth) || (!isAlive && !isKnown(death))) return null
  const toDate = (point: LifespanPoint) => ({
    era: point.era,
    year: toNumber(point.year) as number,
    month: toNumber(point.month),
    day: toNumber(point.day),
  })
  const today = new Date()
  const end = isAlive
    ? { era: 'AD' as Era, year: today.getFullYear(), month: today.getMonth() + 1, day: today.getDate() }
    : toDate(death)
  const age = calcLifespan(toDate(birth), end)
  if (age == null) return null
  const isApproximate = birth.isApproximate || (!isAlive && death.isApproximate)
  return `${isAlive ? '' : '향년 '}${isApproximate ? '약 ' : ''}${age}세`
}

export function LifespanBar({ birth, death, isAlive }: LifespanBarProps) {
  const birthKnown = isKnown(birth)
  const deathKnown = !isAlive && isKnown(death)
  const ageText = lifespanAgeText(birth, death, isAlive)
  return (
    <Bar role="group" aria-label="생애">
      <End>
        <small>출생</small>
        <strong data-empty={!birthKnown || undefined}>{formatLifespanPoint(birth, '언제 태어났나요')}</strong>
      </End>
      <Track aria-hidden={!ageText || undefined}>
        <Dot $filled={birthKnown} />
        <Line $solid={Boolean(ageText)} />
        {ageText && <Age aria-live="polite">{ageText}</Age>}
        {ageText && <Line $solid />}
        <Dot $filled={deathKnown || isAlive} />
      </Track>
      <End $right>
        <small>{isAlive ? '지금' : '사망'}</small>
        <strong data-empty={(!isAlive && !deathKnown) || undefined}>
          {isAlive ? '생존 중' : formatLifespanPoint(death, '언제 떠났나요')}
        </strong>
      </End>
    </Bar>
  )
}

const Bar = styled.div`
  display: grid;
  grid-template-columns: auto minmax(40px, 1fr) auto;
  align-items: center;
  gap: 18px;
  padding: 13px 18px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};

  @container life-layout (max-width: 560px) {
    gap: 10px;
    padding: 12px;
  }
`

const End = styled.div<{ $right?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 1px;
  text-align: ${({ $right }) => ($right ? 'right' : 'left')};
  font-variant-numeric: tabular-nums;

  small {
    font-size: 11px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  strong {
    font-size: 14.5px;
    font-weight: 750;
    letter-spacing: -0.01em;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  strong[data-empty] {
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  @container life-layout (max-width: 560px) {
    strong {
      font-size: 13px;
    }
  }
`

const Track = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
`

const Dot = styled.span<{ $filled: boolean }>`
  flex-shrink: 0;
  width: 9px;
  height: 9px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 2px solid
    ${({ $filled, theme }) => ($filled ? theme.colors.text.primary : theme.colors.border.dark)};
  background: ${({ $filled, theme }) => ($filled ? theme.colors.text.primary : 'transparent')};
  transition: background 0.2s ease;
`

const Line = styled.span<{ $solid: boolean }>`
  flex: 1;
  min-width: 6px;
  border-top: 2px ${({ $solid }) => ($solid ? 'solid' : 'dashed')}
    ${({ $solid, theme }) => ($solid ? theme.colors.text.primary : theme.colors.border.medium)};
`

const Age = styled.span`
  flex-shrink: 0;
  margin: 0 10px;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
`
