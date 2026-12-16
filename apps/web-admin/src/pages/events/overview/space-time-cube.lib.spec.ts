import type { EventOverviewNode } from '@/shared/api/event-overview'

import { buildSpaceTimeCubeModel } from './space-time-cube.lib'

function makeOverviewNode(
  overrides: Partial<EventOverviewNode> & { id: string; title: string },
): EventOverviewNode {
  return {
    description: null,
    parentEventId: 'root-war',
    depth: 1,
    startDate: null,
    startDatePrecision: 'DAY',
    endDate: null,
    endDatePrecision: 'DAY',
    location: null,
    locationLatitude: null,
    locationLongitude: null,
    locationNote: null,
    domain: 'MILITARY',
    type: 'BATTLE',
    kind: 'SINGLE',
    countries: [],
    persons: [],
    sides: [],
    metrics: [],
    contextLinks: [],
    sectionCount: 0,
    imageCount: 0,
    hasBackground: false,
    hasAftermath: false,
    phaseId: null,
    phases: [],
    ...overrides,
  }
}

describe('space-time-cube.lib', () => {
  it('시간 순서에 따라 수직 높이(posY)가 단조 증가하고 정밀/폴백 좌표를 정규화한다', () => {
    const rootNode = makeOverviewNode({
      id: 'root-war',
      parentEventId: null,
      depth: 0,
      kind: 'COLLECTION',
      title: '보불전쟁',
      startDate: '1870-07-19',
      endDate: '1871-05-10',
    })

    const orderedNodes: EventOverviewNode[] = [
      makeOverviewNode({
        id: 'ev-1',
        title: '스당 전투',
        startDate: '1870-09-01',
        endDate: '1870-09-02',
        location: '스당',
        locationLatitude: 49.7019,
        locationLongitude: 4.9403,
      }),
      makeOverviewNode({
        id: 'ev-2',
        title: '파리 포위전',
        startDate: '1870-09-19',
        endDate: '1871-01-28',
        location: '파리',
        locationLatitude: 48.8566,
        locationLongitude: 2.3522,
      }),
      makeOverviewNode({
        id: 'ev-3',
        title: '독일 제국 선포 (좌표 미입력)',
        startDate: '1871-01-18',
        countries: [
          {
            key: 'c:fr',
            kind: 'modern',
            id: 'fr',
            name: '프랑스',
            flagEmoji: null,
            role: 'TARGET',
            sideId: null,
          },
        ],
      }),
    ]

    const model = buildSpaceTimeCubeModel({
      root: rootNode,
      ordered: orderedNodes,
      numberById: new Map([
        ['ev-1', '1'],
        ['ev-2', '2'],
        ['ev-3', '3'],
      ]),
      dateLabelById: new Map([
        ['ev-1', '1870.9.1'],
        ['ev-2', '1870.9.19 ~ 1871.1.28'],
        ['ev-3', '1871.1.18'],
      ]),
      colorOf: () => '#0d9488',
      phases: [
        {
          id: 'ph-1',
          order: 0,
          title: '제국 붕괴기',
          startEra: 'AD',
          startYear: 1870,
          startMonth: 7,
        },
        {
          id: 'ph-2',
          order: 1,
          title: '국방정부 항전기',
          startEra: 'AD',
          startYear: 1870,
          startMonth: 9,
        },
      ],
      relations: [
        {
          id: 'rel-1',
          fromId: 'ev-1',
          toId: 'ev-2',
          type: 'LED_TO',
          description: null,
          external: null,
        },
        {
          id: 'rel-2',
          fromId: 'ev-2',
          toId: 'outside-ev',
          type: 'LED_TO',
          description: null,
          external: {
            id: 'outside-ev',
            title: '파리 코뮌',
            startDate: '1871-03-18',
            side: 'to',
          },
        },
      ],
    })

    expect(model.nodes).toHaveLength(3)
    expect(model.exactCount).toBe(2)
    expect(model.approximatedCount).toBe(1)

    // 시간 순서에 따른 수직 상승(Y축) 검증
    expect(model.nodes[0].posY).toBeLessThan(model.nodes[1].posY)
    expect(model.nodes[1].posY).toBeLessThan(model.nodes[2].posY)
    // 포위전은 장기 지속 사건이므로 endPosY가 시작 posY보다 높다
    expect(model.nodes[1].endPosY).toBeGreaterThan(model.nodes[1].posY)

    // 동쪽(스당 4.94°E)은 서쪽(파리 2.35°E)보다 +X 방향에 놓이고, 북쪽(스당 49.70°N)은 -Z 방향에 놓인다
    expect(model.nodes[0].posX).toBeGreaterThan(model.nodes[1].posX)
    expect(model.nodes[0].posZ).toBeLessThan(model.nodes[1].posZ)

    // 시기(Phase) 층위면 및 내부 인과 브리지 추출 검증
    expect(model.slices).toHaveLength(2)
    expect(model.slices[0].isPhase).toBe(true)
    expect(model.causalBridges).toHaveLength(1)
    expect(model.causalBridges[0].fromId).toBe('ev-1')
    expect(model.causalBridges[0].toId).toBe('ev-2')
  })
})
