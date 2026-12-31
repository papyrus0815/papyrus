import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import {
  keepWords,
  parseRichTextBlocks,
  type RichTextSegment,
} from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

function canOpenInlineEntity(entityType?: string, entityId?: string): boolean {
  if (!entityType || !entityId) return false
  return (
    entityType === 'person' ||
    entityType === 'event' ||
    entityType === 'country' ||
    entityType === 'historicalCountry' ||
    entityType === 'dynasty'
  )
}

function openInlineEntity(entityType: string, entityId: string) {
  haptics.light()
  if (entityType === 'person') nav.toPersonDetail(entityId)
  else if (entityType === 'event') nav.toEventDetail(entityId)
  else if (entityType === 'country') nav.toCountryDetail(entityId)
  else if (entityType === 'historicalCountry') nav.toHistoricalCountryDetail(entityId)
  else if (entityType === 'dynasty') nav.toDynastyDetail(entityId)
}

export function RichContent({
  content,
  maxBlocksBeforeFold = 6,
  previewLines,
}: {
  content?: string | null
  maxBlocksBeforeFold?: number
  /** 앞부분 몇 줄만 — 펼치기는 부르는 쪽이 맡는다 */
  previewLines?: number
}) {
  const { colors } = useTheme()
  const [expanded, setExpanded] = useState(false)

  const blocks = useMemo(() => parseRichTextBlocks(content), [content])

  if (blocks.length === 0) return null

  if (previewLines) {
    const lead = blocks.find((block) => block.type !== 'heading') ?? blocks[0]
    return (
      <Text
        numberOfLines={previewLines}
        style={[Typography.bodyLg, { color: colors.text.secondary }]}
      >
        {keepWords(
          blocks
            .slice(blocks.indexOf(lead))
            .filter((block) => block.type !== 'heading')
            .map((block) => block.text)
            .join(' '),
        )}
      </Text>
    )
  }

  const needsFold = blocks.length > maxBlocksBeforeFold
  const visible =
    needsFold && !expanded ? blocks.slice(0, maxBlocksBeforeFold) : blocks

  const renderSegments = (segments?: RichTextSegment[], fallbackText?: string) => {
    if (!segments || segments.length === 0) return keepWords(fallbackText ?? '')
    return segments.map((segment, segIndex) => {
      if (canOpenInlineEntity(segment.entityType, segment.entityId)) {
        return (
          <Text
            key={segIndex}
            onPress={() =>
              openInlineEntity(segment.entityType!, segment.entityId!)
            }
            style={{
              color: colors.brand.primary,
              fontWeight: '600',
              textDecorationLine: 'underline',
            }}
          >
            {keepWords(segment.text)}
          </Text>
        )
      }
      if (segment.bold) {
        return (
          <Text
            key={segIndex}
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {keepWords(segment.text)}
          </Text>
        )
      }
      if (segment.soft) {
        return (
          <Text key={segIndex} style={styles.soft}>
            {keepWords(segment.text)}
          </Text>
        )
      }
      return <React.Fragment key={segIndex}>{keepWords(segment.text)}</React.Fragment>
    })
  }

  return (
    <View style={styles.container}>
      {visible.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <Text
              key={index}
              style={[
                Typography.titleMd,
                {
                  color: colors.text.primary,
                  marginTop: index > 0 ? Space.sm : 0,
                },
              ]}
            >
              {renderSegments(block.segments, block.text)}
            </Text>
          )
        }
        if (block.type === 'quote') {
          return (
            <View
              key={index}
              style={[
                styles.quoteBlock,
                {
                  borderColor: colors.border.default,
                  backgroundColor: colors.bg.subtle,
                },
              ]}
            >
              <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                {renderSegments(block.segments, block.text)}
              </Text>
            </View>
          )
        }
        if (block.type === 'bullet') {
          return (
            <View key={index} style={styles.bulletRow}>
              <Text style={[Typography.bodyMd, { color: colors.brand.primary }]}>
                •
              </Text>
              <Text
                style={[
                  Typography.bodyMd,
                  { color: colors.text.secondary, flex: 1 },
                ]}
              >
                {renderSegments(block.segments, block.text)}
              </Text>
            </View>
          )
        }
        return (
          <Text
            key={index}
            style={[Typography.bodyLg, { color: colors.text.secondary }]}
          >
            {renderSegments(block.segments, block.text)}
          </Text>
        )
      })}

      {needsFold ? (
        <Pressable
          onPress={() => setExpanded((prev) => !prev)}
          style={styles.foldBtn}
        >
          <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
            {expanded
              ? '접기'
              : `전체 읽기 (+${blocks.length - maxBlocksBeforeFold}단락)`}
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
  soft: {
    fontWeight: '600',
  },
  quoteBlock: {
    borderWidth: 1,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    borderRadius: Radii.sm,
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
