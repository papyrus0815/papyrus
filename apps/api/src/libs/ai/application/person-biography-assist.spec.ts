import { AiPersonBiographyService } from './ai-person-biography.service'
import {
  formatExistingSectionsForPrompt,
  htmlToPlainText,
  normalizePersonBiographySections,
  personBiographySystemInstruction,
  toParagraphHtml,
} from './person-biography-assist'

const longText = (seed: string) => `${seed} `.repeat(30).trim()

describe('person-biography-assist', () => {
  it('HTML ↔ 평문: 문단·줄바꿈·엔티티를 살린다', () => {
    expect(htmlToPlainText('<p>가 &amp; 나</p><p>다<br/>라&nbsp;마</p>')).toBe(
      '가 & 나\n다\n라 마',
    )
    expect(toParagraphHtml('첫째\\n\\n둘째')).toBe('<p>첫째</p><p>둘째</p>')
    expect(toParagraphHtml('첫 <문단>\n이어짐\n\n둘째')).toBe(
      '<p>첫 &lt;문단&gt;<br/>이어짐</p><p>둘째</p>',
    )
  })

  it('기존 단락은 600자씩, 합계 6000자까지만 프롬프트에 싣는다', () => {
    const lines = formatExistingSectionsForPrompt([
      { title: '생애', content: `<p>${'가'.repeat(700)}</p>` },
      { title: '', content: '' },
      ...Array.from({ length: 12 }, (_, index) => ({
        title: `단락 ${index}`,
        content: '나'.repeat(600),
      })),
    ])
    expect(lines[0]).toBe(`- 「생애」 ${'가'.repeat(600)}…`)
    expect(lines.length).toBe(10)
  })

  it('정리: 짧은·빈 단락과 마크다운을 걷어 내고 유형을 확인한다', () => {
    const result = normalizePersonBiographySections(
      [
        { title: '## 출생과 성장 (1545–1576)', sectionType: 'life', content: `**한성** 건천동에서 태어났다. ${longText('성장')}` },
        { title: '짧음', sectionType: 'life', content: '한 줄.' },
        { title: '', sectionType: 'life', content: longText('제목 없음') },
        { title: '이상한 유형', sectionType: 'WHATEVER', content: longText('본문') },
        'not-an-object',
      ],
      { mode: 'write' },
    )
    expect(result.map((section) => [section.title, section.sectionType])).toEqual([
      ['출생과 성장 (1545–1576)', 'life'],
      ['이상한 유형', 'narrative'],
    ])
    expect(result[0].contentHtml.startsWith('<p>한성 건천동에서')).toBe(true)
  })

  it('보강: 기존과 같은 제목(시기 괄호 무시)과 응답 안의 중복은 버리고 3개까지만', () => {
    const result = normalizePersonBiographySections(
      [
        { title: '임진왜란 (1592–1598)', sectionType: 'life', content: longText('중복') },
        { title: '평가', sectionType: 'evaluation', content: longText('중복') },
        { title: '백의종군', sectionType: 'life', content: longText('백의종군 서술') },
        { title: '백의종군', sectionType: 'life', content: longText('중복 제목 서술') },
        { title: '난중일기', sectionType: 'achievement', content: longText('난중일기 서술') },
        { title: '거북선', sectionType: 'achievement', content: longText('거북선 서술') },
        { title: '일화', sectionType: 'anecdote', content: longText('일화 서술') },
      ],
      { mode: 'enrich', existingTitles: ['임진왜란', ' 평가 '] },
    )
    expect(result.map((section) => section.title)).toEqual(['백의종군', '난중일기', '거북선'])
  })

  it('작성/보강 지시문이 다르다', () => {
    expect(personBiographySystemInstruction('write')).toContain('작성 대상: 전기 전체')
    expect(personBiographySystemInstruction('enrich')).toContain('반복하지 말고')
  })
})

