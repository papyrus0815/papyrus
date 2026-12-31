import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { aiApi, personsApi, qk } from '@/src/shared/api/endpoints'
import type { PersonDetail } from '@/src/shared/api/types'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { AiPicksSheet } from '@/src/widgets/event-detail/ai-picks-sheet'
import {
  KIN_LINK_ORDER,
  kinLinkInput,
  type KinPick,
  newKinPayload,
  toKinPicks,
} from './kin-finder.lib'
import { linkNewPerson } from './person-records.actions'

/** 부모·배우자·자녀·형제자매를 AI가 찾아 주고, 고른 사람만 잇는다 */
export function KinFinder({
  person,
  linkedIds,
  onClose,
}: {
  person: PersonDetail
  /** 이미 가족인 사람 */
  linkedIds: ReadonlySet<string>
  onClose: () => void
}) {
  const queryClient = useQueryClient()

  const apply = async (picks: readonly KinPick[]): Promise<string[]> => {
    const missed: string[] = []
    const done = new Set<string>()
    const ordered = [...picks].sort(
      (left, right) =>
        KIN_LINK_ORDER.indexOf(left.candidate.role) -
        KIN_LINK_ORDER.indexOf(right.candidate.role),
    )
    // 앞에서 이은 부모를 뒤의 형제자매가 나눠 가지므로 하나씩 잇는다
    for (const { candidate, target, title } of ordered) {
      const candidateKey = `${candidate.role}:${candidate.name}`
      try {
        // 이름이 같은 여럿을 함께 골랐으면 첫 사람만
        if (done.has(candidateKey)) throw new Error('이미 이은 자리')
        const link = kinLinkInput(person, candidate)
        if (target) await personsApi.linkFamily(person.id, { ...link, targetId: target.id })
        else await linkNewPerson(person.id, newKinPayload(person, candidate), link)
        done.add(candidateKey)
      } catch {
        missed.push(title)
      }
    }
    return missed
  }

  return (
    <AiPicksSheet<KinPick>
      title="AI가 찾은 가족"
      waiting="족보를 넘겨 보고 있어요"
      emptyText="더 이을 가족을 찾지 못했어요. 이미 다 이어 두었는지도 몰라요."
      confirmTitle={(count) => `가족 ${count}명을 이을까요?`}
      hint="사람이나 생몰년이 틀릴 수 있으니 살펴보고 골라 주세요."
      load={async () => {
        const [answer, persons] = await Promise.all([
          aiApi.findFamily({
            personId: person.id,
            preferredModel: await getPreferredAiModel(),
          }),
          queryClient.fetchQuery({
            queryKey: qk.persons.list(),
            queryFn: () => personsApi.getAll(),
          }),
        ])
        return {
          notice: answer.errorDetail,
          picks: toKinPicks(person, persons, answer.candidates, linkedIds),
        }
      }}
      apply={async (picks) => {
        try {
          return await apply(picks)
        } finally {
          await queryClient.invalidateQueries({ queryKey: qk.persons.all })
        }
      }}
      onClose={onClose}
    />
  )
}
