/**
 * 학교 선택기 — 학력 창 전용.
 *
 * - 교육기관·군사교육기관만 먼저 보여 준다. 교단·기업처럼 학교가 아닌 곳은 '다른 조직도 보기'로 연다.
 * - 찾는 학교가 없으면 목록 맨 끝의 '새 학교로 등록'으로 이름·유형만 받아 바로 등록하고 고른다.
 *   (소재국·창설일 같은 나머지는 나중에 조직 화면에서 채운다)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { createPortal } from 'react-dom'

import { useQueryClient } from '@tanstack/react-query'

import { FiChevronDown, FiPlus, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { getApiConnection } from '@/shared/api/client'
import {
  createOrganization,
  ORGANIZATION_TYPE_LABEL,
} from '@/shared/api/organizations'
import { getApiErrorMessage } from '@/shared/lib/get-api-error-message'
import { Z_INDEX } from '@/shared/styles/z-index'
import { notify } from '@/shared/ui/toast'
import { softInputCss } from '@/widgets/person/career-form-kit/career-form-kit'

import {
  guessSchoolType,
  SCHOOL_TYPES,
  type SchoolPickerOrganization,
  type SchoolType,
  searchSchools,
} from './school-options'

const PICKER_MAX_VISIBLE = 50
const PICKER_DROPDOWN_MAX_HEIGHT = 260
const NAME_MAX_LENGTH = 200

interface PickerPosition {
  left: number
  width: number
  top?: number
  bottom?: number
}

export function SchoolPicker({
  value,
  onChange,
  organizations,
  loading,
  loadFailed,
}: {
  value: string
  onChange: (id: string) => void
  organizations: readonly SchoolPickerOrganization[]
  loading?: boolean
  loadFailed?: boolean
}) {
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [openList, setOpenList] = useState(false)
  const [includeOthers, setIncludeOthers] = useState(false)
  const [highlightIndex, setHighlightIndex] = useState(0)
  const [position, setPosition] = useState<PickerPosition | null>(null)
  const [draft, setDraft] = useState<{ name: string; type: SchoolType } | null>(
    null,
  )
  const [creating, setCreating] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const createCardRef = useRef<HTMLDivElement>(null)
  /** 등록 칸을 닫고 포커스만 돌려줄 때 — 목록은 다시 펼치지 않는다 */
  const skipOpenOnFocusRef = useRef(false)

  const selected = value
    ? (organizations.find((organization) => organization.id === value) ?? null)
    : null

  const { options, otherCount, exactMatch } = useMemo(
    () => searchSchools(organizations, query, includeOthers),
    [organizations, query, includeOthers],
  )
  const visible = options.slice(0, PICKER_MAX_VISIBLE)
  const hiddenCount = options.length - visible.length
  const typedName = query.trim()
  // 목록을 못 받았으면 이미 있는 학교인지 알 수 없어 새로 등록하게 두지 않는다
  const canCreate =
    typedName.length > 0 && !exactMatch && !loading && !loadFailed
  /** 키보드로 고를 수 있는 줄 수 — 맨 끝이 '새 학교로 등록' */
  const rowCount = visible.length + (canCreate ? 1 : 0)

  const draftDuplicate = draft
    ? searchSchools(organizations, draft.name, true).exactMatch
    : null

  /** 모달 본문(overflow:auto)에 잘리지 않게 포털 + fixed 좌표로 띄움. 아래 공간이 부족하면 위로 연다. */
  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const openUp =
      spaceBelow < PICKER_DROPDOWN_MAX_HEIGHT + 12 && rect.top > spaceBelow
    setPosition({
      left: rect.left,
      width: rect.width,
      top: openUp ? undefined : rect.bottom + 6,
      bottom: openUp ? window.innerHeight - rect.top + 6 : undefined,
    })
  }, [])

  useEffect(() => {
    if (!openList) return
    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [openList, updatePosition])

  useEffect(() => {
    if (!openList) return
    listRef.current
      ?.querySelector(`[data-index="${highlightIndex}"]`)
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [highlightIndex, openList])

  const openDropdown = () => {
    setQuery('')
    setIncludeOthers(false)
    setHighlightIndex(0)
    setDraft(null)
    updatePosition() // 재오픈 첫 프레임이 이전 좌표로 그려지지 않게 즉시 갱신
    setOpenList(true)
  }

  const commit = (id: string) => {
    onChange(id)
    setOpenList(false)
  }

  const closeDraft = useCallback(() => {
    setDraft(null)
    skipOpenOnFocusRef.current = true
    inputRef.current?.focus()
    skipOpenOnFocusRef.current = false
  }, [])

  // 모달은 Esc를 자기 루트에서 직접(React보다 먼저) 받는다 — 등록 칸만 닫히게 더 안쪽에서 먼저 받는다
  const isDraftOpen = draft !== null
  useEffect(() => {
    const card = createCardRef.current
    if (!isDraftOpen || !card) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      closeDraft()
    }
    card.addEventListener('keydown', handleEscape)
    return () => card.removeEventListener('keydown', handleEscape)
  }, [closeDraft, isDraftOpen])

  const startCreate = () => {
    setDraft({
      name: typedName.slice(0, NAME_MAX_LENGTH),
      type: guessSchoolType(typedName),
    })
    setOpenList(false)
  }

  const submitDraft = async () => {
    const name = draft?.name.trim()
    if (!draft || !name || creating || draftDuplicate) return
    setCreating(true)
    try {
      const created = await createOrganization(getApiConnection(), {
        name,
        type: draft.type,
        scope: 'NATIONAL',
      })
      // 다시 받아 오기 전에도 고른 이름이 보이게 목록에 먼저 넣는다
      queryClient.setQueryData<SchoolPickerOrganization[]>(
        ['organizations'],
        (previous) => [...(previous ?? []), created],
      )
      void queryClient.invalidateQueries({ queryKey: ['organizations'] })
      onChange(created.id)
      closeDraft()
      notify.success(`‘${name}’ 학교를 등록했습니다.`)
    } catch (error) {
      notify.error(getApiErrorMessage(error, '학교를 등록하지 못했습니다.'))
    } finally {
      setCreating(false)
    }
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // 한글 조합 중 Enter는 글자 확정 — 선택으로 새지 않게
    if (event.nativeEvent.isComposing) return
    if (!openList) {
      // Enter가 폼 제출로 새지 않게 — 닫힌 상태에선 목록을 연다
      if (event.key === 'Enter' || event.key === 'ArrowDown') {
        event.preventDefault()
        openDropdown()
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlightIndex((prev) => Math.max(0, Math.min(prev + 1, rowCount - 1)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightIndex((prev) => Math.max(prev - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const target = visible[highlightIndex]
      if (target) commit(target.id)
      else if (canCreate) startCreate()
    } else if (event.key === 'Escape') {
      // 모달 전체가 닫히지 않게 — 드롭다운만 닫는다
      event.preventDefault()
      event.stopPropagation()
      setOpenList(false)
    }
  }

  const handleDraftKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      // 학력 폼 제출로 새지 않게 — 학교 등록만
      event.preventDefault()
      void submitDraft()
    }
  }

  const emptyText = typedName
    ? '찾는 학교가 없습니다.'
    : '등록된 학교가 없습니다. 이름을 입력하면 바로 등록할 수 있습니다.'

  return (
    <PickerRoot>
      <PickerInputWrap ref={anchorRef}>
        <PickerInput
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="학교·교육기관"
          aria-expanded={openList}
          aria-autocomplete="list"
          value={openList ? query : (selected?.name ?? '')}
          onChange={(event) => {
            setQuery(event.target.value)
            setHighlightIndex(0)
          }}
          onFocus={() => {
            if (!skipOpenOnFocusRef.current) openDropdown()
          }}
          onClick={() => {
            if (!openList) openDropdown()
          }}
          onBlur={() => setOpenList(false)}
          onKeyDown={handleKeyDown}
          placeholder={selected ? selected.name : '학교 이름으로 검색'}
        />
        {selected && !openList && (
          <PickerClearBtn
            type="button"
            aria-label="선택 해제"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange('')}
          >
            <FiX size={13} />
          </PickerClearBtn>
        )}
        <PickerCaret aria-hidden>
          <FiChevronDown size={15} />
        </PickerCaret>
      </PickerInputWrap>

      {draft && (
        <CreateCard
          ref={createCardRef}
          role="group"
          aria-label="새 학교 등록"
          onKeyDown={handleDraftKeyDown}
        >
          <CreateTitle>새 학교 등록</CreateTitle>
          <PickerInput
            type="text"
            autoFocus
            aria-label="새 학교 이름"
            maxLength={NAME_MAX_LENGTH}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <CreateRow>
            <TypeGroup role="group" aria-label="학교 유형">
              {SCHOOL_TYPES.map((type) => (
                <TypeChip
                  key={type}
                  type="button"
                  aria-pressed={draft.type === type}
                  $active={draft.type === type}
                  onClick={() => setDraft({ ...draft, type })}
                >
                  {ORGANIZATION_TYPE_LABEL[type]}
                </TypeChip>
              ))}
            </TypeGroup>
            <CreateActions>
              <TypeChip
                type="button"
                $active={false}
                disabled={creating}
                onClick={closeDraft}
              >
                취소
              </TypeChip>
              <CreateBtn
                type="button"
                $active={false}
                disabled={creating || !draft.name.trim() || Boolean(draftDuplicate)}
                onClick={() => void submitDraft()}
              >
                {creating ? '등록 중…' : '학교 등록'}
              </CreateBtn>
            </CreateActions>
          </CreateRow>
          {draftDuplicate && (
            <DuplicateNote role="alert">
              <span>
                ‘{draftDuplicate.name}’이(가) 이미 있습니다(
                {ORGANIZATION_TYPE_LABEL[draftDuplicate.type]}).
              </span>
              <TypeChip
                type="button"
                $active={false}
                onClick={() => {
                  onChange(draftDuplicate.id)
                  closeDraft()
                }}
              >
                이것으로 선택
              </TypeChip>
            </DuplicateNote>
          )}
        </CreateCard>
      )}

      {openList &&
        position &&
        createPortal(
          <PickerDropdown
            ref={listRef}
            role="listbox"
            style={{
              left: position.left,
              width: position.width,
              top: position.top,
              bottom: position.bottom,
            }}
            /* 빈 곳을 눌러도 입력칸 포커스가 풀려 목록이 닫히지 않게 */
            onMouseDown={(event) => event.preventDefault()}
          >
            {loading ? (
              <PickerHint>불러오는 중…</PickerHint>
            ) : loadFailed ? (
              <PickerHint>학교 목록을 불러오지 못했습니다.</PickerHint>
            ) : (
              <>
                {visible.length === 0 && <PickerHint>{emptyText}</PickerHint>}
                {visible.map((option, optionIndex) => (
                  <PickerItem
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={option.id === value}
                    data-index={optionIndex}
                    $active={option.id === value}
                    $highlighted={optionIndex === highlightIndex}
                    onClick={() => commit(option.id)}
                    onMouseEnter={() => setHighlightIndex(optionIndex)}
                  >
                    <PickerItemName>{option.name}</PickerItemName>
                    <PickerItemSub>{option.sub}</PickerItemSub>
                  </PickerItem>
                ))}
                {hiddenCount > 0 && (
                  <PickerHint>
                    외 {hiddenCount}건 — 검색어로 좁혀보세요.
                  </PickerHint>
                )}
                {canCreate && (
                  <PickerItem
                    type="button"
                    role="option"
                    aria-selected={false}
                    data-index={visible.length}
                    $active={false}
                    $highlighted={highlightIndex === visible.length}
                    onClick={startCreate}
                    onMouseEnter={() => setHighlightIndex(visible.length)}
                  >
                    <CreateMark aria-hidden="true">
                      <FiPlus size={14} />
                    </CreateMark>
                    <PickerItemName>‘{typedName}’ 새 학교로 등록</PickerItemName>
                  </PickerItem>
                )}
                {!includeOthers && otherCount > 0 && (
                  <OthersBtn
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setIncludeOthers(true)
                      setHighlightIndex(0)
                    }}
                  >
                    학교가 아닌 조직 {otherCount}건도 보기
                  </OthersBtn>
                )}
              </>
            )}
          </PickerDropdown>,
          document.body,
        )}
    </PickerRoot>
  )
}

