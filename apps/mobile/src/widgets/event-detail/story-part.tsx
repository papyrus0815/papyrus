import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords, parseRichTextBlocks } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { RichContent } from '@/src/shared/ui/rich-content'

/** 휴대폰 한 줄에 들어가는 한글 수(어림) */
const CHARS_PER_LINE = 25

/**
 * 본문 한 단락 — 길면 앞부분만 보여 준다.
 * 접기는 제목에만 둔다: 글 끝에서 접으면 보던 자리가 튀기 때문이다.
 */
export function StoryPart({
  title,
  content,
  previewLines,
  subjectEventId,
  onEdit,
  first = false,
}: {
  title: string
  content?: string | null
  /** 접었을 때 보이는 줄 수. 없으면 늘 다 보인다 */
  previewLines?: number
  subjectEventId?: string | null
  /** 있으면 제목 옆에 연필을 둔다 */
  onEdit?: () => void
  first?: boolean
}) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const isLong = useMemo(() => {
    if (!previewLines) return false
    const lineCount = parseRichTextBlocks(content).reduce(
      (total, block) => total + Math.ceil(block.text.length / CHARS_PER_LINE),
      0,
    )
    // 한두 줄 남기고 접으면 눌러 볼 값어치가 없다
    return lineCount > previewLines + 3
  }, [content, previewLines])

  const toggle = () => {
    haptics.selection()
    setOpen((prev) => !prev)
  }

  return (
    <View
      style={[
        styles.part,
        !first && { borderTopWidth: 1, borderTopColor: colors.border.hairline },
      ]}
    >
      <View style={styles.head}>
        <Pressable
          disabled={!isLong}
          accessibilityRole={isLong ? 'button' : 'header'}
          accessibilityState={isLong ? { expanded: open } : undefined}
          hitSlop={8}
          onPress={toggle}
          style={styles.titleBtn}
        >
          <Text style={[styles.title, { color: colors.text.primary }]}>
            {keepWords(title)}
          </Text>
          {isLong && open ? (
            <Ionicons
              name="chevron-up"
              size={17}
              color={colors.text.muted}
            />
          ) : null}
        </Pressable>
        {subjectEventId ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => nav.toEventDetail(subjectEventId)}
          >
            <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
              사건 보기
            </Text>
          </Pressable>
        ) : null}
        {onEdit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title} 고치기`}
            hitSlop={14}
            onPress={() => {
              haptics.selection()
              onEdit()
            }}
          >
            <Ionicons name="create-outline" size={18} color={colors.text.muted} />
          </Pressable>
        ) : null}
      </View>
      {isLong && !open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 더 읽기`}
          onPress={toggle}
          style={styles.preview}
        >
          <RichContent content={content} previewLines={previewLines} />
          <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
            더 읽기
          </Text>
        </Pressable>
      ) : (
        <RichContent content={content} maxBlocksBeforeFold={Infinity} />
      )}
    </View>
  )
}

export interface StoryPartItem {
  key: string
  title: string
  content?: string | null
  subjectEventId?: string | null
  onEdit?: () => void
}

/** 여러 글을 한 장에 이어 담는다 — 여럿이면 뒤로 갈수록 짧게 접어 둔다 */
export function StorySheet({ parts }: { parts: readonly StoryPartItem[] }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.sheet,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      {parts.map((part, partIndex) => (
        <StoryPart
          key={part.key}
          first={partIndex === 0}
          title={part.title}
          content={part.content}
          subjectEventId={part.subjectEventId}
          onEdit={part.onEdit}
          previewLines={
            parts.length === 1 ? undefined : partIndex === 0 ? 8 : 4
          }
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingHorizontal: Space.lg,
  },
  part: { paddingVertical: 20, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: {
    flex: 1,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  preview: { gap: 8 },
})
