/**
 * 인물 등록/수정 폼의 별칭(아명·출생명·자·아호·필명 등) 저작 섹션.
 * 반복 행(유형 | 별칭 | 유래) — 상자 하나에 별칭마다 한 줄. 좁으면 유래만 아랫줄로.
 * '추가' 단추는 없다 — 맨 아래 빈 줄이 늘 열려 있고, 거기 쓰는 순간 진짜 줄이 되며 다음 빈 줄이 이어진다.
 * 빈 줄은 화면에만 있어 rows(저장·초안·AI 채우기)에는 들어가지 않는다.
 * — 저장 시 통째로 delete-and-recreate(백엔드 PersonNickname).
 * 개명 인물의 출생명·동아시아 군주의 아명 등 "출생 정보"를 별도 컬럼 신설 없이 담는다
 * (Wikidata P1477 birth name — 전용 birthName 컬럼 대신 nickname.type 정식화).
 */
import React from 'react'

import { FiChevronDown, FiX } from 'react-icons/fi'
import { softFieldFill } from '@/shared/styles/soft-field'
import styled, { css } from 'styled-components'

import {
  NICKNAME_TYPE_OPTIONS,
  normalizeNicknameType,
} from '@/shared/lib/nickname-type-labels'
import {
  FieldControl,
  FieldLabel,
  FieldRow,
  FormRows,
} from '@/shared/ui/register-form-layout/register-form-layout.styles'

import { JoinedFieldBox, mobileInputFontMixin } from '../_form-primitives'

export interface NicknameRow {
  nickname: string
  /** 별칭 유형 토큰 (PersonNicknameType) 또는 '' (미분류) */
  type: string
  /** 이 별칭이 붙은 이유·유래 (선택). type=분류와 직교. */
  reason: string
}

const EMPTY_ROW: NicknameRow = { nickname: '', type: '', reason: '' }

export interface NicknameSectionProps {
  rows: NicknameRow[]
  setRows: React.Dispatch<React.SetStateAction<NicknameRow[]>>
  markDirty: () => void
}

export function NicknameSection({
  rows,
  setRows,
  markDirty,
}: NicknameSectionProps) {
  /** rows 끝을 넘는 줄(빈 줄)에 쓰면 그 자리에 새 줄이 생긴다 — key가 같아 커서가 그대로 이어진다 */
  const update = (idx: number, patch: Partial<NicknameRow>) => {
    setRows((prev) =>
      idx >= prev.length
        ? [...prev, { ...EMPTY_ROW, ...patch }]
        : prev.map((row, rowIndex) => (rowIndex === idx ? { ...row, ...patch } : row)),
    )
    markDirty()
  }
  const remove = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx))
    markDirty()
  }
  const lastRow = rows[rows.length - 1]
  const lastRowIsBlank = Boolean(lastRow && !lastRow.nickname && !lastRow.type && !lastRow.reason)
  const lines = lastRowIsBlank ? rows : [...rows, EMPTY_ROW]
  return (
    <FormRows>
      <FieldRow>
        <FieldLabel>별칭</FieldLabel>
        <FieldControl>
          <NicknameBox>
            {lines.map((row, idx) => {
              const isBlankLine = idx >= rows.length
              const typeValue = normalizeNicknameType(row.type)
              return (
                <NicknameLine key={idx} role="group" aria-label={`별칭 ${idx + 1}`}>
                  <TypeSelectWrap>
                    <TypeSelect
                      // draft 복원 등으로 남은 레거시 자유 문자열도 정규화해 표시 — 저장값과 표시 일치
                      value={typeValue}
                      $empty={!typeValue}
                      onChange={(event) => update(idx, { type: event.target.value })}
                      aria-label="별칭 유형"
                    >
                      <option value="">미분류</option>
                      {NICKNAME_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </TypeSelect>
                    <SelectCaret>
                      <FiChevronDown size={13} aria-hidden />
                    </SelectCaret>
                  </TypeSelectWrap>
                  <NameInput
                    value={row.nickname}
                    onChange={(event) => update(idx, { nickname: event.target.value })}
                    placeholder={idx === 0 ? '별칭·출생명·자·호…' : '하나 더 적기'}
                    aria-label="별칭"
                  />
                  {/* 이유·유래 — type(분류)과 직교. 길면 줄바꿈되지만 값은 한 줄 글 그대로(엔터는 막는다) */}
                  <ReasonInput
                    value={row.reason}
                    onChange={(event) =>
                      update(idx, { reason: event.target.value.replace(/\n+/g, ' ') })
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
                    }}
                    placeholder="붙은 이유·유래"
                    aria-label="별칭 이유"
                    maxLength={300}
                    rows={1}
                  />
                  {!isBlankLine && (
                    <RemoveBtn
                      type="button"
                      onClick={() => remove(idx)}
                      aria-label={row.nickname ? `별칭 '${row.nickname}' 삭제` : '별칭 삭제'}
                    >
                      <FiX size={14} aria-hidden />
                    </RemoveBtn>
                  )}
                </NicknameLine>
              )
            })}
          </NicknameBox>
        </FieldControl>
      </FieldRow>
    </FormRows>
  )
}

