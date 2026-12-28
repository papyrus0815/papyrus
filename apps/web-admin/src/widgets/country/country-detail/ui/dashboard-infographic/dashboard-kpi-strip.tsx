import type { ComponentType } from 'react'

import styled from 'styled-components'

import { DIGIT_DISPLAY } from './dashboard-digits'

/**
 * 국가 대시보드 맨 위 — 이 나라에 쌓인 기록을 숫자 타일 한 줄로.
 *
 * 대시보드인데 첫 화면에 "얼마나 있는지"가 없었다(숫자는 카드 머리 작은 회색 글자에 흩어져 있었다).
 * 타일 하나 = 아이콘 · 큰 숫자 · 이름. 누르면 그 탭으로 간다. 0건은 옅게, 불러오는 중엔 '–'.
 */
export interface DashboardKpiItem {
  key: string
  label: string
  value: number
  loading?: boolean
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>
  /** 아이콘 동그라미 색(라이트 기준) */
  tone: string
  tip?: string
  onOpen: () => void
}

export function DashboardKpiStrip({ items }: { items: DashboardKpiItem[] }) {
  return (
    <KpiGrid role="list" aria-label="기록 요약">
      {items.map((item) => {
        const Icon = item.icon
        const empty = !item.loading && item.value === 0
        return (
          <KpiTile
            key={item.key}
            role="listitem"
            type="button"
            $empty={empty}
            data-tip={item.tip ?? `${item.label} 보기`}
            aria-label={`${item.label} ${item.loading ? '불러오는 중' : `${item.value}건`}`}
            onClick={item.onOpen}
          >
            <KpiIcon $tone={item.tone} aria-hidden="true">
              <Icon size={15} aria-hidden />
            </KpiIcon>
            <KpiValue>
              {item.loading ? '–' : item.value.toLocaleString('ko-KR')}
            </KpiValue>
            <KpiLabel>{item.label}</KpiLabel>
          </KpiTile>
        )
      })}
    </KpiGrid>
  )
}

const KpiGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 1180px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (max-width: 560px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
`

const KpiTile = styled.button<{ $empty: boolean }>`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto auto;
  column-gap: 12px;
  row-gap: 1px;
  align-items: center;
  padding: 14px 16px;
  border: none;
  border-radius: 20px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.035)' : '#ffffff'};
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  opacity: ${({ $empty }) => ($empty ? 0.55 : 1)};
  transition:
    background 0.15s ease,
    transform 0.15s ease,
    opacity 0.15s ease;

  &:hover {
    opacity: 1;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : '#ffffff'};
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark' ? 'none' : '0 6px 18px -10px rgba(15, 23, 42, 0.18)'};
    transform: translateY(-1px);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const KpiIcon = styled.span<{ $tone: string }>`
  grid-row: 1 / span 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  color: ${({ $tone }) => $tone};
  background: ${({ $tone, theme }) =>
    `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 22 : 12}%, transparent)`};
`

const KpiValue = styled.strong`
  font-size: 20px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  ${DIGIT_DISPLAY}
`

const KpiLabel = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`
