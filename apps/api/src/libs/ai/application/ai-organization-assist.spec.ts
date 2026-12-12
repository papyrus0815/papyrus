import {
  AiOrganizationAssistService,
  normalizeOrganizationAssistName,
} from './ai-organization-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

function createService(
  geminiJson: Record<string, unknown> | null,
  options?: { configured?: boolean },
) {
  const persons = [
    { id: 'p-acheson', name: '딘 애치슨' },
    { id: 'p-ismay', name: '헤이스팅스 이즈메이' },
    { id: 'p-robes-1', name: '로베스피에르' },
    { id: 'p-robes-2', name: '로베스피에르' },
  ]
  const prisma = {
    aiAuditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    // 개인정보 가명 처리(보안 감사)도 인물 목록을 본다 — 이름 조건이 있으면 그 이름만
    person: {
      findMany: jest.fn().mockImplementation((args?: { where?: { name?: { in: string[] } } }) =>
        Promise.resolve(
          args?.where?.name?.in
            ? persons.filter((person) => args.where!.name!.in.includes(person.name))
            : [],
        ),
      ),
    },
    historicalCountry: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'hc-west-germany', name: '서독', startEra: 'AD', startYear: 1949, endEra: 'AD', endYear: 1990 },
        { id: 'hc-france-1', name: '프랑스 제1공화국', startEra: 'AD', startYear: 1792, endEra: 'AD', endYear: 1804 },
        { id: 'hc-kingdom-old', name: '이탈리아 왕국', startEra: 'AD', startYear: 781, endEra: 'AD', endYear: 962 },
        { id: 'hc-kingdom-new', name: '이탈리아 왕국', startEra: 'AD', startYear: 1861, endEra: 'AD', endYear: 1946 },
      ]),
    },
    country: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'c-us', name: '미국' },
        { id: 'c-uk', name: '영국' },
        { id: 'c-france', name: '프랑스' },
        { id: 'c-italy', name: '이탈리아' },
      ]),
    },
    organization: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'org-nato', name: '북대서양조약기구', shortName: null, aliases: [{ name: 'NATO' }] },
      ]),
    },
  }
  const geminiClient = {
    isConfigured: jest.fn().mockReturnValue(options?.configured ?? true),
    generateTextOrJson: jest.fn().mockResolvedValue({
      text: geminiJson ? JSON.stringify(geminiJson) : 'not json',
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
    }),
  }
  const service = new AiOrganizationAssistService(
    prisma as never,
    geminiClient as never,
    new AiSecurityAuditService(prisma as never),
  )
  return { service, geminiClient, prisma }
}

const natoJson = {
  type: 'MILITARY_ALLIANCE',
  belongsElsewhere: null,
  name: '북대서양 조약 기구',
  shortName: 'NATO',
  localName: 'North Atlantic Treaty Organization',
  scope: 'REGIONAL',
  foundedYear: 1949,
  dissolvedYear: null,
  description: '1949년 북대서양 조약으로 출범한 집단 방위 기구이다.',
  seatHistoricalCountryName: null,
  seatCountryName: null,
  countryMemberships: [
    { name: '미국', kind: 'MODERN', role: 'FOUNDER' },
    { name: '영국', kind: 'MODERN', role: 'FOUNDER' },
    { name: '서독(1949–1990)', kind: 'HISTORICAL', role: 'MEMBER' },
    { name: '미국', kind: 'MODERN', role: 'MEMBER' },
    { name: '룩셈부르크', kind: 'MODERN', role: 'FOUNDER' },
  ],
  members: [
    { name: '헤이스팅스 이즈메이', roleTitle: '초대 사무총장' },
    { name: '딘 애치슨', roleTitle: '조약 서명' },
    { name: '해리 트루먼', roleTitle: '창설 주도' },
  ],
}

