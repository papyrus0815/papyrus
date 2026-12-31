import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space } from '@/src/shared/theme/tokens'

export type FormStep = 'domain' | 'basic' | 'participants' | 'story'

export const FORM_STEPS: { key: FormStep; label: string }[] = [
  { key: 'domain', label: '분야' },
  { key: 'basic', label: '기본' },
  { key: 'participants', label: '참여' },
  { key: 'story', label: '이야기' },
]

/** 닫기 · 가운데 단계 · AI — 양옆 폭이 같아 단계가 늘 한가운데에 있다 */
export function FormStepHeader({
  step,
  aiLoading,
  onStep,
  onClose,
  onOpenAi,
}: {
  step: FormStep
  aiLoading: boolean
  onStep: (next: FormStep) => void
  onClose: () => void
  onOpenAi: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={onClose}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="닫기"
        style={styles.sideButton}
      >
        <Ionicons name="close" size={24} color={colors.text.primary} />
      </Pressable>
      <View style={[styles.steps, { backgroundColor: colors.bg.subtle }]}>
        {FORM_STEPS.map((item) => {
          const active = item.key === step
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                haptics.selection()
                onStep(item.key)
              }}
              style={[
                styles.step,
                active && { backgroundColor: colors.bg.elevated },
              ]}
            >
              <Text
                style={[
                  styles.stepText,
                  { color: active ? colors.text.primary : colors.text.muted },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <Pressable
        onPress={onOpenAi}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="AI로 채우기"
        style={[styles.sideButton, styles.aiButton]}
      >
        <View style={[styles.aiCircle, { backgroundColor: colors.brand.primarySoft }]}>
          {aiLoading ? (
            <ActivityIndicator size="small" color={colors.brand.primary} />
          ) : (
            <Ionicons name="sparkles" size={17} color={colors.brand.primary} />
          )}
        </View>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 56,
    paddingHorizontal: Space.md,
  },
  sideButton: { width: 40, height: 40, justifyContent: 'center' },
  aiButton: { alignItems: 'flex-end' },
  aiCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  steps: { flexDirection: 'row', padding: 3, borderRadius: Radii.pill },
  step: {
    width: 56,
    height: 32,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 13, fontWeight: '700' },
})
