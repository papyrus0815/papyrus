/**
 * 인라인 날짜 입력 — 출생일/사망일을 모달 대신 폼 안에서 직접 타이핑.
 * AD/BC 토글(canon segmentToggleMixin) + 연/월/일 숫자 입력 + 달력 보조 버튼(정밀 선택은 DatePickerModal).
 * BC 처리: 문자열 era/year/month/day를 그대로 보관(네이티브 Date 파싱 안 함).
 * 미상/생존 중 등 비활성 상태는 disabled로 안내 박스만 표시.
 */
import React, { useRef } from 'react'

import { FiCalendar } from 'react-icons/fi'
import { softButtonCss, softFieldCss } from '@/shared/styles/soft-field'
import styled from 'styled-components'

import type { Era } from '@/shared/api/persons'
import {
  kitC,
  kitDateTriggerCss,
} from '@/shared/ui/register-form-kit/register-form-kit'

import {
  FONT,
  RADIUS,
  segmentGroupMixin,
  segmentItemMixin,
} from '../_form-primitives'

interface InlineDateFieldProps {
  era: Era
  year: string
  month: string
  day: string
  onEra: (era: Era) => void
  onYear: (value: string) => void
  onMonth: (value: string) => void
  onDay: (value: string) => void
  /** 달력 보조 — DatePickerModal 열기 */
  onOpenPicker: () => void
  /** 미상/생존 중 등 입력 비활성 */
  disabled?: boolean
  disabledLabel?: string
  error?: boolean
  /** 오류 메시지 연결(role=alert 요소 id) — 역전 검증 등 외부 오류를 연도 입력에 연결 */
  ariaDescribedBy?: string
  ariaLabel: string
  /**
   * 'field' — 사건 등록 폼의 날짜 칸과 같은 **한 칸**(달력 아이콘 · 연.월.일 · 서기/기원전).
   * 칸을 누르면 연도로, 아이콘을 누르면 칸 아래 드롭다운 달력(호출부가 anchorId로 붙인다).
   * 칸 안에서 직접 치는 입력은 그대로라 '연도만'·기원전 저장이 달력 없이도 된다.
   * 'segments'(기본) — 예전 모양(AD|BC 토글 + 테 두른 연·월·일 + 달력 버튼). 다른 호출부 무변경.
   */
  appearance?: 'segments' | 'field'
  /** 'field'일 때 칸(드롭다운 기준 요소)의 id */
  anchorId?: string
  /** 'field'일 때 드롭다운이 이 칸에서 열려 있는지 — 칸에 포커스 링을 유지 */
  pickerOpen?: boolean
}

const digits = (value: string, max: number) =>
  value.replace(/[^0-9]/g, '').slice(0, max)

/**
 * 월 입력 자동 보정:
 * - 2~9 한 자리를 입력하면 16월·20월 등은 존재하지 않으므로 즉시 '02'~'09'로 보정한다.
 * - '1' 뒤에 3~9를 입력해 '13'~'19'(예: 16)가 되면 13~19월은 없으므로 '03'~'09'(예: 06)로 보정한다.
 * - 이미 2자리(예: '06')가 채워진 상태에서 새 숫자를 치면 새로 친 숫자로 덮어쓴다.
 */
export function normalizeMonthInput(rawValue: string, prevMonth: string): string {
  const onlyDigits = rawValue.replace(/[^0-9]/g, '')
  let candidate = onlyDigits.slice(0, 2)

  if (prevMonth.length === 2 && onlyDigits.length > 2) {
    if (onlyDigits.startsWith(prevMonth)) {
      candidate = onlyDigits.slice(prevMonth.length, prevMonth.length + 1)
    } else if (onlyDigits.endsWith(prevMonth)) {
      candidate = onlyDigits.slice(0, 1)
    }
  }

  if (candidate.length === 1) {
    const singleDigit = Number(candidate)
    const isDeletingFromPadded =
      prevMonth.length === 2 &&
      prevMonth.startsWith('0') &&
      prevMonth.endsWith(candidate) &&
      onlyDigits.length === 1
    if (!isDeletingFromPadded && singleDigit >= 2 && singleDigit <= 9) {
      return `0${candidate}`
    }
    return candidate
  }

  if (candidate.length === 2) {
    const twoDigit = Number(candidate)
    const secondDigit = Number(candidate[1])
    if (twoDigit > 12 && secondDigit >= 2 && secondDigit <= 9) {
      return `0${secondDigit}`
    }
    if (twoDigit === 0) {
      return '0'
    }
  }

  return candidate
}

/**
 * 일 입력 자동 보정:
 * - 4~9 한 자리를 입력하면 40일~99일은 존재하지 않으므로 즉시 '04'~'09'로 보정한다.
 * - '3' 뒤에 2~9를 입력해 '32'~'39'(예: 35)가 되면 32~39일은 없으므로 '02'~'09'(예: 05)로 보정한다.
 * - 이미 2자리(예: '05')가 채워진 상태에서 새 숫자를 치면 새로 친 숫자로 덮어쓴다.
 */
