/**
 * 인라인 검색 셀렉트 — 정적 옵션 목록을 모달 대신 폼 안에서 검색·선택.
 * 가문/종교처럼 "리스트에서 하나 고르기"를 SelectModal 왕복 없이 콤보박스로.
 * value:''(선택 안 함) 옵션은 드롭다운에서 숨기고, 값이 있으면 × 로 해제.
 *
 * 목록 조판은 공용 dropdown-list(장소 칸과 같은 문법): 묶음 머리(group)·앞 칸(leading, 국기)·
 * 검색어 강조·선택 ✓·발(잘린 수·키보드 안내).
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'

import { FiCheck, FiChevronDown, FiPlus, FiX } from 'react-icons/fi'
import { softFieldCss } from '@/shared/styles/soft-field'
import styled from 'styled-components'

import {
  DropdownEmpty,
  DropdownFoot,
  DropdownGroupLabel,
  DropdownOption,
  DropdownSurface,
  OptionBody,
  OptionCheck,
  OptionLeading,
  OptionMeta,
} from '@/shared/ui/dropdown-list/dropdown-list.styles'
import { HighlightedText } from '@/shared/ui/highlighted-text'

import { FONT, RADIUS } from '../_form-primitives'

export interface SearchOption {
  value: string
  label: string
  /** 우측 보조 텍스트/배지 (예: '현대', '역사 · 1392–1897') */
  meta?: string
  /**
   * 이름 아래 둘째 줄(예: 인물의 '1868–1918 · 러시아 제국') — 길어서 우측 열에 두면 이름을 밀어내는 정보.
   * 검색 대상에도 들어간다.
   */
  sub?: string
  /** 추가 검색 키워드 (ISO 코드·영문명·수도 등) */
  keywords?: string
  /** 묶음 머리 — 이어지는 옵션이 같은 group이면 한 묶음(예: '현대 국가' · '역사 국가') */
  group?: string
  /** 앞 칸(국기 등) — 칸 폭은 비어 있어도 지켜 이름 열이 한 줄로 선다 */
  leading?: string
  /**
   * 인물 얼굴(앞 칸을 둥근 사진으로) — 사진이 없으면 이름 첫 글자. 목록에 하나라도 있으면 모든 행이
   * 같은 폭의 얼굴 칸을 갖는다(이름 열이 한 줄로 선다). leading보다 우선.
   */
  avatar?: { src?: string | null; initial: string }
}

