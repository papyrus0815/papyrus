import type { RegionAtlas, RegionHolding } from '@/shared/api/region-holdings'

import {
  buildHolderLabels,
  buildPartitionTimeline,
  buildRegionFeatures,
  holdingLabel,
  isActiveIn,
  labelSegments,
  mergeSpans,
  partitionPieces,
  planColors,
  regionFillColor,
} from './region-layer'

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

let holdingSeq = 0
function holding(
  placeId: string,
  countryId: string,
  startYear: number,
  endYear: number | null,
  kind: RegionHolding['kind'] = 'DIRECT',
  eventTitle: string | null = null,
): RegionHolding {
  holdingSeq += 1
  return {
    id: `h${holdingSeq}`,
    placeId,
    placeName: `권역 ${placeId}`,
    historicalCountryId: countryId,
    historicalCountryName: countryId,
    kind,
    startYear,
    endYear,
    eventId: eventTitle ? `e-${startYear}` : null,
    eventTitle,
    note: null,
  }
}

/** 프랑크 왕국(F)이 511년에 분국 A·B로 나뉘었다가 558년 재통합, 옆에 서고트(V) */
function frankishAtlas(): RegionAtlas {
  return {
    regions: [region('r1', 49, 2), region('r2', 49, 5), region('r3', 44, 1, 2)],
    holdings: [
      holding('r1', 'F', 481, 511),
      holding('r2', 'F', 481, 511),
      holding('r1', 'A', 511, 558, 'DIRECT', '511년 분할'),
      holding('r2', 'B', 511, 558, 'DIRECT', '511년 분할'),
      holding('r1', 'F', 558, 561, 'DIRECT', '558년 재통합'),
      holding('r2', 'F', 558, 561, 'DIRECT', '558년 재통합'),
      holding('r3', 'V', 418, 507),
      holding('r3', 'F', 507, null, 'DIRECT', '부이예 전투'),
    ],
    partitions: [
      { parentId: 'F', parentName: '프랑크 왕국', memberId: 'A', memberName: 'A', startYear: 511, endYear: 558 },
      { parentId: 'F', parentName: '프랑크 왕국', memberId: 'B', memberName: 'B', startYear: 511, endYear: 558 },
    ],
  }
}

describe('기간 규칙', () => {
  it('끝 연도는 다음 주인이 시작하는 해 — 그 해에는 이미 빠진다', () => {
    expect(isActiveIn(510, 481, 511)).toBe(true)
    expect(isActiveIn(511, 481, 511)).toBe(false)
    expect(isActiveIn(2000, 507, null)).toBe(true)
  })

  it('맞닿은 기간을 하나로 합친다', () => {
    expect(mergeSpans([{ start: 558, end: 561 }, { start: 481, end: 511 }, { start: 511, end: 558 }])).toEqual([
      { start: 481, end: 561 },
    ])
  })
})

describe('그해의 영역', () => {
  const atlas = frankishAtlas()
  const plan = planColors(atlas, false)

  it('분국은 상위 왕국과 같은 색 계열에서 명도만 다르다', () => {
    const features = buildRegionFeatures(atlas, 530, plan, false)
    const first = features.find((feature) => feature.regionId === 'r1')!
    const second = features.find((feature) => feature.regionId === 'r2')!
    expect(first.familyId).toBe('F')
    expect(second.familyId).toBe('F')
    expect(first.isPartition).toBe(true)
    expect(first.slot).toBe(second.slot)
    expect(first.fill).not.toBe(second.fill)
  })

  it('같은 시기의 다른 나라는 다른 계열 색', () => {
    const features = buildRegionFeatures(atlas, 500, plan, false)
    const frank = features.find((feature) => feature.regionId === 'r1')!
    const visigoth = features.find((feature) => feature.regionId === 'r3')!
    expect(frank.slot).not.toBe(visigoth.slot)
  })

  it('색은 나라를 따른다 — 연도를 넘겨도 바뀌지 않는다', () => {
    const before = buildRegionFeatures(atlas, 490, plan, false).find((feature) => feature.regionId === 'r1')!
    const after = buildRegionFeatures(atlas, 559, plan, false).find((feature) => feature.regionId === 'r1')!
    expect(before.fill).toBe(after.fill)
  })

  it('주인이 없는 권역은 칠하지 않는다', () => {
    expect(buildRegionFeatures(atlas, 470, plan, false).map((feature) => feature.regionId)).toEqual(['r3'])
  })

  it('종주 기록은 주인 위의 거느리는 나라로 붙는다', () => {
    const withVassal: RegionAtlas = {
      ...atlas,
      holdings: [...atlas.holdings, holding('r3', 'D', 600, 700), holding('r3', 'G', 600, 700, 'SUZERAIN')],
    }
    // r3의 F 직할(507~)과 겹치지 않게 D 직할만 남긴 상황을 본다
    withVassal.holdings = withVassal.holdings.filter(
      (row) => !(row.placeId === 'r3' && row.historicalCountryId === 'F'),
    )
    const feature = buildRegionFeatures(withVassal, 650, planColors(withVassal, false), false).find(
      (row) => row.regionId === 'r3',
    )!
    expect(feature.holding.historicalCountryId).toBe('D')
    expect(feature.suzerain?.id).toBe('G')
  })

  it('8색이 모자라면 회색 — 색을 돌려쓰지 않는다', () => {
    const many: RegionAtlas = {
      regions: Array.from({ length: 9 }, (_, index) => region(`m${index}`, index * 2, 0)),
      holdings: Array.from({ length: 9 }, (_, index) => holding(`m${index}`, `C${index}`, 600, 700)),
      partitions: [],
    }
    const manyPlan = planColors(many, false)
    const slots = buildRegionFeatures(many, 650, manyPlan, false).map((feature) => feature.slot)
    expect(new Set(slots.filter((slot) => slot != null)).size).toBe(8)
    expect(slots.filter((slot) => slot == null)).toHaveLength(1)
    expect(regionFillColor(null, 0, false)).toBe('#8a8a8a')
  })
})

