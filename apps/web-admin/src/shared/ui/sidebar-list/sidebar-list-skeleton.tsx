/**
 * 사이드바 목록 로딩 자리 — 예전엔 채널 행 모양의 회색 막대(스켈레톤)였으나 로딩바로 바꿨다.
 * 이름은 호출부(국가·인물·사건 목록 사이드바)를 그대로 두려고 유지한다.
 */
import React from 'react'

import { LoadingBar } from '@/shared/ui/loading-bar'

interface SidebarListSkeletonProps {
  /** 스크린리더 라벨 — 예: '국가 목록 로딩 중' */
  label: string
}

export function SidebarListSkeleton({ label }: SidebarListSkeletonProps) {
  return <LoadingBar label={label} style={{ padding: '10px 12px' }} />
}
