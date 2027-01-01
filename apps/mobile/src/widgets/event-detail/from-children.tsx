import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { formatEventPeriodShort } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import type { ChildOutcomes, collectChildRelations } from './from-children.lib'
import { RELATION_TYPES } from './relation.lib'

const FIRST_SHOWN = 5

interface LinkRow {
  key: string
  eventId: string
  above: string
  title: string
  below: string | null
}

/** 사건으로 이어지는 줄 — 많으면 몇 줄만 보이고 펼친다 */
function LinkRows({ rows, divided }: { rows: readonly LinkRow[]; divided?: boolean }) {
  const { colors } = useTheme()
  const [opened, setOpened] = useState(false)
  const line = { borderTopColor: colors.border.hairline }
  return (
    <View>
      {(opened ? rows : rows.slice(0, FIRST_SHOWN)).map((row, rowIndex) => (
        <Pressable
          key={row.key}
          accessibilityRole="button"
          onPress={() => {
            haptics.light()
            nav.toEventDetail(row.eventId)
          }}
          style={({ pressed }) => [
            styles.row,
            (divided || rowIndex > 0) && [styles.rowDivider, line],
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords(row.above)}
          </Text>
          <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
            {keepWords(row.title)}
          </Text>
          {row.below ? (
            <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
              {keepWords(row.below)}
            </Text>
          ) : null}
        </Pressable>
      ))}
      {rows.length > FIRST_SHOWN ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => {
            haptics.selection()
            setOpened((prev) => !prev)
          }}
          style={[styles.more, line]}
        >
          <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
            {opened ? '접기' : `나머지 ${rows.length - FIRST_SHOWN}건 보기`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** 결과 — 하위 사건에서 누가 몇 번 이겼나 */
export function ChildOutcomesSection({ outcomes }: { outcomes: ChildOutcomes }) {
  const { colors } = useTheme()
  return (
    <DetailSection
      icon="trophy-outline"
      title="하위 사건의 승패"
      count={outcomes.rows.length}
    >
      <View style={styles.tallies}>
        {outcomes.tallies.map(({ members, counts }) => (
          <View key={members.side.id} style={styles.tally}>
            <View style={[styles.dot, { backgroundColor: members.color }]} />
            <Text
              style={[Typography.titleMd, styles.flex, { color: colors.text.primary }]}
            >
              {keepWords(members.side.name)}
            </Text>
            <Text
              style={[Typography.bodyMd, styles.counts, { color: colors.text.secondary }]}
            >
              {counts.map(({ label, count }) => `${label} ${count}`).join('  ')}
            </Text>
          </View>
        ))}
      </View>
      <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
        {keepWords('하위 사건에 적힌 것을 센 거예요. 전체의 결과와는 다를 수 있어요.')}
      </Text>
      <LinkRows
        divided
        rows={outcomes.rows.map(({ node, result }) => ({
          key: node.id,
          eventId: node.id,
          above: formatEventPeriodShort(node),
          title: node.title,
          below: result,
        }))}
      />
    </DetailSection>
  )
}

/** 연관 — 하위 사건을 거쳐 바깥으로 이어진 일 */
export function ChildRelationsSection({
  links,
}: {
  links: ReturnType<typeof collectChildRelations>
}) {
  return (
    <DetailSection
      icon="git-network-outline"
      title="하위 사건에서 이어진 일"
      count={links.length}
    >
      <LinkRows
        rows={links.map(({ relation, external, childTitle }) => ({
          key: relation.id,
          eventId: external.id,
          above: [
            RELATION_TYPES[relation.type]?.label,
            external.startDate
              ? formatEventPeriodShort({ startDate: external.startDate })
              : null,
          ]
            .filter(Boolean)
            .join(' · '),
          title: external.title,
          below: `‘${childTitle}’ 사건과 이어져요`,
        }))}
      />
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tallies: { gap: 10 },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  counts: { fontVariant: ['tabular-nums'] },
  row: { gap: 2, paddingVertical: 11 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth },
  more: {
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
