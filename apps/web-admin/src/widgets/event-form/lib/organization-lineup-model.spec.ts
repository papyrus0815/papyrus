import type { OrganizationResponseDto } from '@/shared/api/organizations'

import {
  existedAt,
  inkOn,
  isInScope,
  lineupPlates,
  type OrgPlate,
  plateMonogram,
  plateOfOrganization,
  plateOfParty,
  plateYears,
} from './organization-lineup-model'

const plate = (over: Partial<OrgPlate>): OrgPlate => ({
  id: over.name ?? 'o',
  isParty: false,
  name: '아무 기구',
  shortName: null,
  type: 'NGO',
  typeLabel: '',
  logoUrl: null,
  brandColor: null,
  nation: null,
  nationKeys: [],
  foundedYear: null,
  dissolvedYear: null,
  memberCount: null,
  ...over,
})
const names = (list: readonly OrgPlate[]) => list.map((item) => item.name)

jest.mock('@/shared/api/client', () => ({ apiClient: {} }))

describe('lineupPlates', () => {
  const plates = [
    plate({ name: '국가 파시스트당', isParty: true, type: 'POLITICAL_PARTY', nationKeys: ['h:it'], foundedYear: 1921, dissolvedYear: 1943 }),
    plate({ name: '검은 셔츠단', type: 'PARAMILITARY', nationKeys: ['h:it'] }),
    plate({ name: '이탈리아 기업', type: 'COMPANY', nationKeys: ['h:it'], foundedYear: 1899 }),
    plate({ name: '공화 파시스트당', isParty: true, type: 'POLITICAL_PARTY', nationKeys: ['h:it'], foundedYear: 1943 }),
    plate({ name: '배상위원회', type: 'INTERGOVERNMENTAL_ORG', foundedYear: 1920 }),
    plate({ name: '연대 모를 외국 단체' }),
  ]
  const options = { scope: 'all' as const, year: 1922, nationKeys: new Set(['h:it']), diplomatic: false }

  it('참여국의 기구를 세우고, 그해 없던 곳은 빼며, 다른 나라는 연대를 아는 곳만 따로 묶는다', () => {
    const { main, others } = lineupPlates(plates, options)
    expect(names(main)).toEqual(['국가 파시스트당', '검은 셔츠단', '이탈리아 기업'])
    expect(names(others)).toEqual(['배상위원회'])
  })
  it('외교 사건이면 국제기구를 맨 앞에 세운다', () => {
    expect(names(lineupPlates(plates, { ...options, diplomatic: true }).main)[0]).toBe('배상위원회')
  })
  it('분류를 고르면 그 종류만 남는다', () => {
    expect(names(lineupPlates(plates, { ...options, scope: 'parties' }).main)).toEqual(['국가 파시스트당'])
    expect(names(lineupPlates(plates, { ...options, scope: 'companies' }).main)).toEqual(['이탈리아 기업'])
    expect(names(lineupPlates(plates, { ...options, scope: 'orgs' }).main)).toEqual(['검은 셔츠단'])
  })
})

describe('현판', () => {
  it('기구와 정당을 한 모양으로 맞춘다', () => {
    expect(
      plateOfOrganization({
        id: 'o',
        name: '파리 외방전교회',
        type: 'RELIGIOUS_ORG',
        foundedDate: '1658-01-01T00:00:00.000Z',
        historicalCountryId: 'fr',
      } as OrganizationResponseDto),
    ).toMatchObject({ typeLabel: '종교단체', foundedYear: 1658, nationKeys: ['h:fr'], isParty: false })
    expect(plateOfParty({ id: 'p', name: '개진당', brandColor: 'red', foundedEra: 'AD', foundedYear: 1952 })).toMatchObject({
      brandColor: null,
      foundedYear: 1952,
      isParty: true,
    })
  })
  it('존속 기간과 그해 있던 곳인지를 적는다', () => {
    expect(plateYears(plate({ foundedYear: 1921, dissolvedYear: 1943 }))).toBe('1921–1943')
    expect(plateYears(plate({ foundedYear: 1959 }))).toBe('1959년 설립')
    expect(existedAt(plate({ foundedYear: 1921 }), 1815)).toBe(false)
    expect(existedAt(plate({ dissolvedYear: 1859 }), 1900)).toBe(false)
    expect(existedAt(plate({}), 1815)).toBeNull()
  })
  it('짧은 약칭만 휘장에 새기고 종목 코드는 뺀다', () => {
    expect(plateMonogram(plate({ shortName: 'NSDAP' }))).toBe('NSDAP')
    expect(plateMonogram(plate({ shortName: '000660' }))).toBeNull()
    expect(plateMonogram(plate({ shortName: '피우메 의용군' }))).toBeNull()
  })
  it('밝은 당 색에는 어두운 글자를 얹는다', () => {
    expect(inkOn('#ffd400')).toBe('#1b1b1f')
    expect(inkOn('#7B1FA2')).toBe('#ffffff')
  })
  it('기구 자료에 남은 옛 정당·정부기관 행은 세우지 않는다', () => {
    expect(isInScope(plate({ type: 'GOVERNMENT_AGENCY' }), 'all')).toBe(false)
    expect(isInScope(plate({ type: 'POLITICAL_PARTY' }), 'all')).toBe(false)
  })
})
