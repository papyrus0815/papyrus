/**
 * 수반(재임) 등록/수정 — 우측 사이드 패널.
 * 역대 수반 섹션과 동일: 국가/직책은 트리거 버튼 → 모달 선택.
 */
import React, { useCallback, useState, useEffect, useMemo, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FiBriefcase,
  FiCheck,
  FiChevronDown,
  FiClock,
  FiColumns,
  FiMaximize2,
  FiPlus,
  FiSearch,
  FiUser,
  FiX,
} from 'react-icons/fi'
import { LuCrown } from 'react-icons/lu'
import { CabinetEventAttachModal } from '@/widgets/country/country-detail/ui/cabinet-event-attach-modal'
import styled from 'styled-components'

import * as S from '@/shared/ui/form-styles'

import { useCountries } from '@/features/country/api'
import { useHistoricalCountryScope } from '@/shared/lib/use-historical-country-scope'
import { useHistoricalCountries } from '@/features/historical-country/use-historical-countries.hook'
import {
  personCareerApi,
  type CreateGovernmentPositionTenureDto,
  type ElectionCandidacyOptionForTenure,
} from '@/shared/api/person-career'
import { usePoliticalSystems } from '@/entities/political-system/api'
import {
  addTermYearsToIsoDate,
  defaultAppointmentMethodFromSystem,
  defaultChamberIdForLegislator,
  findPoliticalSystemAtDate,
  GOVERNMENT_FORM_LABEL,
  HEAD_SELECTION_METHOD_LABEL,
  headOfGovernmentTitleOf,
  headOfStateTitleOf,
  resolveSystemHeadPositionSlots,
} from '@/entities/political-system/model/political-system'
import {
  chamberApi,
  chamberKeys,
  chamberLabel,
  labelChamberRole,
} from '@/shared/api/chamber'
import { labelElectionType } from '@/shared/api/election'
import { administrationDepartmentApi } from '@/shared/api/administration-department'
import {
  militaryUnitApi,
  type MilitaryBranch,
  type MilitaryUnitType,
} from '@/shared/api/military-unit'
import { getPoliticalParties } from '@/shared/api/election'
import { invalidateTenureQueries } from '@/shared/api/invalidate-tenure'
import { personKeys } from '@/entities/person/query-keys'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { parseIsoDateParts } from '@/shared/lib/iso-date'
import {
  describeLifespanMismatch,
  formatCountryPeriod,
  toSignedYear,
} from '@/shared/lib/country-period'
import { AlertBox } from '@/shared/ui/alert-box/alert-box'
import { getUploadImageUrl } from '@/shared/api/upload'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  PersonRegisterModalFormScroll,
  PersonRegisterModalStickyFooter,
  PersonRegisterModalCancelBtn,
  WORKSPACE_REGISTER_MODAL_SIZE,
} from '@/shared/ui/register-modal-shell/register-modal-shell'
import { ConfirmDialog } from '@/shared/ui/confirm-dialog/confirm-dialog'
import { confirm } from '@/shared/ui/confirm-dialog'
import {
  FooterActions,
  FooterHint,
  FooterJumpArrow,
  FooterJumpButton,
  FooterKbd,
  FooterMissingCount,
  FooterReadyBadge,
  FooterReadyGroup,
  FooterShortcutItem,
  FooterStepDot,
  FooterStepDots,
  HeaderActionsBar,
  HeaderResetBtn,
  LayoutModeToggleBtn,
  ProgressCount,
  ProgressPrimaryBtn,
  RegisterSectionJumpNav,
  activeSectionAt,
  useModalSubmitShortcut,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { notify } from '@/shared/ui/toast'
import { getApiErrorMessage } from '@/shared/lib/get-api-error-message'
import { InlineDateField } from '@/shared/ui/person-register-modal/sections/inline-date-field'
import { DatePickerModal } from '@/shared/ui/date-picker/date-picker-modal'
import {
  EventPickerModal,
  type EventPickerSelection,
} from '@/shared/ui/event-picker-modal/event-picker-modal'
import {
  KitAddButton,
  KitBusyBar,
  KitFormLoading,
  KitRemoveButton,
  KitSelectedItem,
  KitSelectedItems,
  kitC,
  kitSelectTriggerCss,
} from '@/shared/ui/register-form-kit/register-form-kit'
import {
  type PartialDateParts,
  emptyPartialDateParts,
  partialDateFromStructured,
  partialDateFromResponse,
  partialPartsToDateInfo,
  buildPartialDateString,
  parsePartialDateString,
  isPartialRangeInverted,
} from '@/shared/lib/partial-date-string'
import { CountryPicker } from '@/shared/ui/country-picker'
import {
  type TenureFormAssistResponse,
  assistTenureForm,
} from '@/shared/api/ai-copilot'
import {
  AiAssistHeaderButton,
  AiFormAssistPanel,
  AiInlineQuickFillButton,
  AiUndoInlineStrip,
} from '@/shared/ui/ai-form-assist-bar/ai-form-assist-bar'
import { type SelectOption } from '@/shared/ui/select-modal/select-modal'
import {
  buildPositionOptions,
  buildReignPositionOptions,
  DEFAULT_COLLAPSED_POSITION_GROUPS,
  DEFAULT_COLLAPSED_REIGN_GROUPS,
  parseRecentTitleValue,
  recentTitleValue,
  type PositionDefinitionLike,
} from './group-position-options'
import {
  deriveCountryScopedPositionDefinition,
  ScopedDefinitionError,
} from '@/shared/lib/government-position/derive-scoped-definition'
import {
  APPOINTMENT_METHOD_OPTIONS,
  TENURE_END_REASON_OPTIONS,
} from '@/shared/lib/tenure-labels'
import { SegmentControl } from '@/shared/ui/segment-control/segment-control'
import {
  FieldRow,
  FieldLabel,
  FieldControl,
  FieldHint,
  FormGroup,
  FormGroupTitle,
  LabeledRowsWrap,
  Required,
  Input as BaseInput,
  Textarea as BaseTextarea,
  OptionalTag,
  SubFieldPair,
  SubField,
  SubFieldLabel,
  PersonChip,
  PersonChipThumb,
} from '@/shared/ui/register-form-layout'

/** 입력칸 — 사건 등록 폼 S.Input(FormInput)과 같은 38px·13.5px (예전 41px·13px이라 한 단 굵어 보였다) */
const Input = styled(BaseInput)`
  height: 38px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).content};
  color: ${({ theme }) => kitC(theme).textPrimary};
  font-size: 13.5px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => kitC(theme).textMuted};
  }
  &:hover:not(:focus) {
    border-color: ${({ theme }) => kitC(theme).borderHover};
  }
  &:focus {
    border-color: ${({ theme }) => kitC(theme).focus};
    box-shadow: 0 0 0 3px ${({ theme }) => kitC(theme).focusHalo};
  }
`

const Textarea = styled(BaseTextarea)`
  min-height: 88px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).content};
  color: ${({ theme }) => kitC(theme).textPrimary};
  font-size: 13.5px;
  line-height: 1.55;
  resize: vertical;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => kitC(theme).textMuted};
  }
  &:hover:not(:focus) {
    border-color: ${({ theme }) => kitC(theme).borderHover};
  }
  &:focus {
    border-color: ${({ theme }) => kitC(theme).focus};
    box-shadow: 0 0 0 3px ${({ theme }) => kitC(theme).focusHalo};
  }
`

/** 사건 등록 모달 FormReveal과 동일한 페이드인 */
const FormReveal = styled.div`
  @media (prefers-reduced-motion: no-preference) {
    animation: tenureFormReveal 0.2s ease;
  }
  @keyframes tenureFormReveal {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
`

const PersonContextCard = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).section};
`

const PersonMetaRight = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const PersonLifespanBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 6px;
  background: ${({ theme }) => kitC(theme).content};
  border: 1px solid ${({ theme }) => kitC(theme).border};
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => kitC(theme).textSecondary};
`

const DepartmentBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).section};
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => kitC(theme).textSecondary};
`

/** 사건 등록 폼 PeriodBadge(event-create.styles.ts)와 동일한 좌측 라벨 하단 기간 요약 배지 */
const PeriodBadge = styled.div`
  width: fit-content;
  margin-top: 8px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.14)' : '#f3effe'};
  border-radius: 6px;
  padding: 3px 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;

  span {
    color: ${({ theme }) => kitC(theme).textMuted};
    font-size: 10px;
  }
`

/** 선택 트리거 + 인라인 해제(×) 버튼 래퍼 */
const TriggerWrap = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
`

/** 선택 버튼 — 사건·인물·국가 폼 kitSelectTriggerCss(41px·r8·kitC)와 동일 규격 */
const SelectTriggerButton = styled.button<{ $hasValue?: boolean; $clearable?: boolean }>`
  ${kitSelectTriggerCss}
  /* 사건 등록 폼 입력칸(38px·13.5px)과 같은 키 — kit 기본 41px은 옛 FormInput 기준 */
  min-height: 38px;
  padding-top: 7px;
  padding-bottom: 7px;
  font-size: 13.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding-right: ${({ $clearable }) => ($clearable ? '34px' : '12px')};
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).content};
  color: ${({ $hasValue, theme }) =>
    $hasValue ? kitC(theme).textPrimary : kitC(theme).textMuted};
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  > span:first-of-type {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  svg {
    flex-shrink: 0;
    color: ${({ theme }) => kitC(theme).textMuted};
    transition: color 0.15s ease;
  }
  &:hover {
    border-color: ${({ theme }) => kitC(theme).borderHover};
    svg {
      color: ${({ theme }) => kitC(theme).textSecondary};
    }
  }
  &:focus,
  &:focus-visible {
    border-color: ${({ theme }) => kitC(theme).focus};
    box-shadow: 0 0 0 3px ${({ theme }) => kitC(theme).focusHalo};
  }
`

const TriggerClearBtn = styled.button`
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => kitC(theme).textMuted};
  cursor: pointer;
  transition: color 0.14s, background 0.14s;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => kitC(theme).focus};
    outline-offset: 1px;
  }
`

const OTHER_POSITION_VALUE = 'OTHER'

/**
 * 내장 직책 — 직책 정의(GovernmentPositionDefinition)를 미리 만들지 않아도
 * 재임 등록에서 바로 고를 수 있는 항목. positionType이 자동 지정된다.
 * (예: 부통령은 어느 나라든 공통이라 정의 없이 선택 가능하게 둔다.)
 */
const BUILTIN_POSITIONS = [
  {
    value: '__BUILTIN_DEPUTY_HEAD_OF_STATE__',
    label: '부통령',
    positionType: 'DEPUTY_HEAD_OF_STATE',
    title: '부통령',
    titleEn: 'Vice President',
  },
] as const

/** 인물 바 — 미니멀 카드 */
const PersonPrimaryLabel = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 400;
`

/** 사건 등록 폼 PeriodBadge 계산 — 일 단위 정밀도면 일수(+약 N년), 연/월 단위면 약 N년/개월 */
function computeTenurePeriodBadge(
  start: PartialDateParts,
  end: PartialDateParts,
  inverted: boolean,
): { text: string; sub?: string } | null {
  if (inverted) return null
  const sY = Number(start.year)
  const eY = Number(end.year)
  if (!Number.isFinite(sY) || sY <= 0 || !Number.isFinite(eY) || eY <= 0) return null

  const sM = Number(start.month)
  const sD = Number(start.day)
  const eM = Number(end.month)
  const eD = Number(end.day)
  if (
    start.era === 'AD' &&
    end.era === 'AD' &&
    sM >= 1 &&
    sM <= 12 &&
    sD >= 1 &&
    sD <= 31 &&
    eM >= 1 &&
    eM <= 12 &&
    eD >= 1 &&
    eD <= 31
  ) {
    const startUtc = new Date(Date.UTC(2000, sM - 1, sD))
    startUtc.setUTCFullYear(sY)
    const endUtc = new Date(Date.UTC(2000, eM - 1, eD))
    endUtc.setUTCFullYear(eY)
    const diffDays = Math.round((endUtc.getTime() - startUtc.getTime()) / 86_400_000)
    if (diffDays >= 0) {
      return {
        text: `${diffDays.toLocaleString()}일`,
        sub: diffDays > 365 ? `(약 ${Math.floor(diffDays / 365)}년)` : undefined,
      }
    }
  }

  const signedStart = start.era === 'BC' ? -sY : sY
  const signedEnd = end.era === 'BC' ? -eY : eY
  const yearDiff =
    start.era !== end.era ? Math.abs(signedEnd - signedStart) - 1 : signedEnd - signedStart
  if (yearDiff > 0) {
    return { text: `약 ${yearDiff}년` }
  }
  if (yearDiff === 0 && sM >= 1 && eM >= 1 && eM > sM) {
    return { text: `약 ${eM - sM}개월` }
  }
  return null
}

/** 직책 "직접 입력" — 선택 트리거에 시각적으로 종속되는 중첩 그룹 */
const ManualEntryGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 10px;
  padding: 4px 0 4px 14px;
  border-left: 2px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
`
const ManualEntryCaption = styled.div`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  letter-spacing: -0.01em;
`
const ManualEntryField = styled.label`
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/** 「명칭 바꾸기」 — 힌트 문장 안에 들어가는 텍스트 버튼 */
const LocalTitleLink = styled.button`
  border: none;
  background: none;
  padding: 0;
  font: inherit;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const LocalTitleActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const LocalTitleSubmit = styled.button`
  padding: 7px 12px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const LocalTitleCancel = styled.button`
  padding: 7px 10px;
  border-radius: 6px;
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const CheckboxLabelRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  margin-top: 2px;
  padding: 2px 0;
  user-select: none;
  input[type='checkbox'] {
    width: 16px;
    height: 16px;
    accent-color: ${({ theme }) => theme.colors.button.primary};
    cursor: pointer;
  }
  label {
    font-size: 13px;
    color: ${({ theme }) => theme.colors.text.secondary};
    font-weight: 500;
    cursor: pointer;
  }
`

/** 스티키 푸터 좌측 삭제 — 옆의 상태줄(FooterHint)과 한 묶음, 취소·저장은 FooterActions가 우측으로 민다 */
const FooterDeleteBtn = styled.button`
  flex-shrink: 0;
  padding: 10px 14px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.error};
  background: transparent;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.2s;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 69, 58, 0.16)'
        : 'rgba(239, 68, 68, 0.08)'};
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const InlineMessage = styled.div<{ $variant?: 'loading' | 'error' }>`
  padding: 14px 18px;
  border-radius: 6px;
  font-size: 13px;
  margin-bottom: 20px;
  font-weight: 500;
  background: ${({ $variant, theme }) =>
    $variant === 'error'
      ? theme.mode === 'dark'
        ? 'rgba(255, 69, 58, 0.12)'
        : '#fef2f2'
      : theme.colors.background.tertiary};
  color: ${({ $variant, theme }) =>
    $variant === 'error' ? theme.colors.error : theme.colors.text.secondary};
`

/** 단일 국가 트리거·참여국 카드에 현대/역사 구분을 표시하는 미니 태그 (이모지 없이 타이포·톤으로 구분) */
const TriggerKindTag = styled.em<{ $historical?: boolean }>`
  font-style: normal;
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ $historical, theme }) =>
    $historical
      ? theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'
      : kitC(theme).textSecondary};
  background: ${({ $historical, theme }) =>
    $historical
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : '#f0f0f0'
      : kitC(theme).content};
  border: 1px solid
    ${({ $historical, theme }) =>
      $historical
        ? theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.32)'
          : '#f0f0f0'
        : kitC(theme).border};
`

/**
 * 사건 등록 모달 '참여국(ParticipantRow)'과 동일한 국가 정보 카드 (이모지 제거, 깔끔한 타이포 중심).
 * 한 장의 카드 안에서 [국가명 + 존속기간 | 현대/역사 배지 · 부가정보 | 변경 · 삭제]를 한눈에 보여준다.
 */
const CountryParticipantCard = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px 8px 14px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  border-radius: 6px;
  background: ${({ theme }) => kitC(theme).section};
  transition: border-color 0.14s ease, background 0.14s ease;

  &:hover,
  &:focus-within {
    border-color: ${({ theme }) => kitC(theme).borderHover};
  }
`

const CountryCardMain = styled.button`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 2px 0;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: ${({ theme }) => kitC(theme).textPrimary};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => kitC(theme).focus};
    outline-offset: 2px;
    border-radius: 6px;
  }
`

const CountryCardName = styled.span`
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => kitC(theme).textPrimary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const CountryCardMeta = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: ${({ theme }) => kitC(theme).textSecondary};
`

const CountryCardSubText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => kitC(theme).textMuted};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
`

const CountryCardActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
`

const CountryCardChangeBtn = styled.button`
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).content};
  color: ${({ theme }) => kitC(theme).textSecondary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => kitC(theme).borderHover};
    color: ${({ theme }) => kitC(theme).textPrimary};
  }
`

const CountryCardRemoveBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => kitC(theme).textMuted};
  cursor: pointer;
  transition: color 0.14s ease, background-color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    background-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)'};
  }
`

/** 인물 소속 국가 빠른 선택 미니 카드 띠 */
const AffiliatedPolityBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const AffiliatedPolityLabel = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => kitC(theme).textMuted};
  margin-right: 2px;
`

const AffiliatedPolityChip = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid
    ${({ $active, theme }) => ($active ? kitC(theme).focus : kitC(theme).border)};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : '#f0f0f0'
      : kitC(theme).section};
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'
      : kitC(theme).textPrimary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease;

  &:hover {
    border-color: ${({ $active, theme }) =>
      $active ? kitC(theme).focus : kitC(theme).borderHover};
  }
`

/** 직책 검색형 Selectbox (트리거 아래 인라인 드롭다운) */
const PositionSelectWrap = styled.div`
  position: relative;
  width: 100%;
`

const PositionSelectDropdown = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => kitC(theme).borderHover};
  background: ${({ theme }) => kitC(theme).content};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 14px 34px rgba(0, 0, 0, 0.55)'
      : '0 12px 28px rgba(15, 23, 42, 0.14)'};
  overflow: hidden;
`

const PositionSearchHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).section};

  svg {
    flex-shrink: 0;
    color: ${({ theme }) => kitC(theme).textMuted};
  }
`

const PositionSearchInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 26px;
  border: none;
  background: transparent;
  color: ${({ theme }) => kitC(theme).textPrimary};
  font-size: 13px;
  font-family: inherit;
  outline: none;

  &::placeholder {
    color: ${({ theme }) => kitC(theme).textMuted};
  }
`

const PositionOptionList = styled.div`
  max-height: 256px;
  overflow-y: auto;
  padding: 4px;
`

const PositionGroupHeader = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  margin-top: 2px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => kitC(theme).textMuted};
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => kitC(theme).section};
    color: ${({ theme }) => kitC(theme).textSecondary};
  }
`

const PositionGroupCount = styled.span`
  margin-left: auto;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => kitC(theme).textMuted};
`

const PositionOptionItemBtn = styled.button<{ $active?: boolean }>`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border: none;
  border-radius: 7px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : '#f0f0f0'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'
      : kitC(theme).textPrimary};
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(128, 128, 128, 0.24)'
          : '#f0f0f0'
        : kitC(theme).section};
  }
`

const PositionOptionBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const PositionOptionDesc = styled.span`
  font-size: 11px;
  font-weight: 400;
  color: ${({ theme }) => kitC(theme).textMuted};
`

const PositionEmptyBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px 12px;
  text-align: center;
  font-size: 12.5px;
  color: ${({ theme }) => kitC(theme).textMuted};
`

/** 검색 비교용 정규화 — 소문자 + NFKD 분해 후 결합 분음부호 제거 */
function foldForPositionSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
}

const POSITION_TYPE_SHORT_LABELS: Record<string, string> = {
  MONARCH: '군주',
  HEAD_OF_STATE: '국가원수',
  DEPUTY_HEAD_OF_STATE: '부통령·부원수',
  HEAD_OF_GOVERNMENT: '정부수반',
  REGENT: '섭정',
  HEIR_APPARENT: '왕위계승자',
  CABINET_MINISTER: '각료·장관',
  VICE_MINISTER: '차관',
  LEGISLATOR: '의원·입법',
  JUDICIARY: '사법',
  LOCAL_GOVERNMENT: '지방관·총독',
  GOVERNOR: '지방장관',
  SPECIAL_POSITION: '특별 직위',
  DIPLOMATIC_POST: '외교 사절',
  MILITARY_COMMANDER: '군 지휘관',
  DIPLOMAT: '외교관',
  ROYAL_NOBLE_TITLE: '작위·칭호',
  NOBLE: '작위·칭호',
  OTHER: '기타 직위',
}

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

const INLINE_POSITION_TYPE_OPTIONS: ReadonlyArray<{
  value: string
  label: string
  description: string
}> = [
  {
    value: 'HEAD_OF_STATE',
    label: '국가원수 (대통령·국왕·황제·최고지도자)',
    description: '기본 서열 1 · 국가 대표 및 통수권자',
  },
  {
    value: 'HEAD_OF_GOVERNMENT',
    label: '정부수반 (총리·내각총리대신·영의정)',
    description: '기본 서열 1 · 내각 및 행정부 수장',
  },
  {
    value: 'DEPUTY_HEAD_OF_STATE',
    label: '부원수 (부통령·국가부주석)',
    description: '기본 서열 2 · 국가원수 차석 직위',
  },
  {
    value: 'REGENT',
    label: '섭정·국정대리',
    description: '기본 서열 2 · 군주 권한 대행 직위',
  },
  {
    value: 'CABINET_MINISTER',
    label: '각료·장관 (대신·상서·판서)',
    description: '기본 서열 2 · 중앙부처 수장 및 내각 구성원',
  },
  {
    value: 'VICE_MINISTER',
    label: '차관·부대신·참판',
    description: '기본 서열 3 · 부처 차석 정무직',
  },
  {
    value: 'MILITARY_COMMANDER',
    label: '군 지휘관 (참모총장·사령관·원수)',
    description: '기본 서열 3 · 군령·작전 지휘 직위',
  },
  {
    value: 'DIPLOMATIC_POST',
    label: '외교 사절 (대사·공사·영사)',
    description: '기본 서열 3 · 재외공관장 및 외교 대표',
  },
  {
    value: 'LOCAL_GOVERNMENT',
    label: '지방관·총독 (주지사·도지사·총독·관찰사)',
    description: '기본 서열 3 · 지방 및 식민 통치 수장',
  },
  {
    value: 'LEGISLATOR',
    label: '입법·의회직 (국회의장·상원의원·의원)',
    description: '기본 서열 3 · 의회 의장단 및 의원',
  },
  {
    value: 'JUDICIARY',
    label: '사법직 (대법원장·대법관·검찰총장)',
    description: '기본 서열 3 · 최고 사법기관 직위',
  },
  {
    value: 'SPECIAL_POSITION',
    label: '특별 직위 (특사·고문·위원장·궁내관)',
    description: '기본 서열 4 · 특별 보직 및 독립기구 직위',
  },
  {
    value: 'ROYAL_NOBLE_TITLE',
    label: '왕실·귀족 작위 (공작·후작·백작)',
    description: '기본 서열 3 · 세습 또는 봉작 칭호',
  },
]

const INLINE_RANK_PRESETS: ReadonlyArray<{ rank: number; label: string }> = [
  { rank: 1, label: '1 · 최고(수반·핵심)' },
  { rank: 2, label: '2 · 상급(부수반·장관)' },
  { rank: 3, label: '3 · 정무·지휘(장관·참모총장)' },
  { rank: 4, label: '4 · 차관·실무급' },
  { rank: 5, label: '5 · 기타·하위직' },
]

const INLINE_DEPARTMENT_KIND_OPTIONS: ReadonlyArray<{
  value: string
  label: string
  description: string
}> = [
  {
    value: 'MINISTRY',
    label: '중앙부처 (부·성·처)',
    description: '예: 국방부, 외무성, 재무부, 병조',
  },
  {
    value: 'AGENCY',
    label: '외청 · 위원회 · 독립기구',
    description: '예: 국가기획위원회, 중앙정보국, 경찰청',
  },
  {
    value: 'ROYAL_HOUSEHOLD',
    label: '왕실 · 황실 · 궁내부',
    description: '예: 궁내성, 종친부, 내수사',
  },
  {
    value: 'COLONIAL_GOVERNMENT',
    label: '총독부 · 식민통치기구',
    description: '예: 인도 총독부, 조선총독부',
  },
  {
    value: 'OTHER',
    label: '기타 국가기관',
    description: '그 밖의 중앙 행정·통치 기구',
  },
]

export type TenureAffiliationTrack = 'HEAD' | 'DEPARTMENT' | 'MILITARY' | 'OTHER'

const AFFILIATION_TRACK_OPTIONS: ReadonlyArray<{
  value: TenureAffiliationTrack
  label: string
  subLabel: string
}> = [
  {
    value: 'HEAD',
    label: '국가원수 · 수반',
    subLabel: '대통령 · 총리 · 군주',
  },
  {
    value: 'DEPARTMENT',
    label: '중앙부처 · 행정기관',
    subLabel: '장관 · 차관 · 총독 · 청장',
  },
  {
    value: 'MILITARY',
    label: '군사 사령부 · 부대',
    subLabel: '사령관 · 참모총장 · 지휘관',
  },
  {
    value: 'OTHER',
    label: '의회 · 외교 · 기타',
    subLabel: '의원 · 대사 · 법관 · 작위',
  },
]

const MILITARY_UNIT_TYPE_LABELS: Record<string, string> = {
  SUPREME_COMMAND: '최고사령부',
  HIGH_COMMAND: '최고사령부',
  GENERAL_STAFF: '참모본부',
  SERVICE_HQ: '각군 총사령부',
  THEATER: '전구·총사령부',
  ARMY_GROUP: '집단군·전선군',
  FRONT: '전선군·방면군',
  MILITARY_DISTRICT: '군관구',
  FIELD_ARMY: '야전군',
  CORPS: '군단',
  DIVISION: '사단',
  BRIGADE: '여단',
  REGIMENT: '연대',
  FLEET: '함대',
  AIR_FLEET: '항공함대·항공군',
  GARRISON: '주둔군·방어사령부',
  OTHER: '기타 부대',
}

const INLINE_MILITARY_UNIT_TYPE_OPTIONS: ReadonlyArray<{
  value: MilitaryUnitType
  label: string
  description: string
}> = [
  {
    value: 'SUPREME_COMMAND',
    label: '최고사령부 (OKW·STAVKA·합참)',
    description: '전군 또는 전구 최고 통수·작전 사령부',
  },
  {
    value: 'GENERAL_STAFF',
    label: '참모본부 (OKH·육군참모본부)',
    description: '군종별 참모본부 및 작전 지도부',
  },
  {
    value: 'SERVICE_HQ',
    label: '각군 총사령부 (육·해·공군본부)',
    description: '군종별 최상위 지휘·행정 본부',
  },
  {
    value: 'ARMY_GROUP',
    label: '집단군 · 전선군',
    description: '복수 야전군을 지휘하는 전략 제대',
  },
  {
    value: 'FIELD_ARMY',
    label: '야전군',
    description: '예: 제6군, 제8군, 기갑군',
  },
  {
    value: 'CORPS',
    label: '군단',
    description: '복수 사단을 지휘하는 작전 제대',
  },
  {
    value: 'DIVISION',
    label: '사단',
    description: '예: 제7기갑사단, 제101공수사단',
  },
  {
    value: 'FLEET',
    label: '함대 · 해군사령부',
    description: '예: 연합함대, 태평양함대, 제7함대',
  },
  {
    value: 'AIR_FLEET',
    label: '항공함대 · 공군사령부',
    description: '예: 제2항공함대, 전략공군사령부',
  },
  {
    value: 'OTHER',
    label: '기타 군사조직 · 부대',
    description: '여단, 연대, 주둔군, 독립부대 등',
  },
]

const INLINE_MILITARY_BRANCH_OPTIONS: ReadonlyArray<{
  value: MilitaryBranch
  label: string
}> = [
  { value: 'JOINT', label: '합동 · 통합군' },
  { value: 'ARMY', label: '육군' },
  { value: 'NAVY', label: '해군' },
  { value: 'AIR_FORCE', label: '공군' },
  { value: 'MARINE_CORPS', label: '해병대' },
  { value: 'COAST_GUARD', label: '해안경비대' },
  { value: 'SPACE_FORCE', label: '우주군' },
  { value: 'OTHER', label: '기타 · 준군사조직' },
]

const DEPARTMENT_ROLE_PRESETS: ReadonlyArray<{
  label: string
  positionType: string
  suffix: string
}> = [
  { label: '장관', positionType: 'CABINET_MINISTER', suffix: '장관' },
  { label: '대신', positionType: 'CABINET_MINISTER', suffix: '대신' },
  { label: '판서·상서', positionType: 'CABINET_MINISTER', suffix: '판서' },
  { label: '차관', positionType: 'VICE_MINISTER', suffix: '차관' },
  { label: '총독', positionType: 'LOCAL_GOVERNMENT', suffix: '총독' },
  { label: '청장·원장', positionType: 'SPECIAL_POSITION', suffix: '청장' },
  { label: '위원장', positionType: 'SPECIAL_POSITION', suffix: '위원장' },
]

const MILITARY_ROLE_PRESETS: ReadonlyArray<string> = [
  '총사령관',
  '사령관',
  '참모총장',
  '참모장',
  '작전부장',
  '군단장',
  '사단장',
  '함대사령관',
  '지휘관',
]

const MILITARY_RANK_PRESETS: ReadonlyArray<string> = [
  '원수',
  '상급대장',
  '대장',
  '중장',
  '소장',
  '준장',
  '대령',
  '제독',
]

const TrackGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  @media (max-width: 720px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

const TrackCardBtn = styled.button<{ $active?: boolean; $reignTone?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid
    ${({ $active, $reignTone, theme }) =>
      $active
        ? $reignTone
          ? theme.mode === 'dark'
            ? 'rgba(251, 191, 36, 0.55)'
            : '#d97706'
          : kitC(theme).focus
        : kitC(theme).border};
  background: ${({ $active, $reignTone, theme }) =>
    $active
      ? $reignTone
        ? theme.mode === 'dark'
          ? 'rgba(217, 119, 6, 0.17)'
          : '#fffbeb'
        : theme.mode === 'dark'
          ? 'rgba(128, 128, 128, 0.16)'
          : '#f0f0f0'
      : kitC(theme).section};
  color: ${({ $active, $reignTone, theme }) =>
    $active
      ? $reignTone
        ? theme.mode === 'dark'
          ? '#fde68a'
          : '#92400e'
        : theme.mode === 'dark'
          ? '#f0f0f0'
          : '#4c1d95'
      : kitC(theme).textPrimary};
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease;

  &:hover {
    border-color: ${({ $active, $reignTone, theme }) =>
      $active
        ? $reignTone
          ? '#d97706'
          : kitC(theme).focus
        : kitC(theme).borderHover};
  }
`