describe('AiPersonBiographyService', () => {
  const personRow = {
    name: '순신',
    surname: '이',
    middleName: null,
    nameDisplayOrder: 'korean',
    originalName: '李舜臣',
    gender: 'MALE',
    isAlive: false,
    birthEra: 'AD',
    birthDate: new Date(Date.UTC(1545, 3, 28)),
    deathEra: 'AD',
    deathDate: new Date(Date.UTC(1598, 11, 16)),
    floruitEra: null,
    floruitStartYear: null,
    floruitEndYear: null,
    deathType: 'BATTLE',
    deathCause: '노량해전 유탄',
    birthPlaceText: null,
    birthPlaceHistoricalLabel: '한성부 건천동',
    deathPlaceText: null,
    deathPlaceHistoricalLabel: null,
    biography: null,
    nicknames: [{ nickname: '충무' }],
    dynasty: { name: '덕수 이씨' },
    country: null,
    historicalCountry: { name: '조선' },
    religion: null,
    job: { title: '무신' },
    father: { name: '정', surname: '이', middleName: null, nameDisplayOrder: 'korean' },
    mother: null,
    spouseRelationsAsPerson: [],
    spouseRelationsAsSpouse: [],
    GovernmentTenures: [
      {
        title: '삼도수군통제사',
        regnalName: null,
        startEra: 'AD',
        startYear: 1593,
        endEra: 'AD',
        endYear: 1597,
        positionDefinition: { title: '삼도수군통제사' },
      },
    ],
    PersonEvent: [
      { role: '조선 수군 지휘관', event: { title: '한산도 대첩', startEra: 'AD', startYear: 1592 } },
    ],
    personHumanRelationshipsFrom: [
      {
        relationshipType: 'GENERAL',
        note: '천거',
        toPerson: { name: '성룡', surname: '류', middleName: null, nameDisplayOrder: 'korean' },
      },
    ],
    personHumanRelationshipsTo: [],
    biographySections: [{ title: '임진왜란', content: '<p>한산도에서 이겼다.</p>' }],
  }

  const createService = (options: { geminiText?: string; geminiError?: Error } = {}) => {
    const prisma = { person: { findUnique: jest.fn().mockResolvedValue(personRow) } }
    const generateTextOrJson = options.geminiError
      ? jest.fn().mockRejectedValue(options.geminiError)
      : jest.fn().mockResolvedValue({
          text: options.geminiText ?? '{"sections":[]}',
          modelName: 'gemini-3-flash-preview',
          requestedModel: 'gemini-3-flash-preview',
          fallbackNotice: null,
        })
    const gemini = { isConfigured: () => true, generateTextOrJson }
    const securityAudit = {
      preparePiiSession: jest.fn(async (text: string) => ({
        maskedText: text,
        redactedCount: 0,
        categories: [],
        restoreMap: new Map(),
      })),
      recordAudit: jest.fn().mockResolvedValue(undefined),
    }
    const service = new AiPersonBiographyService(
      prisma as never,
      gemini as never,
      securityAudit as never,
      { align: async (text: string) => text } as never,
    )
    return { service, prisma, generateTextOrJson, securityAudit }
  }

  it('보강: 등록된 정보·기존 단락·사용자 요청을 프롬프트에 싣고, 기존과 같은 제목은 버린다', async () => {
    const { service, generateTextOrJson, securityAudit } = createService({
      geminiText: JSON.stringify({
        sections: [
          { title: '임진왜란 (1592)', sectionType: 'life', content: longText('중복') },
          { title: '백의종군과 재기 (1597)', sectionType: 'life', content: longText('백의종군') },
        ],
      }),
    })

    const res = await service.assistPersonBiography(
      { personId: 'p-yi', mode: 'enrich', focusPrompt: '백의종군 시기를 자세히' },
      'acc-1',
    )

    expect(res.mode).toBe('enrich')
    expect(res.sections.map((section) => section.title)).toEqual(['백의종군과 재기 (1597)'])
    expect(res.errorDetail).toBeNull()
    const prompt = generateTextOrJson.mock.calls[0][0].userPrompt as string
    expect(prompt).toContain('이름: 이순신 (李舜臣)')
    expect(prompt).toContain('생몰: 1545년 – 1598년')
    expect(prompt).toContain('재위·재임: 삼도수군통제사 1593–1597')
    expect(prompt).toContain('관련 사건: 한산도 대첩 (1592) — 조선 수군 지휘관')
    expect(prompt).toContain('인간관계: 류성룡: 천거')
    expect(prompt).toContain('[기존 전기 단락]\n- 「임진왜란」 한산도에서 이겼다.')
    expect(prompt).toMatch(/\[사용자 요청\]\n[\s\S]*백의종군 시기를 자세히/)
    expect(securityAudit.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ referencedEntityIds: ['p-yi'] }),
    )
  })

  it('호출이 실패하면 단락 없이 까닭을 돌려준다', async () => {
    const { service } = createService({ geminiError: new Error('시간 초과') })
    const res = await service.assistPersonBiography({ personId: 'p-yi' }, undefined)
    expect(res.mode).toBe('write')
    expect(res.sections).toEqual([])
    expect(res.errorDetail).toBe('AI 호출에 실패했습니다: 시간 초과')
  })

  it('인물이 없으면 거절한다', async () => {
    const { service, prisma } = createService()
    prisma.person.findUnique.mockResolvedValue(null)
    await expect(
      service.assistPersonBiography({ personId: 'nope' }, undefined),
    ).rejects.toThrow('인물 정보를 찾을 수 없습니다.')
  })
})
