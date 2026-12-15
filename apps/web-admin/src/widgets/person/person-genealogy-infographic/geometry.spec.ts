/**
 * 가계도 커넥터 기하 회귀 테스트.
 *
 * 배경: fork 바·::before 스텁·center-shift가 카드를 NODE_W(192) 고정폭으로 가정했지만,
 * 실제 DOM은 손자녀 서브트리를 자녀 컬럼 안에 중첩시켜 폭이 팽창한다. 두 레이어가
 * 각각 중앙정렬되며 (실폭−가정폭)/2 만큼 선이 어긋났다(발루아 장 가계도 스크린샷).
 *
 * 이 테스트는 그 스크린샷과 동일한 트리 형태를 픽스처로 고정해, 기하 계산이 실제
 * 렌더 폭과 일치함을 못박는다. 숫자가 바뀌면 커넥터 정렬이 다시 깨졌다는 신호.
 *
 * 트리(발루아 장 = ego):
 *   ├ 샤를5세 (배우자 부르봉 잔)
 *   │   ├ 영아 샤를 (자식 없음)
 *   │   └ 오를레앙 루이
 *   │       ├ 오를레앙 샤를
 *   │       └ 앙굴렘 존
 *   └ 부르고뉴 필리프 (배우자 없음)
 *       └ 부르고뉴 장
 *           └ 부르고뉴 필리프(손)
 */
import type { FamilyTreePerson } from '@/shared/api/persons-family-tree'
import {
  NODE_W,
  SPOUSE_JOIN_SPAN,
  CHILD_GAP,
  DESCENDANT_GAP,
  DESCENDANT_MAX_DEPTH,
  ANC_PARENTS_GAP,
  FT_MAX_DEPTH,
  CHILD_GROUP_EXTRA_GAP,
} from './constants'
import type { ChildPerson } from './types'
import {
  computeChildLayouts,
  childrenCenterShift,
  childrenRowWidth,
  childrenTrunkX,
  grandchildrenFromCouple,
  descendantsRowWidth,
  descendantSlotWidths,
  ancestorColumnWidth,
} from './geometry'

function ft(id: string, gender: 'MALE' | 'FEMALE' = 'MALE'): FamilyTreePerson {
  return { id, isOwned: true, name: id, gender }
}

function child(id: string, spouseId?: string): ChildPerson {
  return {
    id,
    name: id,
    gender: 'MALE',
    spouse: spouseId ? { id: spouseId, name: spouseId, gender: 'FEMALE' } : null,
  }
}

/** 성별을 명시하는 자녀 픽스처 — childOffset 좌/우 브랜치를 모두 커버하기 위함 */
function childG(
  id: string,
  gender: 'MALE' | 'FEMALE',
  spouse?: { id: string; gender: 'MALE' | 'FEMALE' },
): ChildPerson {
  return {
    id,
    name: id,
    gender,
    spouse: spouse ? { id: spouse.id, name: spouse.id, gender: spouse.gender } : null,
  }
}

/** 스크린샷과 동일한 부모→자식 맵 */
function buildTree() {
  const descendantsByParentId = new Map<string, FamilyTreePerson[]>([
    ['c-charles5', [ft('g-infant'), ft('g-louis')]],
    ['g-louis', [ft('gg-orleans'), ft('gg-angouleme')]],
    ['c-philip', [ft('g-john')]],
    ['g-john', [ft('gg-philip')]],
  ])
  const childList: ChildPerson[] = [
    child('c-charles5', 'sp-jeanne'),
    child('c-philip'),
  ]
  return { descendantsByParentId, childList }
}

