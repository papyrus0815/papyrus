import styled from 'styled-components'
import {
  DESCENDANT_GAP,
  GP_PAIR_GAP,
  GP_PAIR_W,
  NODE_H,
  NODE_W,
  SPOUSE_JOIN_W,
  SPOUSE_STACK_GAP,
} from './constants'
import {
  childGroupCenters,
  childrenRowWidth,
  childrenTrunkX,
  type ChildLayout,
} from './geometry'

/**
 * ForkSvg: preserveAspectRatio="none" + vectorEffect="non-scaling-stroke"
 * → SVG가 컨테이너를 꽉 채우면서 선 위치가 viewBox 비율 그대로 유지됨
 */
export const ForkSvg = styled.svg`
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
`

/**
 * 부모 둘 → 두 선이 위에서 내려와 합쳐진 뒤 아래로 수직 하강.
 * preserveAspectRatio="none" + vectorEffect="non-scaling-stroke" 로
 * 컨테이너 전체를 꽉 채우면서 선 두께는 유지.
 */
export function ForkFromTwoParents() {
  return (
    <ForkSvg
      viewBox="0 0 400 52"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
    >
      <title>부모 두 분에서 이어지는 혈연선</title>
      <path
        d="M 100 0 L 100 18 M 300 0 L 300 18 M 100 18 L 300 18 M 200 18 L 200 52"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </ForkSvg>
  )
}

/**
 * ego ↔ 배우자 세로 스택 연결선(브래킷).
 *
 * 배우자가 2명 이상이면 스택 전체 세로 중앙 한 곳에만 ♥선을 그리던 기존 방식은
 * 카드 사이 gap(빈 공간)을 가리켰다. 각 배우자 카드 세로 중앙에서 세로 버스로 모은 뒤
 * 버스 중점에서 ego로 한 줄 나가는 브래킷으로 교체 — 짝수 명일 때도 선이 카드에 닿는다.
 *
 * 카드 높이는 NODE_H 고정 가정($card SpouseJoin·자녀 페어와 동일 전제).
 * side='left'면 배우자 스택이 왼쪽(x=0)·ego가 오른쪽(x=W), 'right'면 반대.
 */