const PickerInput = styled.input`
  ${softInputCss}
  height: 38px;
  padding: 0 14px;
`

const PickerRoot = styled.div`
  position: relative;
  min-width: 0;
`

const PickerInputWrap = styled.div`
  position: relative;

  input {
    padding-right: 62px;
  }
`

const PickerClearBtn = styled.button`
  position: absolute;
  right: 36px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  background: transparent;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.45)' : '#8c8c8c'};
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0, 0, 0, 0.06)'};
  }
`

const PickerCaret = styled.span`
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  pointer-events: none;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.35)' : '#8c8c8c'};
`

/* 포털(document.body)로 띄우는 fixed 드롭다운 — 좌표는 인라인 style로 주입 */
const PickerDropdown = styled.div`
  position: fixed;
  z-index: ${Z_INDEX.RICH_TEXT_EDITOR_OVERLAY};
  max-height: ${PICKER_DROPDOWN_MAX_HEIGHT}px;
  overflow-y: auto;
  border-radius: 12px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#212121' : '#fff')};
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.16);
`

const PickerItem = styled.button<{ $active: boolean; $highlighted: boolean }>`
  display: flex;
  align-items: baseline;
  gap: 8px;
  width: 100%;
  padding: 10px 14px;
  border: none;
  text-align: left;
  cursor: pointer;
  background: ${({ $active, $highlighted, theme }) =>
    $highlighted
      ? theme.mode === 'dark'
        ? 'rgba(255,255,255,0.08)'
        : 'rgba(0, 0, 0, 0.06)'
      : $active
        ? 'rgba(128, 128, 128, 0.12)'
        : 'transparent'};
`

const PickerItemName = styled.span`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#171717'};
`

const PickerItemSub = styled.span`
  font-size: 12px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#8c8c8c'};
`

const PickerHint = styled.div`
  padding: 12px 14px;
  font-size: 12.5px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#8c8c8c'};
`

const CreateMark = styled.span`
  display: inline-flex;
  align-self: center;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const OthersBtn = styled.button`
  display: block;
  width: 100%;
  padding: 10px 14px;
  border: none;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  text-align: left;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
`

const CreateCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
  padding: 14px;
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
`

const CreateTitle = styled.strong`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CreateRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
`

const TypeGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const CreateActions = styled.div`
  display: flex;
  gap: 6px;
  margin-left: auto;
`

const TypeChip = styled.button<{ $active: boolean }>`
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.text.primary : theme.colors.border.default};
  background: transparent;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.hover};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const CreateBtn = styled(TypeChip)`
  border-color: transparent;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};

  &:hover:not(:disabled) {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#dcdcdc' : '#2c2c2c')};
  }
`

const DuplicateNote = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