describe('가계도 커넥터 기하 (발루아 장 트리)', () => {
  const { descendantsByParentId, childList } = buildTree()

  it('descendantsRowWidth: 루이의 두 증손자 행은 192+192+12 = 396', () => {
    const width = descendantsRowWidth(
      descendantsByParentId.get('g-louis') ?? [],
      descendantsByParentId,
      1,
      DESCENDANT_MAX_DEPTH,
      new Set(['ego', 'c-charles5', 'g-louis']),
    )
    expect(width).toBe(2 * NODE_W + DESCENDANT_GAP) // 396
  })

  it('descendantsRowWidth: 샤를5세 손자 행은 영아(192) + gap + 루이페어(396) = 600', () => {
    const width = descendantsRowWidth(
      descendantsByParentId.get('c-charles5') ?? [],
      descendantsByParentId,
      0,
      DESCENDANT_MAX_DEPTH,
      new Set(['ego', 'c-charles5']),
    )
    // 192(영아) + 12(gap) + 396(루이: max(192, 396)) = 600
    expect(width).toBe(NODE_W + DESCENDANT_GAP + (2 * NODE_W + DESCENDANT_GAP))
    expect(width).toBe(600)
  })

  it('computeChildLayouts: 샤를5세 페어는 서브트리(600) 위 자녀 중심 300, 배우자는 자녀 옆에 붙어 폭 644', () => {
    const layouts = computeChildLayouts(childList, descendantsByParentId, 'ego')
    // 자녀(좌측) 중심 = colW/2 = 300 (NODE_W/2=96 이었다면 선이 204px 어긋남)
    expect(layouts[0].childOffset).toBe(300)
    expect(layouts[0].columnWidth).toBe(600)
    // 카드 줄 [자녀][♥][배우자]는 붙어 있다 — 폭 = max(서브트리 600, 300 + 96 + 56 + 192 = 644)
    expect(layouts[0].pairWidth).toBe(300 + NODE_W / 2 + SPOUSE_JOIN_SPAN + NODE_W)
    expect(layouts[0].pairWidth).toBe(644)
  })

  it('computeChildLayouts: 필리프 페어는 손자 1렬(192)이라 팽창 없음 → 폭 192·중심 96', () => {
    const layouts = computeChildLayouts(childList, descendantsByParentId, 'ego')
    expect(layouts[1].pairWidth).toBe(NODE_W) // 192
    expect(layouts[1].childOffset).toBe(NODE_W / 2) // 96
  })

  it('childrenCenterShift: ego 드롭이 첫·끝 자녀 중심의 평균에 오도록 102px', () => {
    const layouts = computeChildLayouts(childList, descendantsByParentId, 'ego')
    // totalW = 644 + 40(CHILD_GAP) + 192 = 876
    // xStart = 300, xEnd = (644+40) + 96 = 780, childMean = 540
    // shift = 540 - 876/2 = 102  → 이 값으로 fork stem이 정확히 ego 아래에 정렬
    expect(childrenCenterShift(layouts)).toBe(102)
    const totalW = 644 + CHILD_GAP + 192
    expect(totalW).toBe(876)
  })

  it('회귀 가드: 서브트리 없는 단순 두 자녀는 shift 0(자연 대칭)', () => {
    const flatChildren: ChildPerson[] = [child('a'), child('b')]
    const layouts = computeChildLayouts(flatChildren, new Map(), 'ego')
    expect(layouts.every((layout) => layout.pairWidth === NODE_W)).toBe(true)
    expect(childrenCenterShift(layouts)).toBe(0)
  })
})

