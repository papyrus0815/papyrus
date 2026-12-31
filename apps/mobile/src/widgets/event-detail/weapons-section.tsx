import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { SideWeapon } from '@/src/shared/api/event-extras.types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import type { SideMembers } from './participants.lib'
import { WeaponMark } from './weapon-mark'
import { formatWeaponCount, getWeaponCategoryLabel } from './weapons.lib'

/** 쓰인 병기 — 진영마다 무엇을 얼마나 끌고 왔나 */
export function WeaponsSection({
  sideMembers,
  weapons,
  onAdd,
  onEdit,
}: {
  sideMembers: readonly SideMembers[]
  weapons: Record<string, SideWeapon[]>
  onAdd: () => void
  onEdit: (weapon: SideWeapon) => void
}) {
  const { colors } = useTheme()
  const armed = sideMembers.flatMap((members) => {
    const rows = weapons[members.side.id] ?? []
    return rows.length > 0 ? [{ members, rows }] : []
  })
  const divider = { borderTopColor: colors.border.hairline }
  return (
    <DetailSection
      icon="construct-outline"
      title="쓰인 병기"
      count={armed.reduce((total, side) => total + side.rows.length, 0)}
      rightAction={<SectionAddButton label="병기 추가" onPress={onAdd} />}
    >
      {armed.map(({ members, rows }, sideIndex) => (
        <View
          key={members.side.id}
          style={sideIndex > 0 ? [styles.divided, divider] : null}
        >
          <View style={styles.sideHead}>
            <View style={[styles.dot, { backgroundColor: members.color }]} />
            <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
              {members.side.name}
            </Text>
          </View>
          {rows.map((weapon) => {
            const detail = [
              weapon.role ?? getWeaponCategoryLabel(weapon.kind, weapon.categoryLabel),
              weapon.deployedUnitName,
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <Pressable
                key={weapon.id}
                accessibilityRole="button"
                accessibilityHint="눌러서 고칩니다"
                onPress={() => {
                  haptics.selection()
                  onEdit(weapon)
                }}
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
              >
                <WeaponMark kind={weapon.kind} />
                <View style={styles.body}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(weapon.name)}
                  </Text>
                  {detail ? (
                    <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                      {keepWords(detail)}
                    </Text>
                  ) : null}
                  {weapon.note ? (
                    <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                      {keepWords(weapon.note)}
                    </Text>
                  ) : null}
                </View>
                {weapon.quantity !== null || weapon.lost ? (
                  <View style={styles.counts}>
                    {weapon.quantity !== null ? (
                      <Text style={[styles.quantity, { color: colors.text.primary }]}>
                        {formatWeaponCount(weapon.kind, weapon.quantity)}
                      </Text>
                    ) : null}
                    {weapon.lost ? (
                      <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                        손실 {weapon.lost.toLocaleString('ko-KR')}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      ))}
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  divided: { borderTopWidth: 1, paddingTop: 12 },
  sideHead: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 4 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  body: { flex: 1, gap: 1 },
  counts: { alignItems: 'flex-end' },
  quantity: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
})
