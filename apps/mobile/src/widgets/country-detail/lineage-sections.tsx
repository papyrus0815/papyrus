import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { countriesApi, nationRecordsApi, qk } from '@/src/shared/api/endpoints'
import type { DateParts, NationMembership } from '@/src/shared/api/nation-records.types'
import type { HistoricalCountry } from '@/src/shared/api/types'
import { nav } from '@/src/shared/lib/nav'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { isoParts, joinDots, spanText, TRANSITIONS, UNDER_ROLES } from './nation.lib'
import { type NationRow, NationSection } from './nation-rows'
import { useNationList } from './use-nation-list'

const nationMark = (name: string) => <AvatarThumb name={name} size={44} rounded={false} />

const startOf = (row: NationMembership): DateParts | null =>
  row.start ?? isoParts(row.membershipStartDate)
const endOf = (row: NationMembership): DateParts | null =>
  row.end ?? isoParts(row.membershipEndDate)

/** 옛 나라의 앞뒤와 위아래 — 무엇을 잇고 무엇으로 이어졌는지, 누구를 거느리고 누구에게 속했는지 */
export function LineageSections({ country }: { country: HistoricalCountry }) {
  const transitions = useNationList(country.id, 'transitions', () =>
    nationRecordsApi.transitions(country.id),
  )
  const members = useNationList(country.id, 'members', () =>
    nationRecordsApi.members(country.id),
  )
  const modernIds = country.parentModernCountryIds ?? []
  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: modernIds.length > 0,
  })

  const transitionRows = (side: 'before' | 'after'): NationRow[] =>
    transitions.items
      .filter((item) =>
        side === 'before' ? item.successorId === country.id : item.predecessorId === country.id,
      )
      .map((item) => {
        const id = side === 'before' ? item.predecessorId : item.successorId
        const name = (side === 'before' ? item.predecessorName : item.successorName) ?? '이름 모를 나라'
        return {
          key: item.id,
          title: name,
          meta: TRANSITIONS[item.eventType],
          leading: nationMark(name),
          onPress: () => nav.toHistoricalCountryDetail(id),
        }
      })
  const memberRow = (item: NationMembership, name: string, id: string): NationRow => ({
    key: item.id,
    title: name,
    meta: joinDots(UNDER_ROLES[item.role], spanText(startOf(item), endOf(item))),
    leading: nationMark(name),
    onPress: () => nav.toHistoricalCountryDetail(id),
  })

  return (
    <>
      <NationSection
        icon="git-commit-outline"
        title="앞선 나라"
        rows={transitionRows('before')}
      />
      <NationSection
        icon="git-branch-outline"
        title="뒤를 이은 나라"
        rows={transitionRows('after')}
      />
      <NationSection
        icon="git-merge-outline"
        title="속했던 나라"
        rows={members.items
          .filter((item) => item.memberCountryId === country.id)
          .map((item) =>
            memberRow(item, item.parentName ?? '이름 모를 나라', item.historicalCountryId),
          )}
      />
      <NationSection
        icon="grid-outline"
        title="이 나라에 속한 나라"
        rows={members.items
          .filter((item) => item.historicalCountryId === country.id)
          .map((item) =>
            memberRow(item, item.memberName ?? '이름 모를 나라', item.memberCountryId),
          )}
      />
      <NationSection
        icon="flag-outline"
        title="오늘날 이 땅의 나라"
        rows={(countriesQuery.data ?? [])
          .filter((item) => modernIds.includes(item.id))
          .map((item) => ({
            key: item.id,
            title: item.name,
            meta: item.localName,
            leading: (
              <AvatarThumb
                uri={item.thumbnailUrl}
                emoji={item.flagEmoji}
                name={item.name}
                size={44}
                rounded={false}
              />
            ),
            onPress: () => nav.toCountryDetail(item.id),
          }))}
      />
    </>
  )
}
