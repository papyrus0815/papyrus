import React from 'react'
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DialogHost } from '@/src/shared/ui/dialog'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

/** 아래에서 올라오는 창 — 제목·닫기는 고정, 안쪽만 스크롤 */
export function BottomSheet({
  visible,
  title,
  leading,
  closable = true,
  onClose,
  footer,
  children,
}: {
  visible: boolean
  title: string
  leading?: React.ReactNode
  /** 끝나기 전에 닫으면 안 되는 일을 하는 중이면 false */
  closable?: boolean
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const close = closable ? onClose : undefined
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => close?.()}
    >
      <DialogHost />
      <KeyboardRoom>
        <Pressable
          accessible={false}
          style={[styles.backdrop, { backgroundColor: colors.bg.overlay }]}
          onPress={close}
        >
          <Pressable
            accessible={false}
            onPress={(pressEvent) => pressEvent.stopPropagation()}
            style={[
              styles.sheet,
              {
                backgroundColor: colors.bg.elevated,
                paddingBottom: Math.max(insets.bottom, 12) + 4,
              },
            ]}
          >
            <View style={styles.header}>
              {leading}
              <Text
                numberOfLines={2}
                style={[
                  Typography.titleLg,
                  styles.title,
                  { color: colors.text.primary },
                ]}
              >
                {title}
              </Text>
              {closable ? (
                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="창 닫기"
                >
                  <Ionicons name="close" size={22} color={colors.text.muted} />
                </Pressable>
              ) : null}
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}
            >
              {children}
            </ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Pressable>
        </Pressable>
      </KeyboardRoom>
    </Modal>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Space.xl,
    paddingTop: 18,
    paddingBottom: 12,
  },
  title: { flex: 1, fontWeight: '700' },
  body: {
    paddingHorizontal: Space.xl,
    paddingBottom: 12,
    gap: 18,
  },
  footer: {
    paddingHorizontal: Space.xl,
    paddingTop: 10,
  },
})
