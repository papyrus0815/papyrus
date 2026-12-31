import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space } from '@/src/shared/theme/tokens'
import { SheetButton } from './form-fields'

/** 등록 화면 맨 아래 — 이전 · 다음, 마지막엔 등록. 넘길 단계가 없으면 저장만 둔다 */
export function FormStepFooter({
  onPrevious,
  onNext,
  submitLabel,
  saving,
  onSubmit,
}: {
  onPrevious?: () => void
  onNext?: () => void
  submitLabel: string
  saving: boolean
  onSubmit: () => void
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.footer,
        {
          backgroundColor: colors.bg.elevated,
          borderTopColor: colors.border.default,
        },
      ]}
    >
      {onPrevious ? (
        <View style={styles.side}>
          <SheetButton tone="quiet" label="이전" onPress={onPrevious} />
        </View>
      ) : null}
      <View style={styles.main}>
        {onNext ? (
          <SheetButton label="다음" onPress={onNext} />
        ) : (
          <SheetButton label={submitLabel} loading={saving} onPress={onSubmit} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: Space.lg,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  side: { flex: 1 },
  main: { flex: 2 },
})
