import { comparePresences, normalizePresence, signedYearOf } from './ethnicity-presence'

describe('ethnicity-presence', () => {
  it('거주지는 중심점이 있어야 하고 반경은 범위 안으로 맞춘다', () => {
    expect(
      normalizePresence({ kind: 'HOMELAND', regionLabel: ' 흑해 북안 ', latitude: '46.5', longitude: 32.123456, radiusKm: 99999, startYear: 400, endYear: 200 }),
    ).toEqual({
      kind: 'HOMELAND',
      startYear: 200,
      endYear: 400,
      regionLabel: '흑해 북안',
      latitude: 46.5,
      longitude: 32.1235,
      radiusKm: 3000,
      path: null,
      note: null,
    })
    expect(normalizePresence({ kind: 'HOMELAND', regionLabel: '어딘가', latitude: 120, longitude: 10 })).toBeNull()
    expect(normalizePresence({ kind: 'BOGUS', regionLabel: '어딘가', latitude: 10, longitude: 10 })).toBeNull()
  })

  it('이동은 2점 이상의 경로가 있어야 하고 틀린 점은 버린다', () => {
    const migration = normalizePresence({
      kind: 'MIGRATION',
      regionLabel: '도나우강 도하',
      path: [[46, 30], ['x', 1], [43.6, 24], [200, 0]],
      startYear: 376,
    })
    expect(migration?.path).toEqual([[46, 30], [43.6, 24]])
    expect(normalizePresence({ kind: 'MIGRATION', regionLabel: '한 점', path: [[46, 30]] })).toBeNull()
  })

  it('연도 순 정렬과 기원전 변환', () => {
    const sorted = [
      { startYear: null, kind: 'HOMELAND' },
      { startYear: 376, kind: 'MIGRATION' },
      { startYear: -100, kind: 'ORIGIN' },
      { startYear: 376, kind: 'HOMELAND' },
    ].sort(comparePresences)
    expect(sorted.map((item) => `${item.startYear}:${item.kind}`)).toEqual([
      '-100:ORIGIN',
      '376:HOMELAND',
      '376:MIGRATION',
      'null:HOMELAND',
    ])
    expect(signedYearOf(500, 'BC')).toBe(-500)
    expect(signedYearOf(500, 'AD')).toBe(500)
  })
})
