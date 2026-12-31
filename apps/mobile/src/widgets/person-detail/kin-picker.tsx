import React, { useMemo, useState } from 'react'
import type { Person } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import {
  PersonPickModal,
  type PersonPickOption,
} from '@/src/shared/ui/person-pick-modal'
import {
  birthYearOf,
  isGender,
  KIN_ROLES,
  type KinChoice,
  type KinRole,
  yearsBetween,
} from './kin.lib'

/** 먼저 보일 사람의 나이 차. 벗어난 이도 이름으로는 찾을 수 있다 */
const PARENT_AGE = { from: 14, to: 60, usual: 28 }
const SPOUSE_GAP = 25
const SIBLING_GAP = 25
const SHOWN = 60

const HEADINGS: Record<KinRole, string> = {
  father: '그때 부모가 될 만한 나이였던 인물',
  mother: '그때 부모가 될 만한 나이였던 인물',
  spouse: '나이가 비슷한 인물',
  child: '자녀뻘 되는 인물',
  sibling: '나이가 비슷한 인물',
}

/** 가족으로 이을 사람을 고르는 창 — 나이가 맞고 가문·성·나라가 가까운 사람부터 */
export function KinPicker({
  role,
  persons,
  loading,
  selfId,
  selfGender,
  birthYear,
  surname,
  nationIds,
  dynastyId,
  pickedId,
  excludedIds,
  canCreate = false,
  onPick,
  onClose,
}: {
  /** null이면 닫혀 있다 */
  role: KinRole | null
  persons: Person[]
  loading: boolean
  selfId?: string
  selfGender?: string | null
  /** 기원전은 음수 */
  birthYear: number | null
  surname: string
  /** 고른 나라와 그 나라가 이어진 오늘날 나라 */
  nationIds: readonly string[]
  dynastyId: string | null
  pickedId?: string
  /** 이미 가족인 사람 */
  excludedIds?: ReadonlySet<string>
  /** 목록에 없는 이름을 새로 올릴 수 있는지 */
  canCreate?: boolean
  onPick: (choice: KinChoice) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()

  const options = useMemo<(PersonPickOption & { person: Person })[]>(() => {
    if (!role) return []
    const isParent = role === 'father' || role === 'mother'
    /** 부모·자녀는 낳을 때의 나이, 나머지는 몇 살 아래인지 */
    const gapOf = (person: Person) =>
      isParent
        ? yearsBetween(birthYearOf(person), birthYear)
        : yearsBetween(birthYear, birthYearOf(person))
    const captionOf = (gap: number | null) => {
      if (gap === null) return null
      if (isParent) return gap > 0 ? `그때 ${gap}세쯤` : null
      if (role === 'child') return gap > 0 ? `${gap}세쯤에 본 아이` : null
      return gap === 0 ? '동갑' : `${Math.abs(gap)}살 ${gap > 0 ? '아래' : '위'}`
    }
    const toOption = (person: Person) => ({
      key: person.id,
      personId: person.id,
      person,
      name: formatPersonDisplayName(person),
      imageUrl: person.profileImageUrl,
      caption: [formatPersonLifespan(person), captionOf(gapOf(person))]
        .filter(Boolean)
        .join(' · '),
    })
    const others = persons.filter(
      (person) => person.id !== selfId && !excludedIds?.has(person.id),
    )
    if (needle) {
      return others
        .filter((person) =>
          `${formatPersonDisplayName(person)} ${person.name} ${person.originalName ?? ''}`
            .toLowerCase()
            .includes(needle),
        )
        .slice(0, SHOWN)
        .map(toOption)
    }
    const fits = (person: Person, gap: number) => {
      if (role === 'father') {
        return isGender(person, 'MALE') && gap >= PARENT_AGE.from && gap <= PARENT_AGE.to
      }
      if (role === 'mother') {
        return isGender(person, 'FEMALE') && gap >= PARENT_AGE.from && gap <= PARENT_AGE.to
      }
      if (role === 'child') return gap >= PARENT_AGE.from && gap <= PARENT_AGE.to
      if (role === 'spouse') {
        const sameGender =
          Boolean(selfGender) &&
          person.gender?.toUpperCase() === selfGender?.toUpperCase()
        return !sameGender && Math.abs(gap) <= SPOUSE_GAP
      }
      return Math.abs(gap) <= SIBLING_GAP
    }
    const usualGap = isParent || role === 'child' ? PARENT_AGE.usual : 0
    // 부부는 성과 가문이 대개 다르다
    const sharesHouse = role !== 'spouse'
    const closeness = (person: Person) =>
      (sharesHouse && dynastyId && person.dynastyId === dynastyId ? 4 : 0) +
      (sharesHouse && surname && person.surname?.trim() === surname ? 2 : 0) +
      ([person.historicalCountryId, person.countryId].some(
        (id) => id && nationIds.includes(id),
      )
        ? 1
        : 0)
    return others
      .flatMap((person) => {
        const gap = gapOf(person)
        return gap !== null && fits(person, gap) ? [{ person, gap }] : []
      })
      .sort(
        (left, right) =>
          closeness(right.person) - closeness(left.person) ||
          Math.abs(left.gap - usualGap) - Math.abs(right.gap - usualGap),
      )
      .slice(0, SHOWN)
      .map(({ person }) => toOption(person))
  }, [
    role,
    persons,
    needle,
    birthYear,
    selfId,
    selfGender,
    surname,
    nationIds,
    dynastyId,
    excludedIds,
  ])

  const close = () => {
    setQuery('')
    onClose()
  }
  const choose = (choice: KinChoice) => {
    onPick(choice)
    close()
  }

  return (
    <PersonPickModal
      visible={role !== null}
      title={KIN_ROLES.find((item) => item.key === role)?.question ?? ''}
      query={query}
      onQuery={setQuery}
      heading={role && options.length > 0 ? HEADINGS[role] : ''}
      options={options}
      pickedIds={new Set(pickedId ? [pickedId] : [])}
      loading={loading}
      emptyHint={
        birthYear === null
          ? '태어난 해를 적으면 나이가 맞는 인물을 먼저 보여 줘요.'
          : '나이가 맞는 인물이 아직 없어요.'
      }
      onPick={(option) => choose({ name: option.name, person: option.person })}
      onCreate={canCreate ? (name) => choose({ name, person: null }) : undefined}
      onClose={close}
    />
  )
}