describe('이름표', () => {
  it('주인마다 하나, 가장 넓은 다각형 가운데에', () => {
    const atlas = frankishAtlas()
    const features = buildRegionFeatures(atlas, 559, planColors(atlas, false), false)
    const labels = buildHolderLabels(features)
    const frank = labels.find((label) => label.holderId === 'F')!
    expect(labels).toHaveLength(1)
    expect(frank.regionCount).toBe(3)
    // 가장 넓은 r3(2×2, 남서쪽)의 가운데
    expect(frank.lat).toBeCloseTo(45)
    expect(frank.lng).toBeCloseTo(2)
  })
})

describe('분국 연표', () => {
  it('상위 왕국이 맨 위, 분국은 그 아래, 주인이 바뀐 해에 사건 이름', () => {
    const atlas = frankishAtlas()
    const timeline = buildPartitionTimeline(atlas, 'F', planColors(atlas, false), false)!
    expect(timeline.lanes.map((lane) => lane.holderId)).toEqual(['F', 'A', 'B'])
    // 481~511, 507~(열림), 558~561 → 하나로
    expect(timeline.lanes[0].spans).toEqual([{ start: 481, end: null }])
    expect(timeline.lanes[1].spans).toEqual([{ start: 511, end: 558 }])
    expect(timeline.changes.find((change) => change.year === 511)?.label).toBe('511년 분할')
  })

  it('분국이 없던 나라는 연표가 없다', () => {
    const atlas = frankishAtlas()
    expect(buildPartitionTimeline(atlas, 'V', planColors(atlas, false), false)).toBeNull()
  })
})

describe('분국 막대 이름표', () => {
  it('보유 메모의 " — " 앞부분을 이름표로 쓴다', () => {
    expect(holdingLabel('테우데리크 1세 — 511년 4분할')).toBe('테우데리크 1세')
    expect(holdingLabel('구분 기호 없는 메모')).toBeNull()
    expect(holdingLabel(null)).toBeNull()
  })

  it('겹치는 곳은 늦게 시작한 기록의 이름, 이웃한 같은 이름은 잇는다', () => {
    expect(
      labelSegments([
        { start: 511, end: 555, label: '테우데리크 1세' },
        { start: 531, end: 555, label: '테우데리크 1세' },
        { start: 534, end: 555, label: '테우데베르트 1세' },
        { start: 561, end: 613, label: '지기베르트 1세' },
        { start: 600, end: null, label: null },
      ]),
    ).toEqual([
      { start: 511, end: 534, label: '테우데리크 1세' },
      { start: 534, end: 555, label: '테우데베르트 1세' },
      { start: 561, end: 613, label: '지기베르트 1세' },
    ])
  })
})

describe('분국 소속 경계로 자르기', () => {
  const atlas = {
    partitions: [
      { parentId: 'F', parentName: '프랑크', memberId: 'I', memberName: '이탈리아', startYear: 781, endYear: 843 },
      { parentId: 'M', parentName: '중프랑크', memberId: 'I', memberName: '이탈리아', startYear: 843, endYear: 855 },
    ],
  }

  it('한 보유 기록을 시기별 상위 왕국 조각으로 나눈다', () => {
    const pieces = partitionPieces(atlas, { historicalCountryId: 'I', startYear: 781, endYear: 888 })
    expect(pieces.map((piece) => [piece.start, piece.end, piece.parent?.id ?? null])).toEqual([
      [781, 843, 'F'],
      [843, 855, 'M'],
      [855, 888, null],
    ])
  })

  it('소속 경계가 기록 밖이면 자르지 않는다', () => {
    const pieces = partitionPieces(atlas, { historicalCountryId: 'I', startYear: 790, endYear: 800 })
    expect(pieces).toEqual([{ start: 790, end: 800, parent: { id: 'F', name: '프랑크' } }])
  })
})
