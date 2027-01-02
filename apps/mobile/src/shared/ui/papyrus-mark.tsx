import React from 'react'
import Svg, { Path } from 'react-native-svg'
import { BrandMark } from '@/src/shared/theme/tokens'

/** 1024 칸 위의 세 가닥 — scripts/make-icons.mjs의 아이콘과 같은 값 */
const STRANDS = [
  'M284 836V200H536A240 240 0 0 1 536 680H524V626H536A186 186 0 0 0 536 254H338V782Z',
  'M364 756V280H536A160 160 0 0 1 536 600H524V546H536A106 106 0 0 0 536 334H418V702Z',
  'M444 676V360H536A80 80 0 0 1 536 520H524V466H536A26 26 0 0 0 536 414H498V622Z',
].join('')

/** 앱 로고 — 파피루스 결 세 가닥이 나란히 돌아 P가 되고, 끝은 갈대 펜촉처럼 비스듬하다. 바탕은 쓰는 쪽이 칠한다 */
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
      <Path d={STRANDS} fill={color} />
    </Svg>
  )
}