describe('가계도 커넥터 기하 — 우측 브랜치·조상 폭 (회귀 가드 확장)', () => {
  // 딸(FEMALE) + 사위(MALE) → isChildOnLeftInPair=false(자녀 우측). 손자 2명으로 colW 팽창.
  const rightBranchTree = () => {
    const descendantsByParentId = new Map<string, FamilyTreePerson[]>([
      ['d-anne', [ft('gc-1'), ft('gc-2')]],
    ])
    const childList: ChildPerson[] = [
      childG('d-anne', 'FEMALE', { id: 'sp-henry', gender: 'MALE' }),
      childG('d-simple', 'MALE'),
    ]
    return { descendantsByParentId, childList }
  }

  it('computeChildLayouts: 우측 브랜치 — 배우자가 자녀 왼쪽에 붙고 서브트리는 자녀 아래 가운데', () => {
    const { descendantsByParentId, childList } = rightBranchTree()
    const layouts = computeChildLayouts(childList, descendantsByParentId, 'ego')
    const colW = 2 * NODE_W + DESCENDANT_GAP // 396
    // 자녀 중심 = max(서브트리 반폭 198, 배우자 바깥 변까지 192 + 56 + 96 = 344)
    expect(layouts[0].childOffset).toBe(NODE_W + SPOUSE_JOIN_SPAN + NODE_W / 2) // 344
    expect(layouts[0].pairWidth).toBe(344 + colW / 2) // 542
    expect(layouts[1].pairWidth).toBe(NODE_W)
    expect(layouts[1].childOffset).toBe(NODE_W / 2)
  })

  it('childrenCenterShift: 우측 브랜치 자녀가 섞인 트리의 shift = 124', () => {
    const { descendantsByParentId, childList } = rightBranchTree()
    const layouts = computeChildLayouts(childList, descendantsByParentId, 'ego')
    // totalW=542+40+192=774; xStart=344, xEnd=(542+40)+96=678; mean=511; shift=511-387=124
    expect(childrenCenterShift(layouts)).toBe(124)
  })

  it('descendantSlotWidths: 슬롯 배열 = [영아192, 루이396]이고 합+gap = descendantsRowWidth', () => {
    const map = new Map<string, FamilyTreePerson[]>([
      ['c-charles5', [ft('g-infant'), ft('g-louis')]],
      ['g-louis', [ft('gg-orleans'), ft('gg-angouleme')]],
    ])
    const visited = new Set(['ego', 'c-charles5'])
    const slots = descendantSlotWidths(map.get('c-charles5') ?? [], map, 0, DESCENDANT_MAX_DEPTH, visited)
    expect(slots).toEqual([NODE_W, 2 * NODE_W + DESCENDANT_GAP]) // [192, 396]
    const row = descendantsRowWidth(map.get('c-charles5') ?? [], map, 0, DESCENDANT_MAX_DEPTH, visited)
    expect(row).toBe(slots[0] + slots[1] + DESCENDANT_GAP) // 600
  })

  it('ancestorColumnWidth: 부모 2명 조상 = 192+gap+192, 리프 조상 = 192 (상향 대칭)', () => {
    const nodeMap = new Map<string, FamilyTreePerson>([
      ['f', ft('f', 'MALE')],
      ['pgf', ft('pgf', 'MALE')],
      ['pgm', ft('pgm', 'FEMALE')],
      ['m', ft('m', 'FEMALE')],
    ])
    const parentsOf = new Map<string, string[]>([['f', ['pgf', 'pgm']]])
    expect(ancestorColumnWidth('f', parentsOf, nodeMap, 1, FT_MAX_DEPTH, new Set())).toBe(
      2 * NODE_W + ANC_PARENTS_GAP, // 396
    )
    expect(ancestorColumnWidth('m', parentsOf, nodeMap, 1, FT_MAX_DEPTH, new Set())).toBe(NODE_W)
  })

  it('ancestorColumnWidth: 비대칭 조상(넓은 부계 vs 리프 모계)은 서로 다른 실측 폭', () => {
    // 균등분할(1 1 0)이면 두 폭이 같아져 드리프트 — 실측은 달라야 한다.
    const nodeMap = new Map<string, FamilyTreePerson>([
      ['f', ft('f', 'MALE')],
      ['pgf', ft('pgf', 'MALE')],
      ['pgm', ft('pgm', 'FEMALE')],
      ['m', ft('m', 'FEMALE')],
    ])
    const parentsOf = new Map<string, string[]>([['f', ['pgf', 'pgm']]])
    const fatherW = ancestorColumnWidth('f', parentsOf, nodeMap, 1, FT_MAX_DEPTH, new Set())
    const motherW = ancestorColumnWidth('m', parentsOf, nodeMap, 1, FT_MAX_DEPTH, new Set())
    expect(fatherW).not.toBe(motherW)
    expect(fatherW).toBe(2 * NODE_W + ANC_PARENTS_GAP)
    expect(motherW).toBe(NODE_W)
  })
})

