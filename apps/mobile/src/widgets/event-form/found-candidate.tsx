import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'

/** AI가 찾았지만 아직 등록되지 않은 기록 — 점선 칸, 오른쪽 +로 등록해 넣는다 */
export function FoundCandidate({
  icon,
  name,
  tag,
  lines,
  matches = [],
  busy,
  disabled,
  onMatch,
  onAdd,
  onDismiss,
}: {
  icon: keyof typeof Ionicons.glyphMap
  name: string
  tag?: string | null
  lines: (string | null | undefined)[]
  matches?: { id: string; name: string }[]
  busy: boolean
  disabled: boolean
  onMatch?: (matchId: string) => void
  onAdd: () => void
  onDismiss: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={[styles.card, { borderColor: colors.border.strong }]}>
      <View style={[styles.mark, { backgroundColor: colors.brand.primarySoft }]}>
        <Ionicons name={icon} size={17} color={colors.brand.primary} />
      </View>
      <View style={styles.body}>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {keepWords(name)}
          {tag ? (
            <Text style={{ color: colors.text.muted, fontWeight: '400' }}>
              {'  '}
              {tag}
            </Text>
          ) : null}
        </Text>
        {lines
          .filter((line): line is string => Boolean(line?.trim()))
          .map((line) => (
            <Text
              key={line}
              numberOfLines={2}
              style={[Typography.bodySm, { color: colors.text.secondary }]}
            >
              {keepWords(line)}
            </Text>
          ))}
        {matches.map((match) => (
          <Pressable
            key={match.id}
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => onMatch?.(match.id)}
            hitSlop={4}
            style={styles.match}
          >
            <Ionicons name="link-outline" size={13} color={colors.brand.primary} />
            <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
              혹시 {match.name}?
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={onDismiss}
        hitSlop={8}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${name} 넣지 않기`}
        style={styles.icon}
      >
        <Ionicons name="close" size={18} color={colors.text.muted} />
      </Pressable>
      <Pressable
        onPress={onAdd}
        hitSlop={8}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${name} 등록해 넣기`}
        style={styles.icon}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.brand.primary} />
        ) : (
          <Ionicons name="add-circle" size={26} color={colors.brand.primary} />
        )}
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 2 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 4 },
  icon: { width: 28, alignItems: 'center' },
})
