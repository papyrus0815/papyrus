/**
 * 사건 등록 AI 사이드바·인물 후보 줄에서 모달 팝업 없이 제자리(인라인)로 여는 기존 인물 검색 드롭다운.
 */
import { useEffect, useMemo, useRef, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiSearch, FiX } from 'react-icons/fi'

import { getAllPersons, type PersonResponseDto } from '@/shared/api/persons'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import {
  headlineOffice,
  lifeSpanLabel,
  matchesQuery,
  searchHaystack,
} from '@/shared/ui/person-picker/person-picker.lib'

import {
  CloseIconBtn,
  EmptyLine,
  InlineBox,
  MAX_INLINE_RESULTS,
  ResultItemBtn,
  ResultList,
  ResultMeta,
  ResultSub,
  ResultTitle,
  ResultTitleGroup,
  SearchInput,
  SearchRow,
} from './inline-entity-pickers'

export interface InlinePersonQuickPickerProps {
  initialQuery?: string
  ariaLabel?: string
  disabled?: boolean
  onSelect: (personId: string, personName: string) => void
  onClose: () => void
}

export function InlinePersonQuickPicker({
  initialQuery = '',
  ariaLabel = '인라인 등록 인물 검색',
  disabled = false,
  onSelect,
  onClose,
}: InlinePersonQuickPickerProps) {
  const [queryText, setQueryText] = useState(initialQuery)
  const inputRef = useRef<HTMLInputElement>(null)

  const { data: persons = [], isLoading } = useQuery<PersonResponseDto[]>({
    queryKey: ['persons', 'all'],
    queryFn: getAllPersons,
    staleTime: 5 * 60_000,
  })

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const results = useMemo(() => {
    const trimmed = queryText.trim()
    const matched = persons.filter((personRow) =>
      trimmed ? matchesQuery(searchHaystack(personRow), trimmed) : true,
    )
    return matched.slice(0, MAX_INLINE_RESULTS).map((personRow) => {
      const displayName = getPersonDisplayName(personRow)
      const spanText = lifeSpanLabel(personRow)
      const officeText = headlineOffice(personRow)
      const countryText = personRow.country?.name ?? null
      const metaText = [spanText, countryText, officeText]
        .filter(Boolean)
        .join(' · ')
      return {
        id: personRow.id,
        displayName,
        originalName: personRow.originalName ?? null,
        metaText,
      }
    })
  }, [persons, queryText])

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
          placeholder="등록된 인물 이름·원어·생몰 연도 검색…"
          onChange={(changeEvent) => setQueryText(changeEvent.target.value)}
          onKeyDown={(keyEvent) => {
            if (keyEvent.key === 'Enter' && results.length > 0 && !disabled) {
              keyEvent.preventDefault()
              onSelect(results[0].id, results[0].displayName)
            }
          }}
        />
        <CloseIconBtn
          type="button"
          aria-label="인라인 인물 검색 닫기"
          title="닫기 (Esc)"
          onClick={onClose}
        >
          <FiX size={13} aria-hidden="true" />
        </CloseIconBtn>
      </SearchRow>

      {isLoading ? (
        <EmptyLine>인물 목록을 불러오는 중…</EmptyLine>
      ) : results.length === 0 ? (
        <EmptyLine>일치하는 등록 인물이 없습니다</EmptyLine>
      ) : (
        <ResultList role="listbox" aria-label={`${ariaLabel} 결과`}>
          {results.map((personEntry) => (
            <ResultItemBtn
              key={personEntry.id}
              type="button"
              role="option"
              disabled={disabled}
              onClick={() => onSelect(personEntry.id, personEntry.displayName)}
            >
              <ResultTitleGroup>
                <ResultTitle>{personEntry.displayName}</ResultTitle>
                {personEntry.originalName && (
                  <ResultSub>({personEntry.originalName})</ResultSub>
                )}
              </ResultTitleGroup>
              {personEntry.metaText && (
                <ResultMeta>{personEntry.metaText}</ResultMeta>
              )}
            </ResultItemBtn>
          ))}
        </ResultList>
      )}
    </InlineBox>
  )
}
