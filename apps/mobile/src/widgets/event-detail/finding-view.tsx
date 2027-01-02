import React, { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'

/** 오래 걸리는 찾기를 기다리는 화면 — 얼마나 지났는지 알려 준다 */
export function FindingView({ existingCount }: { existingCount: number }) {
  const { colors } = useTheme()
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const startedAt = Date.now()
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000,
    )
    return () => clearInterval(timer)
  }, [])

  const hint =
    seconds < 15
      ? existingCount > 0
        ? `이미 담긴 ${existingCount}건은 빼고 찾아요`
        : '중요한 일부터 차례대로 모아요'
      : seconds < 60
        ? '요즘까지 이어진 일은 인터넷도 살펴봐서 1~2분 걸려요'
        : '거의 다 왔어요. 조금만 더 기다려 주세요'

  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.brand.primary} />
      <Text style={[Typography.titleLg, styles.title, { color: colors.text.primary }]}>
        아직 없는 사건을 찾고 있어요
      </Text>
      <Text
        accessibilityLiveRegion="polite"
        style={[Typography.bodyMd, styles.hint, { color: colors.text.secondary }]}
      >
        {keepWords(hint)}
      </Text>
      <Text style={[Typography.bodySm, styles.time, { color: colors.text.muted }]}>
        {seconds > 0 ? `${seconds}초` : ' '}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Space.xl,
    paddingBottom: 60,
  },
  title: { marginTop: 24 },
  // 말이 바뀌어도 아래가 흔들리지 않게 두 줄 자리를 잡아 둔다
  hint: { minHeight: 46, marginTop: 6, textAlign: 'center' },
  time: { fontVariant: ['tabular-nums'] },
})
