/**
 * 대시보드 그래프 로딩 자리 — 예전엔 그래프 모양(축·막대 트랙·피라미드·달력)을 흉내 낸 골격이었으나
 * 앱 전역에서 스켈레톤을 걷어 내며 로딩바(`LoadingBar`)로 바꿨다. 호출부를 그대로 두려고 이름·variant는 유지하고,
 * variant는 잡아 둘 높이에만 쓴다(그래프가 들어올 때 아래 지면이 덜 튀게).
 */
import React from 'react'

import { LoadingBar } from '@/shared/ui/loading-bar'

type LineProps = {
  variant: 'line'
  /** 나란히 놓을 그래프 수 */
  count?: number
  /** 요약 숫자 줄이 있는 그래프인가 */
  summary?: boolean
}

type BarsProps = {
  variant: 'bars'
  rows?: number
}

type PyramidProps = {
  variant: 'pyramid'
}

type CalendarProps = {
  variant: 'calendar'
}

type TextProps = {
  variant: 'text'
  lines?: number
}

export type ChartSkeletonProps = LineProps | BarsProps | PyramidProps | CalendarProps | TextProps

function reservedHeight(props: ChartSkeletonProps): number | undefined {
  switch (props.variant) {
    case 'line':
      return 248
    case 'pyramid':
      return 280
    case 'calendar':
      return 240
    case 'bars':
      return Math.min(240, (props.rows ?? 5) * 28)
    default:
      return undefined
  }
}

export function ChartSkeleton(props: ChartSkeletonProps) {
  return <LoadingBar label="그래프를 불러오는 중" minHeight={reservedHeight(props)} />
}
