import {
  AiEventFormGroundingService,
  nameKey,
  nameKeys,
  parseDraftYear,
} from './ai-event-form-grounding.service'

function hit(overrides: Record<string, unknown>) {
  return {
    refKey: 'C1',
    chunkId: 'chunk',
    docKind: 'EVENT_SECTION',
    subjectId: 'subject',
    title: '제목',
    locator: null,
    snippet: '',
    sourceTier: null,
    isSecret: false,
    yearLabel: null,
    score: 1,
    denseScore: 1,
    sparseScore: 1,
    ...overrides,
  }
}

function createService(hits: unknown[] | Error) {
  const vectorService = {
    searchHybrid: jest.fn(() =>
      hits instanceof Error ? Promise.reject(hits) : Promise.resolve(hits),
    ),
  }
  return { service: new AiEventFormGroundingService(vectorService as never), vectorService }
}

describe('nameKey · parseDraftYear', () => {
  it('여러 낱말 이름은 마지막 낱말로도 대조한다', () => {
    expect(nameKeys('해리 S. 트루먼')).toEqual(['해리s트루먼', '트루먼'])
    expect(nameKeys('강희제')).toEqual(['강희제'])
    // '1세'는 다른 군주(알렉산드르 1세)와 겹친다
    expect(nameKeys('표트르 1세')).toEqual(['표트르1세'])
  })

  it('괄호 원어·띄어쓰기·가운뎃점 차이를 같은 이름으로 본다', () => {
    expect(nameKey('신 헌(申櫶)')).toBe(nameKey('신헌'))
    expect(nameKey('장 프랑수아 제르비용')).toBe(nameKey('장프랑수아·제르비용'))
  })

  it('초안 시작일에서 연도를 읽는다(기원전 포함)', () => {
    expect(parseDraftYear('1876-02-27')).toEqual({ year: 1876, isBc: false })
    expect(parseDraftYear('-0480-09-01')).toEqual({ year: 480, isBc: true })
    expect(parseDraftYear('')).toBeNull()
    expect(parseDraftYear(null)).toBeNull()
  })
})

