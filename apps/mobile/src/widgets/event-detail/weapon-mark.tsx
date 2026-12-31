import React from 'react'
import { StyleSheet, View } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import type { WeaponKind } from '@/src/shared/api/event-extras.types'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { WEAPON_KINDS } from './weapons.lib'

/** 전차·비행기·배·총 — 이름을 몰라도 무엇인지 보이는 그림 */
export function WeaponMark({ kind, size = 36 }: { kind: WeaponKind; size?: number }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.bg.subtle,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={WEAPON_KINDS[kind].icon}
        size={size * 0.56}
        color={colors.text.secondary}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
})
