import React from 'react'
import { Animated, StyleSheet, View } from 'react-native'
import { BrandMark } from '@/src/shared/theme/tokens'

/** 1024 칸 위에 그린 좌표 — scripts/make-icons.mjs의 아이콘과 같은 값 */
const ART = 1024
const ROLL_OPEN = 246
const ROLL_CLOSED = 80
const ROLL_RADIUS = 78
/** 막 펼쳐 든 것처럼 살짝 기울인다 */
const TILT = '-8deg'

/** happy 웃음 · worried 놀라 되묻기 · sorry 시무룩 · bye 눈 감고 인사 */
export type MarkMood = 'happy' | 'worried' | 'sorry' | 'bye'

/**
 * 앱 로고 — 비스듬히 펼쳐 든 웃는 두루마리. 바탕은 쓰는 쪽이 칠한다.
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
  // 겹친 단면의 테두리가 두루마리 테두리와 포개지게 한다
  const edge = outline?.borderWidth ?? 0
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
        box(left, 453, 62, 74),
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
        box(left, 533, 58, 58),
        { borderRadius: 29 * unit, backgroundColor: line?.cheek ?? BrandMark.cheek },
      ]}
    />
  )
  // 위는 오른쪽, 아래는 왼쪽 끝에 말린 단면이 보인다
  const roll = (direction: 1 | -1) => (
    <Animated.View
      style={[
        box(direction === -1 ? 224 : 244, ART / 2 - ROLL_RADIUS, 556, ROLL_RADIUS * 2),
        {
          borderRadius: ROLL_RADIUS * unit,
          backgroundColor: BrandMark.roll,
          ...outline,
          transform: [{ translateY: spread(direction) }],
        },
      ]}
    >
      <View
        style={[
          styles.rollEnd,
          direction === -1 ? { right: -edge } : { left: -edge },
          {
            top: -edge,
            width: ROLL_RADIUS * 2 * unit,
            height: ROLL_RADIUS * 2 * unit,
            borderRadius: ROLL_RADIUS * unit,
            backgroundColor: line ? BrandMark.roll : BrandMark.fold,
            ...outline,
          },
        ]}
      >
        <View
          style={{
            width: 62 * unit,
            height: 62 * unit,
            borderRadius: 31 * unit,
            backgroundColor: ink,
          }}
        />
      </View>
    </Animated.View>
  )

  const isFrown = mood === 'sorry'
  const mouth =
    mood === 'worried' ? (
      <View
        style={[
          box(484, 552, 56, 62),
          { borderRadius: 28 * unit, backgroundColor: ink },
        ]}
      />
    ) : (
      // 고리의 아래쪽 반은 웃는 입, 위쪽 반은 시무룩한 입
      <View style={[box(459, isFrown ? 552 : 541, 106, 57), styles.clip]}>
        <View
          style={{
            width: 106 * unit,
            height: 106 * unit,
            marginTop: isFrown ? 0 : -49 * unit,
            borderRadius: 53 * unit,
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
      style={{ width: size, height: size, transform: [{ rotate: TILT }] }}
    >
      <Animated.View
        style={[
          box(300, ART / 2 - ROLL_OPEN, 424, ROLL_OPEN * 2),
          {
            backgroundColor: line ? BrandMark.roll : BrandMark.sheet,
            ...outline,
            transform: [{ scaleY: sheetScale }],
          },
        ]}
      />
      {line ? null : (
        // 위쪽 말린 자리가 종이에 드리우는 그늘
        <Animated.View
          style={[
            box(300, ART / 2, 424, ROLL_RADIUS + 26),
            {
              backgroundColor: BrandMark.fold,
              transform: [{ translateY: spread(-1) }],
            },
          ]}
        />
      )}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: face ?? 1 }]}>
        {eye(397)}
        {eye(565)}
        {cheek(333)}
        {cheek(633)}
        {mouth}
      </Animated.View>
      {roll(-1)}
      {roll(1)}
    </View>
  )
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  rollEnd: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
})
