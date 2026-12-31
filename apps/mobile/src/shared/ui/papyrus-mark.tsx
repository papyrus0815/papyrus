import React from 'react'
import { Animated, StyleSheet, View } from 'react-native'
import { BrandMark } from '@/src/shared/theme/tokens'

/** 1024 칸 위에 그린 좌표 — scripts/make-icons.mjs의 아이콘과 같은 값 */
const ART = 1024
const ROLL_OPEN = 254
const ROLL_CLOSED = 70

/** happy 웃음 · worried 놀라 되묻기 · sorry 시무룩 · bye 눈 감고 인사 */
export type MarkMood = 'happy' | 'worried' | 'sorry' | 'bye'

/**
 * 앱 로고 — 웃는 두루마리. 바탕은 쓰는 쪽이 칠한다.
 * `open`(0 말림 → 1 펼침)과 `face`(0 → 1)를 주면 시작 화면처럼 움직인다.
 */
export function PapyrusMark({
  size,
  open,
  face,
  blink,
  look,
  mood = 'happy',
  line,
}: {
  size: number
  open?: Animated.Value
  face?: Animated.Value
  /** 눈을 뜬 정도 1 → 감음 0.1 */
  blink?: Animated.Value
  /** 눈길 — x·y 모두 -1(왼쪽·위) ~ 1(오른쪽·아래) */
  look?: Animated.ValueXY
  mood?: MarkMood
  /** 색을 걷고 이 색의 선으로만 그린다 — 흰 바탕용 */
  line?: { ink: string; cheek: string }
}) {
  const unit = size / ART
  const ink = line?.ink ?? BrandMark.ink
  const outline = line ? { borderWidth: 22 * unit, borderColor: line.ink } : null
  const box = (left: number, top: number, width: number, height: number) => ({
    position: 'absolute' as const,
    left: left * unit,
    top: top * unit,
    width: width * unit,
    height: height * unit,
  })
  const spread = (direction: 1 | -1) =>
    open
      ? open.interpolate({
          inputRange: [0, 1],
          outputRange: [
            direction * ROLL_CLOSED * unit,
            direction * ROLL_OPEN * unit,
          ],
        })
      : direction * ROLL_OPEN * unit
  const sheetScale = open
    ? open.interpolate({
        inputRange: [0, 1],
        outputRange: [ROLL_CLOSED / ROLL_OPEN, 1],
      })
    : 1

  const eye = (left: number) => (
    <Animated.View
      style={[
        box(left, 457, 62, 62),
        {
          borderRadius: 31 * unit,
          backgroundColor: ink,
          transform: [
            { translateX: look ? Animated.multiply(look.x, 20 * unit) : 0 },
            { translateY: look ? Animated.multiply(look.y, 14 * unit) : 0 },
            { scaleY: blink ?? (mood === 'bye' ? 0.2 : 1) },
          ],
        },
      ]}
    />
  )
  const cheek = (left: number) => (
    <View
      style={[
        box(left, 532, 60, 60),
        { borderRadius: 30 * unit, backgroundColor: line?.cheek ?? BrandMark.cheek },
      ]}
    />
  )
  const roll = (direction: 1 | -1) => (
    <Animated.View
      style={[
        box(202, ART / 2 - 62, 620, 124),
        {
          borderRadius: 62 * unit,
          backgroundColor: BrandMark.roll,
          ...outline,
          transform: [{ translateY: spread(direction) }],
        },
      ]}
    />
  )

  const isFrown = mood === 'sorry'
  const mouth =
    mood === 'worried' ? (
      <View
        style={[
          box(484, 562, 56, 62),
          { borderRadius: 28 * unit, backgroundColor: ink },
        ]}
      />
    ) : (
      // 고리의 아래쪽 반은 웃는 입, 위쪽 반은 시무룩한 입
      <View style={[box(450, isFrown ? 560 : 548, 124, 66), styles.clip]}>
        <View
          style={{
            width: 124 * unit,
            height: 124 * unit,
            marginTop: isFrown ? 0 : -62 * unit,
            borderRadius: 62 * unit,
            borderWidth: 24 * unit,
            borderColor: ink,
          }}
        />
      </View>
    )

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      <Animated.View
        style={[
          box(292, ART / 2 - ROLL_OPEN, 440, ROLL_OPEN * 2),
          {
            backgroundColor: line ? BrandMark.roll : BrandMark.sheet,
            ...outline,
            transform: [{ scaleY: sheetScale }],
          },
        ]}
      />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: face ?? 1 }]}>
        {eye(395)}
        {eye(567)}
        {cheek(332)}
        {cheek(632)}
        {mouth}
      </Animated.View>
      {roll(-1)}
      {roll(1)}
    </View>
  )
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } })
