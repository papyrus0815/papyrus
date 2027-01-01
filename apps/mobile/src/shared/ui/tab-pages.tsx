import React, { useEffect, useRef, useState } from 'react'
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { haptics } from '@/src/shared/lib/haptics'
import { Space } from '@/src/shared/theme/tokens'
import { planSettle, shouldTurn } from './tab-pages.lib'

/** 이만큼 옆으로 가야 넘기는 손짓으로 본다 — 위아래로 훑는 손짓과 헷갈리지 않게 */
const START_DISTANCE = 18
/** 화면 가장자리에서 시작한 손짓은 휴대폰의 뒤로 가기에 맡긴다 */
const EDGE = 24

/**
 * 탭 내용 — 옆으로 밀면 옆 탭이 손가락을 따라 들어온다.
 * 보이는 탭 하나만 그려 두고, 미는 동안에만 옆 탭을 곁에 그린다.
 */
export function TabPages<Key extends string>({
  tabKeys,
  active,
  onSelect,
  onAim,
  hiddenAbove,
  children,
}: {
  tabKeys: readonly Key[]
  active: Key
  /** 옆 탭이 자리를 잡은 뒤 */
  onSelect: (key: Key) => void
  /** 손을 놓아 넘어가기로 정해진 때 — 탭 표시는 화면보다 늦지 않게 먼저 옮긴다 */
  onAim: (key: Key) => void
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
  /** 미끄러지는 중이면 그 움직임을 곧바로 끝내는 함수 */
  const finishRef = useRef<(() => void) | null>(null)
  const draggingRef = useRef(false)

  // 연달아 밀면 다시 그려지기 전에 다음 손짓이 온다 — 손짓은 늘 이 값을 본다
  const placeRef = useRef({ index: tabKeys.indexOf(active), rest: 0 })
  const activeIndex = tabKeys.indexOf(active)
  useEffect(() => {
    placeRef.current.index = activeIndex
  }, [activeIndex])

  const settle = (toValue: number, remaining: number, velocity: number, onDone: () => void) => {
    let isDone = false
    const finish = () => {
      if (isDone) return
      isDone = true
      finishRef.current = null
      onDone()
    }
    finishRef.current = () => {
      shift.stopAnimation()
      shift.setValue(toValue)
      finish()
    }
    Animated.timing(shift, {
      toValue,
      ...planSettle(remaining, velocity, width),
      useNativeDriver: true,
    }).start(finish)
  }

  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-START_DISTANCE, START_DISTANCE])
    .failOffsetY([-12, 12])
    .hitSlop({ left: -EDGE, right: -EDGE })
    .onStart(() => {
      // 아직 미끄러지는 중이면 기다리게 하지 않고 이어서 넘긴다
      finishRef.current?.()
      draggingRef.current = true
    })
    .onUpdate(({ translationX }) => {
      if (!draggingRef.current) return
      const { index, rest: restNow } = placeRef.current
      const side = translationX < 0 ? 1 : -1
      const key = tabKeys[index + side]
      if (key && peek?.key !== key) {
        setPeek({ key, side, top: Math.max(0, hiddenAbove()) })
      }
      // 더 넘길 탭이 없으면 조금만 끌려온다
      shift.setValue(restNow + (key ? translationX : translationX * 0.15))
    })
    .onFinalize(({ translationX, velocityX }) => {
      if (!draggingRef.current) return
      draggingRef.current = false
      const { index, rest: restNow } = placeRef.current
      const side = translationX < 0 ? 1 : -1
      const key = tabKeys[index + side]
      if (!key || !shouldTurn(translationX, velocityX, width)) {
        const pulled = key ? translationX : translationX * 0.15
        settle(restNow, -pulled, velocityX, () => setPeek(null))
        return
      }
      const nextRest = restNow - side * width
      haptics.selection()
      onAim(key)
      settle(nextRest, -side * width - translationX, velocityX, () => {
        placeRef.current = { index: index + side, rest: nextRest }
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