describe('AiEventFormGroundingService.findGrounding', () => {
  it('초안의 시기·인물·참여국이 어느 근거에 나오는지 짚고, 없는 것은 비워 둔다', async () => {
    const { service, vectorService } = createService([
      hit({ title: '강화도 조약 체결 과정', snippet: '1876년 2월 신헌과 구로다 기요타카가 연무당에서 회담했다.' }),
      hit({ title: '조일수호조규 제1관', docKind: 'TREATY_TERM', snippet: '조선국은 자주의 나라로서 일본국과 평등한 권리를 보유한다.' }),
      hit({ title: '운요호 사건', snippet: '18760명의 병력이라는 오기는 없다. 1875년 일본 군함 운요호가 강화도에 접근했다.' }),
    ])
    const result = await service.findGrounding(
      {
        title: '강화도 조약',
        startDate: '1876-02-27',
        personNames: ['신 헌(申櫶)', '구로다 기요타카', '윤자승', '신헌'],
        countryNames: ['조선', '일본'],
      },
      'acc-1',
    )

    const [searchParams] = vectorService.searchHybrid.mock.calls[0] as unknown as [
      { query: string; actorAccountId: string; signedCutoffYear: number | null },
    ]
    expect(searchParams.query).toContain('강화도 조약')
    expect(searchParams.query).toContain('1876년')
    expect(searchParams.actorAccountId).toBe('acc-1')
    expect(searchParams.signedCutoffYear).toBeNull()

    // 제목 낱말 하나('강화도')나 참여국 이름만 나오는 기록은 근거로 치지 않는다
    expect(result.refs.map((ref) => ref.title)).toEqual(['강화도 조약 체결 과정'])
    expect(result.checks).toEqual([
      { kind: 'date', label: '1876년', refKeys: ['G1'] },
      // 같은 사람의 다른 표기는 한 번만
      { kind: 'person', label: '신 헌(申櫶)', refKeys: ['G1'] },
      { kind: 'person', label: '구로다 기요타카', refKeys: ['G1'] },
      { kind: 'person', label: '윤자승', refKeys: [] },
      { kind: 'country', label: '조선', refKeys: [] },
      { kind: 'country', label: '일본', refKeys: [] },
    ])
  })

  it('느슨한 검색 결과는 버리고, 성만 나와도 인물 근거로 친다', async () => {
    const { service } = createService([
      hit({ title: '파리 조약 체결', docKind: 'TREATY_TERM', snippet: '1763년 2월 10일 프랑스 파리에서 영국과 프랑스가 서명했다.' }),
      hit({ title: '맥아더 해임', snippet: '1951-04-11 트루먼 대통령이 맥아더 UN군 사령관 겸 SCAP을 해임했다.' }),
      hit({ title: '태평양 전쟁 종결', snippet: '1945년 8월 미국은 일본의 항복을 받았다.' }),
    ])
    const result = await service.findGrounding(
      {
        title: '트루먼의 맥아더 SCAP 임명',
        startDate: '1945-08-14',
        personNames: ['해리 S. 트루먼', '더글러스 맥아더', '조지 C. 마셜'],
        countryNames: ['미국', '일본'],
      },
      undefined,
    )
    expect(result.refs.map((ref) => ref.title)).toEqual(['맥아더 해임', '태평양 전쟁 종결'])
    expect(result.checks).toEqual([
      { kind: 'date', label: '1945년', refKeys: ['G2'] },
      { kind: 'person', label: '해리 S. 트루먼', refKeys: ['G1'] },
      { kind: 'person', label: '더글러스 맥아더', refKeys: ['G1'] },
      { kind: 'person', label: '조지 C. 마셜', refKeys: [] },
      { kind: 'country', label: '미국', refKeys: ['G2'] },
      { kind: 'country', label: '일본', refKeys: ['G2'] },
    ])
  })

  it('검색이 실패해도 오류 대신 근거 없음으로 돌려준다', async () => {
    const { service } = createService(new Error('qdrant down'))
    const result = await service.findGrounding(
      { title: '강화도 조약', startDate: '1876-02-27', personNames: ['신헌'] },
      undefined,
    )
    expect(result.refs).toEqual([])
    expect(result.checks.every((check) => check.refKeys.length === 0)).toBe(true)
  })

  it('제목이 없으면 찾지 않는다', async () => {
    const { service, vectorService } = createService([])
    const result = await service.findGrounding({ title: '  ' }, undefined)
    expect(result).toMatchObject({ refs: [], checks: [] })
    expect(vectorService.searchHybrid).not.toHaveBeenCalled()
  })

  it('Qdrant 색인에 아직 없더라도 DB에 등록된 인물·역사국가 정본이 사건 연대를 포괄하면 근거로 보완한다', async () => {
    const vectorService = {
      searchHybrid: jest.fn().mockResolvedValue([]),
    }
    const prisma = {
      person: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p-arnulf',
            name: '아르눌프',
            surname: null,
            middleName: null,
            originalName: 'Arnulf von Kärnten',
            nameDisplayOrder: null,
            biography: '동프랑크 왕국의 국왕이자 신성 로마 황제.',
            birthEra: 'AD',
            birthDate: new Date('0850-01-01T00:00:00.000Z'),
            deathEra: 'AD',
            deathDate: new Date('0899-12-08T00:00:00.000Z'),
            floruitEra: null,
            floruitStartYear: null,
            floruitEndYear: null,
          },
        ]),
      },
      historicalCountry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'hc-east-francia',
            name: '동프랑크 왕국',
            enName: 'East Francia',
            description: '베르됭 조약 이후 성립한 카롤루스 왕조 왕국.',
            history: null,
            startEra: 'AD',
            startYear: 843,
            endEra: 'AD',
            endYear: 962,
          },
        ]),
      },
    }
    const service = new AiEventFormGroundingService(
      vectorService as never,
      prisma as never,
    )
    const result = await service.findGrounding(
      {
        title: '동프랑크-마자르 동맹',
        startDate: '0892-07-01',
        personNames: ['아르눌프', '쿠르산'],
        countryNames: ['동프랑크 왕국', '마자르 연맹'],
      },
      'acc-1',
    )

    expect(result.refs.map((r) => r.docKind)).toEqual([
      'PERSON_RECORD',
      'POLITY_RECORD',
    ])
    expect(result.checks).toEqual([
      { kind: 'date', label: '892년', refKeys: ['G1', 'G2'] },
      { kind: 'person', label: '아르눌프', refKeys: ['G1'] },
      { kind: 'person', label: '쿠르산', refKeys: [] },
      { kind: 'country', label: '동프랑크 왕국', refKeys: ['G1', 'G2'] },
      { kind: 'country', label: '마자르 연맹', refKeys: [] },
    ])
    // 인물·국가는 계정별 소유 — 요청 계정의 기록만 읽는다
    expect(prisma.person.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ accountId: 'acc-1' }) }),
    )
    expect(prisma.historicalCountry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ accountId: 'acc-1' }) }),
    )
  })

  it('요청 계정을 모르면 DB 인물·국가 기록을 근거로 읽지 않는다(남의 계정 기록 노출 방지)', async () => {
    const vectorService = { searchHybrid: jest.fn().mockResolvedValue([]) }
    const prisma = {
      person: { findMany: jest.fn().mockResolvedValue([]) },
      historicalCountry: { findMany: jest.fn().mockResolvedValue([]) },
    }
    const service = new AiEventFormGroundingService(vectorService as never, prisma as never)
    await service.findGrounding(
      { title: '바이에른 계승 전쟁', startDate: '1778-07-03', countryNames: ['프로이센 왕국'] },
      undefined,
    )
    expect(prisma.person.findMany).not.toHaveBeenCalled()
    expect(prisma.historicalCountry.findMany).not.toHaveBeenCalled()
  })
})
