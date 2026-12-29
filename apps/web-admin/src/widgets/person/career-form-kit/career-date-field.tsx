/**
 * 학력·경력·수상 창의 날짜 칸 — 사건 등록과 같은 칸(연·월·일을 바로 치거나 달력으로 고른다).
 * 연도만 치면 '연도만 앎', 연·월까지 치면 '연월까지 앎'으로 저장된다.
 */
import { useId, useRef, useState } from 'react'

import { EventDateField } from '@/widgets/event-form/ui/event-date-field'

import {
  type CareerDateValue,
  isUnsupportedYear,
  UNSUPPORTED_YEAR_MESSAGE,
} from './career-date'
import { Field, FieldErrorText, Label } from './career-form-kit'

export function CareerDateField({
  label,
  value,
  onChange,
  onErrorChange,
  hasRangeError = false,
}: {
  label: string
  value: CareerDateValue
  onChange: (next: CareerDateValue) => void
  /** 저장을 막아야 하는 입력이면 true */
  onErrorChange: (hasError: boolean) => void
  hasRangeError?: boolean
}) {
  const errorId = useId()
  const [message, setMessage] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  /** 치는 도중의 날짜 오류(2월 30일 등) — onChange보다 먼저 불린다 */
  const inputErrorRef = useRef<string | null>(null)

  const report = (next: string | null) => {
    setMessage(next)
    onErrorChange(next !== null)
  }

  // '19'까지 친 순간엔 아직 틀린 게 아니다 — 문구는 칸을 떠난 뒤에 보인다
  const visibleMessage = isEditing ? null : message

  return (
    <Field
      onFocus={() => setIsEditing(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsEditing(false)
      }}
    >
      <Label as="span">{label}</Label>
      <EventDateField
        value={value.iso}
        precision={value.precision}
        allowPartial
        ariaLabel={label}
        pickerTitle={label}
        error={hasRangeError || Boolean(visibleMessage)}
        ariaDescribedBy={visibleMessage ? errorId : undefined}
        onInputErrorChange={(inputError) => {
          inputErrorRef.current = inputError
          report(inputError)
        }}
        onChange={(iso, precision) => {
          // 빈 값이어도 정밀도는 받은 그대로 — 바꾸면 칸이 바깥 변경으로 알고 치던 글자를 지운다
          onChange({ iso, precision })
          report(
            inputErrorRef.current ??
              (isUnsupportedYear(iso) ? UNSUPPORTED_YEAR_MESSAGE : null),
          )
        }}
      />
      {visibleMessage && (
        <FieldErrorText id={errorId} role="alert">
          {visibleMessage}
        </FieldErrorText>
      )}
    </Field>
  )
}
