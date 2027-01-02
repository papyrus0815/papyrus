import React, { useEffect, useRef, useState } from 'react'
import type { ScrollViewProps } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'

/**
 * 옆으로 미는 탭 안에 놓인 가로 목록 — 넘칠 때는 목록이 움직이고, 다 보일 때는 탭이 넘어간다.
 * 기본 ScrollView를 쓰면 탭 넘기기가 손짓을 가로챈다.
 */
export function SideScroll({
  children,
  contentContainerStyle,
  centerOn,
}: Pick<ScrollViewProps, 'children' | 'contentContainerStyle'> & {
  /** 처음 열 때 화면 가운데에 둘 자리(목록 왼쪽 끝부터의 거리) */
  centerOn?: number
}) {
  const scrollRef = useRef<ScrollView>(null)
  const [frameWidth, setFrameWidth] = useState(0)
  const [contentWidth, setContentWidth] = useState(0)
  const overflow = contentWidth - frameWidth
  useEffect(() => {
    if (centerOn === undefined || frameWidth === 0 || overflow <= 1) return
    const left = Math.min(Math.max(centerOn - frameWidth / 2, 0), overflow)
    scrollRef.current?.scrollTo({ x: left, animated: false })
  }, [centerOn, frameWidth, overflow])
  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      scrollEnabled={contentWidth > frameWidth + 1}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={contentContainerStyle}
      onLayout={(layoutEvent) => setFrameWidth(layoutEvent.nativeEvent.layout.width)}
      onContentSizeChange={(nextWidth) => setContentWidth(nextWidth)}
    >
      {children}
    </ScrollView>
  )
}
