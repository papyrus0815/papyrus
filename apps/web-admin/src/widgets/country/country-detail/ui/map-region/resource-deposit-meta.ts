/**
 * 자원 매장지 공용 라벨·색 — 목록 화면과 등록 모달이 함께 쓴다.
 */
import type {
  ResourceDepositStatus,
  ResourceDepositType,
} from '@/entities/country/api.resource-deposit'

export const DEPOSIT_TYPE_OPTIONS: ReadonlyArray<{
  value: ResourceDepositType
  label: string
}> = [
  { value: 'COALFIELD', label: '탄전' },
  { value: 'OILFIELD', label: '유전' },
  { value: 'GASFIELD', label: '가스전' },
  { value: 'MINE', label: '광산' },
  { value: 'OTHER', label: '기타' },
]

export const DEPOSIT_TYPE_LABEL: Record<ResourceDepositType, string> = {
  COALFIELD: '탄전',
  OILFIELD: '유전',
  GASFIELD: '가스전',
  MINE: '광산',
  OTHER: '기타',
}

export const DEPOSIT_STATUS_OPTIONS: ReadonlyArray<{
  value: ResourceDepositStatus
  label: string
}> = [
  { value: 'DEVELOPING', label: '탐사·개발 중' },
  { value: 'ACTIVE', label: '운영·생산 중' },
  { value: 'CLOSED', label: '폐광·생산 종료' },
]

export const DEPOSIT_STATUS_LABEL: Record<ResourceDepositStatus, string> = {
  DEVELOPING: '탐사·개발 중',
  ACTIVE: '운영·생산 중',
  CLOSED: '폐광·생산 종료',
}

/** 유형별로 처음 제안할 자원 — 자원 사전에 없으면 이 분류로 만든다 */
export const DEPOSIT_RESOURCE_HINTS: Record<
  ResourceDepositType,
  { suggestions: string[]; categoryName: string }
> = {
  COALFIELD: { suggestions: ['석탄', '무연탄', '갈탄'], categoryName: '에너지 자원' },
  OILFIELD: { suggestions: ['석유', '천연가스'], categoryName: '에너지 자원' },
  GASFIELD: { suggestions: ['천연가스', '콘덴세이트'], categoryName: '에너지 자원' },
  MINE: {
    suggestions: ['금', '은', '구리', '철광석', '아연', '납'],
    categoryName: '광물 자원',
  },
  OTHER: { suggestions: [], categoryName: '기타 자원' },
}

/** 생산 기간 표기 — "1883 – 1976", "1950 –", "– 1976" */
export function formatProductionPeriod(
  startYear: number | null,
  endYear: number | null,
): string | null {
  if (startYear == null && endYear == null) return null
  return `${startYear ?? ''} – ${endYear ?? ''}`.trim()
}

export function getDepositTypeBadge(
  type: ResourceDepositType,
  isDark: boolean,
): { label: string; color: string; bg: string } {
  const label = DEPOSIT_TYPE_LABEL[type]
  switch (type) {
    case 'COALFIELD':
      return isDark
        ? { label, color: '#d4d4d8', bg: 'rgba(212, 212, 216, 0.14)' }
        : { label, color: '#3f3f46', bg: 'rgba(63, 63, 70, 0.1)' }
    case 'OILFIELD':
      return isDark
        ? { label, color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' }
        : { label, color: '#b45309', bg: 'rgba(217, 119, 6, 0.1)' }
    case 'GASFIELD':
      return isDark
        ? { label, color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)' }
        : { label, color: '#0369a1', bg: 'rgba(2, 132, 199, 0.1)' }
    case 'MINE':
      return isDark
        ? { label, color: '#f0abfc', bg: 'rgba(240, 171, 252, 0.14)' }
        : { label, color: '#a21caf', bg: 'rgba(162, 28, 175, 0.1)' }
    case 'OTHER':
      return isDark
        ? { label, color: '#a1a1aa', bg: 'rgba(161, 161, 170, 0.14)' }
        : { label, color: '#52525b', bg: 'rgba(82, 82, 91, 0.1)' }
  }
}

/** 지도·벤토용 단색 */
export function getDepositTypeColor(
  type: ResourceDepositType,
  isDark: boolean,
): string {
  const palette: Record<ResourceDepositType, [string, string]> = {
    COALFIELD: ['#a1a1aa', '#52525b'],
    OILFIELD: ['#fbbf24', '#d97706'],
    GASFIELD: ['#38bdf8', '#0284c7'],
    MINE: ['#e879f9', '#a21caf'],
    OTHER: ['#71717a', '#a1a1aa'],
  }
  return isDark ? palette[type][0] : palette[type][1]
}
