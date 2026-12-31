import React from 'react'
import type { ContemporaryLeaderCandidate, PersonSearchItem } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import {
  PersonPickModal,
  type PersonPickOption,
} from '@/src/shared/ui/person-pick-modal'
import type { PersonParticipantDraft } from './form-draft.types'

interface ParticipantOption extends PersonPickOption {
  draft: PersonParticipantDraft
}

/** 사건에 있던 인물 고르기 — 찾기 전에는 그때 자리에 있던 지도자부터 보여 준다 */
export function PersonPicker({
  visible,
  query,
  onQuery,
  persons,
  leaders,
  loading,
  hasEventYear,
  pickedIds,
  onToggle,
  onClose,
}: {
  visible: boolean
  query: string
  onQuery: (next: string) => void
  persons: PersonSearchItem[]
  leaders: ContemporaryLeaderCandidate[]
  loading: boolean
  hasEventYear: boolean
  pickedIds: Set<string>
  onToggle: (draft: PersonParticipantDraft) => void
  onClose: () => void
}) {
  const showLeaders = !query.trim() && leaders.length > 0

  const options: ParticipantOption[] = showLeaders
    ? leaders.map((leader) => ({
        key: `${leader.personId}-${leader.title}`,
        personId: leader.personId,
        name: leader.personName,
        imageUrl: leader.profileImageUrl,
        caption: leader.title,
        draft: {
          personId: leader.personId,
          name: leader.personName,
          imageUrl: leader.profileImageUrl,
          role: leader.suggestedRole || leader.title,
          note: '',
          countryId: leader.countryId,
          historicalCountryId: leader.historicalCountryId,
        },
      }))
    : persons.map((person) => ({
        key: person.id,
        personId: person.id,
        name: formatPersonDisplayName(person),
        imageUrl: person.profileImageUrl,
        // 검색 결과에는 생몰년이 안 실릴 수 있다 — 그때 '미상'이라고 하면 거짓이 된다
        caption:
          person.birthYear || person.deathYear
            ? formatPersonLifespan(person)
            : (person.originalName ?? ''),
        draft: {
          personId: person.id,
          name: formatPersonDisplayName(person),
          imageUrl: person.profileImageUrl,
          role: '',
          note: '',
        },
      }))

  return (
    <PersonPickModal
      visible={visible}
      title="누가 있었나요?"
      query={query}
      onQuery={onQuery}
      heading={showLeaders ? '그때 자리에 있던 지도자' : ''}
      options={options}
      pickedIds={pickedIds}
      loading={loading}
      emptyHint={
        hasEventYear
          ? '고른 나라에 그때 지도자 기록이 있으면 여기에 먼저 보여요.'
          : '언제 일인지 적으면 그때 지도자를 먼저 보여 줘요.'
      }
      doneLabel={
        pickedIds.size > 0 ? `${pickedIds.size}명 고름 · 완료` : undefined
      }
      onPick={(option) => onToggle(option.draft)}
      onClose={onClose}
    />
  )
}
