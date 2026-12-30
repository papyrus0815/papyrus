/**
 * 사건 등록 AI 사이드바·후보 줄에서 모달 팝업 없이 제자리(인라인)로 여는 국가·군부대 경량 검색 드롭다운.
 *
 * - `InlineCountryQuickPicker`: 현대·역사 국가 통합 검색 (사건 연도 존속 국가 우선 정렬)
 * - `InlineMilitaryUnitQuickPicker`: 기존 등록 군부대·사령부 검색
 *
 * UI 규격: 4면 균일 1px solid 플랫 테두리(border-left 강조선 금지).
 */
import { useEffect, useMemo, useRef, useState } from 'react'

import { FiSearch, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import {
  formatCountryYearShort,
  getCountryYearRange,
} from '@/shared/lib/country-period'
import { filterCountriesByQuery } from '@/shared/lib/country-picker-filter'
import type {
  CountryPickerHistoricalOption,
  CountryPickerModernOption,
  CountryPickerPick,
} from '@/shared/ui/country-picker'
import type { SelectOption } from '@/shared/ui/select-modal/select-modal'

export const MAX_INLINE_RESULTS = 10

export interface InlineCountryQuickPickerProps {
  initialQuery?: string
  eventYear?: number | null
  modernCountries: CountryPickerModernOption[]
  historicalCountries: CountryPickerHistoricalOption[]
  placeholder?: string
  ariaLabel?: string
  onSelect: (pick: CountryPickerPick) => void
  onClose: () => void
}

interface RankedCountryEntry {
  pick: CountryPickerPick
  badge: string
  score: number
}

export function InlineCountryQuickPicker({
  initialQuery = '',
  eventYear = null,
  modernCountries,
  historicalCountries,
  placeholder = '국가·역사 정치체 이름 검색 (예: 조선, 비잔티움)…',
  ariaLabel = '인라인 국가 검색',
  onSelect,
  onClose,
}: InlineCountryQuickPickerProps) {
  const [queryText, setQueryText] = useState(initialQuery)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const results = useMemo<RankedCountryEntry[]>(() => {
    const matchedHistorical = filterCountriesByQuery(
      historicalCountries,
      queryText,
    )
    const matchedModern = filterCountriesByQuery(modernCountries, queryText)
    const normalized = queryText.trim().toLowerCase()

    const entries: RankedCountryEntry[] = []

    for (const histItem of matchedHistorical) {
      const yearRange = getCountryYearRange(histItem)
      const overlapsEventYear =
        eventYear != null &&
        yearRange != null &&
        (yearRange.start == null || yearRange.start <= eventYear) &&
        (yearRange.end == null || yearRange.end >= eventYear)
      const exactPrefix =
        normalized.length > 0 &&
        histItem.name.toLowerCase().startsWith(normalized)
      let rankScore = 2
      if (overlapsEventYear) rankScore += 5
      if (exactPrefix) rankScore += 3

      const startShort = formatCountryYearShort(yearRange.start)
      const endShort = formatCountryYearShort(yearRange.end)
      const periodText =
        startShort || endShort
          ? `${startShort || '?'}–${endShort || '미상'}`
          : ''

      entries.push({
        pick: {
          id: histItem.id,
          name: histItem.name,
          isHistorical: true,
        },
        badge: periodText ? `역사 · ${periodText}` : '역사 국가',
        score: rankScore,
      })
    }

    for (const modItem of matchedModern) {
      const exactPrefix =
        normalized.length > 0 &&
        modItem.name.toLowerCase().startsWith(normalized)
      let rankScore = eventYear != null && eventYear < 1900 ? 0 : 3
      if (exactPrefix) rankScore += 3

      entries.push({
        pick: {
          id: modItem.id,
          name: modItem.name,
          isHistorical: false,
        },
        badge: modItem.flagEmoji
          ? `${modItem.flagEmoji} 현대 국가`
          : '현대 국가',
        score: rankScore,
      })
    }

    entries.sort(
      (left, right) =>
        right.score - left.score ||
        left.pick.name.localeCompare(right.pick.name, 'ko'),
    )
    return entries.slice(0, MAX_INLINE_RESULTS)
  }, [eventYear, historicalCountries, modernCountries, queryText])

  return (
    <InlineBox
      role="region"
      aria-label={`${ariaLabel} 영역`}
      onKeyDown={(keyEvent) => {
        if (keyEvent.key === 'Escape') {
          keyEvent.stopPropagation()
          keyEvent.preventDefault()
          onClose()
        }
      }}
    >
      <SearchRow>
        <FiSearch size={12.5} aria-hidden="true" />
        <SearchInput
          ref={inputRef}
          type="text"
          value={queryText}
          aria-label={ariaLabel}
          placeholder={placeholder}
          onChange={(changeEvent) => setQueryText(changeEvent.target.value)}
          onKeyDown={(keyEvent) => {
            if (keyEvent.key === 'Enter' && results.length > 0) {
              keyEvent.preventDefault()
              onSelect(results[0].pick)
            }
          }}
        />
        <CloseIconBtn
          type="button"
          aria-label="인라인 국가 검색 닫기"
          title="닫기 (Esc)"
          onClick={onClose}
        >
          <FiX size={13} aria-hidden="true" />
        </CloseIconBtn>
      </SearchRow>

      {results.length === 0 ? (
        <EmptyLine>일치하는 등록 국가가 없습니다</EmptyLine>
      ) : (
        <ResultList role="listbox" aria-label={`${ariaLabel} 결과`}>
          {results.map((entry) => (
            <ResultItemBtn
              key={`${entry.pick.isHistorical ? 'H' : 'M'}:${entry.pick.id}`}
              type="button"
              role="option"
              onClick={() => onSelect(entry.pick)}
            >
              <ResultTitle>{entry.pick.name}</ResultTitle>
              <ResultMeta>{entry.badge}</ResultMeta>
            </ResultItemBtn>
          ))}
        </ResultList>
      )}
    </InlineBox>
  )
}

export interface InlineMilitaryUnitQuickPickerProps {
  initialQuery?: string
  options: SelectOption<string>[]
  isLoading?: boolean
  ariaLabel?: string
  onSelect: (unitId: string) => void
  onClose: () => void
}

export function InlineMilitaryUnitQuickPicker({
  initialQuery = '',
  options,
  isLoading = false,
  ariaLabel = '인라인 군부대 검색',
  onSelect,
  onClose,
}: InlineMilitaryUnitQuickPickerProps) {
  const [queryText, setQueryText] = useState(initialQuery)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const filtered = useMemo(() => {
    const normalized = queryText.trim().toLowerCase()
    if (!normalized) return options.slice(0, MAX_INLINE_RESULTS)
    return options
      .filter((optionItem) => {
        const hay = `${optionItem.label} ${optionItem.description ?? ''} ${optionItem.group ?? ''}`.toLowerCase()
        return hay.includes(normalized)
      })
      .slice(0, MAX_INLINE_RESULTS)
  }, [options, queryText])

  return (
    <InlineBox
      role="region"
      aria-label={`${ariaLabel} 영역`}
      onKeyDown={(keyEvent) => {
        if (keyEvent.key === 'Escape') {
          keyEvent.stopPropagation()
          keyEvent.preventDefault()
          onClose()
        }
      }}
    >
      <SearchRow>
        <FiSearch size={12.5} aria-hidden="true" />
        <SearchInput
          ref={inputRef}
          type="text"
          value={queryText}
          aria-label={ariaLabel}
          placeholder="부대·사령부명, 약칭, 소속 국가 검색…"
          onChange={(changeEvent) => setQueryText(changeEvent.target.value)}
          onKeyDown={(keyEvent) => {
            if (keyEvent.key === 'Enter' && filtered.length > 0) {
              keyEvent.preventDefault()
              onSelect(filtered[0].value)
            }
          }}
        />
        <CloseIconBtn
          type="button"
          aria-label="인라인 군부대 검색 닫기"
          title="닫기 (Esc)"
          onClick={onClose}
        >
          <FiX size={13} aria-hidden="true" />
        </CloseIconBtn>
      </SearchRow>

      {isLoading ? (
        <EmptyLine>군부대 목록을 불러오는 중…</EmptyLine>
      ) : filtered.length === 0 ? (
        <EmptyLine>일치하는 등록 군부대가 없습니다</EmptyLine>
      ) : (
        <ResultList role="listbox" aria-label={`${ariaLabel} 결과`}>
          {filtered.map((optionItem) => (
            <ResultItemBtn
              key={optionItem.value}
              type="button"
              role="option"
              onClick={() => onSelect(optionItem.value)}
            >
              <ResultTitle>{optionItem.label}</ResultTitle>
              {optionItem.description && (
                <ResultMeta>{optionItem.description}</ResultMeta>
              )}
            </ResultItemBtn>
          ))}
        </ResultList>
      )}
    </InlineBox>
  )
}

export const InlineBox = styled.div`
  margin-top: 4px;
  border-radius: 9px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.14)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#16181d' : '#ffffff'};
  overflow: hidden;
`

export const SearchRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 8px 6px 10px;
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.07)'};
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  outline: none;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const CloseIconBtn = styled.button`
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const ResultList = styled.div`
  max-height: 196px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 3px;
`

export const ResultItemBtn = styled.button`
  width: 100%;
  border: none;
  border-radius: 6px;
  background: transparent;
  padding: 6px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  font: inherit;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)'};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

export const ResultTitleGroup = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
`

export const ResultTitle = styled.strong`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const ResultSub = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

export const ResultMeta = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 56%;
`

export const EmptyLine = styled.div`
  padding: 10px 12px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