describe('AiOrganizationAssistService.assistOrganizationForm', () => {
  it('회원국은 등록된 나라에만 잇고(괄호 기간 표기 포함), 중복을 빼고, 못 맞춘 나라는 알려 준다', async () => {
    const { service } = createService(natoJson)
    const result = await service.assistOrganizationForm({ promptOrText: 'NATO' }, 'acc-1')
    expect(result.type).toBe('MILITARY_ALLIANCE')
    expect(result.countryMemberships).toEqual([
      { countryId: 'c-us', historicalCountryId: null, name: '미국', role: 'FOUNDER' },
      { countryId: 'c-uk', historicalCountryId: null, name: '영국', role: 'FOUNDER' },
      { countryId: null, historicalCountryId: 'hc-west-germany', name: '서독', role: 'MEMBER' },
    ])
    expect(result.unmatchedNotes.some((note) => note.includes('룩셈부르크'))).toBe(true)
    // 국제형이면 소재 국가는 비운다
    expect(result.seatCountry).toBeNull()
  })

  it('인물은 같은 이름이 하나뿐일 때만 잇는다', async () => {
    const { service } = createService(natoJson)
    const result = await service.assistOrganizationForm({ promptOrText: 'NATO' }, 'acc-1')
    expect(result.members).toEqual([
      { personId: 'p-ismay', name: '헤이스팅스 이즈메이', roleTitle: '초대 사무총장' },
      { personId: 'p-acheson', name: '딘 애치슨', roleTitle: '조약 서명' },
    ])
    expect(result.unmatchedNotes.some((note) => note.includes('해리 트루먼'))).toBe(true)
  })

  it('이름·약칭·별칭으로 이미 등록된 기구를 알려 준다', async () => {
    const { service } = createService(natoJson)
    const result = await service.assistOrganizationForm({ promptOrText: 'NATO' }, 'acc-1')
    expect(result.duplicateOf).toEqual({ id: 'org-nato', name: '북대서양조약기구' })
  })

  it('국내 조직은 소재 국가를 맞추고, 같은 이름의 역사 국가는 설립 해에 있던 것을 고른다', async () => {
    const { service } = createService({
      ...natoJson,
      type: 'PARAMILITARY',
      name: '검은 셔츠단',
      shortName: null,
      scope: 'NATIONAL',
      foundedYear: 1919,
      dissolvedYear: 1943,
      seatHistoricalCountryName: '이탈리아 왕국',
      seatCountryName: '이탈리아',
      countryMemberships: [{ name: '미국', kind: 'MODERN', role: 'MEMBER' }],
      members: [{ name: '로베스피에르', roleTitle: '지도자' }],
    })
    const result = await service.assistOrganizationForm({ promptOrText: '검은 셔츠단' }, 'acc-1')
    expect(result.seatHistoricalCountry).toEqual({ id: 'hc-kingdom-new', name: '이탈리아 왕국' })
    expect(result.seatCountry).toEqual({ id: 'c-italy', name: '이탈리아' })
    // 국내형이면 회원국은 넣지 않는다
    expect(result.countryMemberships).toEqual([])
    // 같은 이름 인물이 둘이면 잇지 않고 알려 준다
    expect(result.members).toEqual([])
    expect(result.unmatchedNotes.some((note) => note.includes('여럿'))).toBe(true)
    expect(result.duplicateOf).toBeNull()
  })

  it('정당·국가 기관이면 전용 도메인 안내를 돌려준다', async () => {
    const { service } = createService({
      ...natoJson,
      type: 'OTHER',
      belongsElsewhere: 'GOVERNMENT_AGENCY',
      name: '공안위원회',
      countryMemberships: [],
      members: [],
    })
    const result = await service.assistOrganizationForm({ promptOrText: '공안위원회' }, 'acc-1')
    expect(result.belongsElsewhere).toBe('GOVERNMENT_AGENCY')
  })

  it('해산 해가 설립 해보다 앞서면 버린다', async () => {
    const { service } = createService({ ...natoJson, foundedYear: 1949, dissolvedYear: 1900 })
    const result = await service.assistOrganizationForm({ promptOrText: 'NATO' }, 'acc-1')
    expect(result.dissolvedYear).toBeNull()
  })

  it('모델이 설정되지 않으면 호출하지 않고 이름 기반 바닥값만 준다', async () => {
    const { service, geminiClient } = createService(null, { configured: false })
    const result = await service.assistOrganizationForm(
      { promptOrText: '바르샤바 조약기구' },
      'acc-1',
    )
    expect(geminiClient.generateTextOrJson).not.toHaveBeenCalled()
    expect(result.errorDetail).toBe('AI 모델이 설정되지 않았습니다.')
    expect(result.type).toBe('MILITARY_ALLIANCE')
    expect(result.name).toBe('바르샤바 조약기구')
  })

  it('이름이 비면 거절한다', async () => {
    const { service } = createService(natoJson)
    await expect(service.assistOrganizationForm({ promptOrText: '  ' }, 'acc-1')).rejects.toThrow()
  })

  it('이름 비교는 공백·가운뎃점·끝 괄호를 무시한다', () => {
    expect(normalizeOrganizationAssistName('북대서양 조약 기구')).toBe(
      normalizeOrganizationAssistName('북대서양조약기구'),
    )
    expect(normalizeOrganizationAssistName('서독(1949–1990)')).toBe('서독')
  })
})