const TrackCardTitle = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
`

const TrackCardSub = styled.span`
  font-size: 11px;
  font-weight: 500;
  color: ${({ theme }) => kitC(theme).textMuted};
`

/**
 * 사건 등록·인물 등록 모달과 동일한 2단 스튜디오 분할 그리드.
 * 좌측 = 1 기본 정보, 우측 = 2 경위 및 연결 (1180px 이상에서 세로 헤어라인 분리).
 */
const TenureSplitColumnsGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
  column-gap: 28px;
  align-items: start;
  width: 100%;
  min-width: 0;

  @media (min-width: 1180px) {
    ${FieldRow} {
      grid-template-columns: 116px minmax(0, 1fr);
      gap: 8px 18px;
    }

    ${TrackGrid} {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    [data-tenure-date-pair='true'] {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }

    [data-tenure-reign-ordinals='true'] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    > ${FormGroup} + ${FormGroup} {
      margin-top: 0;
      padding-top: 0;
    }
  }

  @media (max-width: 1179px) {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 20px;
  }
`

const TenureSplitColumnLeft = styled.div`
  min-width: 0;
`

const TenureSplitColumnRight = styled.div`
  min-width: 0;

  @media (min-width: 1180px) {
    padding-left: 28px;
    border-left: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

/** 번호 배지 + 우측 모드/입력 요약이 달린 섹션 헤더 — aria-label로 접근성 헤딩명은 그대로 유지 */
const TenureGroupHeaderTitle = styled(FormGroupTitle)<{
  $done?: boolean
  $reign?: boolean
}>`
  &::before {
    display: none;
  }
`

const TenureStepCircle = styled.span<{ $done?: boolean; $reign?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  background: ${({ $done, $reign, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.24)'
        : 'rgba(16, 185, 129, 0.14)'
      : $reign
        ? theme.mode === 'dark'
          ? 'rgba(217, 119, 6, 0.26)'
          : 'rgba(217, 119, 6, 0.14)'
        : theme.mode === 'dark'
          ? 'rgba(128, 128, 128, 0.24)'
          : 'rgba(128, 128, 128, 0.12)'};
  color: ${({ $done, $reign, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? '#6ee7b7'
        : '#047857'
      : $reign
        ? theme.mode === 'dark'
          ? '#fcd34d'
          : '#92400e'
        : theme.colors.primary};
`

const TenureGroupTrailingBadge = styled.span<{ $tone?: 'reign' | 'count' }>`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: ${({ $tone, theme }) =>
    $tone === 'reign'
      ? theme.mode === 'dark'
        ? 'rgba(217, 119, 6, 0.2)'
        : '#fffbeb'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.08)'};
  border: 1px solid
    ${({ $tone, theme }) =>
      $tone === 'reign'
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.36)'
          : 'rgba(217, 119, 6, 0.3)'
        : theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.3)'
          : 'rgba(128, 128, 128, 0.2)'};
  color: ${({ $tone, theme }) =>
    $tone === 'reign'
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#92400e'
      : theme.colors.primary};
`

/** HEAD 트랙 하단 — 기존 체크박스를 대체하는 군주 재위 vs 원수·수반 재임 2분할 전환 스위치 */
const ReignModeSwitchBar = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 2px;

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

const ReignModeOptionBtn = styled.button<{
  $active: boolean
  $tone: 'reign' | 'office'
}>`
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 12px;
  border-radius: 6px;
  border: 1px solid
    ${({ $active, $tone, theme }) =>
      $active
        ? $tone === 'reign'
          ? theme.mode === 'dark'
            ? 'rgba(251, 191, 36, 0.52)'
            : '#d97706'
          : kitC(theme).focus
        : kitC(theme).border};
  background: ${({ $active, $tone, theme }) =>
    $active
      ? $tone === 'reign'
        ? theme.mode === 'dark'
          ? 'rgba(217, 119, 6, 0.16)'
          : '#fffbeb'
        : theme.mode === 'dark'
          ? 'rgba(128, 128, 128, 0.16)'
          : '#f0f0f0'
      : kitC(theme).content};
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease;

  &:hover {
    border-color: ${({ $active, $tone, theme }) =>
      $active
        ? $tone === 'reign'
          ? '#d97706'
          : kitC(theme).focus
        : kitC(theme).borderHover};
  }
`

const ReignModeOptionIcon = styled.span<{
  $active: boolean
  $tone: 'reign' | 'office'
}>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  margin-top: 1px;
  border-radius: 7px;
  flex-shrink: 0;
  background: ${({ $active, $tone, theme }) =>
    $active
      ? $tone === 'reign'
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.22)'
          : 'rgba(217, 119, 6, 0.14)'
        : theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.24)'
          : 'rgba(128, 128, 128, 0.14)'
      : kitC(theme).section};
  color: ${({ $active, $tone, theme }) =>
    $active
      ? $tone === 'reign'
        ? theme.mode === 'dark'
          ? '#fcd34d'
          : '#b45309'
        : theme.mode === 'dark'
          ? '#f0f0f0'
          : '#171717'
      : kitC(theme).textMuted};
`

const ReignModeOptionBody = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
`

const ReignModeOptionTitle = styled.span<{
  $active: boolean
  $tone: 'reign' | 'office'
}>`
  font-size: 12.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ $active, $tone, theme }) =>
    $active
      ? $tone === 'reign'
        ? theme.mode === 'dark'
          ? '#fde68a'
          : '#92400e'
        : theme.mode === 'dark'
          ? '#e6e6e6'
          : '#171717'
      : kitC(theme).textPrimary};
`

const ReignModeOptionDesc = styled.span`
  font-size: 11px;
  line-height: 1.4;
  color: ${({ theme }) => kitC(theme).textMuted};
  word-break: keep-all;
`

/** 군주 재위 전용 왕호·서수 프레임 카드 */
const ReignIdentityCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.24)'
        : 'rgba(217, 119, 6, 0.22)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(217, 119, 6, 0.07)'
      : 'rgba(255, 251, 235, 0.65)'};
