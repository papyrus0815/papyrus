import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { EventItem } from '@/src/shared/api/types'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { type ActionItem, ActionSheet } from '@/src/shared/ui/action-sheet'
import { DashedSlot } from '@/src/shared/ui/form-fields'
import {
  listStoryParts,
  STORY_FIELD_LABELS,
  type StoryFieldKey,
  type StoryTarget,
} from './story.lib'
import { StoryEditor } from './story-editor'
import { StorySheet } from './story-part'

const FIELD_ICONS: Record<StoryFieldKey, ActionItem['icon']> = {
  description: 'document-text-outline',
  background: 'hourglass-outline',
  aftermath: 'flag-outline',
}

/** 개요 — 읽다가 그 자리에서 고치고, 빈 글을 채운다 */
export function StoryTab({
  event,
  onOpenAi,
}: {
  event: EventItem
  onOpenAi: () => void
}) {
  const { colors } = useTheme()
  const [target, setTarget] = useState<StoryTarget | null>(null)
  const [writeOpen, setWriteOpen] = useState(false)
  const parts = listStoryParts(event)

  const emptyFields = (
    ['description', 'background', 'aftermath'] as const
  ).filter((field) => !event[field]?.trim())
  const writeActions: ActionItem[] = [
    ...emptyFields.map((field) => ({
      key: field,
      label: STORY_FIELD_LABELS[field],
      icon: FIELD_ICONS[field],
      onPress: () => setTarget({ kind: 'field', field }),
    })),
    // 묶음 사건의 전개는 하위 사건이 대신한다
    ...(event.kind === 'COLLECTION'
      ? []
      : [
          {
            key: 'new',
            label: '새 단락',
            icon: 'add-outline' as const,
            onPress: () => setTarget({ kind: 'new' }),
          },
        ]),
  ]

  return (
    <View style={styles.stack}>
      {parts.length > 0 ? (
        <StorySheet
          parts={parts.map((part) => ({
            ...part,
            onEdit: () => setTarget(part.target),
          }))}
        />
      ) : null}
      {writeActions.length > 0 ? (
        <DashedSlot
          card
          icon="create-outline"
          label={parts.length > 0 ? '이야기 더 쓰기' : '이야기 쓰기'}
          hint={
            emptyFields.length > 0
              ? `아직 빈 곳: ${emptyFields.map((field) => STORY_FIELD_LABELS[field]).join(' · ')}`
              : '단락을 하나 더 이어 써요'
          }
          onPress={() =>
            writeActions.length === 1
              ? writeActions[0].onPress()
              : setWriteOpen(true)
          }
        />
      ) : null}
      <DashedSlot
        card
        icon="sparkles"
        label="AI에게 맡기기"
        hint="글을 써 주고, 빈 곳과 이어진 사건을 찾아 줘요"
        onPress={onOpenAi}
      />
      {event.keywords && event.keywords.length > 0 ? (
        <View style={styles.keywords}>
          {event.keywords.map((keyword) => (
            <Pressable
              key={keyword}
              accessibilityRole="button"
              onPress={() => nav.toSearch(keyword)}
              style={[
                styles.keyword,
                {
                  backgroundColor: colors.bg.elevated,
                  borderColor: colors.border.default,
                },
              ]}
            >
              <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                #{keyword}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <ActionSheet
        visible={writeOpen}
        title="무엇을 쓸까요"
        actions={writeActions}
        onClose={() => setWriteOpen(false)}
      />
      {target ? (
        <StoryEditor
          event={event}
          target={target}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  keywords: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  keyword: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
})
