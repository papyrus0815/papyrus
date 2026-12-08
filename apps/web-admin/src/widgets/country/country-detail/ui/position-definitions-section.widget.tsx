/**
 * 관직/직위 정의 목록 및 등록/수정 섹션
 * - categoryId: 중앙부처 카테고리 페이지에서 고정 주입
 * - organizationId: 행정기구 페이지에서 고정 주입
 * - 둘 다 없으면 전체 목록 + 직접 선택
 */
import React, { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import styled from 'styled-components'
import {
  FiPlus,
  FiArrowLeft,
  FiArrowUpRight,
  FiEdit2,
  FiTrash2,
  FiChevronDown,
  FiLayers,
  FiAward,
  FiSearch,
  FiX,
} from 'react-icons/fi'
import type { UnifiedCountry } from '@/entities/country/model/unified-types'
import {
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import { useCountries } from '@/features/country/api'
import { useConstituentHistoricalPolities } from '@/features/government-info/model/use-constituent-historical-polities'
import { useHistoricalCountries } from '@/features/historical-country/use-historical-countries.hook'
import { CountryPicker } from '@/shared/ui/country-picker'
import { personCareerApi } from '@/shared/api/person-career'
import type { CreateGovernmentPositionDefinitionDto } from '@/shared/api/person-career'
import { administrationDepartmentApi } from '@/shared/api/administration-department'
import {
  administrationDepartmentsByCountryQueryKey,
  administrationDepartmentsByHistoricalCountryQueryKey,
} from '@/shared/lib/ministry-department/ministry-department-query-keys'
import { getApiErrorMessage } from '@/shared/lib/get-api-error-message'
import { confirm } from '@/shared/ui/confirm-dialog'
import { PrimaryActionButton } from '@/shared/ui/primary-action-button'
import { notify } from '@/shared/ui/toast'
import { SelectModal, type SelectOption } from '@/shared/ui/select-modal/select-modal'
import type { GovernmentPositionDefinition } from '@/shared/api/government-positions'
import * as DashboardStyles from './country-detail-dashboard.styles'
import {
  FormCardWrapper,
  FormHeader,
  FormHeaderTitle,
  BackButton,
  FormSectionInner,
  FormRows,
  FieldRow,
  FieldLabel,
  FieldControl,
  FieldHint,
  Required,
  Input,
} from '@/shared/ui/register-form-layout'

/* ─── 직위 유형 옵션 ─── */
const POSITION_TYPE_OPTIONS: SelectOption<string>[] = [
  { value: 'HEAD_OF_STATE', label: '국가 원수' },
  { value: 'HEAD_OF_GOVERNMENT', label: '정부 수반' },
  { value: 'DEPUTY_HEAD_OF_STATE', label: '부통령' },
  { value: 'HEIR_APPARENT', label: '왕세자·세자' },
  { value: 'REGENT', label: '섭정' },
  { value: 'CABINET_MINISTER', label: '각료/장관' },
  { value: 'VICE_MINISTER', label: '차관' },
  { value: 'LEGISLATOR', label: '의회의원' },
  { value: 'JUDICIARY', label: '사법부' },
  { value: 'LOCAL_GOVERNMENT', label: '지방정부' },
  { value: 'SPECIAL_POSITION', label: '특별직' },
  { value: 'DIPLOMATIC_POST', label: '외교직' },
  { value: 'MILITARY_COMMANDER', label: '군 지휘관' },
  { value: 'ROYAL_NOBLE_TITLE', label: '왕족/귀족' },
  { value: 'OTHER', label: '기타' },
]

const POSITION_TYPE_COLOR: Record<
  string,
  {
    light: { bg: string; text: string; border: string }
    dark: { bg: string; text: string; border: string }
  }
> = {
  HEAD_OF_STATE: {
    light: { bg: '#fef3c7', text: '#92400e', border: '#fde68a' },
    dark: { bg: 'rgba(245, 158, 11, 0.16)', text: '#fcd34d', border: 'rgba(245, 158, 11, 0.35)' },
  },
  HEAD_OF_GOVERNMENT: {
    light: { bg: '#dbeafe', text: '#1e40af', border: '#bfdbfe' },
    dark: { bg: 'rgba(59, 130, 246, 0.18)', text: '#93c5fd', border: 'rgba(59, 130, 246, 0.35)' },
  },
  DEPUTY_HEAD_OF_STATE: {
    light: { bg: '#fef3c7', text: '#92400e', border: '#fcd34d' },
    dark: { bg: 'rgba(245, 158, 11, 0.14)', text: '#fde68a', border: 'rgba(245, 158, 11, 0.3)' },
  },
  HEIR_APPARENT: {
    light: { bg: '#f0f0f0', text: '#6b21a8', border: '#e9d5ff' },
    dark: { bg: 'rgba(115, 115, 115, 0.18)', text: '#d8b4fe', border: 'rgba(115, 115, 115, 0.35)' },
  },
  REGENT: {
    light: { bg: '#fce7f3', text: '#9d174d', border: '#fbcfe8' },
    dark: { bg: 'rgba(236, 72, 153, 0.16)', text: '#f9a8d4', border: 'rgba(236, 72, 153, 0.34)' },
  },
  CABINET_MINISTER: {
    light: { bg: '#d1fae5', text: '#065f46', border: '#a7f3d0' },
    dark: { bg: 'rgba(16, 185, 129, 0.16)', text: '#6ee7b7', border: 'rgba(16, 185, 129, 0.34)' },
  },
  VICE_MINISTER: {
    light: { bg: '#ecfdf5', text: '#047857', border: '#6ee7b7' },
    dark: { bg: 'rgba(20, 184, 166, 0.16)', text: '#5eead4', border: 'rgba(20, 184, 166, 0.32)' },
  },
  LEGISLATOR: {
    light: { bg: '#e0f2fe', text: '#0369a1', border: '#bae6fd' },
    dark: { bg: 'rgba(14, 165, 233, 0.16)', text: '#7dd3fc', border: 'rgba(14, 165, 233, 0.34)' },
  },
  JUDICIARY: {
    light: { bg: '#fef9c3', text: '#713f12', border: '#fef08a' },
    dark: { bg: 'rgba(234, 179, 8, 0.15)', text: '#fde047', border: 'rgba(234, 179, 8, 0.32)' },
  },
  LOCAL_GOVERNMENT: {
    light: { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
    dark: { bg: 'rgba(34, 197, 94, 0.15)', text: '#86efac', border: 'rgba(34, 197, 94, 0.32)' },
  },
  SPECIAL_POSITION: {
    light: { bg: '#f3f3f3', text: '#475569', border: '#e5e5e5' },
    dark: { bg: 'rgba(148, 163, 184, 0.14)', text: '#d4d4d4', border: 'rgba(148, 163, 184, 0.28)' },
  },
  DIPLOMATIC_POST: {
    light: { bg: '#e6e6e6', text: '#171717', border: '#f0f0f0' },
    dark: { bg: 'rgba(115, 115, 115, 0.18)', text: '#e5e5e5', border: 'rgba(115, 115, 115, 0.35)' },
  },
  MILITARY_COMMANDER: {
    light: { bg: '#fff7ed', text: '#9a3412', border: '#fed7aa' },
    dark: { bg: 'rgba(249, 115, 22, 0.16)', text: '#fdba74', border: 'rgba(249, 115, 22, 0.34)' },
  },
  ROYAL_NOBLE_TITLE: {
    light: { bg: '#fdf4ff', text: '#86198f', border: '#f0abfc' },
    dark: { bg: 'rgba(217, 70, 239, 0.16)', text: '#f0abfc', border: 'rgba(217, 70, 239, 0.34)' },
  },
  OTHER: {
    light: { bg: '#fafafa', text: '#64748b', border: '#e5e5e5' },
    dark: { bg: 'rgba(148, 163, 184, 0.12)', text: '#94a3b8', border: 'rgba(148, 163, 184, 0.24)' },
  },
}

type PositionHierarchyTierKey =
  | 'SOVEREIGN'
  | 'EXECUTIVE'
  | 'BRANCHES'
  | 'SPECIALIZED'

const POSITION_HIERARCHY_TIERS: ReadonlyArray<{
  key: PositionHierarchyTierKey
  label: string
  types: ReadonlySet<string>
}> = [
  {
    key: 'SOVEREIGN',
    label: '국가원수 · 왕실 · 섭정',
    types: new Set([
      'HEAD_OF_STATE',
      'DEPUTY_HEAD_OF_STATE',
      'REGENT',
      'HEIR_APPARENT',
      'ROYAL_NOBLE_TITLE',
    ]),
  },
  {
    key: 'EXECUTIVE',
    label: '정부수반 · 내각 각료 · 차관',
    types: new Set(['HEAD_OF_GOVERNMENT', 'CABINET_MINISTER', 'VICE_MINISTER']),
  },
  {
    key: 'BRANCHES',
    label: '입법 · 사법 · 지방정부',
    types: new Set(['LEGISLATOR', 'JUDICIARY', 'LOCAL_GOVERNMENT']),
  },
  {
    key: 'SPECIALIZED',
    label: '외교 · 군 지휘관 · 특별직 · 기타',
    types: new Set([
      'DIPLOMATIC_POST',
      'MILITARY_COMMANDER',
      'SPECIAL_POSITION',
      'OTHER',
    ]),
  },
]

export interface PositionDefinitionsSectionProps {
  /** 현재 보고 있는 국가(현대/역사) — 있으면 해당 국가 스코프 필터와 전용 직위 우선 정렬 제공 */
  country?: UnifiedCountry
  /** 중앙부처 카테고리 페이지에서 고정 주입 — 이 카테고리 소속 직위만 표시·등록 */
  fixedCategoryId?: string
  fixedCategoryName?: string
  /** 중앙부처 상세 페이지에서 고정 주입 — 이 부처 소속 직위만 표시·등록 */
  fixedAdministrationDepartmentId?: string
  fixedAdministrationDepartmentName?: string
  /** 행정기구 페이지에서 고정 주입 — 이 기구 소속 직위만 표시·등록 */
  fixedOrganizationId?: string
  fixedOrganizationName?: string
  /** 중앙부처 탭에서 특정 부처·카테고리 문맥으로 넘어왔을 때 필터 해제 콜백 */
  onClearFixedFilter?: () => void
  /** 소속 부처 배지 클릭 시 중앙부처·국가기관 탭의 해당 부처 상세로 바로 이동 */
  onOpenDepartmentDetail?: (departmentId: string) => void
  /** 초기 적용 범위 필터 (국가 고유 관직 패널에서는 'country_only' 기본 적용) */
  defaultScopeFilter?: ScopeFilterMode
  /** 모달 본문 내부에 마운트될 때 중복 섹션 제목을 숨긴다 */
  embeddedInModal?: boolean
}

type ScopeFilterMode = 'applicable' | 'country_only' | 'global_only' | 'all'

/* ─── 스타일 ─── */
const Section = styled.section`
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
`

const SectionHead = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  flex-wrap: wrap;
`

const FilterBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
  flex-wrap: wrap;
`

const FilterTabGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const FilterTab = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 11px;
  border-radius: 8px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid
    ${({ $active, theme }) =>
      $active
        ? ledgerAccentBorder(theme.mode)
        : ledgerHairlineStrong(theme.mode)};
  background: ${({ $active, theme }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
`

const SearchInputWrap = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#ffffff'};
  min-width: 220px;

  &:focus-within {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    box-shadow: 0 0 0 2px
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.22)'
          : 'rgba(115, 115, 115, 0.14)'};
  }

  input {
    border: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    font-family: inherit;
    font-size: 13px;
    outline: none;
    width: 100%;
  }
`

const SectionTitleBlock = styled.div``

const SectionTitle = styled.h2`
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.02em;
  display: flex;
  align-items: center;
  gap: 8px;
`

const SectionSub = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PositionLedgerGrid = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 820px) {
    grid-template-columns: 1fr;
  }
`

const PositionLedgerRow = styled.li`
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 15px 16px;
  background: transparent;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  transition: background 0.14s ease;

  &:nth-child(odd) {
    border-right: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  &:last-child:nth-child(odd) {
    grid-column: 1 / -1;
    border-right: none;
  }

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
  }

  @media (max-width: 820px) {
    &:nth-child(odd) {
      border-right: none;
    }
  }
`

const FilterControlsRight = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

const FilterResultMeta = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const FilterResetButton = styled.button`
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

const PositionEmptySpecGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`

const PositionEmptySpecCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 16px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  &:nth-child(odd) {
    border-right: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  &:last-child:nth-child(odd) {
    grid-column: 1 / -1;
    border-right: none;
  }

  @media (max-width: 720px) {
    &:nth-child(odd) {
      border-right: none;
    }
  }
`

const PositionEmptySpecTitle = styled.div`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PositionEmptySpecDesc = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CardBody = styled.div`
  flex: 1;
  min-width: 0;
`

const CardTitle = styled.div`
  font-size: 15px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  margin-bottom: 7px;
`

const CardMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
`

const TypeBadge = styled.span<{ $type: string }>`
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.6;
  background: ${({ $type, theme }) => {
    const tone = POSITION_TYPE_COLOR[$type] ?? POSITION_TYPE_COLOR.OTHER
    return theme.mode === 'dark' ? tone.dark.bg : tone.light.bg
  }};
  color: ${({ $type, theme }) => {
    const tone = POSITION_TYPE_COLOR[$type] ?? POSITION_TYPE_COLOR.OTHER
    return theme.mode === 'dark' ? tone.dark.text : tone.light.text
  }};
  border: 1px solid
    ${({ $type, theme }) => {
      const tone = POSITION_TYPE_COLOR[$type] ?? POSITION_TYPE_COLOR.OTHER
      return theme.mode === 'dark' ? tone.dark.border : tone.light.border
    }};
`

const DepartmentJumpChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const HierarchyStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 18px;
`

const HierarchyGroupBlock = styled.div`
  display: flex;
  flex-direction: column;
`

const HierarchyGroupHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  border-radius: 8px 8px 0 0;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#fafafa'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-bottom: none;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HierarchyCountBadge = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Dot = styled.span`
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #d4d4d4;
  flex-shrink: 0;
`

const MetaText = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/**
 * 적용 범위 칩 — "전역"인지 "특정 국가 전용"인지를 목록에서 바로 읽히게 한다.
 * 이 구분이 안 보이면 "왜 이 직책이 저 나라 피커에 안 뜨지?"를 추적할 방법이 없다.
 */
const ScopeChip = styled.span<{ $global: boolean }>`
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.6;
  background: ${({ $global, theme }) =>
    $global
      ? theme.mode === 'dark'
        ? 'rgba(255,255,255,0.06)'
        : '#f3f3f3'
      : theme.mode === 'dark'
        ? 'rgba(115, 115, 115, 0.18)'
        : '#f0f0f0'};
  color: ${({ $global, theme }) =>
    $global ? theme.colors.text.tertiary : theme.colors.primary};
  border: 1px solid
    ${({ $global, theme }) =>
      $global ? theme.colors.border.default : 'rgba(115, 115, 115, 0.35)'};
`

/** 폼의 적용 범위 편집 — 칩 + 제거 버튼 */
const ScopeEditRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const ScopeEditChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px 5px 12px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(115, 115, 115, 0.18)' : '#f0f0f0'};
  color: ${({ theme }) => theme.colors.primary};
  border: 1px solid rgba(115, 115, 115, 0.35);

  button {
    display: inline-flex;
    padding: 2px;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
    border-radius: 50%;
  }
  button:hover {
    background: rgba(115, 115, 115, 0.18);
  }
`

const ScopeAddBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px dashed ${({ theme }) => theme.colors.border.medium};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => theme.colors.primary};
  }
`

const ConstitutionalHeadBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(115, 115, 115, 0.18)' : '#f0f0f0'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.36)'
        : 'rgba(115, 115, 115, 0.25)'};
`

const UsageStatBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : '#f3f3f3'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : '#e5e5e5'};
`

const CardDesc = styled.p`
  margin: 8px 0 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.65;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

const CardActions = styled.div`
  display: flex;
  gap: 2px;
  flex-shrink: 0;
`

const IconBtn = styled.button<{ $danger?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  transition: background 0.15s, color 0.15s;
  &:hover {
    background: ${(p) => p.$danger
      ? (p.theme.mode === 'dark' ? 'rgba(220,38,38,0.15)' : '#fee2e2')
      : (p.theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#f3f3f3')};
    color: ${(p) => p.$danger
      ? '#dc2626'
      : (p.theme.mode === 'dark' ? '#f3f3f3' : '#181818')};
  }
`

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 60px 24px;
  color: #94a3b8;
  font-size: 14px;
  text-align: center;
`

const FormWrap = styled.div`
  max-width: 800px;
`

const Textarea = styled.textarea`
  width: 100%;
  min-height: 110px;
  padding: 12px 16px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#fff'};
  border: 1px solid ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e7eb'};
  border-radius: 12px;
  resize: vertical;
  line-height: 1.7;
  font-family: inherit;
  outline: none;
  transition: border-color 0.2s;
  box-sizing: border-box;
  &::placeholder { color: ${({ theme }) => theme.colors.text.tertiary}; }
  &:hover { border-color: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.2)' : '#d1d5db'}; }
  &:focus {
    border-color: ${({ theme }) => theme.mode === 'dark' ? 'rgba(115, 115, 115,0.6)' : '#1f1f1f'};
    box-shadow: 0 0 0 3px rgba(115, 115, 115, 0.08);
  }
`

const SelectTrigger = styled.button<{ $hasValue?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  max-width: 360px;
  border: 1px solid ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e7eb'};
  border-radius: 12px;
  padding: 12px 16px;
  background: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#fff'};
  color: ${(p) => p.$hasValue
    ? (p.theme.mode === 'dark' ? '#f3f3f3' : '#111827')
    : (p.theme.mode === 'dark' ? '#64748b' : '#9ca3af')};
  font-size: 14px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
  span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  svg { flex-shrink: 0; color: ${({ theme }) => theme.colors.text.tertiary}; }
  &:hover {
    background: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#fafafa'};
    border-color: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.2)' : '#d1d5db'};
  }
  &:focus {
    border-color: ${({ theme }) => theme.mode === 'dark' ? 'rgba(115, 115, 115,0.6)' : '#1f1f1f'};
    box-shadow: 0 0 0 3px rgba(115, 115, 115, 0.08);
    background: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#fff'};
  }
`

const CancelBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#fff'};
  border: 1px solid ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e7eb'};
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s;
  &:hover { border-color: #1f1f1f; color: ${({ theme }) => theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f'}; }
`

const FormActions = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 24px 32px;
  border-top: 1px solid ${({ theme }) => theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#f3f4f6'};
`

const DEFAULT_RANK_BY_POSITION_TYPE: Record<string, number> = {
  HEAD_OF_STATE: 1,
  HEAD_OF_GOVERNMENT: 1,
  DEPUTY_HEAD_OF_STATE: 2,
  REGENT: 2,
  HEIR_APPARENT: 2,
  CABINET_MINISTER: 2,
  VICE_MINISTER: 3,
  MILITARY_COMMANDER: 3,
  DIPLOMATIC_POST: 3,
  LOCAL_GOVERNMENT: 3,
  LEGISLATOR: 3,
  JUDICIARY: 3,
  SPECIAL_POSITION: 4,
  ROYAL_NOBLE_TITLE: 3,
  OTHER: 5,
}

const RANK_PRESET_OPTIONS: ReadonlyArray<{ rank: number; label: string }> = [
  { rank: 1, label: '1 · 최고 (원수·총리·핵심)' },
  { rank: 2, label: '2 · 상급 (부원수·주요장관·원수)' },
  { rank: 3, label: '3 · 정무·지휘 (장관·참모총장·대사)' },
  { rank: 4, label: '4 · 차관·차장급' },
  { rank: 5, label: '5 · 실무·기타' },
]

const emptyForm = (
  categoryId?: string | null,
  organizationId?: string | null,
  administrationDepartmentId?: string | null,
): CreateGovernmentPositionDefinitionDto => ({
  title: '',
  titleEn: null,
  titleLocal: null,
  positionType: 'CABINET_MINISTER',
  description: null,
  rank: 2,
  isMonarchical: false,
  categoryId: categoryId ?? null,
  administrationDepartmentId: administrationDepartmentId ?? null,
  organizationId: organizationId ?? null,
  establishedDate: null,
  abolishedDate: null,
})

/** 적용 범위를 사람이 읽는 국가 이름 목록으로 — 비어 있으면 그 정의는 전역이다. */
function describeScopes(def: GovernmentPositionDefinition): string[] {
  return (def.scopes ?? [])
    .map(
      (scope) =>
        scope.historicalCountry?.name ?? scope.country?.name ?? null,
    )
    .filter((name): name is string => !!name)
}

export function PositionDefinitionsSection({
  country,
  fixedCategoryId,
  fixedCategoryName,
  fixedAdministrationDepartmentId,
  fixedAdministrationDepartmentName,
  fixedOrganizationId,
  fixedOrganizationName,
  onClearFixedFilter,
  onOpenDepartmentDetail,
  defaultScopeFilter,
  embeddedInModal = false,
}: PositionDefinitionsSectionProps) {
  const queryClient = useQueryClient()

  const [view, setView] = useState<'list' | 'form'>('list')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [scopeFilter, setScopeFilter] = useState<ScopeFilterMode>(
    fixedAdministrationDepartmentId
      ? 'applicable'
      : (defaultScopeFilter ?? 'applicable'),
  )

  useEffect(() => {
    if (fixedAdministrationDepartmentId) {
      setScopeFilter('applicable')
    } else if (defaultScopeFilter) {
      setScopeFilter(defaultScopeFilter)
    }
  }, [fixedAdministrationDepartmentId, fixedCategoryId, defaultScopeFilter])
  const [groupByHierarchy, setGroupByHierarchy] = useState<boolean>(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [scopeToCurrentCountryOnCreate, setScopeToCurrentCountryOnCreate] =
    useState<boolean>(false)
  const [positionTypeModalOpen, setPositionTypeModalOpen] = useState(false)
  const [categoryModalOpen, setCategoryModalOpen] = useState(false)
  const [departmentModalOpen, setDepartmentModalOpen] = useState(false)
  const [scopeCountryModalOpen, setScopeCountryModalOpen] = useState(false)
  const [inlineDeptOpen, setInlineDeptOpen] = useState(false)
  const [inlineDeptName, setInlineDeptName] = useState('')
  const [inlineDeptNameEn, setInlineDeptNameEn] = useState('')
  const [inlineDeptKind, setInlineDeptKind] = useState<'MINISTRY' | 'AGENCY' | 'ROYAL_HOUSEHOLD' | 'COLONIAL_GOVERNMENT' | 'OTHER'>('MINISTRY')
  const [inlineDeptSaving, setInlineDeptSaving] = useState(false)
  const [form, setForm] = useState<CreateGovernmentPositionDefinitionDto>(
    emptyForm(
      fixedCategoryId,
      fixedOrganizationId,
      fixedAdministrationDepartmentId,
    ),
  )

  /* 전체 직위 목록 조회 — categoryId / organizationId / 국가 스코프로 클라이언트 필터 */
  const { data: allDefinitions = [], isLoading } = useQuery({
    // ['position-definitions', …] 프리픽스 통일 — 정의를 만들면 재임·재위 피커도 함께 갱신된다
    queryKey: ['position-definitions', 'all'],
    queryFn: () => personCareerApi.getPositionDefinitions({}),
  })

  const { data: constituentPolities = [] } = useConstituentHistoricalPolities(
    country?.type === 'historical' ? country.id : undefined,
  )

  /** 현재 국가(현대 + 연결된 과거 국가, 또는 해당 역사국가 + 구성국)와 매칭되는 스코프 ID 집합 */
  const matchingCountryIds = useMemo(() => {
    const modernIds = new Set<string>()
    const historicalIds = new Set<string>()
    if (!country) return { modernIds, historicalIds }
    if (country.type === 'historical') {
      historicalIds.add(country.id)
      for (const constituentItem of constituentPolities) {
        if (constituentItem.id) historicalIds.add(constituentItem.id)
      }
    } else {
      modernIds.add(country.id)
      for (const histCountry of country.historicalCountries ?? []) {
        if (histCountry.id) historicalIds.add(histCountry.id)
      }
    }
    return { modernIds, historicalIds }
  }, [country, constituentPolities])

  const isGlobalDefinition = (def: GovernmentPositionDefinition) =>
    (def.scopes ?? []).length === 0 &&
    !def.administrationDepartmentId &&
    !def.organizationId

  const isScopedToCurrentCountry = (def: GovernmentPositionDefinition) => {
    const scopes = def.scopes ?? []
    const matchesScope = scopes.some((scopeItem) =>
      scopeItem.historicalCountryId
        ? matchingCountryIds.historicalIds.has(scopeItem.historicalCountryId)
        : Boolean(
            scopeItem.countryId &&
              matchingCountryIds.modernIds.has(scopeItem.countryId),
          ),
    )
    if (matchesScope) return true
    const dept = def.administrationDepartment
    if (dept) {
      return dept.historicalCountryId
        ? matchingCountryIds.historicalIds.has(dept.historicalCountryId)
        : Boolean(
            dept.countryId &&
              matchingCountryIds.modernIds.has(dept.countryId),
          )
    }
    return false
  }

  const baseDefinitions = useMemo(
    () =>
      (allDefinitions as Array<GovernmentPositionDefinition & { isGeneric?: boolean | null }>).filter(
        (defItem) => {
          if (defItem.isGeneric === true) return false
          if (fixedAdministrationDepartmentId) {
            return (
              defItem.administrationDepartmentId ===
                fixedAdministrationDepartmentId ||
              (!defItem.administrationDepartmentId &&
                Boolean(fixedCategoryId) &&
                defItem.categoryId === fixedCategoryId)
            )
          }
          if (fixedCategoryId) return defItem.categoryId === fixedCategoryId
          if (fixedOrganizationId)
            return defItem.organizationId === fixedOrganizationId
          return true
        },
      ),
    [
      allDefinitions,
      fixedAdministrationDepartmentId,
      fixedCategoryId,
      fixedOrganizationId,
    ],
  )

  const scopeCounts = useMemo(() => {
    let countryOnly = 0
    let globalOnly = 0
    let monarchicalCount = 0
    const monarchicalTypes = new Set([
      'HEAD_OF_STATE',
      'HEIR_APPARENT',
      'REGENT',
      'ROYAL_NOBLE_TITLE',
    ])
    for (const definitionItem of baseDefinitions) {
      const isGlobal = isGlobalDefinition(definitionItem)
      const isCurrent = !isGlobal && isScopedToCurrentCountry(definitionItem)
      if (isGlobal) {
        globalOnly += 1
      } else if (isCurrent) {
        countryOnly += 1
      }
      if (!country || isGlobal || isCurrent) {
        if (
          definitionItem.isMonarchical ||
          monarchicalTypes.has(definitionItem.positionType)
        ) {
          monarchicalCount += 1
        }
      }
    }
    return {
      applicable: countryOnly + globalOnly,
      countryOnly,
      globalOnly,
      monarchicalCount,
      all: baseDefinitions.length,
    }
  }, [baseDefinitions, country, matchingCountryIds])

  const definitions = useMemo(() => {
    const queryText = searchQuery.trim().toLowerCase()
    const filtered = baseDefinitions.filter((defItem) => {
      if (country) {
        const isGlobal = isGlobalDefinition(defItem)
        const isCurrent = isScopedToCurrentCountry(defItem)
        if (scopeFilter === 'applicable' && !isGlobal && !isCurrent) {
          return false
        }
        if (scopeFilter === 'country_only' && !isCurrent) {
          return false
        }
        if (scopeFilter === 'global_only' && !isGlobal) {
          return false
        }
      }
      if (queryText) {
        const hay = [
          defItem.title,
          defItem.titleEn ?? '',
          defItem.titleLocal ?? '',
          defItem.category?.name ?? '',
          defItem.administrationDepartment?.name ?? '',
          defItem.organization?.name ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(queryText)) return false
      }
      return true
    })

    if (!country) return filtered
    // 현재 국가 전용 직위를 전역 직위보다 먼저 배치해 국가별 직위 파악을 돕는다
    return [...filtered].sort((leftDef, rightDef) => {
      const leftCurrent = isScopedToCurrentCountry(leftDef) ? 0 : 1
      const rightCurrent = isScopedToCurrentCountry(rightDef) ? 0 : 1
      if (leftCurrent !== rightCurrent) return leftCurrent - rightCurrent
      return (leftDef.rank ?? 999) - (rightDef.rank ?? 999)
    })
  }, [baseDefinitions, country, scopeFilter, searchQuery, matchingCountryIds])

  /* 카테고리 목록 (고정 카테고리가 없을 때 선택용) */
  const { data: categories = [] } = useQuery({
    queryKey: ['admin-dept-categories'],
    queryFn: () => administrationDepartmentApi.getCategories(),
    enabled: !fixedCategoryId && !fixedOrganizationId && view === 'form',
  })

  /* 소속 부처 목록 (국가 상세에서 고정 부처가 없을 때 선택용) */
  const { data: countryDepartments = [] } = useQuery({
    queryKey:
      country?.type === 'historical'
        ? administrationDepartmentsByHistoricalCountryQueryKey(country?.id, {
            includeConstituents: true,
          })
        : administrationDepartmentsByCountryQueryKey(country?.id),
    queryFn: () =>
      country?.type === 'historical'
        ? administrationDepartmentApi.getByHistoricalCountryId(country.id, {
            includeConstituents: true,
          })
        : administrationDepartmentApi.getByCountryId(country!.id),
    enabled:
      Boolean(country?.id) &&
      !fixedAdministrationDepartmentId &&
      !fixedOrganizationId &&
      view === 'form',
  })

  const refetch = () => {
    queryClient.invalidateQueries({ queryKey: ['position-definitions'] })
  }

  /* 적용 범위 편집 — 국가 목록은 앱 전역 캐시를 그대로 쓴다 */
  const { data: modernCountryList = [] } = useCountries()
  const { data: historicalCountryList = [] } = useHistoricalCountries()

  /** 수정 중인 정의의 현재 적용 범위 — 목록 캐시에서 파생해 추가·삭제 후 자동 갱신된다 */
  const editingScopes = editingId
    ? ((allDefinitions as GovernmentPositionDefinition[]).find(
        (def) => def.id === editingId,
      )?.scopes ?? [])
    : []

  const handleAddScope = async (target: { id: string; isHistorical: boolean }) => {
    if (!editingId || !target.id) return
    try {
      await personCareerApi.addPositionDefinitionScope(
        editingId,
        target.isHistorical
          ? { historicalCountryId: target.id }
          : { countryId: target.id },
      )
      notify.success('적용 범위가 추가되었습니다.')
      refetch()
    } catch (err) {
      notify.error(getApiErrorMessage(err, '적용 범위 추가에 실패했습니다.'))
    }
  }

  const handleRemoveScope = async (scopeId: string) => {
    try {
      await personCareerApi.removePositionDefinitionScope(scopeId)
      notify.success('적용 범위가 해제되었습니다.')
      refetch()
    } catch (err) {
      notify.error(getApiErrorMessage(err, '적용 범위 해제에 실패했습니다.'))
    }
  }

  const openForm = (def?: GovernmentPositionDefinition | null) => {
    setInlineDeptOpen(false)
    setInlineDeptName('')
    setInlineDeptNameEn('')
    if (def) {
      setEditingId(def.id)
      const hydratedRank =
        def.rank != null && def.rank > 0 && def.rank < 999
          ? def.rank
          : (DEFAULT_RANK_BY_POSITION_TYPE[def.positionType] ?? 3)
      setForm({
        title: def.title,
        titleEn: def.titleEn ?? null,
        titleLocal: def.titleLocal ?? null,
        positionType: def.positionType,
        description: def.description ?? null,
        rank: hydratedRank,
        isMonarchical: def.isMonarchical ?? false,
        categoryId: def.categoryId ?? fixedCategoryId ?? null,
        administrationDepartmentId:
          def.administrationDepartmentId ??
          fixedAdministrationDepartmentId ??
          null,
        organizationId: def.organizationId ?? fixedOrganizationId ?? null,
        establishedDate: def.establishedDate ?? null,
        abolishedDate: def.abolishedDate ?? null,
      })
    } else {
      setEditingId(null)
      setForm(
        emptyForm(
          fixedCategoryId,
          fixedOrganizationId,
          fixedAdministrationDepartmentId,
        ),
      )
      setScopeToCurrentCountryOnCreate(
        Boolean(
          country &&
            (scopeFilter === 'country_only' || country.type === 'historical'),
        ),
      )
    }
    setView('form')
  }

  const handleCreateInlineDept = async () => {
    if (!country?.id) return
    const trimmedName = inlineDeptName.trim()
    if (!trimmedName) {
      notify.error('기관·부처명을 입력해 주세요.')
      return
    }
    setInlineDeptSaving(true)
    try {
      const created = await administrationDepartmentApi.create({
        ...(country.type === 'historical'
          ? { historicalCountryId: country.id }
          : { countryId: country.id }),
        name: trimmedName,
        nameEn: inlineDeptNameEn.trim() || undefined,
        kind: inlineDeptKind,
        categoryId: form.categoryId || null,
      })
      await queryClient.invalidateQueries({
        queryKey: ['administration-departments'],
      })
      setForm((prevForm) => ({
        ...prevForm,
        administrationDepartmentId: created.id,
      }))
      setInlineDeptName('')
      setInlineDeptNameEn('')
      setInlineDeptOpen(false)
      notify.success(`「${trimmedName}」 부처·기관을 생성하고 선택했습니다.`)
    } catch (err) {
      notify.error(getApiErrorMessage(err, '부처·기관 생성에 실패했습니다.'))
    } finally {
      setInlineDeptSaving(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) {
      notify.error('직위명을 입력해주세요.')
      return
    }
    try {
      if (editingId) {
        await personCareerApi.updatePositionDefinition(editingId, form)
        notify.success('수정되었습니다.')
      } else {
        const created = (await personCareerApi.createPositionDefinition(
          form,
        )) as { id?: string } | undefined
        if (
          scopeToCurrentCountryOnCreate &&
          country &&
          created?.id &&
          !form.administrationDepartmentId
        ) {
          await personCareerApi.addPositionDefinitionScope(
            created.id,
            country.type === 'historical'
              ? { historicalCountryId: country.id }
              : { countryId: country.id },
          )
        }
        notify.success('등록되었습니다.')
      }
      refetch()
      setView('list')
    } catch (err: unknown) {
      notify.error(getApiErrorMessage(err, '저장에 실패했습니다.'))
    }
  }

  const handleDelete = async (id: string, title: string) => {
    if (
      !(await confirm({
        title: '삭제 확인',
        message: `"${title}" 직위 정의를 삭제하시겠습니까?`,
        danger: true,
      }))
    )
      return
    try {
      await personCareerApi.deletePositionDefinition(id)
      notify.success('삭제되었습니다.')
      refetch()
    } catch (err: unknown) {
      notify.error(getApiErrorMessage(err, '삭제에 실패했습니다.'))
    }
  }

  const positionTypeLabel =
    POSITION_TYPE_OPTIONS.find((optItem) => optItem.value === form.positionType)
      ?.label ?? form.positionType
  const selectedCategory = categories.find(
    (catItem) => catItem.id === form.categoryId,
  )
  const selectedDepartment = countryDepartments.find(
    (dept) => dept.id === form.administrationDepartmentId,
  )

  const contextLabel = fixedAdministrationDepartmentName
    ? `"${fixedAdministrationDepartmentName}" 부처`
    : fixedCategoryName
      ? `"${fixedCategoryName}" 카테고리`
      : fixedOrganizationName
        ? `"${fixedOrganizationName}"`
        : '전체'

  return (
    <Section>
      <SectionHead>
        <SectionTitleBlock>
          {!embeddedInModal && (
            <SectionTitle>
              <FiLayers size={18} color="#1f1f1f" />
              직위 정의
            </SectionTitle>
          )}
          {/* 이 목록은 국가로 걸러지지 않는다 — 전역 카탈로그 전체다.
              "이 국가 소속"이라고 적으면 거짓이 되므로 적용 범위 칩으로 구분을 넘긴다. */}
          <SectionSub>
            {contextLabel} 직위 목록입니다. 각 직위의 <strong>적용 범위</strong>가 비어 있으면
            모든 국가에서, 국가가 지정돼 있으면 그 국가에서만 재임·재위 등록에 나옵니다.
            {onClearFixedFilter && (
              <>
                {' '}
                <FilterResetButton
                  type="button"
                  onClick={onClearFixedFilter}
                  style={{ marginLeft: 8 }}
                >
                  전체 직위 보기
                </FilterResetButton>
              </>
            )}
          </SectionSub>
        </SectionTitleBlock>
        {view === 'list' && (
          <PrimaryActionButton
            $size="md"
            icon={<FiPlus size={14} />}
            onClick={() => openForm(null)}
          >
            직위 등록
          </PrimaryActionButton>
        )}
      </SectionHead>

      {view === 'list' ? (
        <>
          {!isLoading && baseDefinitions.length > 0 && (
            <DashboardStyles.SectionHeadlineStrip style={{ marginBottom: 16 }}>
              <DashboardStyles.SectionHeadlineCell>
                <DashboardStyles.SectionHeadlineLabel>
                  {country ? `${country.name} 적용 가능` : '전체 등록 직위'}
                </DashboardStyles.SectionHeadlineLabel>
                <DashboardStyles.SectionHeadlineValue>
                  {scopeCounts.applicable.toLocaleString()}개
                </DashboardStyles.SectionHeadlineValue>
                <DashboardStyles.SectionHeadlineSub>
                  재임·재위 등록 시 선택 가능 직위
                </DashboardStyles.SectionHeadlineSub>
              </DashboardStyles.SectionHeadlineCell>
              <DashboardStyles.SectionHeadlineCell>
                <DashboardStyles.SectionHeadlineLabel>
                  {country ? `${country.name} 전용 직위` : '특정 국가 전용'}
                </DashboardStyles.SectionHeadlineLabel>
                <DashboardStyles.SectionHeadlineValue>
                  {scopeCounts.countryOnly.toLocaleString()}개
                </DashboardStyles.SectionHeadlineValue>
                <DashboardStyles.SectionHeadlineSub>
                  현재 국가 스코프 지정 직위
                </DashboardStyles.SectionHeadlineSub>
              </DashboardStyles.SectionHeadlineCell>
              <DashboardStyles.SectionHeadlineCell>
                <DashboardStyles.SectionHeadlineLabel>
                  전역 공용 직위
                </DashboardStyles.SectionHeadlineLabel>
                <DashboardStyles.SectionHeadlineValue>
                  {scopeCounts.globalOnly.toLocaleString()}개
                </DashboardStyles.SectionHeadlineValue>
                <DashboardStyles.SectionHeadlineSub>
                  국가 구분 없이 공통 적용
                </DashboardStyles.SectionHeadlineSub>
              </DashboardStyles.SectionHeadlineCell>
              <DashboardStyles.SectionHeadlineCell>
                <DashboardStyles.SectionHeadlineLabel>
                  군주 · 국가원수 · 왕실
                </DashboardStyles.SectionHeadlineLabel>
                <DashboardStyles.SectionHeadlineValue>
                  {scopeCounts.monarchicalCount.toLocaleString()}개
                </DashboardStyles.SectionHeadlineValue>
                <DashboardStyles.SectionHeadlineSub>
                  원수·섭정·왕세자·왕족 직위
                </DashboardStyles.SectionHeadlineSub>
              </DashboardStyles.SectionHeadlineCell>
            </DashboardStyles.SectionHeadlineStrip>
          )}

          <FilterBar>
            {country ? (
              <FilterTabGroup role="tablist" aria-label="직위 적용 범위 필터">
                <FilterTab
                  type="button"
                  role="tab"
                  aria-selected={scopeFilter === 'applicable'}
                  $active={scopeFilter === 'applicable'}
                  onClick={() => setScopeFilter('applicable')}
                >
                  {country.name} 적용 ({scopeCounts.applicable})
                </FilterTab>
                <FilterTab
                  type="button"
                  role="tab"
                  aria-selected={scopeFilter === 'country_only'}
                  $active={scopeFilter === 'country_only'}
                  onClick={() => setScopeFilter('country_only')}
                >
                  {country.name} 전용만 ({scopeCounts.countryOnly})
                </FilterTab>
                <FilterTab
                  type="button"
                  role="tab"
                  aria-selected={scopeFilter === 'global_only'}
                  $active={scopeFilter === 'global_only'}
                  onClick={() => setScopeFilter('global_only')}
                >
                  전역 직위만 ({scopeCounts.globalOnly})
                </FilterTab>
                <FilterTab
                  type="button"
                  role="tab"
                  aria-selected={scopeFilter === 'all'}
                  $active={scopeFilter === 'all'}
                  onClick={() => setScopeFilter('all')}
                >
                  전체 카탈로그 ({scopeCounts.all})
                </FilterTab>
              </FilterTabGroup>
            ) : (
              <FilterResultMeta>
                전체 {scopeCounts.all.toLocaleString()}개 직위
              </FilterResultMeta>
            )}
            <FilterControlsRight>
              {(scopeFilter !== 'applicable' || searchQuery.trim().length > 0) && (
                <>
                  <FilterResultMeta>
                    조회 {definitions.length.toLocaleString()}개
                  </FilterResultMeta>
                  <FilterResetButton
                    type="button"
                    onClick={() => {
                      setScopeFilter('applicable')
                      setSearchQuery('')
                    }}
                  >
                    필터 초기화
                  </FilterResetButton>
                </>
              )}
              <FilterTabGroup role="group" aria-label="직위 목록 그룹화 방식">
                <FilterTab
                  type="button"
                  $active={groupByHierarchy}
                  onClick={() => setGroupByHierarchy(true)}
                >
                  위계 그룹별
                </FilterTab>
                <FilterTab
                  type="button"
                  $active={!groupByHierarchy}
                  onClick={() => setGroupByHierarchy(false)}
                >
                  평면 목록
                </FilterTab>
              </FilterTabGroup>
              <SearchInputWrap>
                <FiSearch size={14} color="#94a3b8" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="직위명·영문명·부처 검색..."
                  aria-label="직위 정의 검색"
                />
              </SearchInputWrap>
            </FilterControlsRight>
          </FilterBar>

          {isLoading ? (
            <EmptyState><FiLayers size={28} />불러오는 중...</EmptyState>
          ) : definitions.length === 0 ? (
            <PositionEmptySpecGrid>
              <PositionEmptySpecCell>
                <PositionEmptySpecTitle>
                  {country && scopeFilter === 'country_only'
                    ? `${country.name} 전용 직위 스코프`
                    : '직위 정의 및 유형 분류'}
                </PositionEmptySpecTitle>
                <PositionEmptySpecDesc>
                  {country && scopeFilter === 'country_only'
                    ? `현재 ${country.name} 전용으로 지정된 직위가 없습니다. 직위 등록 시 현재 국가 전용 옵션을 켜거나 기존 직위에 적용 국가를 추가할 수 있습니다.`
                    : '국가원수·정부수반·각료·의회의원·왕실 칭호 등 15종 직위 유형과 서열(Rank)을 표준화하여 관리합니다.'}
                </PositionEmptySpecDesc>
              </PositionEmptySpecCell>
              <PositionEmptySpecCell>
                <PositionEmptySpecTitle>
                  전역 공용 vs 특정 국가 전용
                </PositionEmptySpecTitle>
                <PositionEmptySpecDesc>
                  적용 범위가 비어 있으면 모든 국가의 재임·재위 피커에서 사용할 수 있고, 특정 현대·역사 국가를 지정하면 해당 국가 전용으로 격리됩니다.
                </PositionEmptySpecDesc>
              </PositionEmptySpecCell>
              <PositionEmptySpecCell>
                <PositionEmptySpecTitle>
                  중앙부처 카테고리 · 행정기구 연동
                </PositionEmptySpecTitle>
                <PositionEmptySpecDesc>
                  각 직위를 중앙행정 카테고리나 특정 행정기구에 연결하여 부처별 직제 및 역대 장·차관보 계보를 체계적으로 구성합니다.
                </PositionEmptySpecDesc>
              </PositionEmptySpecCell>
              <PositionEmptySpecCell>
                <PositionEmptySpecTitle>직위 정의 등록 안내</PositionEmptySpecTitle>
                <PositionEmptySpecDesc>
                  우측 상단 <strong>직위 등록</strong> 버튼을 눌러 새 관직·직위를 정의하거나 검색·적용 범위 필터를 조정해 보세요.
                </PositionEmptySpecDesc>
              </PositionEmptySpecCell>
            </PositionEmptySpecGrid>
          ) : (
            (() => {
              const renderPositionRow = (def: GovernmentPositionDefinition) => {
                const typeLabel =
                  POSITION_TYPE_OPTIONS.find(
                    (option) => option.value === def.positionType,
                  )?.label ?? def.positionType
                const linkedDeptId = def.administrationDepartment?.id ?? null
                const linkedDeptName =
                  def.administrationDepartment?.name ?? null
                const fallbackParentLabel =
                  def.category?.name ?? def.organization?.name ?? null
                const scopeLabels = describeScopes(def)
                const hosSystems = def.politicalSystemsAsHeadOfState ?? []
                const hogSystems = def.politicalSystemsAsHeadOfGovernment ?? []
                const allRefSystems = [
                  ...hosSystems.map((sys) => ({ ...sys, roleKind: '원수' as const })),
                  ...hogSystems.map((sys) => ({ ...sys, roleKind: '수반' as const })),
                ]
                const matchesCurrentCountry = (sys: {
                  countryId?: string | null
                  historicalCountryId?: string | null
                }) => {
                  if (!country) return true
                  return Boolean(
                    (sys.countryId &&
                      matchingCountryIds.modernIds.has(sys.countryId)) ||
                      (sys.historicalCountryId &&
                        matchingCountryIds.historicalIds.has(
                          sys.historicalCountryId,
                        )),
                  )
                }
                const localRefSystems = allRefSystems.filter(matchesCurrentCountry)
                const otherRefSystemCount =
                  allRefSystems.length - localRefSystems.length
                const displayRefSystems =
                  localRefSystems.length > 0 ? localRefSystems : allRefSystems
                const uniqueDisplaySystemLabels = Array.from(
                  new Set(
                    displayRefSystems.map((sys) => {
                      const sysName =
                        sys.name?.trim() ||
                        sys.historicalCountry?.name?.trim() ||
                        sys.country?.name?.trim() ||
                        '정체'
                      return `${sys.roleKind}: ${sysName}`
                    }),
                  ),
                )
                const tenureCount = def.tenureCount ?? 0
                const treatySignatoryCount = def.treatySignatoryCount ?? 0
                const totalRefCount =
                  tenureCount + allRefSystems.length + treatySignatoryCount
                const deleteTooltipParts: string[] = []
                if (allRefSystems.length > 0) {
                  deleteTooltipParts.push(`헌정 체제 ${allRefSystems.length}건`)
                }
                if (tenureCount > 0) {
                  deleteTooltipParts.push(`재임 ${tenureCount}건`)
                }
                if (treatySignatoryCount > 0) {
                  deleteTooltipParts.push(`조약 서명 ${treatySignatoryCount}건`)
                }

                return (
                  <PositionLedgerRow key={def.id}>
                    <CardBody>
                      <CardTitle>{def.title}</CardTitle>
                      <CardMeta>
                        <TypeBadge $type={def.positionType}>
                          {typeLabel}
                        </TypeBadge>
                        {linkedDeptId && linkedDeptName ? (
                          <>
                            <Dot />
                            {onOpenDepartmentDetail ? (
                              <DepartmentJumpChip
                                type="button"
                                onClick={() =>
                                  onOpenDepartmentDetail(linkedDeptId)
                                }
                                title="클릭하여 소속 부처·기관 상세로 이동"
                              >
                                <span>{linkedDeptName}</span>
                                <FiArrowUpRight size={11} />
                              </DepartmentJumpChip>
                            ) : (
                              <MetaText>{linkedDeptName}</MetaText>
                            )}
                          </>
                        ) : fallbackParentLabel ? (
                          <>
                            <Dot />
                            <MetaText>{fallbackParentLabel}</MetaText>
                          </>
                        ) : null}
                        {def.titleEn && (
                          <>
                            <Dot />
                            <MetaText>{def.titleEn}</MetaText>
                          </>
                        )}
                        {def.rank != null && def.rank > 0 && def.rank < 999 && (
                          <>
                            <Dot />
                            <MetaText>서열 {def.rank}</MetaText>
                          </>
                        )}
                        <Dot />
                        <ScopeChip $global={scopeLabels.length === 0}>
                          {scopeLabels.length === 0
                            ? '전역'
                            : `${scopeLabels.slice(0, 3).join(' · ')}${
                                scopeLabels.length > 3
                                  ? ` +${scopeLabels.length - 3}`
                                  : ''
                              } 전용`}
                        </ScopeChip>
                        {uniqueDisplaySystemLabels.length > 0 ? (
                          <ConstitutionalHeadBadge
                            title={`헌정 공식 수반 지정 체제: ${uniqueDisplaySystemLabels.join(', ')}${
                              localRefSystems.length > 0 && otherRefSystemCount > 0
                                ? ` (외 타국 정체 ${otherRefSystemCount}건)`
                                : ''
                            }`}
                          >
                            <FiAward size={11} />
                            <span>
                              헌정{' '}
                              {uniqueDisplaySystemLabels.slice(0, 2).join(' · ')}
                              {uniqueDisplaySystemLabels.length > 2
                                ? ` +${uniqueDisplaySystemLabels.length - 2}`
                                : ''}
                              {localRefSystems.length > 0 && otherRefSystemCount > 0
                                ? ` · 타국 ${otherRefSystemCount}`
                                : ''}
                            </span>
                          </ConstitutionalHeadBadge>
                        ) : null}
                        {tenureCount > 0 ? (
                          <UsageStatBadge
                            title={`공직 재임 기록 ${tenureCount}건에서 이 직위를 참조 중입니다`}
                          >
                            재임 {tenureCount.toLocaleString()}건
                          </UsageStatBadge>
                        ) : null}
                      </CardMeta>
                      {def.description && (
                        <CardDesc>{def.description}</CardDesc>
                      )}
                    </CardBody>
                    <CardActions>
                      <IconBtn
                        type="button"
                        onClick={() => openForm(def)}
                        title="수정"
                      >
                        <FiEdit2 size={15} />
                      </IconBtn>
                      <IconBtn
                        $danger
                        type="button"
                        onClick={() => handleDelete(def.id, def.title)}
                        title={
                          totalRefCount > 0
                            ? `참조 중(${deleteTooltipParts.join(' · ')}) — 연결 해제 후 삭제 가능`
                            : '삭제'
                        }
                        style={
                          totalRefCount > 0 ? { opacity: 0.45 } : undefined
                        }
                      >
                        <FiTrash2 size={15} />
                      </IconBtn>
                    </CardActions>
                  </PositionLedgerRow>
                )
              }

              if (!groupByHierarchy) {
                return (
                  <PositionLedgerGrid>
                    {definitions.map((defItem) => renderPositionRow(defItem))}
                  </PositionLedgerGrid>
                )
              }

              const tierGroups = POSITION_HIERARCHY_TIERS.map((tierMeta) => ({
                ...tierMeta,
                items: definitions.filter((defItem) =>
                  tierMeta.key === 'SPECIALIZED'
                    ? tierMeta.types.has(defItem.positionType) ||
                      !POSITION_HIERARCHY_TIERS.slice(0, 3).some((upperTier) =>
                        upperTier.types.has(defItem.positionType),
                      )
                    : tierMeta.types.has(defItem.positionType),
                ),
              })).filter((tierGroup) => tierGroup.items.length > 0)

              return (
                <HierarchyStack>
                  {tierGroups.map((tierGroup) => (
                    <HierarchyGroupBlock key={tierGroup.key}>
                      <HierarchyGroupHeader>
                        <span>{tierGroup.label}</span>
                        <HierarchyCountBadge>
                          {tierGroup.items.length}개 직위
                        </HierarchyCountBadge>
                      </HierarchyGroupHeader>
                      <PositionLedgerGrid>
                        {tierGroup.items.map((defItem) =>
                          renderPositionRow(defItem),
                        )}
                      </PositionLedgerGrid>
                    </HierarchyGroupBlock>
                  ))}
                </HierarchyStack>
              )
            })()
          )}
        </>
      ) : (
        <FormWrap>
          <FormCardWrapper>
            <FormHeader>
              <BackButton type="button" onClick={() => setView('list')}>
                <FiArrowLeft size={16} />
                목록으로
              </BackButton>
              <FormHeaderTitle>
                {editingId ? '직위 정의 수정' : '직위 정의 등록'}
              </FormHeaderTitle>
            </FormHeader>

            <form onSubmit={handleSubmit}>
              <FormSectionInner>
                <FormRows>
                  <FieldRow>
                    <FieldLabel>직위명 <Required>필수</Required></FieldLabel>
                    <FieldControl>
                      <Input
                        value={form.title}
                        onChange={(event) =>
                          setForm((prevForm) => ({
                            ...prevForm,
                            title: event.target.value,
                          }))
                        }
                        placeholder="예: 영의정, 외교부 장관, 조선총독"
                      />
                    </FieldControl>
                  </FieldRow>

                  <FieldRow>
                    <FieldLabel>영문 직위명</FieldLabel>
                    <FieldControl>
                      <Input
                        value={form.titleEn ?? ''}
                        onChange={(event) =>
                          setForm((prevForm) => ({
                            ...prevForm,
                            titleEn: event.target.value || null,
                          }))
                        }
                        placeholder="예: Prime Minister"
                      />
                    </FieldControl>
                  </FieldRow>

                  <FieldRow>
                    <FieldLabel>현지 직위명</FieldLabel>
                    <FieldControl>
                      <Input
                        value={form.titleLocal ?? ''}
                        onChange={(event) =>
                          setForm((prevForm) => ({
                            ...prevForm,
                            titleLocal: event.target.value || null,
                          }))
                        }
                        placeholder="예: 総理大臣"
                      />
                    </FieldControl>
                  </FieldRow>

                  <FieldRow>
                    <FieldLabel>직위 유형</FieldLabel>
                    <FieldControl>
                      <SelectTrigger
                        type="button"
                        $hasValue={!!form.positionType}
                        onClick={() => setPositionTypeModalOpen(true)}
                      >
                        <span>{positionTypeLabel}</span>
                        <FiChevronDown size={16} />
                      </SelectTrigger>
                      <SelectModal
                        isOpen={positionTypeModalOpen}
                        onClose={() => setPositionTypeModalOpen(false)}
                        options={POSITION_TYPE_OPTIONS}
                        selectedValue={form.positionType}
                        onSelect={(value) => {
                          setForm((prevForm) => {
                            const prevDefault =
                              DEFAULT_RANK_BY_POSITION_TYPE[prevForm.positionType] ?? 3
                            const shouldUpdateRank =
                              prevForm.rank == null ||
                              prevForm.rank >= 999 ||
                              prevForm.rank === prevDefault
                            return {
                              ...prevForm,
                              positionType: value,
                              rank: shouldUpdateRank
                                ? (DEFAULT_RANK_BY_POSITION_TYPE[value] ?? 3)
                                : prevForm.rank,
                            }
                          })
                          setPositionTypeModalOpen(false)
                        }}
                        title="직위 유형 선택"
                      />
                    </FieldControl>
                  </FieldRow>

                  <FieldRow>
                    <FieldLabel>서열 · 레벨 (Rank)</FieldLabel>
                    <FieldControl>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                        <Input
                          type="number"
                          min={1}
                          max={50}
                          style={{ width: 110 }}
                          value={form.rank ?? ''}
                          onChange={(event) => {
                            const parsed = parseInt(event.target.value, 10)
                            setForm((prevForm) => ({
                              ...prevForm,
                              rank: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                            }))
                          }}
                          placeholder="1 ~ 10"
                        />
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {RANK_PRESET_OPTIONS.map((preset) => {
                            const active = form.rank === preset.rank
                            return (
                              <ScopeAddBtn
                                key={preset.rank}
                                type="button"
                                onClick={() =>
                                  setForm((prevForm) => ({
                                    ...prevForm,
                                    rank: preset.rank,
                                  }))
                                }
                                style={{
                                  borderStyle: 'solid',
                                  borderColor: active ? '#1f1f1f' : undefined,
                                  background: active ? 'rgba(115, 115, 115, 0.1)' : undefined,
                                  color: active ? '#1f1f1f' : undefined,
                                }}
                              >
                                {preset.label}
                              </ScopeAddBtn>
                            )
                          })}
                        </div>
                      </div>
                      <FieldHint>
                        숫자가 낮을수록 상위 위계입니다 (1: 국가원수·정부수반·핵심장관 / 2: 부원수·주요장관·원수 / 3: 일반장관·참모총장·대사 / 4: 차관·차장급).
                      </FieldHint>
                    </FieldControl>
                  </FieldRow>

                  <FieldRow>
                    <FieldLabel>군주·주권 칭호</FieldLabel>
                    <FieldControl>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          cursor: 'pointer',
                          fontSize: 13,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={form.isMonarchical ?? false}
                          onChange={(event) =>
                            setForm((prev) => ({
                              ...prev,
                              isMonarchical: event.target.checked,
                            }))
                          }
                        />
                        <span>
                          국왕·황제·번주 등 세습·주권 칭호 (체크 시 &ldquo;관직 재임&rdquo;
                          목록에서 숨기고 군주 재위로 등록)
                        </span>
                      </label>
                    </FieldControl>
                  </FieldRow>

                  {!editingId && country && (
                    <FieldRow>
                      <FieldLabel>적용 범위</FieldLabel>
                      <FieldControl>
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            cursor: 'pointer',
                            fontSize: 13,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={scopeToCurrentCountryOnCreate}
                            onChange={(event) =>
                              setScopeToCurrentCountryOnCreate(
                                event.target.checked,
                              )
                            }
                          />
                          <span>
                            <strong>{country.name}</strong> 전용 직위로 설정
                            (체크 해제 시 모든 국가에서 쓸 수 있는 전역 직위로 등록)
                          </span>
                        </label>
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 적용 범위 — 수정 모드에서는 여러 국가를 자유롭게 추가/제거 */}
                  {editingId && (
                    <FieldRow>
                      <FieldLabel>적용 범위</FieldLabel>
                      <FieldControl>
                        <ScopeEditRow>
                          {editingScopes.length === 0 ? (
                            <ScopeChip $global>전역 (모든 국가)</ScopeChip>
                          ) : (
                            editingScopes.map((scope) => (
                              <ScopeEditChip key={scope.id}>
                                {scope.historicalCountry?.name ??
                                  scope.country?.name ??
                                  '알 수 없음'}
                                <button
                                  type="button"
                                  aria-label="적용 범위 제거"
                                  onClick={() => handleRemoveScope(scope.id)}
                                >
                                  <FiX size={13} />
                                </button>
                              </ScopeEditChip>
                            ))
                          )}
                          <ScopeAddBtn
                            type="button"
                            onClick={() => setScopeCountryModalOpen(true)}
                          >
                            <FiPlus size={13} />
                            국가 지정
                          </ScopeAddBtn>
                        </ScopeEditRow>
                        <FieldHint style={{ marginTop: 8 }}>
                          비워 두면 <strong>모든 국가</strong>의 직책 목록에 나옵니다(총리·대통령
                          같은 보편 칭호). 국가를 지정하면 <strong>그 국가에서만</strong> 보입니다
                          (쇼군·영의정처럼 한 정체 고유 직책).
                        </FieldHint>
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 카테고리 선택 — 고정 카테고리가 없을 때만 표시 */}
                  {!fixedCategoryId && !fixedOrganizationId && (
                    <FieldRow>
                      <FieldLabel>부처 카테고리</FieldLabel>
                      <FieldControl>
                        <SelectTrigger
                          type="button"
                          $hasValue={!!selectedCategory}
                          onClick={() => setCategoryModalOpen(true)}
                        >
                          <span>
                            {selectedCategory
                              ? selectedCategory.nameEn
                                ? `${selectedCategory.name} (${selectedCategory.nameEn})`
                                : selectedCategory.name
                              : '선택 안 함'}
                          </span>
                          <FiChevronDown size={16} />
                        </SelectTrigger>
                        <SelectModal
                          isOpen={categoryModalOpen}
                          onClose={() => setCategoryModalOpen(false)}
                          options={[
                            { value: '', label: '선택 안 함' },
                            ...categories.map((catItem) => ({
                              value: catItem.id,
                              label: catItem.nameEn
                                ? `${catItem.name} (${catItem.nameEn})`
                                : catItem.name,
                            })),
                          ]}
                          selectedValue={form.categoryId ?? ''}
                          onSelect={(value) => {
                            setForm((prevForm) => ({
                              ...prevForm,
                              categoryId: value || null,
                            }))
                            setCategoryModalOpen(false)
                          }}
                          title="부처 카테고리 선택"
                        />
                        <FieldHint>외교부 장관 → 외교 카테고리, 국방부 장관 → 국방 카테고리</FieldHint>
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 소속 부처·기관 선택 — 국가 상세에서 고정 부처가 없을 때 표시 */}
                  {country &&
                    !fixedAdministrationDepartmentId &&
                    !fixedOrganizationId && (
                      <FieldRow>
                        <FieldLabel>소속 부처·기관</FieldLabel>
                        <FieldControl>
                          <SelectTrigger
                            type="button"
                            $hasValue={!!selectedDepartment}
                            onClick={() => setDepartmentModalOpen(true)}
                          >
                            <span>
                              {selectedDepartment
                                ? `${selectedDepartment.name}${
                                    selectedDepartment.category?.name
                                      ? ` (${selectedDepartment.category.name})`
                                      : ''
                                  }${
                                    selectedDepartment.historicalCountry?.name &&
                                    country.type !== 'historical'
                                      ? ` [${selectedDepartment.historicalCountry.name}]`
                                      : ''
                                  }`
                                : '선택 안 함 (특정 부처에 귀속하지 않음)'}
                            </span>
                            <FiChevronDown size={16} />
                          </SelectTrigger>
                          <SelectModal
                            isOpen={departmentModalOpen}
                            onClose={() => setDepartmentModalOpen(false)}
                            options={[
                              {
                                value: '',
                                label: '선택 안 함 (특정 부처에 귀속하지 않음)',
                              },
                              ...[...countryDepartments]
                                .sort((leftDept, rightDept) => {
                                  if (form.categoryId) {
                                    const leftMatch =
                                      leftDept.categoryId === form.categoryId ? 0 : 1
                                    const rightMatch =
                                      rightDept.categoryId === form.categoryId ? 0 : 1
                                    if (leftMatch !== rightMatch)
                                      return leftMatch - rightMatch
                                  }
                                  return leftDept.name.localeCompare(rightDept.name, 'ko')
                                })
                                .map((dept) => ({
                                  value: dept.id,
                                  label: `${dept.name}${
                                    dept.category?.name
                                      ? ` (${dept.category.name})`
                                      : ''
                                  }${
                                    dept.historicalCountry?.name &&
                                    country.type !== 'historical'
                                      ? ` [${dept.historicalCountry.name}]`
                                      : ''
                                  }`,
                                })),
                            ]}
                            selectedValue={
                              form.administrationDepartmentId ?? ''
                            }
                            onSelect={(value) => {
                              const picked = countryDepartments.find(
                                (dept) => dept.id === value,
                              )
                              setForm((prevForm) => ({
                                ...prevForm,
                                administrationDepartmentId: value || null,
                                categoryId:
                                  picked?.categoryId &&
                                  (!prevForm.categoryId ||
                                    prevForm.categoryId ===
                                      selectedDepartment?.categoryId)
                                    ? picked.categoryId
                                    : prevForm.categoryId,
                              }))
                              setDepartmentModalOpen(false)
                            }}
                            title="소속 부처·기관 선택"
                          />
                          <FieldHint>
                            특정 부처 전용 직위(예: 이조판서 → 이조, 육군대신 → 육군성)일 때 지정하면 해당 부처 상세의 소속 직위와 역대 재임 목록에 자동 연동됩니다.{' '}
                            {!inlineDeptOpen && (
                              <button
                                type="button"
                                onClick={() => setInlineDeptOpen(true)}
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  color: '#1f1f1f',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  padding: 0,
                                  fontSize: 12,
                                }}
                              >
                                + 새 부처·기관 바로 만들기
                              </button>
                            )}
                          </FieldHint>
                          {inlineDeptOpen && (
                            <div
                              style={{
                                marginTop: 10,
                                padding: '14px 16px',
                                borderRadius: 8,
                                border: '1px solid rgba(115, 115, 115, 0.28)',
                                background: 'rgba(115, 115, 115, 0.04)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 10,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  fontSize: 12.5,
                                  fontWeight: 600,
                                }}
                              >
                                <span>새 부처·기관 등록 ({country.name})</span>
                                <button
                                  type="button"
                                  onClick={() => setInlineDeptOpen(false)}
                                  style={{
                                    border: 'none',
                                    background: 'none',
                                    color: '#64748b',
                                    cursor: 'pointer',
                                    fontSize: 12,
                                  }}
                                >
                                  닫기
                                </button>
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                <Input
                                  value={inlineDeptName}
                                  onChange={(e) => setInlineDeptName(e.target.value)}
                                  placeholder="부처·기관명 (예: 국방부, 육군참모본부)"
                                />
                                <Input
                                  value={inlineDeptNameEn}
                                  onChange={(e) => setInlineDeptNameEn(e.target.value)}
                                  placeholder="영문명 (선택)"
                                />
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                {(
                                  [
                                    { value: 'MINISTRY', label: '중앙부처' },
                                    { value: 'AGENCY', label: '외청·위원회' },
                                    { value: 'ROYAL_HOUSEHOLD', label: '왕실·궁내부' },
                                    { value: 'COLONIAL_GOVERNMENT', label: '총독부' },
                                  ] as const
                                ).map((opt) => (
                                  <ScopeAddBtn
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setInlineDeptKind(opt.value)}
                                    style={{
                                      borderStyle: 'solid',
                                      borderColor: inlineDeptKind === opt.value ? '#1f1f1f' : undefined,
                                      background:
                                        inlineDeptKind === opt.value
                                          ? 'rgba(115, 115, 115, 0.12)'
                                          : undefined,
                                      color: inlineDeptKind === opt.value ? '#1f1f1f' : undefined,
                                    }}
                                  >
                                    {opt.label}
                                  </ScopeAddBtn>
                                ))}
                                <PrimaryActionButton
                                  type="button"
                                  $size="sm"
                                  disabled={inlineDeptSaving || !inlineDeptName.trim()}
                                  onClick={() => void handleCreateInlineDept()}
                                  style={{ marginLeft: 'auto' }}
                                >
                                  {inlineDeptSaving ? '생성 중…' : '부처 생성 후 선택'}
                                </PrimaryActionButton>
                              </div>
                            </div>
                          )}
                        </FieldControl>
                      </FieldRow>
                    )}

                  {/* 고정된 컨텍스트 표시 */}
                  {(fixedAdministrationDepartmentId ||
                    fixedCategoryId ||
                    fixedOrganizationId) && (
                    <FieldRow>
                      <FieldLabel>
                        {fixedAdministrationDepartmentId
                          ? '소속 부처'
                          : fixedCategoryId
                            ? '부처 카테고리'
                            : '소속 기구'}
                      </FieldLabel>
                      <FieldControl>
                        <Input
                          value={
                            fixedAdministrationDepartmentName ??
                            fixedCategoryName ??
                            fixedOrganizationName ??
                            ''
                          }
                          disabled
                          style={{ background: '#fafafa', color: '#64748b' }}
                        />
                      </FieldControl>
                    </FieldRow>
                  )}

                  <FieldRow>
                    <FieldLabel>설명</FieldLabel>
                    <FieldControl>
                      <Textarea
                        value={form.description ?? ''}
                        onChange={(event) =>
                          setForm((prevForm) => ({
                            ...prevForm,
                            description: event.target.value || null,
                          }))
                        }
                        placeholder="직위의 역할, 권한, 역사적 배경 등을 자유롭게 기술하세요."
                        rows={5}
                      />
                    </FieldControl>
                  </FieldRow>
                </FormRows>
              </FormSectionInner>

              <FormActions>
                <PrimaryActionButton type="submit" $size="md">
                  {editingId ? '수정 완료' : '등록'}
                </PrimaryActionButton>
                <CancelBtn type="button" onClick={() => setView('list')}>
                  취소
                </CancelBtn>
              </FormActions>
            </form>
          </FormCardWrapper>
        </FormWrap>
      )}

      {/* 적용 범위 지정 — 현대 국가·역사적 국가 어느 쪽이든 고를 수 있다.
          역사국가만 지정하면 사용자가 현대 국가만 골랐을 때 그 직책이 사라지므로,
          시드와 마찬가지로 대응 현대 국가도 함께 지정하는 편이 안전하다(dual-fill). */}
      <CountryPicker
        isOpen={scopeCountryModalOpen}
        mode="single"
        onClose={() => setScopeCountryModalOpen(false)}
        title="적용 범위 국가 선택"
        placeholder="국가명으로 검색..."
        modernCountries={(modernCountryList as Array<{ id: string; name?: string | null; localName?: string | null; flagEmoji?: string | null }>).map(
          (country) => ({
            id: country.id,
            name: country.name ?? country.localName ?? country.id,
            flagEmoji: country.flagEmoji ?? null,
          }),
        )}
        historicalCountries={(historicalCountryList as Array<{ id: string; name?: string | null }>).map(
          (historical) => ({
            id: historical.id,
            name: historical.name ?? historical.id,
          }),
        )}
        onSelect={(selected) => {
          setScopeCountryModalOpen(false)
          void handleAddScope({ id: selected.id, isHistorical: selected.isHistorical })
        }}
      />
    </Section>
  )
}
