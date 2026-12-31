import React, { useMemo, useState } from 'react'
import type { Person } from '@/src/shared/api/types'
import { formatPersonLifespan, toSignedYear } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import {
  PersonPickModal,
  type PersonPickOption,
} from '@/src/shared/ui/person-pick-modal'
import type { ParentDraft } from './person-draft'

export type ParentRole = 'father' | 'mother'

/** 자식을 낳을 때의 나이로 볼 만한 범위 — 벗어난 이도 이름으로는 찾을 수 있다 */
const PARENT_AGE = { from: 14, to: 60 }
/** 이쯤에 가까운 사람부터 보인다 */
const USUAL_PARENT_AGE = 28
const SHOWN = 60

export function ParentPicker({
  role,
  persons,
  loading,
  selfId,
  birthYear,
  surname,
  nationIds,
  dynastyId,
  pickedId,
  onPick,
  onClose,
}: {
  /** null이면 닫혀 있다 */
  role: ParentRole | null
  persons: Person[]
  loading: boolean
  selfId?: string
  /** 기원전은 음수 */
  birthYear: number | null
  surname: string
  /** 고른 나라와 그 나라가 이어진 오늘날 나라 */
  nationIds: readonly string[]
  dynastyId: string | null
  pickedId?: string
  onPick: (parent: ParentDraft) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()

  const options = useMemo<PersonPickOption[]>(() => {
    if (!role) return []
    const toOption = (person: Person, ageThen: number | null) => {
      const lifespan = formatPersonLifespan(person)
      return {
        key: person.id,
        personId: person.id,
        name: formatPersonDisplayName(person),
        imageUrl: person.profileImageUrl,
        caption:
          ageThen !== null && ageThen > 0
            ? `${lifespan} · 그때 ${ageThen}세쯤`
            : lifespan,
      }
    }
    const ageAtBirth = (person: Person) => {
      const parentBirth = toSignedYear(person.birthEra, person.birthYear)
      if (birthYear === null || parentBirth === null) return null
      const crossesEra = parentBirth < 0 && birthYear > 0
      return birthYear - parentBirth - (crossesEra ? 1 : 0)
    }
    const others = persons.filter((person) => person.id !== selfId)
    if (needle) {
      return others
        .filter((person) =>
          `${formatPersonDisplayName(person)} ${person.name} ${person.originalName ?? ''}`
            .toLowerCase()
            .includes(needle),
        )
        .slice(0, SHOWN)
        .map((person) => toOption(person, ageAtBirth(person)))
    }
    const wantedGender = role === 'father' ? 'MALE' : 'FEMALE'
    const closeness = (person: Person) =>
      (dynastyId && person.dynastyId === dynastyId ? 4 : 0) +
      (surname && person.surname?.trim() === surname ? 2 : 0) +
      ([person.historicalCountryId, person.countryId].some(
        (id) => id && nationIds.includes(id),
      )
        ? 1
        : 0)
    return others
      .map((person) => ({ person, age: ageAtBirth(person) }))
      .filter(
        ({ person, age }) =>
          age !== null &&
          age >= PARENT_AGE.from &&
          age <= PARENT_AGE.to &&
          person.gender === wantedGender,
      )
      .sort(
        (left, right) =>
          closeness(right.person) - closeness(left.person) ||
          Math.abs((left.age ?? 0) - USUAL_PARENT_AGE) -
            Math.abs((right.age ?? 0) - USUAL_PARENT_AGE),
      )
      .slice(0, SHOWN)
      .map(({ person, age }) => toOption(person, age))
  }, [role, persons, needle, birthYear, selfId, surname, nationIds, dynastyId])

  const close = () => {
    setQuery('')
    onClose()
  }

  return (
    <PersonPickModal
      visible={role !== null}
      title={role === 'mother' ? '어머니는 누구인가요?' : '아버지는 누구인가요?'}
      query={query}
      onQuery={setQuery}
      heading={options.length > 0 ? '그때 부모가 될 만한 나이였던 인물' : ''}
      options={options}
      pickedIds={new Set(pickedId ? [pickedId] : [])}
      loading={loading}
      emptyHint={
        birthYear === null
          ? '태어난 해를 적으면 부모가 될 만한 나이의 인물을 먼저 보여 줘요.'
          : '그때 부모가 될 만한 나이의 인물이 아직 없어요.'
      }
      onPick={(option) => {
        onPick({ id: option.personId, name: option.name })
        close()
      }}
      onClose={close}
    />
  )
}
