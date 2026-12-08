import { outlivesOrEndsWithSuzerain } from './suzerain-successor-guard'

const ad = (endYear: number | null) => ({ endEra: endYear == null ? null : ('AD' as const), endYear })

describe('outlivesOrEndsWithSuzerain — 상위국을 후임으로 거는 것 막기', () => {
  it('상위국과 함께 끝난 구성국은 막는다 (우크라이나 SSR 1991 ⊂ 소련 1991)', () => {
    expect(outlivesOrEndsWithSuzerain(ad(1991), ad(1991))).toBe(true)
  })

  it('상위국보다 더 오래 존속했거나 끝을 모르면 막는다', () => {
    expect(outlivesOrEndsWithSuzerain(ad(1110), ad(907))).toBe(true)
    expect(outlivesOrEndsWithSuzerain(ad(null), ad(907))).toBe(true)
  })

  it('상위국보다 먼저 끝났으면(병합·정복) 막지 않는다 (대한제국 1910 → 일본 제국 1947)', () => {
    expect(outlivesOrEndsWithSuzerain(ad(1910), ad(1947))).toBe(false)
  })

  it('BC 연도를 부호로 비교하고, 상위국 끝을 모르면 막지 않는다', () => {
    expect(outlivesOrEndsWithSuzerain({ endEra: 'BC', endYear: 168 }, { endEra: 'BC', endYear: 27 })).toBe(false)
    expect(outlivesOrEndsWithSuzerain(ad(719), ad(null))).toBe(false)
  })
})
