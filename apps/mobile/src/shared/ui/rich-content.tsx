import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { parseRichTextBlocks } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export function RichContent({
  content,
  maxBlocksBeforeFold = 6,
}: {
  content?: string | null
  maxBlocksBeforeFold?: number
}) {
  const { colors } = useTheme()
  const [expanded, setExpanded] = useState(false)

  const blocks = useMemo(() => parseRichTextBlocks(content), [content])

  if (blocks.length === 0) return null

  const needsFold = blocks.length > maxBlocksBeforeFold
  const visible = needsFold && !expanded ? blocks.slice(0, maxBlocksBeforeFold) : blocks

  return (
    <View style={styles.container}>
      {visible.map((b, idx) => {
        if (b.type === 'heading') {
          return (
            <Text
              key={idx}
              style={[
                Typography.titleMd,
                { color: colors.text.primary, marginTop: idx > 0 ? Space.sm : 0 },
              ]}
            >
              {b.text}
            </Text>
          )
        }
        if (b.type === 'quote') {
          return (
            <View
              key={idx}
              style={[
                styles.quoteBlock,
                {
                  borderLeftColor: colors.brand.primary,
                  backgroundColor: colors.bg.subtle,
                },
              ]}
            >
              <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                {b.text}
              </Text>
            </View>
          )
        }
        if (b.type === 'bullet') {
          return (
            <View key={idx} style={styles.bulletRow}>
              <Text style={[Typography.bodyMd, { color: colors.brand.primary }]}>•</Text>
              <Text style={[Typography.bodyMd, { color: colors.text.secondary, flex: 1 }]}>
                {b.text}
              </Text>
            </View>
          )
        }
        return (
          <Text
            key={idx}
            style={[Typography.bodyLg, { color: colors.text.secondary }]}
          >
            {b.text}
          </Text>
        )
      })}

      {needsFold ? (
        <Pressable
          onPress={() => setExpanded((prev) => !prev)}
          style={styles.foldBtn}
        >
          <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
            {expanded ? '접기' : `전체 읽기 (+${blocks.length - maxBlocksBeforeFold}단락)`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    gap: Space.sm,
  },
  quoteBlock: {
    borderLeftWidth: 3,
    paddingLeft: Space.md,
    paddingVertical: Space.sm,
    paddingRight: Space.sm,
    borderTopRightRadius: Radii.xs,
    borderBottomRightRadius: Radii.xs,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.sm,
    paddingLeft: 4,
  },
  foldBtn: {
    alignSelf: 'flex-start',
    paddingVertical: Space.xs,
  },
})