export function normalizeDayInput(rawValue: string, prevDay: string): string {
  const onlyDigits = rawValue.replace(/[^0-9]/g, '')
  let candidate = onlyDigits.slice(0, 2)

  if (prevDay.length === 2 && onlyDigits.length > 2) {
    if (onlyDigits.startsWith(prevDay)) {
      candidate = onlyDigits.slice(prevDay.length, prevDay.length + 1)
    } else if (onlyDigits.endsWith(prevDay)) {
      candidate = onlyDigits.slice(0, 1)
    }
  }

  if (candidate.length === 1) {
    const singleDigit = Number(candidate)
    const isDeletingFromPadded =
      prevDay.length === 2 &&
      prevDay.startsWith('0') &&
      prevDay.endsWith(candidate) &&
      onlyDigits.length === 1
    if (!isDeletingFromPadded && singleDigit >= 4 && singleDigit <= 9) {
      return `0${candidate}`
    }
    return candidate
  }

  if (candidate.length === 2) {
    const twoDigit = Number(candidate)
    const secondDigit = Number(candidate[1])
    if (twoDigit > 31 && secondDigit >= 2 && secondDigit <= 9) {
      return `0${secondDigit}`
    }
    if (twoDigit === 0) {
      return '0'
    }
  }

  return candidate
}