interface InlineSearchSelectProps {
  id?: string
  options: SearchOption[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel: string
  /** 드롭다운에 보일 최대 결과 수(긴 목록 캡). 미지정 시 전체. */
  limit?: number
  /** 지정 시 드롭다운 하단에 "+ 새로 만들기" 액션 노출 — 목록에 없으면 생성 분기. */
  onCreateNew?: (query: string) => void
  /** 문자열, 또는 검색어로 만드는 라벨('로마노프' 가문 새로 등록) */
  createLabel?: string | ((query: string) => string)
  /**
   * 검색어가 있을 때만 '새로 만들기' 행을 보인다 — 검색어가 곧 새 항목 이름인 곳(가문).
   * 이름이 똑같은 항목이 이미 있으면 행을 숨겨 중복 등록을 막는다.
   */
  createRequiresQuery?: boolean
  /** 필수/검증 에러 상태 */
  error?: boolean
  ariaInvalid?: boolean
  ariaDescribedBy?: string
  dataJumpTarget?: string
  /** 선택 해제(×) 버튼 노출 여부 (기본 true) */
  clearable?: boolean
  /**
   * 옵션이 아직 안 왔을 때 보일 선택값 라벨 — 수정 모드에서 목록 로드 전에 칸이 빈 것처럼 보이지 않게.
   * 옵션에 그 값이 있으면 옵션 라벨이 이긴다.
   */
  selectedLabelFallback?: string
  /**
   * 검색어가 바뀔 때 알림 — 옵션 밖(서버)에서 더 찾아 options에 보태야 할 때(내각 모달의 인물 검색).
   * 칸이 걸러 보이는 것은 그대로 이 컴포넌트가 한다.
   */
  onQueryChange?: (query: string) => void
  /**
   * 고른 뒤 닫힌 칸에도 그 항목의 meta(생몰년·존속기간 등)를 옅게 붙인다 — 동명이인을 고른 뒤에도
   * 누구를 골랐는지 칸만 보고 알 수 있게. 기본 꺼짐(국가 칸처럼 이름만으로 충분한 곳).
   */
  showSelectedMeta?: boolean
}

export function InlineSearchSelect({
  id,
  options,
  value,
  onChange,
  placeholder,
  ariaLabel,
  limit,
  onCreateNew,
  createLabel = '새로 만들기',
  createRequiresQuery = false,
  error,
  ariaInvalid,
  ariaDescribedBy,
  dataJumpTarget,
  clearable = true,
  selectedLabelFallback,
  onQueryChange,
  showSelectedMeta = false,
}: InlineSearchSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const onQueryChangeRef = useRef(onQueryChange)
  onQueryChangeRef.current = onQueryChange
  useEffect(() => {
    onQueryChangeRef.current?.(query)
  }, [query])
  // active = 키보드로 하이라이트된 항목 인덱스. -1 = 무선택(포커스 직후 Enter가 첫 항목을
  // 실수로 선택하지 않도록). onCreateNew가 있으면 filtered.length가 '새로 만들기' 행 인덱스.
  const [active, setActive] = useState(-1)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const selectedOption = useMemo(
    () => (value ? options.find((option) => option.value === value) : undefined),
    [options, value],
  )
  const anyLeading = useMemo(() => options.some((option) => option.leading), [options])
  const anyAvatar = useMemo(() => options.some((option) => option.avatar), [options])
  /*
   * 닫힌 칸 보조 정보 — meta, 없으면 둘째 줄의 첫 마디만(인물이면 생몰년). 둘째 줄 전체
   * ('1857–1921 · 러시아 제국')를 붙이면 칸이 좁아 이름이 '알렉산드르 바실리예비…'로 잘렸다.
   */
  const selectedMetaText = selectedOption?.meta || selectedOption?.sub?.split(' · ')[0] || ''
  const selectedLabel = useMemo(
    // value '' 은 '선택 안 함'이 아니라 미선택 — placeholder가 보이도록 빈 라벨
    () =>
      value
        ? (options.find((option) => option.value === value)?.label ?? selectedLabelFallback ?? '')
        : '',
    [options, value, selectedLabelFallback],
  )

  const { filtered, hiddenCount } = useMemo(() => {
    const list = options.filter((option) => option.value)
    const text = query.trim().toLowerCase()
    const matched = text
      ? list.filter(
          (option) =>
            option.label.toLowerCase().includes(text) ||
            (option.meta && option.meta.toLowerCase().includes(text)) ||
            (option.sub && option.sub.toLowerCase().includes(text)) ||
            (option.keywords && option.keywords.toLowerCase().includes(text)),
        )
      : list
    const shown = limit ? matched.slice(0, limit) : matched
    /* 캡에 걸려 안 보이는 수 — 말없이 자르지 않고 '외 N개'로 알린다 */
    return { filtered: shown, hiddenCount: matched.length - shown.length }
  }, [options, query, limit])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [open])

  // '새로 만들기' 행이 있으면 filtered.length가 그 행 인덱스 → 방향키로 도달 가능한 최대 인덱스.
  const trimmedQuery = query.trim()
  const hasCreateRow =
    Boolean(onCreateNew) &&
    (!createRequiresQuery ||
      (trimmedQuery !== '' &&
        !options.some((option) => option.value && option.label.trim().toLowerCase() === trimmedQuery.toLowerCase())))
  const createLabelText = typeof createLabel === 'function' ? createLabel(trimmedQuery) : createLabel
  const maxActive = hasCreateRow ? filtered.length : filtered.length - 1

  // 목록이 줄어들면 active가 범위를 벗어나 dangling activedescendant가 남는다 → 클램프.
  useEffect(() => {
    setActive((prev) => (prev > maxActive ? maxActive : prev))
  }, [maxActive])

