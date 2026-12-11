import type { EthnicityLinkedCountry, EthnicityPresence } from '@/shared/api/ethnicity'

import {
  boundsOfFeatures,
  buildEthnicityMapFeatures,
  formatYearRange,
  isActiveInYear,
  yearBoundsOf,
} from './ethnicity-map-model'

const presence = (overrides: Partial<EthnicityPresence>): EthnicityPresence => ({
  id: 'p',
  ethnicityId: 'e',
  kind: 'HOMELAND',
  startYear: null,
  endYear: null,
  regionLabel: '지역',
  latitude: null,
  longitude: null,
  radiusKm: null,
  path: null,
  note: null,
  ...overrides,
})

const country = (overrides: Partial<EthnicityLinkedCountry>): EthnicityLinkedCountry => ({
  id: 'c',
  name: '나라',
  periodLabel: null,
  ...overrides,
})

describe('ethnicity-map-model', () => {
  it('기록과 나라를 도형으로 — 위치 없는 것은 뺀다', () => {
    const features = buildEthnicityMapFeatures(
      [
        presence({ id: 'origin', kind: 'ORIGIN', latitude: 54, longitude: 19, startYear: -100, endYear: 100 }),
        presence({ id: 'move', kind: 'MIGRATION', path: [[54, 19], [48, 32]], startYear: 150 }),
        presence({ id: 'broken', kind: 'MIGRATION', path: [[54, 19]] }),
        presence({ id: 'nowhere', kind: 'HOMELAND' }),
      ],
      [
        country({ id: 'visigoths', name: '서고트 왕국', latitude: 39.8, longitude: -4, startYear: 418, endYear: 720 }),
        country({ id: 'unknown', name: '위치 없음' }),
      ],
    )
    expect(features.map((feature) => `${feature.id}:${feature.shape}`)).toEqual([
      'origin:area',
      'move:route',
      'country:visigoths:point',
    ])
    expect(features[0]).toMatchObject({ radiusKm: 250, period: '기원전 100–100' })
    expect(yearBoundsOf(features)).toEqual({ min: -100, max: 720 })
  })

  it('연대 막대 — 끝 없는 이동은 그 해에만, 거주지는 이어진다', () => {
    const move = { layer: 'MIGRATION' as const, startYear: 375, endYear: null }
    const homeland = { layer: 'HOMELAND' as const, startYear: 230, endYear: null }
    expect(isActiveInYear(move, 375)).toBe(true)
    expect(isActiveInYear(move, 400)).toBe(false)
    expect(isActiveInYear(homeland, 400)).toBe(true)
    expect(isActiveInYear(homeland, 200)).toBe(false)
    expect(isActiveInYear(homeland, null)).toBe(true)
    expect(isActiveInYear({ layer: 'ORIGIN', startYear: null, endYear: null }, 100)).toBe(true)
  })

  it('연도 표기와 지도 범위', () => {
    expect(formatYearRange(-100, 100)).toBe('기원전 100–100')
    expect(formatYearRange(375, null)).toBe('375~')
    expect(formatYearRange(null, null)).toBeNull()
    const bounds = boundsOfFeatures([
      { id: 'a', layer: 'COUNTRY', shape: 'point', label: '', period: null, latitude: 40, longitude: 10, startYear: null, endYear: null },
      { id: 'b', layer: 'MIGRATION', shape: 'route', label: '', period: null, path: [[50, 0], [45, 20]], startYear: null, endYear: null },
    ])
    expect(bounds).toEqual([[40, 0], [50, 20]])
  })
})
