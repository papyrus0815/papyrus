/**
 * 국가 상세 화면 로딩 자리 (`CountryDetailSkeleton`) — 예전엔 상단 탭·머리·벤토 격자 모양을 흉내 낸
 * 스켈레톤이었으나 로딩바로 바꿨다. 호출부를 그대로 두려고 이름·속성은 유지한다.
 */
import React from 'react'

import { LoadingBar } from '@/shared/ui/loading-bar'

export interface CountryDetailSkeletonProps {
  activeTab?: string
  isHistorical?: boolean
}

export const CountryDetailSkeleton: React.FC<CountryDetailSkeletonProps> = () => (
  <LoadingBar label="국가 정보를 불러오는 중" style={{ padding: '0 0 12px' }} />
)