  // 방향키로 옮긴 활성 항목을 뷰포트로 스크롤(긴 목록에서 하이라이트가 스크롤 밖으로 사라지지 않게).
  useEffect(() => {
    if (!open || active < 0) return
    document
      .getElementById(`${listId}-opt-${active}`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [active, open, listId])

  const choose = (next: string) => {
    onChange(next)
    setOpen(false)
    setQuery('')
  }

  const triggerCreate = () => {
    onCreateNew?.(query.trim())
    setOpen(false)
    setQuery('')
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((index) => Math.min(index + 1, maxActive))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      // 열린 상태의 Enter는 절대 폼으로 새지 않게(조기 제출 차단) — 항상 이 컴포넌트가 소비.
      if (open) {
        event.preventDefault()
        event.stopPropagation()
        if (active >= 0 && active < filtered.length) {
          choose(filtered[active].value)
        } else if (
          hasCreateRow &&
          (active === filtered.length || filtered.length === 0)
        ) {
          // 검색 결과 0건 또는 '새로 만들기' 행에 커서 → 폼 제출 대신 생성 분기.
          triggerCreate()
        }
      }
    } else if (event.key === 'Escape') {
      if (open) {
        // 드롭다운만 닫는다 — stopPropagation으로 셸(window) Esc 리스너의 모달 닫기 가드 차단.
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        setQuery('')
      }
    } else if (event.key === 'Tab') {
      // 포커스 이탈 시 열린 드롭다운을 닫아 고아 목록 잔류 방지(Tab 이동 자체는 막지 않음).
      if (open) {
        setOpen(false)
        setQuery('')
      }
    }
  }

  return (
    <Wrap
      ref={wrapRef}
      /*
       * 포커스가 칸 밖으로 나가면 닫는다. 예전엔 바깥 '마우스다운'과 Tab에서만 닫혀서, 프로그램이
       * 포커스를 옮기면(행 추가 후 새 칸으로 이동 등) 앞 목록이 열린 채 남아 아래 칸을 덮었다.
       * 항목·꺾쇠는 mousedown preventDefault라 고르는 동안엔 blur가 일어나지 않는다.
       */
      onBlur={(event) => {
        if (!open) return
        const next = event.relatedTarget as Node | null
        if (next && wrapRef.current?.contains(next)) return
        setOpen(false)
        setQuery('')
      }}
    >
      <InputBox
        $open={open}
        $error={error}
        onClick={() => {
          inputRef.current?.focus()
          if (!open) {
            setOpen(true)
            setActive(-1)
          }
        }}
      >
        {/* 고른 항목의 앞 칸(국기) — 칸 안에서도 목록과 같은 자리에 */}
        {!open && selectedOption?.leading && <InputLeading aria-hidden>{selectedOption.leading}</InputLeading>}
        <Input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          data-jump-target={dataJumpTarget}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={
            open && active >= 0 && active < filtered.length
              ? `${listId}-opt-${active}`
              : undefined
          }
          autoComplete="off"
          placeholder={open && selectedLabel ? selectedLabel : placeholder}
          value={open ? query : selectedLabel}
          onFocus={() => {
            setOpen(true)
            // 포커스 직후엔 무선택(-1) — Enter가 첫 항목을 실수로 선택하지 않도록.
            setActive(-1)
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            // 타이핑 시엔 top match를 활성화 → Enter로 첫 결과 선택(무매칭이면 생성 분기).
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        {showSelectedMeta && !open && selectedMetaText && (
          <SelectedMeta aria-hidden>{selectedMetaText}</SelectedMeta>
        )}
        {clearable && value && !open ? (
          <IconBtn
            type="button"
            aria-label="선택 해제"
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.stopPropagation()
              choose('')
            }}
          >
            <FiX size={15} />
          </IconBtn>
        ) : (
          <IconChevron
            type="button"
            tabIndex={-1}
            $open={open}
            aria-hidden="true"
            onMouseDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              if (open) {
                setOpen(false)
                setQuery('')
              } else {
                inputRef.current?.focus()
                setOpen(true)
                setActive(-1)
              }
            }}
          >
            <FiChevronDown size={16} />
          </IconChevron>
        )}
      </InputBox>
      {open && (
        <DropdownSurface id={listId} role="listbox" aria-label={ariaLabel}>
          {filtered.length === 0 && !hasCreateRow && (
            <DropdownEmpty>
              {query.trim() ? `'${query.trim()}'와 맞는 항목이 없습니다` : '고를 항목이 없습니다'}
            </DropdownEmpty>
          )}
          {filtered.map((option, index) => {
            const selected = option.value === value
            const startsGroup = option.group && option.group !== filtered[index - 1]?.group
            return (
              <React.Fragment key={option.value}>
                {startsGroup && <DropdownGroupLabel role="presentation">{option.group}</DropdownGroupLabel>}
                <DropdownOption
                  id={`${listId}-opt-${index}`}
                  role="option"
                  aria-selected={selected}
                  $active={index === active}
                  $selected={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option.value)}
                >
                  {anyAvatar ? (
                    <OptionAvatar aria-hidden>
                      {option.avatar?.src ? (
                        <img src={option.avatar.src} alt="" loading="lazy" />
                      ) : (
                        (option.avatar?.initial ?? option.label.trim().charAt(0))
                      )}
                    </OptionAvatar>
                  ) : (
                    anyLeading && <OptionLeading aria-hidden>{option.leading}</OptionLeading>
                  )}
                  <OptionBody>
                    <span className="label">
                      <HighlightedText text={option.label} query={query} />
                    </span>
                    {option.sub && (
                      <span className="sub">
                        <HighlightedText text={option.sub} query={query} />
                      </span>
                    )}
                  </OptionBody>
                  {option.meta && (
                    <OptionMeta>
                      <HighlightedText text={option.meta} query={query} />
                    </OptionMeta>
                  )}
                  <OptionCheck $visible={selected} aria-hidden>
                    <FiCheck size={14} />
                  </OptionCheck>
                </DropdownOption>
              </React.Fragment>
            )
          })}
          {hasCreateRow && (
            <CreateRow
              id={`${listId}-opt-${filtered.length}`}
              type="button"
              $active={active === filtered.length}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(filtered.length)}
              onClick={triggerCreate}
            >
              <FiPlus size={14} />
              {createLabelText}
            </CreateRow>
          )}
          {filtered.length > 0 && (
            <DropdownFoot>
              <span>
                {hiddenCount > 0
                  ? `${filtered.length}개 표시 · 외 ${hiddenCount}개 — 검색어로 좁혀 보세요`
                  : query.trim()
                    ? `${filtered.length}개 찾음`
                    : `${filtered.length}개`}
              </span>
              <span aria-hidden>
                <kbd>↑</kbd> <kbd>↓</kbd> 이동 · <kbd>Enter</kbd> 선택 · <kbd>Esc</kbd> 닫기
              </span>
            </DropdownFoot>
          )}
        </DropdownSurface>
      )}
    </Wrap>
  )
}

