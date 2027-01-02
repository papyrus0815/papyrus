import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

export interface FormStepItem<StepKey extends string> {
  key: StepKey
  label: string
}

/** 걸음마다 맨 위에서 무엇을 적을지 묻는 말 */
export function StepQuestion({ children }: { children: string }) {
  const { colors } = useTheme()
  return (
    <Text
      accessibilityRole="header"
      style={[Typography.titleXl, { color: colors.text.primary }]}
    >
      {children}
    </Text>
  )
}

/** 닫기 · 가운데 단계 · AI — 양옆 폭이 같아 단계가 늘 한가운데에 있다 */
export function FormStepHeader<StepKey extends string>({
  steps,
  step,
  aiLoading,
  onStep,
  onClose,
  onOpenAi,
}: {
  steps: readonly FormStepItem<StepKey>[]
  step: StepKey
  aiLoading: boolean
  onStep: (next: StepKey) => void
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
        {steps.map((item) => {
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
                active && { backgroundColor: colors.bg.picked },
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
