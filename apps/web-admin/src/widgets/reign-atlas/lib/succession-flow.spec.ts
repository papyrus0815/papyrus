import type { RegionAtlas, RegionHolding } from '@/shared/api/region-holdings'

import { planColors } from './region-layer'
import {
  buildSuccessionFlow,
  polygonAreaKm2,
  successionRootIndex,
  successionRoots,
} from './succession-flow'

const square = (lat: number, lng: number, size = 1): Array<[number, number]> => [
  [lat, lng],
  [lat + size, lng],
  [lat + size, lng + size],
  [lat, lng + size],
]

function region(id: string, lat: number, lng: number, size = 1) {
  return {
    id,
    name: `권역 ${id}`,
    localName: null,
    boundary: { type: 'MULTI_POLYGON' as const, coordinates: [square(lat, lng, size)] },
    boundaryNote: null,
  }
}

let sequence = 0
function holding(
  placeId: string,
  countryId: string,
  startYear: number,
  endYear: number | null,
  note: string | null = null,
): RegionHolding {
  sequence += 1
  return {
    id: `h${sequence}`,
    placeId,
    placeName: `권역 ${placeId}`,
    historicalCountryId: countryId,
    historicalCountryName: countryId,
    kind: 'DIRECT',
    startYear,
    endYear,
    eventId: null,
    eventTitle: null,
    note,
  }
}

/**
 * F(뿌리)가 511 A·B로 나뉘고 558 다시 합쳐짐 → 600 F가 사라지며 X·Y가 이어받음(상속 후계)
 * → 620 X에서 r1이 Z로 떨어져 나감(이탈, Z는 계열 아님) → 630~640 '카를' 한 사람이 X·Y를 함께 다스림.
 * W는 486년 F에게 r4를 빼앗기는 바깥 나라.
 */
function lineageAtlas(): RegionAtlas {
  return {
    regions: [region('r1', 49, 2), region('r2', 49, 5, 0.8), region('r3', 44, 1, 2), region('r4', 46, 8)],
    holdings: [
      holding('r1', 'F', 481, 511),
      holding('r2', 'F', 481, 511),
      holding('r3', 'F', 481, 600),
      holding('r4', 'W', 481, 486),
      holding('r4', 'F', 486, 600),
      holding('r1', 'A', 511, 558, '테우데리크 — 분할'),
      holding('r2', 'B', 511, 558),
      holding('r1', 'F', 558, 600, '클로타르 — 재통합'),
      holding('r2', 'F', 558, 600),
      holding('r1', 'X', 600, 620),
      holding('r2', 'X', 600, 630),
      holding('r4', 'X', 600, 630),
      holding('r3', 'Y', 600, 630),
      holding('r1', 'Z', 620, 650),
      holding('r2', 'X', 630, 640, '카를 — 한 사람이 다스림'),
      holding('r4', 'X', 630, 640, '카를 — 한 사람이 다스림'),
      holding('r3', 'Y', 630, 640, '카를 — 한 사람이 다스림'),
      holding('r2', 'X', 640, 650, '오도 — 선출'),
      holding('r4', 'X', 640, 650, '오도 — 선출'),
      holding('r3', 'Y', 640, 650, '아르눌프 — 폐위'),
    ],
    partitions: [
      { parentId: 'F', parentName: '프랑크 왕국', memberId: 'A', memberName: 'A', startYear: 511, endYear: 558 },
      { parentId: 'F', parentName: '프랑크 왕국', memberId: 'B', memberName: 'B', startYear: 511, endYear: 558 },
    ],
  }
}

describe('넓이', () => {
  it('적도 1도 정사각형은 약 111km × 111km', () => {
    expect(polygonAreaKm2(square(0, 0))).toBeCloseTo(111.32 * 111.32, -1)
  })

  it('고위도일수록 같은 경도 폭이 좁다', () => {
    expect(polygonAreaKm2(square(60, 0))).toBeLessThan(polygonAreaKm2(square(0, 0)) * 0.55)
  })
})