const Wrap = styled.div`
  position: relative;
  width: 100%;
`

const InputBox = styled.div<{ $open?: boolean; $error?: boolean }>`
  display: flex;
  align-items: center;
  /* 텍스트 입력(FormInput)과 같은 41px 칸 — 사건 등록 폼 입력 칸 높이 */
  box-sizing: border-box;
  min-height: 41px;
  cursor: text;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f9fafb'};
  border: 1px solid
    ${({ $open, $error, theme }) =>
      $error
        ? theme.colors.alert.danger.fg
        : $open
          ? theme.colors.primary
          : theme.colors.border.default};
  border-radius: ${RADIUS.control};
  box-shadow: ${({ $open, theme }) =>
    $open ? theme.colors.focusRing.primary : 'none'};
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
  ${softFieldCss({ composite: true })}
`

/** 인물 얼굴 칸 — 32px 원, 사진 없으면 첫 글자(인물 등록 모달 프로필 머리와 같은 중립 면) */
const OptionAvatar = styled.span`
  flex: 0 0 32px;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  overflow: hidden;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const InputLeading = styled.span`
  flex-shrink: 0;
  padding-left: 12px;
  font-size: 15px;
  line-height: 1;
`

const Input = styled.input`
  flex: 1;
  min-width: 0;
  padding: 9px 4px 9px 12px;
  /* 앞 칸(국기) 뒤에선 여백을 줄인다 */
  span + & {
    padding-left: 8px;
  }
  font-size: ${FONT.body};
  color: ${({ theme }) => theme.colors.text.primary};
  background: transparent;
  border: none;
  outline: none;

  /* 전역 input:focus 테·링이 칸 안 입력에도 먹어 테가 이중으로 그려졌다 — 테는 InputBox 하나만 */
  &&:focus,
  &&:focus-visible {
    border: none;
    box-shadow: none;
    outline: none;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  @media (max-width: 768px) {
    font-size: 16px;
  }
`

/* 닫힌 칸 안 보조 정보 — 이름 뒤 옅은 글씨, 좁으면 먼저 줄어든다 */
const SelectedMeta = styled.span`
  flex: 0 1 auto;
  min-width: 0;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding-right: 2px;
  font-size: ${FONT.meta};
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
  pointer-events: none;
`

const IconChevron = styled.button<{ $open?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 10px;
  height: 100%;
  background: transparent;
  border: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  transition: transform 0.15s ease;
  transform: rotate(${({ $open }) => ($open ? '180deg' : '0deg')});
`

const IconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 10px;
  height: 100%;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: none;
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`







const CreateRow = styled.button<{ $active?: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  margin-top: 4px;
  padding: 8px 10px;
  font-size: ${FONT.label};
  font-weight: 500;
  color: ${({ theme }) => theme.colors.active};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.10)'
        : '#f0f0f0'
      : 'transparent'};
  border: none;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  cursor: pointer;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.10)' : '#f0f0f0'};
  }
`
