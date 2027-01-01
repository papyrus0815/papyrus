import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Country } from '@/src/shared/api/types'
import { formatEraSpan, toSignedYear } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { ListRow, RowGroup } from '@/src/shared/ui/list-row'
import { AvatarThumb, EmptyState } from '@/src/shared/ui/primitives'
import { SideScroll } from '@/src/shared/ui/side-scroll'

type LinkedCountry = NonNullable<Country['historicalCountries']>[number]

/** 웹 나라 상세와 같은 세 갈래(직계 전신·역사 유산·구성 정치체)를 쉬운 말로 */
const GROUPS = [
  { kind: 'PREDECESSOR', label: '바로 앞 나라' },
  { kind: 'HERITAGE', label: '지나온 나라' },
  { kind: 'CONSTITUENT', label: '이 땅에 있던 나라' },
] as const

const FIRST_VISIBLE = 8

const yearText = (year: number) => (year < 0 ? `기원전 ${-year}` : String(year))

/** 이 나라에 앞서 있던 나라들 — 누가 언제 얼마나 이어졌는지 막대로 견준다 */
export function PastNations({ linked }: { linked: readonly LinkedCountry[] }) {
  const { colors } = useTheme()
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
  const thisYear = new Date().getFullYear()
  const spanOf = (item: LinkedCountry) => {
    const start = toSignedYear(item.startEra, item.startYear)
    return start === null
      ? null
      : { start, end: toSignedYear(item.endEra, item.endYear) ?? thisYear }
  }
  const spans = items.flatMap((item) => spanOf(item) ?? [])
  const first = Math.min(...spans.map((span) => span.start))
  const last = Math.max(...spans.map((span) => span.end))
  const width = Math.max(1, last - first)
  const percent = (years: number) => `${(years / width) * 100}%` as const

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
      {spans.length > 1 ? (
        <View style={styles.axis}>
          <Text style={[Typography.micro, { color: colors.text.muted }]}>{yearText(first)}</Text>
          <Text style={[Typography.micro, { color: colors.text.muted }]}>{yearText(last)}</Text>
        </View>
      ) : null}
      <RowGroup
        key={group?.kind}
        items={items}
        keyOf={(item) => item.id}
        firstVisible={FIRST_VISIBLE}
        renderRow={(item) => {
          const span = spanOf(item)
          return (
            <View>
              <ListRow
                leading={
                  <AvatarThumb
                    uri={item.thumbnailUrl}
                    name={item.name}
                    size={44}
                    rounded={false}
                  />
                }
                title={item.name}
                meta={formatEraSpan(item) ?? '언제인지 몰라요'}
                onPress={() => nav.toHistoricalCountryDetail(item.id)}
              />
              {span && spans.length > 1 ? (
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      {
                        marginLeft: percent(span.start - first),
                        width: percent(Math.max(span.end - span.start, width / 100)),
                        backgroundColor: colors.brand.primary,
                      },
                    ]}
                  />
                </View>
              ) : null}
            </View>
          )
        }}
      />
    </DetailSection>
  )
}

const ROW_INDENT = 56

const styles = StyleSheet.create({
  chips: { gap: 6 },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginLeft: ROW_INDENT,
    marginBottom: -8,
  },
  // 줄 사이 금 바로 위에 놓여 그 금이 곧 시간의 축이 된다
  track: { marginLeft: Space.lg + ROW_INDENT, marginRight: Space.lg },
  bar: { height: 5, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
})
