import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { NICKNAME_TYPE_LABELS } from '@/src/shared/lib/person-labels'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DetailSection } from '@/src/shared/ui/detail-section'
import {
  AddTextRow,
  ChoiceChip,
  LineField,
  SheetButton,
} from '@/src/shared/ui/form-fields'
import type { NicknameDraft } from './person-draft'

/** 처음부터 보여 주는 종류. 나머지는 별칭을 눌러 고를 때 나온다 */
const COMMON_TYPES = [
  'EPITHET',
  'POSTHUMOUS_NAME',
  'TEMPLE_NAME',
  'COURTESY_NAME',
  'ART_NAME',
]

/** 또 어떻게 불렸는지 — 종류를 고르고 적으면 바로 쌓인다 */
export function AliasSection({
  aliases,
  pending,
  onPending,
  onAdd,
  onChange,
}: {
  aliases: NicknameDraft[]
  /** 아직 더하지 않은 글 — 그대로 저장을 눌러도 잃지 않게 화면이 들고 있는다 */
  pending: { nickname: string; type: string }
  onPending: (next: { nickname: string; type: string }) => void
  onAdd: () => void
  onChange: (next: NicknameDraft[]) => void
}) {
  const { colors } = useTheme()
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const editing = editIndex === null ? undefined : aliases[editIndex]

  const patchEditing = (partial: Partial<NicknameDraft>) =>
    onChange(
      aliases.map((alias, aliasIndex) =>
        aliasIndex === editIndex ? { ...alias, ...partial } : alias,
      ),
    )
  const removeAt = (index: number) =>
    onChange(aliases.filter((_, aliasIndex) => aliasIndex !== index))

  return (
    <DetailSection
      icon="chatbubble-ellipses-outline"
      title="또 이렇게 불렸어요"
      count={aliases.length}
    >
      {aliases.length > 0 ? (
        <View>
          {aliases.map((alias, aliasIndex) => (
            <View
              key={`${aliasIndex}-${alias.type}`}
              style={[
                styles.row,
                aliasIndex > 0 && {
                  borderTopWidth: 1,
                  borderTopColor: colors.border.hairline,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${alias.nickname} 고치기`}
                onPress={() => setEditIndex(aliasIndex)}
                style={styles.body}
              >
                <View style={styles.nameLine}>
                  <Text
                    style={[
                      Typography.titleMd,
                      styles.shrink,
                      { color: colors.text.primary },
                    ]}
                  >
                    {alias.nickname}
                  </Text>
                  <Text
                    style={[Typography.bodySm, { color: colors.text.muted }]}
                  >
                    {alias.type
                      ? (NICKNAME_TYPE_LABELS[alias.type] ?? alias.type)
                      : '종류 고르기'}
                  </Text>
                </View>
                {alias.reason ? (
                  <Text
                    numberOfLines={2}
                    style={[Typography.bodySm, { color: colors.text.secondary }]}
                  >
                    {alias.reason}
                  </Text>
                ) : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${alias.nickname} 빼기`}
                hitSlop={10}
                onPress={() => removeAt(aliasIndex)}
              >
                <Ionicons name="close" size={18} color={colors.text.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <AddTextRow
        label="별칭"
        placeholder={
          pending.type === 'EPITHET'
            ? '예: 사자심왕'
            : `${NICKNAME_TYPE_LABELS[pending.type]} 적기`
        }
        value={pending.nickname}
        onChangeText={(nickname) => onPending({ ...pending, nickname })}
        onAdd={onAdd}
      />
      <View style={styles.chips}>
        {COMMON_TYPES.map((typeKey) => (
          <ChoiceChip
            key={typeKey}
            label={NICKNAME_TYPE_LABELS[typeKey]}
            selected={pending.type === typeKey}
            onPress={() => onPending({ ...pending, type: typeKey })}
          />
        ))}
      </View>

      <BottomSheet
        visible={Boolean(editing)}
        title={editing?.nickname || '별칭'}
        onClose={() => setEditIndex(null)}
        footer={<SheetButton label="완료" onPress={() => setEditIndex(null)} />}
      >
        {editing ? (
          <>
            <View>
              <LineField
                first
                label="이름"
                value={editing.nickname}
                onChangeText={(nickname) => patchEditing({ nickname })}
              />
              <LineField
                label="왜 이렇게 불렸나요"
                value={editing.reason}
                onChangeText={(reason) => patchEditing({ reason })}
                maxLength={300}
                placeholder="예: 철혈 연설에서 나온 이름"
              />
            </View>
            <View style={styles.chips}>
              {Object.entries(NICKNAME_TYPE_LABELS).map(([typeKey, label]) => (
                <ChoiceChip
                  key={typeKey}
                  label={label}
                  selected={editing.type === typeKey}
                  onPress={() => patchEditing({ type: typeKey })}
                />
              ))}
            </View>
          </>
        ) : null}
      </BottomSheet>
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  body: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  shrink: { flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
