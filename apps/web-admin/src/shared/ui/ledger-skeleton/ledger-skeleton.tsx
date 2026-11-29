/**
 * 장부형 화면의 로딩 자리 — 예전엔 표·KPI·2단·벤토 모양을 회색 막대로 흉내 낸 스켈레톤이었으나
 * 전부 로딩바(`LoadingBar`)로 바꿨다. 호출부를 그대로 두려고 이름·속성은 유지하고, 속성은 잡아 둘 높이에만 쓴다.
 */
import React from 'react'

import { LoadingBar } from '@/shared/ui/loading-bar'

/* ── KPI 줄 ── */

export interface LedgerKpiStripSkeletonProps {
  cells?: number
}

export const LedgerKpiStripSkeleton: React.FC<LedgerKpiStripSkeletonProps> = () => (
  <LoadingBar label="지표를 불러오는 중" />
)

/* ── 도구 줄 ── */

export interface LedgerToolbarSkeletonProps {
  pills?: number
}

export const LedgerToolbarSkeleton: React.FC<LedgerToolbarSkeletonProps> = () => (
  <LoadingBar label="불러오는 중" />
)

/* ── 장부 표 ── */

export interface LedgerTableSkeletonProps {
  rows?: number
  columns?: number
  showKpi?: boolean
  showToolbar?: boolean
  label?: string
}

export const LedgerTableSkeleton: React.FC<LedgerTableSkeletonProps> = ({
  rows = 7,
  label = '장부 목록을 불러오는 중',
}) => <LoadingBar label={label} minHeight={Math.min(320, rows * 32)} />

/* ── 2단(목록 · 상세) ── */

export interface LedgerSplitPaneSkeletonProps {
  rows?: number
  label?: string
}

export const LedgerSplitPaneSkeleton: React.FC<LedgerSplitPaneSkeletonProps> = ({
  rows = 7,
  label = '상세 장부를 불러오는 중',
}) => <LoadingBar label={label} minHeight={Math.min(320, rows * 32)} />

/* ── 벤토 카드(대시보드) ── */

export interface LedgerBentoCardSkeletonProps {
  rows?: number
  showMetric?: boolean
  minHeight?: number
}

export const LedgerBentoCardSkeleton: React.FC<LedgerBentoCardSkeletonProps> = ({
  minHeight = 168,
}) => <LoadingBar label="카드를 불러오는 중" minHeight={minHeight} />

/* ── 오른쪽 칸 라우트 Suspense 대체(ContentAreaShell <Outlet /> 전용) ── */

export const LedgerPaneSuspenseFallback: React.FC<{ label?: string }> = ({
  label = '화면을 불러오는 중',
}) => <LoadingBar label={label} bare style={{ padding: '0' }} />
