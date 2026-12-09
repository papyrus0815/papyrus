import type {
  FoundingLinkedCountry,
  HistoricalCountryMembershipDto,
} from '@/shared/api/historical-countries'

import { findAbsorbingSuzerain, partitionSuccessors } from './founding-lineage'

const linked = (
  name: string,
  startYear: number | null,
  eventType = 'SUCCESSION',
): FoundingLinkedCountry => ({
  id: name,
  name,
  eventType,
  startEra: startYear == null ? null : 'AD',
  startYear,
  endEra: null,
  endYear: null,
})

const membership = (
  overrides: Partial<HistoricalCountryMembershipDto>,
): HistoricalCountryMembershipDto => ({
  id: 'm1',
  historicalCountryId: 'franks',
  memberCountryId: 'thuringia',
  role: 'VASSAL_STATE',
  isLeadingMember: false,
  start: { era: 'AD', year: 631, month: null, day: null, precision: 'year' },
  end: { era: 'AD', year: 719, month: null, day: null, precision: 'year' },
  membershipStartDate: null,
  membershipEndDate: null,
  parentName: '프랑크 왕국',
  memberName: '튀링겐 공국',
  createdAt: '',
  updatedAt: '',
  ...overrides,
})

describe('partitionSuccessors — 후신과 분리 독립 구분', () => {
  it('오스만 제국(1922)이 살아 있을 때 선 나라는 분리 독립, 끝날 무렵 선 나라는 후신', () => {
    const result = partitionSuccessors(
      [
        linked('불가리아 공국', 1878, 'INDEPENDENCE'),
        linked('튀르키예 공화국', 1923),
        linked('앙카라 정부', 1921),
        linked('연도 미상 국가', null),
      ],
      1922,
    )
    expect(result.successors.map((country) => country.name)).toEqual([
      '튀르키예 공화국',
      '앙카라 정부',
      '연도 미상 국가',
    ])
    expect(result.splitOffs.map((country) => country.name)).toEqual(['불가리아 공국'])
  })

  it('끝난 해를 모르면 나누지 않는다', () => {
    const successors = [linked('조선', 1392)]
    expect(partitionSuccessors(successors, null)).toEqual({ successors, splitOffs: [] })
  })
})

describe('findAbsorbingSuzerain — 직할 편입된 상위국', () => {
  it('끝날 때까지 상위국 안에 있었으면 그 상위국', () => {
    expect(findAbsorbingSuzerain([membership({})], 'thuringia', 719)).toEqual({
      id: 'franks',
      name: '프랑크 왕국',
      role: 'VASSAL_STATE',
    })
    expect(findAbsorbingSuzerain([membership({ end: null })], 'thuringia', 719)?.id).toBe(
      'franks',
    )
  })

  it('소속이 일찍 끝났거나, 이 나라가 상위국인 행은 고르지 않는다', () => {
    const earlyEnd = membership({
      end: { era: 'AD', year: 1343, month: null, day: null, precision: 'year' },
    })
    expect(findAbsorbingSuzerain([earlyEnd], 'thuringia', 1349)).toBeNull()
    const asParent = membership({ historicalCountryId: 'thuringia', memberCountryId: 'other' })
    expect(findAbsorbingSuzerain([asParent], 'thuringia', 719)).toBeNull()
  })

  it('상위국도 같은 무렵 끝났으면 편입이 아니다 (작센코부르크고타 1918 ⊂ 독일 제국 1918)', () => {
    const coburg = membership({
      historicalCountryId: 'german-empire',
      memberCountryId: 'coburg',
      end: { era: 'AD', year: 1918, month: null, day: null, precision: 'year' },
    })
    expect(findAbsorbingSuzerain([coburg], 'coburg', 1918, () => 1918)).toBeNull()
    expect(findAbsorbingSuzerain([membership({})], 'thuringia', 719, () => 843)?.id).toBe('franks')
  })
})