describe('계열', () => {
  it('분국과 사라진 왕국의 땅을 받은 나라는 계열, 떨어져 나간 나라와 바깥 나라는 아니다', () => {
    const atlas = lineageAtlas()
    const flow = buildSuccessionFlow(atlas, 'F', planColors(atlas, false), false)!
    expect([...flow.lineageIds].sort()).toEqual(['A', 'B', 'F', 'X', 'Y'])
    expect(flow.minYear).toBe(481)
    expect(flow.maxYear).toBe(650)
  })

  it('뿌리는 다른 계열에 들지 않는 분국 상위 왕국', () => {
    const atlas = lineageAtlas()
    expect(successionRoots(atlas)).toEqual([{ id: 'F', name: '프랑크 왕국' }])
    expect(successionRootIndex(atlas).get('Y')).toBe('F')
    expect(successionRootIndex(atlas).has('Z')).toBe(false)
  })
})

describe('갈림길', () => {
  const atlas = lineageAtlas()
  const flow = buildSuccessionFlow(atlas, 'F', planColors(atlas, false), false)!
  const at = (year: number) => flow.events.find((event) => event.year === year)

  it('한 나라가 새 나라 여럿으로 갈리면 분할 — 받은 땅이 넓은 나라부터', () => {
    expect(at(511)?.kinds).toEqual(['split'])
    expect(at(511)?.details[0]).toBe('F → A(테우데리크)·B')
    expect(at(511)?.focusIds).toEqual(['A', 'B'])
    expect(at(600)?.kinds).toEqual(['split'])
  })

  it('계열에 한 나라만 남게 모이면 통일 — 그해 다스린 이와 함께', () => {
    expect(at(558)?.kinds).toEqual(['unify'])
    expect(at(558)?.details[0]).toBe('A·B → F (클로타르)')
    expect(at(558)?.major).toBe(true)
  })

  it('바깥에서 들어온 땅은 편입, 떨어져 나간 땅은 이탈 — 이름표 없는 작은 갈림길', () => {
    expect(at(486)?.kinds).toEqual(['conquest'])
    expect(at(620)?.kinds).toEqual(['breakaway'])
    expect(at(620)?.major).toBe(false)
  })

  it('같은 해 같은 다스린 이로 시작한 여러 나라 = 한 군주 아래 재통일, 그 이름이 하나만 남으면 해체', () => {
    expect(flow.unions).toEqual([{ start: 630, end: 640, label: '카를', laneIds: ['X', 'Y'] }])
    expect(at(630)?.kinds).toEqual(['union'])
    expect(at(630)?.union?.laneIds).toEqual(['X', 'Y'])
    expect(flow.keyYears.find((entry) => entry.year === 630)?.union?.label).toBe('카를')
    expect(at(640)?.kinds).toEqual(['dissolve'])
    expect(at(640)?.details[0]).toBe('카를 이후 → X(오도)·Y(아르눌프)')
  })

  it('핵심 연도 카드 = 시작 · 큰 갈림길 · 끝', () => {
    expect(flow.keyYears.map((entry) => entry.year)).toEqual([481, 511, 558, 600, 630, 640, 649])
  })
})

describe('띠', () => {
  const atlas = lineageAtlas()
  const flow = buildSuccessionFlow(atlas, 'F', planColors(atlas, false), false)!
  const lane = (id: string) => flow.lanes.find((entry) => entry.id === id)!

  it('사라진 나라의 땅을 가장 많이 받은 후계는 그 줄을 잇는다', () => {
    const heir = [lane('X'), lane('Y')].sort((left, right) => right.maxArea - left.maxArea)
    // Y(2×2도) 쪽이 X(1도 둘)보다 넓다
    expect(heir[0].id).toBe('Y')
    expect(lane('Y').row).toBe(lane('F').row)
  })

  it('나라마다 땅을 가진 연속 기간과 해마다 권역 수', () => {
    expect(lane('F').segments).toEqual([
      { start: 481, end: 600 },
    ])
    expect(lane('A').segments).toEqual([{ start: 511, end: 558 }])
    expect(lane('X').counts[620 - flow.minYear]).toBe(2)
    expect(lane('X').counts[619 - flow.minYear]).toBe(3)
  })
})
