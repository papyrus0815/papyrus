import React, { useEffect, useState } from 'react'
import type { PickedNation } from '@/src/widgets/event-form/nation-picker'
import { TenureSheet } from '@/src/widgets/person-detail/tenure-sheet'
import { type NationPerson, PersonFinder } from './person-finder'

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
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  useEffect(() => {
    if (!pickedId) return
    const timer = setTimeout(() => setWriting(true), AFTER_CLOSE_MS)
    return () => clearTimeout(timer)
  }, [pickedId])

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
    <PersonFinder
      visible={!pickedId}
      title="누구의 자리를 적을까요?"
      heading={`${nation.name} 사람`}
      persons={persons}
      onPick={(person) => setPickedId(person.id)}
      onClose={onClose}
    />
  )
}
