import type { WeaponListItem } from '@/shared/api/weapon'

/* weapon.ts가 API 클라이언트(import.meta.env)를 물고 온다 — 순수 함수만 쓰므로 막아 둔다 */
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({ host: '' }) }))

import {
  buildSideWeaponCatalogOptions,
  isInServiceAt,
  SIDE_WEAPON_GROUP_LABELS,
} from './side-weapon-catalog-options'

const GERMANY = 'hc-germany'
const USSR = 'hc-ussr'

const item = (
  id: string,
  name: string,
  historicalCountryId: string,
  introducedYear: number | null,
  retiredYear: number | null = null,
): WeaponListItem => ({
  id,
  kind: 'GROUND_VEHICLE',
  name,
  category: 'TANK',
  countryId: null,
  historicalCountryId,
  countryName: historicalCountryId === GERMANY ? '나치 독일' : '소련',
  countryFlagEmoji: null,
  manufacturerCompanyId: null,
  manufacturerName: null,
  introducedYear,
  retiredYear,
  status: null,
  imageUrl: null,
  deploymentCount: 0,
})

const CATALOG: WeaponListItem[] = [
  item('tiger', '티거 I', GERMANY, 1942, 1945),
  item('panther', '판터', GERMANY, 1943, 1945),
  item('pz1', '1호 전차', GERMANY, 1934, 1941),
  item('t34', 'T-34', USSR, 1940),
  item('is2', 'IS-2', USSR, 1944),
  item('mystery', '미상 차량', GERMANY, null),
  { ...item('bf109', 'Bf 109', GERMANY, 1937), kind: 'AIRCRAFT', category: 'FIGHTER' },
]

const forGermanSide = (eventYear: number | null) =>
  buildSideWeaponCatalogOptions(CATALOG, {
    kind: 'GROUND_VEHICLE',
    eventYear,
    sideCountryIds: new Set(),
    sideHistoricalCountryIds: new Set([GERMANY]),
  })

describe('isInServiceAt', () => {
  it('도입~퇴역 사이(퇴역 미상이면 계속)를 운용 중으로 본다', () => {
    expect(isInServiceAt({ introducedYear: 1942, retiredYear: 1945 }, 1943)).toBe(true)
    expect(isInServiceAt({ introducedYear: 1942, retiredYear: 1945 }, 1946)).toBe(false)
    expect(isInServiceAt({ introducedYear: 1940, retiredYear: null }, 1990)).toBe(true)
    expect(isInServiceAt({ introducedYear: null, retiredYear: null }, 1943)).toBe(false)
  })
})

describe('buildSideWeaponCatalogOptions', () => {
  it('쿠르스크(1943) 독일 진영 — 이 진영 운용 → 다른 나라 운용 → 이 진영 다른 시기 → 그 밖', () => {
    const options = forGermanSide(1943)
    expect(options.map((option) => option.value)).toEqual([
      'tiger',
      'panther',
      't34',
      'pz1',
      'mystery',
      'is2',
    ])
    expect(options.map((option) => option.group)).toEqual([
      SIDE_WEAPON_GROUP_LABELS.sideInService,
      SIDE_WEAPON_GROUP_LABELS.sideInService,
      SIDE_WEAPON_GROUP_LABELS.otherInService,
      SIDE_WEAPON_GROUP_LABELS.sideOnly,
      SIDE_WEAPON_GROUP_LABELS.sideOnly,
      SIDE_WEAPON_GROUP_LABELS.rest,
    ])
  })

  it('고른 분류(kind)만 낸다', () => {
    expect(forGermanSide(1943).some((option) => option.value === 'bf109')).toBe(false)
  })

  it('아무 묶음에도 안 걸리면(1066년) 머리 없이 연대순', () => {
    const options = buildSideWeaponCatalogOptions(CATALOG, {
      kind: 'GROUND_VEHICLE',
      eventYear: 1066,
      sideCountryIds: new Set(),
      sideHistoricalCountryIds: new Set(['hc-england']),
    })
    expect(options[0].value).toBe('pz1')
    expect(options.every((option) => option.group === undefined)).toBe(true)
  })

  it('사건 연도를 모르면 진영 국가 것만 앞으로', () => {
    const options = forGermanSide(null)
    expect(options.slice(0, 4).every((option) => option.group === '이 진영 국가')).toBe(true)
    expect(options[4].group).toBe(SIDE_WEAPON_GROUP_LABELS.rest)
  })

  it('국가·운용 기간을 meta로, 검색어에 국가·분류를 싣는다', () => {
    const tiger = forGermanSide(1943)[0]
    expect(tiger.meta).toBe('나치 독일 · 1942–1945')
    expect(tiger.keywords).toContain('나치 독일')
  })
})
