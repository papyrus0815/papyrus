import React from 'react'
import Svg, { Path } from 'react-native-svg'
import { BrandMark } from '@/src/shared/theme/tokens'

/** 1024 칸 위의 한 획 — scripts/make-icons.mjs의 아이콘과 같은 값 */
const STROKE = 'M306 812 V254 H552 A184 184 0 0 1 552 622 A106 106 0 0 1 552 410'
const STROKE_WIDTH = 104

/** 앱 로고 — 파피루스 한 장이 끝에서 말려 들며 P가 된다. 바탕은 쓰는 쪽이 칠한다 */
export function PapyrusMark({
  size,
  color = BrandMark.ink,
}: {
  size: number
  color?: string
}) {
  return (
    <Svg
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
    >
      <Path d={STROKE} fill="none" stroke={color} strokeWidth={STROKE_WIDTH} />
    </Svg>
  )
}
