import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  type EventListPrefs,
  useEventListPrefs,
} from '@/src/entities/event/event-list-prefs-store'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { SheetButton } from '@/src/shared/ui/form-fields'

const SORTS = [
  { key: 'chrono_desc', label: '최근 일부터' },
  { key: 'chrono_asc', label: '옛일부터' },
  { key: 'recent', label: '새로 적은 것부터' },
  { key: 'title', label: '가나다순' },
] as const

const KINDS = [
  { key: 'ALL', label: '모두' },
  { key: 'SINGLE', label: '한 사건' },
  { key: 'COLLECTION', label: '묶음 사건' },
] as const

type TogglePref =
  | 'includeSubEvents'
  | 'groupByCentury'
  | 'onlyMissingDesc'
  | 'onlyMissingCountry'

const VIEW_TOGGLES: { key: TogglePref; label: string }[] = [
  { key: 'groupByCentury', label: '세기별로 나눠 보기' },
  { key: 'includeSubEvents', label: '하위 사건도 늘어놓기' },
]

const GAP_TOGGLES: { key: TogglePref; label: string }[] = [
  { key: 'onlyMissingDesc', label: '개요가 빈 사건만' },
  { key: 'onlyMissingCountry', label: '나라가 빈 사건만' },
]

/** 사건 목록을 어떤 차례로, 무엇만 볼지 고르는 창 */
export function EventFilterSheet({
  visible,
  resultCount,
  centuryLabel,
  onPickPolity,
  onPickCentury,
  onOpenTrash,
  onReset,
  onClose,
}: {
  visible: boolean
  resultCount: number
  centuryLabel: string | null
  onPickPolity: () => void
  onPickCentury: () => void
  onOpenTrash: () => void
  /** 되돌릴 것이 없으면 null */
  onReset: (() => void) | null
  onClose: () => void
}) {
  const { colors } = useTheme()
  const prefs = useEventListPrefs((state) => state.prefs)
  const change = useEventListPrefs((state) => state.change)
  const line = { borderTopColor: colors.border.hairline }

  const pickRow = (label: string, value: string | null, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value ?? '모두'}, 눌러서 고르기`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, line, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[Typography.bodyLg, { color: colors.text.primary }]}>{label}</Text>
      <Text
        numberOfLines={1}
        style={[
          Typography.bodyMd,
          styles.value,
          value
            ? { color: colors.text.primary, fontWeight: '700' }
            : { color: colors.text.muted },
        ]}
      >
        {value ?? '모두'}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
    </Pressable>
  )
  const toggleRow = ({ key, label }: { key: TogglePref; label: string }) => (
    <Pressable
      key={key}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: prefs[key] }}
      onPress={() => {
        haptics.selection()
        change({ [key]: !prefs[key] } as Partial<EventListPrefs>)
      }}
      style={[styles.row, line]}
    >
      <Text style={[Typography.bodyLg, styles.flex, { color: colors.text.primary }]}>
        {label}
      </Text>
      <Ionicons
        name={prefs[key] ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={prefs[key] ? colors.brand.primary : colors.border.strong}
      />
    </Pressable>
  )
  const heading = (label: string) => (
    <Text style={[Typography.titleSm, styles.heading, { color: colors.text.muted }]}>
      {label}
    </Text>
  )

  return (
    <BottomSheet
      visible={visible}
      title="어떻게 볼까요"
      onClose={onClose}
      footer={<SheetButton label={`${resultCount.toLocaleString()}건 보기`} onPress={onClose} />}
    >
      <View>
        {heading('차례')}
        <Choices
          options={SORTS}
          value={prefs.sortOrder}
          perRow={2}
          onPick={(sortOrder) => change({ sortOrder })}
        />
        {heading('종류')}
        <Choices
          options={KINDS}
          value={prefs.kind}
          perRow={3}
          onPick={(kind) => change({ kind })}
        />
        <View style={styles.rows}>
          {pickRow('나라', prefs.polity?.label ?? null, onPickPolity)}
          {pickRow('시대', centuryLabel, onPickCentury)}
          {VIEW_TOGGLES.map(toggleRow)}
        </View>
        {heading('채울 곳 찾기')}
        {GAP_TOGGLES.map(toggleRow)}
        <View style={[styles.links, line]}>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={onOpenTrash}>
            <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
              휴지통 열기
            </Text>
          </Pressable>
          {onReset ? (
            <Pressable accessibilityRole="button" hitSlop={10} onPress={onReset}>
              <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
                처음대로
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </BottomSheet>
  )
}

/** 폭이 같은 칸에서 하나 고르기 */
function Choices<Key extends string>({
  options,
  value,
  perRow,
  onPick,
}: {
  options: readonly { key: Key; label: string }[]
  value: Key
  perRow: number
  onPick: (key: Key) => void
}) {
  const { colors } = useTheme()
  const rows = Array.from({ length: Math.ceil(options.length / perRow) }, (_unused, index) =>
    options.slice(index * perRow, (index + 1) * perRow),
  )
  return (
    <View style={[styles.choices, { backgroundColor: colors.bg.subtle }]}>
      {rows.map((row) => (
        <View key={row[0].key} style={styles.choiceRow}>
          {row.map((option) => {
            const active = option.key === value
            return (
              <Pressable
                key={option.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptics.selection()
                  onPick(option.key)
                }}
                style={[
                  styles.choice,
                  active && { backgroundColor: colors.brand.primary },
                ]}
              >
                <Text
                  style={[
                    Typography.titleSm,
                    { color: active ? colors.brand.onPrimary : colors.text.secondary },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heading: { paddingTop: 14, paddingBottom: 8 },
  rows: { marginTop: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  value: { flex: 1, textAlign: 'right' },
  choices: { borderRadius: Radii.md, padding: 4, gap: 4 },
  choiceRow: { flexDirection: 'row', gap: 4 },
  choice: {
    flex: 1,
    height: 38,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 16,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
