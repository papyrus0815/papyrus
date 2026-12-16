import type { EventOverviewNode, EventRelationGraph } from '@/shared/api/event-overview'

import {
  buildCollectionConstellation3D,
  buildEgoConstellation3D,
  findShortestPath3D,
  traceCausalLineage3D,
} from './mindmap-3d.lib'

function makeNode(
  overrides: Partial<EventOverviewNode> & { id: string; title: string },
): EventOverviewNode {
  return {
    description: null,
    parentEventId: 'root-rev',
    depth: 1,
    startDate: null,
    startDatePrecision: 'DAY',
    endDate: null,
    endDatePrecision: 'DAY',
    location: null,
    locationLatitude: null,
    locationLongitude: null,
    locationNote: null,
    domain: 'POLITICS',
    type: null,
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

describe('mindmap-3d.lib', () => {
  it('단일 사건 3D 에고 마인드맵에서 원인·상위는 왼쪽(-X), 결과·하위는 오른쪽(+X), 2촌은 외곽 궤도에 배치한다', () => {
    const graph: EventRelationGraph = {
      centerId: 'ev-center',
      childrenTruncated: false,
      truncated: false,
      nodes: [
        {
          id: 'ev-center',
          title: '바스티유 습격',
          startDate: '1789-07-14',
          domain: 'POLITICS',
          kind: 'SINGLE',
          hop: 0,
          via: 'center',
          reachedFrom: null,
        },
        {
          id: 'ev-parent',
          title: '프랑스 혁명',
          startDate: '1789-05-05',
          domain: 'POLITICS',
          kind: 'COLLECTION',
          hop: 1,
          via: 'parent',
          reachedFrom: 'ev-center',
        },
        {
          id: 'ev-cause',
          title: '네케르 파면',
          startDate: '1789-07-11',
          domain: 'POLITICS',
          kind: 'SINGLE',
          hop: 1,
          via: 'relation',
          reachedFrom: 'ev-center',
        },
        {
          id: 'ev-effect',
          title: '봉건제 폐지 선언',
          startDate: '1789-08-04',
          domain: 'POLITICS',
          kind: 'SINGLE',
          hop: 1,
          via: 'relation',
          reachedFrom: 'ev-center',
        },
        {
          id: 'ev-hop2',
          title: '인간과 시민의 권리 선언',
          startDate: '1789-08-26',
          domain: 'POLITICS',
          kind: 'SINGLE',
          hop: 2,
          via: 'relation',
          reachedFrom: 'ev-effect',
        },
      ],
      relations: [
        {
          id: 'rel-cause',
          fromId: 'ev-cause',
          toId: 'ev-center',
          type: 'LED_TO',
          description: '민중 봉기 촉발',
        },
        {
          id: 'rel-effect',
          fromId: 'ev-center',
          toId: 'ev-effect',
          type: 'LED_TO',
          description: '혁명 전국 확산',
        },
        {
          id: 'rel-hop2',
          fromId: 'ev-effect',
          toId: 'ev-hop2',
          type: 'LED_TO',
          description: null,
        },
      ],
    }

    const model = buildEgoConstellation3D(graph, 2)
    const byId = new Map(model.nodes.map((item) => [item.id, item]))

    expect(byId.get('ev-center')!.posX).toBe(0)
    expect(byId.get('ev-parent')!.posX).toBeLessThan(0)
    expect(byId.get('ev-parent')!.posY).toBeGreaterThan(0.5)
    expect(byId.get('ev-cause')!.posX).toBeLessThan(0)
    expect(byId.get('ev-effect')!.posX).toBeGreaterThan(0)

    const hop1Dist = Math.hypot(
      byId.get('ev-effect')!.posX,
      byId.get('ev-effect')!.posZ,
    )
    const hop2Dist = Math.hypot(
      byId.get('ev-hop2')!.posX,
      byId.get('ev-hop2')!.posZ,
    )
    expect(hop2Dist).toBeGreaterThan(hop1Dist + 3)

    const lineage = traceCausalLineage3D(model, 'ev-center')
    expect([...lineage.ancestorNodeIds]).toEqual(['ev-cause'])
    expect(lineage.descendantNodeIds.has('ev-effect')).toBe(true)
    expect(lineage.descendantNodeIds.has('ev-hop2')).toBe(true)

    // 최단 순방향 인과 경로 추적: ev-cause → ev-center → ev-effect → ev-hop2
    const causalPath = findShortestPath3D(model, 'ev-cause', 'ev-hop2')
    expect(causalPath).not.toBeNull()
    expect(causalPath!.orderedNodeIds).toEqual([
      'ev-cause',
      'ev-center',
      'ev-effect',
      'ev-hop2',
    ])
  })

  it('대형 사건 3D 마인드맵에서 바닥 소속 가지, 공중 인과 아크, 공통 인물·국가 위성 및 위성 경유 최단 경로를 생성한다', () => {
    const sharedPerson = {
      personId: 'p-napoleon',
      name: '나폴레옹',
      surname: '보나파르트',
      middleName: null,
      nameDisplayOrder: 'WESTERN',
      defaultNameDisplayOrder: 'WESTERN',
      profileImageUrl: null,
      role: '사령관',
      sideId: null,
    }
    const sharedCountry = {
      key: 'c:fr',
      id: 'fr',
      kind: 'modern' as const,
      name: '프랑스',
      flagEmoji: '🇫🇷',
      role: 'INITIATOR',
      sideId: null,
    }

    const rootNode = makeNode({
      id: 'root-rev',
      parentEventId: null,
      depth: 0,
      kind: 'COLLECTION',
      title: '프랑스 혁명',
    })

    const branchNode = makeNode({
      id: 'branch-1',
      title: '국민공회기',
      kind: 'COLLECTION',
      depth: 1,
    })

    const subA = makeNode({
      id: 'ev-a',
      parentEventId: 'branch-1',
      depth: 2,
      title: '툴롱 포위전',
      startDate: '1793-09-18',
      persons: [sharedPerson],
      countries: [sharedCountry],
    })

    const subB = makeNode({
      id: 'ev-b',
      parentEventId: 'branch-1',
      depth: 2,
      title: '방데미에르 반란 진압',
      startDate: '1795-10-05',
      persons: [sharedPerson],
      countries: [sharedCountry],
    })

    const subC = makeNode({
      id: 'ev-c',
      parentEventId: 'root-rev',
      depth: 1,
      title: '브뤼메르 18일 쿠데타',
      startDate: '1799-11-09',
      persons: [sharedPerson],
    })

    const model = buildCollectionConstellation3D({
      root: rootNode,
      ordered: [branchNode, subA, subB, subC],
      relations: [
        {
          id: 'rel-ab',
          fromId: 'ev-a',
          toId: 'ev-b',
          type: 'LED_TO',
          description: null,
          external: null,
        },
        {
          id: 'rel-ext',
          fromId: 'ev-b',
          toId: 'ev-italian',
          type: 'LED_TO',
          description: null,
          external: {
            id: 'ev-italian',
            title: '이탈리아 원정',
            startDate: '1796-04-10',
            side: 'to',
          },
        },
      ],
      numberById: new Map([
        ['branch-1', '1'],
        ['ev-a', '1-1'],
        ['ev-b', '1-2'],
        ['ev-c', '2'],
      ]),
      colorOf: () => '#0d9488',
      includeActors: true,
    })

    const causalEdges = model.edges.filter((edge) => edge.kind === 'causal')
    const treeEdges = model.edges.filter((edge) => edge.kind === 'tree')
    expect(causalEdges).toHaveLength(2)
    expect(treeEdges.length).toBeGreaterThanOrEqual(4)

    expect(causalEdges[0].archLift).toBeGreaterThan(1.3)
    expect(treeEdges[0].archLift).toBeLessThan(0.2)

    const personSat = model.nodes.find((item) => item.kind === 'actor-person')
    const countrySat = model.nodes.find((item) => item.kind === 'actor-country')
    expect(personSat).toBeDefined()
    expect(personSat!.openable).toBe(true)
    expect(countrySat).toBeDefined()
    expect(countrySat!.openable).toBe(true)

    // 직접 인과선이 없는 ev-a와 ev-c 사이의 최단 브리지가 공통 인물 위성(person:p-napoleon)을 통해 2홉으로 연결된다
    const bridgePath = findShortestPath3D(model, 'ev-a', 'ev-c')
    expect(bridgePath).not.toBeNull()
    expect(bridgePath!.orderedNodeIds).toEqual([
      'ev-a',
      'person:p-napoleon',
      'ev-c',
    ])
  })

  it('하위 묶음(COLLECTION)이 없어도 루트 시기 구분(phases)이 있으면 360° 시기 가지 섹터로 자동 구획한다', () => {
    const rootWithPhases = makeNode({
      id: 'root-war',
      parentEventId: null,
      depth: 0,
      kind: 'COLLECTION',
      title: '보불전쟁',
      phases: [
        {
          id: 'ph-1',
          order: 0,
          title: '제국 붕괴기',
          startEra: 'AD',
          startYear: 1870,
          startMonth: 7,
          startDay: null,
          endEra: 'AD',
          endYear: 1870,
          endMonth: 9,
          endDay: 4,
        },
        {
          id: 'ph-2',
          order: 1,
          title: '국방정부 항전기',
          startEra: 'AD',
          startYear: 1870,
          startMonth: 9,
          startDay: 5,
          endEra: 'AD',
          endYear: 1871,
          endMonth: 5,
          endDay: null,
        },
      ],
    })

    const earlyBattle = makeNode({
      id: 'ev-sedan',
      parentEventId: 'root-war',
      title: '스당 전투',
      startDate: '1870-09-01',
    })
    const lateSiege = makeNode({
      id: 'ev-paris',
      parentEventId: 'root-war',
      title: '파리 포위전',
      startDate: '1870-09-19',
    })

    const model = buildCollectionConstellation3D({
      root: rootWithPhases,
      ordered: [earlyBattle, lateSiege],
      relations: [],
      numberById: new Map([
        ['ev-sedan', '1'],
        ['ev-paris', '2'],
      ]),
      colorOf: () => null,
    })

    const phaseBranches = model.nodes.filter((item) => item.kind === 'branch')
    expect(phaseBranches).toHaveLength(2)
    expect(phaseBranches.map((item) => item.number)).toEqual(['1기', '2기'])
  })
})
