import React, { useState } from 'react'
import type { ScrollViewProps } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'

/**
 * 옆으로 미는 탭 안에 놓인 가로 목록 — 넘칠 때는 목록이 움직이고, 다 보일 때는 탭이 넘어간다.
 * 기본 ScrollView를 쓰면 탭 넘기기가 손짓을 가로챈다.
 */
export function SideScroll({
  children,
  contentContainerStyle,
}: Pick<ScrollViewProps, 'children' | 'contentContainerStyle'>) {
  const [frameWidth, setFrameWidth] = useState(0)
  const [contentWidth, setContentWidth] = useState(0)
  return (
    <ScrollView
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