export function SpouseStackJoin({
  count,
  side,
}: {
  count: number
  side: 'left' | 'right'
}) {
  const w = SPOUSE_JOIN_W
  const centers = Array.from(
    { length: Math.max(count, 1) },
    (_, i) => i * (NODE_H + SPOUSE_STACK_GAP) + NODE_H / 2,
  )
  const totalH =
    Math.max(count, 1) * NODE_H + (Math.max(count, 1) - 1) * SPOUSE_STACK_GAP
  const top = centers[0]
  const bottom = centers[centers.length - 1]
  const mid = (top + bottom) / 2
  const stackX = side === 'left' ? 0 : w
  const egoX = side === 'left' ? w : 0
  const busX = w / 2
  const segments = centers.map((y) => `M ${stackX} ${y} L ${busX} ${y}`)
  if (count > 1) segments.push(`M ${busX} ${top} L ${busX} ${bottom}`)
  segments.push(`M ${busX} ${mid} L ${egoX} ${mid}`)
  return (
    <ForkSvg
      viewBox={`0 0 ${w} ${totalH}`}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
    >
      <title>배우자 관계선</title>
      <path
        d={segments.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </ForkSvg>
  )
}

/**
 * 부모 둘 → 아래로 수렴 (실측 폭 버전).
 *
 * ForkFromTwoParents는 부/모 컬럼이 항상 50:50이라 가정해 선을 25%/75%에 고정했지만,
 * 두 가지의 서브트리 폭이 다르면(비대칭 조상) 카드 중심이 그 위치를 벗어나 선이 어긋났다.
 * 여기서는 실측 폭(leftW·gap·rightW)으로 각 부모 카드 중심과 자식 드롭(컬럼 중앙)을 계산한다.
 * viewBox 폭 = leftW+gap+rightW = AncColumnDiv 폭(부모 둘일 때)과 일치.
 */
export function ForkFromTwoParentsMeasured({
  leftW,
  gap,
  rightW,
}: {
  leftW: number
  gap: number
  rightW: number
}) {
  const totalW = leftW + gap + rightW
  const leftC = leftW / 2
  const rightC = leftW + gap + rightW / 2
  const stem = totalW / 2 // 자식 카드 중심 (max(NODE_W,totalW)=totalW 컬럼 중앙)
  // 줄기는 부부 막대의 가운데(남편·부인 사이)에서 내려온다. 한쪽 부모의 조상 컬럼이 더 넓어
  // 자식 카드 중심(stem)과 어긋나면 y=jogY에서 자식 쪽으로 꺾어 내린다(대칭이면 꺾임 없음).
  // jogY=26(EgoRow 위 -34px)으로 두어 친형제 가로 막대(PARENTS_LINE_BAR_RISE=20, -20px)와 겹치지 않게 분리한다.
  const coupleMid = (leftC + rightC) / 2
  const jogY = 26
  return (
    <ForkSvg
      viewBox={`0 0 ${totalW} 52`}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
    >
      <title>부모 두 분에서 이어지는 혈연선</title>
      <path
        d={`M ${leftC} 0 L ${leftC} 18 M ${rightC} 0 L ${rightC} 18 M ${leftC} 18 L ${rightC} 18 M ${coupleMid} 18 L ${coupleMid} ${jogY} L ${stem} ${jogY} L ${stem} 52`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </ForkSvg>
  )
}

/** 부모 한 명 → 수직 직선 */
export function ForkFromOneParent() {
  return (
    <ForkSvg
      viewBox="0 0 100 52"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
    >
      <title>부모에서 이어지는 혈연선</title>
      <path
        d="M 50 0 L 50 52"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </ForkSvg>
  )
}

/**
 * 자녀 여러 명 → T자형 분기 (수직선 + 하단 가로 바).
 *
 * 가로 바 양 끝(xStart, xEnd)은 페어 중심이 아닌 **실제 자녀 카드 중심**에 맞춘다.
 * 첫/마지막 페어가 [배우자 + 자녀]일 때 페어 중심 ≠ 자녀 중심이므로, 페어 중심을 쓰면
 * 가로 바가 배우자 위까지 침범해 "배우자도 ego의 자녀"처럼 보이는 정렬 버그 발생.
 *
 * 페어 폭·자녀 오프셋은 손자녀 서브트리로 팽창한 실측값(computeChildLayouts)을 받아 쓴다.
 * ChildPair::before(수직 세그먼트)·childrenCenterShift도 같은 layouts를 소비하므로 출처 통일.
 *
 * xMid는 자녀 중심들의 평균(=childMean)으로 둔다. main에서 ChildrenGrid + ForkTrack에
 * `transform: translateX(-childrenCenterShift)`를 함께 걸어, childMean이 GenerationBlock
 * 중심(=ego 수직 드롭 위치)에 정렬되도록 보정한다. 시프트와 xMid가 짝지어 작동해야
 * 가로 바·수직선 모두 ego와 자녀 중심에 정확히 정렬됨.
 */
export function ForkToChildren({
  layouts,
  groupEntryOffsets,
}: {
  layouts: ChildLayout[]
  /**
   * 묶음마다 줄기가 위에서 들어오는 x(줄기 x 기준 px) — 본인 양옆 배우자의 ♥ 각각에서 자기 소생 묶음으로
   * 내릴 때. 주면 공통 줄기 없이 묶음별로 ♥ 아래(y=0)에서 묶음 가운데로 꺾어(y=6) 내린다.
   */
  groupEntryOffsets?: number[]
}) {
  const totalW = childrenRowWidth(layouts)
  const groups = childGroupCenters(layouts)
  const trunkX = childrenTrunkX(layouts)
  const groupMid = (group: number[]) => (group[0] + group[group.length - 1]) / 2

  // 묶음 1개: 줄기 → 자녀 바(기존). 묶음 여럿(다중 혼인 소생별): 줄기 → 묶음 연결 바(y=12)
  // → 묶음별 줄기 → 묶음 자녀 바(y=30). 같은 부모의 자녀만 한 바에 매달린다.
  const segments: string[] = []
  if (groupEntryOffsets && groupEntryOffsets.length === groups.length && groups.length > 1) {
    groups.forEach((group, index) => {
      const entryX = trunkX + groupEntryOffsets[index]
      const mid = groupMid(group)
      segments.push(
        `M ${entryX} 0 L ${entryX} 6 L ${mid} 6 L ${mid} 30`,
        `M ${group[0]} 30 L ${group[group.length - 1]} 30`,
      )
    })
  } else if (groups.length <= 1) {
    const xStart = groups[0]?.[0] ?? 0
    const xEnd = groups[0]?.[groups[0].length - 1] ?? 0
    segments.push(`M ${trunkX} 0 L ${trunkX} 30`, `M ${xStart} 30 L ${xEnd} 30`)
  } else {
    const firstMid = groupMid(groups[0])
    const lastMid = groupMid(groups[groups.length - 1])
    segments.push(`M ${trunkX} 0 L ${trunkX} 6`, `M ${firstMid} 6 L ${lastMid} 6`)
    for (const group of groups) {
      const mid = groupMid(group)
      segments.push(`M ${mid} 6 L ${mid} 30`, `M ${group[0]} 30 L ${group[group.length - 1]} 30`)
    }
  }

  return (
    <svg
      width={totalW}
      height={48}
      viewBox={`0 0 ${totalW} 48`}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
      style={{ display: 'block', overflow: 'visible', color: 'inherit' }}
    >
      <title>자녀 세대로 이어지는 분기선</title>
      <path
        d={segments.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/**
 * 조부모 2명 → 아래로 수렴.
 * viewBox = GP_PAIR_W(396) × 52
 * x=96(왼쪽 카드 중심), x=300(오른쪽 카드 중심), x=198(중앙 하강)
 */
export function ForkFromTwoGrandparents() {
  return (
    <ForkSvg
      viewBox={`0 0 ${GP_PAIR_W} 52`}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
    >
      <title>조부모 두 분에서 이어지는 혈연선</title>
      <path
        d={`M ${NODE_W / 2} 0 L ${NODE_W / 2} 18 M ${NODE_W + GP_PAIR_GAP + NODE_W / 2} 0 L ${NODE_W + GP_PAIR_GAP + NODE_W / 2} 18 M ${NODE_W / 2} 18 L ${NODE_W + GP_PAIR_GAP + NODE_W / 2} 18 M ${GP_PAIR_W / 2} 18 L ${GP_PAIR_W / 2} 52`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </ForkSvg>
  )
}

/**
 * N개의 후손 페어 위로 T자형 분기선.
 *
 * 각 페어 폭은 균일한 NODE_W가 아니라 그 아래 서브트리로 팽창한 실측값(widths)이다 —
 * 균일 폭을 가정하면 손자녀가 또 자녀를 가진 페어에서 바가 좁아져 스텁이 카드를 벗어난다.
 * 세로 stem(xMid)은 컨테이너(GrandchildrenForkTrack, width:100%·center) 중앙에 서야
 * 부모 카드 중심과 이어지므로 totalW/2에 고정한다.
 */
export function ForkToCompactChildren({ widths }: { widths: number[] }) {
  const count = widths.length
  const totalW =
    widths.reduce((acc, width) => acc + width, 0) + (count - 1) * DESCENDANT_GAP
  const pairStartX: number[] = []
  let cursor = 0
  for (let index = 0; index < count; index++) {
    pairStartX.push(cursor)
    cursor += widths[index] + (index < count - 1 ? DESCENDANT_GAP : 0)
  }
  const centerX = (index: number) => pairStartX[index] + widths[index] / 2
  const xStart = centerX(0)
  const xEnd = centerX(count - 1)
  const xMid = totalW / 2
  return (
    <svg
      width={totalW}
      height={28}
      viewBox={`0 0 ${totalW} 28`}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      aria-hidden
      style={{ display: 'block', overflow: 'visible', color: 'inherit' }}
    >
      <title>손자녀 세대로 이어지는 분기선</title>
      <path
        d={`M ${xMid} 0 L ${xMid} 14 M ${xStart} 14 L ${xEnd} 14`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/** 혈연선 실측 좌표 — EgoRow 기준 px(카드 가로 중심 x, 카드 윗변 top) */
export type ParentsLineDrop = { x: number; top: number }

/** 부모 fork 줄기 끝(ForkTrack margin-bottom)과 카드 윗변 사이 간격 — 형제 내림선도 같은 간격에서 멈춘다 */
const PARENTS_LINE_CARD_GAP = 8
/** 카드 윗변(가장 높은 카드) 위로 가로 막대를 띄우는 높이 — 부모 비대칭 jog(y=26 → -34px) 및 이복형제 분기선보다 아래에서 만난다 */
const PARENTS_LINE_BAR_RISE = 20

/**
 * 같은 부모의 형제를 본인과 한 선에 매다는 오버레이.
 *
 * 부모 fork의 수직 줄기는 본인 카드 중심(ego.x)으로 내려온다. 그 줄기 위 한 지점(barY)에서
 * 가로 막대를 형제 카드 중심까지 깔고, 각 형제 카드로 수직선을 내린다 → «부모 → 자녀들»
 * 표준 계보 표기. 본인 구간도 barY에서 카드 윗변 간격까지 다시 그어 줄기 끝과 이어지게 한다.
 * 좌표는 viewBox=실측 px(스케일 없음)이라 선 두께·위치가 카드와 정확히 일치한다.
 */
export function ParentsLineOverlay({
  ego,
  drops,
}: {
  ego: ParentsLineDrop
  drops: ParentsLineDrop[]
}) {
  if (drops.length === 0) return null
  const all = [ego, ...drops]
  // 막대는 가장 높은 카드 바로 위 — 본인 행이 배우자 스택으로 높아져도 부모 막대와 겹치지 않는다.
  const barY = Math.min(...all.map((point) => point.top)) - PARENTS_LINE_BAR_RISE
  // 부모 줄기는 EgoRow 윗변 - GAP에서 끝난다. 본인 구간은 그 지점(또는 더 높은 막대)부터
  // 본인 카드까지 이어 그려 줄기·막대·본인 카드가 끊기지 않게 한다.
  const stemEndY = -PARENTS_LINE_CARD_GAP
  const egoStartY = Math.min(stemEndY, barY)
  const left = Math.min(...all.map((point) => point.x))
  const right = Math.max(...all.map((point) => point.x))
  const top = egoStartY
  const bottom = Math.max(...all.map((point) => point.top - PARENTS_LINE_CARD_GAP))
  const pad = 2
  const originX = left - pad
  const originY = top - pad
  const width = right - left + pad * 2
  const height = Math.max(bottom - top, 0) + pad * 2
  const vertical = (point: ParentsLineDrop, fromY: number) =>
    `M ${point.x - originX} ${fromY - originY} L ${point.x - originX} ${
      Math.max(point.top - PARENTS_LINE_CARD_GAP, fromY) - originY
    }`
  const segments = [
    `M ${left - originX} ${barY - originY} L ${right - originX} ${barY - originY}`,
    vertical(ego, egoStartY),
    ...drops.map((drop) => vertical(drop, barY)),
  ]
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      xmlns="http://www.w3.org/2000/svg"
      style={{ position: 'absolute', left: originX, top: originY, overflow: 'visible' }}
      aria-hidden
    >
      <title>부모가 같은 형제를 잇는 혈연선</title>
      <path
        d={segments.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * 이복형제(아버지만 같음)를 화면의 아버지에게서만 내리는 오버레이.
 *
 * 아버지 단독 줄기(부부 결합 막대 y=18보다 위인 father.top = y 8/52)에서 분기점을 찍어
 * 이복형제 전용 가로 막대 높이(branchBarY)로 내려 각 카드로 잇는다.
 * 부계 조상 서브트리가 넓어 father.x < drop.x가 되는 경우에도 부모 부부 막대(y=18)와 한 줄로
 * 합쳐지지 않아 어머니 소생(친형제)으로 오독되지 않는다. 좌표는 EgoRow 기준 px.
 */
export function FatherLineOverlay({
  father,
  drops,
}: {
  father: ParentsLineDrop
  drops: ParentsLineDrop[]
}) {
  if (drops.length === 0) return null
  const xs = [father.x, ...drops.map((drop) => drop.x)]
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const minDropTop = Math.min(...drops.map((drop) => drop.top))
  // 친형제 막대(minDropTop - 20)와 부부 결합 막대(father.top 아래 ~8px) 사이의 독립 레인(minDropTop - 29)을 사용.
  // 단, 이복형제가 모두 아버지 왼쪽(maxDropX <= father.x)이면 father.top에서 바로 왼쪽으로 뻗어도 부부 막대와 안 겹침.
  const maxDropX = Math.max(...drops.map((drop) => drop.x))
  const crossesRightOfFather = maxDropX > father.x + 1
  const barY = crossesRightOfFather
    ? Math.max(father.top + 4, minDropTop - 29)
    : father.top
  const top = Math.min(father.top, barY)
  const bottom = Math.max(...drops.map((drop) => drop.top - PARENTS_LINE_CARD_GAP))
  if (bottom <= top) return null
  const pad = 3
  const originX = left - pad
  const originY = top - pad
  const width = right - left + pad * 2
  const height = bottom - top + pad * 2
  const segments: string[] = []
  if (barY > father.top) {
    segments.push(`M ${father.x - originX} ${father.top - originY} L ${father.x - originX} ${barY - originY}`)
  }
  segments.push(
    `M ${left - originX} ${barY - originY} L ${right - originX} ${barY - originY}`,
    ...drops.map(
      (drop) =>
        `M ${drop.x - originX} ${barY - originY} L ${drop.x - originX} ${drop.top - PARENTS_LINE_CARD_GAP - originY}`,
    ),
  )
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      xmlns="http://www.w3.org/2000/svg"
      style={{ position: 'absolute', left: originX, top: originY, overflow: 'visible' }}
      aria-hidden
    >
      <title>아버지에게서 이복형제로 이어지는 혈연선</title>
      <circle
        cx={father.x - originX}
        cy={father.top - originY}
        r={2.4}
        fill="currentColor"
      />
      <path
        d={segments.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeDasharray="4 2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * 어머니에게서 이부형제(어머니만 같음)로 내리는 대칭 오버레이.
 *
 * 우측 어머니 단독 줄기(mother.top = y 8/52)에서 분기해 우측 외곽 이부형제 카드로 내린다.
 * 모계 조상 서브트리가 넓어 이부형제가 mother.x 왼쪽(부부 막대 안쪽)으로 들어오는 경우에도
 * 별도 높이(minDropTop - 29)로 꺾어 내려 부모 부부 막대(y=18)와 한 줄로 합쳐지지 않게 한다.
 */
export function MotherLineOverlay({
  mother,
  drops,
}: {
  mother: ParentsLineDrop
  drops: ParentsLineDrop[]
}) {
  if (drops.length === 0) return null
  const xs = [mother.x, ...drops.map((drop) => drop.x)]
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const minDropTop = Math.min(...drops.map((drop) => drop.top))
  const minDropX = Math.min(...drops.map((drop) => drop.x))
  const crossesLeftOfMother = minDropX < mother.x - 1
  const barY = crossesLeftOfMother
    ? Math.max(mother.top + 4, minDropTop - 29)
    : mother.top
  const top = Math.min(mother.top, barY)
  const bottom = Math.max(...drops.map((drop) => drop.top - PARENTS_LINE_CARD_GAP))
  if (bottom <= top) return null
  const pad = 3
  const originX = left - pad
  const originY = top - pad
  const width = right - left + pad * 2
  const height = bottom - top + pad * 2
  const segments: string[] = []
  if (barY > mother.top) {
    segments.push(
      `M ${mother.x - originX} ${mother.top - originY} L ${mother.x - originX} ${barY - originY}`,
    )
  }
  segments.push(
    `M ${left - originX} ${barY - originY} L ${right - originX} ${barY - originY}`,
    ...drops.map(
      (drop) =>
        `M ${drop.x - originX} ${barY - originY} L ${drop.x - originX} ${drop.top - PARENTS_LINE_CARD_GAP - originY}`,
    ),
  )
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      xmlns="http://www.w3.org/2000/svg"
      style={{ position: 'absolute', left: originX, top: originY, overflow: 'visible' }}
      aria-hidden
    >
      <title>어머니에게서 이부형제로 이어지는 혈연선</title>
      <circle
        cx={mother.x - originX}
        cy={mother.top - originY}
        r={2.4}
        fill="currentColor"
      />
      <path
        d={segments.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeDasharray="4 2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * 본인 부부 → 자녀 줄기의 윗부분: 부부 사이 ♥(couple 가운데)에서 본인 행 아래 끝까지 내리는 선.
 * 자녀 행 ForkTrack(margin-top 4px)의 줄기와 같은 x에서 이어지도록 행 아래로 4px 더 내린다.
 * ♥ 아이콘이 배경을 가지고 이 선보다 나중에 그려지므로 시작점은 ♥ 중심으로 둔다.
 */
export function CoupleDropLine({
  heart,
  rowHeight,
}: {
  heart: ParentsLineDrop
  rowHeight: number
}) {
  const bottom = rowHeight + 4
  if (bottom <= heart.top) return null
  const pad = 2
  const width = pad * 2
  const height = bottom - heart.top
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      xmlns="http://www.w3.org/2000/svg"
      style={{ position: 'absolute', left: heart.x - pad, top: heart.top, overflow: 'visible' }}
      aria-hidden
    >
      <title>부부에게서 자녀로 이어지는 혈연선</title>
      <path
        d={`M ${pad} 0 L ${pad} ${height}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}