describe('부부 사이에서 내리는 선 — 손자녀 부부 드롭·다중 혼인 소생 묶음', () => {
  const grand = (id: string, fatherId: string, motherId: string | null): FamilyTreePerson => ({
    ...ft(id),
    fatherId,
    motherId,
  })

  it('손자녀 전원이 자녀·배우자 소생이면 coupleDrop — 카드 줄(440) 가운데에 자녀', () => {
    const childList: ChildPerson[] = [childG('son', 'MALE', { id: 'wife', gender: 'FEMALE' })]
    const descendantsByParentId = new Map<string, FamilyTreePerson[]>([
      ['son', [grand('g1', 'son', 'wife')]],
    ])
    expect(grandchildrenFromCouple(childList[0], descendantsByParentId)).toBe(true)
    const [layout] = computeChildLayouts(childList, descendantsByParentId, 'ego')
    const cardsW = 2 * NODE_W + SPOUSE_JOIN_SPAN // 440
    expect(layout.coupleDrop).toBe(true)
    expect(layout.pairWidth).toBe(cardsW)
    expect(layout.childOffset).toBe(NODE_W / 2) // 아들(좌측) 카드 중심
    // 자녀 1명이어도 줄기(자녀 중심)와 행 중심의 차이를 계산 — 96 - 220
    expect(childrenCenterShift([layout])).toBe(NODE_W / 2 - cardsW / 2)
  })

  it('손자녀 서브트리가 카드 줄보다 넓으면 카드 줄이 가운데로 들어간다', () => {
    const childList: ChildPerson[] = [childG('dau', 'FEMALE', { id: 'hus', gender: 'MALE' })]
    const descendantsByParentId = new Map<string, FamilyTreePerson[]>([
      ['dau', [grand('g1', 'hus', 'dau'), grand('g2', 'hus', 'dau'), grand('g3', 'hus', 'dau')]],
    ])
    const [layout] = computeChildLayouts(childList, descendantsByParentId, 'ego')
    const subtreeW = 3 * NODE_W + 2 * DESCENDANT_GAP // 600
    const cardsW = 2 * NODE_W + SPOUSE_JOIN_SPAN
    expect(layout.pairWidth).toBe(subtreeW)
    // 딸은 우측: inset + NODE_W + JOIN + NODE_W/2
    expect(layout.childOffset).toBe((subtreeW - cardsW) / 2 + NODE_W + SPOUSE_JOIN_SPAN + NODE_W / 2)
  })

  it('반대편 부모 미상인 손자녀가 섞이면 부부 드롭하지 않는다(기존 레이아웃)', () => {
    const childList: ChildPerson[] = [childG('son', 'MALE', { id: 'wife', gender: 'FEMALE' })]
    const descendantsByParentId = new Map<string, FamilyTreePerson[]>([
      ['son', [grand('g1', 'son', 'wife'), grand('g2', 'son', null)]],
    ])
    const [layout] = computeChildLayouts(childList, descendantsByParentId, 'ego')
    expect(layout.coupleDrop).toBeFalsy()
    // 서브트리 396 위 자녀 중심 198, 배우자는 바로 옆 → 폭 198 + 96 + 56 + 192 = 542
    expect(layout.childOffset).toBe((2 * NODE_W + DESCENDANT_GAP) / 2)
    expect(layout.pairWidth).toBe(542)
  })

  it('소생 묶음 키가 바뀌는 곳에 묶음 간격 — 행 폭·줄기 x에 반영', () => {
    const childList: ChildPerson[] = [child('a'), child('b'), child('c')]
    const layouts = computeChildLayouts(childList, new Map(), 'ego', ['wife1', 'wife2', 'wife2'])
    expect(layouts.map((layout) => Boolean(layout.groupBreakBefore))).toEqual([false, true, false])
    const rowW = 3 * NODE_W + 2 * CHILD_GAP + CHILD_GROUP_EXTRA_GAP
    expect(childrenRowWidth(layouts)).toBe(rowW)
    // 묶음1 중심 96, 묶음2 중심 = (b 중심 + c 중심)/2
    const bCenter = NODE_W + CHILD_GAP + CHILD_GROUP_EXTRA_GAP + NODE_W / 2
    const cCenter = bCenter + NODE_W + CHILD_GAP
    expect(childrenTrunkX(layouts)).toBe((NODE_W / 2 + (bCenter + cCenter) / 2) / 2)
    expect(childrenCenterShift(layouts)).toBe(childrenTrunkX(layouts) - rowW / 2)
  })
})