// ─── Styled ──────────────────────────────────────────────────────────────────

const NicknameBox = styled(JoinedFieldBox)`
  container: nickname-box / inline-size;
  overflow: hidden;
`

/** 유형 | 별칭 | 유래 | × */
const NicknameLine = styled.div`
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr) minmax(0, 1.7fr) 30px;
  column-gap: 8px;
  align-items: start;
  padding: 6px 6px 6px 8px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  @container nickname-box (max-width: 560px) {
    grid-template-columns: 104px minmax(0, 1fr) 30px;

    & > textarea {
      grid-column: 1 / -1;
      grid-row: 2;
    }
  }
`

const TypeSelectWrap = styled.div`
  position: relative;
  padding: 3px 0;
`

/** 유형 — 줄 머리의 작은 알약 */
const TypeSelect = styled.select<{ $empty: boolean }>`
  width: 100%;
  height: 26px;
  padding: 0 24px 0 10px;
  appearance: none;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) => softFieldFill(theme)};
  color: ${({ $empty, theme }) =>
    $empty ? theme.colors.text.tertiary : theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  cursor: pointer;
  outline: none;
  /* 다크에서 네이티브 OS 드롭다운·옵션이 흰 배경으로 뜨는 것 방지(전역 color-scheme만으론 부족) */
  color-scheme: ${({ theme }) => (theme.mode === 'dark' ? 'dark' : 'light')};

  &:focus-visible {
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  option {
    background-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#18181b' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SelectCaret = styled.span`
  position: absolute;
  top: 50%;
  right: 8px;
  transform: translateY(-50%);
  pointer-events: none;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
`

const bareFieldCss = css`
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  margin: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  outline: none;
  font: inherit;

  /* 전역 input:focus 테를 누른다 — 테는 바깥 상자 하나만, 쓰는 칸은 옅은 면으로 */
  &&:focus {
    border: none;
    outline: none;
    box-shadow: none;
    background: ${({ theme }) => softFieldFill(theme)};
  }
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-weight: 400;
  }
`

const NameInput = styled.input`
  ${bareFieldCss}
  height: 32px;
  padding: 0 8px;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  ${mobileInputFontMixin}
`

/** 이유·유래 — 이름보다 옅게, 길면 줄이 늘어난다 */
const ReasonInput = styled.textarea`
  ${bareFieldCss}
  display: block;
  min-height: 32px;
  padding: 6px 8px;
  font-size: 13px;
  line-height: 20px;
  color: ${({ theme }) => theme.colors.text.secondary};
  resize: none;
  field-sizing: content;
  ${mobileInputFontMixin}
`

const RemoveBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-top: 1px;
  padding: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition: color 0.15s, background 0.15s;

  &:hover {
    color: ${({ theme }) => theme.colors.alert.danger.fg};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.08)'};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`
