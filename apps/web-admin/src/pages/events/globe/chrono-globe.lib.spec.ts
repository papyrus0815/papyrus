import {
  buildCountryCoordinateIndex,
  buildGlobeArcs,
  buildGlobeBeacons,
  buildGlobeMilestones,
  extractSignedYearSpan,
  filterBeaconsByYear,
  greatCircleRadians,
  latLngToCartesian,
} from './chrono-globe.lib'

describe('chrono-globe.lib', () => {
  it('정밀 좌표 → 참여국(역사/현대) → 상위 사건 순으로 좌표를 폴백한다', () => {
    const countryCoords = buildCountryCoordinateIndex(
      [{ id: 'kr', name: '대한민국', latitude: 37.5665, longitude: 126.978 }],
      [{ id: 'joseon', name: '조선', latitude: 37.5796, longitude: 126.977 }],
    )

    const beacons = buildGlobeBeacons(
      [
        {
          id: 'ev-exact',
          title: '사라예보 사건',
          domain: 'POLITICS',
          location: '사라예보',
          locationLatitude: 43.8563,
          locationLongitude: 18.4131,
          startDate: '1914-06-28',
        },
        {
          id: 'ev-country',
          title: '프랑스 혁명',
          domain: 'POLITICS',
          kind: 'COLLECTION',
          descendantCount: 12,
          startDate: '1789-07-14',
          endDate: '1799-11-09',
          relatedCountries: [{ id: 'fr', name: '프랑스', role: 'TARGET' }],
        },
        {
          id: 'ev-parent',
          title: '바스티유 습격',
          domain: 'POLITICS',
          parentEventId: 'ev-country',
          startDate: '1789-07-14',
        },
      ],
      countryCoords,
    )

    expect(beacons).toHaveLength(3)
    const exactBeacon = beacons.find((item) => item.id === 'ev-exact')!
    const countryBeacon = beacons.find((item) => item.id === 'ev-country')!
    const parentBeacon = beacons.find((item) => item.id === 'ev-parent')!

    expect(exactBeacon.precision).toBe('exact')
    expect(exactBeacon.lat).toBeCloseTo(43.8563, 3)

    expect(countryBeacon.precision).toBe('country')
    expect(countryBeacon.rawLat).toBeCloseTo(48.8566, 2)
    expect(countryBeacon.pillarHeight).toBeGreaterThan(exactBeacon.pillarHeight)

    expect(parentBeacon.precision).toBe('parent')
    // 동일 클러스터(파리) 내 두 번째 사건은 황금각 나선 오프셋으로 겹치지 않는다
    expect(
      Math.hypot(
        parentBeacon.lat - countryBeacon.lat,
        parentBeacon.lng - countryBeacon.lng,
      ),
    ).toBeGreaterThan(0.1)
  })

  it('기원전(BC) 음수 연도와 기간 스팬을 정확히 파싱하고 연도별 활성/점화 비콘을 거른다', () => {
    const bcSpan = extractSignedYearSpan('-0218-05-01', '-0201-10-01')
    expect(bcSpan.startYear).toBe(-218)
    expect(bcSpan.endYear).toBe(-201)
    expect(bcSpan.yearLabel).toBe('BC 218 ~ BC 201')

    const beacons = buildGlobeBeacons(
      [
        {
          id: 'punic-2',
          title: '제2차 포에니 전쟁',
          domain: 'MILITARY',
          type: 'WAR',
          startDate: '-0218-05-01',
          endDate: '-0201-10-01',
          locationLatitude: 41.9,
          locationLongitude: 12.5,
        },
        {
          id: 'ww1',
          title: '제1차 세계 대전',
          domain: 'MILITARY',
          type: 'WAR',
          startDate: '1914-07-28',
          endDate: '1918-11-11',
          locationLatitude: 48.8,
          locationLongitude: 2.3,
        },
      ],
      new Map(),
    )

    const atStart = filterBeaconsByYear(beacons, -218)
    expect(atStart.active.map((item) => item.id)).toEqual(['punic-2'])
    expect(atStart.ignitedIds.has('punic-2')).toBe(true)

    const midWar = filterBeaconsByYear(beacons, -210)
    expect(midWar.active.map((item) => item.id)).toEqual(['punic-2'])
    expect(midWar.ignitedIds.has('punic-2')).toBe(false)
  })

  it('구면 직교 좌표 변환이 단위 구 반지름과 극점/적도 축을 보존한다', () => {
    const northPole = latLngToCartesian(90, 0, 1)
    expect(northPole.posY).toBeCloseTo(1, 5)
    expect(Math.hypot(northPole.posX, northPole.posY, northPole.posZ)).toBeCloseTo(1, 5)

    const antiPodalRadians = greatCircleRadians(0, 0, 0, 180)
    expect(antiPodalRadians).toBeCloseTo(Math.PI, 4)
  })

  it('인과 도미노(원인/결과) · 하위 전선 이동 · 무력 교전 3D 탄도 아크를 생성한다', () => {
    const sourceEvents = [
      {
        id: 'sarajevo',
        title: '사라예보 사건',
        domain: 'POLITICS' as const,
        startDate: '1914-06-28',
        locationLatitude: 43.8563,
        locationLongitude: 18.4131,
      },
      {
        id: 'ww1',
        title: '제1차 세계 대전',
        domain: 'MILITARY' as const,
        type: 'WAR' as const,
        kind: 'COLLECTION' as const,
        startDate: '1914-07-28',
        endDate: '1918-11-11',
        locationLatitude: 52.52,
        locationLongitude: 13.405,
        relatedCountries: [
          { id: 'de', name: '독일', role: 'INITIATOR' },
          { id: 'fr', name: '프랑스', role: 'TARGET' },
        ],
      },
      {
        id: 'marne',
        title: '마른 전투',
        domain: 'MILITARY' as const,
        type: 'BATTLE' as const,
        parentEventId: 'ww1',
        startDate: '1914-09-05',
        locationLatitude: 48.95,
        locationLongitude: 3.1,
      },
      {
        id: 'verdun',
        title: '베르됭 전투',
        domain: 'MILITARY' as const,
        type: 'BATTLE' as const,
        parentEventId: 'ww1',
        startDate: '1916-02-21',
        locationLatitude: 49.16,
        locationLongitude: 5.38,
      },
    ]

    const beacons = buildGlobeBeacons(sourceEvents, new Map())
    const sourceById = new Map(sourceEvents.map((item) => [item.id, item]))
    const beaconsById = new Map(beacons.map((item) => [item.id, item]))

    const arcs = buildGlobeArcs({
      visibleBeacons: beacons,
      sourceEventsById: sourceById,
      countryCoords: new Map(),
      allBeaconsById: beaconsById,
      selectedEventId: 'ww1',
      selectedRelations: [
        {
          id: 'rel-1',
          direction: 'incoming',
          relationLabel: '직접 촉발',
          counterpartId: 'sarajevo',
        },
      ],
    })

    expect(arcs.some((arc) => arc.kind === 'causal-in')).toBe(true)
    expect(arcs.some((arc) => arc.kind === 'campaign')).toBe(true)
    expect(arcs.some((arc) => arc.kind === 'conflict')).toBe(true)

    const milestoneSummary = buildGlobeMilestones(beacons)
    expect(milestoneSummary.minYear).toBe(1914)
    expect(milestoneSummary.maxYear).toBe(1918)
    expect(milestoneSummary.milestones.length).toBeGreaterThan(0)
  })
})
