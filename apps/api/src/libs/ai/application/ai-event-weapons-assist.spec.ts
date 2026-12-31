import { buildWeaponSuggestions, type WeaponSuggestionContext } from './ai-event-weapons-assist.service'

describe('buildWeaponSuggestions — 쓰인 병기 제안 거르기', () => {
  const context: WeaponSuggestionContext = {
    sides: [
      { id: 'side-de', name: '독일군', usedKeys: new Set(['AIRCRAFT:bf109']) },
      { id: 'side-su', name: '소련군', usedKeys: new Set() },
    ],
    makers: [{ countryId: null, historicalCountryId: 'hc-su', name: '소련' }],
    catalog: [
      {
        id: 't34',
        kind: 'GROUND_VEHICLE',
        name: 'T-34 중형전차',
        category: 'TANK',
        countryName: '소련',
        introducedYear: 1940,
        retiredYear: null,
      },
      {
        id: 'bf109',
        kind: 'AIRCRAFT',
        name: 'Bf 109',
        category: 'FIGHTER',
        countryName: '나치 독일',
        introducedYear: 1937,
        retiredYear: 1945,
      },
    ],
    eventYear: 1941,
  }
  const build = (row: Record<string, unknown>) => buildWeaponSuggestions([row], context)

  it('목록 키를 쓰면 이름·종류·분류를 목록의 것으로 맞춘다', () => {
    expect(
      build({ sideRef: 's2', catalogRef: 'W1', name: 'T34', kind: 'WEAPON', quantity: 967 }),
    ).toMatchObject([
      {
        sideId: 'side-su',
        itemId: 't34',
        name: 'T-34 중형전차',
        kind: 'GROUND_VEHICLE',
        category: 'TANK',
        quantity: 967,
      },
    ])
  })

  it('키가 없어도 이름이 같으면 목록의 병기로 보고, 이미 적힌 것은 뺀다', () => {
    expect(build({ sideRef: 'S1', name: 'BF-109', kind: 'AIRCRAFT' })).toEqual([])
    expect(build({ sideRef: 'S2', name: 'BF-109', kind: 'AIRCRAFT' })).toMatchObject([
      { itemId: 'bf109' },
    ])
  })

  it('목록에 없으면 새 병기로 돌려주고, 비슷한 이름이 있으면 알린다', () => {
    expect(
      build({
        sideRef: 'S2',
        name: 'T-34',
        kind: 'GROUND_VEHICLE',
        category: 'tank',
        makerRef: 'C1',
      }),
    ).toMatchObject([
      {
        itemId: null,
        category: 'TANK',
        historicalCountryId: 'hc-su',
        countryName: '소련',
        similarName: 'T-34 중형전차',
      },
    ])
    expect(
      build({ sideRef: 'S2', name: '모신나강 소총', kind: 'WEAPON', category: 'TANK' }),
    ).toMatchObject([{ itemId: null, category: null, similarName: null }])
  })

  it('사건보다 늦게 나온 병기, 모르는 진영·종류, 되풀이는 뺀다', () => {
    expect(
      build({ sideRef: 'S1', name: '티거', kind: 'GROUND_VEHICLE', introducedYear: 1942 }),
    ).toEqual([])
    expect(build({ sideRef: 'S9', name: '카추샤', kind: 'WEAPON' })).toEqual([])
    expect(build({ sideRef: 'S2', name: '카추샤', kind: 'ROCKET' })).toEqual([])
    const katyusha = { sideRef: 'S2', name: '카추샤', kind: 'WEAPON' }
    expect(buildWeaponSuggestions([katyusha, katyusha], context)).toHaveLength(1)
  })

  it('이름은 소총인데 분류가 화포인 새 병기는 뺀다', () => {
    const row = { sideRef: 'S2', name: '라 이트 소총', kind: 'WEAPON', category: 'ARTILLERY' }
    expect(build(row)).toEqual([])
    expect(build({ ...row, name: '라 이트 포' })).toHaveLength(1)
    expect(build({ ...row, name: '샤스포 소총', category: 'RIFLE' })).toHaveLength(1)
  })

  it('끌고 온 것보다 많이 잃었다는 수와 0 이하의 수는 버린다', () => {
    expect(
      build({ sideRef: 'S2', name: '카추샤', kind: 'WEAPON', quantity: 10, lost: 20 }),
    ).toMatchObject([{ quantity: 10, lost: null }])
    expect(
      build({ sideRef: 'S2', name: '카추샤', kind: 'WEAPON', quantity: 0, lost: -1 }),
    ).toMatchObject([{ quantity: null, lost: null }])
  })
})
