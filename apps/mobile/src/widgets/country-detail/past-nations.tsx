import React, { useState } from 'react'
import { StyleSheet } from 'react-native'
import type { Country } from '@/src/shared/api/types'
import { formatEraSpan, toSignedYear } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { AvatarThumb, EmptyState } from '@/src/shared/ui/primitives'
import { SideScroll } from '@/src/shared/ui/side-scroll'
import { SpanRows } from '@/src/shared/ui/span-rows'

type LinkedCountry = NonNullable<Country['historicalCountries']>[number]

/** 웹 나라 상세와 같은 세 갈래(직계 전신·역사 유산·구성 정치체)를 쉬운 말로 */
const GROUPS = [
  { kind: 'PREDECESSOR', label: '바로 앞 나라' },
  { kind: 'HERITAGE', label: '지나온 나라' },
  { kind: 'CONSTITUENT', label: '이 땅에 있던 나라' },
] as const

/** 이 나라에 앞서 있던 나라들 — 누가 언제 얼마나 이어졌는지 막대로 견준다 */
export function PastNations({ linked }: { linked: readonly LinkedCountry[] }) {
  const groups = GROUPS.map((group) => ({
    ...group,
    items: linked.filter((item) => item.linkKind === group.kind),
  })).filter((group) => group.items.length > 0)
  // 갈래를 모르는 나라가 섞이면 나누지 않는다
  const isSorted =
    groups.reduce((total, group) => total + group.items.length, 0) === linked.length
  const [picked, setPicked] = useState<string | null>(null)
  if (linked.length === 0) return <EmptyState title="아직 이어진 옛 나라가 없어요" />

  const group = groups.find((item) => item.kind === picked) ?? groups[0]
  const items = isSorted && group ? group.items : linked

  return (
    <DetailSection icon="hourglass-outline" title="걸어온 나라" count={linked.length}>
      {isSorted && groups.length > 1 ? (
        <SideScroll contentContainerStyle={styles.chips}>
          {groups.map((item) => (
            <ChoiceChip
              key={item.kind}
              label={`${item.label} ${item.items.length}`}
              selected={item.kind === group.kind}
              onPress={() => setPicked(item.kind)}
            />
          ))}
        </SideScroll>
      ) : null}
      <SpanRows
        key={group?.kind}
        rows={items.map((item) => ({
          key: item.id,
          title: item.name,
          meta: formatEraSpan(item) ?? '언제인지 몰라요',
          leading: (
            <AvatarThumb uri={item.thumbnailUrl} name={item.name} size={44} rounded={false} />
          ),
          start: toSignedYear(item.startEra, item.startYear),
          end: toSignedYear(item.endEra, item.endYear),
          onPress: () => nav.toHistoricalCountryDetail(item.id),
        }))}
      />
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  chips: { gap: 6 },
})
