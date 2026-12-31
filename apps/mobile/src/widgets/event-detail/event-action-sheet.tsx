import React from 'react'
import { Modal, Pressable, StyleSheet, Text } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export interface EventAction {
  key: string
  label: string
  icon: keyof typeof Ionicons.glyphMap
  danger?: boolean
  onPress: () => void
}

/** 사건에 할 수 있는 일을 모아 둔 아래 창 */
export function EventActionSheet({
  visible,
  title,
  actions,
  onClose,
}: {
  visible: boolean
  title: string
  actions: EventAction[]
  onClose: () => void
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        accessible={false}
        style={[styles.backdrop, { backgroundColor: colors.bg.overlay }]}
        onPress={onClose}
      >
        <Pressable
          accessible={false}
          onPress={(pressEvent) => pressEvent.stopPropagation()}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bg.elevated,
              paddingBottom: Math.max(insets.bottom, 12) + 6,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[Typography.caption, styles.title, { color: colors.text.muted }]}
          >
            {title}
          </Text>
          {actions.map((action) => {
            const tint = action.danger ? colors.status.danger : colors.text.primary
            return (
              <Pressable
                key={action.key}
                accessibilityRole="button"
                onPress={() => {
                  haptics.selection()
                  onClose()
                  // 아래 창이 닫힌 뒤에 다음 창을 연다 (iOS는 창 두 개를 동시에 띄우지 못함)
                  setTimeout(action.onPress, 320)
                }}
                style={({ pressed }) => [
                  styles.row,
                  pressed && { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Ionicons name={action.icon} size={20} color={tint} />
                <Text style={[styles.rowLabel, { color: tint }]}>
                  {action.label}
                </Text>
              </Pressable>
            )
          })}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    paddingTop: 18,
    paddingHorizontal: Space.sm,
  },
  title: {
    paddingHorizontal: Space.md,
    paddingBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    height: 52,
    paddingHorizontal: Space.md,
    borderRadius: Radii.md,
  },
  rowLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
})
