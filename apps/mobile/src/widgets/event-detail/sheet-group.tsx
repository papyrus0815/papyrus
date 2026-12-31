import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'

/** 아래 창에서 물음 하나와 고를 알약들 */
export function SheetGroup({
  label,
  hint,
  children,
}: {
  label: string
  /** 고른 것이 무슨 뜻인지 */
  hint?: string | null
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.group}>
      <Text style={[Typography.titleSm, { color: colors.text.muted }]}>{label}</Text>
      <View style={styles.chips}>{children}</View>
      {hint ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords(hint)}
        </Text>
      ) : null}
    </View>
  )
}

/** 무엇에 대해 적는 중인지 — 창 맨 위의 그림과 이름 */
export function SheetSubject({
  mark,
  title,
  detail,
}: {
  mark: React.ReactNode
  title: string
  detail?: string | null
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.subject}>
      {mark}
      <View style={styles.flex}>
        <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
          {keepWords(title)}
        </Text>
        {detail ? (
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords(detail)}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 1 },
  group: { gap: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  subject: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