`

function deriveAffiliationTrack(params: {
  militaryUnitId?: string | null
  administrationDepartmentId?: string | null
  cabinetId?: string | null
  positionType?: string | null
  isMonarchical?: boolean | null
}): TenureAffiliationTrack {
  if (params.militaryUnitId || params.positionType === 'MILITARY_COMMANDER') {
    return 'MILITARY'
  }
  if (
    params.administrationDepartmentId ||
    params.cabinetId ||
    params.positionType === 'CABINET_MINISTER' ||
    params.positionType === 'VICE_MINISTER'
  ) {
    return 'DEPARTMENT'
  }
  if (
    params.isMonarchical ||
    !params.positionType ||
    params.positionType === 'HEAD_OF_STATE' ||
    params.positionType === 'HEAD_OF_GOVERNMENT' ||
    params.positionType === 'DEPUTY_HEAD_OF_STATE' ||
    params.positionType === 'REGENT' ||
    params.positionType === 'HEIR_APPARENT' ||
    params.positionType === 'MONARCH'
  ) {
    return 'HEAD'
  }
  return 'OTHER'
}

interface EditingTenureRecord {
  id: string
  positionType?: string | null
  positionDefinitionId?: string | null
  positionDefinition?:
    | (PositionDefinitionLike & {
        categoryId?: string | null
        administrationDepartmentId?: string | null
      })
    | null
  isMonarchical?: boolean | null
  title?: string | null
  titleEn?: string | null
  rankTitle?: string | null
  partyId?: string | null
  party?: { id: string; name: string; shortName?: string | null } | null
  countryId?: string | null
  country?: { id: string; name?: string | null } | null
  historicalCountryId?: string | null
  historicalCountry?: { id: string; name?: string | null } | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  startEra?: string | null
  startDate?: string | null
  startDatePrecision?: string | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  endEra?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
  regnalName?: string | null
  accessionEventId?: string | null
  accessionEvent?: { id: string; title?: string | null } | null
  ordinal?: number | null
  subTermNumber?: number | null
  dynastyOrdinal?: number | null
  appointmentMethod?: string | null
  appointmentDetail?: string | null
  endReason?: string | null
  endReasonDetail?: string | null
  notes?: string | null
  showPositionInfo?: boolean | null
  cabinetId?: string | null
  cabinet?: { id: string; name?: string | null } | null
  cabinets?: Array<{ id: string; name?: string | null }> | null
  cabinetMemberships?: Array<{
    cabinetId: string
    cabinet?: { id?: string; name?: string | null } | null
  }> | null
  administrationDepartmentId?: string | null
  administrationDepartment?: {
    id: string
    name: string
    abbreviation?: string | null
    historicalCountry?: { id: string; name: string } | null
  } | null
  militaryUnitId?: string | null
  militaryUnit?: {
    id: string
    name: string
    abbreviation?: string | null
    unitType?: string | null
    branch?: string | null
    historicalCountry?: { id: string; name: string } | null
  } | null
  chamberId?: string | null
  chamber?: {
    id: string
    name: string
    localName?: string | null
    role: string
  } | null
  electionCandidacyId?: string | null
}

interface CabinetListItem {
  id: string
  name?: string | null
  startDate?: string | null
  endDate?: string | null
  headTenure?: {
    title?: string | null
    startDate?: string | null
    endDate?: string | null
    person?: { name?: string | null; surname?: string | null } | null
    positionDefinition?: { title?: string | null } | null
  } | null
}

interface CustomDropboxProps {
  id?: string
  ariaLabel: string
  value: string
  placeholder: string
  options: ReadonlyArray<CustomDropboxOption>
  onChange: (value: string) => void
  clearLabel?: string
  searchable?: boolean
  searchPlaceholder?: string
}

/**
 * 네이티브 HTML <select>를 대체하는 커스텀 Dropbox 컴포넌트.
 * 직책명 드롭다운과 동일한 디자인 토큰(SelectTriggerButton + PositionSelectDropdown)을 사용한다.
 */
function CustomDropbox({
  id,
  ariaLabel,
  value,
  placeholder,
  options,
  onChange,
  clearLabel,
  searchable,
  searchPlaceholder = '검색...',
}: CustomDropboxProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const showSearch = searchable ?? options.length >= 10

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    if (showSearch) {
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus({ preventScroll: true })
      }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [open, showSearch])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  )

  const filteredOptions = useMemo(() => {
    if (!query.trim()) return options
    const folded = foldForPositionSearch(query.trim())
    return options.filter(
      (opt) =>
        foldForPositionSearch(opt.label).includes(folded) ||
        (opt.description ? foldForPositionSearch(opt.description).includes(folded) : false),
    )
  }, [options, query])

  return (
    <PositionSelectWrap ref={wrapRef}>
      <TriggerWrap>
        <SelectTriggerButton
          id={id}
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          data-value={value}
          $hasValue={!!selectedOption}
          $clearable={!!selectedOption}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span>{selectedOption ? selectedOption.label : placeholder}</span>
          {!selectedOption && (
            <FiChevronDown
              size={18}
              style={{
                transform: open ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.15s ease',
              }}
            />
          )}
        </SelectTriggerButton>
        {selectedOption && (
          <TriggerClearBtn
            type="button"
            aria-label={clearLabel ?? `${ariaLabel} 선택 해제`}
            title={clearLabel ?? `${ariaLabel} 선택 해제`}
            onClick={(event) => {
              event.stopPropagation()
              onChange('')
              setOpen(false)
            }}
          >
            <FiX size={14} />
          </TriggerClearBtn>
        )}
      </TriggerWrap>

      {open && (
        <PositionSelectDropdown role="listbox" aria-label={`${ariaLabel} 목록`}>
          {showSearch && (
            <PositionSearchHeader>
              <FiSearch size={14} />
              <PositionSearchInput
                ref={searchInputRef}
                type="text"
                aria-label={`${ariaLabel} 검색`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
              />
              {query && (
                <CountryCardRemoveBtn
                  type="button"
                  aria-label="검색어 지우기"
                  onClick={() => setQuery('')}
                  style={{ width: 22, height: 22 }}
                >
                  <FiX size={13} />
                </CountryCardRemoveBtn>
              )}
            </PositionSearchHeader>
          )}
          <PositionOptionList>
            {filteredOptions.length === 0 ? (
              <PositionEmptyBox>일치하는 항목이 없습니다.</PositionEmptyBox>
            ) : (
              filteredOptions.map((option) => {
                const active = option.value === value
                return (
                  <PositionOptionItemBtn
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    $active={active}
                    onClick={() => {
                      onChange(active ? '' : option.value)
                      setOpen(false)
                    }}
                  >
                    <PositionOptionBody>
                      <span>{option.label}</span>
                      {option.description && (
                        <PositionOptionDesc>{option.description}</PositionOptionDesc>
                      )}
                    </PositionOptionBody>
                    {active && <FiCheck size={15} />}
                  </PositionOptionItemBtn>
                )
              })
            )}
          </PositionOptionList>
        </PositionSelectDropdown>
      )}
    </PositionSelectWrap>
  )
}

interface CustomDropboxOption {
  value: string
  label: string
  description?: string
}

export interface TenureRegisterPanelProps {
  personId: string
  open: boolean
  onClose: () => void
  onSuccess?: () => void
  tenureId?: string | null
  /** 행정부 탭 등에서 열 때 국가·행정부 미리 채우기 */
  initialCountryId?: string
  initialHistoricalCountryId?: string | null
  initialCabinetId?: string | null
  /** 수반·각료 겸용 진입점에서 현재 보고 있던 행정부를 기본 선택만 해 둘 때(직책 필터는 잠그지 않음) */
  defaultCabinetId?: string | null
  /** 부처(중앙부처) 지면에서 열 때 — 그 부처 소속으로 저장한다 */
  initialAdministrationDepartmentId?: string | null
  /** 부처 슬롯에서 열 때 화면에 표시할 부처 이름 */
  initialAdministrationDepartmentName?: string | null
  /** 군사 사령부·부대 지면에서 열 때 — 해당 MilitaryUnit 소속으로 저장한다 */
  initialMilitaryUnitId?: string | null
  /** 군사 사령부·부대 슬롯에서 열 때 화면에 표시할 부대 이름 */
  initialMilitaryUnitName?: string | null
  /** 정체·마인드맵에서 열 때 미리 고를 직책 정의 ID */
  initialPositionDefinitionId?: string | null
  /** 마인드맵·정체 직책 슬롯에서 열 때 미리 고를 직책 정의·직함 이름 (예: 대통령, 국왕, 외무장관) */
  initialPositionTitle?: string | null
  /** 정의에 없는 자유입력 직함으로 열 때 기본 직위 유형 (예: HEAD_OF_STATE, HEAD_OF_GOVERNMENT, CABINET_MINISTER) */
  initialPositionType?: string | null
  /** 선거 상세 등에서 당선자를 바로 재임 등록할 때 미리 채우는 시작일(YYYY-MM-DD 또는 ISO) */
  initialStartDate?: string | null
  /** 초기 정당 ID */
  initialPartyId?: string | null
  /** 초기 취임 방식 (예: DIRECT_ELECTION) */
  initialAppointmentMethod?: CreateGovernmentPositionTenureDto['appointmentMethod'] | null
  /** 초기 당선 선거 후보 ID */
  initialElectionCandidacyId?: string | null
  /** 초기 소속 의회 원 ID (LEGISLATOR) */
  initialChamberId?: string | null
  /** 초기 대수(ordinal) */
  initialOrdinal?: number | null
  /**
   * 재위로 연다 — '재위 추가' 진입점. 직위 피커를 군주 칭호 우선으로 놓고, 아무것도 안 고르면
   * '국왕' 정의를 미리 고른다. 재위·재임은 한 기록(직위 보유)이라 폼도 하나다 —
   * 재위 칸(왕호·왕조 내 대수)은 고른 직위가 군주직일 때 펼쳐진다.
   */
  defaultMonarchical?: boolean
  /** 재위로 열 때 미리 고를 직위 정의 이름 — 기본 '국왕'(전역 수반 지면은 '교황') */
  defaultDefinitionTitle?: string
  /** 국가 없이도 저장 — 국가에 속하지 않는 직책(전역 수반) 지면. 재위는 원래 국가 선택 */
  countryOptional?: boolean
  /**
   * 신규 등록을 이미 받은 AI 초안으로 채워 연다 — 인물 AI 초안의 재위·재임 후보(person-ai-tenure.ts).
   * 열릴 때 한 번, AI를 다시 부르지 않고 패널의 AI 적용과 같은 규칙으로 덮어 채운다.
   */
  initialAiDraft?: { prompt: string; response: TenureFormAssistResponse } | null
}

const FORM_ID = 'tenure-register-form'
const TENURE_LAYOUT_STORAGE_KEY = 'papyrus:tenure-register-layout-mode'

/** 헤더 섹션 이동 — 사건 등록 모달의 '기본 정보 · 참여 주체 · 맥락' 알약과 같은 문법 */
const TENURE_SECTION_LINKS = [
  { id: 'tenure-form-group-basic', label: '기본 정보' },
  { id: 'tenure-form-group-link', label: '경위 및 연결' },
] as const

/** 푸터 '필수 입력' 버튼이 데려갈 칸 */
const TENURE_FIELD_IDS = {
  country: 'tenure-field-country',
  position: 'tenure-field-position',
  start: 'tenure-field-start',
} as const

const CREATE_LEAVE_MESSAGE = '입력한 내용이 저장되지 않습니다. 창을 닫으시겠습니까?'
const EDIT_LEAVE_MESSAGE = '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?'
const RESET_CONFIRM_MESSAGE = '입력한 내용을 모두 지우고 처음 상태로 되돌리시겠습니까?'

export function TenureRegisterPanel({
  personId,
  open,
  onClose,
  onSuccess,
  tenureId,
  initialCountryId,
  initialHistoricalCountryId,
  initialCabinetId,
  defaultCabinetId,
  initialAdministrationDepartmentId,
  initialAdministrationDepartmentName,
  initialMilitaryUnitId,
  initialMilitaryUnitName,
  initialPositionDefinitionId,
  initialPositionTitle,
  initialPositionType,
  initialStartDate,
  initialPartyId,
  initialAppointmentMethod,
  initialElectionCandidacyId,
  initialChamberId,
  initialOrdinal,
  defaultMonarchical = false,
  defaultDefinitionTitle = '국왕',
  countryOptional = false,
  initialAiDraft,
}: TenureRegisterPanelProps) {
  const queryClient = useQueryClient()
  const isEdit = !!tenureId
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  /** '등록 후 계속'으로 저장 중인가 — 저장 성공 시 창을 닫지 않고 다음 기록으로 잇는다 */
  const continueAfterSaveRef = useRef(false)
  /**
   * '등록 후 계속'으로 저장한 기록이 있는데 호스트의 onSuccess를 아직 안 불렀는가.
   * 호스트 대부분이 onSuccess에서 패널을 닫으므로 저장 직후엔 미루고, 창을 최종으로 닫을 때 한 번 부른다.
   */
  const pendingSuccessRef = useRef(false)
  /**
   * 미저장 변경 판정의 기준선 — 사용자가 폼을 처음 건드리는 순간(캡처 단계라 값이 바뀌기 직전)의
   * 스냅숏. 열 때 비동기로 들어오는 기본값(국가 프리필·기본 칭호 '국왕'·수정 하이드레이트)은
   * 그 전에 반영되므로 '변경'으로 세지 않는다. null이면 아직 아무것도 안 건드림.
   */
  const dirtyBaselineRef = useRef<string | null>(null)
  const latestSnapshotRef = useRef('')
  const [activeSectionId, setActiveSectionId] = useState<string>(TENURE_SECTION_LINKS[0].id)
  const [layoutMode, setLayoutMode] = useState<'split' | 'single'>(() => {
    if (typeof window === 'undefined') return 'split'
    try {
      const savedMode = window.localStorage.getItem(TENURE_LAYOUT_STORAGE_KEY)
      return savedMode === 'single' ? 'single' : 'split'
    } catch {
      return 'split'
    }
  })

  const toggleLayoutMode = useCallback(() => {
    setLayoutMode((previousMode) => {
      const nextMode = previousMode === 'split' ? 'single' : 'split'
      try {
        window.localStorage.setItem(TENURE_LAYOUT_STORAGE_KEY, nextMode)
      } catch {
        // localStorage 비활성 환경 무시
      }
      return nextMode
    })
  }, [])

  const [affiliationTrack, setAffiliationTrack] = useState<TenureAffiliationTrack>(() =>
    deriveAffiliationTrack({
      militaryUnitId: initialMilitaryUnitId,
      administrationDepartmentId: initialAdministrationDepartmentId,
      cabinetId: initialCabinetId,
      positionType: initialPositionType,
      isMonarchical: defaultMonarchical,
    }),
  )
  const [monarchicalMode, setMonarchicalMode] = useState(defaultMonarchical)
  const [countryId, setCountryId] = useState('')
  const [historicalCountryId, setHistoricalCountryId] = useState<string | null>(null)
  const [positionDefinitionId, setPositionDefinitionId] = useState<string | null>(null)
  /** 내장 직책(부통령 등) 선택 시 positionType 강제 지정용. 정의·기타 선택 시 null */
  const [presetPositionType, setPresetPositionType] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [titleEn, setTitleEn] = useState('')
  /** 계급·칭호 — 예: 원수, 상급대장, 중장 */
  const [rankTitle, setRankTitle] = useState('')
  /** 재임 당시 소속 정당 */
  const [partyId, setPartyId] = useState<string | null>(null)
  /** 소속 군사 사령부·부대 ID */
  const [militaryUnitId, setMilitaryUnitId] = useState<string | null>(null)
  /** 복수 내각(행정부) 소속 ID 목록 */
  const [selectedCabinetIds, setSelectedCabinetIds] = useState<string[]>([])
  /**
   * 「외무장관」을 고른 뒤 이 나라에서 부르는 이름(외무대신)으로 바꾸는 입력.
   * 고른 정의 위에 다른 표기를 덧씌우는 게 아니라, 그 나라 전용 정의를 새로 담는다 —
   * 덧씌우기는 표시 지면이 정의 이름을 우선하므로 저장돼도 보이지 않는다.
   */
  const [localTitleOpen, setLocalTitleOpen] = useState(false)
  /**
   * 직책 '직접 입력' 칸을 연 상태 — '기타 (직접 입력)'을 고르거나 링크를 눌렀을 때만 연다.
   * (예전엔 '정의 미선택'이면 열려서 아무것도 고르지 않은 첫 화면부터 한글·영문 입력칸이 늘 펼쳐져 있었다)
   */
  const [manualEntryOpen, setManualEntryOpen] = useState(false)
  const [specificTitleOpen, setSpecificTitleOpen] = useState(false)
  const [localTitleDraft, setLocalTitleDraft] = useState('')
  const [localTitleSaving, setLocalTitleSaving] = useState(false)
  /** 인라인 정식 직위 정의(GovernmentPositionDefinition) 생성 폼 상태 */
  const [newPosOpen, setNewPosOpen] = useState(false)
  const [newPosTitle, setNewPosTitle] = useState('')
  const [newPosTitleEn, setNewPosTitleEn] = useState('')
  const [newPosType, setNewPosType] = useState<string>('CABINET_MINISTER')
  const [newPosRank, setNewPosRank] = useState<string>('2')
  const [newPosIsMonarchical, setNewPosIsMonarchical] = useState(false)
  const [newPosScoped, setNewPosScoped] = useState(true)
  const [newPosSaving, setNewPosSaving] = useState(false)
  /** 인라인 소속 기관·부처(AdministrationDepartment) 즉석 생성 폼 상태 */
  const [newDeptOpen, setNewDeptOpen] = useState(false)
  const [newDeptName, setNewDeptName] = useState('')
  const [newDeptNameEn, setNewDeptNameEn] = useState('')
  const [newDeptKind, setNewDeptKind] = useState<string>('MINISTRY')
  const [newDeptCategoryId, setNewDeptCategoryId] = useState<string>('')
  const [newDeptSaving, setNewDeptSaving] = useState(false)
  /** 인라인 군사 사령부·부대(MilitaryUnit) 즉석 생성 폼 상태 */
  const [newUnitOpen, setNewUnitOpen] = useState(false)
  const [newUnitName, setNewUnitName] = useState('')
  const [newUnitAbbr, setNewUnitAbbr] = useState('')
  const [newUnitType, setNewUnitType] =
    useState<MilitaryUnitType>('SUPREME_COMMAND')
  const [newUnitBranch, setNewUnitBranch] = useState<MilitaryBranch>('JOINT')
  const [newUnitSaving, setNewUnitSaving] = useState(false)
  /** 기간 — 구조화 파츠(기원전·연 단위까지). 월·일을 비우면 그만큼만 안다는 뜻 */
  const [start, setStart] = useState<PartialDateParts>(emptyPartialDateParts())
  const [end, setEnd] = useState<PartialDateParts>(emptyPartialDateParts())
  const patchStart = (patch: Partial<PartialDateParts>) => setStart((prev) => ({ ...prev, ...patch }))
  const patchEnd = (patch: Partial<PartialDateParts>) => setEnd((prev) => ({ ...prev, ...patch }))
  /** 달력 보조 모달 대상(시작/종료) — InlineDateField의 달력 버튼이 연다 */
  const [datePickerSide, setDatePickerSide] = useState<'start' | 'end' | null>(null)
  /** 재직명(왕호·교황명) — 재위일 때 */
  const [regnalName, setRegnalName] = useState('')
  /** 즉위·취임 사건 링크 — id는 저장, title은 칩 표시용 */
  const [linkedAccessionEvent, setLinkedAccessionEvent] = useState<EventPickerSelection | null>(null)
  const [accessionEventPickerOpen, setAccessionEventPickerOpen] = useState(false)
  /** 대수 — 재위·재임 공통(국가·정체 기준 통산 제N대) */
  const [ordinalNumber, setOrdinalNumber] = useState('')
  const [subTermNumber, setSubTermNumber] = useState('')
  /** 왕조 내 서수 — 재위(군주직) 수정 시에만 의미, "부르봉 왕조 N대" */
  const [dynastyOrdinal, setDynastyOrdinal] = useState('')
  const [appointmentMethod, setAppointmentMethod] = useState('')
  /** 즉위/취임 경위 상세 서사 — appointmentMethod(enum)의 상세 쌍, endReasonDetail의 시작측 대칭 */
  const [appointmentDetail, setAppointmentDetail] = useState('')
  const [endReason, setEndReason] = useState('')
  const [endReasonDetail, setEndReasonDetail] = useState('')
  const [notes, setNotes] = useState('')
  const [showOnEvents, setShowOnEvents] = useState(true)
  const cabinetId = selectedCabinetIds[0] ?? null
  const [administrationDepartmentId, setAdministrationDepartmentId] = useState<string | null>(null)
  const [chamberId, setChamberId] = useState<string | null>(null)
  const [electionCandidacyId, setElectionCandidacyId] = useState<string | null>(null)
  const [eventAttachModalOpen, setEventAttachModalOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [countryModalOpen, setCountryModalOpen] = useState(false)
  const [positionModalOpen, setPositionModalOpen] = useState(false)
  const [positionQuery, setPositionQuery] = useState('')
  const [positionGroupToggles, setPositionGroupToggles] = useState<Record<string, boolean>>({})
  const positionDropdownRef = useRef<HTMLDivElement>(null)
  const positionSearchInputRef = useRef<HTMLInputElement>(null)
  const userTouchedPositionRef = useRef(false)
  const userTouchedAppointmentRef = useRef(false)
  const userTouchedChamberRef = useRef(false)
  const [personImageError, setPersonImageError] = useState(false)

  // ── AI 재임·재위 초안 채우기 상태 ──
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwriteExisting, setAiOverwriteExisting] = useState(false)
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiDiagnostics, setAiDiagnostics] = useState<string[]>([])
  const [aiPinnedDefinition, setAiPinnedDefinition] =
    useState<PositionDefinitionLike | null>(null)
  const [aiPinnedDept, setAiPinnedDept] = useState<{
    id: string
    name: string
  } | null>(null)
  const [aiPinnedUnit, setAiPinnedUnit] = useState<{
    id: string
    name: string
  } | null>(null)
  const [aiPinnedParty, setAiPinnedParty] = useState<{
    id: string
    name: string
  } | null>(null)
  const [aiPinnedChamber, setAiPinnedChamber] = useState<{
    id: string
    name: string
  } | null>(null)
  const [aiPinnedCabinet, setAiPinnedCabinet] = useState<{
    id: string
    name: string
  } | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    affiliationTrack: TenureAffiliationTrack
    monarchicalMode: boolean
    countryId: string
    historicalCountryId: string | null
    positionDefinitionId: string | null
    aiPinnedDefinition: PositionDefinitionLike | null
    aiPinnedDept: { id: string; name: string } | null
    aiPinnedUnit: { id: string; name: string } | null
    aiPinnedParty: { id: string; name: string } | null
    aiPinnedChamber: { id: string; name: string } | null
    aiPinnedCabinet: { id: string; name: string } | null
    presetPositionType: string | null
    title: string
    titleEn: string
    manualEntryOpen: boolean
    specificTitleOpen: boolean
    rankTitle: string
    partyId: string | null
    militaryUnitId: string | null
    selectedCabinetIds: string[]
    administrationDepartmentId: string | null
    chamberId: string | null
    start: PartialDateParts
    end: PartialDateParts
    regnalName: string
    linkedAccessionEvent: EventPickerSelection | null
    ordinalNumber: string
    subTermNumber: string
    dynastyOrdinal: string
    appointmentMethod: string
    appointmentDetail: string
    endReason: string
    endReasonDetail: string
    notes: string
    userTouchedPosition: boolean
    userTouchedAppointment: boolean
    userTouchedChamber: boolean
  } | null>(null)

  useEffect(() => {
    if (!positionModalOpen) {
      setPositionQuery('')
      setPositionGroupToggles({})
      return
    }
    const timer = window.setTimeout(() => {
      positionSearchInputRef.current?.focus({ preventScroll: true })
    }, 0)
    const handlePointerDown = (event: MouseEvent) => {
      if (
        positionDropdownRef.current &&
        !positionDropdownRef.current.contains(event.target as Node)
      ) {
        setPositionModalOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', handlePointerDown)
    }
  }, [positionModalOpen])

  const { data: countries = [] } = useCountries()
  // 현대 국가 소속 역사국가 목록 + 보수적 해제 정책(재위 패널과 동일 정책, 공용 훅)
  const { historicalCountries } = useHistoricalCountryScope({
    open,
    countryId,
    historicalCountryId,
    onClearHistoricalCountry: () => setHistoricalCountryId(null),
  })
  // 현대 국가를 선택하지 않아도 역사적 국가를 직접 고를 수 있도록 전체 목록도 확보한다.
  const { data: allHistoricalCountries = [] } = useHistoricalCountries()

  const allHistoricalById = useMemo(() => {
    const map = new Map<string, any>()
    for (const item of allHistoricalCountries as any[]) {
      if (item?.id) map.set(item.id, item)
    }
    return map
  }, [allHistoricalCountries])

  const modernCountryOptions = useMemo(
    () =>
      (countries as any[]).map((c: any) => ({
        id: c.id,
        name: c.name ?? c.localName ?? c.id,
        enName: c.enName ?? null,
        localName: c.localName ?? null,
        isoCode: c.isoCode ?? null,
        continentId: c.continentId ?? null,
        flagEmoji: c.flagEmoji ?? null,
        capital: c.capital ?? null,
        population: c.population != null ? String(c.population) : null,
        areaSqKm: c.areaSqKm ?? null,
      })),
    [countries],
  )

  // 통합 CountryPicker의 '역사적 국가' 탭에 넘길 전체 역사국가 옵션.
  const historicalCountryOptions = useMemo(() => {
    const source =
      (allHistoricalCountries as any[]).length > 0
        ? (allHistoricalCountries as any[])
        : (historicalCountries as any[])
    return source.map((historical: any) => {
      const full = allHistoricalById.get(historical.id) ?? historical
      return {
        id: historical.id,
        name: historical.name ?? full?.name ?? historical.id,
        enName: full?.enName ?? historical.enName ?? null,
        localName: full?.localName ?? historical.localName ?? null,
        continentId: full?.continentId ?? historical.continentId ?? null,
        startEra: full?.startEra ?? historical.startEra ?? null,
        startYear: full?.startYear ?? historical.startYear ?? null,
        endEra: full?.endEra ?? historical.endEra ?? null,
        endYear: full?.endYear ?? historical.endYear ?? null,
        stateType: full?.stateType ?? historical.stateType ?? null,
      }
    })
  }, [allHistoricalCountries, historicalCountries, allHistoricalById])

  // F33 소프트 경고 — 선택된 역사국가의 존속기간과 취임 연도를 대조.
  // 존속기간은 구조화(startEra/Year)로 100% 채워져 있는 allHistoricalCountries가 진실이라
  // 여기서 조회한다. 기간도 구조화 파츠(BC 지원)라 BC 국가·BC 취임도 대조한다. 저장은 막지 않는다.
  const lifespanWarning = useMemo(() => {
    if (!historicalCountryId) return null
    const selected = (allHistoricalCountries as Array<{
      id: string
      startEra?: string | null
      startYear?: number | null
      endEra?: string | null
      endYear?: number | null
    }>).find((historical) => historical.id === historicalCountryId)
    if (!selected) return null
    const startInfo = partialPartsToDateInfo(start)
    const signedYear = startInfo ? (startInfo.era === 'BC' ? -startInfo.year : startInfo.year) : null
    return describeLifespanMismatch(selected, signedYear, { recordSupportsBc: true })
  }, [historicalCountryId, allHistoricalCountries, start])

  /**
   * 직책 피커 데이터 — 정의(적용 범위 하드컷 통과분) + 이 국가에서의 사용 실적 + 자유입력 직책명.
   * 국가를 아직 고르지 않았으면 서버가 전량 반환한다(조용히 좁히지 않는다).
   * 쿼리키는 ['position-definitions', …] 프리픽스로 통일해 정의를 새로 만들었을 때
   * 한 번의 무효화로 재임·재위·관리 화면이 함께 갱신되게 한다.
   */
  const { data: pickerData } = useQuery({
    queryKey: [
      'position-definitions',
      'picker',
      countryId,
      historicalCountryId,
      // 현재 선택된 정의는 스코프 하드컷을 관통시킨다 — 편집 중 목록에서 빠져 연결이 유실되는 것 방지
      positionDefinitionId,
    ],
    queryFn: () =>
      personCareerApi.getPositionDefinitionsForPicker({
        countryId: countryId || undefined,
        historicalCountryId: historicalCountryId || undefined,
        includeId: positionDefinitionId,
      }),
    enabled: open,
    // 직책을 고르면 쿼리키(positionDefinitionId)가 바뀐다 — 이전 결과를 유지하지 않으면
    // 재조회 동안 목록이 빈 배열이 되어 positionType이 잠깐 'OTHER'로 떨어진다(그 창에 저장하면 오염).
    placeholderData: (previous) => previous,
  })
  const positionDefinitions = pickerData?.definitions ?? []
  const recentTitles = pickerData?.recentTitles ?? []

  const { data: cabinets = [] } = useQuery({
    queryKey: ['cabinets-by-country', countryId, historicalCountryId],
    queryFn: () =>
      personCareerApi.getCabinets({
        countryId: countryId || undefined,
        historicalCountryId: historicalCountryId || undefined,
      }),
    enabled: open && (!!countryId || !!historicalCountryId),
  })

  const cabinetOptions: SelectOption<string>[] = useMemo(() => {
    return (cabinets as CabinetListItem[]).map((cabinetItem) => {
      const head = cabinetItem.headTenure
      if (!head) {
        const startYear = cabinetItem.startDate
          ? parseIsoDateParts(cabinetItem.startDate)?.year ?? ''
          : ''
        const endYear = cabinetItem.endDate
          ? parseIsoDateParts(cabinetItem.endDate)?.year ?? ''
          : '현재'
        const range = startYear && endYear ? ` (${startYear}~${endYear})` : ''
        return {
          value: cabinetItem.id,
          label: `${cabinetItem.name || '집단지도 · 과도정부'}${range}`,
        }
      }
      const personName = head?.person?.name ?? head?.person?.surname ?? '이름 없음'
      const posTitle =
        cabinetItem.name?.trim() ||
        head?.title ||
        head?.positionDefinition?.title ||
        '행정부'
      // 연도는 문자열에서 직접 추출(TZ 안전) — getFullYear()는 UTC 서쪽 타임존에서 1월 1일 시작 임기를 전년도로 보여준다
      const effectiveStart = cabinetItem.startDate ?? head?.startDate
      const effectiveEnd = cabinetItem.endDate ?? head?.endDate
      const headStartYear = effectiveStart
        ? parseIsoDateParts(effectiveStart)?.year ?? ''
        : ''
      const headEndYear = effectiveEnd
        ? parseIsoDateParts(effectiveEnd)?.year ?? ''
        : '현재'
      const range = headStartYear && headEndYear ? ` (${headStartYear}~${headEndYear})` : ''
      return {
        value: cabinetItem.id,
        label: `${personName} - ${posTitle}${range}`,
      }
    })
  }, [cabinets])

  const effectiveCabinetOptions: SelectOption<string>[] = useMemo(() => {
    if (
      aiPinnedCabinet?.id &&
      !cabinetOptions.some((opt) => opt.value === aiPinnedCabinet.id)
    ) {
      return [
        ...cabinetOptions,
        { value: aiPinnedCabinet.id, label: aiPinnedCabinet.name },
      ]
    }
    return cabinetOptions
  }, [cabinetOptions, aiPinnedCabinet])

  const { data: personDetail } = useQuery({
    queryKey: personKeys.detailFull(personId),
    queryFn: () => getPersonDetailById(personId),
    enabled: open && !!personId,
  })

  const {
    data: personTenures = [],
    isLoading: loadingTenures,
  } = useQuery({
    queryKey: ['person-tenures', personId],
    queryFn: () => personCareerApi.getTenuresByPersonId(personId),
    enabled: open && !!personId && !!tenureId,
  })

  const editingTenure: EditingTenureRecord | null = tenureId
    ? ((personTenures as EditingTenureRecord[]).find(
        (tenureItem) => tenureItem.id === tenureId,
      ) ?? null)
    : null

  const { data: departments = [] } = useQuery({
    queryKey: [
      'administration-departments',
      historicalCountryId ? 'by-historical-country' : 'by-country',
      historicalCountryId || countryId,
    ],
    queryFn: () =>
      historicalCountryId
        ? administrationDepartmentApi.getByHistoricalCountryId(historicalCountryId)
        : administrationDepartmentApi.getByCountryId(countryId),
    enabled: open && (!!countryId || !!historicalCountryId),
  })

  const { data: departmentCategories = [] } = useQuery({
    queryKey: ['administration-department-categories'],
    queryFn: () =>
      typeof administrationDepartmentApi.getCategories === 'function'
        ? administrationDepartmentApi.getCategories()
        : Promise.resolve([]),
    enabled: open && newDeptOpen,
    staleTime: 5 * 60 * 1000,
  })

  const { data: militaryUnits = [] } = useQuery({
    queryKey: [
      'military-units',
      historicalCountryId ? 'by-historical-country' : 'by-country',
      historicalCountryId || countryId,
    ],
    queryFn: () =>
      historicalCountryId
        ? militaryUnitApi.getByHistoricalCountryId(historicalCountryId)
        : militaryUnitApi.getByCountryId(countryId),
    enabled: open && (!!countryId || !!historicalCountryId),
  })

  const { data: politicalParties = [] } = useQuery({
    queryKey: ['political-parties', countryId, historicalCountryId],
    queryFn: () =>
      getPoliticalParties({
        countryId: countryId || undefined,
        historicalCountryId: historicalCountryId || undefined,
      }),
    enabled: open && (!!countryId || !!historicalCountryId),
  })

  const { data: politicalSystems = [] } = usePoliticalSystems(
    open && (countryId || historicalCountryId)
      ? {
          countryId: countryId || undefined,
          historicalCountryId: historicalCountryId || undefined,
        }
      : {},
  )

  const activePoliticalSystem = useMemo(
    () =>
      findPoliticalSystemAtDate(politicalSystems, {
        countryId: countryId || null,
        historicalCountryId: historicalCountryId || null,
        era: start.era,
        year: start.year.trim() ? Number(start.year) : null,
        month: start.month.trim() ? Number(start.month) : null,
        day: start.day.trim() ? Number(start.day) : null,
        fallbackToCurrent: !start.year.trim(),
      }),
    [politicalSystems, countryId, historicalCountryId, start],
  )

  const chamberScope = useMemo(
    () => ({
      countryId: historicalCountryId ? null : (countryId || null),
      historicalCountryId: historicalCountryId || null,
    }),
    [countryId, historicalCountryId],
  )
  const { data: chambers = [] } = useQuery({
    queryKey: chamberKeys.list(chamberScope),
    queryFn: () => chamberApi.list(chamberScope),
    enabled: open && Boolean(chamberScope.countryId || chamberScope.historicalCountryId),
    staleTime: 60_000,
  })

  const { data: candidacyOptionsRaw = [] } = useQuery<ElectionCandidacyOptionForTenure[]>({
    queryKey: ['tenure-election-candidacy-options', personId],
    queryFn: () =>
      typeof personCareerApi.getElectionCandidacyOptionsForTenure === 'function'
        ? personCareerApi.getElectionCandidacyOptionsForTenure(personId)
        : Promise.resolve([]),
    enabled: open && Boolean(personId),
    staleTime: 30_000,
  })

  const chamberOptions: CustomDropboxOption[] = useMemo(() => {
    const activeIds = new Set(
      [activePoliticalSystem?.lowerChamberId, activePoliticalSystem?.upperChamberId].filter(
        (id): id is string => Boolean(id),
      ),
    )
    const sorted = [...chambers].sort((left, right) => {
      const leftActive = activeIds.has(left.id) ? 0 : 1
      const rightActive = activeIds.has(right.id) ? 0 : 1
      if (leftActive !== rightActive) return leftActive - rightActive
      return left.name.localeCompare(right.name, 'ko')
    })
    const opts: CustomDropboxOption[] = sorted.map((ch) => ({
      value: ch.id,
      label: chamberLabel(ch),
      description: `${labelChamberRole(ch.role)}${activeIds.has(ch.id) ? ' · 당시 정체 활성 의회' : ''}`,
    }))
    const pinned = editingTenure?.chamber
    if (pinned?.id && !opts.some((o) => o.value === pinned.id)) {
      opts.push({
        value: pinned.id,
        label: pinned.localName ? `${pinned.name} (${pinned.localName})` : pinned.name,
      })
    }
    if (
      aiPinnedChamber?.id &&
      !opts.some((o) => o.value === aiPinnedChamber.id)
    ) {
      opts.push({
        value: aiPinnedChamber.id,
        label: aiPinnedChamber.name,
      })
    }
    return opts
  }, [chambers, activePoliticalSystem, editingTenure, aiPinnedChamber])

  const electionCandidacyOptions: CustomDropboxOption[] = useMemo(() => {
    return candidacyOptionsRaw
      .filter((opt) => {
        if (opt.id === electionCandidacyId) return true
        // 이미 다른 재임에 연결된 후보는 제외 (수정 중인 본인 재임은 허용)
        if (opt.resultingTenure && opt.resultingTenure.id !== tenureId) {
          return false
        }
        return true
      })
      .map((opt) => {
        const yearStr = opt.election.pollDate ? opt.election.pollDate.slice(0, 4) : ''
        const electedTag = opt.result?.elected ? '당선' : '출마'
        const partyText = opt.party?.shortName || opt.party?.name || '무소속'
        const districtText = opt.electoralDistrict?.name
          ? ` · ${opt.electoralDistrict.name}`
          : ''
        const typeLabel =
          typeof labelElectionType === 'function'
            ? labelElectionType(opt.election.electionType)
            : opt.election.electionType
        return {
          value: opt.id,
          label: `${yearStr ? `[${yearStr}] ` : ''}${opt.election.name} (${electedTag})`,
          description: `${typeLabel} · ${partyText}${districtText}`,
        }
      })
  }, [candidacyOptionsRaw, electionCandidacyId, tenureId])

  const departmentOptions: SelectOption<string>[] = useMemo(() => {
    const formatDeptLabel = (dept: {
      name: string
      abbreviation?: string | null
      historicalCountry?: { id: string; name: string } | null
    }) => {
      const base = dept.abbreviation?.trim()
        ? `${dept.name} (${dept.abbreviation.trim()})`
        : dept.name
      return !historicalCountryId && dept.historicalCountry?.name
        ? `${base} [${dept.historicalCountry.name}]`
        : base
    }
    const opts = (
      departments as Array<{
        id: string
        name: string
        kind?: string | null
        abbreviation?: string | null
        historicalCountryId?: string | null
        historicalCountry?: { id: string; name: string } | null
      }>
    )
      .filter((dept) => dept.kind !== 'MILITARY_COMMAND')
      .filter((dept) =>
        historicalCountryId
          ? !dept.historicalCountryId ||
            dept.historicalCountryId === historicalCountryId
          : true,
      )
      .map((dept) => ({
        value: dept.id,
        label: formatDeptLabel(dept),
      }))
    const pinnedDept = editingTenure?.administrationDepartment
    if (pinnedDept?.id && !opts.some((opt) => opt.value === pinnedDept.id)) {
      opts.push({
        value: pinnedDept.id,
        label: formatDeptLabel(pinnedDept),
      })
    }
    if (
      aiPinnedDept?.id &&
      !opts.some((opt) => opt.value === aiPinnedDept.id)
    ) {
      opts.push({
        value: aiPinnedDept.id,
        label: aiPinnedDept.name,
      })
    }
    return opts
  }, [departments, editingTenure, historicalCountryId, aiPinnedDept])

  const militaryUnitOptions: CustomDropboxOption[] = useMemo(() => {
    const formatUnitOption = (unitItem: {
      id: string
      name: string
      abbreviation?: string | null
      unitType?: string | null
      branch?: string | null
      historicalCountry?: { id: string; name: string } | null
    }): CustomDropboxOption => {
      const baseName = unitItem.abbreviation?.trim()
        ? `${unitItem.name} (${unitItem.abbreviation.trim()})`
        : unitItem.name
      const scopedLabel =
        !historicalCountryId && unitItem.historicalCountry?.name
          ? `${baseName} [${unitItem.historicalCountry.name}]`
          : baseName
      const typeLabel = unitItem.unitType
        ? MILITARY_UNIT_TYPE_LABELS[unitItem.unitType] ?? unitItem.unitType
        : ''
      return {
        value: unitItem.id,
        label: scopedLabel,
        description: typeLabel || undefined,
      }
    }
    const unitOpts = (
      militaryUnits as Array<{
        id: string
        name: string
        abbreviation?: string | null
        unitType?: string | null
        branch?: string | null
        historicalCountryId?: string | null
        historicalCountry?: { id: string; name: string } | null
      }>
    )
      .filter((unitItem) =>
        historicalCountryId
          ? !unitItem.historicalCountryId ||
            unitItem.historicalCountryId === historicalCountryId
          : true,
      )
      .map(formatUnitOption)
    const pinnedUnit = editingTenure?.militaryUnit
    if (pinnedUnit?.id && !unitOpts.some((option) => option.value === pinnedUnit.id)) {
      unitOpts.push(formatUnitOption(pinnedUnit))
    } else if (
      initialMilitaryUnitId &&
      initialMilitaryUnitName &&
      !unitOpts.some((option) => option.value === initialMilitaryUnitId)
    ) {
      unitOpts.push({
        value: initialMilitaryUnitId,
        label: initialMilitaryUnitName,
      })
    }
    if (
      aiPinnedUnit?.id &&
      !unitOpts.some((option) => option.value === aiPinnedUnit.id)
    ) {
      unitOpts.push({
        value: aiPinnedUnit.id,
        label: aiPinnedUnit.name,
      })
    }
    return unitOpts
  }, [
    militaryUnits,
    editingTenure,
    historicalCountryId,
    initialMilitaryUnitId,
    initialMilitaryUnitName,
    aiPinnedUnit,
  ])

  const politicalPartyOptions: CustomDropboxOption[] = useMemo(() => {
    const partyOpts: CustomDropboxOption[] = politicalParties.map((partyItem) => ({
      value: partyItem.id,
      label:
        partyItem.shortName && partyItem.shortName !== partyItem.name
          ? `${partyItem.name} (${partyItem.shortName})`
          : partyItem.name,
    }))
    const pinnedParty = editingTenure?.party
    if (pinnedParty?.id && !partyOpts.some((option) => option.value === pinnedParty.id)) {
      partyOpts.push({
        value: pinnedParty.id,
        label:
          pinnedParty.shortName && pinnedParty.shortName !== pinnedParty.name
            ? `${pinnedParty.name} (${pinnedParty.shortName})`
            : pinnedParty.name,
      })
    }
    if (
      aiPinnedParty?.id &&
      !partyOpts.some((option) => option.value === aiPinnedParty.id)
    ) {
      partyOpts.push({
        value: aiPinnedParty.id,
        label: aiPinnedParty.name,
      })
    }
    return partyOpts
  }, [politicalParties, editingTenure, aiPinnedParty])

  /** 재위로 연 경우(재위 추가·재위 수정) — 피커를 군주 칭호 우선으로 */
  const reignEntry = isEdit ? (editingTenure as any)?.isMonarchical === true : monarchicalMode

  /**
   * 수정 중인 재임이 참조하는 정의 — 서버 목록에서 빠져도(국가 스코프·군주 제외·각료 필터)
   * 옵션 pool에 되살린다. 빠진 채로 두면 selectedDef가 null이 되어 라벨이 `기타: X`로
   * 강등되고, 그대로 저장하면 positionDefinitionId가 소리 없이 유실된다.
   * findTenuresByPersonId가 positionDefinition 객체를 통째로 내려주므로 추가 조회는 없다.
   */
  const pinnedDefinition: PositionDefinitionLike | null =
    editingTenure?.positionDefinition ?? aiPinnedDefinition ?? null

  const definitionPool = useMemo(() => {
    const pool = [...(positionDefinitions as PositionDefinitionLike[])]
    const extras: Array<PositionDefinitionLike | null | undefined> = [
      pinnedDefinition,
      activePoliticalSystem?.headOfStatePosition
        ? {
            id: activePoliticalSystem.headOfStatePosition.id,
            title: activePoliticalSystem.headOfStatePosition.title,
            positionType: activePoliticalSystem.headOfStatePosition.positionType,
            isMonarchical:
              activePoliticalSystem.headOfStatePosition.isMonarchical ?? false,
            isGeneric: false,
          }
        : null,
      activePoliticalSystem?.headOfGovernmentPosition
        ? {
            id: activePoliticalSystem.headOfGovernmentPosition.id,
            title: activePoliticalSystem.headOfGovernmentPosition.title,
            positionType:
              activePoliticalSystem.headOfGovernmentPosition.positionType,
            isMonarchical:
              activePoliticalSystem.headOfGovernmentPosition.isMonarchical ??
              false,
            isGeneric: false,
          }
        : null,
    ]
    for (const extra of extras) {
      if (extra?.id && !pool.some((def) => def.id === extra.id)) {
        pool.push(extra)
      }
    }
    return pool
  }, [positionDefinitions, pinnedDefinition, activePoliticalSystem])

  const selectedDef = positionDefinitionId
    ? definitionPool.find((def) => def.id === positionDefinitionId)
    : null
  /** 일반 정의(종류만)를 골랐나 — 구체 직함 입력이 필수다 */
  const selectedIsGeneric = selectedDef?.isGeneric === true
  const positionType =
    selectedDef?.positionType ?? presetPositionType ?? editingTenure?.positionType ?? 'OTHER'

  /** 이 기록이 재위인가 — 고른 직위 정의가 군주직이면. 정의를 아직 안 골랐으면 진입 맥락을 따른다 */
  const isReign = selectedDef ? selectedDef.isMonarchical === true : reignEntry
  /** 국가가 필수인가 — 재위(교황 등 국가 밖 군주)·전역 지면은 선택 */
  const countryRequired = !isReign && !countryOptional

  /** 수반 계열 직책 — 자신이 행정부의 수장이므로 소속 행정부(cabinetId) 동시 지정 시 백엔드가 400으로 거부 */
  const isHeadPositionType =
    positionType === 'HEAD_OF_STATE' || positionType === 'HEAD_OF_GOVERNMENT'

  /**
   * 각료 추가로 열렸을 때는 각료/차관/기타만 표시하고,
   * 일반 수반·관직 등록에서는 국가원수(대통령·국왕·황제·천황·술탄·국가주석 등)와
   * 정부수반·관직을 나누지 않고 한 피커에 통합 노출한다.
   */
  const isMinisterFlowForFilter = !tenureId && initialCabinetId != null
  /**
   * '군주 등록'으로 연 피커인가 — 진입 맥락으로만 정한다(직책을 고를 때마다 바뀌는 monarchicalMode를
   * 쓰면 쇼군 하나 골랐다고 목록이 장관까지 든 통합 피커로 뒤집힌다). 수정은 그 기록이 재위였는지로.
   */
  const reignPickerEntry = isEdit
    ? (editingTenure as any)?.isMonarchical === true
    : defaultMonarchical && !isMinisterFlowForFilter
  const positionTitleOptions: SelectOption<string>[] = useMemo(
    () =>
      reignPickerEntry
        ? // 군주 등록 — 군주 칭호(위계순)·작위·꼭대기 자리만. 장관·외교관 등 공직은 넣지 않는다.
          [
            ...buildReignPositionOptions({
              definitions: positionDefinitions as PositionDefinitionLike[],
              pinnedDefinition,
            }),
            { value: OTHER_POSITION_VALUE, label: '기타 (직접 입력)' },
          ]
        : buildPositionOptions({
            definitions: positionDefinitions as PositionDefinitionLike[],
            isMinisterFlow: isMinisterFlowForFilter,
            builtins: BUILTIN_POSITIONS,
            pinnedDefinition,
            recentTitles,
            otherValue: OTHER_POSITION_VALUE,
          }),
    [
      reignPickerEntry,
      positionDefinitions,
      isMinisterFlowForFilter,
      pinnedDefinition,
      recentTitles,
    ],
  )

  /**
   * 피커에서 체크가 찍힐 값 — 정의 → 자유입력 실적 → 내장 직책 → 기타 순으로 되짚는다.
   * 자유입력 실적을 먼저 보는 이유: 그 항목들도 presetPositionType을 세우기 때문에,
   * 내장 직책을 먼저 보면 유형만 같고 표기가 다른 항목에 체크가 잘못 찍힌다.
   */
  const selectedPositionValue = useMemo(() => {
    if (positionDefinitionId) return positionDefinitionId
    const trimmedTitle = title.trim()
    const matchedRecent = trimmedTitle
      ? (recentTitles.find(
          (row) => row.title === trimmedTitle && row.positionType === presetPositionType,
        ) ?? recentTitles.find((row) => row.title === trimmedTitle))
      : undefined
    if (matchedRecent) {
      return recentTitleValue(matchedRecent.title, matchedRecent.positionType)
    }
    if (presetPositionType) {
      const builtin = BUILTIN_POSITIONS.find(
        (candidate) => candidate.positionType === presetPositionType,
      )
      if (builtin) return builtin.value
    }
    return OTHER_POSITION_VALUE
  }, [positionDefinitionId, title, recentTitles, presetPositionType])

  const positionTitleLabel =
    positionDefinitionId == null
      ? presetPositionType
        ? title.trim() || '직책 선택'
        : title.trim()
          ? `기타: ${title}`
          : '직책 선택'
      : (selectedDef?.title ?? selectedDef?.name ?? (title || '직책 선택'))

  const collapsedPositionGroups = reignPickerEntry
    ? DEFAULT_COLLAPSED_REIGN_GROUPS
    : DEFAULT_COLLAPSED_POSITION_GROUPS

  const filteredPositionOptions = useMemo(() => {
    if (!positionQuery.trim()) return positionTitleOptions
    const folded = foldForPositionSearch(positionQuery.trim())
    return positionTitleOptions.filter(
      (opt) =>
        foldForPositionSearch(opt.label).includes(folded) ||
        (opt.description ? foldForPositionSearch(opt.description).includes(folded) : false),
    )
  }, [positionTitleOptions, positionQuery])

  const positionGroupCounts = useMemo(() => {
    const counts = new Map<string, number>()
    filteredPositionOptions.forEach((opt) => {
      if (opt.group) counts.set(opt.group, (counts.get(opt.group) ?? 0) + 1)
    })
    return counts
  }, [filteredPositionOptions])

  const positionGroupsWithSelection = useMemo(() => {
    const found = new Set<string>()
    positionTitleOptions.forEach((opt) => {
      if (opt.group && opt.value === selectedPositionValue) found.add(opt.group)
    })
    return found
  }, [positionTitleOptions, selectedPositionValue])

  const isPositionGroupExpandedByState = (group: string): boolean => {
    const toggled = positionGroupToggles[group]
    if (toggled !== undefined) return toggled
    if (positionGroupsWithSelection.has(group)) return true
    return !(collapsedPositionGroups ?? []).includes(group)
  }

  const isPositionGroupExpanded = (group: string): boolean =>
    positionQuery.trim() ? true : isPositionGroupExpandedByState(group)

  const openNewPositionCreator = (preset?: {
    title?: string
    titleEn?: string
    positionType?: string
    rank?: number | null
    isMonarchical?: boolean
  }) => {
    const fallbackType =
      preset?.positionType ??
      selectedDef?.positionType ??
      (affiliationTrack === 'MILITARY'
        ? 'MILITARY_COMMANDER'
        : isMinisterFlowForFilter
          ? 'CABINET_MINISTER'
          : reignPickerEntry
            ? 'HEAD_OF_STATE'
            : 'CABINET_MINISTER')
    const defaultRank =
      preset?.rank != null && preset.rank > 0 && preset.rank < 999
        ? preset.rank
        : (DEFAULT_RANK_BY_POSITION_TYPE[fallbackType] ?? 3)
    setNewPosTitle(preset?.title ?? '')
    setNewPosTitleEn(preset?.titleEn ?? '')
    setNewPosType(fallbackType)
    setNewPosRank(String(defaultRank))
    setNewPosIsMonarchical(Boolean(preset?.isMonarchical ?? reignPickerEntry))
    setNewPosScoped(Boolean(countryId || historicalCountryId))
    setNewPosOpen(true)
    setManualEntryOpen(false)
    setLocalTitleOpen(false)
    setPositionModalOpen(false)
  }

  const handleCreateInlinePositionDefinition = async () => {
    const trimmedTitle = newPosTitle.trim()
    if (!trimmedTitle) {
      notify.error('새 직책의 한글 명칭을 입력해 주세요.')
      return
    }
    if (newPosScoped && !countryId && !historicalCountryId) {
      notify.error('이 국가 전용 직책으로 등록하려면 먼저 국가를 선택해 주세요.')
      return
    }
    const parsedRank = parseInt(newPosRank, 10)
    const effectiveRank =
      Number.isFinite(parsedRank) && parsedRank >= 1 && parsedRank < 999
        ? parsedRank
        : (DEFAULT_RANK_BY_POSITION_TYPE[newPosType] ?? 3)

    // 이미 현재 국가 풀에 동일한 명칭·유형의 정식 정의가 있으면 재사용
    const existing = definitionPool.find(
      (candidate) =>
        !candidate.isGeneric &&
        (candidate.title ?? candidate.name ?? '').trim() === trimmedTitle &&
        (!candidate.positionType || candidate.positionType === newPosType),
    )
    if (existing) {
      setPositionDefinitionId(existing.id)
      setTitle('')
      setTitleEn(existing.titleEn ?? '')
      setPresetPositionType(null)
      setNewPosOpen(false)
      notify.success(`이미 등록된 「${trimmedTitle}」 직책을 선택했습니다.`)
      return
    }

    const selectedDeptObj = administrationDepartmentId
      ? (
          departments as Array<{
            id: string
            categoryId?: string | null
          }>
        ).find((deptItem) => deptItem.id === administrationDepartmentId)
      : undefined

    setNewPosSaving(true)
    try {
      const created = (await personCareerApi.createPositionDefinition({
        title: trimmedTitle,
        titleEn: newPosTitleEn.trim() || null,
        positionType: newPosType,
        rank: effectiveRank,
        isMonarchical: newPosIsMonarchical,
        administrationDepartmentId: administrationDepartmentId || null,
        categoryId: selectedDeptObj?.categoryId ?? selectedDef?.categoryId ?? null,
      })) as { id?: string } | null

      if (!created?.id) {
        throw new Error('직책 정의를 생성하지 못했습니다.')
      }

      if (newPosScoped && (countryId || historicalCountryId)) {
        try {
          await personCareerApi.addPositionDefinitionScope(created.id, {
            countryId: countryId || null,
            historicalCountryId: historicalCountryId || null,
            note: `${trimmedTitle} (국가 직위 등록)`,
          })
        } catch {
          try {
            await personCareerApi.deletePositionDefinition(created.id)
          } catch {
            // ignore cleanup error
          }
          throw new Error('국가 전용 범위를 연결하지 못했습니다.')
        }
      }

      await queryClient.invalidateQueries({ queryKey: ['position-definitions'] })
      setMonarchicalMode(newPosIsMonarchical)
      setPositionDefinitionId(created.id)
      setTitle('')
      setTitleEn(newPosTitleEn.trim())
      setPresetPositionType(null)
      setNewPosOpen(false)
      setManualEntryOpen(false)
      notify.success(
        `새 직책 「${trimmedTitle}」(서열 ${effectiveRank})을(를) 등록하고 선택했습니다.`,
      )
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : ''
      notify.error(errMessage || '직책 등록에 실패했습니다.')
    } finally {
      setNewPosSaving(false)
    }
  }

  const handleCreateInlineDepartment = async () => {
    const trimmedName = newDeptName.trim()
    if (!trimmedName) {
      notify.error('기관·부처명을 입력해 주세요.')
      return
    }
    if (!countryId && !historicalCountryId) {
      notify.error('국가를 먼저 선택해 주세요.')
      return
    }
    setNewDeptSaving(true)
    try {
      const created = await administrationDepartmentApi.create({
        countryId: countryId || undefined,
        historicalCountryId: historicalCountryId || undefined,
        name: trimmedName,
        nameEn: newDeptNameEn.trim() || undefined,
        kind: (newDeptKind ||
          'MINISTRY') as Parameters<typeof administrationDepartmentApi.create>[0]['kind'],
        categoryId: newDeptCategoryId || null,
      })
      await queryClient.invalidateQueries({ queryKey: ['administration-departments'] })
      setAdministrationDepartmentId(created.id)
      setNewDeptName('')
      setNewDeptNameEn('')
      setNewDeptOpen(false)
      notify.success(`「${trimmedName}」 기관·부처를 생성하고 선택했습니다.`)
    } catch (err: unknown) {
      const responseMsg = (
        err as { response?: { data?: { message?: string } }; message?: string }
      )?.response?.data?.message
      const fallbackMsg = err instanceof Error ? err.message : ''
      notify.error(responseMsg || fallbackMsg || '기관·부처 생성에 실패했습니다.')
    } finally {
      setNewDeptSaving(false)
    }
  }

  const handleCreateInlineMilitaryUnit = async () => {
    const trimmedName = newUnitName.trim()
    if (!trimmedName) {
      notify.error('사령부·부대명을 입력해 주세요.')
      return
    }
    if (!countryId && !historicalCountryId) {
      notify.error('국가를 먼저 선택해 주세요.')
      return
    }
    setNewUnitSaving(true)
    try {
      const createdUnit = await militaryUnitApi.create({
        countryId: countryId || undefined,
        historicalCountryId: historicalCountryId || undefined,
        name: trimmedName,
        abbreviation: newUnitAbbr.trim() || undefined,
        unitType: newUnitType,
        branch: newUnitBranch,
      })
      await queryClient.invalidateQueries({ queryKey: ['military-units'] })
      setMilitaryUnitId(createdUnit.id)
      setNewUnitName('')
      setNewUnitAbbr('')
      setNewUnitOpen(false)
      notify.success(`「${trimmedName}」 사령부·부대를 생성하고 선택했습니다.`)
    } catch (err: unknown) {
      const responseMsg = (
        err as { response?: { data?: { message?: string } }; message?: string }
      )?.response?.data?.message
      const fallbackMsg = err instanceof Error ? err.message : ''
      notify.error(responseMsg || fallbackMsg || '사령부·부대 생성에 실패했습니다.')
    } finally {
      setNewUnitSaving(false)
    }
  }

  const handleTrackChange = (nextTrack: TenureAffiliationTrack) => {
    setAffiliationTrack(nextTrack)
    setNewDeptOpen(false)
    setNewUnitOpen(false)
    setNewPosOpen(false)
    if (nextTrack === 'MILITARY') {
      setMonarchicalMode(false)
      setAdministrationDepartmentId(null)
      if (selectedDef && selectedDef.positionType !== 'MILITARY_COMMANDER') {
        setPositionDefinitionId(null)
      }
      if (!positionDefinitionId || selectedDef?.positionType !== 'MILITARY_COMMANDER') {
        setPresetPositionType('MILITARY_COMMANDER')
      }
      return
    }
    if (nextTrack === 'DEPARTMENT') {
      setMonarchicalMode(false)
      setMilitaryUnitId(null)
      if (
        selectedDef?.isMonarchical ||
        (!userTouchedPositionRef.current &&
          (selectedDef?.positionType === 'HEAD_OF_STATE' ||
            selectedDef?.positionType === 'HEAD_OF_GOVERNMENT'))
      ) {
        setPositionDefinitionId(null)
      }
      if (presetPositionType === 'MILITARY_COMMANDER') {
        setPresetPositionType('CABINET_MINISTER')
      }
      return
    }
    if (nextTrack === 'HEAD') {
      setAdministrationDepartmentId(null)
      setMilitaryUnitId(null)
      if (presetPositionType === 'MILITARY_COMMANDER') {
        setPresetPositionType(null)
      }
      return
    }
    setMonarchicalMode(false)
    setMilitaryUnitId(null)
    if (
      selectedDef?.isMonarchical ||
      (!userTouchedPositionRef.current &&
        (selectedDef?.positionType === 'HEAD_OF_STATE' ||
          selectedDef?.positionType === 'HEAD_OF_GOVERNMENT'))
    ) {
      setPositionDefinitionId(null)
    }
  }

  const applyDepartmentRolePreset = (presetItem: {
    label: string
    positionType: string
    suffix: string
  }) => {
    const selectedDeptObj = administrationDepartmentId
      ? (departments as Array<{ id: string; name: string }>).find(
          (deptItem) => deptItem.id === administrationDepartmentId,
        )
      : undefined
    const composedCandidates = selectedDeptObj
      ? [
          `${selectedDeptObj.name} ${presetItem.suffix}`,
          `${selectedDeptObj.name}${presetItem.suffix}`,
          selectedDeptObj.name.replace(/(부|성|처|청)$/, '') + presetItem.suffix,
        ]
      : [presetItem.suffix]
    const matchedCatalog = definitionPool.find(
      (candidate) =>
        !candidate.isGeneric &&
        composedCandidates.some(
          (composedText) => (candidate.title ?? '').trim() === composedText.trim(),
        ),
    )
    setMonarchicalMode(false)
    if (matchedCatalog) {
      setPositionDefinitionId(matchedCatalog.id)
      setTitle('')
      setTitleEn(matchedCatalog.titleEn ?? '')
      setPresetPositionType(null)
      setManualEntryOpen(false)
      return
    }
    setPositionDefinitionId(null)
    setPresetPositionType(presetItem.positionType)
    setTitle(
      selectedDeptObj ? `${selectedDeptObj.name} ${presetItem.suffix}` : presetItem.suffix,
    )
    setManualEntryOpen(true)
  }

  const applyMilitaryRolePreset = (roleLabel: string) => {
    const selectedUnitObj = militaryUnitId
      ? (militaryUnits as Array<{ id: string; name: string }>).find(
          (unitItem) => unitItem.id === militaryUnitId,
        ) ??
        (editingTenure?.militaryUnit?.id === militaryUnitId
          ? editingTenure.militaryUnit
          : undefined)
      : undefined
    setMonarchicalMode(false)
    setPositionDefinitionId(null)
    setPresetPositionType('MILITARY_COMMANDER')
    setTitle(selectedUnitObj ? `${selectedUnitObj.name} ${roleLabel}` : roleLabel)
    setManualEntryOpen(true)
  }

  const handlePositionSelect = (value: string) => {
    userTouchedPositionRef.current = true
    setPositionModalOpen(false)
    // 다른 직책을 고르면 열어 둔 '이 나라 명칭'·'새 직책 생성' 입력은 닫는다
    setLocalTitleOpen(false)
    setLocalTitleDraft('')
    if (value === OTHER_POSITION_VALUE) {
      setMonarchicalMode(false)
      setPositionDefinitionId(null)
      setTitle('')
      setTitleEn('')
      setPresetPositionType(null)
      openNewPositionCreator({ title: positionQuery.trim() })
      return
    }
    setNewPosOpen(false)
    setManualEntryOpen(false)
    const builtin = BUILTIN_POSITIONS.find(
      (builtinItem) => builtinItem.value === value,
    )
    if (builtin) {
      setMonarchicalMode(false)
      setPositionDefinitionId(null)
      setTitle(builtin.title)
      setTitleEn(builtin.titleEn)
      setPresetPositionType(builtin.positionType)
      return
    }
    // 자유입력 실적 선택 — 정의 연결 없이 표기와 직위 유형만 복원한다.
    // presetPositionType을 함께 세워야 positionType이 'OTHER'로 떨어지지 않는다.
    const recentTitle = parseRecentTitleValue(value)
    if (recentTitle != null) {
      setMonarchicalMode(false)
      setPositionDefinitionId(null)
      setTitle(recentTitle.title)
      setTitleEn('')
      setPresetPositionType(recentTitle.positionType)
      return
    }
    const def = definitionPool.find((definition) => definition.id === value)
    if (def?.isGeneric) {
      // 레거시 일반 정의(군 지휘관·특별 직위…) — 종류만 정하고 구체 직함을 직접 입력한다
      setMonarchicalMode(Boolean(def.isMonarchical))
      setPositionDefinitionId(def.id)
      setTitle('')
      setTitleEn('')
      setPresetPositionType(null)
      setManualEntryOpen(true)
    } else if (def) {
      setMonarchicalMode(Boolean(def.isMonarchical))
      setPositionDefinitionId(def.id)
      setTitle('')
      setTitleEn(def.titleEn ?? '')
      setPresetPositionType(null)
      // 직위 정의에 소속 중앙부처(또는 부처 카테고리)가 연결되어 있고 아직 부처가 미선택이면 자동 매칭
      if (!administrationDepartmentId) {
        const deptList = departments as Array<{
          id: string
          categoryId?: string | null
        }>
        if (
          def.administrationDepartmentId &&
          deptList.some(
            (deptItem) => deptItem.id === def.administrationDepartmentId,
          )
        ) {
          setAdministrationDepartmentId(def.administrationDepartmentId)
        } else if (def.categoryId) {
          const matchingDepts = deptList.filter(
            (deptItem) => deptItem.categoryId === def.categoryId,
          )
          if (matchingDepts.length === 1) {
            setAdministrationDepartmentId(matchingDepts[0].id)
          }
        }
      }
    }
  }

  /**
   * 이 나라에서 부르는 이름으로 담기 — 원본(외무장관)은 그대로 두고 국가 스코프 정의를
   * 새로 만들어 그것을 고른다. 만들어진 정의는 다음부터 이 나라 피커에 바로 뜬다.
   */
  const applyLocalTitle = async () => {
    if (!selectedDef?.id) return
    setLocalTitleSaving(true)
    try {
      const result = await deriveCountryScopedPositionDefinition({
        source: {
          id: selectedDef.id,
          title: selectedDef.title ?? (selectedDef as { name?: string }).name ?? '',
          positionType: selectedDef.positionType ?? null,
        },
        newTitle: localTitleDraft,
        countryId: countryId || null,
        historicalCountryId: historicalCountryId || null,
        pool: definitionPool,
      })
      await queryClient.invalidateQueries({ queryKey: ['position-definitions'] })
      setPositionDefinitionId(result.id)
      setTitle('')
      setPresetPositionType(null)
      setLocalTitleOpen(false)
      setLocalTitleDraft('')
      notify.success(
        result.reused
          ? `「${result.title}」 직책을 골랐습니다`
          : `이 나라 직책 「${result.title}」을(를) 담았습니다`,
      )
    } catch (error) {
      notify.error(
        error instanceof ScopedDefinitionError
          ? error.message
          : '이 나라 명칭으로 담지 못했습니다.',
      )
    } finally {
      setLocalTitleSaving(false)
    }
  }

  /**
   * 국가가 바뀌면 직책 선택을 놓는다 — 새 국가 기준으로 정의 목록이 다시 오기 때문.
   * 이때 정의·내장 직책에서 유래한 title까지 함께 비우지 않으면 '총리'가 자유입력으로 남아
   * `기타: 총리`로 저장된다(실측: 정의가 존재하는데도 positionDefinitionId가 NULL인 재임 5행).
   * 사용자가 손으로 친 텍스트는 유래가 없으므로 그대로 보존한다.
   */
  const releasePositionOnCountryChange = () => {
    const derivedFromCatalog = !!positionDefinitionId || !!presetPositionType
    userTouchedPositionRef.current = false
    userTouchedAppointmentRef.current = false
    userTouchedChamberRef.current = false
    defaultReignAppliedRef.current = false
    setPositionDefinitionId(null)
    if (derivedFromCatalog) {
      setTitle('')
      setTitleEn('')
      setPresetPositionType(
        affiliationTrack === 'MILITARY' ? 'MILITARY_COMMANDER' : null,
      )
    }
    setSelectedCabinetIds([])
    setAdministrationDepartmentId(null)
    setMilitaryUnitId(null)
    setPartyId(null)
    setChamberId(null)
    setAppointmentMethod('')
  }

  const resetForm = () => {
    userTouchedPositionRef.current = false
    userTouchedAppointmentRef.current = false
    userTouchedChamberRef.current = false
    defaultReignAppliedRef.current = false
    setAffiliationTrack(
      deriveAffiliationTrack({
        militaryUnitId: initialMilitaryUnitId,
        administrationDepartmentId: initialAdministrationDepartmentId,
        cabinetId: initialCabinetId,
        positionType: initialPositionType,
        isMonarchical: defaultMonarchical,
      }),
    )
    setMonarchicalMode(defaultMonarchical)
    setManualEntryOpen(false)
    setSpecificTitleOpen(false)
    setNewPosOpen(false)
    setNewPosTitle('')
    setNewPosTitleEn('')
    setNewDeptOpen(false)
    setNewDeptName('')
    setNewDeptNameEn('')
    setNewUnitOpen(false)
    setNewUnitName('')
    setNewUnitAbbr('')
    setCountryId('')
    setHistoricalCountryId(null)
    setPositionDefinitionId(null)
    setPresetPositionType(
      initialPositionType === 'MILITARY_COMMANDER' ? 'MILITARY_COMMANDER' : null,
    )
    setTitle('')
    setTitleEn('')
    setRankTitle('')
    setPartyId(null)
    setMilitaryUnitId(null)
    setSelectedCabinetIds([])
    setStart(emptyPartialDateParts())
    setEnd(emptyPartialDateParts())
    setDatePickerSide(null)
    setRegnalName('')
    setLinkedAccessionEvent(null)
    setOrdinalNumber('')
    setSubTermNumber('')
    setDynastyOrdinal('')
    setAppointmentMethod('')
    setAppointmentDetail('')
    setEndReason('')
    setEndReasonDetail('')
    setNotes('')
    setShowOnEvents(true)
    setAdministrationDepartmentId(null)
    setChamberId(null)
    setElectionCandidacyId(null)
    setAiPanelOpen(false)
    setAiLoading(false)
    setAiLastSummary(null)
    setAiUndoSnapshot(null)
    setAiPinnedDefinition(null)
    setAiPinnedDept(null)
    setAiPinnedUnit(null)
    setAiPinnedParty(null)
    setAiPinnedChamber(null)
    setAiPinnedCabinet(null)
  }

  /**
   * '등록 후 계속' — 같은 인물의 다음 기록. 국가·직위·행정부는 남기고(분할 재위는 칭호가 같고
   * 정체만, 연속 관직은 국가가 같고 직책만 바뀌는 게 대부분) 기간·왕호·서수·경위·비고는 비운다.
   */
  const prepareNextRecord = () => {
    userTouchedAppointmentRef.current = false
    setStart(emptyPartialDateParts())
    setEnd(emptyPartialDateParts())
    setDatePickerSide(null)
    setRegnalName('')
    setLinkedAccessionEvent(null)
    setOrdinalNumber('')
    setSubTermNumber('')
    setDynastyOrdinal('')
    setAppointmentMethod('')
    setAppointmentDetail('')
    setEndReason('')
    setEndReasonDetail('')
    setNotes('')
    setShowOnEvents(true)
    setElectionCandidacyId(null)
    dirtyBaselineRef.current = null
    setActiveSectionId(TENURE_SECTION_LINKS[0].id)
    scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' })
    // 칭호·국가는 남았으니 바로 즉위일부터 — 렌더가 끝난 뒤에 포커스
    window.requestAnimationFrame(() => {
      document
        .getElementById(TENURE_FIELD_IDS.start)
        ?.querySelector<HTMLElement>('input, button')
        ?.focus()
    })
  }

  useEffect(() => {
    dirtyBaselineRef.current = null
    continueAfterSaveRef.current = false
    pendingSuccessRef.current = false
    setActiveSectionId(TENURE_SECTION_LINKS[0].id)
    if (!open) {
      resetForm()
      setPersonImageError(false)
      setDeleteConfirmOpen(false)
    } else if (!isEdit) {
      setMonarchicalMode(defaultMonarchical)
      setAffiliationTrack(
        deriveAffiliationTrack({
          militaryUnitId: initialMilitaryUnitId,
          administrationDepartmentId: initialAdministrationDepartmentId,
          cabinetId: initialCabinetId,
          positionType: initialPositionType,
          isMonarchical: defaultMonarchical,
        }),
      )
      if (initialPositionType === 'MILITARY_COMMANDER') {
        setPresetPositionType('MILITARY_COMMANDER')
      }
    }
  }, [
    open,
    isEdit,
    defaultMonarchical,
    initialMilitaryUnitId,
    initialAdministrationDepartmentId,
    initialCabinetId,
    initialPositionType,
  ])

  /** 행정부·부처·사령부 탭 등에서 열 때 국가·행정부·부처·사령부 미리 채우기 (추가 모드 전용) */
  useEffect(() => {
    if (
      open &&
      !isEdit &&
      (initialCountryId != null ||
        initialHistoricalCountryId != null ||
        initialCabinetId != null ||
        defaultCabinetId != null ||
        initialAdministrationDepartmentId != null ||
        initialMilitaryUnitId != null)
    ) {
      if (initialCountryId != null) setCountryId(initialCountryId)
      if (initialHistoricalCountryId !== undefined)
        setHistoricalCountryId(initialHistoricalCountryId ?? null)
      if (initialCabinetId !== undefined) {
        setSelectedCabinetIds(initialCabinetId ? [initialCabinetId] : [])
      } else if (defaultCabinetId !== undefined) {
        setSelectedCabinetIds(defaultCabinetId ? [defaultCabinetId] : [])
      }
      if (initialAdministrationDepartmentId !== undefined)
        setAdministrationDepartmentId(initialAdministrationDepartmentId ?? null)
      if (initialMilitaryUnitId !== undefined)
        setMilitaryUnitId(initialMilitaryUnitId ?? null)
      if (initialPartyId !== undefined) setPartyId(initialPartyId ?? null)
      if (initialAppointmentMethod !== undefined)
        setAppointmentMethod(initialAppointmentMethod ?? '')
      if (initialElectionCandidacyId !== undefined)
        setElectionCandidacyId(initialElectionCandidacyId ?? null)
      if (initialChamberId !== undefined)
        setChamberId(initialChamberId ?? null)
      if (initialOrdinal != null) setOrdinalNumber(String(initialOrdinal))
      if (initialStartDate) {
        const ymd = initialStartDate.slice(0, 10)
        if (ymd) setStart(parsePartialDateString(ymd))
      }
    }
  }, [
    open,
    isEdit,
    initialCountryId,
    initialHistoricalCountryId,
    initialCabinetId,
    defaultCabinetId,
    initialAdministrationDepartmentId,
    initialMilitaryUnitId,
    initialPartyId,
    initialAppointmentMethod,
    initialElectionCandidacyId,
    initialChamberId,
    initialOrdinal,
    initialStartDate,
  ])

  useEffect(() => {
    setPersonImageError(false)
  }, [personDetail?.id])

  /** 재위로 열었을 때: 활성 정체(PoliticalSystem)의 군주·원수 직함(황제·천황·술탄·국왕 등)을 최우선 선택하고, 없으면 기본 직위('국왕' 등)로 폴백 */
  const defaultReignAppliedRef = useRef(false)
  useEffect(() => {
    if (!open) {
      defaultReignAppliedRef.current = false
      return
    }
    if (isEdit || !monarchicalMode || userTouchedPositionRef.current) return
    const systemSlots = resolveSystemHeadPositionSlots(activePoliticalSystem)
    const isMonarchicalRegime =
      activePoliticalSystem?.governmentForm === 'CONSTITUTIONAL_MONARCHY' ||
      activePoliticalSystem?.governmentForm === 'ABSOLUTE_MONARCHY'
    const systemMonarchSlot =
      systemSlots.monarchSlot ??
      (isMonarchicalRegime ? systemSlots.stateSlot : null)

    if (systemMonarchSlot) {
      const matchedMonarchDef =
        (systemMonarchSlot.positionId
          ? definitionPool.find((d) => d.id === systemMonarchSlot.positionId)
          : undefined) ??
        definitionPool.find(
          (d) =>
            !d.isGeneric &&
            (d.title ?? '').trim() === systemMonarchSlot.title.trim(),
        )
      if (matchedMonarchDef && positionDefinitionId !== matchedMonarchDef.id) {
        defaultReignAppliedRef.current = true
        setPositionDefinitionId(matchedMonarchDef.id)
        setTitle('')
        setTitleEn(matchedMonarchDef.titleEn ?? '')
        setPresetPositionType(null)
        return
      }
    }

    if (defaultReignAppliedRef.current) return
    const defaultDefinition = definitionPool.find(
      (definition) => definition.title === defaultDefinitionTitle,
    )
    if (!defaultDefinition) return
    defaultReignAppliedRef.current = true
    if (positionDefinitionId || title.trim()) return
    setPositionDefinitionId(defaultDefinition.id)
    setTitle('')
    setTitleEn(defaultDefinition.titleEn ?? '')
    setPresetPositionType(null)
  }, [
    open,
    isEdit,
    monarchicalMode,
    activePoliticalSystem,
    defaultDefinitionTitle,
    definitionPool,
    positionDefinitionId,
    title,
  ])

  /** 수반·원수 트랙(비군주) 진입 시 활성 정체(PoliticalSystem)에 등록된 공식 수반 직위 카탈로그를 기본 세팅 */
  useEffect(() => {
    if (
      !open ||
      isEdit ||
      monarchicalMode ||
      affiliationTrack !== 'HEAD' ||
      userTouchedPositionRef.current ||
      Boolean(initialPositionDefinitionId?.trim()) ||
      Boolean(initialPositionTitle?.trim()) ||
      !activePoliticalSystem
    ) {
      return
    }
    const slots = resolveSystemHeadPositionSlots(activePoliticalSystem)
    const preferredSlot =
      initialPositionType === 'HEAD_OF_STATE' &&
      slots.stateSlot &&
      !slots.stateSlot.isMonarchical
        ? slots.stateSlot
        : initialPositionType === 'HEAD_OF_GOVERNMENT' && slots.governmentSlot
          ? slots.governmentSlot
          : slots.primaryCabinetSlot && !slots.primaryCabinetSlot.isMonarchical
            ? slots.primaryCabinetSlot
            : slots.governmentSlot ??
              (slots.stateSlot && !slots.stateSlot.isMonarchical
                ? slots.stateSlot
                : null)
    if (!preferredSlot) return
    const matchedDef =
      (preferredSlot.positionId
        ? definitionPool.find((d) => d.id === preferredSlot.positionId)
        : undefined) ??
      definitionPool.find(
        (d) =>
          !d.isGeneric && (d.title ?? '').trim() === preferredSlot.title.trim(),
      )
    if (matchedDef && positionDefinitionId !== matchedDef.id) {
      setPositionDefinitionId(matchedDef.id)
      setTitle('')
      setTitleEn(matchedDef.titleEn ?? '')
      setPresetPositionType(null)
    }
  }, [
    open,
    isEdit,
    monarchicalMode,
    affiliationTrack,
    initialPositionDefinitionId,
    initialPositionTitle,
    initialPositionType,
    activePoliticalSystem,
    definitionPool,
    positionDefinitionId,
  ])

  /** 활성 정체(PoliticalSystem)에 기반해 취임·선출 방식 및 의원 소속 원(Chamber)을 자동 기본 세팅 */
  useEffect(() => {
    if (
      !open ||
      isEdit ||
      userTouchedAppointmentRef.current ||
      initialAppointmentMethod !== undefined ||
      !activePoliticalSystem
    ) {
      return
    }
    let nextMethod = ''
    if (isReign) {
      nextMethod =
        defaultAppointmentMethodFromSystem(
          activePoliticalSystem,
          'HEAD_OF_STATE',
        ) || 'HEREDITARY'
    } else if (
      positionType === 'HEAD_OF_STATE' ||
      positionType === 'HEAD_OF_GOVERNMENT'
    ) {
      nextMethod = defaultAppointmentMethodFromSystem(
        activePoliticalSystem,
        positionType,
      )
    } else if (positionType === 'LEGISLATOR') {
      nextMethod = 'DIRECT_ELECTION'
    }
    if (nextMethod && appointmentMethod !== nextMethod) {
      setAppointmentMethod(nextMethod)
    }
  }, [
    open,
    isEdit,
    isReign,
    positionType,
    initialAppointmentMethod,
    activePoliticalSystem,
    appointmentMethod,
  ])

  useEffect(() => {
    if (
      !open ||
      isEdit ||
      isReign ||
      positionType !== 'LEGISLATOR' ||
      userTouchedChamberRef.current ||
      initialChamberId !== undefined ||
      chamberId ||
      !activePoliticalSystem
    ) {
      return
    }
    const suggestedChamber = defaultChamberIdForLegislator(
      activePoliticalSystem,
      selectedDef?.title ?? title,
    )
    if (suggestedChamber) {
      setChamberId(suggestedChamber)
    }
  }, [
    open,
    isEdit,
    isReign,
    positionType,
    initialChamberId,
    chamberId,
    activePoliticalSystem,
    selectedDef,
    title,
  ])

  /** 마인드맵·정체 직책 슬롯에서 열었을 때 해당 직책 정의(대통령·국왕·외무장관 등)를 자동으로 미리 선택한다 */
  const initialPositionAppliedRef = useRef(false)
  useEffect(() => {
    if (!open) {
      initialPositionAppliedRef.current = false
      return
    }
    const targetId = initialPositionDefinitionId?.trim() || null
    const targetTitle = initialPositionTitle?.trim() || null
    if (
      isEdit ||
      (!targetId && !targetTitle) ||
      initialPositionAppliedRef.current
    ) {
      return
    }
    const defs = positionDefinitions as PositionDefinitionLike[]
    if (defs.length === 0) return
    const normalizedTarget = targetTitle ? targetTitle.replace(/\s/g, '') : ''
    const matchedDef =
      (targetId ? defs.find((d) => d.id === targetId) : undefined) ??
      (targetTitle
        ? (defs.find((d) => (d.title ?? '').trim() === targetTitle) ??
          defs.find((d) => (d.title ?? '').replace(/\s/g, '') === normalizedTarget))
        : undefined)
    initialPositionAppliedRef.current = true
    if (positionDefinitionId || title.trim()) return
    if (matchedDef) {
      if (matchedDef.isMonarchical) {
        setMonarchicalMode(true)
      }
      setPositionDefinitionId(matchedDef.id)
      setTitle('')
      setTitleEn(matchedDef.titleEn ?? '')
      setPresetPositionType(null)
    } else if (targetTitle) {
      if (/황제|국왕|여왕|왕|천황|차르|술탄|대공|샤|파라오|칸/.test(targetTitle)) {
        setMonarchicalMode(true)
      }
      setPositionDefinitionId(null)
      setTitle(targetTitle)
      setPresetPositionType(initialPositionType ?? 'CABINET_MINISTER')
      setManualEntryOpen(true)
    }
  }, [
    open,
    isEdit,
    initialPositionDefinitionId,
    initialPositionTitle,
    initialPositionType,
    positionDefinitions,
    positionDefinitionId,
    title,
  ])

  /** 수반 직책 선택 시 소속 행정부 지정 불가(백엔드 400) — 선택돼 있던 행정부는 자동 해제 */
  useEffect(() => {
    if (isHeadPositionType && selectedCabinetIds.length > 0) {
      setSelectedCabinetIds([])
    }
  }, [isHeadPositionType, selectedCabinetIds.length])

  useEffect(() => {
    if (!open || !editingTenure) return
    const tenureRow = editingTenure
    // 하이드레이트 전에 잡힌 기준선은 빈 폼이다 — 버려야 불러온 값이 '변경'으로 오인되지 않는다
    dirtyBaselineRef.current = null
    const hydratedDeptId =
      tenureRow.administrationDepartmentId ??
      tenureRow.administrationDepartment?.id ??
      null
    const hydratedUnitId =
      tenureRow.militaryUnitId ?? tenureRow.militaryUnit?.id ?? null
    const membershipCabinetIds: string[] = Array.isArray(tenureRow.cabinetMemberships)
      ? tenureRow.cabinetMemberships
          .map((membershipItem) => membershipItem.cabinetId)
          .filter(Boolean)
      : Array.isArray(tenureRow.cabinets)
        ? tenureRow.cabinets
            .map((cabinetItem) => cabinetItem.id)
            .filter(Boolean)
        : []
    const fallbackCabinetId = tenureRow.cabinetId ?? tenureRow.cabinet?.id ?? null
    const hydratedCabinetIds = Array.from(
      new Set([
        ...membershipCabinetIds,
        ...(fallbackCabinetId ? [fallbackCabinetId] : []),
      ]),
    )
    setAffiliationTrack(
      deriveAffiliationTrack({
        militaryUnitId: hydratedUnitId,
        administrationDepartmentId: hydratedDeptId,
        cabinetId: hydratedCabinetIds[0] ?? null,
        positionType:
          tenureRow.positionType ??
          tenureRow.positionDefinition?.positionType ??
          null,
        isMonarchical: tenureRow.isMonarchical === true,
      }),
    )
    setMonarchicalMode(tenureRow.isMonarchical === true)
    setCountryId(tenureRow.countryId ?? tenureRow.country?.id ?? '')
    setHistoricalCountryId(
      tenureRow.historicalCountryId ?? tenureRow.historicalCountry?.id ?? null,
    )
    const hydratedDefId =
      tenureRow.positionDefinitionId ?? tenureRow.positionDefinition?.id ?? null
    setPositionDefinitionId(hydratedDefId)
    // 정의 없이 내장 직책(부통령 등) 또는 명시적 직위 유형으로 저장된 재임이면 preset 복원
    const builtinForType = BUILTIN_POSITIONS.find(
      (builtinItem) => builtinItem.positionType === tenureRow.positionType,
    )
    setPresetPositionType(
      !hydratedDefId
        ? (builtinForType?.positionType ??
            (tenureRow.positionType && tenureRow.positionType !== 'OTHER'
              ? tenureRow.positionType
              : null))
        : null,
    )
    // 구체 직함 — 일반 정의·정의 미선택이면 그 직함, 카탈로그 정의면 정의 이름과 다를 때만 구체 직함으로 복원
    const hydratedGeneric = tenureRow.positionDefinition?.isGeneric === true
    const defTitle = tenureRow.positionDefinition?.title ?? ''
    const specificTitle =
      !hydratedDefId || hydratedGeneric
        ? tenureRow.title ?? ''
        : tenureRow.title && tenureRow.title !== defTitle
          ? tenureRow.title
          : ''
    setTitle(specificTitle)
    setSpecificTitleOpen(Boolean(hydratedDefId && !hydratedGeneric && specificTitle))
    setManualEntryOpen(hydratedGeneric)
    setTitleEn(tenureRow.titleEn ?? '')
    setRankTitle(tenureRow.rankTitle ?? '')
    setPartyId(tenureRow.partyId ?? tenureRow.party?.id ?? null)
    setMilitaryUnitId(hydratedUnitId)
    // 구조화(startEra/startYear/...) 우선, 없으면 DATETIME+정밀도 폴백 → 파츠 복원
    setStart(
      parsePartialDateString(
        partialDateFromStructured(
          tenureRow.startYear,
          tenureRow.startMonth,
          tenureRow.startDay,
          tenureRow.startEra,
        ) ||
          partialDateFromResponse(
            tenureRow.startDate,
            tenureRow.startEra,
            tenureRow.startDatePrecision,
          ),
      ),
    )
    setEnd(
      parsePartialDateString(
        partialDateFromStructured(
          tenureRow.endYear,
          tenureRow.endMonth,
          tenureRow.endDay,
          tenureRow.endEra,
        ) ||
          partialDateFromResponse(
            tenureRow.endDate,
            tenureRow.endEra,
            tenureRow.endDatePrecision,
          ),
      ),
    )
    setRegnalName(tenureRow.regnalName ?? '')
    setLinkedAccessionEvent(
      tenureRow.accessionEvent?.id
        ? {
            id: tenureRow.accessionEvent.id,
            title: tenureRow.accessionEvent.title ?? '',
          }
        : tenureRow.accessionEventId
          ? { id: tenureRow.accessionEventId, title: '연결된 사건' }
          : null,
    )
    // 대수 — 재위·재임 공통 ordinal
    const num = tenureRow.ordinal
    setOrdinalNumber(num != null ? String(num) : '')
    setSubTermNumber(
      tenureRow.subTermNumber != null ? String(tenureRow.subTermNumber) : '',
    )
    setDynastyOrdinal(
      tenureRow.dynastyOrdinal != null ? String(tenureRow.dynastyOrdinal) : '',
    )
    setAppointmentMethod(tenureRow.appointmentMethod ?? '')
    setAppointmentDetail(tenureRow.appointmentDetail ?? '')
    setEndReason(tenureRow.endReason ?? '')
    setEndReasonDetail(tenureRow.endReasonDetail ?? '')
    setNotes(tenureRow.notes ?? '')
    setShowOnEvents(tenureRow.showPositionInfo !== false)
    setSelectedCabinetIds(hydratedCabinetIds)
    setAdministrationDepartmentId(hydratedDeptId)
    setChamberId(tenureRow.chamberId ?? tenureRow.chamber?.id ?? null)
    setElectionCandidacyId(tenureRow.electionCandidacyId ?? null)
  }, [open, editingTenure])

  // 단원제 정체 시기의 의원(LEGISLATOR) 신규 등록 시 의회 원 자동 선택
  useEffect(() => {
    if (!open || isEdit || positionType !== 'LEGISLATOR' || chamberId) return
    if (
      activePoliticalSystem?.legislatureType === 'UNICAMERAL' &&
      activePoliticalSystem.lowerChamberId
    ) {
      setChamberId(activePoliticalSystem.lowerChamberId)
    }
  }, [open, isEdit, positionType, chamberId, activePoliticalSystem])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!personId) return
    // 역사국가 전용 행(countryId NULL)도 수정 가능해야 함 — 둘 중 하나만 있으면 통과.
    // 재위는 국가 없이도(교황 등 국가 밖 군주) 저장한다 — 옛 재위 패널과 같은 규칙
    if (countryRequired && !countryId && !historicalCountryId) {
      notify.error('국가를 선택해 주세요.')
      return
    }
    const def = selectedDef as any
    /**
     * 직함 — 모든 재임은 정의(카탈로그)를 갖고, title은 정의보다 구체적인 이름일 때만 남는다
     * ('대사' + '주러시아 대사', 일반 정의 '군 지휘관' + '제7보병연대 소위'). 표시는 title → 정의 이름.
     * 정의 이름과 같은 값은 서버가 비운다.
     */
    const isGenericChosen = def?.isGeneric === true
    const titleValue = isGenericChosen ? title.trim() : title.trim() || def?.title || ''
    if (!titleValue) {
      notify.error(isGenericChosen ? '구체 직함을 입력해 주세요.' : '직책을 선택하거나 직접 입력해 주세요.')
      return
    }
    const startInfo = partialPartsToDateInfo(start)
    const endInfo = partialPartsToDateInfo(end)
    if (!startInfo) {
      notify.error(isReign ? '즉위 연도를 입력해 주세요.' : '취임 연도를 입력해 주세요.')
      return
    }
    // 기간 역전 — 재임은 막고, 재위는 추존·복위 같은 정당한 경우가 있어 경고만(아래 화면 경고)
    if (!isReign && isPartialRangeInverted(start, end)) {
      notify.error('퇴임일이 취임일보다 빠를 수 없습니다.')
      return
    }
    /** 수정 모드: 비운 값은 명시적 null(해제) 전송 — undefined면 서버가 기존 값을 유지해 silent no-op */
    const emptyAs = isEdit && tenureId ? null : undefined
    const parsedOrdinal = ordinalNumber.trim()
      ? parseInt(ordinalNumber, 10) || emptyAs
      : emptyAs
    const parsedSubTerm = subTermNumber.trim()
      ? parseInt(subTermNumber, 10) || emptyAs
      : emptyAs
    const parsedDynastyOrdinal = dynastyOrdinal.trim()
      ? parseInt(dynastyOrdinal, 10) || emptyAs
      : emptyAs
    const effectiveDepartmentId =
      !isReign && affiliationTrack !== 'MILITARY'
        ? administrationDepartmentId
        : null
    const effectiveMilitaryUnitId =
      !isReign && affiliationTrack === 'MILITARY' ? militaryUnitId : null
    const selectedDeptForPayload = effectiveDepartmentId
      ? (
          departments as Array<{
            id: string
            historicalCountryId?: string | null
          }>
        ).find((dept) => dept.id === effectiveDepartmentId)
      : undefined
    const selectedUnitForPayload = effectiveMilitaryUnitId
      ? (
          militaryUnits as Array<{
            id: string
            historicalCountryId?: string | null
          }>
        ).find((unitItem) => unitItem.id === effectiveMilitaryUnitId)
      : undefined
    const effectiveHistoricalIdForPayload =
      historicalCountryId ||
      selectedDeptForPayload?.historicalCountryId ||
      selectedUnitForPayload?.historicalCountryId ||
      ''
    const effectivePositionType =
      !isReign && affiliationTrack === 'MILITARY' && !selectedDef
        ? 'MILITARY_COMMANDER'
        : positionType
    const effectiveCabinetIds =
      !isHeadPositionType && !isReign && affiliationTrack !== 'MILITARY'
        ? selectedCabinetIds
        : []
    const payload = {
      positionType:
        (effectivePositionType as CreateGovernmentPositionTenureDto['positionType']) ??
        'OTHER',
      // 정의를 비우면(직접 입력) 수정 때 null — 서버가 그 종류의 일반 정의로 옮긴다
      positionDefinitionId: positionDefinitionId || emptyAs,
      title: titleValue,
      titleEn: titleEn.trim() || emptyAs,
      rankTitle: isReign ? emptyAs : (rankTitle.trim() || emptyAs),
      partyId: isReign ? emptyAs : (partyId || emptyAs),
      countryId: effectiveHistoricalIdForPayload
        ? emptyAs
        : (countryId || emptyAs),
      historicalCountryId: effectiveHistoricalIdForPayload || emptyAs,
      // 구조화 기간 — 서버가 정렬 키·DATETIME(AD 1000+)·정밀도를 파생한다. 수정 때 종료 비움 = 해제
      startDateInfo: startInfo,
      endDateInfo: endInfo ?? emptyAs,
      // 재위 칸 — 재위에서 관직으로 바꿨거나 값을 비우면 수정 시 null(해제) 전송
      regnalName: isReign ? regnalName.trim() || emptyAs : emptyAs,
      dynastyOrdinal: isReign ? parsedDynastyOrdinal : emptyAs,
      // 즉위·취임 사건 — 사건 화면에서 건 연결도 수정 폼이 하이드레이트하므로 그대로 왕복된다
      accessionEventId: linkedAccessionEvent?.id ?? emptyAs,
      ordinal: parsedOrdinal,
      subTermNumber: parsedSubTerm,
      appointmentMethod: (appointmentMethod || emptyAs) as any,
      appointmentDetail: appointmentDetail.trim() || emptyAs,
      endReason: (endReason || emptyAs) as any,
      endReasonDetail: endReasonDetail.trim() || emptyAs,
      notes: notes.trim() || emptyAs,
      showPositionInfo: showOnEvents,
      cabinetId: effectiveCabinetIds[0] || emptyAs,
      cabinetIds: isEdit
        ? effectiveCabinetIds
        : effectiveCabinetIds.length > 0
          ? effectiveCabinetIds
          : undefined,
      administrationDepartmentId: effectiveDepartmentId || emptyAs,
      militaryUnitId: effectiveMilitaryUnitId || emptyAs,
      chamberId:
        !isReign && effectivePositionType === 'LEGISLATOR'
          ? (chamberId || emptyAs)
          : emptyAs,
      electionCandidacyId: !isReign
        ? (electionCandidacyId || emptyAs)
        : emptyAs,
    }
    setSubmitting(true)
    try {
      if (isEdit && tenureId) {
        await personCareerApi.updateGovernmentPositionTenure(tenureId, payload as any)
        notify.success(isReign ? '재위 기록이 수정되었습니다.' : '재임 기록이 수정되었습니다.')
      } else {
        await personCareerApi.addGovernmentPositionTenure({
          ...payload,
          personId,
          // 생성 모드에서는 emptyAs === undefined 라 null이 실제로 들어가지 않음
        } as CreateGovernmentPositionTenureDto)
        notify.success(isReign ? '재위 기록이 추가되었습니다.' : '재임 기록이 추가되었습니다.')
      }
      invalidateTenureQueries(queryClient, { personId })
      if (continueAfterSaveRef.current && !isEdit) {
        continueAfterSaveRef.current = false
        pendingSuccessRef.current = true
        prepareNextRecord()
        return
      }
      onClose()
      pendingSuccessRef.current = false
      onSuccess?.()
    } catch (err: unknown) {
      continueAfterSaveRef.current = false
      // 서버 사유(예: 409 '제18대는 이미 니콜라이 2세의 기록') — axios 원문 'status code 409' 대신
      notify.error(
        getApiErrorMessage(err, isReign ? '재위 기록 저장에 실패했습니다.' : '재임 기록 저장에 실패했습니다.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!tenureId) return
    setDeleteConfirmOpen(false)
    setSubmitting(true)
    try {
      // 재위·재임 같은 재임 행 — 엔드포인트 하나
      await personCareerApi.deleteGovernmentPositionTenure(tenureId)
      notify.success(isReign ? '재위 기록이 삭제되었습니다.' : '재임 기록이 삭제되었습니다.')
      onClose()
      invalidateTenureQueries(queryClient, { personId })
      onSuccess?.()
    } catch (err: unknown) {
      notify.error(getApiErrorMessage(err, '삭제에 실패했습니다.'))
    } finally {
      setSubmitting(false)
    }
  }

  const submitDisabled =
    submitting ||
    (isEdit && !!tenureId && !editingTenure) ||
    !personId ||
    // 역사국가 전용 행(countryId NULL) 수정 잠금 방지 — 둘 중 하나만 있으면 됨. 재위는 국가 선택
    (countryRequired && !countryId && !historicalCountryId) ||
    (selectedIsGeneric ? !title.trim() : !(selectedDef as any)?.title && !title.trim()) ||
    partialPartsToDateInfo(start) == null

  const hasCountry = !countryRequired || !!countryId || !!historicalCountryId
  const hasPosition = selectedIsGeneric ? !!title.trim() : !!(selectedDef as any)?.title || !!title.trim()
  const hasStartDate = partialPartsToDateInfo(start) != null
  /** 재위 기간 역전 — 저장은 막지 않고 경고만(추존·복위) */
  const periodInverted = isPartialRangeInverted(start, end)
  const periodBadge = useMemo(
    () => computeTenurePeriodBadge(start, end, periodInverted),
    [start, end, periodInverted],
  )

  const selectedModernCountry = useMemo(
    () =>
      countryId
        ? modernCountryOptions.find((country) => country.id === countryId) ?? null
        : null,
    [countryId, modernCountryOptions],
  )

  const selectedHistoricalCountry = useMemo(() => {
    if (!historicalCountryId) return null
    return (
      historicalCountryOptions.find((option) => option.id === historicalCountryId) ??
      allHistoricalById.get(historicalCountryId) ??
      ((editingTenure as { historicalCountry?: { id?: string; name?: string } } | null)
        ?.historicalCountry
        ? {
            id: historicalCountryId,
            name:
              (editingTenure as { historicalCountry?: { name?: string } })?.historicalCountry
                ?.name ?? '역사적 국가',
          }
        : null)
    )
  }, [historicalCountryId, historicalCountryOptions, allHistoricalById, editingTenure])

  const selectedHistoricalPeriodLabel = useMemo(() => {
    if (!selectedHistoricalCountry) return ''
    return formatCountryPeriod(selectedHistoricalCountry as any, { variant: 'short' })
  }, [selectedHistoricalCountry])

  /**
   * 역사적 국가 피커 시대 힌트 — 입력된 취임/퇴임 연도가 있으면 우선 사용하고,
   * 아직 입력 전이면 인물의 생몰년(birthYear/deathYear)으로 그 시대의 국가를 상단에 띄운다.
   */
  const hintYearRange = useMemo(() => {
    const startInfo = partialPartsToDateInfo(start)
    const endInfo = partialPartsToDateInfo(end)
    if (startInfo || endInfo) {
      return {
        startYear: startInfo ? toSignedYear(startInfo.era, startInfo.year) : null,
        endYear: endInfo ? toSignedYear(endInfo.era, endInfo.year) : null,
      }
    }
    const p = personDetail as
      | {
          birthYear?: number | null
          birthEra?: string | null
          deathYear?: number | null
          deathEra?: string | null
        }
      | undefined
    if (p?.birthYear != null || p?.deathYear != null) {
      return {
        startYear: toSignedYear(p.birthEra, p.birthYear),
        endYear: toSignedYear(p.deathEra, p.deathYear),
      }
    }
    return undefined
  }, [start, end, personDetail])

  /** 인물에 등록된 소속 국가(현대·역사) 인라인 바로 선택 목록 */
  const personAffiliatedPolities = useMemo(() => {
    const p = personDetail as
      | {
          countryId?: string | null
          country?: { id?: string; name?: string | null; flagEmoji?: string | null } | null
          historicalCountryId?: string | null
          historicalCountry?: { id?: string; name?: string | null } | null
          countryAffiliations?: Array<{
            countryId?: string | null
            historicalCountryId?: string | null
            country?: { id?: string; name?: string | null; flagEmoji?: string | null } | null
            historicalCountry?: { id?: string; name?: string | null } | null
          }> | null
        }
      | undefined
    if (!p) return []
    const items: Array<{
      key: string
      id: string
      name: string
      isHistorical: boolean
      flagEmoji?: string | null
      periodText?: string
    }> = []
    const seen = new Set<string>()
    const addModern = (id?: string | null, name?: string | null, flagEmoji?: string | null) => {
      if (!id) return
      const key = `m:${id}`
      if (seen.has(key)) return
      const found = modernCountryOptions.find((c) => c.id === id)
      const resolvedName = name ?? found?.name
      if (!resolvedName) return
      seen.add(key)
      items.push({
        key,
        id,
        name: resolvedName,
        isHistorical: false,
        flagEmoji: flagEmoji ?? found?.flagEmoji ?? null,
      })
    }
    const addHistorical = (id?: string | null, name?: string | null) => {
      if (!id) return
      const key = `h:${id}`
      if (seen.has(key)) return
      const found = allHistoricalById.get(id)
      const resolvedName = name ?? found?.name
      if (!resolvedName) return
      seen.add(key)
      const periodText = found ? formatCountryPeriod(found, { variant: 'short' }) : ''
      items.push({
        key,
        id,
        name: resolvedName,
        isHistorical: true,
        periodText: periodText || undefined,
      })
    }

    for (const aff of p.countryAffiliations ?? []) {
      if (aff.historicalCountryId || aff.historicalCountry?.id) {
        addHistorical(
          aff.historicalCountryId ?? aff.historicalCountry?.id,
          aff.historicalCountry?.name,
        )
      }
      if (aff.countryId || aff.country?.id) {
        addModern(
          aff.countryId ?? aff.country?.id,
          aff.country?.name,
          aff.country?.flagEmoji,
        )
      }
    }
    addHistorical(p.historicalCountryId ?? p.historicalCountry?.id, p.historicalCountry?.name)
    addModern(p.countryId ?? p.country?.id, p.country?.name, p.country?.flagEmoji)
    return items
  }, [personDetail, modernCountryOptions, allHistoricalById])

  /** 인물 생몰년 참고 및 사망일 원클릭 채우기 데이터 */
  const personLifespanRef = useMemo(() => {
    const p = personDetail as
      | {
          birthEra?: string | null
          birthYear?: number | null
          birthMonth?: number | null
          birthDay?: number | null
          deathEra?: string | null
          deathYear?: number | null
          deathMonth?: number | null
          deathDay?: number | null
        }
      | undefined
    if (!p || (p.birthYear == null && p.deathYear == null)) return null
    const formatPart = (
      era?: string | null,
      year?: number | null,
      month?: number | null,
      day?: number | null,
    ) => {
      if (year == null) return null
      const prefix = era === 'BC' ? 'BC ' : ''
      const m = month ? `.${String(month).padStart(2, '0')}` : ''
      const d = month && day ? `.${String(day).padStart(2, '0')}` : ''
      return `${prefix}${year}${m}${d}`
    }
    const birthLabel = formatPart(p.birthEra, p.birthYear, p.birthMonth, p.birthDay)
    const deathLabel = formatPart(p.deathEra, p.deathYear, p.deathMonth, p.deathDay)
    const deathParts: PartialDateParts | null =
      p.deathYear != null
        ? {
            era: p.deathEra === 'BC' ? 'BC' : 'AD',
            year: String(p.deathYear),
            month: p.deathMonth != null ? String(p.deathMonth) : '',
            day: p.deathDay != null ? String(p.deathDay) : '',
          }
        : null
    return {
      summary: `${birthLabel ? `${birthLabel} 출생` : '출생 미상'} ~ ${
        deathLabel ? `${deathLabel} 사망` : '생존·미상'
      }`,
      deathLabel,
      deathParts,
    }
  }, [personDetail])

  /**
   * 등록 버튼이 잠긴 이유 — 푸터에서 누르면 그 칸으로 데려간다(사건 등록 모달의 '필수 입력: …' 버튼).
   * 순서 = 화면 위→아래 순서라 '첫 번째'가 곧 가장 위의 빈칸이다.
   */
  const missingRequired = [
    !hasCountry && { label: '국가', fieldId: TENURE_FIELD_IDS.country },
    !hasPosition && { label: isReign ? '직위·칭호' : '직책', fieldId: TENURE_FIELD_IDS.position },
    !hasStartDate && { label: isReign ? '즉위일' : '취임일', fieldId: TENURE_FIELD_IDS.start },
  ].filter(Boolean) as Array<{ label: string; fieldId: string }>

  /** 행정부 탭에서 "각료 추가"로 열렸을 때 → 각료 등록 문구 사용 (수반 아님) */
  const isMinisterFlow = !isEdit && initialCabinetId != null
  const recordNoun = isReign ? '재위' : '재임'
  const panelTitle = isEdit
    ? isMinisterFlow
      ? '각료 수정'
      : `${recordNoun} 수정`
    : isMinisterFlow
      ? '각료 등록'
      : `${recordNoun} 등록`
  const submitLabelText = isEdit
    ? '수정 완료'
    : isMinisterFlow
      ? '각료 등록'
      : `${recordNoun} 등록`
  const isLoadingEdit = Boolean(isEdit && tenureId && !editingTenure && loadingTenures)

  const showCabinetField =
    !isReign &&
    affiliationTrack !== 'MILITARY' &&
    ((!isHeadPositionType &&
      (countryId || historicalCountryId) &&
      effectiveCabinetOptions.length > 0) ||
      Boolean(selectedCabinetIds.length > 0 || initialCabinetId))

  const showDepartmentField =
    !isReign &&
    affiliationTrack === 'OTHER' &&
    (Boolean(countryId || historicalCountryId) ||
      Boolean(administrationDepartmentId || initialAdministrationDepartmentId))

  const showPartyField =
    !isReign &&
    (Boolean((countryId || historicalCountryId) && politicalPartyOptions.length > 0) ||
      Boolean(partyId))

  const requiredStepChecklist = [
    ...(countryRequired ? [{ key: 'country', filled: hasCountry }] : []),
    { key: 'position', filled: hasPosition },
    { key: 'start', filled: hasStartDate },
  ]
  const filledRequiredCount = requiredStepChecklist.filter(
    (stepItem) => stepItem.filled,
  ).length
  const totalRequiredCount = requiredStepChecklist.length
  const requiredProgressRatio =
    totalRequiredCount > 0 ? filledRequiredCount / totalRequiredCount : 1
  const isBasicSectionComplete = missingRequired.length === 0

  const filledLinkSectionCount = [
    Boolean(appointmentMethod || appointmentDetail.trim()),
    Boolean(endReason || endReasonDetail.trim()),
    Boolean(linkedAccessionEvent),
    showCabinetField && selectedCabinetIds.length > 0,
    !isReign && Boolean(electionCandidacyId),
    showPartyField && Boolean(partyId),
    showDepartmentField && Boolean(administrationDepartmentId),
    Boolean(notes.trim()),
  ].filter(Boolean).length

  const sectionJumpItems = useMemo(
    () => [
      {
        id: TENURE_SECTION_LINKS[0].id,
        label: TENURE_SECTION_LINKS[0].label,
        badge: isBasicSectionComplete ? '✓' : null,
      },
      {
        id: TENURE_SECTION_LINKS[1].id,
        label: TENURE_SECTION_LINKS[1].label,
        badge:
          filledLinkSectionCount > 0 ? String(filledLinkSectionCount) : null,
      },
    ],
    [isBasicSectionComplete, filledLinkSectionCount],
  )

  /** 저장 대상 값 전부 — 기준선과 다르면 미저장 변경. UI 상태(드롭다운 열림 등)는 넣지 않는다. */
  const formSnapshot = JSON.stringify([
    affiliationTrack,
    countryId,
    historicalCountryId,
    positionDefinitionId,
    presetPositionType,
    title,
    titleEn,
    rankTitle,
    partyId,
    militaryUnitId,
    start,
    end,
    regnalName,
    linkedAccessionEvent?.id ?? null,
    ordinalNumber,
    subTermNumber,
    dynastyOrdinal,
    appointmentMethod,
    appointmentDetail,
    endReason,
    endReasonDetail,
    notes,
    showOnEvents,
    selectedCabinetIds,
    administrationDepartmentId,
    chamberId,
    electionCandidacyId,
  ])
  latestSnapshotRef.current = formSnapshot
  const isDirty = dirtyBaselineRef.current !== null && dirtyBaselineRef.current !== formSnapshot

  /** 첫 조작 직전 값을 기준선으로 — 캡처 단계 핸들러라 아직 바뀌기 전 렌더의 스냅숏이다 */
  const captureDirtyBaseline = () => {
    if (dirtyBaselineRef.current !== null || isLoadingEdit) return
    dirtyBaselineRef.current = latestSnapshotRef.current
  }

  /** 닫기(Esc·오버레이·X·취소 공통) — 미저장 변경이 있으면 확인부터. '등록 후 계속' 저장분은 여기서 통지 */
  const requestClose = async () => {
    if (submitting) return
    if (
      isDirty &&
      !(await confirm({
        title: '확인',
        message: isEdit ? EDIT_LEAVE_MESSAGE : CREATE_LEAVE_MESSAGE,
      }))
    ) {
      return
    }
    dirtyBaselineRef.current = null
    const hadPendingSuccess = pendingSuccessRef.current
    pendingSuccessRef.current = false
    onClose()
    if (hadPendingSuccess) onSuccess?.()
  }

  const handleResetForm = async () => {
    if (submitting) return
    if (isDirty && !(await confirm({ title: '초기화 확인', message: RESET_CONFIRM_MESSAGE }))) {
      return
    }
    resetForm()
    dirtyBaselineRef.current = null
    setActiveSectionId(TENURE_SECTION_LINKS[0].id)
    scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' })
  }

  const requestSubmit = useCallback(
    ({ continueAfterSave }: { continueAfterSave: boolean }) => {
      continueAfterSaveRef.current = continueAfterSave && !isEdit
      const form = document.getElementById(FORM_ID) as HTMLFormElement | null
      form?.requestSubmit()
    },
    [isEdit],
  )

  useModalSubmitShortcut({
    enabled: open && !submitDisabled && !deleteConfirmOpen,
    scrollContainerRef,
    onSubmit: requestSubmit,
  })

  const focusField = (fieldId: string) => {
    const container = document.getElementById(fieldId)
    const target =
      container?.matches('button, input')
        ? container
        : container?.querySelector<HTMLElement>('input, button')
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    ;(target as HTMLElement | null | undefined)?.focus()
  }

  const scrollToSection = (sectionId: string) => {
    setActiveSectionId(sectionId)
    document.getElementById(sectionId)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const handleFormScroll = (scrollEvent: React.UIEvent<HTMLDivElement>) => {
    const currentId = activeSectionAt(
      scrollEvent.currentTarget,
      TENURE_SECTION_LINKS.map((sectionItem) => sectionItem.id),
    )
    setActiveSectionId((previousId) =>
      previousId === currentId ? previousId : currentId,
    )
  }

  const personDisplayName = personDetail
    ? getPersonDisplayName(personDetail)
    : ''

  const selectedPolityLabel =
    selectedHistoricalCountry?.name ?? selectedModernCountry?.name ?? ''

  const aiSeedText = useMemo(() => {
    const posText =
      selectedDef?.title?.trim() ||
      (title.trim() ? title.trim() : isReign ? '군주 재위' : '')
    return [personDisplayName, selectedPolityLabel, posText]
      .filter(Boolean)
      .join(' ')
  }, [personDisplayName, selectedPolityLabel, selectedDef?.title, title, isReign])

  const aiExamples = useMemo(() => {
    const list: Array<{ label: string; value: string }> = []
    if (personDisplayName) {
      list.push({
        label: `${personDisplayName} 대표 ${isReign ? '재위' : '재임'}`,
        value: `${personDisplayName}${selectedPolityLabel ? ` (${selectedPolityLabel})` : ''} ${isReign ? '군주 재위 이력' : '대표 관직·재임 이력'}`,
      })
    }
    if (isReign) {
      list.push(
        {
          label: '세종 제4대 국왕',
          value: '조선 제4대 국왕 세종 (1418~1450, 태종의 양위로 즉위)',
        },
        {
          label: '루이 14세 국왕',
          value: '프랑스 부르봉 왕조 루이 14세 국왕 재위 (1643~1715)',
        },
        {
          label: '강희제 황제',
          value: '청나라 제4대 황제 강희제 재위 (1661~1722)',
        },
      )
    } else {
      list.push(
        {
          label: '루스벨트 미 대통령',
          value: '프랭클린 루스벨트 미국 제32대 대통령 (1933~1945, 민주당)',
        },
        {
          label: '이순신 삼도수군통제사',
          value: '이순신 조선 삼도수군통제사 재임 (1593~1597)',
        },
        {
          label: '비스마르크 제국수상',
          value: '오토 폰 비스마르크 독일 제국 초대 제국수상 재임 (1871~1890)',
        },
      )
    }
    return list.slice(0, 4)
  }, [personDisplayName, selectedPolityLabel, isReign])

  const toggleAiPanel = () => {
    setAiPanelOpen((prev) => {
      const next = !prev
      if (next) {
        scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' })
      }
      return next
    })
  }

  const handleUndoAiAssist = () => {
    if (!aiUndoSnapshot) return
    const snap = aiUndoSnapshot
    userTouchedPositionRef.current = snap.userTouchedPosition
    userTouchedAppointmentRef.current = snap.userTouchedAppointment
    userTouchedChamberRef.current = snap.userTouchedChamber
    setAffiliationTrack(snap.affiliationTrack)
    setMonarchicalMode(snap.monarchicalMode)
    setCountryId(snap.countryId)
    setHistoricalCountryId(snap.historicalCountryId)
    setPositionDefinitionId(snap.positionDefinitionId)
    setAiPinnedDefinition(snap.aiPinnedDefinition)
    setAiPinnedDept(snap.aiPinnedDept)
    setAiPinnedUnit(snap.aiPinnedUnit)
    setAiPinnedParty(snap.aiPinnedParty)
    setAiPinnedChamber(snap.aiPinnedChamber)
    setAiPinnedCabinet(snap.aiPinnedCabinet)
    setPresetPositionType(snap.presetPositionType)
    setTitle(snap.title)
    setTitleEn(snap.titleEn)
    setManualEntryOpen(snap.manualEntryOpen)
    setSpecificTitleOpen(snap.specificTitleOpen)
    setRankTitle(snap.rankTitle)
    setPartyId(snap.partyId)
    setMilitaryUnitId(snap.militaryUnitId)
    setSelectedCabinetIds(snap.selectedCabinetIds)
    setAdministrationDepartmentId(snap.administrationDepartmentId)
    setChamberId(snap.chamberId)
    setStart(snap.start)
    setEnd(snap.end)
    setRegnalName(snap.regnalName)
    setLinkedAccessionEvent(snap.linkedAccessionEvent)
    setOrdinalNumber(snap.ordinalNumber)
    setSubTermNumber(snap.subTermNumber)
    setDynastyOrdinal(snap.dynastyOrdinal)
    setAppointmentMethod(snap.appointmentMethod)
    setAppointmentDetail(snap.appointmentDetail)
    setEndReason(snap.endReason)
    setEndReasonDetail(snap.endReasonDetail)
    setNotes(snap.notes)
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    notify.info('AI 초안 적용 전 상태로 되돌렸습니다.')
  }

  const runTenureAiAssist = async (
    promptOrText: string,
    preferredModel?: string,
    options?: {
      /** 이미 받은 초안 — 있으면 AI를 다시 부르지 않고 이걸 채운다 */
      presetResponse?: TenureFormAssistResponse
      /** 이미 채워진 칸(국가 프리필·기본 칭호)도 덮어쓴다 */
      overwrite?: boolean
    },
  ) => {
    const trimmed = promptOrText.trim()
    if (!trimmed) {
      notify.error('재임·재위 키워드나 설명을 입력해 주세요.')
      return
    }
    setAiLoading(true)
    setAiErrorMessage(null)
    try {
      const res = options?.presetResponse ?? await assistTenureForm({
        promptOrText: trimmed,
        personId: personId || null,
        personName: personDisplayName || null,
        countryId: countryId || null,
        historicalCountryId: historicalCountryId || null,
        monarchicalHint: isReign,
        preferredModel,
      })

      setAiDiagnostics(res.diagnostics ?? [])

      captureDirtyBaseline()

      setAiUndoSnapshot({
        affiliationTrack,
        monarchicalMode,
        countryId,
        historicalCountryId,
        positionDefinitionId,
        aiPinnedDefinition,
        aiPinnedDept,
        aiPinnedUnit,
        aiPinnedParty,
        aiPinnedChamber,
        aiPinnedCabinet,
        presetPositionType,
        title,
        titleEn,
        manualEntryOpen,
        specificTitleOpen,
        rankTitle,
        partyId,
        militaryUnitId,
        selectedCabinetIds: [...selectedCabinetIds],
        administrationDepartmentId,
        chamberId,
        start: { ...start },
        end: { ...end },
        regnalName,
        linkedAccessionEvent: linkedAccessionEvent
          ? { ...linkedAccessionEvent }
          : null,
        ordinalNumber,
        subTermNumber,
        dynastyOrdinal,
        appointmentMethod,
        appointmentDetail,
        endReason,
        endReasonDetail,
        notes,
        userTouchedPosition: userTouchedPositionRef.current,
        userTouchedAppointment: userTouchedAppointmentRef.current,
        userTouchedChamber: userTouchedChamberRef.current,
      })

      const overwrite = options?.overwrite ?? aiOverwriteExisting
      const filledLabels: string[] = []

      // 1) 국가·역사국가 반영
      const hasExistingPolity = Boolean(countryId || historicalCountryId)
      if (
        (overwrite || !hasExistingPolity) &&
        (res.matchedHistoricalCountryId || res.matchedCountryId)
      ) {
        if (res.matchedHistoricalCountryId) {
          setCountryId('')
          setHistoricalCountryId(res.matchedHistoricalCountryId)
        } else if (res.matchedCountryId) {
          setCountryId(res.matchedCountryId)
          setHistoricalCountryId(null)
        }
        filledLabels.push(res.matchedCountryName || '국가')
      }

      // 2) 소속 트랙·군주 모드 및 직위 정의 반영
      const hasExistingPosition = Boolean(positionDefinitionId || title.trim())
      if (overwrite || !hasExistingPosition) {
        userTouchedPositionRef.current = true
        setAffiliationTrack(res.affiliationTrack)
        setMonarchicalMode(res.isMonarchical)
        setNewPosOpen(false)
        setLocalTitleOpen(false)

        if (res.matchedPositionDefinition) {
          setAiPinnedDefinition({
            id: res.matchedPositionDefinition.id,
            title: res.matchedPositionDefinition.title,
            titleEn: res.matchedPositionDefinition.titleEn,
            positionType: res.matchedPositionDefinition.positionType,
            isMonarchical: res.matchedPositionDefinition.isMonarchical,
            isGeneric: res.matchedPositionDefinition.isGeneric,
          })
          setPositionDefinitionId(res.matchedPositionDefinition.id)
          setPresetPositionType(null)
          if (res.customTitle) {
            setTitle(res.customTitle)
            setSpecificTitleOpen(!res.matchedPositionDefinition.isGeneric)
            setManualEntryOpen(res.matchedPositionDefinition.isGeneric)
          } else {
            setTitle('')
            setSpecificTitleOpen(false)
            setManualEntryOpen(false)
          }
          setTitleEn(
            res.customTitleEn ?? res.matchedPositionDefinition.titleEn ?? '',
          )
          filledLabels.push(res.matchedPositionDefinition.title)
        } else if (res.customTitle) {
          setAiPinnedDefinition(null)
          setPositionDefinitionId(null)
          setPresetPositionType(res.positionType)
          setTitle(res.customTitle)
          setTitleEn(res.customTitleEn ?? '')
          setManualEntryOpen(true)
          setSpecificTitleOpen(false)
          filledLabels.push(res.customTitle)
        }
      }

      // 3) 기간 반영
      if ((overwrite || !start.year.trim()) && res.start.year != null) {
        setStart({
          era: res.start.era,
          year: String(res.start.year),
          month: res.start.month != null ? String(res.start.month) : '',
          day: res.start.day != null ? String(res.start.day) : '',
        })
        filledLabels.push(res.isMonarchical ? '즉위일' : '취임일')
      }
      if (overwrite || !end.year.trim()) {
        if (res.isOngoing) {
          if (overwrite) setEnd(emptyPartialDateParts())
        } else if (res.end.year != null) {
          setEnd({
            era: res.end.era,
            year: String(res.end.year),
            month: res.end.month != null ? String(res.end.month) : '',
            day: res.end.day != null ? String(res.end.day) : '',
          })
          filledLabels.push(res.isMonarchical ? '퇴위일' : '퇴임일')
        }
      }

      // 4) 대수·기수·왕호·왕조 서수·계급 반영
      if ((overwrite || !ordinalNumber.trim()) && res.ordinal != null) {
        setOrdinalNumber(String(res.ordinal))
        filledLabels.push(`제${res.ordinal}대`)
      }
      if ((overwrite || !subTermNumber.trim()) && res.subTermNumber != null) {
        setSubTermNumber(String(res.subTermNumber))
      }
      if (res.isMonarchical) {
        if ((overwrite || !regnalName.trim()) && res.regnalName) {
          setRegnalName(res.regnalName)
          filledLabels.push(`왕호(${res.regnalName})`)
        }
        if (
          (overwrite || !dynastyOrdinal.trim()) &&
          res.dynastyOrdinal != null
        ) {
          setDynastyOrdinal(String(res.dynastyOrdinal))
        }
      } else if ((overwrite || !rankTitle.trim()) && res.rankTitle) {
        setRankTitle(res.rankTitle)
        filledLabels.push('계급')
      }

      // 5) 소속 부처·군부대·정당·의회·내각·취임사건 반영
      if (
        !res.isMonarchical &&
        (overwrite || !administrationDepartmentId) &&
        res.matchedDepartmentId
      ) {
        if (res.matchedDepartmentName) {
          setAiPinnedDept({
            id: res.matchedDepartmentId,
            name: res.matchedDepartmentName,
          })
        }
        setAdministrationDepartmentId(res.matchedDepartmentId)
        filledLabels.push('소속 부처')
      }
      if (
        !res.isMonarchical &&
        (overwrite || !militaryUnitId) &&
        res.matchedMilitaryUnitId
      ) {
        if (res.matchedMilitaryUnitName) {
          setAiPinnedUnit({
            id: res.matchedMilitaryUnitId,
            name: res.matchedMilitaryUnitName,
          })
        }
        setMilitaryUnitId(res.matchedMilitaryUnitId)
        filledLabels.push('소속 부대')
      }
      if (
        !res.isMonarchical &&
        (overwrite || !partyId) &&
        res.matchedPartyId
      ) {
        if (res.matchedPartyName) {
          setAiPinnedParty({
            id: res.matchedPartyId,
            name: res.matchedPartyName,
          })
        }
        setPartyId(res.matchedPartyId)
        filledLabels.push('소속 정당')
      }
      if (
        !res.isMonarchical &&
        res.positionType === 'LEGISLATOR' &&
        (overwrite || !chamberId) &&
        res.matchedChamberId
      ) {
        userTouchedChamberRef.current = true
        if (res.matchedChamberName) {
          setAiPinnedChamber({
            id: res.matchedChamberId,
            name: res.matchedChamberName,
          })
        }
        setChamberId(res.matchedChamberId)
        filledLabels.push('소속 의회')
      }
      if (
        !res.isMonarchical &&
        res.positionType !== 'HEAD_OF_STATE' &&
        res.positionType !== 'HEAD_OF_GOVERNMENT' &&
        (overwrite || selectedCabinetIds.length === 0) &&
        res.matchedCabinetId
      ) {
        if (res.matchedCabinetName) {
          setAiPinnedCabinet({
            id: res.matchedCabinetId,
            name: res.matchedCabinetName,
          })
        }
        setSelectedCabinetIds([res.matchedCabinetId])
        filledLabels.push('행정부')
      }
      if (
        (overwrite || !linkedAccessionEvent) &&
        res.matchedAccessionEvent
      ) {
        setLinkedAccessionEvent(res.matchedAccessionEvent)
        filledLabels.push('즉위·취임 사건')
      }

      // 6) 취임·퇴임 경위 및 비고 반영
      if ((overwrite || !appointmentMethod) && res.appointmentMethod) {
        userTouchedAppointmentRef.current = true
        setAppointmentMethod(res.appointmentMethod)
      }
      if (
        (overwrite || !appointmentDetail.trim()) &&
        res.appointmentDetail
      ) {
        setAppointmentDetail(res.appointmentDetail)
        filledLabels.push(res.isMonarchical ? '즉위 경위' : '취임 경위')
      }
      if (!res.isOngoing) {
        if ((overwrite || !endReason) && res.endReason) {
          setEndReason(res.endReason)
        }
        if ((overwrite || !endReasonDetail.trim()) && res.endReasonDetail) {
          setEndReasonDetail(res.endReasonDetail)
          filledLabels.push(res.isMonarchical ? '퇴위 경위' : '퇴임 경위')
        }
      } else if (overwrite) {
        setEndReason('')
        setEndReasonDetail('')
      }
      if ((overwrite || !notes.trim()) && res.notes) {
        setNotes(res.notes)
        filledLabels.push('비고')
      }

      const summaryText =
        filledLabels.length > 0
          ? `${filledLabels.slice(0, 6).join(' · ')}${filledLabels.length > 6 ? ` 외 ${filledLabels.length - 6}개` : ''} 칸을 AI 초안으로 채웠습니다.`
          : '분석 결과를 확인했습니다. (이미 입력된 칸은 보존됨)'
      setAiLastSummary(
        res.fallbackNotice ? `${summaryText} (${res.fallbackNotice})` : summaryText,
      )
      if (res.errorDetail) {
        setAiErrorMessage(res.fallbackNotice || res.errorDetail)
        setAiPanelOpen(true)
        notify.error(res.fallbackNotice || res.errorDetail)
      } else {
        setAiPanelOpen(false)
        notify.success(summaryText)
      }
    } catch (err: unknown) {
      const msg = getApiErrorMessage(
        err,
        'AI 재임·재위 초안 생성에 실패했습니다.',
      )
      setAiErrorMessage(msg)
      setAiDiagnostics([msg])
      setAiPanelOpen(true)
      notify.error(msg)
    } finally {
      setAiLoading(false)
    }
  }

  /*
   * 받은 초안으로 채워 열기 — 열릴 때 한 번. 이 효과는 위의 '열 때 초기화·국가 프리필' 효과들보다 뒤에 선언돼
   * 같은 커밋에서 나중에 돈다. 적용이 직위를 '사용자가 고름'으로 표시하므로 기본 칭호('국왕')가 덮지 않는다.
   */
  const initialAiDraftAppliedRef = useRef(false)
  useEffect(() => {
    if (!open) {
      initialAiDraftAppliedRef.current = false
      return
    }
    if (isEdit || !initialAiDraft || initialAiDraftAppliedRef.current) return
    initialAiDraftAppliedRef.current = true
    void runTenureAiAssist(initialAiDraft.prompt, undefined, {
      presetResponse: initialAiDraft.response,
      overwrite: true,
    })
    // runTenureAiAssist는 렌더마다 새로 만들어진다 — 의존성에서 빼고 열릴 때 한 번만 돌린다
  }, [open, isEdit, initialAiDraft])

  const basicGroupNode = (
    <FormGroup aria-labelledby="tenure-form-group-basic">
      <TenureGroupHeaderTitle
        id="tenure-form-group-basic"
        aria-label="기본 정보"
        $done={isBasicSectionComplete}
        $reign={isReign}
      >
        <TenureStepCircle
          aria-hidden="true"
          $done={isBasicSectionComplete}
          $reign={isReign}
        >
          {isBasicSectionComplete ? '✓' : '1'}
        </TenureStepCircle>
        <span>기본 정보</span>
        {isReign && (
          <TenureGroupTrailingBadge $tone="reign" aria-hidden="true">
            <LuCrown size={11.5} />
            <span>군주 재위</span>
          </TenureGroupTrailingBadge>
        )}
      </TenureGroupHeaderTitle>

                  {/* 인물 — 국가 카드와 동일한 톤의 요약 카드 */}
                  {(personDetail ||
                    (initialAdministrationDepartmentId &&
                      initialAdministrationDepartmentName) ||
                    (initialMilitaryUnitId && initialMilitaryUnitName)) && (
                    <FieldRow>
                      <FieldLabel as="span">인물</FieldLabel>
                      <FieldControl>
                        <PersonContextCard>
                          {personDetail && (
                            <PersonChip>
                              <PersonChipThumb aria-hidden>
                                {(personDetail as { profileImageUrl?: string | null })
                                  .profileImageUrl && !personImageError ? (
                                  <img
                                    src={
                                      getUploadImageUrl(
                                        (personDetail as { profileImageUrl?: string })
                                          .profileImageUrl,
                                      ) ||
                                      (personDetail as { profileImageUrl?: string })
                                        .profileImageUrl
                                    }
                                    alt=""
                                    onError={() => setPersonImageError(true)}
                                  />
                                ) : (
                                  <FiUser size={16} />
                                )}
                              </PersonChipThumb>
                              <span style={{ fontWeight: 600 }}>
                                {getPersonDisplayName(personDetail)}
                                {personDetail.primaryLabel && (
                                  <PersonPrimaryLabel>
                                    {' '}
                                    · {personDetail.primaryLabel}
                                  </PersonPrimaryLabel>
                                )}
                              </span>
                            </PersonChip>
                          )}
                          <PersonMetaRight>
                            {personLifespanRef && (
                              <PersonLifespanBadge>
                                {personLifespanRef.summary}
                              </PersonLifespanBadge>
                            )}
                            {initialAdministrationDepartmentId &&
                              initialAdministrationDepartmentName && (
                                <DepartmentBadge title="소속 부처">
                                  {initialAdministrationDepartmentName}
                                </DepartmentBadge>
                              )}
                            {initialMilitaryUnitId && initialMilitaryUnitName && (
                              <DepartmentBadge title="소속 사령부·부대">
                                {initialMilitaryUnitName}
                              </DepartmentBadge>
                            )}
                          </PersonMetaRight>
                        </PersonContextCard>
                        <AiInlineQuickFillButton
                          visible={
                            !isEdit &&
                            !aiPanelOpen &&
                            Boolean(personDisplayName) &&
                            !hasStartDate
                          }
                          loading={aiLoading}
                          subjectLabel={personDisplayName}
                          onClick={() => {
                            void runTenureAiAssist(
                              aiSeedText || `${personDisplayName} ${recordNoun}`,
                            )
                          }}
                        />
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 국가·정체 — 사건 등록 모달 '참여국' 카드 형태(이모지 없이 깔끔한 정보 카드) + 소속 국가 빠른 선택 */}
                  <FieldRow>
                    <FieldLabel as="span">
                      국가·정체
                      {countryRequired ? (
                        <Required aria-label="필수" />
                      ) : (
                        <OptionalTag>(선택)</OptionalTag>
                      )}
                    </FieldLabel>
                    <FieldControl>
                      {selectedHistoricalCountry || selectedModernCountry ? (
                        <CountryParticipantCard>
                          <CountryCardMain
                            type="button"
                            onClick={() => setCountryModalOpen(true)}
                            title="클릭하여 국가 변경"
                          >
                            <CountryCardName>
                              {selectedHistoricalCountry
                                ? `${selectedHistoricalCountry.name}${
                                    selectedHistoricalPeriodLabel
                                      ? ` (${selectedHistoricalPeriodLabel})`
                                      : ''
                                  }`
                                : (selectedModernCountry?.name ?? '')}
                            </CountryCardName>
                            <CountryCardMeta>
                              <TriggerKindTag $historical={!!selectedHistoricalCountry}>
                                {selectedHistoricalCountry ? '역사적 국가' : '현대 국가'}
                              </TriggerKindTag>
                              {selectedHistoricalCountry?.enName && (
                                <CountryCardSubText>
                                  {selectedHistoricalCountry.enName}
                                </CountryCardSubText>
                              )}
                              {!selectedHistoricalCountry && selectedModernCountry && (
                                <CountryCardSubText>
                                  {[
                                    selectedModernCountry.isoCode,
                                    selectedModernCountry.enName,
                                    selectedModernCountry.capital,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </CountryCardSubText>
                              )}
                            </CountryCardMeta>
                          </CountryCardMain>
                          <CountryCardActions>
                            <CountryCardChangeBtn
                              type="button"
                              onClick={() => setCountryModalOpen(true)}
                            >
                              변경
                            </CountryCardChangeBtn>
                            <CountryCardRemoveBtn
                              type="button"
                              aria-label="국가 선택 해제"
                              title="국가 선택 해제"
                              onClick={() => {
                                setCountryId('')
                                setHistoricalCountryId(null)
                                releasePositionOnCountryChange()
                              }}
                            >
                              <FiX size={14} />
                            </CountryCardRemoveBtn>
                          </CountryCardActions>
                        </CountryParticipantCard>
                      ) : (
                        <SelectTriggerButton
                          id={TENURE_FIELD_IDS.country}
                          type="button"
                          onClick={() => setCountryModalOpen(true)}
                          $hasValue={false}
                        >
                          <span>국가 선택 (현대 국가 · 역사적 국가)</span>
                          <FiChevronDown size={18} />
                        </SelectTriggerButton>
                      )}

                      {personAffiliatedPolities.length > 0 && (
                        <AffiliatedPolityBar>
                          <AffiliatedPolityLabel>인물 소속 국가:</AffiliatedPolityLabel>
                          {personAffiliatedPolities.map((polity) => {
                            const isActive = polity.isHistorical
                              ? historicalCountryId === polity.id && !countryId
                              : countryId === polity.id && !historicalCountryId
                            return (
                              <AffiliatedPolityChip
                                key={polity.key}
                                type="button"
                                aria-label={polity.name}
                                $active={isActive}
                                onClick={() => {
                                  if (polity.isHistorical) {
                                    if (historicalCountryId !== polity.id || countryId) {
                                      setCountryId('')
                                      setHistoricalCountryId(polity.id)
                                      releasePositionOnCountryChange()
                                    }
                                  } else {
                                    if (countryId !== polity.id || historicalCountryId) {
                                      setCountryId(polity.id)
                                      setHistoricalCountryId(null)
                                      releasePositionOnCountryChange()
                                    }
                                  }
                                }}
                              >
                                <span>{polity.name}</span>
                                {polity.periodText && (
                                  <CountryCardSubText style={{ fontSize: 11 }}>
                                    {polity.periodText}
                                  </CountryCardSubText>
                                )}
                              </AffiliatedPolityChip>
                            )
                          })}
                        </AffiliatedPolityBar>
                      )}
                    </FieldControl>
                  </FieldRow>

                  {/* 소속 구분 — 각료 추가(isMinisterFlow) 시 군정/민간 부처·무임소 트랙만 표시하여 군령 지휘관 오등록 및 내각 연결 유실 방지 */}
                  <FieldRow>
                    <FieldLabel as="span">소속 구분</FieldLabel>
                    <FieldControl>
                      <TrackGrid role="radiogroup" aria-label="소속 구분">
                        {(isMinisterFlow
                          ? AFFILIATION_TRACK_OPTIONS.filter(
                              (opt) =>
                                opt.value === 'DEPARTMENT' || opt.value === 'OTHER',
                            )
                          : AFFILIATION_TRACK_OPTIONS
                        ).map((trackOption) => {
                          const isTrackActive = affiliationTrack === trackOption.value
                          const isHeadReignActive =
                            isTrackActive && trackOption.value === 'HEAD' && isReign
                          return (
                            <TrackCardBtn
                              key={trackOption.value}
                              type="button"
                              role="radio"
                              aria-checked={isTrackActive}
                              $active={isTrackActive}
                              $reignTone={isHeadReignActive}
                              onClick={() => handleTrackChange(trackOption.value)}
                            >
                              <TrackCardTitle>{trackOption.label}</TrackCardTitle>
                              <TrackCardSub>{trackOption.subLabel}</TrackCardSub>
                            </TrackCardBtn>
                          )
                        })}
                      </TrackGrid>
                      {affiliationTrack === 'HEAD' && (
                        <ReignModeSwitchBar
                          role="group"
                          aria-label="원수·수반 기록 유형"
                        >
                          <ReignModeOptionBtn
                            id="tenure-monarch-mode-toggle"
                            type="button"
                            aria-label="군주 재위"
                            $tone="reign"
                            $active={isReign}
                            aria-pressed={isReign}
                            onClick={() => {
                              if (!isReign) {
                                setMonarchicalMode(true)
                              }
                            }}
                          >
                            <ReignModeOptionIcon
                              $active={isReign}
                              $tone="reign"
                              aria-hidden="true"
                            >
                              <LuCrown size={14} />
                            </ReignModeOptionIcon>
                            <ReignModeOptionBody>
                              <ReignModeOptionTitle
                                $active={isReign}
                                $tone="reign"
                              >
                                군주 재위
                              </ReignModeOptionTitle>
                              <ReignModeOptionDesc>
                                국왕·황제·천황 · 왕호·왕조 서수
                              </ReignModeOptionDesc>
                            </ReignModeOptionBody>
                          </ReignModeOptionBtn>
                          <ReignModeOptionBtn
                            type="button"
                            aria-label="국가원수 · 정부수반 재임"
                            $tone="office"
                            $active={!isReign}
                            aria-pressed={!isReign}
                            onClick={() => {
                              if (isReign) {
                                setMonarchicalMode(false)
                                if (selectedDef?.isMonarchical) {
                                  setPositionDefinitionId(null)
                                }
                              }
                            }}
                          >
                            <ReignModeOptionIcon
                              $active={!isReign}
                              $tone="office"
                              aria-hidden="true"
                            >
                              <FiBriefcase size={13.5} />
                            </ReignModeOptionIcon>
                            <ReignModeOptionBody>
                              <ReignModeOptionTitle
                                $active={!isReign}
                                $tone="office"
                              >
                                국가원수 · 정부수반 재임
                              </ReignModeOptionTitle>
                              <ReignModeOptionDesc>
                                대통령·총리·수상 · 대수·내각·정당
                              </ReignModeOptionDesc>
                            </ReignModeOptionBody>
                          </ReignModeOptionBtn>
                        </ReignModeSwitchBar>
                      )}
                    </FieldControl>
                  </FieldRow>

                  {/* 중앙부처·행정기관 트랙: 부처 선택 + 빠른 보직 칩 + 즉석 부처 생성 */}
                  {!isReign && affiliationTrack === 'DEPARTMENT' && (
                    <FieldRow>
                      <FieldLabel as="span">
                        소속 부처·기관<OptionalTag>(선택)</OptionalTag>
                      </FieldLabel>
                      <FieldControl>
                        {departmentOptions.length > 0 && (
                          <CustomDropbox
                            ariaLabel="소속 기관·부처"
                            value={administrationDepartmentId ?? ''}
                            placeholder="중앙부처·행정기관 선택 (예: 국방부, 외무성, 병조)"
                            options={[
                              { value: '', label: '선택 안 함 (특정 부처 미지정)' },
                              ...departmentOptions,
                            ]}
                            onChange={(nextValue) =>
                              setAdministrationDepartmentId(nextValue || null)
                            }
                            searchable={departmentOptions.length >= 6}
                            searchPlaceholder="부처·기관 검색..."
                          />
                        )}
                        <AffiliatedPolityBar>
                          <AffiliatedPolityLabel>빠른 보직 선택:</AffiliatedPolityLabel>
                          {DEPARTMENT_ROLE_PRESETS.map((presetItem) => (
                            <AffiliatedPolityChip
                              key={presetItem.label}
                              type="button"
                              onClick={() => applyDepartmentRolePreset(presetItem)}
                            >
                              {presetItem.label}
                            </AffiliatedPolityChip>
                          ))}
                        </AffiliatedPolityBar>
                        {!newDeptOpen && (countryId || historicalCountryId) && (
                          <FieldHint>
                            {departmentOptions.length === 0
                              ? '이 국가에 등록된 중앙부처·행정기관이 아직 없습니다. '
                              : '찾는 부처·기관이 목록에 없으면 '}
                            <LocalTitleLink
                              type="button"
                              onClick={() => {
                                setNewDeptKind('MINISTRY')
                                setNewDeptOpen(true)
                              }}
                            >
                              + 새 부처·기관 바로 만들기
                            </LocalTitleLink>
                          </FieldHint>
                        )}
                        {newDeptOpen && (
                          <ManualEntryGroup>
                            <ManualEntryCaption>
                              새 부처·기관 등록 (
                              {selectedHistoricalCountry?.name ??
                                selectedModernCountry?.name ??
                                '선택 국가'}
                              ){' '}
                              <LocalTitleLink
                                type="button"
                                style={{ marginLeft: 8 }}
                                onClick={() => setNewDeptOpen(false)}
                              >
                                닫기
                              </LocalTitleLink>
                            </ManualEntryCaption>
                            <SubFieldPair>
                              <ManualEntryField>
                                기관·부처명 (한글) *
                                <Input
                                  autoFocus
                                  value={newDeptName}
                                  onChange={(changeEvent) =>
                                    setNewDeptName(changeEvent.target.value)
                                  }
                                  placeholder="예: 국방부, 외무성, 내무부, 병조"
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                영문/원어명 (선택)
                                <Input
                                  value={newDeptNameEn}
                                  onChange={(changeEvent) =>
                                    setNewDeptNameEn(changeEvent.target.value)
                                  }
                                  placeholder="예: Ministry of National Defence"
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                            <SubFieldPair>
                              <ManualEntryField>
                                기관 유형 *
                                <CustomDropbox
                                  ariaLabel="새 기관 유형"
                                  value={newDeptKind}
                                  placeholder="기관 유형 선택"
                                  options={INLINE_DEPARTMENT_KIND_OPTIONS}
                                  onChange={(nextValue) => {
                                    if (nextValue) setNewDeptKind(nextValue)
                                  }}
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                기능 분야 (선택)
                                <CustomDropbox
                                  ariaLabel="새 기관 기능 분야"
                                  value={newDeptCategoryId}
                                  placeholder="분야 선택 (국방, 외교, 재정 등)"
                                  options={[
                                    { value: '', label: '분야 미지정' },
                                    ...(
                                      departmentCategories as Array<{
                                        id: string
                                        name: string
                                        nameEn?: string | null
                                      }>
                                    ).map((categoryItem) => ({
                                      value: categoryItem.id,
                                      label: categoryItem.name,
                                      description: categoryItem.nameEn ?? undefined,
                                    })),
                                  ]}
                                  onChange={(nextValue) => setNewDeptCategoryId(nextValue)}
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                            <LocalTitleActions>
                              <LocalTitleSubmit
                                type="button"
                                disabled={newDeptSaving || !newDeptName.trim()}
                                onClick={() => void handleCreateInlineDepartment()}
                              >
                                {newDeptSaving ? '생성 중…' : '부처 생성 후 선택'}
                              </LocalTitleSubmit>
                              <LocalTitleCancel
                                type="button"
                                disabled={newDeptSaving}
                                onClick={() => setNewDeptOpen(false)}
                              >
                                취소
                              </LocalTitleCancel>
                            </LocalTitleActions>
                          </ManualEntryGroup>
                        )}
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 군사 사령부·부대 트랙: MilitaryUnit 선택 + 빠른 지휘 보직 칩 + 즉석 사령부·부대 생성 */}
                  {!isReign && affiliationTrack === 'MILITARY' && (
                    <FieldRow>
                      <FieldLabel as="span">
                        소속 사령부·부대<OptionalTag>(선택)</OptionalTag>
                      </FieldLabel>
                      <FieldControl>
                        {militaryUnitOptions.length > 0 && (
                          <CustomDropbox
                            ariaLabel="소속 군사 사령부·부대"
                            value={militaryUnitId ?? ''}
                            placeholder="사령부·야전군·사단·함대 선택 (예: 국방군 최고사령부, 제6군)"
                            options={[
                              { value: '', label: '선택 안 함 (특정 부대 미지정)' },
                              ...militaryUnitOptions,
                            ]}
                            onChange={(nextValue) => setMilitaryUnitId(nextValue || null)}
                            searchable={militaryUnitOptions.length >= 6}
                            searchPlaceholder="사령부·부대 검색..."
                          />
                        )}
                        <AffiliatedPolityBar>
                          <AffiliatedPolityLabel>빠른 지휘 보직:</AffiliatedPolityLabel>
                          {MILITARY_ROLE_PRESETS.map((roleLabel) => (
                            <AffiliatedPolityChip
                              key={roleLabel}
                              type="button"
                              onClick={() => applyMilitaryRolePreset(roleLabel)}
                            >
                              {roleLabel}
                            </AffiliatedPolityChip>
                          ))}
                        </AffiliatedPolityBar>
                        {!newUnitOpen && (countryId || historicalCountryId) && (
                          <FieldHint>
                            {militaryUnitOptions.length === 0
                              ? '이 국가에 등록된 군사 사령부·부대가 아직 없습니다. '
                              : '찾는 사령부·부대가 목록에 없으면 '}
                            <LocalTitleLink
                              type="button"
                              onClick={() => setNewUnitOpen(true)}
                            >
                              + 새 사령부·부대 바로 만들기
                            </LocalTitleLink>
                          </FieldHint>
                        )}
                        {newUnitOpen && (
                          <ManualEntryGroup>
                            <ManualEntryCaption>
                              새 군사 사령부·부대 등록 (
                              {selectedHistoricalCountry?.name ??
                                selectedModernCountry?.name ??
                                '선택 국가'}
                              ){' '}
                              <LocalTitleLink
                                type="button"
                                style={{ marginLeft: 8 }}
                                onClick={() => setNewUnitOpen(false)}
                              >
                                닫기
                              </LocalTitleLink>
                            </ManualEntryCaption>
                            <SubFieldPair>
                              <ManualEntryField>
                                사령부·부대명 (한글) *
                                <Input
                                  autoFocus
                                  value={newUnitName}
                                  onChange={(changeEvent) =>
                                    setNewUnitName(changeEvent.target.value)
                                  }
                                  placeholder="예: 국방군 최고사령부, 육군최고사령부, 제6군, 연합함대"
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                약칭 (선택)
                                <Input
                                  value={newUnitAbbr}
                                  onChange={(changeEvent) =>
                                    setNewUnitAbbr(changeEvent.target.value)
                                  }
                                  placeholder="예: OKW, OKH, STAVKA, IJN"
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                            <SubFieldPair>
                              <ManualEntryField>
                                부대 유형 *
                                <CustomDropbox
                                  ariaLabel="새 사령부·부대 유형"
                                  value={newUnitType}
                                  placeholder="부대 유형 선택"
                                  options={[...INLINE_MILITARY_UNIT_TYPE_OPTIONS]}
                                  onChange={(nextValue) => {
                                    if (nextValue) {
                                      setNewUnitType(nextValue as MilitaryUnitType)
                                    }
                                  }}
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                군종 *
                                <CustomDropbox
                                  ariaLabel="새 사령부·부대 군종"
                                  value={newUnitBranch}
                                  placeholder="군종 선택"
                                  options={[...INLINE_MILITARY_BRANCH_OPTIONS]}
                                  onChange={(nextValue) => {
                                    if (nextValue) {
                                      setNewUnitBranch(nextValue as MilitaryBranch)
                                    }
                                  }}
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                            <LocalTitleActions>
                              <LocalTitleSubmit
                                type="button"
                                disabled={newUnitSaving || !newUnitName.trim()}
                                onClick={() => void handleCreateInlineMilitaryUnit()}
                              >
                                {newUnitSaving ? '생성 중…' : '사령부·부대 생성 후 선택'}
                              </LocalTitleSubmit>
                              <LocalTitleCancel
                                type="button"
                                disabled={newUnitSaving}
                                onClick={() => setNewUnitOpen(false)}
                              >
                                취소
                              </LocalTitleCancel>
                            </LocalTitleActions>
                          </ManualEntryGroup>
                        )}
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 직책명 — 클릭 시 바로 아래에 검색 가능한 Selectbox 드롭다운 노출 */}
                  <FieldRow>
                    <FieldLabel as="span">
                      {isReign ? '직위·칭호' : '직책명'} <Required aria-label="필수" />
                    </FieldLabel>
                    <FieldControl>
                      <PositionSelectWrap ref={positionDropdownRef}>
                        <TriggerWrap>
                          <SelectTriggerButton
                            id={TENURE_FIELD_IDS.position}
                            type="button"
                            aria-haspopup="listbox"
                            aria-expanded={positionModalOpen}
                            onClick={() => setPositionModalOpen((prev) => !prev)}
                            $hasValue={!!positionDefinitionId || !!title.trim()}
                            $clearable={!!positionDefinitionId || !!title.trim()}
                          >
                            <span>{positionTitleLabel}</span>
                            {(positionDefinitionId || title.trim()) &&
                              POSITION_TYPE_SHORT_LABELS[positionType] && (
                                <TriggerKindTag>
                                  {POSITION_TYPE_SHORT_LABELS[positionType]}
                                </TriggerKindTag>
                              )}
                            {!(positionDefinitionId || title.trim()) && (
                              <FiChevronDown
                                size={18}
                                style={{
                                  transform: positionModalOpen ? 'rotate(180deg)' : 'none',
                                  transition: 'transform 0.15s ease',
                                }}
                              />
                            )}
                          </SelectTriggerButton>
                          {(positionDefinitionId || title.trim()) && (
                            <TriggerClearBtn
                              type="button"
                              aria-label="직책 선택 해제"
                              title="직책 선택 해제"
                              onClick={(event) => {
                                event.stopPropagation()
                                userTouchedPositionRef.current = true
                                setPositionDefinitionId(null)
                                setPresetPositionType(null)
                                setTitle('')
                                setTitleEn('')
                                setManualEntryOpen(false)
                                setSpecificTitleOpen(false)
                                setPositionModalOpen(false)
                              }}
                            >
                              <FiX size={14} />
                            </TriggerClearBtn>
                          )}
                        </TriggerWrap>

                        {positionModalOpen && (
                          <PositionSelectDropdown role="listbox" aria-label="직책명 목록">
                            <PositionSearchHeader>
                              <FiSearch size={14} />
                              <PositionSearchInput
                                ref={positionSearchInputRef}
                                type="text"
                                aria-label="직책명 검색"
                                value={positionQuery}
                                onChange={(e) => setPositionQuery(e.target.value)}
                                placeholder="직책명 검색 (예: 대통령, 국왕, 황제, 총리, 장관...)"
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.preventDefault()
                                    setPositionModalOpen(false)
                                  } else if (e.key === 'Enter') {
                                    e.preventDefault()
                                    if (filteredPositionOptions.length > 0) {
                                      handlePositionSelect(filteredPositionOptions[0].value)
                                    } else if (positionQuery.trim()) {
                                      openNewPositionCreator({ title: positionQuery.trim() })
                                    }
                                  }
                                }}
                              />
                              {positionQuery && (
                                <CountryCardRemoveBtn
                                  type="button"
                                  aria-label="검색어 지우기"
                                  onClick={() => setPositionQuery('')}
                                  style={{ width: 22, height: 22 }}
                                >
                                  <FiX size={13} />
                                </CountryCardRemoveBtn>
                              )}
                            </PositionSearchHeader>

                            <PositionOptionList>
                              {filteredPositionOptions.length === 0 ? (
                                <PositionEmptyBox>
                                  <span>일치하는 직책이 없습니다.</span>
                                  {positionQuery.trim() && (
                                    <CountryCardChangeBtn
                                      type="button"
                                      onClick={() =>
                                        openNewPositionCreator({ title: positionQuery.trim() })
                                      }
                                    >
                                      + &lsquo;{positionQuery.trim()}&rsquo; 새 직책 등록하기
                                      (직위 구분·서열 지정)
                                    </CountryCardChangeBtn>
                                  )}
                                </PositionEmptyBox>
                              ) : (
                                (() => {
                                  const rows: React.ReactNode[] = []
                                  let currentGroup: string | undefined
                                  let boundaryPassed = false

                                  filteredPositionOptions.forEach((option) => {
                                    if (!boundaryPassed || option.group !== currentGroup) {
                                      currentGroup = option.group
                                      boundaryPassed = true
                                      if (option.group) {
                                        const group = option.group
                                        const expanded = isPositionGroupExpanded(group)
                                        rows.push(
                                          <PositionGroupHeader
                                            key={`group-${group}`}
                                            type="button"
                                            aria-expanded={expanded}
                                            onClick={() =>
                                              setPositionGroupToggles((prev) => ({
                                                ...prev,
                                                [group]: !isPositionGroupExpandedByState(group),
                                              }))
                                            }
                                          >
                                            <span>{expanded ? '▾' : '▸'}</span>
                                            <span>{group}</span>
                                            <PositionGroupCount>
                                              {positionGroupCounts.get(group) ?? 0}
                                            </PositionGroupCount>
                                          </PositionGroupHeader>,
                                        )
                                      }
                                    }
                                    if (option.group && !isPositionGroupExpanded(option.group)) {
                                      return
                                    }
                                    const active = selectedPositionValue === option.value
                                    rows.push(
                                      <PositionOptionItemBtn
                                        key={String(option.value)}
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        $active={active}
                                        onClick={() => handlePositionSelect(option.value)}
                                      >
                                        <PositionOptionBody>
                                          <span>{option.label}</span>
                                          {option.description && (
                                            <PositionOptionDesc>
                                              {option.description}
                                            </PositionOptionDesc>
                                          )}
                                        </PositionOptionBody>
                                        {active && <FiCheck size={15} />}
                                      </PositionOptionItemBtn>,
                                    )
                                  })
                                  return rows
                                })()
                              )}
                            </PositionOptionList>
                          </PositionSelectDropdown>
                        )}
                      </PositionSelectWrap>

                      {/* 활성 정체(PoliticalSystem)에 지정된 공식 국가원수·정부수반 직책 추천 */}
                      {affiliationTrack === 'HEAD' &&
                        activePoliticalSystem &&
                        (() => {
                          const hosTitle = headOfStateTitleOf(activePoliticalSystem)
                          const hogTitle = headOfGovernmentTitleOf(activePoliticalSystem)
                          const suggestions: Array<{
                            key: string
                            label: string
                            posId: string | null
                            posType: 'HEAD_OF_STATE' | 'HEAD_OF_GOVERNMENT'
                          }> = []
                          if (hosTitle) {
                            suggestions.push({
                              key: 'hos',
                              label: hosTitle,
                              posId: activePoliticalSystem.headOfStatePositionId ?? null,
                              posType: 'HEAD_OF_STATE',
                            })
                          }
                          if (hogTitle && hogTitle !== hosTitle && !isReign) {
                            suggestions.push({
                              key: 'hog',
                              label: hogTitle,
                              posId:
                                activePoliticalSystem.headOfGovernmentPositionId ?? null,
                              posType: 'HEAD_OF_GOVERNMENT',
                            })
                          }
                          if (suggestions.length === 0) return null
                          const regimeLabel =
                            activePoliticalSystem.name?.trim() ||
                            (activePoliticalSystem.governmentForm
                              ? GOVERNMENT_FORM_LABEL[activePoliticalSystem.governmentForm]
                              : '당시 헌정 체제')
                          return (
                            <AffiliatedPolityBar>
                              <AffiliatedPolityLabel>
                                {regimeLabel} 공식 수반:
                              </AffiliatedPolityLabel>
                              {suggestions.map((sug) => {
                                const isPicked =
                                  (sug.posId && positionDefinitionId === sug.posId) ||
                                  (!sug.posId && title.trim() === sug.label)
                                return (
                                  <AffiliatedPolityChip
                                    key={sug.key}
                                    type="button"
                                    $active={Boolean(isPicked)}
                                    onClick={() => {
                                      if (sug.posId) {
                                        handlePositionSelect(sug.posId)
                                      } else {
                                        const byTitle = definitionPool.find(
                                          (d) =>
                                            !d.isGeneric &&
                                            (d.title ?? '').trim() === sug.label,
                                        )
                                        if (byTitle) {
                                          handlePositionSelect(byTitle.id)
                                        } else {
                                          openNewPositionCreator({
                                            title: sug.label,
                                            positionType: sug.posType,
                                          })
                                        }
                                      }
                                    }}
                                  >
                                    {sug.label}
                                  </AffiliatedPolityChip>
                                )
                              })}
                            </AffiliatedPolityBar>
                          )
                        })()}

                      {/* 의원(LEGISLATOR)일 때 소속 의회 원(Chamber) 선택 */}
                      {!isReign &&
                        positionType === 'LEGISLATOR' &&
                        chamberOptions.length > 0 && (
                          <div style={{ marginTop: 8 }}>
                            <CustomDropbox
                              ariaLabel="소속 의회 원"
                              value={chamberId ?? ''}
                              placeholder="소속 의회 원 선택 (예: 하원·상원·국회)"
                              options={[
                                { value: '', label: '원 미지정' },
                                ...chamberOptions,
                              ]}
                              onChange={(next) => {
                                userTouchedChamberRef.current = true
                                setChamberId(next || null)
                              }}
                            />
                          </div>
                        )}

                      {!newPosOpen &&
                        ((positionDefinitionId &&
                          !localTitleOpen &&
                          (countryId || historicalCountryId)) ||
                        (selectedDef &&
                          !selectedIsGeneric &&
                          !specificTitleOpen &&
                          !title.trim()) ||
                        (!positionDefinitionId && !manualEntryOpen && !title.trim())) ? (
                        <FieldHint>
                          {selectedDef &&
                            !selectedIsGeneric &&
                            typeof selectedDef.rank === 'number' &&
                            selectedDef.rank > 0 &&
                            selectedDef.rank < 999 && (
                              <>
                                <strong>서열 {selectedDef.rank}</strong>
                                {' · '}
                              </>
                            )}
                          {positionDefinitionId &&
                            !localTitleOpen &&
                            (countryId || historicalCountryId) && (
                              <>
                                이 나라 고유 명칭이면{' '}
                                <LocalTitleLink
                                  type="button"
                                  onClick={() => {
                                    setLocalTitleDraft(
                                      selectedDef?.title ??
                                        (selectedDef as { name?: string } | null)?.name ??
                                        title,
                                    )
                                    setLocalTitleOpen(true)
                                  }}
                                >
                                  이 나라 명칭으로 등록
                                </LocalTitleLink>
                              </>
                            )}
                          {selectedDef &&
                            !selectedIsGeneric &&
                            !specificTitleOpen &&
                            !title.trim() && (
                              <>
                                {positionDefinitionId &&
                                  !localTitleOpen &&
                                  (countryId || historicalCountryId) &&
                                  ' · '}
                                부임지·세부 보직을 덧붙이려면{' '}
                                <LocalTitleLink
                                  type="button"
                                  onClick={() => setSpecificTitleOpen(true)}
                                >
                                  보직·부임지 상세 표기 추가
                                </LocalTitleLink>
                              </>
                            )}
                          {!positionDefinitionId && !manualEntryOpen && !title.trim() && (
                            <>
                              목록에 찾는 직책이 없으면{' '}
                              <LocalTitleLink
                                type="button"
                                onClick={() => openNewPositionCreator()}
                              >
                                + 새 직책 DB 정본 등록
                              </LocalTitleLink>
                              {' · '}
                              <a
                                href="/government/positions"
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: 'inherit', textDecoration: 'underline' }}
                              >
                                관직·직책 정본 관리 ↗
                              </a>
                            </>
                          )}
                        </FieldHint>
                      ) : null}

                      {/* ─── 인라인 새 직책(국가 직위 정의) 등록 카드 ─── */}
                      {newPosOpen && (
                        <ManualEntryGroup>
                          <ManualEntryCaption>
                            새 직책 등록 (정식 직위 정의 생성){' '}
                            <LocalTitleLink
                              type="button"
                              style={{ marginLeft: 8 }}
                              onClick={() => setNewPosOpen(false)}
                            >
                              닫기
                            </LocalTitleLink>
                          </ManualEntryCaption>
                          <SubFieldPair>
                            <ManualEntryField>
                              직책명 (한글) *
                              <Input
                                autoFocus
                                value={newPosTitle}
                                onChange={(e) => setNewPosTitle(e.target.value)}
                                placeholder="예: 루마니아 참모총장, 국방대신, 콘두커토르"
                              />
                            </ManualEntryField>
                            <ManualEntryField>
                              영문 직책명 (선택)
                              <Input
                                value={newPosTitleEn}
                                onChange={(e) => setNewPosTitleEn(e.target.value)}
                                placeholder="예: Chief of the General Staff"
                              />
                            </ManualEntryField>
                          </SubFieldPair>
                          <SubFieldPair>
                            <ManualEntryField>
                              직위 구분 (위계 분류) *
                              <CustomDropbox
                                ariaLabel="새 직책 직위 구분"
                                value={newPosType}
                                placeholder="직위 구분 선택"
                                options={INLINE_POSITION_TYPE_OPTIONS}
                                onChange={(next) => {
                                  if (!next) return
                                  setNewPosType(next)
                                  const autoRank = DEFAULT_RANK_BY_POSITION_TYPE[next] ?? 3
                                  setNewPosRank(String(autoRank))
                                  if (next === 'ROYAL_NOBLE_TITLE') {
                                    setNewPosIsMonarchical(false)
                                  }
                                }}
                              />
                            </ManualEntryField>
                            <ManualEntryField>
                              서열 · 레벨 (숫자가 낮을수록 상위) *
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                value={newPosRank}
                                onChange={(e) => setNewPosRank(e.target.value)}
                                placeholder="1 ~ 10"
                              />
                            </ManualEntryField>
                          </SubFieldPair>
                          <AffiliatedPolityBar style={{ marginTop: 2 }}>
                            <AffiliatedPolityLabel>빠른 서열 선택:</AffiliatedPolityLabel>
                            {INLINE_RANK_PRESETS.map((preset) => (
                              <AffiliatedPolityChip
                                key={preset.rank}
                                type="button"
                                $active={Number(newPosRank) === preset.rank}
                                onClick={() => setNewPosRank(String(preset.rank))}
                              >
                                {preset.label}
                              </AffiliatedPolityChip>
                            ))}
                          </AffiliatedPolityBar>
                          {(countryId || historicalCountryId) && (
                            <CheckboxLabelRow style={{ marginTop: 2 }}>
                              <input
                                type="checkbox"
                                id="tenure-new-pos-scoped"
                                checked={newPosScoped}
                                onChange={(e) => setNewPosScoped(e.target.checked)}
                              />
                              <label htmlFor="tenure-new-pos-scoped">
                                현재 선택한 국가({selectedHistoricalCountry?.name ?? selectedModernCountry?.name ?? '선택 국가'}) 전용 직책으로 등록
                              </label>
                            </CheckboxLabelRow>
                          )}
                          <LocalTitleActions>
                            <LocalTitleSubmit
                              type="button"
                              disabled={newPosSaving || !newPosTitle.trim()}
                              onClick={() => void handleCreateInlinePositionDefinition()}
                            >
                              {newPosSaving ? '등록 중…' : '직책 생성 후 선택'}
                            </LocalTitleSubmit>
                            <LocalTitleCancel
                              type="button"
                              disabled={newPosSaving}
                              onClick={() => setNewPosOpen(false)}
                            >
                              취소
                            </LocalTitleCancel>
                          </LocalTitleActions>
                        </ManualEntryGroup>
                      )}

                      {positionDefinitionId && localTitleOpen && (
                        <ManualEntryGroup>
                          <ManualEntryCaption>이 나라에서 부르는 이름</ManualEntryCaption>
                          <ManualEntryField>
                            <Input
                              autoFocus
                              value={localTitleDraft}
                              onChange={(event) => setLocalTitleDraft(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault()
                                  void applyLocalTitle()
                                }
                                if (event.key === 'Escape') {
                                  event.preventDefault()
                                  setLocalTitleOpen(false)
                                }
                              }}
                              placeholder="예: 외무대신"
                            />
                          </ManualEntryField>
                          <LocalTitleActions>
                            <LocalTitleSubmit
                              type="button"
                              disabled={localTitleSaving || !localTitleDraft.trim()}
                              onClick={() => void applyLocalTitle()}
                            >
                              {localTitleSaving ? '담는 중…' : '이 나라 직책으로 담기'}
                            </LocalTitleSubmit>
                            <LocalTitleCancel
                              type="button"
                              disabled={localTitleSaving}
                              onClick={() => setLocalTitleOpen(false)}
                            >
                              취소
                            </LocalTitleCancel>
                          </LocalTitleActions>
                        </ManualEntryGroup>
                      )}

                      {selectedDef &&
                        !selectedIsGeneric &&
                        (specificTitleOpen || !!title.trim()) && (
                          <ManualEntryGroup>
                            <ManualEntryCaption>
                              보직·부임지 상세 표기 (선택){' '}
                              <LocalTitleLink
                                type="button"
                                style={{ marginLeft: 8 }}
                                onClick={() => {
                                  setTitle('')
                                  setSpecificTitleOpen(false)
                                }}
                              >
                                닫기
                              </LocalTitleLink>
                            </ManualEntryCaption>
                            <Input
                              value={title}
                              onChange={(event) => setTitle(event.target.value)}
                              placeholder={`예: 주러시아 ${selectedDef.title ?? ''} (기본 직위는 유지하고 표시명만 구체화)`}
                            />
                          </ManualEntryGroup>
                        )}

                      {!newPosOpen &&
                        (!positionDefinitionId || selectedIsGeneric) &&
                        (manualEntryOpen || !!title.trim() || selectedIsGeneric) && (
                          <ManualEntryGroup>
                            <ManualEntryCaption>
                              {selectedIsGeneric ? '임시 직함 (서열 미지정 상태)' : '직접 입력 직함'}
                              {' · '}
                              <LocalTitleLink
                                type="button"
                                onClick={() =>
                                  openNewPositionCreator({
                                    title: title.trim(),
                                    titleEn: titleEn.trim(),
                                    positionType,
                                  })
                                }
                              >
                                정식 직책 정의(서열·레벨 포함)로 승격·등록하기
                              </LocalTitleLink>
                            </ManualEntryCaption>
                            <SubFieldPair>
                              <ManualEntryField>
                                한글 직책명
                                <Input
                                  value={title}
                                  onChange={(changeEvent) =>
                                    setTitle(changeEvent.target.value)
                                  }
                                  placeholder={
                                    selectedIsGeneric
                                      ? '예: 제7보병연대 소위'
                                      : '예: 광저우 영국 영사'
                                  }
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                영문 직책명 (선택)
                                <Input
                                  value={titleEn}
                                  onChange={(changeEvent) =>
                                    setTitleEn(changeEvent.target.value)
                                  }
                                  placeholder="예: Consul at Canton"
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                          </ManualEntryGroup>
                        )}
                    </FieldControl>
                  </FieldRow>

                  {/* 계급·칭호 — 군사 사령부·부대 트랙이거나 기존 값이 있을 때 직책명과 분리 입력 */}
                  {!isReign &&
                    (affiliationTrack === 'MILITARY' || Boolean(rankTitle.trim())) && (
                      <FieldRow>
                        <FieldLabel as="span">
                          계급 · 칭호<OptionalTag>(선택)</OptionalTag>
                        </FieldLabel>
                        <FieldControl>
                          <Input
                            id="tenure-rank-title"
                            aria-label="계급·칭호"
                            value={rankTitle}
                            onChange={(changeEvent) => setRankTitle(changeEvent.target.value)}
                            placeholder="예: 원수, 상급대장, 육군 중장, 해군 대장"
                          />
                          <AffiliatedPolityBar>
                            <AffiliatedPolityLabel>빠른 계급 선택:</AffiliatedPolityLabel>
                            {MILITARY_RANK_PRESETS.map((rankPreset) => (
                              <AffiliatedPolityChip
                                key={rankPreset}
                                type="button"
                                $active={rankTitle.trim() === rankPreset}
                                onClick={() => setRankTitle(rankPreset)}
                              >
                                {rankPreset}
                              </AffiliatedPolityChip>
                            ))}
                          </AffiliatedPolityBar>
                        </FieldControl>
                      </FieldRow>
                    )}

                  {/* 기간 — 사건 등록 모달 '기간 *' 행(라벨 아래 PeriodBadge + 우측 2열 DateRangeGrid + 하단 Hint)과 100% 동일 */}
                  <FieldRow>
                    <FieldLabel as="div">
                      <div>
                        기간 <Required aria-label="필수" />
                      </div>
                      {periodBadge && (
                        <PeriodBadge>
                          <FiClock size={12} />
                          {periodBadge.text}
                          {periodBadge.sub && <span> {periodBadge.sub}</span>}
                        </PeriodBadge>
                      )}
                    </FieldLabel>
                    <FieldControl>
                      <SubFieldPair data-tenure-date-pair="true">
                        <SubField id={TENURE_FIELD_IDS.start}>
                          <SubFieldLabel>{isReign ? '즉위일' : '취임일'}</SubFieldLabel>
                          <InlineDateField
                            appearance="field"
                            ariaLabel={isReign ? '즉위일' : '취임일'}
                            era={start.era}
                            year={start.year}
                            month={start.month}
                            day={start.day}
                            onEra={(era) => patchStart({ era })}
                            onYear={(year) => patchStart({ year })}
                            onMonth={(month) => patchStart({ month })}
                            onDay={(day) => patchStart({ day })}
                            onOpenPicker={() => setDatePickerSide('start')}
                          />
                        </SubField>

                        <SubField>
                          <SubFieldLabel>
                            {isReign ? '퇴위일 (비우면 현재)' : '퇴임일 (비우면 재임 중)'}
                          </SubFieldLabel>
                          <InlineDateField
                            appearance="field"
                            ariaLabel={isReign ? '퇴위일' : '퇴임일'}
                            era={end.era}
                            year={end.year}
                            month={end.month}
                            day={end.day}
                            onEra={(era) => patchEnd({ era })}
                            onYear={(year) => patchEnd({ year })}
                            onMonth={(month) => patchEnd({ month })}
                            onDay={(day) => patchEnd({ day })}
                            onOpenPicker={() => setDatePickerSide('end')}
                            error={periodInverted}
                            ariaDescribedBy={periodInverted ? 'tenure-period-error' : undefined}
                          />
                        </SubField>
                      </SubFieldPair>

                      {periodInverted && (
                        <div id="tenure-period-error" role="alert">
                          <AlertBox variant="warning" icon="⚠️">
                            {isReign
                              ? '퇴위가 즉위보다 빠릅니다 — 추존·복위 등 정당한 경우가 아니면 확인해 주세요.'
                              : '퇴임일이 취임일보다 빠릅니다.'}
                          </AlertBox>
                        </div>
                      )}
                      {lifespanWarning && (
                        <AlertBox variant="warning" icon="⚠️">
                          선택한 역사국가 {lifespanWarning} 소급·추존·망명 등 정당한 경우라면 그대로 저장하세요.
                        </AlertBox>
                      )}

                      <FieldHint>
                        연도만 알면 연도만 입력해도 됩니다.
                        {!isReign &&
                          !end.year.trim() &&
                          start.era === 'AD' &&
                          start.year.trim() &&
                          (() => {
                            const constitutionalTermYears =
                              positionType === 'HEAD_OF_STATE'
                                ? (activePoliticalSystem?.headOfStateTermYears ??
                                  null)
                                : positionType === 'LEGISLATOR'
                                  ? chamberId &&
                                    chamberId ===
                                      activePoliticalSystem?.upperChamberId
                                    ? (activePoliticalSystem?.upperHouseTermYears ??
                                      null)
                                    : (activePoliticalSystem?.lowerHouseTermYears ??
                                      null)
                                  : null
                            if (!constitutionalTermYears) return null
                            return (
                              <>
                                {' · '}
                                <LocalTitleLink
                                  type="button"
                                  onClick={() => {
                                    const sYear = Number(start.year.trim())
                                    if (!Number.isFinite(sYear) || sYear < 1)
                                      return
                                    if (
                                      start.month.trim() &&
                                      start.day.trim()
                                    ) {
                                      const isoStart = `${String(sYear).padStart(4, '0')}-${start.month.trim().padStart(2, '0')}-${start.day.trim().padStart(2, '0')}`
                                      const computed = addTermYearsToIsoDate(
                                        isoStart,
                                        constitutionalTermYears,
                                      )
                                      if (computed) {
                                        const [ey, em, ed] = computed.split('-')
                                        setEnd({
                                          era: 'AD',
                                          year: String(Number(ey)),
                                          month: em ?? '',
                                          day: ed ?? '',
                                        })
                                        if (!endReason)
                                          setEndReason('TERM_COMPLETED')
                                        return
                                      }
                                    }
                                    setEnd({
                                      era: 'AD',
                                      year: String(
                                        sYear + constitutionalTermYears,
                                      ),
                                      month: start.month.trim(),
                                      day: '',
                                    })
                                    if (!endReason)
                                      setEndReason('TERM_COMPLETED')
                                  }}
                                >
                                  헌법 법정 임기({constitutionalTermYears}년)
                                  만료일로 채우기
                                </LocalTitleLink>
                              </>
                            )
                          })()}
                        {personLifespanRef?.deathParts && !end.year.trim() && (
                          <>
                            {' · '}
                            <LocalTitleLink
                              type="button"
                              onClick={() => {
                                if (!personLifespanRef.deathParts) return
                                setEnd(personLifespanRef.deathParts)
                                if (!endReason) setEndReason('DEATH_IN_OFFICE')
                              }}
                            >
                              사망일({personLifespanRef.deathLabel})을{' '}
                              {isReign ? '퇴위일' : '퇴임일'}로 채우기
                            </LocalTitleLink>
                          </>
                        )}
                      </FieldHint>
                    </FieldControl>
                  </FieldRow>

                  {/* 대수·기수 (재위 시 왕호·즉위 순서·왕조 서수·기수) */}
                  <FieldRow>
                    <FieldLabel as="span">
                      {isReign ? '왕호 · 서수' : '대수 · 기수'}
                      <OptionalTag>(선택)</OptionalTag>
                    </FieldLabel>
                    <FieldControl>
                      {isReign ? (
                        <ReignIdentityCard>
                          <SubFieldPair
                            $cols={4}
                            data-tenure-reign-ordinals="true"
                          >
                            <SubField>
                              <SubFieldLabel htmlFor="tenure-regnal-name">
                                왕호 (시호·묘호·존호)
                              </SubFieldLabel>
                              <Input
                                id="tenure-regnal-name"
                                value={regnalName}
                                onChange={(changeEvent) =>
                                  setRegnalName(changeEvent.target.value)
                                }
                                placeholder="예: 세종, 루이 14세"
                              />
                            </SubField>
                            <SubField>
                              <SubFieldLabel htmlFor="tenure-ordinal">
                                즉위 순서 (제N대)
                              </SubFieldLabel>
                              <Input
                                id="tenure-ordinal"
                                type="number"
                                min={1}
                                value={ordinalNumber}
                                onChange={(changeEvent) =>
                                  setOrdinalNumber(changeEvent.target.value)
                                }
                                placeholder="예: 4"
                              />
                            </SubField>
                            <SubField>
                              <SubFieldLabel htmlFor="tenure-dynasty-ordinal">
                                왕조 서수
                              </SubFieldLabel>
                              <Input
                                id="tenure-dynasty-ordinal"
                                type="number"
                                min={1}
                                value={dynastyOrdinal}
                                onChange={(changeEvent) =>
                                  setDynastyOrdinal(changeEvent.target.value)
                                }
                                placeholder="예: 4"
                              />
                            </SubField>
                            <SubField>
                              <SubFieldLabel htmlFor="tenure-subterm">
                                기수 (복위 시)
                              </SubFieldLabel>
                              <Input
                                id="tenure-subterm"
                                type="number"
                                min={1}
                                value={subTermNumber}
                                onChange={(changeEvent) =>
                                  setSubTermNumber(changeEvent.target.value)
                                }
                                placeholder="예: 1"
                              />
                            </SubField>
                          </SubFieldPair>
                          <FieldHint>
                            왕호를 입력하면 역대 군주 연표와 인물 기록에서 직위명 대신 왕호가 대표 표기로 노출됩니다.
                          </FieldHint>
                        </ReignIdentityCard>
                      ) : (
                        <SubFieldPair>
                          <SubField>
                            <SubFieldLabel htmlFor="tenure-ordinal">대수</SubFieldLabel>
                            <Input
                              id="tenure-ordinal"
                              type="number"
                              min={1}
                              value={ordinalNumber}
                              onChange={(changeEvent) =>
                                setOrdinalNumber(changeEvent.target.value)
                              }
                              placeholder="예: 제20대 → 20"
                            />
                          </SubField>
                          <SubField>
                            <SubFieldLabel htmlFor="tenure-subterm">기수</SubFieldLabel>
                            <Input
                              id="tenure-subterm"
                              type="number"
                              min={1}
                              value={subTermNumber}
                              onChange={(changeEvent) =>
                                setSubTermNumber(changeEvent.target.value)
                              }
                              placeholder="예: 1기 → 1"
                            />
                          </SubField>
                        </SubFieldPair>
                      )}
                    </FieldControl>
                  </FieldRow>
    </FormGroup>
  )

  const linkGroupNode = (
    <FormGroup aria-labelledby="tenure-form-group-link">
      <TenureGroupHeaderTitle
        id="tenure-form-group-link"
        aria-label="경위 및 연결"
        $done={filledLinkSectionCount > 0}
      >
        <TenureStepCircle aria-hidden="true">2</TenureStepCircle>
        <span>경위 및 연결</span>
        {filledLinkSectionCount > 0 && (
          <TenureGroupTrailingBadge $tone="count" aria-hidden="true">
            <span>{filledLinkSectionCount}개 입력됨</span>
          </TenureGroupTrailingBadge>
        )}
      </TenureGroupHeaderTitle>

                  {/* 즉위·취임 경위 — 커스텀 Dropbox + 넉넉한 서술형 Textarea */}
                  <FieldRow>
                    <FieldLabel as="span">
                      {isReign ? '즉위 경위' : '취임 경위'}
                      <OptionalTag>(선택)</OptionalTag>
                    </FieldLabel>
                    <FieldControl>
                      <CustomDropbox
                        id="tenure-appointment-method"
                        ariaLabel={isReign ? '즉위 방식' : '취임 방식'}
                        value={appointmentMethod}
                        placeholder={isReign ? '즉위 방식 선택' : '취임 방식 선택'}
                        options={APPOINTMENT_METHOD_OPTIONS}
                        onChange={(nextMethod) => {
                          userTouchedAppointmentRef.current = true
                          setAppointmentMethod(nextMethod)
                        }}
                      />
                      {!appointmentMethod &&
                        activePoliticalSystem?.governmentForm &&
                        (() => {
                          const gf = activePoliticalSystem.governmentForm
                          let recommended:
                            | { code: string; label: string; reason: string }
                            | null = null
                          if (isReign || gf === 'ABSOLUTE_MONARCHY') {
                            recommended = {
                              code: 'HEREDITARY',
                              label: '세습 즉위',
                              reason: `${GOVERNMENT_FORM_LABEL[gf]} 기본`,
                            }
                          } else if (positionType === 'LEGISLATOR') {
                            recommended = {
                              code: 'DIRECT_ELECTION',
                              label: '직접 선거',
                              reason: '의회 선출직 기본',
                            }
                          } else if (
                            positionType === 'HEAD_OF_STATE' &&
                            activePoliticalSystem.headSelectionMethod
                          ) {
                            const sel = activePoliticalSystem.headSelectionMethod
                            if (sel === 'INDIRECT') {
                              recommended = {
                                code: 'INDIRECT_ELECTION',
                                label: '간접 선거',
                                reason: `헌정 체제 원수 ${HEAD_SELECTION_METHOD_LABEL[sel]}`,
                              }
                            } else if (sel === 'DIRECT') {
                              recommended = {
                                code: 'DIRECT_ELECTION',
                                label: '직접 선거',
                                reason: `헌정 체제 원수 ${HEAD_SELECTION_METHOD_LABEL[sel]}`,
                              }
                            } else if (sel === 'HEREDITARY') {
                              recommended = {
                                code: 'HEREDITARY',
                                label: '세습 즉위',
                                reason: `헌정 체제 원수 ${HEAD_SELECTION_METHOD_LABEL[sel]}`,
                              }
                            } else if (sel === 'APPOINTED') {
                              recommended = {
                                code: 'APPOINTMENT',
                                label: '임명·지명',
                                reason: `헌정 체제 원수 ${HEAD_SELECTION_METHOD_LABEL[sel]}`,
                              }
                            } else if (sel === 'COUP_OR_JUNTA') {
                              recommended = {
                                code: 'COUP',
                                label: '쿠데타·정변',
                                reason: `헌정 체제 원수 ${HEAD_SELECTION_METHOD_LABEL[sel]}`,
                              }
                            }
                          } else if (
                            positionType === 'HEAD_OF_STATE' &&
                            (gf === 'PRESIDENTIAL' || gf === 'SEMI_PRESIDENTIAL')
                          ) {
                            recommended = {
                              code: 'DIRECT_ELECTION',
                              label: '직접 선거',
                              reason: `${GOVERNMENT_FORM_LABEL[gf]} 국가원수`,
                            }
                          } else if (
                            positionType === 'HEAD_OF_GOVERNMENT' &&
                            (gf === 'PARLIAMENTARY' || gf === 'CONSTITUTIONAL_MONARCHY')
                          ) {
                            recommended = {
                              code: 'PARLIAMENTARY_ELECTION',
                              label: '의회 선출',
                              reason: `${GOVERNMENT_FORM_LABEL[gf]} 내각 수반`,
                            }
                          } else if (gf === 'MILITARY') {
                            recommended = {
                              code: 'COUP',
                              label: '쿠데타·정변',
                              reason: '군사정권 집권',
                            }
                          }
                          if (!recommended) return null
                          return (
                            <AffiliatedPolityBar>
                              <AffiliatedPolityLabel>
                                정체 기반 추천 ({recommended.reason}):
                              </AffiliatedPolityLabel>
                              <AffiliatedPolityChip
                                type="button"
                                onClick={() => setAppointmentMethod(recommended!.code)}
                              >
                                {recommended.label} 적용
                              </AffiliatedPolityChip>
                            </AffiliatedPolityBar>
                          )
                        })()}
                      <Textarea
                        id="tenure-appointment-detail"
                        aria-label={isReign ? '즉위 상세' : '취임 상세'}
                        value={appointmentDetail}
                        onChange={(event) => setAppointmentDetail(event.target.value)}
                        rows={3}
                        placeholder={
                          isReign
                            ? '어떻게 즉위했는지 서술 (예: 선왕 서거 후 왕세자로서 즉위, 반정으로 추대 등)'
                            : '어떻게 취임했는지 서술 (예: 대선 승리, 의회 선출, 권한대행 후 정식 취임 등)'
                        }
                      />
                    </FieldControl>
                  </FieldRow>

                  {/* 퇴위·퇴임 경위 — 커스텀 Dropbox + 넉넉한 서술형 Textarea */}
                  <FieldRow>
                    <FieldLabel as="span">
                      {isReign ? '퇴위 경위' : '퇴임 경위'}
                      <OptionalTag>(선택)</OptionalTag>
                    </FieldLabel>
                    <FieldControl>
                      <CustomDropbox
                        id="tenure-end-reason"
                        ariaLabel="퇴임 사유"
                        value={endReason}
                        placeholder={isReign ? '퇴위 사유 선택' : '퇴임 사유 선택'}
                        options={TENURE_END_REASON_OPTIONS}
                        onChange={setEndReason}
                      />
                      <Textarea
                        id="tenure-end-reason-detail"
                        aria-label="퇴임 사유 상세"
                        value={endReasonDetail}
                        onChange={(event) => setEndReasonDetail(event.target.value)}
                        rows={3}
                        placeholder={
                          isReign
                            ? '어떻게 물러났는지 서술 (예: 재위 중 승하, 양위, 폐위 등)'
                            : '어떻게 물러났는지 서술 (예: 임기 만료 퇴임, 건강 악화로 사임, 전사·순직 등)'
                        }
                      />
                    </FieldControl>
                  </FieldRow>

                  {/* 취임식·대관식 사건 — 사건 등록 모달 '상위 사건(선택)' 행과 동일 */}
                  <FieldRow>
                    <FieldLabel as="span">
                      {isReign ? '대관식·즉위식 사건' : '취임식 사건'}
                      <OptionalTag>(선택)</OptionalTag>
                    </FieldLabel>
                    <FieldControl>
                      {linkedAccessionEvent ? (
                        <KitSelectedItems>
                          <KitSelectedItem title={linkedAccessionEvent.title}>
                            <span>{linkedAccessionEvent.title}</span>
                            <KitRemoveButton
                              type="button"
                              aria-label="사건 연결 해제"
                              onClick={() => setLinkedAccessionEvent(null)}
                            >
                              <FiX size={14} />
                            </KitRemoveButton>
                          </KitSelectedItem>
                          <KitAddButton
                            type="button"
                            onClick={() => setAccessionEventPickerOpen(true)}
                          >
                            변경
                          </KitAddButton>
                        </KitSelectedItems>
                      ) : (
                        <KitAddButton
                          type="button"
                          onClick={() => setAccessionEventPickerOpen(true)}
                        >
                          <FiPlus size={15} />
                          {isReign ? '대관식·즉위식 사건 선택' : '취임식 사건 선택'}
                        </KitAddButton>
                      )}
                      <FieldHint>
                        {isReign
                          ? '즉위·대관과 맞물린 사건을 연결하면 사건 상세에서도 함께 표시됩니다.'
                          : '취임·임명과 맞물린 사건을 연결하면 사건 상세에서도 함께 표시됩니다.'}
                      </FieldHint>
                    </FieldControl>
                  </FieldRow>

                  {/* 소속 행정부 — 다대다(연임·개각 복수 연결) 지원 */}
                  {showCabinetField && (
                    <FieldRow>
                      <FieldLabel as="span">
                        소속 행정부<OptionalTag>(선택)</OptionalTag>
                      </FieldLabel>
                      <FieldControl>
                        {(() => {
                          const availableCabinetOptions =
                            effectiveCabinetOptions.filter(
                              (optItem) =>
                                !selectedCabinetIds.includes(optItem.value),
                            )
                          return (
                            <>
                              {!isHeadPositionType &&
                                (countryId || historicalCountryId) &&
                                availableCabinetOptions.length > 0 && (
                                  <CustomDropbox
                                    ariaLabel="소속 행정부"
                                    value=""
                                    placeholder={
                                      selectedCabinetIds.length > 0
                                        ? '행정부·내각 추가 연결 (연임·개각)'
                                        : '행정부·내각 선택 (각료인 경우, 복수 선택 가능)'
                                    }
                                    options={availableCabinetOptions}
                                    onChange={(nextValue) => {
                                      if (
                                        nextValue &&
                                        !selectedCabinetIds.includes(nextValue)
                                      ) {
                                        setSelectedCabinetIds((prevIds) => [
                                          ...prevIds,
                                          nextValue,
                                        ])
                                      }
                                    }}
                                    searchable={availableCabinetOptions.length >= 6}
                                    searchPlaceholder="행정부 검색..."
                                  />
                                )}
                              {selectedCabinetIds.length > 0 && (
                                <KitSelectedItems>
                                  {selectedCabinetIds.map((selectedCabId) => {
                                    const matchedOpt =
                                      effectiveCabinetOptions.find(
                                        (optItem) =>
                                          optItem.value === selectedCabId,
                                      )
                                    const fallbackMembership =
                                      editingTenure?.cabinetMemberships?.find(
                                        (membershipItem) =>
                                          membershipItem.cabinetId === selectedCabId,
                                      )
                                    const chipLabel =
                                      matchedOpt?.label ||
                                      fallbackMembership?.cabinet?.name ||
                                      (editingTenure?.cabinet?.id === selectedCabId
                                        ? editingTenure?.cabinet?.name
                                        : null) ||
                                      '연결된 행정부'
                                    return (
                                      <KitSelectedItem
                                        key={selectedCabId}
                                        title={chipLabel}
                                      >
                                        <span>{chipLabel}</span>
                                        <KitRemoveButton
                                          type="button"
                                          aria-label="행정부 연결 해제"
                                          onClick={() =>
                                            setSelectedCabinetIds((prevIds) =>
                                              prevIds.filter(
                                                (existingId) =>
                                                  existingId !== selectedCabId,
                                              ),
                                            )
                                          }
                                        >
                                          <FiX size={14} />
                                        </KitRemoveButton>
                                      </KitSelectedItem>
                                    )
                                  })}
                                </KitSelectedItems>
                              )}
                            </>
                          )
                        })()}
                        {(cabinetId || initialCabinetId) && (
                          <KitAddButton
                            type="button"
                            onClick={() => setEventAttachModalOpen(true)}
                          >
                            <FiPlus size={15} />
                            이 행정부에 사건 등록·연결
                          </KitAddButton>
                        )}
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 당선 선거 연결 — 인물의 출마·당선 기록이 있을 때 1:1 매칭 */}
                  {!isReign &&
                    (electionCandidacyOptions.length > 0 || Boolean(electionCandidacyId)) && (
                      <FieldRow>
                        <FieldLabel as="span">
                          당선 선거 연결<OptionalTag>(선택)</OptionalTag>
                        </FieldLabel>
                        <FieldControl>
                          <CustomDropbox
                            ariaLabel="당선 선거 연결"
                            value={electionCandidacyId ?? ''}
                            placeholder="이 재임으로 이어진 선거 출마·당선 기록 선택"
                            options={[
                              { value: '', label: '연결 안 함' },
                              ...electionCandidacyOptions,
                            ]}
                            onChange={(nextValue) => {
                              const nextId = nextValue || null
                              setElectionCandidacyId(nextId)
                              if (!nextId) return
                              const picked = candidacyOptionsRaw.find(
                                (item) => item.id === nextId,
                              )
                              if (!picked) return
                              if (!partyId && picked.partyId) {
                                setPartyId(picked.partyId)
                              }
                              if (!appointmentMethod) {
                                setAppointmentMethod('DIRECT_ELECTION')
                              }
                              if (
                                !chamberId &&
                                picked.election.chamberId &&
                                positionType === 'LEGISLATOR'
                              ) {
                                setChamberId(picked.election.chamberId)
                              }
                              if (!start.year.trim() && picked.election.pollDate) {
                                setStart(
                                  parsePartialDateString(
                                    picked.election.pollDate.slice(0, 10),
                                  ),
                                )
                              }
                            }}
                            searchable={electionCandidacyOptions.length >= 6}
                            searchPlaceholder="선거명·연도 검색..."
                          />
                          <FieldHint>
                            선거 당선 기록과 연결하면 선거 상세의 당선자 행과 정당 배출 수반 목록에 이 재임이 함께 표시됩니다.
                          </FieldHint>
                        </FieldControl>
                      </FieldRow>
                    )}

                  {/* 재임 당시 소속 정당 — 연립내각·당적 변천 기록 */}
                  {showPartyField && (
                    <FieldRow>
                      <FieldLabel as="span">
                        재임 당시 정당<OptionalTag>(선택)</OptionalTag>
                      </FieldLabel>
                      <FieldControl>
                        <CustomDropbox
                          ariaLabel="재임 당시 소속 정당"
                          value={partyId ?? ''}
                          placeholder="재임 당시 소속 정당 선택"
                          options={[
                            { value: '', label: '선택 안 함 (무소속·미지정)' },
                            ...politicalPartyOptions,
                          ]}
                          onChange={(nextValue) => setPartyId(nextValue || null)}
                          searchable={politicalPartyOptions.length >= 6}
                          searchPlaceholder="정당 검색..."
                        />
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 소속 기관·부처 (의회·외교·기타 트랙 보조 연결) */}
                  {showDepartmentField && (
                    <FieldRow>
                      <FieldLabel as="span">
                        소속 기관·부처<OptionalTag>(선택)</OptionalTag>
                      </FieldLabel>
                      <FieldControl>
                        {departmentOptions.length > 0 && (
                          <CustomDropbox
                            ariaLabel="소속 기관·부처"
                            value={administrationDepartmentId ?? ''}
                            placeholder="기관·부처 선택 (공관·위원회·기관 등)"
                            options={[
                              { value: '', label: '선택 안 함 (특정 기관 미지정)' },
                              ...departmentOptions,
                            ]}
                            onChange={(nextValue) =>
                              setAdministrationDepartmentId(nextValue || null)
                            }
                            searchable={departmentOptions.length >= 6}
                            searchPlaceholder="기관·부처 검색..."
                          />
                        )}
                        {!newDeptOpen && (countryId || historicalCountryId) && (
                          <FieldHint>
                            {departmentOptions.length === 0
                              ? '이 국가에 등록된 중앙부처·기관이 아직 없습니다. '
                              : '소속 기관이 목록에 없으면 '}
                            <LocalTitleLink
                              type="button"
                              onClick={() => {
                                setNewDeptKind('AGENCY')
                                setNewDeptOpen(true)
                              }}
                            >
                              + 새 부처·기관 바로 만들기
                            </LocalTitleLink>
                          </FieldHint>
                        )}
                        {newDeptOpen && (
                          <ManualEntryGroup>
                            <ManualEntryCaption>
                              새 부처·기관 등록 (
                              {selectedHistoricalCountry?.name ??
                                selectedModernCountry?.name ??
                                '선택 국가'}
                              ){' '}
                              <LocalTitleLink
                                type="button"
                                style={{ marginLeft: 8 }}
                                onClick={() => setNewDeptOpen(false)}
                              >
                                닫기
                              </LocalTitleLink>
                            </ManualEntryCaption>
                            <SubFieldPair>
                              <ManualEntryField>
                                기관·부처명 (한글) *
                                <Input
                                  autoFocus
                                  value={newDeptName}
                                  onChange={(changeEvent) =>
                                    setNewDeptName(changeEvent.target.value)
                                  }
                                  placeholder="예: 국가기획위원회, 중앙선거관리위원회, 외무성"
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                영문/원어명 (선택)
                                <Input
                                  value={newDeptNameEn}
                                  onChange={(changeEvent) =>
                                    setNewDeptNameEn(changeEvent.target.value)
                                  }
                                  placeholder="예: National Planning Commission"
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                            <SubFieldPair>
                              <ManualEntryField>
                                기관 유형 *
                                <CustomDropbox
                                  ariaLabel="새 기관 유형"
                                  value={newDeptKind}
                                  placeholder="기관 유형 선택"
                                  options={INLINE_DEPARTMENT_KIND_OPTIONS}
                                  onChange={(nextValue) => {
                                    if (nextValue) setNewDeptKind(nextValue)
                                  }}
                                />
                              </ManualEntryField>
                              <ManualEntryField>
                                기능 분야 (선택)
                                <CustomDropbox
                                  ariaLabel="새 기관 기능 분야"
                                  value={newDeptCategoryId}
                                  placeholder="분야 선택 (국방, 외교, 재정 등)"
                                  options={[
                                    { value: '', label: '분야 미지정' },
                                    ...(
                                      departmentCategories as Array<{
                                        id: string
                                        name: string
                                        nameEn?: string | null
                                      }>
                                    ).map((categoryItem) => ({
                                      value: categoryItem.id,
                                      label: categoryItem.name,
                                      description: categoryItem.nameEn ?? undefined,
                                    })),
                                  ]}
                                  onChange={(nextValue) => setNewDeptCategoryId(nextValue)}
                                />
                              </ManualEntryField>
                            </SubFieldPair>
                            <LocalTitleActions>
                              <LocalTitleSubmit
                                type="button"
                                disabled={newDeptSaving || !newDeptName.trim()}
                                onClick={() => void handleCreateInlineDepartment()}
                              >
                                {newDeptSaving ? '생성 중…' : '부처 생성 후 선택'}
                              </LocalTitleSubmit>
                              <LocalTitleCancel
                                type="button"
                                disabled={newDeptSaving}
                                onClick={() => setNewDeptOpen(false)}
                              >
                                취소
                              </LocalTitleCancel>
                            </LocalTitleActions>
                          </ManualEntryGroup>
                        )}
                      </FieldControl>
                    </FieldRow>
                  )}

                  {/* 비고 */}
                  <FieldRow>
                    <FieldLabel as="span">
                      비고<OptionalTag>(선택)</OptionalTag>
                    </FieldLabel>
                    <FieldControl>
                      <Textarea
                        value={notes}
                        onChange={(changeEvent) => setNotes(changeEvent.target.value)}
                        placeholder={
                          isReign
                            ? '재위 관련 특이사항·섭정·존호 등을 두세 문장으로 (선택)'
                            : '재임 관련 특이사항을 두세 문장으로 (선택)'
                        }
                        rows={2}
                      />
                      <CheckboxLabelRow>
                        <input
                          type="checkbox"
                          id="tenure-show-on-events"
                          checked={showOnEvents}
                          onChange={(changeEvent) =>
                            setShowOnEvents(changeEvent.target.checked)
                          }
                        />
                        <label htmlFor="tenure-show-on-events">
                          사건 목록(연대표)에 이 직함 포함
                        </label>
                      </CheckboxLabelRow>
                    </FieldControl>
                  </FieldRow>
    </FormGroup>
  )

  return (
    <>
      <RegisterModal
        isOpen={open}
        onClose={() => {
          void requestClose()
        }}
        title={panelTitle}
        headerActions={
          <HeaderActionsBar>
            <RegisterSectionJumpNav
              sections={sectionJumpItems}
              activeId={activeSectionId}
              onJump={scrollToSection}
              ariaLabel="폼 섹션 이동"
            />
            <AiAssistHeaderButton
              active={aiPanelOpen}
              loading={aiLoading}
              onClick={toggleAiPanel}
            />
            <LayoutModeToggleBtn
              type="button"
              $active={layoutMode === 'split'}
              aria-pressed={layoutMode === 'split'}
              title={
                layoutMode === 'split'
                  ? '1단 세로 보기로 전환'
                  : '기본 정보와 경위·연결을 좌우 2단으로 나란히 보기'
              }
              onClick={toggleLayoutMode}
            >
              {layoutMode === 'split' ? (
                <>
                  <FiMaximize2 size={12} aria-hidden="true" />
                  <span>1단 보기</span>
                </>
              ) : (
                <>
                  <FiColumns size={12} aria-hidden="true" />
                  <span>2단 분할</span>
                </>
              )}
            </LayoutModeToggleBtn>
            {!isEdit && isDirty && !submitting && (
              <HeaderResetBtn
                type="button"
                aria-label="작성 내용 초기화"
                title="입력한 내용을 모두 비우고 처음 상태로 되돌립니다"
                onClick={() => {
                  void handleResetForm()
                }}
              >
                초기화
              </HeaderResetBtn>
            )}
          </HeaderActionsBar>
        }
        maxWidth={
          layoutMode === 'split'
            ? WORKSPACE_REGISTER_MODAL_SIZE.splitWidth
            : WORKSPACE_REGISTER_MODAL_SIZE.singleWidth
        }
        height={WORKSPACE_REGISTER_MODAL_SIZE.height}
        maxHeight={WORKSPACE_REGISTER_MODAL_SIZE.height}
        fullBleedOnMobile
        closeOnEsc={!submitting}
        closeOnOverlayClick={!submitting}
      >
        <PersonRegisterModalFormScroll
          ref={scrollContainerRef}
          onScroll={handleFormScroll}
          onChangeCapture={captureDirtyBaseline}
          onClickCapture={captureDirtyBaseline}
          onKeyDownCapture={captureDirtyBaseline}
        >
          {submitting && (
            <KitBusyBar role="status" aria-live="polite">
              {isEdit
                ? '수정 사항을 저장하는 중...'
                : `${recordNoun} 기록을 등록하는 중...`}
            </KitBusyBar>
          )}
          {isLoadingEdit && (
            <KitFormLoading label={`${recordNoun} 기록을 불러오는 중`} />
          )}
          <FormReveal hidden={isLoadingEdit}>
            <S.Form id={FORM_ID} onSubmit={handleSubmit}>
              {isEdit && tenureId && !editingTenure && !loadingTenures && (
                <InlineMessage $variant="error">
                  재임 기록을 찾을 수 없습니다.
                </InlineMessage>
              )}

              <AiFormAssistPanel
                isOpen={aiPanelOpen}
                loading={aiLoading}
                title={`AI ${recordNoun} 초안 채우기`}
                subtitle={
                  isReign
                    ? '군주명·왕조·재위 연도나 사료 원문을 넣으면 국가·직위·왕호·서수·즉위/퇴위 경위·연관 사건을 채웁니다.'
                    : '직책·재임 기간이나 사료 원문을 넣으면 국가·직위·부처/부대/정당·기간·대수·취임/퇴임 경위를 채웁니다.'
                }
                placeholder={
                  isReign
                    ? '군주명·왕조·재위 연도 또는 사료·백과 원문을 입력하세요 (예: 조선 제4대 국왕 세종, 1418~1450 태종의 선위로 즉위)'
                    : '인물·직책·재임 기간 또는 사료·백과 원문을 입력하세요 (예: 프랭클린 루스벨트 미국 제32대 대통령, 1933~1945)'
                }
                examples={aiExamples}
                initialSeedText={aiSeedText}
                overwriteExisting={aiOverwriteExisting}
                onOverwriteChange={setAiOverwriteExisting}
                onRun={(promptText, modelId) => {
                  void runTenureAiAssist(promptText, modelId)
                }}
                onClose={() => setAiPanelOpen(false)}
                lastSummaryNote={aiLastSummary}
                errorMessage={aiErrorMessage}
                diagnosticNotes={aiDiagnostics}
                onUndo={aiUndoSnapshot ? handleUndoAiAssist : undefined}
              />

              {!aiPanelOpen && aiLastSummary && aiUndoSnapshot && (
                <AiUndoInlineStrip
                  summaryNote={aiLastSummary}
                  onReopen={() => setAiPanelOpen(true)}
                  onUndo={handleUndoAiAssist}
                  onDismiss={() => {
                    setAiLastSummary(null)
                    setAiUndoSnapshot(null)
                  }}
                />
              )}

              <LabeledRowsWrap>
                {layoutMode === 'split' ? (
                  <TenureSplitColumnsGrid data-testid="tenure-form-split-grid">
                    <TenureSplitColumnLeft
                      id="tenure-form-split-left"
                      data-testid="tenure-form-split-left"
                    >
                      {basicGroupNode}
                    </TenureSplitColumnLeft>
                    <TenureSplitColumnRight
                      id="tenure-form-split-right"
                      data-testid="tenure-form-split-right"
                    >
                      {linkGroupNode}
                    </TenureSplitColumnRight>
                  </TenureSplitColumnsGrid>
                ) : (
                  <>
                    {basicGroupNode}
                    {linkGroupNode}
                  </>
                )}
              </LabeledRowsWrap>
            </S.Form>
          </FormReveal>
        </PersonRegisterModalFormScroll>
        <PersonRegisterModalStickyFooter>
          {isEdit && (
            <FooterDeleteBtn
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              disabled={submitting}
            >
              삭제
            </FooterDeleteBtn>
          )}
          {!submitting && !isLoadingEdit && (
            <FooterHint $warning={missingRequired.length > 0}>
              {missingRequired.length > 0 ? (
                <FooterJumpButton
                  type="button"
                  onClick={() => focusField(missingRequired[0].fieldId)}
                  title="클릭하면 해당 필수 입력 칸으로 이동합니다"
                >
                  <FooterStepDots aria-hidden="true">
                    {requiredStepChecklist.map((stepItem) => (
                      <FooterStepDot
                        key={stepItem.key}
                        $filled={stepItem.filled}
                      />
                    ))}
                  </FooterStepDots>
                  <span>필수 입력: {missingRequired[0].label}</span>
                  {missingRequired.length > 1 && (
                    <FooterMissingCount>
                      외 {missingRequired.length - 1}건
                    </FooterMissingCount>
                  )}
                  <FooterJumpArrow aria-hidden="true">→</FooterJumpArrow>
                </FooterJumpButton>
              ) : (
                <FooterReadyGroup>
                  <FooterReadyBadge>
                    ✓ {isEdit ? '수정 준비 완료' : '등록 준비 완료'}
                  </FooterReadyBadge>
                  <FooterShortcutItem>
                    <FooterKbd>⌘↵</FooterKbd>
                    <span>저장</span>
                  </FooterShortcutItem>
                  {!isEdit && (
                    <FooterShortcutItem>
                      <FooterKbd>⇧⌘↵</FooterKbd>
                      <span>등록 후 계속</span>
                    </FooterShortcutItem>
                  )}
                </FooterReadyGroup>
              )}
            </FooterHint>
          )}
          <FooterActions>
            <PersonRegisterModalCancelBtn
              type="button"
              onClick={() => {
                void requestClose()
              }}
              disabled={submitting}
            >
              {pendingSuccessRef.current ? '닫기' : '취소'}
            </PersonRegisterModalCancelBtn>
            {!isEdit && (
              <PersonRegisterModalCancelBtn
                type="button"
                disabled={submitDisabled}
                title={`저장 후 창을 닫지 않고 같은 인물의 다음 ${recordNoun} 기록을 이어 등록합니다 — 국가·직위는 남기고 기간·경위는 비웁니다 (단축키: ⌘/Ctrl + Shift + Enter)`}
                onClick={() => requestSubmit({ continueAfterSave: true })}
              >
                등록 후 계속
              </PersonRegisterModalCancelBtn>
            )}
            <ProgressPrimaryBtn
              type="submit"
              form={FORM_ID}
              $progress={requiredProgressRatio}
              disabled={submitDisabled}
              aria-label={submitting ? '처리 중…' : submitLabelText}
              title={
                missingRequired.length > 0
                  ? `${missingRequired.map((item) => item.label).join('·')} 입력 필요`
                  : '단축키: ⌘/Ctrl + Enter'
              }
              onClick={() => {
                continueAfterSaveRef.current = false
              }}
            >
              <span>{submitting ? '처리 중…' : submitLabelText}</span>
              {!submitting && missingRequired.length > 0 && (
                <ProgressCount aria-hidden="true">
                  {filledRequiredCount}/{totalRequiredCount}
                </ProgressCount>
              )}
            </ProgressPrimaryBtn>
          </FooterActions>
        </PersonRegisterModalStickyFooter>
      </RegisterModal>

      <CountryPicker
        isOpen={countryModalOpen}
        onClose={() => setCountryModalOpen(false)}
        mode="single"
        title="국가·정체 선택"
        placeholder="국가명·왕조명·영문명으로 검색..."
        modernCountries={modernCountryOptions}
        historicalCountries={historicalCountryOptions}
        selectedIds={
          historicalCountryId
            ? [historicalCountryId]
            : countryId
              ? [countryId]
              : []
        }
        hintYearRange={hintYearRange}
        onSelect={(picked) => {
          if (picked.isHistorical) {
            setCountryId('')
            setHistoricalCountryId(picked.id)
          } else {
            setCountryId(picked.id || '')
            setHistoricalCountryId(null)
          }
          releasePositionOnCountryChange()
          setCountryModalOpen(false)
        }}
        onClearSelection={
          countryId || historicalCountryId
            ? () => {
                setCountryId('')
                setHistoricalCountryId(null)
                releasePositionOnCountryChange()
                setCountryModalOpen(false)
              }
            : undefined
        }
        clearSelectionLabel="선택 안 함"
      />

      {eventAttachModalOpen && (cabinetId || initialCabinetId) && (
        <CabinetEventAttachModal
          cabinetId={(cabinetId ?? initialCabinetId) as string}
          onClose={() => setEventAttachModalOpen(false)}
          onAttached={() => {
            setEventAttachModalOpen(false)
            notify.success('사건이 이 행정부에 연결되었습니다.')
          }}
        />
      )}

      {/* 즉위·취임 사건 선택 */}
      <EventPickerModal
        isOpen={accessionEventPickerOpen}
        onClose={() => setAccessionEventPickerOpen(false)}
        onSelect={(picked) => {
          setLinkedAccessionEvent(picked)
          setAccessionEventPickerOpen(false)
        }}
        title={isReign ? '즉위·대관식 사건 연결' : '취임 사건 연결'}
      />

      {/* 시작/종료 달력 보조 — 파츠 입력과 병행. 완전일자만 초기값으로 넘긴다 */}
      {datePickerSide &&
        (() => {
          const parts = datePickerSide === 'start' ? start : end
          const initialDate =
            parts.year && parts.month && parts.day ? buildPartialDateString(parts) : undefined
          const apply = datePickerSide === 'start' ? patchStart : patchEnd
          return (
            <DatePickerModal
              isOpen
              initialDate={initialDate}
              title={
                datePickerSide === 'start'
                  ? isReign
                    ? '즉위일'
                    : '취임일'
                  : isReign
                    ? '퇴위일'
                    : '퇴임일'
              }
              onSelect={(date) => {
                apply(parsePartialDateString(date))
                setDatePickerSide(null)
              }}
              onClose={() => setDatePickerSide(null)}
            />
          )
        })()}

      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title={isReign ? '재위 기록 삭제' : '재임 기록 삭제'}
        message={`이 ${isReign ? '재위' : '재임'} 기록을 삭제하시겠습니까? 되돌릴 수 없습니다.`}
        confirmLabel={submitting ? '삭제 중…' : '삭제'}
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </>
  )
}
