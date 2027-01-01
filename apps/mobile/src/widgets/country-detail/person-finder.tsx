import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { Person, PersonSearchItem } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { PersonPickModal } from '@/src/shared/ui/person-pick-modal'

export type NationPerson = Person | PersonSearchItem

const SEARCH_DELAY_MS = 250
const NOBODY: ReadonlySet<string> = new Set()

/** 이 나라 사람부터 보여 주고, 이름을 적으면 모두에서 찾는 창 */
export function PersonFinder({
  visible,
  title,
  heading,
  persons,
  onPick,
  onClose,
}: {
  visible: boolean
  title: string
  /** 찾기 전에 보여 줄 사람들이 누구인지 */
  heading: string
  persons: readonly NationPerson[]
  onPick: (person: NationPerson) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [settledQuery, setSettledQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSettledQuery(query.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query])

  const searchQuery = useQuery({
    queryKey: qk.persons.search(settledQuery),
    queryFn: () => personsApi.search(settledQuery),
    enabled: settledQuery.length > 0,
  })
  const isSearching = query.trim().length > 0
  const found: readonly NationPerson[] = isSearching ? (searchQuery.data ?? []) : persons
  return (
    <PersonPickModal
      visible={visible}
      title={title}
      query={query}
      onQuery={setQuery}
      heading={isSearching || persons.length === 0 ? '' : heading}
      options={found.map((person) => ({
        key: person.id,
        personId: person.id,
        name: formatPersonDisplayName(person),
        imageUrl: person.profileImageUrl,
        caption:
          person.birthYear || person.deathYear ? formatPersonLifespan(person) : '',
      }))}
      pickedIds={NOBODY}
      loading={isSearching && (searchQuery.isFetching || settledQuery !== query.trim())}
      emptyHint="이름으로 찾아보세요. 아직 없는 사람은 인물 등록에서 먼저 올려 주세요."
      onPick={(option) => {
        const person = found.find((item) => item.id === option.personId)
        if (person) onPick(person)
      }}
      onClose={onClose}
    />
  )
}
