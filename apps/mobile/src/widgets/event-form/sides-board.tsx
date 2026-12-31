import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from './bottom-sheet'
import { ChoiceChip, DashedSlot, GrowingInput, SheetButton } from './form-fields'
import {
  OUTCOME_OPTIONS,
  SIDE_COLORS,
  SIDE_SLOTS,
  type SideSlotDraft,
} from './form-draft.types'

/** 맞선 편을 마주 놓는 대진표 — 이름은 바로 고치고, 결과는 눌러서 고른다 */
export function SidesBoard({
  sides,
  memberCounts,
  onChange,
}: {
  sides: SideSlotDraft[]
  memberCounts: Record<string, { countries: number; persons: number }>
  onChange: (next: SideSlotDraft[]) => void
}) {
  const { colors } = useTheme()
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const editing = editingIndex !== null ? sides[editingIndex] : undefined

  if (sides.length === 0) {
    return (
      <DashedSlot
        icon="git-compare-outline"
        label="맞선 편 나누기"
        hint="전쟁·협상처럼 편이 갈렸을 때만"
        onPress={() =>
          onChange([
            { slot: 'A', name: '', outcome: null },
            { slot: 'B', name: '', outcome: null },
          ])
        }
      />
    )
  }

  const patchSide = (sideIndex: number, patch: Partial<SideSlotDraft>) =>
    onChange(
      sides.map((side, index) =>
        index === sideIndex ? { ...side, ...patch } : side,
      ),
    )

  return (
    <View style={styles.root}>
      <View style={styles.board}>
        {sides.map((side, sideIndex) => {
          const color = side.color || SIDE_COLORS[sideIndex]
          const outcomeLabel = OUTCOME_OPTIONS.find(
            (option) => option.key === side.outcome,
          )?.label
          const members = memberCounts[side.slot]
          const memberText = [
            members?.countries ? `나라 ${members.countries}` : null,
            members?.persons ? `인물 ${members.persons}` : null,
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <View
              key={side.slot}
              style={[styles.side, { backgroundColor: colors.bg.subtle }]}
            >
              <View style={styles.sideHead}>
                <View style={[styles.flag, { backgroundColor: color }]}>
                  <Ionicons name="flag" size={13} color={colors.brand.onPrimary} />
                </View>
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  {memberText}
                </Text>
              </View>
              <GrowingInput
                accessibilityLabel={`${sideIndex + 1}번째 편 이름`}
                value={side.name}
                onChangeText={(nextName) => patchSide(sideIndex, { name: nextName })}
                placeholder="편 이름"
                minHeight={21}
                style={styles.sideName}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${side.name || `${sideIndex + 1}번째 편`} 결과`}
                onPress={() => {
                  haptics.selection()
                  setEditingIndex(sideIndex)
                }}
                style={[
                  styles.outcome,
                  {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.titleSm,
                    { color: outcomeLabel ? colors.text.primary : colors.text.muted },
                  ]}
                >
                  {outcomeLabel ?? '결과'}
                </Text>
                <Ionicons name="chevron-down" size={13} color={colors.text.muted} />
              </Pressable>
            </View>
          )
        })}
      </View>
      {sides.length < SIDE_SLOTS.length ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            const freeSlot = SIDE_SLOTS.find(
              (slot) => !sides.some((side) => side.slot === slot),
            )
            if (!freeSlot) return
            haptics.selection()
            onChange([...sides, { slot: freeSlot, name: '', outcome: null }])
          }}
          style={styles.addSide}
        >
          <Ionicons name="add" size={15} color={colors.text.secondary} />
          <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
            다른 편 더하기
          </Text>
        </Pressable>
      ) : null}

      <BottomSheet
        visible={Boolean(editing)}
        title={editing?.name || '이 편의 결과'}
        onClose={() => setEditingIndex(null)}
        footer={
          <SheetButton
            tone="quiet"
            label={sides.length > 2 ? '이 편 빼기' : '편 나누기 그만두기'}
            onPress={() => {
              onChange(
                sides.length > 2
                  ? sides.filter((_, index) => index !== editingIndex)
                  : [],
              )
              setEditingIndex(null)
            }}
          />
        }
      >
        <View style={styles.chips}>
          {OUTCOME_OPTIONS.map((option) => (
            <ChoiceChip
              key={option.key}
              label={option.label}
              selected={editing?.outcome === option.key}
              onPress={() => {
                if (editingIndex === null) return
                patchSide(editingIndex, {
                  outcome: editing?.outcome === option.key ? null : option.key,
                })
                setEditingIndex(null)
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  board: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  side: {
    width: '46%',
    flexGrow: 1,
    borderRadius: Radii.md,
    padding: 12,
    gap: 8,
  },
  sideHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flag: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideName: { fontSize: 14.5, lineHeight: 21, fontWeight: '700' },
  outcome: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  addSide: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