export function InlineDateField({
  era,
  year,
  month,
  day,
  onEra,
  onYear,
  onMonth,
  onDay,
  onOpenPicker,
  disabled,
  disabledLabel,
  error,
  ariaDescribedBy,
  ariaLabel,
  appearance = 'segments',
  anchorId,
  pickerOpen,
}: InlineDateFieldProps) {
  const yearRef = useRef<HTMLInputElement>(null)
  const monthRef = useRef<HTMLInputElement>(null)
  const dayRef = useRef<HTMLInputElement>(null)
  const latestMonthRef = useRef(month)
  const latestDayRef = useRef(day)
  latestMonthRef.current = month
  latestDayRef.current = day

  if (disabled) {
    return appearance === 'field' ? (
      <FieldBox id={anchorId} $disabled aria-label={ariaLabel}>
        <FiCalendar size={14} aria-hidden="true" />
        <FieldDisabledText>{disabledLabel}</FieldDisabledText>
      </FieldBox>
    ) : (
      <DisabledBox aria-label={ariaLabel}>{disabledLabel}</DisabledBox>
    )
  }
  if (appearance === 'field') {
    return (
      <FieldBox
        id={anchorId}
        role="group"
        aria-label={ariaLabel}
        $error={error}
        data-open={pickerOpen || undefined}
        // 칸의 빈 곳(입력칸 사이·오른쪽 여백)을 눌러도 입력이 시작되게 — 사건 날짜 칸처럼 칸 전체가 표적
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault()
            yearRef.current?.focus()
          }
        }}
      >
        <FieldIconBtn
          type="button"
          onClick={onOpenPicker}
          aria-label="달력으로 선택"
          aria-haspopup="dialog"
          aria-expanded={pickerOpen ?? false}
          title="달력으로 선택"
        >
          <FiCalendar size={14} />
        </FieldIconBtn>
        <BareInput
          ref={yearRef}
          $w={46}
          inputMode="numeric"
          placeholder="연도"
          aria-label="연도"
          aria-invalid={error || undefined}
          aria-describedby={ariaDescribedBy}
          value={year}
          onChange={(event) => {
            const next = digits(event.target.value, 4)
            onYear(next)
            if (next.length === 4 && year.length < 4) {
              monthRef.current?.focus()
            }
          }}
          onKeyDown={(event) => {
            if (event.key === '-') {
              event.preventDefault()
              onEra(era === 'BC' ? 'AD' : 'BC')
            } else if ((event.key === '.' || event.key === '/') && year.length > 0) {
              event.preventDefault()
              monthRef.current?.focus()
            }
          }}
        />
        <FieldSep>.</FieldSep>
        <BareInput
          ref={monthRef}
          $w={26}
          inputMode="numeric"
          placeholder="월"
          aria-label="월"
          aria-invalid={error || undefined}
          value={month}
          onChange={(event) => {
            const next = normalizeMonthInput(event.target.value, month)
            latestMonthRef.current = next
            onMonth(next)
            if (next.length === 2 && (month.length < 2 || next !== month)) {
              dayRef.current?.focus()
            }
          }}
          onBlur={() => {
            if (latestMonthRef.current === '1') {
              latestMonthRef.current = '01'
              onMonth('01')
            }
          }}
          onKeyDown={(event) => {
            if ((event.key === '.' || event.key === '/') && month.length > 0) {
              event.preventDefault()
              if (latestMonthRef.current === '1') {
                latestMonthRef.current = '01'
                onMonth('01')
              }
              dayRef.current?.focus()
            } else if (event.key === 'Backspace' && /^0[1-9]$/.test(month)) {
              event.preventDefault()
              latestMonthRef.current = ''
              onMonth('')
            } else if (event.key === 'Backspace' && month === '') {
              event.preventDefault()
              yearRef.current?.focus()
            }
          }}
        />
        <FieldSep>.</FieldSep>
        <BareInput
          ref={dayRef}
          $w={26}
          inputMode="numeric"
          placeholder="일"
          aria-label="일"
          aria-invalid={error || undefined}
          value={day}
          onChange={(event) => {
            const nextDay = normalizeDayInput(event.target.value, day)
            latestDayRef.current = nextDay
            onDay(nextDay)
          }}
          onBlur={() => {
            const currentDay = latestDayRef.current
            if (
              currentDay.length === 1 &&
              Number(currentDay) >= 1 &&
              Number(currentDay) <= 3
            ) {
              const paddedDay = `0${currentDay}`
              latestDayRef.current = paddedDay
              onDay(paddedDay)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Backspace' && /^0[1-9]$/.test(day)) {
              event.preventDefault()
              latestDayRef.current = ''
              onDay('')
            } else if (event.key === 'Backspace' && day === '') {
              event.preventDefault()
              monthRef.current?.focus()
            }
          }}
        />
        <EraSwitch
          type="button"
          $bc={era === 'BC'}
          onClick={() => onEra(era === 'BC' ? 'AD' : 'BC')}
          aria-label={`기원 ${era === 'BC' ? '기원전' : '서기'} — 눌러서 바꾸기`}
          title="서기 ↔ 기원전"
        >
          {era === 'BC' ? '기원전' : '서기'}
        </EraSwitch>
      </FieldBox>
    )
  }
  return (
    <Wrap role="group" aria-label={ariaLabel}>
      <EraToggle>
        <EraBtn
          type="button"
          $active={era === 'AD'}
          aria-pressed={era === 'AD'}
          onClick={() => onEra('AD')}
        >
          AD
        </EraBtn>
        <EraBtn
          type="button"
          $active={era === 'BC'}
          aria-pressed={era === 'BC'}
          onClick={() => onEra('BC')}
        >
          BC
        </EraBtn>
      </EraToggle>
      <Fields>
        <DateInput
          $w={60}
          $error={error}
          inputMode="numeric"
          placeholder="년"
          aria-label="연도"
          aria-invalid={error || undefined}
          aria-describedby={ariaDescribedBy}
          value={year}
          onChange={(event) => onYear(digits(event.target.value, 4))}
          onKeyDown={(event) => {
            if (event.key === '-') {
              event.preventDefault()
              onEra(era === 'BC' ? 'AD' : 'BC')
            }
          }}
        />
        <Sep>.</Sep>
        <DateInput
          $w={44}
          $error={error}
          inputMode="numeric"
          placeholder="월"
          aria-label="월"
          aria-invalid={error || undefined}
          value={month}
          onChange={(event) => {
            const nextMonth = normalizeMonthInput(event.target.value, month)
            latestMonthRef.current = nextMonth
            onMonth(nextMonth)
          }}
          onBlur={() => {
            if (latestMonthRef.current === '1') {
              latestMonthRef.current = '01'
              onMonth('01')
            }
          }}
        />
        <Sep>.</Sep>
        <DateInput
          $w={44}
          $error={error}
          inputMode="numeric"
          placeholder="일"
          aria-label="일"
          aria-invalid={error || undefined}
          value={day}
          onChange={(event) => {
            const nextDay = normalizeDayInput(event.target.value, day)
            latestDayRef.current = nextDay
            onDay(nextDay)
          }}
          onBlur={() => {
            const currentDay = latestDayRef.current
            if (
              currentDay.length === 1 &&
              Number(currentDay) >= 1 &&
              Number(currentDay) <= 3
            ) {
              const paddedDay = `0${currentDay}`
              latestDayRef.current = paddedDay
              onDay(paddedDay)
            }
          }}
        />
        <PickerBtn
          type="button"
          onClick={onOpenPicker}
          aria-label="달력으로 선택"
          title="달력으로 선택"
        >
          <FiCalendar size={15} />
        </PickerBtn>
      </Fields>
    </Wrap>
  )
}

/*
 * 기원 토글과 연·월·일을 **한 줄**에 둔다 — 토글이 제 줄을 따로 차지해 날짜 하나가 두 줄
 * (AD|BC / 년.월.일)로 보였다. 좁은 칸에선 줄바꿈해 예전 모양으로 돌아간다.
 * 모든 컨트롤 높이는 CONTROL_H 하나(토글·입력·달력 버튼 윗선이 어긋나지 않게).
 */
