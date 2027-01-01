import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { Person, PersonSearchItem } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { PersonPickModal } from '@/src/shared/ui/person-pick-modal'
import type { PickedNation } from '@/src/widgets/event-form/nation-picker'
import { TenureSheet } from '@/src/widgets/person-detail/tenure-sheet'

type NationPerson = Person | PersonSearchItem

const SEARCH_DELAY_MS = 250
/** 고르는 창이 다 닫힌 뒤에 적는 창을 연다 (iOS는 창 두 개를 동시에 띄우지 못함) */
const AFTER_CLOSE_MS = 320

/** 누가 어느 자리에 있었는지 — 사람부터 고르고 자리를 적는다 */
export function TenureAdder({
  nation,
  persons,
  onClose,
}: {
  nation: PickedNation
  /** 찾기 전에 보여 줄 이 나라 사람들 */
  persons: readonly NationPerson[]
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [settledQuery, setSettledQuery] = useState('')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setSettledQuery(query.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(() => {
    if (!pickedId) return
    const timer = setTimeout(() => setWriting(true), AFTER_CLOSE_MS)
    return () => clearTimeout(timer)
  }, [pickedId])

  const searchQuery = useQuery({
    queryKey: qk.persons.search(settledQuery),
    queryFn: () => personsApi.search(settledQuery),
    enabled: settledQuery.length > 0,
  })
  const isSearching = query.trim().length > 0
  const found: readonly NationPerson[] = isSearching ? (searchQuery.data ?? []) : persons

  if (pickedId && writing)
    return (
      <TenureSheet
        person={{ id: pickedId }}
        saved={null}
        homeNation={nation}
        onClose={onClose}
      />
    )
  return (
    <PersonPickModal
      visible={!pickedId}
      title="누구의 자리를 적을까요?"
      query={query}
      onQuery={setQuery}
      heading={isSearching ? '' : `${nation.name} 사람`}
      options={found.map((person) => ({
        key: person.id,
        personId: person.id,
        name: formatPersonDisplayName(person),
        imageUrl: person.profileImageUrl,
        caption:
          person.birthYear || person.deathYear ? formatPersonLifespan(person) : '',
      }))}
      pickedIds={new Set()}
      loading={isSearching && (searchQuery.isFetching || settledQuery !== query.trim())}
      emptyHint="이름으로 찾아보세요. 아직 없는 사람은 인물 등록에서 먼저 올려 주세요."
      onPick={(option) => setPickedId(option.personId)}
      onClose={onClose}
    />
  )
}
