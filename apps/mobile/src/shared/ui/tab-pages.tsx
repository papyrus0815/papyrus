import React, { useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Space } from '@/src/shared/theme/tokens'

/** 이만큼 옆으로 가야 넘기는 손짓으로 본다 — 위아래로 훑는 손짓과 헷갈리지 않게 */
const START_DISTANCE = 18
/** 화면 가장자리에서 시작한 손짓은 휴대폰의 뒤로 가기에 맡긴다 */
const EDGE = 24
const TURN_RATIO = 0.3
const TURN_VELOCITY = 500

/**
 * 탭 내용 — 옆으로 밀면 옆 탭이 손가락을 따라 들어온다.
 * 보이는 탭 하나만 그려 두고, 미는 동안에만 옆 탭을 곁에 그린다.
 */
export function TabPages<Key extends string>({
  tabKeys,
  active,
  onSelect,
  hiddenAbove,
  children,
}: {
  tabKeys: readonly Key[]
  active: Key
  onSelect: (key: Key) => void
  /** 내용이 머리 위로 얼마나 올라가 있는지 — 옆 탭은 그만큼 내려서 첫 줄부터 보인다 */
  hiddenAbove: () => number
  children: (shown: Key) => React.ReactNode
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions()
  const [width, setWidth] = useState(windowWidth)
  const [shift] = useState(() => new Animated.Value(0))
  /**
   * 멈춰 있을 때의 shift 값. 넘긴 뒤 0으로 되돌리지 않고 자리 계산에 반영해야
   * 값이 바뀌는 때와 화면이 그려지는 때가 어긋나 깜빡이는 일이 없다.
   */
  const [rest, setRest] = useState(0)
  const [peek, setPeek] = useState<{ key: Key; side: 1 | -1; top: number } | null>(null)
  const settlingRef = useRef(false)
  const draggingRef = useRef(false)

  const activeIndex = tabKeys.indexOf(active)

  const settle = (toValue: number, onDone: () => void) => {
    settlingRef.current = true
    Animated.timing(shift, {
      toValue,
      duration: 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      settlingRef.current = false
      onDone()
    })
  }

  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-START_DISTANCE, START_DISTANCE])
    .failOffsetY([-12, 12])
    .hitSlop({ left: -EDGE, right: -EDGE })
    .onStart(() => {
      draggingRef.current = !settlingRef.current
    })
    .onUpdate(({ translationX }) => {
      if (!draggingRef.current) return
      const side = translationX < 0 ? 1 : -1
      const key = tabKeys[activeIndex + side]
      if (key && peek?.key !== key) {
        setPeek({ key, side, top: Math.max(0, hiddenAbove()) })
      }
      // 더 넘길 탭이 없으면 조금만 끌려온다
      shift.setValue(rest + (key ? translationX : translationX * 0.15))
    })
    .onFinalize(({ translationX, velocityX }) => {
      if (!draggingRef.current) return
      draggingRef.current = false
      const side = translationX < 0 ? 1 : -1
      const key = tabKeys[activeIndex + side]
      const isFarEnough =
        Math.abs(translationX) > width * TURN_RATIO ||
        // 되돌리며 놓은 것은 넘기지 않는다
        (Math.abs(velocityX) > TURN_VELOCITY && velocityX * translationX > 0)
      if (!key || !isFarEnough) {
        settle(rest, () => setPeek(null))
        return
      }
      const nextRest = rest - side * width
      settle(nextRest, () => {
        setRest(nextRest)
        setPeek(null)
        onSelect(key)
      })
    })

  const pages = [
    { key: active, side: 0, top: 0 },
    ...(peek && peek.key !== active ? [peek] : []),
  ]
  // 옆 탭이 더 길어도 미는 동안 아래가 잘려 보이지 않게 한 화면만큼 자리를 둔다
  const minHeight = Math.max(windowHeight - 200, peek ? peek.top + windowHeight : 0)
  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View
        collapsable={false}
        style={[styles.frame, { minHeight }]}
        onLayout={(layoutEvent) => setWidth(layoutEvent.nativeEvent.layout.width)}
      >
        {pages.map((page) => (
          <Animated.View
            key={page.key}
            style={[
              styles.page,
              page.side !== 0 && [styles.beside, { top: page.top, width }],
              { left: page.side * width - rest, transform: [{ translateX: shift }] },
            ]}
          >
            {children(page.key)}
          </Animated.View>
        ))}
      </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  page: { paddingHorizontal: Space.lg, paddingTop: 14, gap: 12 },
  beside: { position: 'absolute' },
})