const CONTROL_H = '34px'

const Wrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-width: 0;
`

const EraToggle = styled.div`
  ${({ theme }) => segmentGroupMixin(theme)}
  box-sizing: border-box;
  height: ${CONTROL_H};
`

const EraBtn = styled.button<{ $active?: boolean }>`
  ${({ theme, $active }) => segmentItemMixin(theme, $active)}
  padding: 0 9px;
`

const Fields = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`

const DateInput = styled.input<{ $w: number; $error?: boolean }>`
  box-sizing: border-box;
  width: ${({ $w }) => $w}px;
  height: ${CONTROL_H};
  padding: 0 6px;
  text-align: center;
  font-size: ${FONT.body};
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f9fafb'};
  border: 1px solid
    ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.border.default};
  border-radius: ${RADIUS.control};
  outline: none;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#fff'};
  }
  /* iOS 줌 방지 */
  @media (max-width: 768px) {
    font-size: 16px;
  }
  ${softFieldCss()}
`

const Sep = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: ${FONT.meta};
`

const PickerBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${CONTROL_H};
  height: ${CONTROL_H};
  margin-left: 2px;
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: ${RADIUS.control};
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  }
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  ${softButtonCss()}
`

const DisabledBox = styled.div`
  box-sizing: border-box;
  display: flex;
  align-items: center;
  height: ${CONTROL_H};
  padding: 0 12px;
  font-size: ${FONT.body};
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#fafafa'};
  border: 1px dashed ${({ theme }) => theme.colors.border.default};
  border-radius: ${RADIUS.control};
`

// ─── appearance='field' — 사건 등록 폼 날짜 칸(DateInputWrapper)과 같은 한 칸 ────────

/*
 * 사건 등록 폼 날짜 칸(DateInputWrapper)과 **같은 칸** — 흰 바탕·테 #e5e5e5·r8·높이 36,
 * 포커스/드롭다운 열림이면 primary 테 + 3px 헤일로. 값은 register-form-kit(kitDateTriggerCss).
 */
const FieldBox = styled.div<{ $error?: boolean; $disabled?: boolean }>`
  ${kitDateTriggerCss}
  gap: 2px;
  width: 100%;
  min-width: 196px;
  height: 38px;
  padding: 0 10px 0 6px;
  cursor: ${({ $disabled }) => ($disabled ? 'default' : 'text')};
  ${({ $disabled, theme }) =>
    $disabled
      ? `background: ${theme.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#fafafa'};`
      : ''}

  > svg {
    margin: 0 6px 0 8px;
    color: ${({ theme }) => kitC(theme).textMuted};
    flex-shrink: 0;
  }
`

const FieldIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-right: 5px;
  flex-shrink: 0;
  color: ${({ theme }) => kitC(theme).textMuted};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.03)'};
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.activeLight};
  }
  &:focus-visible {
    outline: none;
    color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.activeLight};
  }
  ${softButtonCss({ bare: true })}
`

/** 테 없는 숫자 칸 — 칸(FieldBox) 하나가 테를 가진다 */
const BareInput = styled.input<{ $w: number }>`
  width: ${({ $w }) => $w}px;
  padding: 4px 0;
  text-align: center;
  font-size: ${FONT.body};
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};
  background: transparent;
  border: none;
  border-radius: 4px;
  outline: none;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    background: ${({ theme }) => theme.colors.activeLight};
  }
  @media (max-width: 768px) {
    font-size: 16px;
  }
`

const FieldSep = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: ${FONT.body};
`

/** 서기/기원전 — 칸 오른쪽 끝의 작은 글 스위치(기원전일 때만 강조) */
const EraSwitch = styled.button<{ $bc: boolean }>`
  margin-left: auto;
  min-height: 24px;
  padding: 2px 9px;
  flex-shrink: 0;
  font-size: ${FONT.meta};
  font-weight: ${({ $bc }) => ($bc ? 600 : 500)};
  color: ${({ $bc, theme }) =>
    $bc ? theme.colors.active : theme.colors.text.secondary};
  background: ${({ $bc, theme }) =>
    $bc
      ? theme.colors.activeLight
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.03)'
        : 'rgba(0, 0, 0, 0.02)'};
  border: 1px solid ${({ $bc, theme }) =>
    $bc ? theme.colors.active : theme.colors.border.light};
  border-radius: ${RADIUS.pill};
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.active};
    border-color: ${({ theme }) => theme.colors.active};
    background: ${({ theme }) => theme.colors.activeLight};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  ${({ $bc }) => !$bc && softButtonCss({ bare: true })}
`

const FieldDisabledText = styled.span`
  font-size: ${FONT.body};
  color: ${({ theme }) => theme.colors.text.tertiary};
`
