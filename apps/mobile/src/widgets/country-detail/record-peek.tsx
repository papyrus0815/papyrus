import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Ionicons } from '@expo/vector-icons'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { SheetButton } from '@/src/shared/ui/form-fields'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import { RichContent } from '@/src/shared/ui/rich-content'

export interface Fact {
  label: string
  value: string | null | undefined | false
}

/** 기록 하나를 펼쳐 읽는 데 필요한 것 */
export interface Peek {
  title: string
  facts: Fact[]
  stories?: { title: string; content?: string | null }[]
  links?: {
    key: string
    icon: keyof typeof Ionicons.glyphMap
    title: string
    meta: string
    onPress?: () => void
  }[]
  /** 펼친 뒤에 받아 오는 내용. leave로 감싼 일은 창이 닫힌 다음에 한다 */
  more?: (leave: Leave) => React.ReactNode
  onEdit?: () => void
  /** 고치는 단추의 이름. 없으면 '고치기' */
  editLabel?: string
}

export type Leave = (next: () => void) => () => void

/** 창이 완전히 닫힌 뒤에 다음으로 간다 (iOS는 창 두 개를 동시에 띄우지 못함) */
const AFTER_CLOSE_MS = 320

/** 이름표와 값이 나란한 줄들 */
export function FactLines({ facts }: { facts: readonly Fact[] }) {
  const { colors } = useTheme()
  if (!facts.some((fact) => fact.value)) return null
  return (
    <View style={styles.facts}>
      {facts.map((fact) =>
        fact.value ? (
          <View key={fact.label} style={styles.fact}>
            <Text style={[Typography.bodyMd, styles.label, { color: colors.text.muted }]}>
              {keepWords(fact.label)}
            </Text>
            <Text
              style={[Typography.bodyMd, styles.value, { color: colors.text.primary }]}
            >
              {keepWords(fact.value)}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  )
}

/** 나라에 딸린 기록 하나를 펼쳐 읽는 아래 창 */
export function RecordPeek({ peek, onClose }: { peek: Peek; onClose: () => void }) {
  const { colors } = useTheme()
  const leave: Leave = (next) => () => {
    onClose()
    setTimeout(next, AFTER_CLOSE_MS)
  }
  const { onEdit, links = [] } = peek
  return (
    <BottomSheet
      visible
      title={keepWords(peek.title)}
      onClose={onClose}
      footer={
        onEdit ? (
          <SheetButton label={peek.editLabel ?? '고치기'} tone="quiet" onPress={leave(onEdit)} />
        ) : undefined
      }
    >
      <FactLines facts={peek.facts} />
      {(peek.stories ?? []).map((story) =>
        story.content ? (
          <View key={story.title} style={styles.story}>
            <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
              {story.title}
            </Text>
            <RichContent content={story.content} maxBlocksBeforeFold={Infinity} />
          </View>
        ) : null,
      )}
      {peek.more?.(leave)}
      {links.length > 0 ? (
        <RowGroup
          items={links}
          keyOf={(link) => link.key}
          renderRow={(link) => (
            <ListRow
              leading={<RowIcon name={link.icon} />}
              title={link.title}
              titleLines={2}
              meta={link.meta}
              onPress={link.onPress ? leave(link.onPress) : undefined}
            />
          )}
        />
      ) : null}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  facts: { gap: 9 },
  fact: { flexDirection: 'row', gap: 12 },
  label: { width: 92 },
  value: { flex: 1, fontVariant: ['tabular-nums'] },
  story: { gap: 6 },
})
