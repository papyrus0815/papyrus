import {
  type AiEthnicityCountryMention,
  classifyEthnicityCountry,
  findEthnicityByName,
  normalizeEthnicityName,
  parseAiEthnicityCountries,
  parseAiEthnicityForm,
  selfAndDescendantIds,
} from './ethnicity-assist-match'
import type { TransitionCountryRow } from './historical-transition-match'

const ethnicities = [
  { id: 'germanic', name: '게르만족', nameLocal: 'Germanic peoples', parentId: null },
  { id: 'east', name: '동게르만족', nameLocal: 'East Germanic peoples', parentId: 'germanic' },
  { id: 'goths', name: '고트족', nameLocal: 'Goths', parentId: 'east' },
  { id: 'huns', name: '훈족', nameLocal: 'Huns', parentId: null },
]

const country = (id: string, name: string, startYear: number | null, endYear: number | null): TransitionCountryRow => ({
  id,
  name,
  enName: null,
  startEra: startYear == null ? null : 'AD',
  startYear,
  endEra: endYear == null ? null : 'AD',
  endYear,
})

const mention = (overrides: Partial<AiEthnicityCountryMention>): AiEthnicityCountryMention => ({
  kind: 'historical',
  name: '서고트 왕국',
  originalName: null,
  startYear: 418,
  endYear: 721,
  role: 'FOUNDER',
  evidence: null,
  ...overrides,
})

describe('ethnicity-assist-match', () => {
  it('민족 이름은 족·인 꼬리와 원어명까지 같게 본다', () => {
    expect(normalizeEthnicityName('게르만족')).toBe(normalizeEthnicityName('게르만'))
    expect(findEthnicityByName(ethnicities, '게르만')?.id).toBe('germanic')
    expect(findEthnicityByName(ethnicities, 'Goths')?.id).toBe('goths')
    expect(findEthnicityByName(ethnicities, '슬라브족')).toBeNull()
  })

  it('수정 중인 민족과 그 하위는 상위 민족 후보에서 뺀다', () => {
    const excluded = selfAndDescendantIds(ethnicities, 'east')
    expect([...excluded].sort()).toEqual(['east', 'goths'])
    expect(findEthnicityByName(ethnicities, '고트족', excluded)).toBeNull()
    expect(findEthnicityByName(ethnicities, '게르만족', excluded)?.id).toBe('germanic')
  })

  it('폼 응답과 관련 국가 응답을 읽는다', () => {
    expect(parseAiEthnicityForm('{"name":"고트족","nameLocal":"Goths","description":"동게르만 민족.","parentName":"동게르만족"}')).toEqual({
      name: '고트족',
      nameLocal: 'Goths',
      description: '동게르만 민족.',
      parentName: '동게르만족',
    })
    const countries = parseAiEthnicityCountries(
      JSON.stringify({
        countries: [
          { kind: 'historical', name: '서고트 왕국', startYear: 418, endYear: 721, role: 'FOUNDER' },
          { kind: 'historical', name: '서고트 왕국', role: 'FOUNDER' },
          { kind: 'modern', name: '스페인', startYear: 1975, role: 'something' },
          { kind: 'planet', name: '화성' },
        ],
      }),
    )
    expect(countries?.map((item) => [item.kind, item.name, item.role, item.startYear])).toEqual([
      ['historical', '서고트 왕국', 'FOUNDER', 418],
      ['modern', '스페인', 'MAJOR', null],
    ])
    expect(parseAiEthnicityCountries('nope')).toBeNull()
  })

  it('이미 이어짐·같은 이름 다른 시기·동명·현대 국가를 가른다', () => {
    const visigoths = country('visigoths', '서고트 왕국', 418, 721)
    expect(classifyEthnicityCountry(mention({}), [visigoths], new Set(['visigoths'])).status).toBe('LINKED')
    expect(classifyEthnicityCountry(mention({}), [visigoths], new Set()).status).toBe('MATCHED')
    expect(classifyEthnicityCountry(mention({ startYear: 1500, endYear: 1600 }), [visigoths], new Set()).status).toBe('UNREGISTERED')
    expect(classifyEthnicityCountry(mention({ startYear: null, endYear: null }), [visigoths, country('v2', '서고트 왕국', 420, 711)], new Set()).status).toBe('AMBIGUOUS')
    const spain = country('spain', '스페인', null, null)
    expect(classifyEthnicityCountry(mention({ kind: 'modern', name: '스페인', startYear: null, endYear: null }), [spain], new Set()).status).toBe('MATCHED')
  })
})
