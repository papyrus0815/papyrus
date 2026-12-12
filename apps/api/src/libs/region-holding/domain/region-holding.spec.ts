import { findOverlap, normalizeBoundary, normalizeHolding, spansOverlap } from './region-holding'

const PLACE = '11111111-1111-1111-1111-111111111111'
const COUNTRY = '22222222-2222-2222-2222-222222222222'

describe('normalizeHolding', () => {
  it('권역·나라·시작 연도가 있으면 직할 기록으로 정리한다', () => {
    expect(
      normalizeHolding({ placeId: PLACE, historicalCountryId: COUNTRY, startYear: 511, endYear: 555, note: ' 분할 ' }),
    ).toEqual({
      placeId: PLACE,
      historicalCountryId: COUNTRY,
      kind: 'DIRECT',
      startYear: 511,
      endYear: 555,
      eventId: null,
      note: '분할',
    })
  })

  it('끝이 시작과 같거나 이르면 버린다 — 끝은 다음 주인이 시작하는 해', () => {
    expect(normalizeHolding({ placeId: PLACE, historicalCountryId: COUNTRY, startYear: 555, endYear: 555 })).toBeNull()
    expect(normalizeHolding({ placeId: PLACE, historicalCountryId: COUNTRY, startYear: 555, endYear: 511 })).toBeNull()
  })

  it('끝 없는 기록과 기원전 연도를 받는다', () => {
    expect(normalizeHolding({ placeId: PLACE, historicalCountryId: COUNTRY, startYear: -50 })?.endYear).toBeNull()
    expect(normalizeHolding({ placeId: PLACE, historicalCountryId: COUNTRY, startYear: -50 })?.startYear).toBe(-50)
  })

  it('알 수 없는 형태·잘못된 id는 버린다', () => {
    expect(normalizeHolding({ placeId: PLACE, historicalCountryId: COUNTRY, startYear: 511, kind: 'OWNED' })).toBeNull()
    expect(normalizeHolding({ placeId: 'x', historicalCountryId: COUNTRY, startYear: 511 })).toBeNull()
  })
})

describe('겹침 검사', () => {
  const span = (startYear: number, endYear: number | null, kind = 'DIRECT', id?: string) => ({
    id,
    placeId: PLACE,
    kind,
    startYear,
    endYear,
  })

  it('끝 연도에 다음 기록이 시작하면 겹치지 않는다', () => {
    expect(spansOverlap(span(511, 555), span(555, 613))).toBe(false)
    expect(spansOverlap(span(511, 556), span(555, 613))).toBe(true)
  })

  it('같은 권역의 직할끼리 겹치면 잡고, 직할과 종주는 함께 둔다', () => {
    expect(findOverlap([span(560, 600)], [span(511, 613)])).not.toBeNull()
    expect(findOverlap([span(560, 600, 'SUZERAIN')], [span(511, 613)])).toBeNull()
  })

  it('고치는 기록 자신과는 비교하지 않는다', () => {
    expect(findOverlap([span(520, 600, 'DIRECT', 'a')], [span(511, 613, 'DIRECT', 'a')])).toBeNull()
  })

  it('한 번에 넣는 기록끼리 겹쳐도 잡는다', () => {
    expect(findOverlap([span(511, 560), span(550, 600)], [])).not.toBeNull()
  })
})

describe('normalizeBoundary', () => {
  it('3점 미만·범위 밖 다각형은 버린다', () => {
    const boundary = normalizeBoundary({
      type: 'MULTI_POLYGON',
      coordinates: [
        [
          [48.85, 2.35],
          [49.0, 2.5],
          [48.7, 2.6],
        ],
        [
          [91, 2],
          [48, 2],
        ],
      ],
    })
    expect(boundary?.coordinates).toHaveLength(1)
  })

  it('형식이 다르면 null', () => {
    expect(normalizeBoundary({ type: 'POLYGON', coordinates: [] })).toBeNull()
    expect(normalizeBoundary(null)).toBeNull()
  })
})
