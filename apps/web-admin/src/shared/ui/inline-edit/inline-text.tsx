import {
  type CSSProperties,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { FiEdit2 } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { useInlineReadOnly } from './inline-edit-context'
import * as S from './inline.styles'

interface InlineTextProps {
  /** 현재 값(server side) */
  value: string
  /** 저장 콜백 — blur/Enter 시 호출. 동일 값이면 호출 안 됨. */
  onSave: (next: string) => void
  /** 비어있을 때 보여줄 hint(italic·tertiary 색). */
  placeholder?: string
  /**
   * 스크린리더용 필드명. 지정 시 편집 트리거는 "{label} 편집", 편집 input은 이
   * 이름으로 읽힌다. 미지정 시 input은 placeholder로, 트리거는 일반 "편집"으로 폴백.
   */
  label?: string
  /** 긴 본문에는 textarea — Shift+Enter 줄바꿈, Enter 저장(`multilineEnter` false 기본). */
  multiline?: boolean
  /** Enter가 줄바꿈으로 동작하길 원하면 true(textarea 기본 동작). 저장은 blur로만. */
  multilineEnter?: boolean
  /** read 모드 텍스트 element — h1/h2 등 큰 타이포에 쓸 때 */
  as?: keyof JSX.IntrinsicElements
  className?: string
  style?: CSSProperties
  /** read 모드 좌측 prefix(아이콘 등) — edit 모드에선 숨김. */
  prefix?: ReactNode
  /**
   * commit 직전 검증 — 에러 메시지 반환 시 commit 막고 input outline 빨갛게.
   * null/undefined 반환은 통과.
   */
  validate?: (next: string) => string | null | undefined
  /**
   * 읽기 모드 표시 포맷터(예: 천단위 콤마·억/조). *표시만* 바꾸고 편집 진입 시엔 raw
   * value를 그대로 편집한다. 빈 값엔 적용 안 함.
   */
  formatRead?: (value: string) => string
  /**
   * 읽기 모드 마크업 렌더러 — formatRead와 같되 ReactNode를 돌려준다(예: `*강조*` → 굵게).
   * 편집 진입 시엔 raw value 그대로. 빈 값엔 적용 안 함. 둘 다 주면 renderRead 우선.
   */
  renderRead?: (value: string) => ReactNode
  /** 숫자 정렬용 tabular-nums(주가·목표가 등 수치 필드). */
  numeric?: boolean
  /** 입력 최대 글자 수 — input/textarea maxLength로 하드 제한(초과 입력 차단). */
  maxLength?: number
  /** 편집 중 "n/max" 카운터 표시(maxLength와 함께 쓸 때 의미). */
  showCount?: boolean
  /**
   * 마운트 시점부터 편집 모드로 시작한다(기본 false).
   *
   * "방금 만든 빈 칸"을 위한 것이다 — 사용자가 '단락 추가'를 눌러 새 줄을 만들었는데
   * 거기서 또 ✎를 찾아 눌러야 한다면, 만든 행위 자체가 이미 '여기에 쓰겠다'는 뜻인데도
   * 클릭을 한 번 더 요구하는 셈이 된다. 기존 값을 *읽는* 자리에서는 쓰지 말 것
   * (읽기 화면이 입력란으로 뒤덮인다).
   */
  autoEdit?: boolean
  /**
   * multiline 입력칸의 최소 줄 수(기본 3). 칸은 내용에 맞춰 자란다. 한 줄이 보통인 값
   * (제목 등)은 1 — 3줄 상자가 열리며 아래 내용을 밀어내지 않게.
   */
  minRows?: number
  /** 입력칸 아래 작은 안내(예: 'Enter 저장 · Esc 취소'). 오류가 있으면 오류가 대신 선다. */
  hint?: ReactNode
}

/**
 * 명시 ✎ 트리거 텍스트 편집.
 *
 * - 텍스트 자체는 read-only — 클릭해도 아무 일 없음.
 * - 옆 ✎ 버튼은 평소 숨김, 호스트 hover/focus-within 시 노출(터치 환경은 상시 옅게).
 * - ✎ 클릭 → input/textarea로 swap. blur/Enter → onSave, Esc → 취소.
 */
export function InlineText({
  value,
  onSave,
  placeholder = '입력',
  label,
  multiline,
  multilineEnter,
  as = 'span',
  className,
  style,
  prefix,
  validate,
  formatRead,
  renderRead,
  numeric,
  maxLength,
  showCount,
  autoEdit = false,
  minRows = 3,
  hint,
}: InlineTextProps) {
  /* autoEdit는 *초기값*으로만 쓴다 — 이후 열고 닫는 것은 온전히 사용자 몫. */
  const readOnly = useInlineReadOnly()
  const [editing, setEditing] = useState(autoEdit)
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)

  /**
   * edit *진입* 시(만) draft를 현재 server 값으로 동기화.
   *
   * 과거엔 deps에 `value`도 있어, 편집 도중 부모가 refetch로 value를 갱신하면
   * 사용자가 친 draft를 즉시 server 값으로 덮어써 입력 손실이 발생했음.
   * `wasEditingRef`로 *false → true 전이*만 잡아 진입 시점에만 초기화.
   */
  const wasEditingRef = useRef(editing)
  useEffect(() => {
    if (editing && !wasEditingRef.current) {
      setDraft(value)
      setError(null)
    }
    wasEditingRef.current = editing
  }, [editing, value])

  /* edit 진입 시 자동 focus + 끝 커서. */
  useEffect(() => {
    if (!editing) return
    const node = inputRef.current
    if (!node) return
    node.focus()
    const len = node.value.length
    try {
      node.setSelectionRange(len, len)
    } catch {
      /* 일부 input type은 selection API 미지원 — 무시. */
    }
  }, [editing])

  const commit = (viaBlur = false) => {
    const validation = validate?.(draft) ?? null
    if (validation) {
      if (viaBlur) {
        // blur 경로에서 강제 re-focus하면 잘못된 값(빈 제목 등)을 둔 채 다른 곳을
        // 클릭/Tab할 때 포커스가 input으로 되돌아와 필드를 영영 못 떠나는 트랩이 된다.
        // blur 시엔 변경을 폐기하고 읽기 모드로 복귀 — 키보드 사용자도 빠져나갈 수 있다.
        cancel()
        return
      }
      setError(validation)
      // 명시 저장(Enter) 경로에서만 input에 다시 focus 유지
      inputRef.current?.focus()
      return
    }
    setEditing(false)
    setError(null)
    if (draft !== value) onSave(draft)
  }
  const cancel = () => {
    setEditing(false)
    setError(null)
    setDraft(value)
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    } else if (e.key === 'Enter' && !multiline) {
      e.preventDefault()
      commit()
    } else if (e.key === 'Enter' && multiline && !multilineEnter && !e.shiftKey) {
      e.preventDefault()
      commit()
    }
  }

  /* multiline 칸을 내용 높이에 맞춘다 — 최소는 rows(minRows)가 잡는다. */
  useLayoutEffect(() => {
    if (!editing || !multiline) return
    const node = inputRef.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${node.scrollHeight}px`
  }, [editing, multiline, draft])

  const nearLimit = maxLength != null && draft.length >= maxLength * 0.9

  /* 읽기 모드 — 글만. 빈 값이면 아무것도 그리지 않는다(빈 칸 안내 '캡션 추가'가 읽는 화면에 남지 않게) */
  if (readOnly) {
    if (!value.trim()) return null
    return (
      <ReadHost className={className} style={style}>
        <PlainValue as={as} $multiline={multiline} $numeric={numeric}>
          {prefix}
          {renderRead ? renderRead(value) : formatRead ? formatRead(value) : value}
        </PlainValue>
      </ReadHost>
    )
  }

  if (editing) {
    return (
      <EditHost>
        {multiline ? (
          <S.InlineTextArea
            ref={(node) => {
              inputRef.current = node
            }}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (error) setError(null)
            }}
            onBlur={() => commit(true)}
            onKeyDown={onKey}
            rows={minRows}
            maxLength={maxLength}
            aria-label={label ?? placeholder}
            /* 빈 입력칸이 무엇을 받는지 — 읽기 모드 안내와 같은 문구를 입력칸 안에도(예전엔 빈 상자). */
            placeholder={placeholder}
            aria-invalid={error ? true : undefined}
            data-invalid={error ? 'true' : undefined}
          />
        ) : (
          <S.InlineInput
            ref={(node) => {
              inputRef.current = node
            }}
            type="text"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (error) setError(null)
            }}
            onBlur={() => commit(true)}
            onKeyDown={onKey}
            maxLength={maxLength}
            aria-label={label ?? placeholder}
            /* 빈 입력칸이 무엇을 받는지 — 읽기 모드 안내와 같은 문구를 입력칸 안에도(예전엔 빈 상자). */
            placeholder={placeholder}
            aria-invalid={error ? true : undefined}
            data-invalid={error ? 'true' : undefined}
          />
        )}
        <EditFootRow>
          {error ? (
            <ErrorHint role="alert">{error}</ErrorHint>
          ) : hint ? (
            <HintText>{hint}</HintText>
          ) : (
            <span />
          )}
          {showCount && maxLength != null && (
            <CharCount $warn={nearLimit} aria-hidden>
              {draft.length}/{maxLength}
            </CharCount>
          )}
        </EditFootRow>
      </EditHost>
    )
  }

  const isEmpty = !value.trim()
  return (
    <ReadHost className={className} style={style} data-edit-host>
      <ReadValue
        as={as}
        $multiline={multiline}
        $numeric={numeric}
        data-empty={isEmpty || undefined}
      >
        {prefix}
        {isEmpty
          ? placeholder
          : renderRead
            ? renderRead(value)
            : formatRead
              ? formatRead(value)
              : value}
      </ReadValue>
      <S.InlineEditButton
        type="button"
        onClick={() => setEditing(true)}
        aria-label={label ? `${label} 편집` : '편집'}
      >
        <FiEdit2 />
      </S.InlineEditButton>
    </ReadHost>
  )
}

const PlainValue = styled.span<{ $multiline?: boolean; $numeric?: boolean }>`
  ${({ $multiline }) => $multiline && 'white-space: pre-wrap;'}
  ${({ $numeric }) => $numeric && 'font-variant-numeric: tabular-nums;'}
`

const ReadHost = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 0;
`

const ReadValue = styled.span<{ $multiline?: boolean; $numeric?: boolean }>`
  ${S.editableSurface}
  ${({ $numeric }) =>
    $numeric &&
    css`
      font-variant-numeric: tabular-nums;
    `}
  /**
   * multiline 모드는 textarea로 편집되어 값에 개행 문자가 포함될 수 있다.
   * 기본 inline span은 개행을 공백 1개로 접어 표시 — read 모드에서도 개행을
   * 보존하려면 pre-wrap 필요(이 옵션은 줄바꿈 보존 + wrap 정상 동작).
   */
  ${({ $multiline }) =>
    $multiline &&
    css`
      white-space: pre-wrap;
    `}
`

const EditHost = styled.span`
  display: inline-flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  width: 100%;
`

const ErrorHint = styled.span`
  padding-top: 4px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.error ?? '#dc2626'};
`

const EditFootRow = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 0;
`

/* 위 4px — 입력칸 바깥 포커스 링(5px) 아래로 비켜 선다. */
const HintText = styled.span`
  padding-top: 4px;
  font-size: 11.5px;
  font-weight: 500;
  font-style: normal;
  letter-spacing: 0;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CharCount = styled.span<{ $warn?: boolean }>`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $warn }) =>
    $warn ? theme.colors.error ?? '#dc2626' : theme.colors.text.tertiary};
`
