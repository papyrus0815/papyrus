import React, { useState } from 'react'
import { awardsApi } from '@/src/shared/api/endpoints'
import type { PersonAward, PersonAwardInput } from '@/src/shared/api/person-learning.types'
import { isoDateProblem, isoPayload, toKnownDateField } from '@/src/shared/lib/date-field'
import { DateLine } from '@/src/shared/ui/date-line'
import { LineField } from '@/src/shared/ui/form-fields'
import { RecordSheet } from './record-sheet'

/** 언제 누구에게서 무슨 상을 받았는지 적거나 고치는 아래 창 */
export function AwardSheet({
  personId,
  saved,
  onClose,
}: {
  personId: string
  saved: PersonAward | null
  onClose: () => void
}) {
  const [name, setName] = useState(saved?.awardName ?? '')
  const [category, setCategory] = useState(saved?.category ?? '')
  const [givenBy, setGivenBy] = useState(saved?.awardingBody ?? '')
  const [story, setStory] = useState(saved?.description ?? '')
  const [firstDate] = useState(() =>
    toKnownDateField(saved?.awardDate, saved?.awardDatePrecision),
  )
  const [date, setDate] = useState(firstDate)

  const save = () => {
    const received = isoPayload(date)
    const input: PersonAwardInput = {
      awardName: name.trim(),
      category: category.trim() || null,
      awardingBody: givenBy.trim() || null,
      description: story.trim() || null,
      // 손대지 않은 날짜는 보내지 않아 적힌 그대로 둔다
      ...(date === firstDate
        ? {}
        : { awardDate: received.iso, awardDatePrecision: received.precision }),
    }
    return saved ? awardsApi.update(saved.id, input) : awardsApi.create(personId, input)
  }

  return (
    <RecordSheet
      title={saved ? '상·훈장 고치기' : '상·훈장 적기'}
      savedName={saved?.awardName ?? null}
      incomplete={!name.trim()}
      problem={date === firstDate ? null : isoDateProblem(date, '받은')}
      onSave={save}
      onRemove={async () => saved && awardsApi.remove(saved.id)}
      onClose={onClose}
    >
      <LineField
        first
        label="무슨 상인가요"
        value={name}
        onChangeText={setName}
        maxLength={200}
        placeholder="예: 노벨 문학상, 가터 훈장"
      />
      <DateLine adOnly label="받은 날" value={date} onChange={setDate} />
      <LineField
        first
        label="누가 주었나요"
        value={givenBy}
        onChangeText={setGivenBy}
        maxLength={200}
        placeholder="예: 스웨덴 한림원, 엘리자베스 2세"
      />
      <LineField
        first
        label="부문이나 등급"
        value={category}
        onChangeText={setCategory}
        maxLength={100}
        placeholder="예: 문학, 1등급"
      />
      <LineField
        first
        label="받은 까닭"
        value={story}
        onChangeText={setStory}
        placeholder="한두 문장이면 넉넉해요"
      />
    </RecordSheet>
  )
}
